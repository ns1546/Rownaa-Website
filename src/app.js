const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const path = require('path');
const fs = require('fs');
const helmet = require('helmet');

const { ALLOWED_ORIGINS, NODE_ENV, COOKIE_SECRET, TRUST_PROXY, APP_URL, PAYMENT_GATEWAYS } = require('./config/env');
const db = require('./config/db');
const { errorHandler } = require('./middlewares/errorHandler');
const wafShield = require('./middlewares/wafShield');
const metricsCollector = require('./infrastructure/metricsCollector');
const authRoutes = require('./modules/auth/auth.routes');
const bookingsRoutes = require('./modules/bookings/bookings.routes');
const inventoryRoutes = require('./modules/inventory/inventory.routes');
const pricingRoutes = require('./modules/pricing/pricing.routes');
const usersRoutes = require('./modules/users/users.routes');
const notificationsRoutes = require('./modules/notifications/notifications.routes');
const reviewsRoutes = require('./modules/reviews/reviews.routes');
const dispatchRoutes = require('./modules/dispatch/dispatch.routes');
const telemetryRoutes = require('./modules/telemetry/telemetry.routes');
const analyticsRoutes = require('./modules/analytics/analytics.routes');
const driversRoutes = require('./modules/drivers/drivers.routes');
const smsRoutes = require('./modules/sms/sms.routes');
const emailRoutes = require('./modules/email/email.routes');
const adsRoutes = require('./modules/ads/ads.routes');
const fleetRegistryRoutes = require('./modules/fleetRegistry/fleetRegistry.routes');
const paymentsRoutes = require('./modules/payments/payments.routes');
const vouchersRoutes = require('./modules/vouchers/vouchers.routes');
const exportsRoutes = require('./modules/exports/exports.routes');
const trashRoutes = require('./modules/trash/trash.routes');
const mediaRoutes = require('./modules/platform/media.routes');
const {
    subscriptionsRoutes,
    settingsRoutes,
    payoutsRoutes,
    alertsRoutes
} = require('./modules/platform/platform.routes');

const app = express();
app.disable('x-powered-by');
app.locals.clearAuthBuckets = () => authBuckets.clear();
app.locals.resetWaf = () => wafShield.resetState();

if (TRUST_PROXY) {
    app.set('trust proxy', typeof TRUST_PROXY === 'number' ? TRUST_PROXY : 1);
}

function getClientIpKey(req) {
    if (TRUST_PROXY) {
        const doIp = String(req.headers['do-connecting-ip'] || '').split(',')[0].trim();
        if (doIp) return doIp;
        const cfIp = String(req.headers['cf-connecting-ip'] || '').split(',')[0].trim();
        if (cfIp) return cfIp;
    }
    return req.ip || req.connection?.remoteAddress || 'unknown';
}

function isSameHostOrigin(origin, req) {
    try {
        const parsed = new URL(origin);
        const reqHost = String(req.get('host') || '').split(',')[0].trim().toLowerCase();
        const xfHost = TRUST_PROXY ? String(req.headers['x-forwarded-host'] || '').split(',')[0].trim().toLowerCase() : '';
        const origHost = String(parsed.host || '').toLowerCase();
        return Boolean(origHost && ((reqHost && origHost === reqHost) || (xfHost && origHost === xfHost)));
    } catch (_) {
        return false;
    }
}

// Security Headers (enable HSTS only when served over HTTPS)
const isHttpsApp = String(APP_URL || '').trim().toLowerCase().startsWith('https://');
app.use(helmet({
    contentSecurityPolicy: false, // Allow external fonts, CDNs, and inline scripts
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' }, // Allow fleet images cleanly across email previews, localhost, 127.0.0.1, and webmail clients
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }, // Required for Google Sign-In GSI popup postMessage
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    hsts: isHttpsApp ? undefined : false
}));
app.use((req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self), payment=(self)');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    // Targeted CSP blocking clickjacking, Flash/object injection, <base> hijacking & rogue form exfiltration
    const allowSandboxPay = NODE_ENV !== 'production' || !PAYMENT_GATEWAYS?.sslcommerz?.isLive;
    const formActionHosts = allowSandboxPay
        ? "'self' https://sandbox.sslcommerz.com https://securepay.sslcommerz.com"
        : "'self' https://securepay.sslcommerz.com";
    res.setHeader(
        'Content-Security-Policy',
        `frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action ${formActionHosts}`
    );
    if (req.path === '/api' || req.path.startsWith('/api/')) {
        // OWASP Session Management: never allow browsers or shared proxies to cache sensitive API payloads
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
    }
    next();
});

