const auditLogger = require('../infrastructure/auditLogger');
const runtimeWatchdog = require('../infrastructure/runtimeWatchdog');
const { NODE_ENV, TRUST_PROXY } = require('../config/env');

/**
 * Rownaa Application-Level Web Application Firewall (WAF) & Intrusion Prevention Shield
 *
 * Inspired by OWASP ModSecurity CRS (932/941/942), CrowdSec strike/ban engine,
 * and OWASP Cheat Sheet Series defensive guidelines.
 *
 * Designed for:
 *  - High-confidence threat blocking (SQLi, XSS, Path Traversal, Prototype Pollution,
 *    Null Bytes, Cloud SSRF Metadata, Command Injection, Honey-Path Scanner Traps)
 *  - Automatic temporary IP banning after repeated strikes (with Admin unban support)
 *  - Zero false positives on legitimate Bangla text, addresses, passwords, or photo uploads
 */

const MAX_BUCKETS = 10000;
const MAX_RECENT_EVENTS = 100;
const MAX_URL_LENGTH = 4096;
const MAX_JSON_DEPTH = 12;
const MAX_JSON_ARRAY_LENGTH = 2000;
const HPP_SENSITIVE_PARAMS = new Set(['id', 'userid', 'bookingid', 'role', 'status', 'amount', 'token', 'code', 'email', 'phone', 'ip']);

const STRIKE_WINDOW_MS = Math.max(60_000, Number(process.env.WAF_STRIKE_WINDOW_MS) || 15 * 60 * 1000);
const STRIKE_THRESHOLD = Math.max(2, Number(process.env.WAF_STRIKE_THRESHOLD) || 5);
const BAN_DURATION_MS = Math.max(60_000, (Number(process.env.WAF_BAN_MINUTES) || 30) * 60 * 1000);

// Bounded state stores
const strikesByIp = new Map(); // ip -> { count, resetAt, reasons: [] }
const bannedIps = new Map();   // ip -> { bannedAt, expiresAt, strikes, lastReason }
const recentEvents = [];       // ring buffer of recent WAF blocks
const stats = {
    startedAt: new Date().toISOString(),
    totalBlocked: 0,
    totalBansIssued: 0,
    blockedByRule: {}
};

const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [ip, entry] of strikesByIp.entries()) {
        if (now > entry.resetAt) strikesByIp.delete(ip);
    }
    for (const [ip, entry] of bannedIps.entries()) {
        if (now > entry.expiresAt) bannedIps.delete(ip);
    }
    for (const [ip, entry] of authFailureByIp.entries()) {
        if (now > entry.resetAt) authFailureByIp.delete(ip);
    }
}, 5 * 60 * 1000);
if (cleanupTimer.unref) cleanupTimer.unref();

// Fields skipped from payload regex inspection (validated by dedicated parsers/validators)
const SKIP_VALUE_KEYS = new Set([
    'password',
    'newPassword',
    'currentPassword',
    'confirmPassword',
    'adminPassword',
    'fileBase64',
    'backupBase64',
    'imageDataUrl',
    'dataUrl',
    'photoDataUrl',
    'nidFront',
    'nidBack',
    'drivingLicensePhoto',
    'vehiclePhoto',
    'fitnessDoc',
    'taxTokenDoc',
    'routePermitDoc',
    'registrationDoc'
]);

const FORBIDDEN_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// Honey-paths commonly targeted by automated scanners & exploit bots
const HONEY_PATH_PATTERNS = [
    /^\/(wp-admin|wp-login\.php|wp-content|wp-includes|xmlrpc\.php)(\/|$)/i,
    /^\/(phpmyadmin|pma|myadmin|adminer\.php)(\/|$)/i,
    /^\/(\.env|\.git|\.svn|\.hg|\.htaccess|\.htpasswd)(\/|$)/i,
    /^\/(actuator|cgi-bin|vendor\/phpunit|boaform|HNAP1|solr\/admin)(\/|$)/i,
    /\/(etc\/passwd|etc\/shadow|win\.ini|boot\.ini|proc\/self\/environ)/i,
    /\.(php|asp|aspx|jsp|cgi)$/i
];

