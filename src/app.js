const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const path = require('path');
const fs = require('fs');
const helmet = require('helmet');

const { ALLOWED_ORIGINS, NODE_ENV } = require('./config/env');
const { errorHandler } = require('./middlewares/errorHandler');
const authRoutes = require('./modules/auth/auth.routes');
const bookingsRoutes = require('./modules/bookings/bookings.routes');
const inventoryRoutes = require('./modules/inventory/inventory.routes');
const pricingRoutes = require('./modules/pricing/pricing.routes');
const usersRoutes = require('./modules/users/users.routes');
const notificationsRoutes = require('./modules/notifications/notifications.routes');
const reviewsRoutes = require('./modules/reviews/reviews.routes');
const dispatchRoutes = require('./modules/dispatch/dispatch.routes');
const telemetryRoutes = require('./modules/telemetry/telemetry.routes');
const driversRoutes = require('./modules/drivers/drivers.routes');
const smsRoutes = require('./modules/sms/sms.routes');
const fleetRegistryRoutes = require('./modules/fleetRegistry/fleetRegistry.routes');
const {
    subscriptionsRoutes,
    settingsRoutes,
    payoutsRoutes,
    alertsRoutes
} = require('./modules/platform/platform.routes');

const app = express();

// Security Headers
app.use(helmet({
    contentSecurityPolicy: false, // Allow external fonts, CDNs, and inline scripts
    crossOriginEmbedderPolicy: false
}));

// Hardened CORS Configuration
const allowedOriginSet = new Set(ALLOWED_ORIGINS.map(o => o.trim()).filter(Boolean));
app.use(cors({
    origin: (origin, callback) => {
        if (!origin) return callback(null, true); // Same-origin, curl, server-to-server
        if (allowedOriginSet.has(origin)) return callback(null, true);
        if (NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
            return callback(null, true);
        }
        return callback(new Error('CORS origin not allowed'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']
}));

// Lightweight In-Memory Auth Rate Limiter (Brute-Force Defense)
const authBuckets = new Map();
function authRateLimit(req, res, next) {
    if (NODE_ENV === 'test') return next();
    const key = req.ip || req.connection?.remoteAddress || 'unknown';
    const now = Date.now();
    const windowMs = 15 * 60 * 1000;
    const maxAttempts = 60;
    const entry = authBuckets.get(key) || { count: 0, resetAt: now + windowMs };
    if (now > entry.resetAt) {
        entry.count = 0;
        entry.resetAt = now + windowMs;
    }
    entry.count += 1;
    authBuckets.set(key, entry);
    if (entry.count > maxAttempts) {
        return res.status(429).json({
            success: false,
            error: 'Too many authentication requests. Please wait a few minutes and try again.'
        });
    }
    next();
}

// Body & Cookie Parsers
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());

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
app.use('/api/auth/register', authRateLimit);
app.use('/api/auth/forgot-password', authRateLimit);
app.use('/api/login', authRateLimit);
app.use('/api/register', authRateLimit);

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
app.use('/api/drivers', driversRoutes);
app.use('/api/fleet-registry', fleetRegistryRoutes);
app.use('/api/sms-logs', smsRoutes);
app.use('/api/sms', smsRoutes);
app.use('/api/subscriptions', subscriptionsRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/payouts', payoutsRoutes);
app.use('/api/alerts', alertsRoutes);

// System Health Endpoint
app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        version: '2.0.0',
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
        engine: 'Rownaa Enterprise Full-Stack Core'
    });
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
    '/.git',
    '/.env',
    '/.github'
];
const BLOCKED_STATIC_PATTERNS = [
    /\.(db|db-wal|db-shm|sqlite|sqlite3|env|log|bak|sql|md|lock|yml|yaml)$/i,
    /^\/(server|database|migrate|seed|package|package-lock|vite\.config|jest\.config|dockerfile|nginx\.conf|agents)/i
];

app.use((req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    const lowerPath = decodeURIComponent(req.path || '').toLowerCase();
    if (
        BLOCKED_STATIC_PREFIXES.some(p => lowerPath === p || lowerPath.startsWith(p + '/')) ||
        BLOCKED_STATIC_PATTERNS.some(rx => rx.test(lowerPath))
    ) {
        return res.status(403).json({ success: false, error: 'Forbidden' });
    }
    next();
});

const rootDir = path.resolve(__dirname, '..');
const distDir = path.resolve(rootDir, 'dist');

// Serve workspace root assets directly for live consistency
app.use(express.static(rootDir, { dotfiles: 'deny' }));
if (fs.existsSync(distDir)) {
    app.use(express.static(distDir, { dotfiles: 'deny' }));
}

// 404 for unhandled API routes
app.use('/api', (req, res) => {
    res.status(404).json({ success: false, error: `API route '${req.method} ${req.url}' not found` });
});

// Centralized Global Error Handler
app.use(errorHandler);

module.exports = app;
