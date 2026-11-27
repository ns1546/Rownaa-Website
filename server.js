const http = require('http');
const jwt = require('jsonwebtoken');
const { Server: SocketIOServer } = require('socket.io');
const app = require('./src/app');
const { PORT, NODE_ENV, JWT_SECRET, ALLOWED_ORIGINS } = require('./src/config/env');
const bookingsService = require('./src/modules/bookings/bookings.service');
const driversService = require('./src/modules/drivers/drivers.service');
const eventBus = require('./src/infrastructure/eventBus');

const server = http.createServer(app);

const allowedOrigins = new Set(ALLOWED_ORIGINS.map(o => o.trim()).filter(Boolean));

// Initialize Enterprise Socket.IO Real-Time Engine
const io = new SocketIOServer(server, {
    cors: {
        origin: (origin, callback) => {
            if (!origin || allowedOrigins.has(origin)) return callback(null, true);
            if (NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
                return callback(null, true);
            }
            return callback(new Error('Socket origin not allowed'));
        },
        credentials: true
    }
});

// Parse JWT from Socket.IO cookie or auth handshake
function extractSocketUser(socket) {
    try {
        let token = socket.handshake?.auth?.token || null;
        if (!token && socket.handshake?.headers?.cookie) {
            const raw = socket.handshake.headers.cookie;
            const match = raw.match(/(?:^|;\s*)(?:token|rownaa_token)=([^;]+)/);
            if (match) token = decodeURIComponent(match[1]);
        }
        if (!token) return null;
        return jwt.verify(token, JWT_SECRET);
    } catch (_) {
        return null;
    }
}

io.use((socket, next) => {
    socket.user = extractSocketUser(socket);
    next();
});

// Inject IO into services & EventBus
bookingsService.setSocketIO(io);
driversService.setSocketIO(io);
eventBus.setSocketIO(io);

io.on('connection', (socket) => {
    if (NODE_ENV !== 'test') {
        console.log(`[WebSocket] Client connected: ${socket.id}`);
    }

    if (socket.user?.userId) {
        socket.join(`user_${socket.user.userId}`);
        if (socket.user.role === 'owner') {
            socket.join(`owner_${socket.user.userId}`);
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
    server.listen(PORT, () => {
        console.log('================================================================');
        console.log(`🚀 ROWNAA ENTERPRISE ENGINE ACTIVE`);
        console.log(`📡 HTTP Server & REST API: http://127.0.0.1:${PORT}`);
        console.log(`⚡ WebSocket Server: Ready for real-time fleet events`);
        console.log(`🔒 Security: HttpOnly Cookies, Helmet, CORS, Rate Limit, BCrypt`);
        console.log(`💾 Database: SQLite3 persistence connected at rownaa.db`);
        console.log('================================================================');
    });

    // Graceful Shutdown Handler
    const shutdown = () => {
        console.log('\n[Server] Gracefully shutting down...');
        server.close(() => {
            console.log('[Server] HTTP and Socket server closed.');
            process.exit(0);
        });
    };

    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
}

module.exports = server;
module.exports.app = app;
