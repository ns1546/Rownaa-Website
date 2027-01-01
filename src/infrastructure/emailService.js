const { randomUUID } = require('crypto');
const nodemailer = require('nodemailer');
const db = require('../config/db');
const env = require('../config/env');
const { renderEmailTemplate, getDefaultEmailTemplates } = require('../modules/email/emailTemplates.renderer');

function redactOtpDigits(text) {
    return String(text || '').replace(/\b\d{6}\b/g, '******');
}

function parseFromAddress(fromStr, fallbackEmail) {
    const raw = String(fromStr || '').trim();
    const angleMatch = raw.match(/^(.*?)\s*<([^>]+)>$/);
    if (angleMatch) {
        return {
            name: angleMatch[1].replace(/^["']|["']$/g, '').trim() || 'Rownaa Official',
            email: angleMatch[2].trim()
        };
    }
    if (raw.includes('@')) {
        return { name: 'Rownaa Official', email: raw };
    }
    return {
        name: 'Rownaa Official',
        email: fallbackEmail || 'rownaatravel@gmail.com'
    };
}

class EmailService {
    constructor() {
        this._transporter = null;
        this._runtimeSmtp = null;
    }

    configureRuntimeTransport(smtpCfg = null) {
        if (!smtpCfg || !smtpCfg.host || !smtpCfg.user || !smtpCfg.pass) {
            this._runtimeSmtp = null;
            this._transporter = null;
            return;
        }
        this._runtimeSmtp = {
            host: String(smtpCfg.host).trim(),
            port: parseInt(smtpCfg.port || '587', 10) || 587,
            secure: Boolean(smtpCfg.secure),
            user: String(smtpCfg.user).trim(),
            pass: String(smtpCfg.pass)
        };
        this._transporter = null;
    }

    _getHttpsApiConfig() {
        const provider = String(process.env.EMAIL_API_PROVIDER || env.EMAIL.apiProvider || '').trim().toLowerCase();
        const apiKey = String(process.env.EMAIL_API_KEY || env.EMAIL.apiKey || '').trim();
        const appsScriptUrl = String(process.env.EMAIL_APPS_SCRIPT_URL || env.EMAIL.appsScriptUrl || '').trim();
        const appsScriptSecret = String(process.env.EMAIL_APPS_SCRIPT_SECRET || env.EMAIL.appsScriptSecret || '').trim();
        if (
            (provider === 'apps_script' || (!provider && appsScriptUrl)) &&
            /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/i.test(appsScriptUrl) &&
            appsScriptSecret.length >= 16
        ) {
            return { provider: 'apps_script', url: appsScriptUrl, secret: appsScriptSecret };
        }
        if ((provider === 'brevo' || provider === 'resend') && apiKey) {
            return { provider, apiKey };
        }
        return null;
    }

    isConfigured() {
        if (this._getHttpsApiConfig()) return true;
        const active = this._runtimeSmtp || env.EMAIL;
        return Boolean(active.host && active.user && active.pass);
    }

    _getTransporter() {
        const cfg = this._runtimeSmtp || env.EMAIL;
        if (!cfg || !cfg.host || !cfg.user || !cfg.pass) return null;
        if (this._transporter) return this._transporter;
        this._transporter = nodemailer.createTransport({
            pool: true,
            maxConnections: 5,
            maxMessages: 100,
            host: cfg.host,
            port: cfg.port || 587,
            secure: Boolean(cfg.secure),
            connectionTimeout: 10000,
            greetingTimeout: 10000,
            socketTimeout: 15000,
            auth: {
                user: cfg.user,
                pass: cfg.pass
            }
        });
        return this._transporter;
    }

    async _sendViaHttpsApi({ provider, apiKey, url, secret, from, to, subject, html, text }) {
        const sender = parseFromAddress(from, env.EMAIL.user);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15000);
        try {
            if (provider === 'apps_script') {
                const resp = await fetch(url, {
                    method: 'POST',
                    redirect: 'follow',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({
                        secret,
                        action: 'send',
                        to,
                        subject,
                        html,
                        text: text || '',
                        senderName: sender.name,
                        replyTo: sender.email
                    }),
                    signal: controller.signal
                });
                const rawText = await resp.text();
                let body = {};
                try { body = JSON.parse(rawText); } catch (_) { body = { error: rawText.slice(0, 200) }; }
                if (!resp.ok || !body.ok) {
                    throw new Error(body.error || `Google Apps Script HTTP ${resp.status}`);
                }
                return { messageId: body.messageId || null, remainingQuota: body.remainingQuota };
            }
            if (provider === 'brevo') {
                const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
                    method: 'POST',
                    headers: {
                        'accept': 'application/json',
                        'content-type': 'application/json',
                        'api-key': apiKey
                    },
                    body: JSON.stringify({
                        sender: { name: sender.name, email: sender.email },
                        to: [{ email: to }],
                        subject,
                        htmlContent: html,
                        textContent: text || undefined
                    }),
                    signal: controller.signal
                });
                const body = await resp.json().catch(() => ({}));
                if (!resp.ok) {
                    throw new Error(body.message || `Brevo API HTTP ${resp.status}`);
                }
                return { messageId: body.messageId || null };
            }
            if (provider === 'resend') {
                const resp = await fetch('https://api.resend.com/emails', {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json',
                        'authorization': `Bearer ${apiKey}`
                    },
                    body: JSON.stringify({
                        from: `${sender.name} <${sender.email}>`,
                        to: [to],
                        subject,
                        html,
                        text: text || undefined
                    }),
                    signal: controller.signal
                });
                const body = await resp.json().catch(() => ({}));
                if (!resp.ok) {
                    throw new Error(body.message || body.error || `Resend API HTTP ${resp.status}`);
                }
                return { messageId: body.id || null };
            }
            throw new Error(`Unsupported EMAIL_API_PROVIDER: ${provider}`);
        } finally {
            clearTimeout(timer);
        }
    }

    async verifyConnection(overrides = null) {
        const httpsCfg = (!overrides || !overrides.smtpHost) ? this._getHttpsApiConfig() : null;
        if (httpsCfg) {
            if (httpsCfg.provider === 'apps_script') {
                try {
                    const controller = new AbortController();
                    const timer = setTimeout(() => controller.abort(), 10000);
                    const resp = await fetch(httpsCfg.url, {
                        method: 'POST',
                        redirect: 'follow',
                        headers: { 'content-type': 'application/json' },
                        body: JSON.stringify({ secret: httpsCfg.secret, action: 'ping' }),
                        signal: controller.signal
                    });
                    clearTimeout(timer);
                    const data = await resp.json().catch(() => ({}));
                    if (!resp.ok || !data.ok) {
                        return {
                            ok: false,
                            smtpConfigured: true,
                            transport: 'https_api:apps_script',
                            message: `Google Apps Script check failed: ${data.error || `HTTP ${resp.status}`}`
                        };
                    }
                    return {
                        ok: true,
                        smtpConfigured: true,
                        transport: 'https_api:apps_script',
                        remainingQuota: data.remainingQuota,
                        message: `Verified Google Apps Script relay cleanly (Remaining daily quota: ${data.remainingQuota ?? 'OK'}).`
                    };
                } catch (err) {
                    return {
                        ok: false,
                        smtpConfigured: true,
                        transport: 'https_api:apps_script',
                        message: `Google Apps Script verification error: ${err.message}`
                    };
                }
            }
            return {
                ok: true,
                smtpConfigured: true,
                transport: `https_api:${httpsCfg.provider}`,
                message: `HTTPS Email API (${httpsCfg.provider.toUpperCase()} over port 443) is configured and ready.`
            };
        }
        const base = this._runtimeSmtp || env.EMAIL || {};
        const host = overrides && overrides.smtpHost ? String(overrides.smtpHost).trim() : base.host;
        const port = overrides && overrides.smtpPort ? (parseInt(overrides.smtpPort, 10) || 587) : (base.port || 587);
        const secure = overrides && overrides.smtpSecure !== undefined ? Boolean(overrides.smtpSecure) : Boolean(base.secure);
        const user = overrides && overrides.smtpUser ? String(overrides.smtpUser).trim() : base.user;
        const pass = overrides && overrides.smtpPass ? String(overrides.smtpPass) : base.pass;
        if (!host || !user || !pass) {
            return {
                ok: false,
                smtpConfigured: false,
                message: 'SMTP Host, Username, and SMTP Auth Code / Password (or EMAIL_API_PROVIDER + EMAIL_API_KEY) are required to verify connection.'
            };
        }
        try {
            const probe = nodemailer.createTransport({
                host,
                port,
                secure,
                connectionTimeout: 8000,
                greetingTimeout: 8000,
                auth: { user, pass }
            });
            await probe.verify();
            return {
                ok: true,
                smtpConfigured: true,
                host,
                port,
                message: `Verified SMTP connection cleanly to ${host}:${port}`
            };
        } catch (err) {
            const hint = /timeout|ETIMEDOUT|ECONNREFUSED/i.test(String(err.message || ''))
                ? ' (Cloud hosts like DigitalOcean block outbound SMTP ports 25/465/587 by default — request port 587 unblock or set EMAIL_API_PROVIDER=brevo|resend + EMAIL_API_KEY over HTTPS 443.)'
                : '';
            return {
                ok: false,
                smtpConfigured: true,
                host,
                port,
                message: `SMTP verification failed (${host}:${port}): ${err.message}${hint}`
            };
        }
    }

    async _logEmail(recipient, subject, purpose, status, { errorMessage = null, templateId = null, userId = null, htmlPreview = null } = {}) {
        try {
            const redactedSubject = redactOtpDigits(subject);
            const safePreview = htmlPreview ? redactOtpDigits(String(htmlPreview).slice(0, 60000)) : null;
            await db.execute(
                `INSERT INTO email_logs (id, recipient, subject, purpose, status, errorMessage, templateId, userId, htmlPreview, createdAt)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    `eml-${randomUUID().slice(0, 10)}`,
                    recipient,
                    redactedSubject,
                    purpose,
                    status,
                    errorMessage,
                    templateId,
                    userId,
                    safePreview,
                    new Date().toISOString()
                ]
            );
        } catch (err) {
            if (env.NODE_ENV !== 'test') {
                console.warn('[EmailService] Failed to write email_logs:', err.message);
            }
        }
    }

    async sendMail({ to, subject, html, text, from = null, purpose = 'general', templateId = null, userId = null }) {
        const recipient = String(to || '').trim();
        if (!recipient || !recipient.includes('@')) {
            return { sent: false, reason: 'invalid_recipient' };
        }

        const mailFrom = from || env.EMAIL.from;
        const httpsCfg = this._getHttpsApiConfig();
        if (httpsCfg) {
            try {
                const res = await this._sendViaHttpsApi({
                    provider: httpsCfg.provider,
                    apiKey: httpsCfg.apiKey,
                    url: httpsCfg.url,
                    secret: httpsCfg.secret,
                    from: mailFrom,
                    to: recipient,
                    subject,
                    html,
                    text
                });
                await this._logEmail(recipient, subject, purpose, 'Delivered', {
                    templateId,
                    userId,
                    htmlPreview: html
                });
                return { sent: true, smtpConfigured: true, transport: `https_api:${httpsCfg.provider}`, messageId: res.messageId };
            } catch (err) {
                await this._logEmail(recipient, subject, purpose, 'Failed', {
                    errorMessage: err.message,
                    templateId,
                    userId,
                    htmlPreview: html
                });
                if (env.NODE_ENV !== 'test') {
                    console.error(`[EmailService] HTTPS API (${httpsCfg.provider}) delivery error:`, err.message);
                }
                return { sent: false, smtpConfigured: true, transport: `https_api:${httpsCfg.provider}`, reason: err.message };
            }
        }

        const transporter = this._getTransporter();
        if (!transporter) {
            await this._logEmail(recipient, subject, purpose, 'Logged (SMTP Unconfigured)', {
                templateId,
                userId,
                htmlPreview: html
            });
            if (env.NODE_ENV === 'development') {
                console.log(`[EmailService][DEV LOG] To: ${recipient} | Purpose: ${purpose} | Subject: ${subject}`);
            }
            return { sent: false, smtpConfigured: false, reason: 'smtp_not_configured' };
        }

        try {
            const info = await transporter.sendMail({
                from: mailFrom,
                to: recipient,
                subject,
                text,
                html
            });
            await this._logEmail(recipient, subject, purpose, 'Delivered', {
                templateId,
                userId,
                htmlPreview: html
            });
            return { sent: true, smtpConfigured: true, transport: 'smtp', messageId: info?.messageId || null };
        } catch (err) {
            await this._logEmail(recipient, subject, purpose, 'Failed', {
                errorMessage: err.message,
                templateId,
                userId,
                htmlPreview: html
            });
            if (env.NODE_ENV !== 'test') {
                console.error('[EmailService] SMTP delivery error:', err.message);
            }
            return { sent: false, smtpConfigured: true, transport: 'smtp', reason: err.message };
        }
    }

    async sendVerificationCode({ email, name, code, userId = null }) {
        const dbTpl = await db.queryOne("SELECT * FROM email_templates WHERE id = 'login_otp'").catch(() => null);
        const tpl = dbTpl || getDefaultEmailTemplates().find(t => t.id === 'login_otp') || {
            id: 'login_otp',
            designStyle: 'security_vault',
            subject: '{{code}} is your Rownaa Verification Code',
            badgeText: 'ACCOUNT VERIFICATION',
            headline: 'Confirm Your Sign-In',
            subheadline: 'Hello {{firstName}}, confirm your Rownaa Mobility email address.',
            bodyText: 'Use the 6-digit verification code below within 15 minutes to activate your account.',
            ctaText: 'Open Rownaa Portal',
            ctaUrl: '{{appUrl}}/login-sliding.html',
            accentColor: '#AC0702',
            customBlocksJson: '{}'
        };
        const rendered = renderEmailTemplate(tpl, {
            name: name || 'Customer',
            email,
            code
        });
        return await this.sendMail({
            to: email,
            subject: rendered.subject,
            html: rendered.html,
            text: rendered.text,
            purpose: 'email_verification',
            templateId: 'login_otp',
            userId
        });
    }

    async sendPasswordResetCode({ email, name, code, userId = null }) {
        const dbTpl = await db.queryOne("SELECT * FROM email_templates WHERE id = 'password_reset'").catch(() => null);
        const tpl = dbTpl || getDefaultEmailTemplates().find(t => t.id === 'password_reset');
        const rendered = renderEmailTemplate(tpl, {
            name: name || 'Customer',
            email,
            code
        });
        return await this.sendMail({
            to: email,
            subject: rendered.subject,
            html: rendered.html,
            text: rendered.text,
            purpose: 'password_reset',
            templateId: 'password_reset',
            userId
        });
    }
}

module.exports = new EmailService();