// Live Observability Metrics & Behavioral Firewall Observer (Prometheus/Grafana/CrowdSec style)
app.use(metricsCollector.metricsMiddleware);
app.use(wafShield.wafResponseObserver);

// Application-Level Web Firewall (Pre-Parser: IP Ban, Bad Scanner, Path Traversal, Honey-Path & Query Shield)
app.use(wafShield.wafPreCheck);

// Hardened CORS Configuration (allows explicit ALLOWED_ORIGINS + safe exact same-host requests)
const allowedOriginSet = new Set(ALLOWED_ORIGINS.map(o => String(o || '').trim().replace(/\/+$/, '')).filter(Boolean));
app.use(cors((req, callback) => {
    if (req.path.startsWith('/api/payments/callback/') || req.path.startsWith('/api/payments/ipn/')) {
        // Gateway form POST redirects & webhooks do not need CORS credentials; never reject them with 500
        return callback(null, { origin: false });
    }
    const origin = req.headers.origin;
    const normalizedOrigin = origin ? String(origin).trim().replace(/\/+$/, '') : '';
    if (!origin || allowedOriginSet.has(normalizedOrigin) || isSameHostOrigin(origin, req)) {
        return callback(null, { origin: true, credentials: true, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] });
    }
    if (NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalizedOrigin)) {
        return callback(null, { origin: true, credentials: true, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'] });
    }
    const corsErr = new Error('CORS origin not allowed');
    corsErr.statusCode = 403;
    return callback(corsErr);
}));

// Lightweight In-Memory Rate Limiters (Brute-Force + API Flood Defense — Bounded Eviction)
const authBuckets = new Map();
const apiBuckets = new Map();
const authBucketCleanup = setInterval(() => {
    const now = Date.now();
    for (const [k, entry] of authBuckets.entries()) {
        if (now > entry.resetAt) authBuckets.delete(k);
    }
    for (const [k, entry] of apiBuckets.entries()) {
        if (now > entry.resetAt) apiBuckets.delete(k);
    }
}, 5 * 60 * 1000);
if (authBucketCleanup.unref) authBucketCleanup.unref();

function apiRateLimit(req, res, next) {
    if (NODE_ENV === 'test') return next();
    if (req.path.startsWith('/payments/callback/') || req.path.startsWith('/payments/ipn/')) return next();
    const key = getClientIpKey(req);
    const now = Date.now();
    const windowMs = 60 * 1000;
    const maxRequests = NODE_ENV === 'production' ? 600 : 1200;
    while (apiBuckets.size >= 15000) {
        const oldestKey = apiBuckets.keys().next().value;
        if (!oldestKey) break;
        apiBuckets.delete(oldestKey);
    }
    const entry = apiBuckets.get(key) || { count: 0, resetAt: now + windowMs };
    if (now > entry.resetAt) {
        entry.count = 0;
        entry.resetAt = now + windowMs;
    }
    entry.count += 1;
    apiBuckets.set(key, entry);
    if (entry.count > maxRequests) {
        const retrySec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
        res.setHeader('Retry-After', String(retrySec));
        return res.status(429).json({
            success: false,
            error: 'Rate limit exceeded. Please slow down and try again shortly.'
        });
    }
    next();
}

