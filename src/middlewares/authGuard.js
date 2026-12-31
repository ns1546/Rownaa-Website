const jwt = require('jsonwebtoken');
const { JWT_SECRET, NODE_ENV, isDeveloperAdminEmail } = require('../config/env');
const db = require('../config/db');
const cache = require('../infrastructure/cache');
const { AppError } = require('./errorHandler');

function extractToken(req) {
    if (req.cookies && req.cookies.token) {
        return req.cookies.token;
    }
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
        return req.headers.authorization.split(' ')[1];
    }
    return null;
}

const STAFF_ROLE_CAPABILITIES = {
    'Developer Admin': ['*', 'developer_system'],
    'Super Admin': ['*'],
    'Dispatch Manager': ['dashboard', 'bookings_read', 'bookings_manage', 'fleet_read', 'fleet_assign', 'reviews_respond', 'analytics_read'],
    'Fleet Inspector': ['dashboard', 'fleet_read', 'fleet_manage', 'registration_review', 'reviews_respond'],
    'Finance Auditor': ['dashboard', 'bookings_read', 'payments_manage', 'vouchers_manage', 'analytics_read'],
    'Operations Staff': ['dashboard', 'bookings_read', 'fleet_read', 'reviews_respond']
};

function getCapabilitiesForStaffRole(staffRole) {
    if (!staffRole) return ['*'];
    return STAFF_ROLE_CAPABILITIES[staffRole] || ['dashboard', 'bookings_read'];
}

async function resolveStaffAccessForAdmin(userId, userSnapshot) {
    const isDevEmail = isDeveloperAdminEmail(userSnapshot?.email) || isDeveloperAdminEmail(userSnapshot?.username);
    if (isDevEmail) {
        return { staffRole: 'Developer Admin', staffCapabilities: ['*', 'developer_system'], isDeveloperAdmin: true };
    }
    const isKnownPrimaryAdmin = userId === 'usr-admin-1'
        || userId === 'admin-1'
        || String(userSnapshot?.username || '').toLowerCase() === 'admin';
    if (isKnownPrimaryAdmin) {
        return { staffRole: 'Super Admin', staffCapabilities: ['*'], isDeveloperAdmin: false };
    }
    try {
        const staffRow = await db.queryOne(
            'SELECT role, status FROM staff_members WHERE userId = ? OR (email IS NOT NULL AND LOWER(email) = LOWER(?)) LIMIT 1',
            [userId, userSnapshot?.email || '']
        );
        if (staffRow) {
            if (staffRow.status && String(staffRow.status).toLowerCase() !== 'active') {
                throw new AppError('Unauthorized: Staff access has been suspended.', 401);
            }
            const staffRole = staffRow.role || 'Operations Staff';
            if (staffRole === 'Developer Admin') {
                return { staffRole: 'Developer Admin', staffCapabilities: ['*', 'developer_system'], isDeveloperAdmin: true };
            }
            return { staffRole, staffCapabilities: getCapabilitiesForStaffRole(staffRole), isDeveloperAdmin: false };
        }
        // Fail closed for unrecognized admin accounts without an explicit staff_members assignment
        return { staffRole: 'Operations Staff', staffCapabilities: ['dashboard', 'bookings_read'], isDeveloperAdmin: false };
    } catch (e) {
        if (e instanceof AppError) throw e;
        throw new AppError('Authorization check temporarily unavailable', 503);
    }
}

