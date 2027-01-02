const crypto = require('crypto');
const authService = require('./auth.service');
const { getCookieOptions } = require('../../utils/cookieOptions');

const ADMIN_COOKIE_MAX_AGE_MS = 8 * 60 * 60 * 1000;

function getRoleCookieOptions(req, role) {
    if (String(role || '').toLowerCase() === 'admin') {
        return getCookieOptions(req, ADMIN_COOKIE_MAX_AGE_MS);
    }
    return getCookieOptions(req);
}

function timingSafeSlugEqual(supplied, expected) {
    const a = Buffer.from(String(supplied || ''), 'utf8');
    const b = Buffer.from(String(expected || ''), 'utf8');
    if (!a.length || a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
}

function sanitizeSafeRedirect(raw, role = null) {
    if (!raw || typeof raw !== 'string') return null;
    if (!/^\/?[a-z0-9_-]+(\.html)?(\?[^#]*)?(#.*)?$/i.test(raw)) return null;
    const clean = raw.replace(/^\/+/, '');
    if (!role) {
        if (clean.includes('admin') || clean.includes('owner') || clean === 'driver' || clean.startsWith('driver?') || clean.includes('driver-panel')) return null;
        return clean;
    }
    const isPartnerOrAdmin = role === 'owner' || role === 'driver' || role === 'admin';
    if (clean.includes('admin') && role !== 'admin') return null;
    if (clean.includes('owner') && !isPartnerOrAdmin) return null;
    if ((clean === 'driver' || clean.startsWith('driver?') || clean.includes('driver-panel')) && !isPartnerOrAdmin) return null;
    return clean;
}

function sanitizeSourcePage(raw) {
    if (!raw || typeof raw !== 'string') return 'login';
    const allowed = ['login', 'signup', 'register', 'checkout', 'login-sliding.html', 'login.html', 'register.html', 'login-cinematic.html', 'checkout.html'];
    const clean = raw.replace(/^\/+/, '').split('?')[0].split('#')[0].trim();
    return allowed.includes(clean) ? clean : 'login';
}

function extractRequestOrigin(req) {
    const host = req.get && req.get('host');
    if (!host) return null;
    const xfProto = String(req.headers?.['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    const proto = xfProto || (req.secure ? 'https' : (req.protocol || 'http'));
    return `${proto}://${host}`;
}

class AuthController {
    async providers(req, res, next) {
        try {
            const info = await authService.getAuthProviders(extractRequestOrigin(req));
            res.json({ success: true, ...info });
        } catch (err) {
            next(err);
        }
    }

    async register(req, res, next) {
        try {
            const { name, username, email, password, role, phone } = req.body;
            const result = await authService.register({ name, username, email, password, role, phone });

            if (result.requiresEmailVerification) {
                return res.status(200).json({
                    success: true,
                    requiresEmailVerification: true,
                    emailSent: result.emailSent,
                    smtpConfigured: result.smtpConfigured,
                    message: 'Account created! Enter the 6-digit verification code sent to your email.',
                    role: result.user.role,
                    user: result.user
                });
            }

            res.cookie('token', result.token, getCookieOptions(req));
            res.json({
                success: true,
                requiresEmailVerification: false,
                message: 'Account registered successfully',
                role: result.user.role,
                user: result.user,
                token: result.token
            });
        } catch (err) {
            next(err);
        }
    }

    async verifyEmail(req, res, next) {
        try {
            const { user, token } = await authService.verifyEmail(req.body);
            res.cookie('token', token, getCookieOptions(req));
            res.json({
                success: true,
                message: 'Email verified successfully! You are now signed in.',
                role: user.role,
                user,
                token
            });
        } catch (err) {
            next(err);
        }
    }

    async resendVerification(req, res, next) {
        try {
            const result = await authService.resendVerificationCode(req.body);
            res.json(result);
        } catch (err) {
            next(err);
        }
    }

    async login(req, res, next) {
        try {
            const { username, password, totpCode } = req.body;
            const { user, token } = await authService.login({ username, password, totpCode });

            res.cookie('token', token, getRoleCookieOptions(req, user.role));
            res.json({
                success: true,
                message: 'Authentication successful',
                role: user.role,
                user,
                token
            });
        } catch (err) {
            if (err.requires2FA) {
                return res.status(401).json({
                    success: false,
                    requires2FA: true,
                    error: err.message
                });
            }
            if (err.code === 'EMAIL_NOT_VERIFIED') {
                return res.status(403).json({
                    success: false,
                    code: 'EMAIL_NOT_VERIFIED',
                    email: err.email || null,
                    error: err.message
                });
            }
            if (err.code === 'LOGIN_CODE_REQUIRED') {
                return res.status(403).json({
                    success: false,
                    requiresLoginCode: true,
                    code: 'LOGIN_CODE_REQUIRED',
                    email: err.email || null,
                    error: err.message
                });
            }
            next(err);
        }
    }

    async adminGateLogin(req, res, next) {
        try {
            const configuredSlug = String(process.env.ADMIN_LOGIN_SLUG || '').trim().replace(/^\/+|\/+$/g, '');
            if (!configuredSlug || !timingSafeSlugEqual(req.params.slug, configuredSlug)) {
                return res.status(404).json({ success: false, error: 'Not found' });
            }
            const { username, password, totpCode } = req.body;
            const { user, token } = await authService.login({ username, password, totpCode, _viaAdminGate: true });
            res.cookie('token', token, getRoleCookieOptions(req, 'admin'));
            res.json({
                success: true,
                message: 'Admin authentication successful',
                role: user.role,
                user,
                token
            });
        } catch (err) {
            if (err.requires2FA) {
                return res.status(401).json({
                    success: false,
                    requires2FA: true,
                    error: err.message
                });
            }
            next(err);
        }
    }

    async get2faStatus(req, res, next) {
        try {
            const status = await authService.get2faStatus(req.user.userId);
            res.json({ success: true, ...status });
        } catch (err) { next(err); }
    }

    async setup2fa(req, res, next) {
        try {
            const data = await authService.setup2fa(req.user.userId);
            res.json({ success: true, ...data });
        } catch (err) { next(err); }
    }

    async enable2fa(req, res, next) {
        try {
            const data = await authService.enable2fa(req.user.userId, req.body);
            res.json({ success: true, message: 'Google Authenticator 2FA enabled!', ...data });
        } catch (err) { next(err); }
    }

    async disable2fa(req, res, next) {
        try {
            const data = await authService.disable2fa(req.user.userId, req.body);
            res.json({ success: true, message: '2FA disabled.', ...data });
        } catch (err) { next(err); }
    }

    async requestLoginCode(req, res, next) {
        try {
            const result = await authService.requestLoginCode(req.body.identifier);
            res.json(result);
        } catch (err) {
            next(err);
        }
    }

    async verifyLoginCode(req, res, next) {
        try {
            const { user, token } = await authService.verifyLoginCode(req.body);
            res.cookie('token', token, getCookieOptions(req));
            res.json({
                success: true,
                message: 'Signed in via Email Verification Code',
                role: user.role,
                user,
                token
            });
        } catch (err) {
            next(err);
        }
    }

    async googleAuth(req, res, next) {
        try {
            const { user, token, isNewUser } = await authService.authenticateWithGoogleCredential(req.body);
            res.cookie('token', token, getCookieOptions(req));
            res.json({
                success: true,
                isNewUser,
                message: isNewUser ? 'Google account registered and signed in' : 'Signed in with Google',
                role: user.role,
                user,
                token
            });
        } catch (err) {
            next(err);
        }
    }

    async googleOAuthStart(req, res, next) {
        const sourcePage = sanitizeSourcePage(req.query.source);
        try {
            const rawRole = String(req.query.role || 'customer').toLowerCase();
            const role = rawRole === 'owner' ? 'owner' : (rawRole === 'driver' ? 'driver' : 'customer');
            const redirectPage = (req.query.redirect && /^[a-z0-9_-]+\.html(\?[^#]*)?(#.*)?$/i.test(String(req.query.redirect)))
                ? String(req.query.redirect)
                : '';
            const reqOrigin = extractRequestOrigin(req);
            const { authUrl, signedState } = await authService.buildGoogleOAuthStartUrl({
                role,
                redirectPage,
                sourcePage: sourcePage.split('?')[0],
                reqOrigin
            });
            res.cookie('oauth_state', signedState, getCookieOptions(req, 10 * 60 * 1000));
            res.redirect(302, authUrl);
        } catch (err) {
            const msg = err?.message || 'Google Sign-In is unavailable.';
            if (req.headers.accept && req.headers.accept.includes('application/json') && !req.headers.accept.includes('text/html')) {
                return next(err);
            }
            const sep = sourcePage.includes('?') ? '&' : '?';
            res.redirect(302, `/${sourcePage}${sep}oauthError=${encodeURIComponent(msg)}`);
        }
    }

    async googleOAuthCallback(req, res, next) {
        const opts = getCookieOptions(req, 0);
        try {
            const expectedState = req.cookies?.oauth_state || '';
            res.clearCookie('oauth_state', {
                httpOnly: opts.httpOnly,
                secure: opts.secure,
                sameSite: opts.sameSite
            });
            const { user, token, redirectPage } = await authService.completeGoogleOAuthCallback({
                code: req.query.code,
                state: req.query.state,
                expectedState,
                oauthError: req.query.error,
                oauthErrorDesc: req.query.error_description,
                reqOrigin: extractRequestOrigin(req)
            });
            res.cookie('token', token, getCookieOptions(req));
            const fallback = (user.role === 'owner' || user.role === 'driver')
                ? 'owner-panel.html'
                : ((user.role === 'admin' || user.role === 'staff') ? 'admin-panel.html' : 'customer-panel.html');
            const dest = sanitizeSafeRedirect(redirectPage, user.role) || fallback;
            res.redirect(302, `/${dest}`);
        } catch (err) {
            console.error('[Auth] Google OAuth callback failed:', err?.message || err);
            const targetPage = sanitizeSourcePage(err?.sourcePage || 'login-sliding.html').split('?')[0];
            const safeReason = err.statusCode && err.statusCode < 500
                ? (err.message || 'Google sign-in failed. Please verify your account or try again.')
                : 'Google sign-in service is temporarily unavailable.';
            res.redirect(302, `/${targetPage}?oauthError=${encodeURIComponent(safeReason)}`);
        }
    }

    async me(req, res, next) {
        try {
            if (!req.user) {
                return res.status(401).json({ success: false, error: 'Not authenticated' });
            }
            const user = await authService.getProfile(req.user.userId);
            const enrichedUser = (user && req.user.role === 'admin')
                ? {
                    ...user,
                    staffRole: req.user.staffRole || user.staffRole || 'Operations Staff',
                    isDeveloperAdmin: Boolean(req.user.isDeveloperAdmin || req.user.staffRole === 'Developer Admin'),
                    staffCapabilities: Array.isArray(req.user.staffCapabilities)
                        ? req.user.staffCapabilities
                        : (Array.isArray(user.staffCapabilities) ? user.staffCapabilities : ['dashboard', 'bookings_read'])
                }
                : user;
            res.json({
                success: true,
                user: enrichedUser
            });
        } catch (err) {
            next(err);
        }
    }

    async exportMyData(req, res, next) {
        try {
            const db = require('../../config/db');
            const auditLogger = require('../../infrastructure/auditLogger');
            const userId = req.user.userId;
            const profile = await authService.getProfile(userId);
            const [bookings, payments, reviews, notifications] = await Promise.all([
                db.queryAll('SELECT id, service, vehicle, pickupLocation, dropoffLocation, dateTime, status, paymentStatus, customerTotalPrice, createdAt FROM bookings WHERE customerId = ? OR ownerId = ? OR driverId = ? ORDER BY createdAt DESC LIMIT 500', [userId, userId, userId]).catch(() => []),
                db.queryAll('SELECT id, bookingId, amount, currency, mode, provider, status, createdAt FROM payments WHERE customerId = ? ORDER BY createdAt DESC LIMIT 500', [userId]).catch(() => []),
                db.queryAll('SELECT id, bookingId, rating, category, comment, createdAt FROM reviews WHERE customerId = ? ORDER BY createdAt DESC LIMIT 200', [userId]).catch(() => []),
                db.queryAll('SELECT id, title, message, type, createdAt FROM notifications WHERE userId = ? ORDER BY createdAt DESC LIMIT 200', [userId]).catch(() => [])
            ]);

            await auditLogger.log({
                actorId: userId,
                actorRole: req.user.role || 'customer',
                action: 'USER_EXPORTED_PERSONAL_DATA',
                entityType: 'user_privacy',
                entityId: userId,
                summary: `User ${userId} exported personal data archive`,
                ip: req.ip
            });

            const archive = {
                exportedAt: new Date().toISOString(),
                platform: 'Rownaa Official',
                profile,
                bookings,
                payments,
                reviews,
                notifications
            };
            res.setHeader('Content-Disposition', 'attachment; filename="rownaa-my-data.json"');
            res.json({ success: true, data: archive });
        } catch (err) {
            next(err);
        }
    }

    async deleteMyAccount(req, res, next) {
        try {
            const bcrypt = require('bcryptjs');
            const db = require('../../config/db');
            const cache = require('../../infrastructure/cache');
            const auditLogger = require('../../infrastructure/auditLogger');
            const userId = req.user.userId;

            if (req.user.role === 'admin') {
                return res.status(403).json({
                    success: false,
                    error: 'Administrator accounts cannot be self-deleted. Use Roles & Users management instead.'
                });
            }

            const confirmText = String(req.body?.confirmText || '').trim().toUpperCase();
            if (confirmText !== 'DELETE MY ACCOUNT') {
                return res.status(400).json({
                    success: false,
                    error: 'Please type DELETE MY ACCOUNT to confirm permanent account deactivation.'
                });
            }

            const row = await db.queryOne('SELECT id, password, role FROM users WHERE id = ?', [userId]);
            if (!row) {
                return res.status(404).json({ success: false, error: 'Account not found.' });
            }

            if (row.password) {
                const pwd = String(req.body?.currentPassword || '');
                const ok = pwd ? await bcrypt.compare(pwd, row.password) : false;
                if (!ok) {
                    return res.status(400).json({ success: false, error: 'Current password is required and must match.' });
                }
            }

            const nowIso = new Date().toISOString();
            const anonTag = `deleted-${String(userId).slice(-8)}-${Date.now()}`;
            await db.execute(
                `UPDATE users
                 SET status = 'deactivated',
                     deletedAt = ?,
                     deletedBy = ?,
                     name = 'Deleted User',
                     phone = NULL,
                     address = NULL,
                     email = ?,
                     tokenVersion = COALESCE(tokenVersion, 1) + 1
                 WHERE id = ?`,
                [nowIso, userId, `${anonTag}@deleted.rownaa.local`, userId]
            );
            await cache.del(`auth:user:${userId}`);

            await auditLogger.log({
                actorId: userId,
                actorRole: row.role || 'customer',
                action: 'USER_SELF_DELETED_ACCOUNT',
                entityType: 'user_privacy',
                entityId: userId,
                summary: `User ${userId} self-deactivated and anonymized account (financial audit records preserved)`,
                ip: req.ip
            });

            const opts = getCookieOptions(req);
            res.clearCookie('token', { httpOnly: opts.httpOnly, secure: opts.secure, sameSite: opts.sameSite, path: '/' });
            res.clearCookie('rownaa_token', { httpOnly: opts.httpOnly, secure: opts.secure, sameSite: opts.sameSite, path: '/' });

            res.json({
                success: true,
                message: 'Your account has been deactivated and personal profile details anonymized.'
            });
        } catch (err) {
            next(err);
        }
    }

    async logout(req, res) {
        if (req.user && req.user.userId) {
            try {
                const db = require('../../config/db');
                const cache = require('../../infrastructure/cache');
                await db.execute(
                    'UPDATE users SET tokenVersion = COALESCE(tokenVersion, 1) + 1 WHERE id = ?',
                    [req.user.userId]
                );
                await cache.del(`auth:user:${req.user.userId}`);
            } catch (_) { }
        }
        const opts = getCookieOptions(req);
        res.clearCookie('token', {
            httpOnly: opts.httpOnly,
            secure: opts.secure,
            sameSite: opts.sameSite,
            path: '/'
        });
        res.clearCookie('rownaa_token', {
            httpOnly: opts.httpOnly,
            secure: opts.secure,
            sameSite: opts.sameSite,
            path: '/'
        });
        res.json({
            success: true,
            message: 'Session closed successfully'
        });
    }

    async forgotPassword(req, res, next) {
        try {
            const result = await authService.requestPasswordReset(req.body?.identifier || req.body?.username || req.body?.email || req.body?.phone);
            res.json(result);
        } catch (err) {
            next(err);
        }
    }

    async resetPassword(req, res, next) {
        try {
            const result = await authService.resetPassword(req.body);
            res.json(result);
        } catch (err) {
            next(err);
        }
    }

    async changePassword(req, res, next) {
        try {
            const result = await authService.changePassword(req.user.userId, req.body);
            res.json(result);
        } catch (err) {
            next(err);
        }
    }
    async getBlockedLogins(req, res, next) {
        try {
            const blocked = authService.getBlockedLogins();
            res.json({ success: true, count: blocked.length, blocked });
        } catch (err) { next(err); }
    }

    async unblockLogin(req, res, next) {
        try {
            const target = req.body?.key || req.body?.identifier || req.params?.identifier || '';
            const result = authService.unblockLogin(target);
            if (typeof req.app?.locals?.clearAuthBuckets === 'function') {
                req.app.locals.clearAuthBuckets();
            }
            res.json({ success: true, message: 'Account restriction cleared.', ...result });
        } catch (err) { next(err); }
    }
}

module.exports = new AuthController();