function authRateLimit(req, res, next) {
    if (NODE_ENV === 'test') return next();
    const key = getClientIpKey(req);
    const now = Date.now();
    const windowMs = 15 * 60 * 1000;
    const maxAttempts = NODE_ENV === 'production' ? 40 : 80;
    while (authBuckets.size >= 10000) {
        const oldestKey = authBuckets.keys().next().value;
        if (!oldestKey) break;
        authBuckets.delete(oldestKey);
    }
    const entry = authBuckets.get(key) || { count: 0, resetAt: now + windowMs };
    if (now > entry.resetAt) {
        entry.count = 0;
        entry.resetAt = now + windowMs;
    }
    entry.count += 1;
    authBuckets.set(key, entry);
    if (entry.count > maxAttempts) {
        const retrySec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
        res.setHeader('Retry-After', String(retrySec));
        return res.status(429).json({
            success: false,
            error: 'Too many authentication requests. Please wait a few minutes and try again.'
        });
    }
    next();
}

// General API Flood Protection + CSRF Origin/Referer Guard for Cookie-Authenticated Mutations
app.use('/api', apiRateLimit);
app.use('/api', (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    if (req.path.startsWith('/payments/callback/') || req.path.startsWith('/payments/ipn/')) return next();
    const originHeader = req.headers.origin;
    const refererHeader = req.headers.referer;
    const checkOrigin = (rawUrl) => {
        try {
            const parsed = new URL(rawUrl);
            const normalizedOrigin = parsed.origin;
            if (allowedOriginSet.has(normalizedOrigin)) return true;
            if (isSameHostOrigin(normalizedOrigin, req)) return true;
            if (NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalizedOrigin)) return true;
            return false;
        } catch (_) {
            return false;
        }
    };
    if (originHeader && !checkOrigin(originHeader)) {
        return res.status(403).json({ success: false, error: 'Forbidden: Cross-site request blocked.' });
    }
    if (!originHeader && refererHeader && !checkOrigin(refererHeader)) {
        return res.status(403).json({ success: false, error: 'Forbidden: Invalid request referer.' });
    }
    const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
    if (fetchSite === 'cross-site') {
        return res.status(403).json({ success: false, error: 'Forbidden: Cross-site browser mutation blocked.' });
    }
    next();
});

// Body & Cookie Parsers (allow up to 32MB JSON specifically for encrypted backup upload restore)
const jsonDefaultParser = express.json({ limit: '10mb' });
const jsonRestoreParser = express.json({ limit: '32mb' });
app.use((req, res, next) => {
    if (req.path === '/api/settings/db/restore-upload') {
        return jsonRestoreParser(req, res, next);
    }
    return jsonDefaultParser(req, res, next);
});
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser(COOKIE_SECRET));

// Application-Level Web Firewall (Post-Parser: JSON Body SQLi/XSS/Prototype-Pollution/SSRF/Depth Shield)
app.use(wafShield.wafBodyCheck);

// Request logging in development
if (process.env.NODE_ENV !== 'test') {
    app.use((req, res, next) => {
        const start = Date.now();
        res.on('finish', () => {
            if (req.url.startsWith('/api')) {
                console.log(`[API] ${req.method} ${req.url} ${res.statusCode} - ${Date.now() - start}ms`);
            }
        });
        next();
    });
}

// ========================================================
// API DOMAIN MODULE ROUTING
// ========================================================
app.use('/api/auth/login', authRateLimit);
app.use('/api/auth/admin-gate', authRateLimit);
app.use('/api/auth/request-login-code', authRateLimit);
app.use('/api/auth/verify-login-code', authRateLimit);
app.use('/api/auth/register', authRateLimit);
app.use('/api/auth/verify-email', authRateLimit);
app.use('/api/auth/resend-verification', authRateLimit);
app.use('/api/auth/forgot-password', authRateLimit);
app.use('/api/auth/reset-password', authRateLimit);
app.use('/api/auth/google', authRateLimit);
app.use('/api/auth/password', authRateLimit);
app.use('/api/auth/me/export-data', authRateLimit);
app.use('/api/auth/me/delete-account', authRateLimit);
app.use('/api/login', authRateLimit);
app.use('/api/register', authRateLimit);
app.use('/api/forgot-password', authRateLimit);
app.use('/api/fleet-registry/register', authRateLimit);
app.use('/api/drivers/apply', authRateLimit);
app.use('/api/settings/db/wipe', authRateLimit);
app.use('/api/settings/db/factory-reset', authRateLimit);
app.use('/api/settings/db/restore-upload', authRateLimit);
app.use('/api/payments/gateway/init', authRateLimit);
app.use('/api/users/:id/password', authRateLimit);