async function resolveVerifiedSession(token) {
    const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    const cacheKey = `auth:user:${decoded.userId}`;
    let userSnapshot = await cache.get(cacheKey);
    if (!userSnapshot) {
        try {
            userSnapshot = await db.queryOne(
                'SELECT id, username, email, role, status, tokenVersion, deletedAt FROM users WHERE id = ?',
                [decoded.userId]
            );
        } catch (dbErr) {
            throw new AppError('Service temporarily unavailable verifying session.', 503);
        }
        if (userSnapshot) {
            await cache.set(cacheKey, userSnapshot, 60);
        }
    }

    if (userSnapshot) {
        if (userSnapshot.deletedAt) {
            throw new AppError('Unauthorized: Account has been moved to trash or removed.', 401);
        }
        const st = String(userSnapshot.status || '').toLowerCase();
        if (st === 'deactivated' || st === 'suspended' || st === 'rejected' || st === 'deleted') {
            throw new AppError('Unauthorized: Account has been deactivated or suspended.', 401);
        }
        const currentTv = Number(userSnapshot.tokenVersion || 1);
        const tokenTv = Number(decoded.tv || 1);
        if (!Number.isInteger(tokenTv) || currentTv > tokenTv) {
            throw new AppError('Unauthorized: Session has been invalidated. Please sign in again.', 401);
        }
        decoded.role = userSnapshot.role || decoded.role;
        decoded.accountStatus = userSnapshot.status || 'approved';
        if (decoded.role === 'admin') {
            const access = await resolveStaffAccessForAdmin(decoded.userId, userSnapshot);
            decoded.staffRole = access.staffRole;
            decoded.staffCapabilities = access.staffCapabilities;
            decoded.isDeveloperAdmin = Boolean(access.isDeveloperAdmin);
        } else {
            decoded.isDeveloperAdmin = false;
        }
    } else if (decoded.tv !== undefined || NODE_ENV === 'production') {
        throw new AppError('Unauthorized: Account session no longer exists.', 401);
    }

    return decoded;
}

const authGuard = async (req, res, next) => {
    const token = extractToken(req);
    if (!token) {
        return next(new AppError('Unauthorized: Authentication session required.', 401));
    }

    try {
        req.user = await resolveVerifiedSession(token);
        next();
    } catch (err) {
        if (err instanceof AppError) return next(err);
        return next(new AppError('Unauthorized: Invalid or expired token.', 401));
    }
};

const optionalAuth = async (req, res, next) => {
    const token = extractToken(req);
    if (token) {
        try {
            req.user = await resolveVerifiedSession(token);
        } catch (err) {
            req.user = null;
        }
    }
    next();
};

const requireRole = (...roles) => {
    return (req, res, next) => {
        if (!req.user) {
            return next(new AppError('Unauthorized: Please log in.', 401));
        }
        if (!roles.includes(req.user.role)) {
            return next(new AppError(`Forbidden: Access requires ${roles.join(' or ')} privileges.`, 403));
        }
        next();
    };
};

const requireCapability = (...capabilities) => {
    return (req, res, next) => {
        if (!req.user) {
            return next(new AppError('Unauthorized: Please log in.', 401));
        }
        if (req.user.role !== 'admin') {
            return next(new AppError('Forbidden: Administrator privileges required.', 403));
        }
        const caps = Array.isArray(req.user.staffCapabilities) ? req.user.staffCapabilities : ['*'];
        if (caps.includes('*') || capabilities.some(c => caps.includes(c))) {
            return next();
        }
        return next(new AppError(`Forbidden: Role "${req.user.staffRole || 'Staff'}" does not have permission (${capabilities.join(' / ')}).`, 403));
    };
};

const requireStaffCapIfAdmin = (...capabilities) => {
    return (req, res, next) => {
        if (!req.user || req.user.role !== 'admin') return next();
        const caps = Array.isArray(req.user.staffCapabilities) ? req.user.staffCapabilities : ['*'];
        if (caps.includes('*') || capabilities.some(c => caps.includes(c))) {
            return next();
        }
        return next(new AppError(`Forbidden: Role "${req.user.staffRole || 'Staff'}" does not have permission (${capabilities.join(' / ')}).`, 403));
    };
};

const requireDeveloperAdmin = (req, res, next) => {
    if (!req.user) {
        return next(new AppError('Unauthorized: Please log in.', 401));
    }
    if (req.user.role !== 'admin' || req.user.isDeveloperAdmin !== true) {
        return next(new AppError('Forbidden: Developer Admin privilege required.', 403));
    }
    next();
};

module.exports = {
    authGuard,
    optionalAuth,
    requireRole,
    requireCapability,
    requireStaffCapIfAdmin,
    requireDeveloperAdmin,
    isDeveloperAdminEmail,
    getCapabilitiesForStaffRole,
    resolveVerifiedSession
};