// High-confidence attack signatures (tuned to avoid false positives on normal user text)
const PAYLOAD_RULES = [
    {
        id: 'WAF_NULL_BYTE',
        label: 'Null Byte Injection',
        strikes: 2,
        regex: /(?:\x00|%00)/i
    },
    {
        id: 'WAF_SQLI_UNION',
        label: 'SQL Injection (UNION SELECT)',
        strikes: 2,
        regex: /\bUNION\s+(?:ALL\s+)?SELECT\b/i
    },
    {
        id: 'WAF_SQLI_STACKED',
        label: 'SQL Injection (Stacked Query)',
        strikes: 2,
        regex: /;\s*(?:DROP|ALTER|TRUNCATE|DELETE|INSERT|UPDATE)\s+(?:TABLE|DATABASE|FROM|INTO)\b/i
    },
    {
        id: 'WAF_SQLI_BOOLEAN',
        label: 'SQL Injection (Boolean Tautology)',
        strikes: 1,
        regex: /(?:['"]\s*(?:OR|AND)\s+['"]?\d+['"]?\s*=\s*['"]?\d+|['"]\s*OR\s+['"][a-z0-9_]{1,12}['"]\s*=\s*['"][a-z0-9_]{1,12}['"])/i
    },
    {
        id: 'WAF_SQLI_TIMING',
        label: 'SQL Injection (Time-Based / Schema Probe)',
        strikes: 2,
        regex: /\b(?:SLEEP|BENCHMARK|PG_SLEEP)\s*\(\s*\d+|\bWAITFOR\s+DELAY\b|\b(?:LOAD_FILE|INTO\s+OUTFILE|INFORMATION_SCHEMA\.TABLES|SQLITE_MASTER)\b/i
    },
    {
        id: 'WAF_XSS_SCRIPT',
        label: 'Cross-Site Scripting (Script Tag)',
        strikes: 2,
        regex: /<\s*script\b[^>]*>|<\s*\/\s*script\s*>/i
    },
    {
        id: 'WAF_XSS_EVENT',
        label: 'Cross-Site Scripting (Inline Event / URI)',
        strikes: 1,
        regex: /(?:<\s*(?:img|svg|iframe|object|embed|body|details|math)\b[^>]*\bon[a-z]{3,20}\s*=|\b(?:javascript|vbscript)\s*:\s*(?:alert|prompt|confirm|eval|fetch|document\.|window\.|void))/i
    },
    {
        id: 'WAF_SSRF_METADATA',
        label: 'Cloud Metadata SSRF Probe',
        strikes: 2,
        regex: /(?:169\.254\.169\.254|metadata\.google\.internal|100\.100\.100\.200)/i
    },
    {
        id: 'WAF_CMDI_SHELL',
        label: 'OS Command Injection Probe',
        strikes: 2,
        regex: /(?:\$\(\s*(?:curl|wget|bash|sh|nc|ncat|python|perl|powershell|cmd)\b|`\s*(?:cat|id|whoami|uname|curl|wget)\b|(?:;|\|\||&&)\s*(?:cat\s+\/etc\/passwd|rm\s+-rf\s+\/|wget\s+http|curl\s+http|bash\s+-i|powershell\s+-e))/i
    }
];

const PATH_TRAVERSAL_REGEX = /(?:\.\.[\\/]|%2e%2e(?:%2f|%5c|\/|\\)|%252e%252e|::\$data)/i;
const BAD_SCANNER_UA_REGEX = /\b(sqlmap|nikto|acunetix|netsparker|nessus|masscan|zgrab|wpscan|dirbuster|gobuster|ffuf|nuclei|havij|commix|hydra)\b/i;
const AUTOMATED_BOT_FORM_UA_REGEX = /\b(scrapy|python-requests|python-urllib|go-http-client|libwww-perl|curl\/|wget\/|httpclient|aiohttp)\b/i;
const PUBLIC_FORM_ROUTES = new Set([
    '/api/auth/register',
    '/api/auth/forgot-password',
    '/api/fleet-registry/register',
    '/api/drivers/apply'
]);
const authFailureByIp = new Map(); // ip -> { count, resetAt }
const AUTH_PROBE_THRESHOLD = Math.max(5, Number(process.env.WAF_AUTH_PROBE_THRESHOLD) || 8);

function getClientIp(req) {
    if (NODE_ENV === 'test' && req.headers['x-waf-sim-ip']) {
        return String(req.headers['x-waf-sim-ip']).trim().slice(0, 64);
    }
    if (TRUST_PROXY) {
        const doIp = String(req.headers['do-connecting-ip'] || '').split(',')[0].trim();
        if (doIp) return doIp.slice(0, 64);
        const cfIp = String(req.headers['cf-connecting-ip'] || '').split(',')[0].trim();
        if (cfIp) return cfIp.slice(0, 64);
    }
    return String(req.ip || req.socket?.remoteAddress || 'unknown').trim();
}

function isTestLoopback(ip) {
    if (NODE_ENV !== 'test') return false;
    return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1' || ip === 'unknown';
}

function evictOldest(map) {
    while (map.size >= MAX_BUCKETS) {
        const oldestKey = map.keys().next().value;
        if (!oldestKey) break;
        map.delete(oldestKey);
    }
}

function recordBlock(req, ip, ruleId, label, strikeWeight = 1, detail = '') {
    const now = Date.now();
    stats.totalBlocked += 1;
    stats.blockedByRule[ruleId] = (stats.blockedByRule[ruleId] || 0) + 1;

    const event = {
        timestamp: new Date(now).toISOString(),
        ip,
        method: req.method,
        path: String(req.originalUrl || req.url || '').slice(0, 200),
        ruleId,
        label,
        detail: String(detail || '').slice(0, 140)
    };
    recentEvents.unshift(event);
    if (recentEvents.length > MAX_RECENT_EVENTS) recentEvents.pop();

    // Update strike counter & auto-ban if threshold exceeded (skip loopback in unit tests)
    let newlyBanned = false;
    if (!isTestLoopback(ip)) {
        evictOldest(strikesByIp);
        const entry = strikesByIp.get(ip) || { count: 0, resetAt: now + STRIKE_WINDOW_MS, reasons: [] };
        if (now > entry.resetAt) {
            entry.count = 0;
            entry.resetAt = now + STRIKE_WINDOW_MS;
            entry.reasons = [];
        }
        entry.count += strikeWeight;
        entry.reasons.push(ruleId);
        if (entry.reasons.length > 10) entry.reasons.shift();
        strikesByIp.set(ip, entry);

        if (entry.count >= STRIKE_THRESHOLD && !bannedIps.has(ip)) {
            evictOldest(bannedIps);
            bannedIps.set(ip, {
                bannedAt: new Date(now).toISOString(),
                expiresAt: now + BAN_DURATION_MS,
                strikes: entry.count,
                lastReason: `${ruleId}: ${label}`
            });
            stats.totalBansIssued += 1;
            newlyBanned = true;
        }
    }

    // Ship structured NDJSON security log for Loki / Elastic Beats / Wazuh ingestion
    runtimeWatchdog.writeSecurityEvent(
        newlyBanned ? 'WAF_IP_BANNED' : 'WAF_REQUEST_BLOCKED',
        newlyBanned ? 'high' : 'medium',
        { ip, method: req.method, path: event.path, ruleId, label, detail: event.detail }
    );

    // Async audit log (never block HTTP response)
    auditLogger.log({
        actorId: req.user?.id || 'anonymous',
        actorRole: req.user?.role || 'guest',
        action: newlyBanned ? 'WAF_IP_BANNED' : 'WAF_REQUEST_BLOCKED',
        entityType: 'security_waf',
        entityId: ruleId,
        summary: newlyBanned
            ? `Auto-banned IP ${ip} after repeated WAF violations (${label})`
            : `Blocked ${req.method} ${event.path} (${label})`,
        metadata: { ruleId, label, detail: event.detail, newlyBanned },
        ip
    }).catch(() => {});

    return newlyBanned;
}

function inspectString(str, contextLabel) {
    if (typeof str !== 'string' || str.length === 0) return null;
    // Skip genuine base64 image data URIs (verified separately by magic-byte inspector)
    if (str.startsWith('data:image/') && str.includes(';base64,')) {
        if (str.includes('\x00')) {
            return { id: 'WAF_NULL_BYTE', label: 'Null Byte Injection', strikes: 2, detail: contextLabel };
        }
        return null;
    }
    const sample = str.length > 8192 ? str.slice(0, 8192) : str;
    for (const rule of PAYLOAD_RULES) {
        if (rule.regex.test(sample)) {
            return { id: rule.id, label: rule.label, strikes: rule.strikes, detail: contextLabel };
        }
    }
    return null;
}

function inspectObject(value, pathLabel = 'body', depth = 0) {
    if (value === null || value === undefined) return null;
    if (depth > MAX_JSON_DEPTH) {
        return {
            id: 'WAF_JSON_DEPTH_DOS',
            label: 'Excessive JSON Nesting Depth',
            strikes: 1,
            detail: pathLabel
        };
    }
    if (typeof value === 'string') {
        return inspectString(value, pathLabel);
    }
    if (Array.isArray(value)) {
        if (value.length > MAX_JSON_ARRAY_LENGTH) {
            return {
                id: 'WAF_ARRAY_BOMB_DOS',
                label: 'Oversized JSON Array Blocked',
                strikes: 2,
                detail: `${pathLabel}(len=${value.length})`
            };
        }
        const limit = Math.min(value.length, 250);
        for (let i = 0; i < limit; i++) {
            const hit = inspectObject(value[i], `${pathLabel}[${i}]`, depth + 1);
            if (hit) return hit;
        }
        return null;
    }
    if (typeof value === 'object') {
        const keys = Object.keys(value);
        for (const key of keys) {
            if (FORBIDDEN_OBJECT_KEYS.has(key)) {
                return {
                    id: 'WAF_PROTOTYPE_POLLUTION',
                    label: 'Prototype Pollution Key Blocked',
                    strikes: 2,
                    detail: `${pathLabel}.${key}`
                };
            }
            const val = value[key];
            if (SKIP_VALUE_KEYS.has(key)) {
                if (typeof val === 'string' && (val.includes('\x00') || val.includes('%00'))) {
                    return { id: 'WAF_NULL_BYTE', label: 'Null Byte Injection', strikes: 2, detail: `${pathLabel}.${key}` };
                }
                continue;
            }
            const hit = inspectObject(val, `${pathLabel}.${key}`, depth + 1);
            if (hit) return hit;
        }
    }
    return null;
}

/**
 * Layer 1 & 2 Pre-Parser WAF Middleware:
 * Runs BEFORE body parsers & static routes to stop banned IPs, bad scanners,
 * oversized URLs, host header smuggling, path traversal, and honey-path probes immediately.
 */
function wafPreCheck(req, res, next) {
    const ip = getClientIp(req);
    const now = Date.now();

    // 1. Check active IP ban
    const ban = bannedIps.get(ip);
    if (ban) {
        if (now < ban.expiresAt) {
            const retrySec = Math.max(1, Math.ceil((ban.expiresAt - now) / 1000));
            res.setHeader('Retry-After', String(retrySec));
            return res.status(403).json({
                success: false,
                error: 'Access temporarily blocked by Rownaa Security Firewall.'
            });
        }
        bannedIps.delete(ip);
    }

    // 2. Host header sanity (blocks CRLF / host smuggling)
    const host = String(req.headers.host || '');
    if (host && (/[\r\n\s@]/.test(host) || host.length > 255)) {
        recordBlock(req, ip, 'WAF_HOST_HEADER', 'Malformed Host Header', 2, 'host');
        return res.status(400).json({ success: false, error: 'Blocked by security firewall.' });
    }

    // 3. Oversized URL DoS check
    const rawUrl = String(req.originalUrl || req.url || '');
    if (rawUrl.length > MAX_URL_LENGTH) {
        recordBlock(req, ip, 'WAF_URL_TOO_LONG', 'Oversized Request URL', 1, `len=${rawUrl.length}`);
        return res.status(414).json({ success: false, error: 'Request URI too long.' });
    }

    // 4. Known automated exploit scanner User-Agent check + Anubis-style bot shield on public forms
    const ua = String(req.headers['user-agent'] || '');
    if (ua && BAD_SCANNER_UA_REGEX.test(ua)) {
        recordBlock(req, ip, 'WAF_SCANNER_UA', 'Blocked Automated Exploit Scanner', 2, ua.slice(0, 60));
        return res.status(403).json({ success: false, error: 'Forbidden by security firewall.' });
    }
    if (
        NODE_ENV === 'production' &&
        req.method === 'POST' &&
        PUBLIC_FORM_ROUTES.has(String(req.path || '')) &&
        (!ua || AUTOMATED_BOT_FORM_UA_REGEX.test(ua))
    ) {
        recordBlock(req, ip, 'WAF_BOT_SHIELD', 'Automated Bot Blocked on Public Form', 1, ua.slice(0, 60) || 'empty-ua');
        return res.status(403).json({ success: false, error: 'Automated bot submissions are not allowed.' });
    }

    // 5. Decode URL safely & check path traversal / null byte
    let decodedUrl = rawUrl;
    try {
        decodedUrl = decodeURIComponent(rawUrl);
    } catch (_) {
        recordBlock(req, ip, 'WAF_MALFORMED_URI', 'Malformed Encoded URI', 1, 'decodeURIComponent');
        return res.status(400).json({ success: false, error: 'Invalid URL encoding.' });
    }

    if (rawUrl.includes('%00') || decodedUrl.includes('\x00')) {
        recordBlock(req, ip, 'WAF_NULL_BYTE', 'Null Byte in URL', 2, 'url');
        return res.status(403).json({ success: false, error: 'Forbidden by security firewall.' });
    }

    if (PATH_TRAVERSAL_REGEX.test(rawUrl) || PATH_TRAVERSAL_REGEX.test(decodedUrl)) {
        recordBlock(req, ip, 'WAF_PATH_TRAVERSAL', 'Path Traversal Attempt', 2, 'url');
        return res.status(403).json({ success: false, error: 'Forbidden by security firewall.' });
    }

    // 6. Honey-path scanner trap (e.g. /wp-login.php, /.env, /phpmyadmin, /.git)
    const pathname = String(req.path || decodedUrl.split('?')[0] || '');
    if (HONEY_PATH_PATTERNS.some((rx) => rx.test(pathname))) {
        recordBlock(req, ip, 'WAF_HONEY_PATH', 'Blocked Scanner / Sensitive File Probe', 2, pathname);
        return res.status(403).json({ success: false, error: 'Forbidden' });
    }

    // 7. Inspect query string for SQLi/XSS/CMDi/SSRF + HTTP Parameter Pollution (HPP)
    const queryIndex = decodedUrl.indexOf('?');
    if (queryIndex !== -1) {
        const queryPart = decodedUrl.slice(queryIndex + 1);
        const queryHit = inspectString(queryPart, 'query');
        if (queryHit) {
            recordBlock(req, ip, queryHit.id, queryHit.label, queryHit.strikes, queryHit.detail);
            return res.status(403).json({ success: false, error: 'Request blocked by Rownaa Security Firewall.' });
        }
        // Block HTTP Parameter Pollution (duplicate sensitive parameters like ?role=user&role=admin)
        const seenParams = new Set();
        for (const pair of queryPart.split('&')) {
            const eqIdx = pair.indexOf('=');
            const rawKey = (eqIdx === -1 ? pair : pair.slice(0, eqIdx)).trim().toLowerCase();
            if (!rawKey) continue;
            if (HPP_SENSITIVE_PARAMS.has(rawKey) && seenParams.has(rawKey)) {
                recordBlock(req, ip, 'WAF_HPP_DUPLICATE_PARAM', 'HTTP Parameter Pollution Blocked', 1, rawKey);
                return res.status(400).json({ success: false, error: 'Duplicate sensitive query parameter rejected.' });
            }
            seenParams.add(rawKey);
        }
    }

    // 8. Strict Content-Type check on API write requests with body (blocks text/plain CSRF bypasses;
    //    allows navigator.sendBeacon text/plain JSON strictly on /api/analytics/track)
    if (
        (req.path === '/api' || req.path.startsWith('/api/')) &&
        ['POST', 'PUT', 'PATCH'].includes(req.method) &&
        !req.path.startsWith('/api/payments/callback/') &&
        !req.path.startsWith('/api/payments/ipn/') &&
        req.path !== '/api/analytics/track'
    ) {
        const contentLen = Number(req.headers['content-length'] || 0);
        const contentType = String(req.headers['content-type'] || '').toLowerCase();
        if (contentLen > 0 && contentType && !/^(application\/json|application\/x-www-form-urlencoded|multipart\/form-data)\b/.test(contentType)) {
            recordBlock(req, ip, 'WAF_INVALID_CONTENT_TYPE', 'Disallowed API Content-Type', 1, contentType.slice(0, 50));
            return res.status(415).json({ success: false, error: 'Unsupported Content-Type for API mutation.' });
        }
    }

    next();
}

/**
 * Layer 3 Post-Parser Body Inspection Middleware:
 * Runs AFTER express.json / express.urlencoded to inspect parsed JSON/form bodies.
 */
function wafBodyCheck(req, res, next) {
    if (!req.body || typeof req.body !== 'object') return next();
    // Skip raw payment gateway form callbacks (verified by HMAC/server-to-server validation)
    if (req.path.startsWith('/api/payments/callback/') || req.path.startsWith('/api/payments/ipn/')) {
        return next();
    }
    const ip = getClientIp(req);
    // Anubis-style hidden honeypot field trap (blocks automated spam bots filling hidden fields)
    if (
        (typeof req.body._hp_website === 'string' && req.body._hp_website.trim().length > 0) ||
        (typeof req.body.hp_trap === 'string' && req.body.hp_trap.trim().length > 0)
    ) {
        recordBlock(req, ip, 'WAF_HONEYPOT_BOT', 'Automated Bot Triggered Honeypot Trap', 2, '_hp_website');
        return res.status(403).json({
            success: false,
            error: 'Request blocked by Rownaa Security Firewall.'
        });
    }
    const hit = inspectObject(req.body, 'body', 0);
    if (hit) {
        recordBlock(req, ip, hit.id, hit.label, hit.strikes, hit.detail);
        return res.status(403).json({
            success: false,
            error: 'Request blocked by Rownaa Security Firewall.'
        });
    }
    next();
}

function getStatus() {
    const now = Date.now();
    const activeBans = [];
    for (const [ip, info] of bannedIps.entries()) {
        if (now < info.expiresAt) {
            activeBans.push({
                ip,
                bannedAt: info.bannedAt,
                expiresAt: new Date(info.expiresAt).toISOString(),
                remainingSeconds: Math.ceil((info.expiresAt - now) / 1000),
                strikes: info.strikes,
                lastReason: info.lastReason
            });
        } else {
            bannedIps.delete(ip);
        }
    }
    return {
        active: true,
        policy: {
            strikeThreshold: STRIKE_THRESHOLD,
            strikeWindowMinutes: Math.round(STRIKE_WINDOW_MS / 60000),
            banDurationMinutes: Math.round(BAN_DURATION_MS / 60000),
            maxUrlLength: MAX_URL_LENGTH,
            maxJsonDepth: MAX_JSON_DEPTH
        },
        stats: {
            ...stats,
            activeBanCount: activeBans.length,
            trackedStrikeIps: strikesByIp.size
        },
        activeBans,
        recentEvents: recentEvents.slice(0, 30)
    };
}

/**
 * Layer 4 Behavioral Response Observer (CrowdSec / Wazuh style):
 * Watches repeated 401 auth failures & 403 admin probes from the same IP and auto-strikes/bans.
 */
function wafResponseObserver(req, res, next) {
    res.on('finish', () => {
        const status = res.statusCode;
        const p = String(req.path || '');
        const isAuthFail = (status === 400 || status === 401 || status === 429) && (
            p === '/api/auth/login' ||
            p === '/api/login' ||
            p.startsWith('/api/auth/verify-') ||
            p === '/api/auth/reset-password'
        );
        const isAdminProbe = !req.user && (status === 401 || status === 403) && (
            p.startsWith('/api/settings/db/') ||
            p.startsWith('/api/settings/audit-logs') ||
            p.startsWith('/api/settings/security/')
        );
        if (!isAuthFail && !isAdminProbe) return;

        const ip = getClientIp(req);
        if (isTestLoopback(ip)) return;

        const now = Date.now();
        evictOldest(authFailureByIp);
        const entry = authFailureByIp.get(ip) || { count: 0, resetAt: now + STRIKE_WINDOW_MS };
        if (now > entry.resetAt) {
            entry.count = 0;
            entry.resetAt = now + STRIKE_WINDOW_MS;
        }
        entry.count += 1;
        authFailureByIp.set(ip, entry);

        if (entry.count >= AUTH_PROBE_THRESHOLD) {
            entry.count = 0;
            recordBlock(req, ip, 'WAF_BRUTEFORCE_BEHAVIOR', 'Repeated Unauthorized Auth / Admin Probing', STRIKE_THRESHOLD, `${status} on ${p}`);
        }
    });
    next();
}

function unbanIp(ip) {
    const cleanIp = String(ip || '').trim();
    if (!cleanIp) return false;
    const existed = bannedIps.delete(cleanIp);
    strikesByIp.delete(cleanIp);
    authFailureByIp.delete(cleanIp);
    return existed;
}

function resetState() {
    strikesByIp.clear();
    bannedIps.clear();
    authFailureByIp.clear();
    recentEvents.length = 0;
    stats.totalBlocked = 0;
    stats.totalBansIssued = 0;
    stats.blockedByRule = {};
}

module.exports = {
    wafPreCheck,
    wafBodyCheck,
    wafResponseObserver,
    getStatus,
    unbanIp,
    resetState
};