app.use('/api/auth', authRoutes);
// Legacy compatibility aliases for auth endpoints
app.use('/api', (req, res, next) => {
    if (['/login', '/register', '/logout', '/me', '/forgot-password'].includes(req.path)) {
        return authRoutes(req, res, next);
    }
    next();
});

app.use('/api/bookings', bookingsRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/pricing', pricingRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/reviews', reviewsRoutes);
app.use('/api/dispatch', dispatchRoutes);
app.use('/api/telemetry', telemetryRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/drivers', driversRoutes);
app.use('/api/fleet-registry', fleetRegistryRoutes);
app.use('/api/sms-logs', smsRoutes);
app.use('/api/sms', smsRoutes);
app.use('/api/email', emailRoutes);
app.use('/api/ads', adsRoutes);
app.use('/api/subscriptions', subscriptionsRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/payouts', payoutsRoutes);
app.use('/api/alerts', alertsRoutes);
app.use('/api/payments', paymentsRoutes);
app.use('/api/vouchers', vouchersRoutes);
app.use('/api/exports', exportsRoutes);
app.use('/api/trash', trashRoutes);
app.use('/api/media', mediaRoutes);

// System Health Endpoint (verifies DB reachability)
app.get('/api/health', async (req, res) => {
    try {
        await db.queryOne('SELECT 1 AS ok');
        res.json({
            status: 'ok',
            db: 'ok',
            dbEngine: db.getEngineName(),
            version: '2.0.0',
            uptime: process.uptime(),
            timestamp: new Date().toISOString(),
            engine: 'Rownaa Enterprise Full-Stack Core'
        });
    } catch (err) {
        res.status(503).json({
            status: 'degraded',
            db: 'error',
            error: 'Database connectivity check failed',
            timestamp: new Date().toISOString()
        });
    }
});

// ========================================================
// DYNAMIC PRODUCTION SEO: /robots.txt & /sitemap.xml
// Automatically reflects APP_URL (or live Host header) so domain cutover requires zero edits
// ========================================================
function resolvePublicBaseUrl(req) {
    const configured = String(process.env.APP_URL || APP_URL || '').trim().replace(/\/+$/, '');
    if (configured && /^https?:\/\//i.test(configured) && !/localhost|127\.0\.0\.1/i.test(configured)) {
        return configured;
    }
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
    const host = String(req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000').split(',')[0].trim();
    return `${proto}://${host}`;
}

app.get('/robots.txt', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    const body = [
        'User-agent: *',
        'Allow: /',
        'Disallow: /api/',
        'Disallow: /admin',
        'Disallow: /admin-panel.html',
        'Disallow: /admin-login.html',
        'Disallow: /admin-notify.html',
        'Disallow: /portal',
        'Disallow: /customer-panel.html',
        'Disallow: /profile',
        'Disallow: /customer-profile.html',
        'Disallow: /driver',
        'Disallow: /driver-panel.html',
        'Disallow: /driver-profile',
        'Disallow: /owner',
        'Disallow: /owner-panel.html',
        'Disallow: /checkout',
        'Disallow: /invoice',
        'Disallow: /notifications',
        'Disallow: /login',
        'Disallow: /signup',
        'Disallow: /register',
        '',
        `Sitemap: ${baseUrl}/sitemap.xml`,
        ''
    ].join('\n');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.status(200).send(body);
});

app.get('/sitemap.xml', (req, res) => {
    const baseUrl = resolvePublicBaseUrl(req);
    const today = new Date().toISOString().slice(0, 10);
    const publicPages = [
        { path: '/', priority: '1.0', changefreq: 'daily' },
        { path: '/find-cars', priority: '0.9', changefreq: 'daily' },
        { path: '/services', priority: '0.9', changefreq: 'weekly' },
        { path: '/corporate', priority: '0.8', changefreq: 'weekly' },
        { path: '/how-it-works', priority: '0.8', changefreq: 'monthly' },
        { path: '/for-owners', priority: '0.8', changefreq: 'monthly' },
        { path: '/drive-with-us', priority: '0.8', changefreq: 'monthly' },
        { path: '/owner-register', priority: '0.7', changefreq: 'monthly' },
        { path: '/driver-register', priority: '0.7', changefreq: 'monthly' },
        { path: '/privacy', priority: '0.4', changefreq: 'yearly' },
        { path: '/terms', priority: '0.4', changefreq: 'yearly' }
    ];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n` +
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
        publicPages.map(p => (
            `  <url>\n` +
            `    <loc>${baseUrl}${p.path}</loc>\n` +
            `    <lastmod>${today}</lastmod>\n` +
            `    <changefreq>${p.changefreq}</changefreq>\n` +
            `    <priority>${p.priority}</priority>\n` +
            `  </url>`
        )).join('\n') +
        `\n</urlset>\n`;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.status(200).send(xml);
});

// ========================================================
// FRONTEND STATIC ASSET SERVING (WITH ZERO-TRUST DENY-LIST)
// ========================================================
const BLOCKED_STATIC_PREFIXES = [
    '/src',
    '/tests',
    '/services',
    '/scripts',
    '/plans',
    '/requirements',
    '/node_modules',
    '/uploads',
    '/backups',
    '/db',
    '/shared',
    '/lib',
    '/docs',
    '/deploy',
    '/logs',
    '/scratch',
    '/netlify-driver-portal',
    '/prisma',
    '/components',
    '/rownaa-web',
    '/rownaa-frontend-netlify',
    '/.git',
    '/.env',
    '/.github'
];
const BLOCKED_STATIC_PATTERNS = [
    /\.(db|db-wal|db-shm|sqlite|sqlite3|env|log|bak|enc|sql|md|lock|yml|yaml|ts|tsx|py|sh|ps1|bat|pem|key|ini|conf|toml|pdf|zip|csv|txt)$/i,
    /\.manifest\.json$/i,
    /^\/[^/]+\.js$/i,
    /^\/(server|database|migrate|seed|dev-server|package|package-lock|vite\.config|jest\.config|jsconfig|prisma\.config|dockerfile|nginx\.conf|agents|api_key|api\.env|api\.py|wp-login|wp-admin|xmlrpc|phpmyadmin)/i
];

app.use((req, res, next) => {
    if (req.path === '/api' || req.path.startsWith('/api/')) return next();
    let decodedPath = '';
    try {
        decodedPath = decodeURIComponent(req.path || '');
    } catch (_) {
        return res.status(400).json({ success: false, error: 'Invalid URL path' });
    }
    if (decodedPath.includes('..') || decodedPath.includes('\\') || decodedPath.includes('::$')) {
        return res.status(403).json({ success: false, error: 'Forbidden' });
    }
    // Strip Windows NTFS trailing dots/spaces per path segment before deny-list check
    const sanitizedNtfs = decodedPath
        .replace(/\/+/g, '/')
        .split('/')
        .map(seg => seg.replace(/[\s.]+$/g, ''))
        .join('/');
    const lowerPath = path.posix.normalize(sanitizedNtfs || '/').toLowerCase();
    if (
        BLOCKED_STATIC_PREFIXES.some(p => (p === '/services' ? lowerPath.startsWith('/services/') : (lowerPath === p || lowerPath.startsWith(p + '/')))) ||
        BLOCKED_STATIC_PATTERNS.some(rx => rx.test(lowerPath))
    ) {
        return res.status(403).json({ success: false, error: 'Forbidden' });
    }
    next();
});

const rootDir = path.resolve(__dirname, '..');
const distDir = path.resolve(rootDir, 'dist');

// Private Admin Login Gate: hides admin-login.html behind ADMIN_LOGIN_SLUG when configured
app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const activeSlug = String(process.env.ADMIN_LOGIN_SLUG || '').trim().replace(/^\/+|\/+$/g, '');
    if (!activeSlug) return next();
    const reqPath = String(req.path || '').replace(/\/+$/, '') || '/';
    if (reqPath.toLowerCase() === '/admin-login.html' || reqPath.toLowerCase() === '/admin-login') {
        return res.status(404).send('Not Found');
    }
    if (reqPath === `/${activeSlug}`) {
        const filePath = path.join(rootDir, 'admin-login.html');
        if (fs.existsSync(filePath)) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
            return res.sendFile(filePath);
        }
    }
    next();
});

// Clean Branded Extensionless URLs (Uber/Airbnb style):
// 1) 301-redirect legacy .html paths to clean canonical URLs while preserving query strings
// 2) Serve clean branded aliases directly
const LEGACY_HTML_TO_CLEAN = {
    '/index.html': '/',
    '/login-sliding.html': '/login',
    '/login.html': '/login',
    '/login-cinematic.html': '/login',
    '/register.html': '/signup',
    '/customer-panel.html': '/portal',
    '/driver-panel.html': '/driver',
    '/owner-panel.html': '/owner',
    '/admin-panel.html': '/admin',
    '/customer-profile.html': '/profile',
    '/find-cars.html': '/find-cars',
    '/services.html': '/services',
    '/corporate.html': '/corporate',
    '/how-it-works.html': '/how-it-works',
    '/for-owners.html': '/for-owners',
    '/drive-with-us.html': '/drive-with-us',
    '/checkout.html': '/checkout',
    '/invoice.html': '/invoice',
    '/notifications.html': '/notifications',
    '/driver-register.html': '/driver-register',
    '/owner-register.html': '/owner-register',
    '/driver-profile.html': '/driver-profile',
    '/privacy.html': '/privacy',
    '/terms.html': '/terms'
};
const CLEAN_URL_TO_FILE = {
    '/login': 'login-sliding.html',
    '/signup': 'login-sliding.html',
    '/portal': 'customer-panel.html',
    '/driver': 'driver-panel.html',
    '/owner': 'owner-panel.html',
    '/admin': 'admin-panel.html',
    '/profile': 'customer-profile.html',
    '/services': 'services.html'
};
app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const rawPath = String(req.path || '');
    const lowerPath = rawPath.toLowerCase();
    const cleanTarget = LEGACY_HTML_TO_CLEAN[lowerPath];
    if (cleanTarget) {
        const qIdx = req.originalUrl.indexOf('?');
        const qs = qIdx >= 0 ? req.originalUrl.slice(qIdx) : '';
        return res.redirect(301, `${cleanTarget}${qs}`);
    }
    const mappedFile = CLEAN_URL_TO_FILE[lowerPath.replace(/\/+$/, '') || '/'];
    if (mappedFile) {
        const fullPath = path.join(rootDir, mappedFile);
        if (fs.existsSync(fullPath)) {
            res.setHeader('Cache-Control', 'no-cache');
            return res.sendFile(fullPath);
        }
    }
    next();
});

// Serve the official Rownaa logo as /favicon.ico so browser tabs always display the real brand mark
app.get('/favicon.ico', (req, res) => {
    const logoPath = path.join(rootDir, 'assets', 'rownaa-logo.png');
    if (fs.existsSync(logoPath)) {
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.sendFile(logoPath);
    }
    return res.status(204).end();
});

// Serve workspace root assets directly with mobile-friendly Cache-Control headers
const staticCacheOpts = {
    dotfiles: 'deny',
    extensions: ['html'],
    setHeaders: (res, filePath) => {
        const lower = String(filePath || '').toLowerCase();
        if (/\.(png|jpg|jpeg|webp|gif|svg|woff2?|ttf|ico)$/i.test(lower)) {
            res.setHeader('Cache-Control', 'public, max-age=604800');
        } else if (/\.(css|js)$/i.test(lower)) {
            res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
        } else if (/\.html$/i.test(lower)) {
            res.setHeader('Cache-Control', 'no-cache');
        }
    }
};
app.use(express.static(rootDir, staticCacheOpts));
if (fs.existsSync(distDir)) {
    app.use(express.static(distDir, staticCacheOpts));
}

// 404 for unhandled API routes
app.use('/api', (req, res) => {
    res.status(404).json({ success: false, error: `API route '${req.method} ${req.url}' not found` });
});

// Centralized Global Error Handler
app.use(errorHandler);

module.exports = app;
