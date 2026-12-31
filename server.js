const http = require('http');
const jwt = require('jsonwebtoken');
const { Server: SocketIOServer } = require('socket.io');
const app = require('./src/app');
const { PORT, NODE_ENV, JWT_SECRET, ALLOWED_ORIGINS, TRUST_PROXY } = require('./src/config/env');
const bookingsService = require('./src/modules/bookings/bookings.service');
const driversService = require('./src/modules/drivers/drivers.service');
const paymentsService = require('./src/modules/payments/payments.service');
const eventBus = require('./src/infrastructure/eventBus');
const db = require('./src/config/db');
const backupManager = require('./src/infrastructure/backupManager');
const errorTracker = require('./src/infrastructure/errorTracker');
const emailService = require('./src/infrastructure/emailService');
const emailEngineService = require('./src/modules/email/email.service');
const authService = require('./src/modules/auth/auth.service');
const { resolveVerifiedSession } = require('./src/middlewares/authGuard');

const server = http.createServer(app);

// Slowloris & Slow-HTTP DoS Protection (Suricata / ModSecurity / OWASP hardening)
server.keepAliveTimeout = 15000;
server.headersTimeout = 16000;
server.requestTimeout = 30000;
server.maxHeadersCount = 64;
server.maxRequestsPerSocket = 200;

const allowedOrigins = new Set(ALLOWED_ORIGINS.map(o => String(o || '').trim().replace(/\/+$/, '')).filter(Boolean));

function isSameHostSocketOrigin(req) {
    const origin = req.headers?.origin;
    if (!origin) return true;
    try {
        const parsed = new URL(origin);
        const normalizedOrigin = parsed.origin;
        if (allowedOrigins.has(normalizedOrigin)) return true;
        const reqHost = String(req.headers?.host || '').split(',')[0].trim().toLowerCase();
        const xfHost = TRUST_PROXY ? String(req.headers?.['x-forwarded-host'] || '').split(',')[0].trim().toLowerCase() : '';
        const origHost = String(parsed.host || '').toLowerCase();
        if (origHost && ((reqHost && origHost === reqHost) || (xfHost && origHost === xfHost))) return true;
        if (NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalizedOrigin)) return true;
        return false;
    } catch (_) {
        return false;
    }
}

// Initialize Enterprise Socket.IO Real-Time Engine (allows explicit ALLOWED_ORIGINS + safe same-host handshakes)
const io = new SocketIOServer(server, {
    cors: {
        origin: true,
        credentials: true
    },
    allowRequest: (req, callback) => {
        if (isSameHostSocketOrigin(req)) return callback(null, true);
        return callback('Socket origin not allowed', false);
    }
});

// Parse and verify JWT from Socket.IO cookie or auth handshake against live DB session & tokenVersion
async function extractSocketUser(socket) {
    try {
        let token = socket.handshake?.auth?.token || null;
        if (!token && socket.handshake?.headers?.cookie) {
            const raw = socket.handshake.headers.cookie;
            const match = raw.match(/(?:^|;\s*)(?:token|rownaa_token)=([^;]+)/);
            if (match) token = decodeURIComponent(match[1]);
        }
        if (!token) return null;
        return await resolveVerifiedSession(token);
    } catch (_) {
        return null;
    }
}

io.use(async (socket, next) => {
    socket.user = await extractSocketUser(socket);
    next();
});

// Inject IO into services & EventBus
bookingsService.setSocketIO(io);
driversService.setSocketIO(io);
paymentsService.setSocketIO(io);
eventBus.setSocketIO(io);

io.on('connection', (socket) => {
    if (NODE_ENV !== 'test') {
        console.log(`[WebSocket] Client connected: ${socket.id}`);
    }

    if (socket.user?.userId) {
        socket.join(`user_${socket.user.userId}`);
        if (socket.user.role === 'owner') {
            socket.join(`owner_${socket.user.userId}`);
            socket.join(`driver_${socket.user.userId}`);
        } else if (socket.user.role === 'driver') {
            socket.join(`driver_${socket.user.userId}`);
        } else if (socket.user.role === 'admin') {
            socket.join('admin');
        }
    }

    socket.on('join_user_channel', (userId) => {
        if (!socket.user) return;
        if (socket.user.role === 'admin' || socket.user.userId === userId) {
            socket.join(`user_${userId}`);
        }
    });

    socket.on('join_fleet_channel', (ownerId) => {
        if (!socket.user) return;
        if (socket.user.role === 'admin' || (socket.user.role === 'owner' && socket.user.userId === ownerId)) {
            socket.join(`owner_${ownerId}`);
        }
    });

    socket.on('disconnect', () => {
        if (NODE_ENV !== 'test') {
            console.log(`[WebSocket] Client disconnected: ${socket.id}`);
        }
    });
});

if (require.main === module) {
    (async () => {
        try {
            const dbCheck = await db.verifyConnection();
            backupManager.startScheduler();
            emailEngineService.startScheduler();
            const authStatus = await authService.getAuthProviders();

            server.listen(PORT, () => {
                console.log('================================================================');
                console.log(`🚀 ROWNAA ENTERPRISE ENGINE ACTIVE (${NODE_ENV})`);
                console.log(`📡 HTTP Server & REST API: http://127.0.0.1:${PORT}`);
                console.log(`⚡ WebSocket Server: Ready for real-time fleet events`);
                console.log(`💾 Primary Database: ${dbCheck.engine}`);
                console.log(`🛡️  Hot Backups: Automated scheduler active`);
                console.log(`📧 Official Email (SMTP): ${emailService.isConfigured() ? 'Configured' : 'NOT CONFIGURED (Set SMTP_* in .env)'}`);
                console.log(`🔑 Google OAuth Sign-In: ${authStatus.googleEnabled ? 'Configured' : 'NOT CONFIGURED (Set GOOGLE_CLIENT_ID in .env)'}`);
                console.log('================================================================');
            });
        } catch (err) {
            console.error('[FATAL] Startup failed:', err.message);
            process.exit(1);
        }
    })();

    // Graceful Shutdown Handler (checkpoints SQLite WAL before exit)
    const shutdown = () => {
        console.log('\n[Server] Gracefully shutting down...');
        backupManager.stopScheduler();
        emailEngineService.stopScheduler();
        const forceTimer = setTimeout(() => {
            console.warn('[Server] Forced exit after 8s shutdown grace period.');
            process.exit(0);
        }, 8000);
        if (forceTimer.unref) forceTimer.unref();
        try {
            io.close();
        } catch (_) {}
        server.close(async () => {
            try {
                if (!db.isPostgres()) {
                    await db.execute('PRAGMA wal_checkpoint(TRUNCATE);');
                }
                await db.close();
            } catch (_) {}
            clearTimeout(forceTimer);
            console.log('[Server] HTTP, Socket & Database closed cleanly.');
            process.exit(0);
        });
    };

    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
    process.on('unhandledRejection', (reason) => {
        errorTracker.capture(reason instanceof Error ? reason : new Error(String(reason)), { unhandled: true, route: 'process:unhandledRejection' });
        console.error('[Server] Unhandled Promise Rejection:', reason?.message || reason);
    });
    process.on('uncaughtException', (err) => {
        errorTracker.capture(err, { unhandled: true, route: 'process:uncaughtException' });
        console.error('[Server] Uncaught Exception:', err?.message || err);
        shutdown();
    });
}

module.exports = server;
module.exports.app = app;
