const express = require('express');
const { createProxyMiddleware } = require('http-proxy-middleware');
const { spawn } = require('child_process');
const path = require('path');

const app = express();

// Start Microservices
const services = [
    { name: 'Auth', path: 'services/auth/server.js', port: 3001 },
    { name: 'Booking', path: 'services/booking/server.js', port: 3002 },
    { name: 'Inventory', path: 'services/inventory/server.js', port: 3003 },
    { name: 'Pricing', path: 'services/pricing/server.js', port: 3004 },
    { name: 'Users', path: 'services/users/server.js', port: 3005 }
];

const { JWT_SECRET } = require('./src/config/env');

services.forEach(svc => {
    const child = spawn('node', [path.join(__dirname, svc.path)], {
        env: { ...process.env, PORT: svc.port, JWT_SECRET },
        stdio: 'inherit'
    });
    console.log(`[Gateway] Started ${svc.name} service on port ${svc.port}`);
});

const cors = require('cors');
app.use(cors({
    origin: (origin, cb) => {
        if (!origin || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return cb(null, true);
        return cb(new Error('CORS origin not allowed'));
    },
    credentials: true
}));

// Setup Proxies
const authProxy = createProxyMiddleware({ 
    target: 'http://127.0.0.1:3001', 
    changeOrigin: true,
    pathRewrite: (path, req) => {
        return path.replace(/^\/api\/auth/, '').replace(/^\/api/, '') || '/';
    }
});
app.use('/api', (req, res, next) => {
    if (['/login', '/register', '/logout', '/me', '/health'].includes(req.path) || req.path.startsWith('/auth')) {
        return authProxy(req, res, next);
    }
    next();
});
app.use('/api/bookings', createProxyMiddleware({ 
    target: 'http://127.0.0.1:3002', 
    changeOrigin: true,
    pathRewrite: (path, req) => path.replace(/^\/api\/bookings/, '') || '/'
}));
app.use('/api/inventory', createProxyMiddleware({ 
    target: 'http://127.0.0.1:3003', 
    changeOrigin: true,
    pathRewrite: (path, req) => path.replace(/^\/api\/inventory/, '') || '/'
}));
app.use('/api/pricing', createProxyMiddleware({ 
    target: 'http://127.0.0.1:3004', 
    changeOrigin: true,
    pathRewrite: (path, req) => path.replace(/^\/api\/pricing/, '') || '/'
}));
app.use('/api/users', createProxyMiddleware({ 
    target: 'http://127.0.0.1:3005', 
    changeOrigin: true,
    pathRewrite: (path, req) => path.replace(/^\/api\/users/, '') || '/'
}));
// Proxy socket.io traffic to the booking service
app.use('/socket.io', createProxyMiddleware({ target: 'http://127.0.0.1:3002', changeOrigin: true, ws: true }));

// Zero-trust deny-list for legacy dev-server static serving
app.use((req, res, next) => {
    const p = decodeURIComponent(req.path || '').toLowerCase();
    if (p.includes('..') || /^\/(\.env|\.git|src|tests|backups|uploads|services|node_modules|scratch|docs|prisma)(\/|$)/i.test(p) || /\.(db|env|log|bak|enc|sql|pdf|zip|json)$/i.test(p)) {
        return res.status(403).json({ error: 'Forbidden' });
    }
    next();
});
// Serve static frontend assets (dotfiles denied)
app.use(express.static(__dirname, { dotfiles: 'deny' }));

app.listen(3000, () => {
    console.log('[Gateway] API Gateway running on port 3000');
    console.log('[Gateway] Routing /api/auth -> 3001, /api/bookings -> 3002, /api/inventory -> 3003, /api/pricing -> 3004, /api/users -> 3005');
});
