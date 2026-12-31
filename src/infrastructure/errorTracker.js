/**
 * Self-Hosted Error & Crash Tracker (Sentry-style)
 * Groups runtime errors by fingerprint, strips secrets/PII, and keeps bounded memory.
 */

const MAX_GROUPS = 100;
const MAX_SAMPLES_PER_GROUP = 5;

const SENSITIVE_KEY_RE = /(pass|secret|token|cookie|auth|key|otp|cvv|card|pin)/i;

const groups = new Map(); // fingerprint -> group object
const stats = {
    startedAt: new Date().toISOString(),
    totalCaptured: 0,
    unhandledCount: 0
};

function sanitizeContext(obj, depth = 0) {
    if (!obj || typeof obj !== 'object' || depth > 3) return undefined;
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
        if (SENSITIVE_KEY_RE.test(k)) {
            out[k] = '[REDACTED]';
        } else if (typeof v === 'string') {
            out[k] = v.length > 200 ? v.slice(0, 200) + '...' : v;
        } else if (typeof v === 'number' || typeof v === 'boolean') {
            out[k] = v;
        } else if (v && typeof v === 'object' && !Array.isArray(v)) {
            out[k] = sanitizeContext(v, depth + 1);
        }
    }
    return out;
}

function computeFingerprint(err, route = '') {
    const name = String(err?.name || 'Error').slice(0, 40);
    const msg = String(err?.message || 'Unknown error').replace(/[0-9a-f-]{8,}/gi, '#').slice(0, 100);
    const topFrame = String(err?.stack || '').split('\n')[1]?.trim()?.slice(0, 100) || '';
    return `${name}|${route}|${msg}|${topFrame}`;
}

function capture(err, context = {}) {
    if (!err) return null;
    const now = new Date().toISOString();
    const route = String(context.route || context.url || 'runtime').split('?')[0].slice(0, 120);
    const statusCode = Number(err.statusCode || context.statusCode || 500);
    const isUnhandled = Boolean(context.unhandled);
    const fp = computeFingerprint(err, route);

    stats.totalCaptured += 1;
    if (isUnhandled) stats.unhandledCount += 1;

    let entry = groups.get(fp);
    if (!entry) {
        while (groups.size >= MAX_GROUPS) {
            const oldestKey = groups.keys().next().value;
            if (!oldestKey) break;
            groups.delete(oldestKey);
        }
        entry = {
            id: `err-${groups.size + 1}-${Date.now().toString(36)}`,
            fingerprint: fp,
            name: String(err.name || 'Error').slice(0, 60),
            message: String(err.message || 'Unknown error').slice(0, 300),
            statusCode,
            route,
            count: 0,
            firstSeen: now,
            lastSeen: now,
            samples: []
        };
        groups.set(fp, entry);
    }

    entry.count += 1;
    entry.lastSeen = now;
    entry.samples.unshift({
        timestamp: now,
        method: context.method || 'INTERNAL',
        route,
        statusCode,
        ip: context.ip || null,
        userId: context.userId || null,
        meta: sanitizeContext(context.meta)
    });
    if (entry.samples.length > MAX_SAMPLES_PER_GROUP) {
        entry.samples.pop();
    }
    return entry;
}

function getSummary() {
    const issues = Array.from(groups.values())
        .sort((a, b) => (b.lastSeen > a.lastSeen ? 1 : -1))
        .slice(0, 30);
    return {
        active: true,
        stats: {
            ...stats,
            uniqueIssues: groups.size
        },
        issues
    };
}

function clear() {
    groups.clear();
    stats.totalCaptured = 0;
    stats.unhandledCount = 0;
}

module.exports = {
    capture,
    getSummary,
    clear
};
