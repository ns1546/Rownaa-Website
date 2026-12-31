const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

/**
 * Runtime Security Watchdog, File Integrity Monitor (FIM) & Structured Security Log Shipper
 * Inspired by Wazuh (FIM), Falco (runtime anomaly monitoring), and Elastic Beats / Loki (NDJSON log shipping).
 */

const ROOT_DIR = path.resolve(__dirname, '../..');
const LOG_DIR = path.join(ROOT_DIR, 'logs');
const SECURITY_LOG_FILE = path.join(LOG_DIR, 'security-events.ndjson');
const MAX_LOG_BYTES = 5 * 1024 * 1024; // 5 MB rotation cap

const CRITICAL_SECURITY_FILES = [
    'server.js',
    'src/app.js',
    'src/config/env.js',
    'src/middlewares/authGuard.js',
    'src/middlewares/wafShield.js',
    'src/infrastructure/auditLogger.js',
    'src/infrastructure/backupManager.js',
    'src/utils/imageSecurity.js'
];

const baselineHashes = new Map();
let baselineCreatedAt = null;
let lastLoopLagMs = 0;

function sha256File(absPath) {
    const buf = fs.readFileSync(absPath);
    return crypto.createHash('sha256').update(buf).digest('hex');
}

function initFileIntegrityBaseline() {
    baselineHashes.clear();
    for (const rel of CRITICAL_SECURITY_FILES) {
        const abs = path.join(ROOT_DIR, rel);
        if (fs.existsSync(abs)) {
            baselineHashes.set(rel, sha256File(abs));
        }
    }
    baselineCreatedAt = new Date().toISOString();
    return {
        initializedAt: baselineCreatedAt,
        watchedFiles: baselineHashes.size
    };
}

function verifyFileIntegrity() {
    if (baselineHashes.size === 0) {
        initFileIntegrityBaseline();
    }
    const modifiedFiles = [];
    const missingFiles = [];

    for (const [rel, expectedHash] of baselineHashes.entries()) {
        const abs = path.join(ROOT_DIR, rel);
        if (!fs.existsSync(abs)) {
            missingFiles.push(rel);
            continue;
        }
        try {
            const currentHash = sha256File(abs);
            if (currentHash !== expectedHash) {
                modifiedFiles.push(rel);
            }
        } catch (_) {
            missingFiles.push(rel);
        }
    }

    return {
        baselineCreatedAt,
        watchedCount: baselineHashes.size,
        intact: modifiedFiles.length === 0 && missingFiles.length === 0,
        modifiedFiles,
        missingFiles
    };
}

/**
 * Append a structured NDJSON security event ready for Loki / Promtail / Elastic Beats / Wazuh ingestion.
 */
function writeSecurityEvent(eventType, severity, details = {}) {
    if (process.env.NODE_ENV === 'test' && process.env.ENABLE_TEST_SECURITY_LOG !== '1') {
        return;
    }
    try {
        if (!fs.existsSync(LOG_DIR)) {
            fs.mkdirSync(LOG_DIR, { recursive: true });
        }
        if (fs.existsSync(SECURITY_LOG_FILE)) {
            const st = fs.statSync(SECURITY_LOG_FILE);
            if (st.size >= MAX_LOG_BYTES) {
                const rotated = path.join(LOG_DIR, 'security-events.prev.ndjson');
                try { if (fs.existsSync(rotated)) fs.unlinkSync(rotated); } catch (_) {}
                fs.renameSync(SECURITY_LOG_FILE, rotated);
            }
        }
        const record = {
            ts: new Date().toISOString(),
            service: 'rownaa-web',
            eventType,
            severity,
            ...details
        };
        fs.appendFileSync(SECURITY_LOG_FILE, JSON.stringify(record) + '\n', 'utf8');
    } catch (_) {
        // Never crash request pipeline if disk log write fails
    }
}

// Lightweight Falco-style event-loop lag probe (only active outside unit tests)
if (process.env.NODE_ENV !== 'test') {
    let lastTick = Date.now();
    const lagTimer = setInterval(() => {
        const now = Date.now();
        const drift = Math.max(0, now - lastTick - 5000);
        lastLoopLagMs = drift;
        lastTick = now;
    }, 5000);
    if (lagTimer.unref) lagTimer.unref();
}

function getRuntimeHealth() {
    const fim = verifyFileIntegrity();
    const mem = process.memoryUsage();
    const heapRatioPct = mem.heapTotal > 0 ? Math.round((mem.heapUsed / mem.heapTotal) * 100) : 0;
    return {
        fim,
        eventLoopLagMs: lastLoopLagMs,
        heapRatioPct,
        healthy: fim.intact && lastLoopLagMs < 500
    };
}

// Establish startup FIM baseline automatically when loaded
initFileIntegrityBaseline();

module.exports = {
    initFileIntegrityBaseline,
    verifyFileIntegrity,
    writeSecurityEvent,
    getRuntimeHealth,
    SECURITY_LOG_FILE
};
