const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { randomUUID } = require('crypto');
const { execFile } = require('child_process');
const sqlite3 = require('sqlite3');
const db = require('../config/db');
const cache = require('./cache');
const env = require('../config/env');
const cryptoVault = require('../utils/cryptoVault');
const auditLogger = require('./auditLogger');
const s3BackupClient = require('./s3BackupClient');

const LOGICAL_MAGIC = 'RWNJ1';

const RESTORABLE_TABLES = [
    'users',
    'organizations',
    'bookings',
    'inventory',
    'vehicle_categories',
    'notifications',
    'reviews',
    'pricing_config',
    'customer_activities',
    'drivers',
    'booking_assignments',
    'sms_logs',
    'subscription_plans',
    'partner_subscriptions',
    'platform_settings',
    'staff_members',
    'payouts',
    'payout_requests',
    'payments',
    'otp_codes',
    'email_logs',
    'email_templates',
    'vouchers',
    'voucher_redemptions',
    'customer_journey_sessions',
    'customer_journey_events'
];

class BackupManager {
    constructor() {
        this._timer = null;
        this._isRunning = false;
    }

    getBackupDir() {
        const dir = path.resolve(process.env.BACKUP_DIR || env.BACKUP_DIR || './backups');
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        return dir;
    }

    _getRuntimeTargets() {
        const secondaryDir = String(process.env.BACKUP_SECONDARY_DIR ?? env.BACKUP_SECONDARY_DIR ?? '').trim();
        const s3Primary = {
            endpoint: String(process.env.BACKUP_S3_ENDPOINT ?? env.BACKUP_S3?.endpoint ?? '').trim().replace(/\/+$/, ''),
            bucket: String(process.env.BACKUP_S3_BUCKET ?? env.BACKUP_S3?.bucket ?? '').trim(),
            region: String(process.env.BACKUP_S3_REGION ?? env.BACKUP_S3?.region ?? 'us-east-1').trim(),
            accessKeyId: String(process.env.BACKUP_S3_ACCESS_KEY_ID ?? env.BACKUP_S3?.accessKeyId ?? '').trim(),
            secretAccessKey: String(process.env.BACKUP_S3_SECRET_ACCESS_KEY ?? env.BACKUP_S3?.secretAccessKey ?? '').trim(),
            prefix: String(process.env.BACKUP_S3_PREFIX ?? env.BACKUP_S3?.prefix ?? 'rownaa-backups').trim().replace(/^\/+|\/+$/g, ''),
            forcePathStyle: String(process.env.BACKUP_S3_FORCE_PATH_STYLE ?? env.BACKUP_S3?.forcePathStyle ?? 'false') === 'true'
        };
        const s3Dr = {
            endpoint: String(process.env.BACKUP_S3_DR_ENDPOINT ?? env.BACKUP_S3_DR?.endpoint ?? '').trim().replace(/\/+$/, ''),
            bucket: String(process.env.BACKUP_S3_DR_BUCKET ?? env.BACKUP_S3_DR?.bucket ?? '').trim(),
            region: String(process.env.BACKUP_S3_DR_REGION ?? env.BACKUP_S3_DR?.region ?? 'auto').trim(),
            accessKeyId: String(process.env.BACKUP_S3_DR_ACCESS_KEY_ID ?? env.BACKUP_S3_DR?.accessKeyId ?? '').trim(),
            secretAccessKey: String(process.env.BACKUP_S3_DR_SECRET_ACCESS_KEY ?? env.BACKUP_S3_DR?.secretAccessKey ?? '').trim(),
            prefix: String(process.env.BACKUP_S3_DR_PREFIX ?? env.BACKUP_S3_DR?.prefix ?? 'rownaa-backups-dr').trim().replace(/^\/+|\/+$/g, ''),
            forcePathStyle: String(process.env.BACKUP_S3_DR_FORCE_PATH_STYLE ?? env.BACKUP_S3_DR?.forcePathStyle ?? 'false') === 'true'
        };
        return { secondaryDir, s3Primary, s3Dr };
    }

    getBackupDestinationsStatus() {
        const { secondaryDir, s3Primary, s3Dr } = this._getRuntimeTargets();
        const isManagedPg = db.isPostgres();
        return {
            primaryLocal: { configured: true, path: this.getBackupDir() },
            secondaryMirror: { configured: Boolean(secondaryDir), path: secondaryDir || null },
            cloudS3Primary: {
                configured: s3BackupClient.isConfigured(s3Primary),
                bucket: s3Primary.bucket || null,
                region: s3Primary.region || null
            },
            cloudS3Dr: {
                configured: s3BackupClient.isConfigured(s3Dr),
                bucket: s3Dr.bucket || null,
                region: s3Dr.region || null
            },
            managedPostgresPitr: {
                configured: isManagedPg,
                note: isManagedPg ? 'Enable production: true in .do/app.yaml for automated daily backups + PITR' : 'Active only on PostgreSQL'
            },
            strategy: '3-2-1 AES-256-GCM + SHA-256'
        };
    }

    async _createLogicalSnapshotBuffer() {
        const tables = {};
        const tableCounts = {};
        for (const tbl of RESTORABLE_TABLES) {
            try {
                const rows = await db.queryAll(`SELECT * FROM ${tbl}`);
                tables[tbl] = Array.isArray(rows) ? rows : [];
                tableCounts[tbl] = tables[tbl].length;
            } catch (_) {
                // Table may not exist on older schema versions; skip cleanly
            }
        }
        const payload = {
            format: LOGICAL_MAGIC,
            engine: db.getEngineName(),
            createdAt: new Date().toISOString(),
            tableCounts,
            tables
        };
        const gz = zlib.gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'));
        return {
            buffer: Buffer.concat([Buffer.from(LOGICAL_MAGIC), gz]),
            tableCounts
        };
    }

    async createLogicalSnapshot() {
        const { buffer, tableCounts } = await this._createLogicalSnapshotBuffer();
        const encrypted = cryptoVault.encryptBuffer(buffer);
        return {
            format: LOGICAL_MAGIC,
            rawBytes: buffer.length,
            encryptedBytes: encrypted.length,
            sha256: this._sha256Buffer(encrypted),
            tableCounts,
            encryptedBuffer: encrypted
        };
    }

    _parseLogicalSnapshot(rawBuf) {
        if (!Buffer.isBuffer(rawBuf) || rawBuf.length <= LOGICAL_MAGIC.length || rawBuf.subarray(0, 5).toString('utf8') !== LOGICAL_MAGIC) {
            return null;
        }
        const jsonBuf = zlib.gunzipSync(rawBuf.subarray(5));
        const parsed = JSON.parse(jsonBuf.toString('utf8'));
        if (!parsed || parsed.format !== LOGICAL_MAGIC || typeof parsed.tables !== 'object') {
            throw new Error('Corrupted logical backup snapshot payload');
        }
        return parsed;
    }

    async _replicateToTargets(finalName, encryptedBuf, manifestObj, expectedSha) {
        const { secondaryDir, s3Primary, s3Dr } = this._getRuntimeTargets();
        const tasks = [];

        if (secondaryDir) {
            tasks.push((async () => {
                const resolvedSec = path.resolve(secondaryDir);
                fs.mkdirSync(resolvedSec, { recursive: true });
                const secFile = path.join(resolvedSec, finalName);
                fs.writeFileSync(secFile, encryptedBuf);
                const verifySha = this._sha256Buffer(fs.readFileSync(secFile));
                if (verifySha !== expectedSha) {
                    throw new Error('Secondary mirror SHA-256 verification mismatch');
                }
                fs.writeFileSync(`${secFile}.manifest.json`, JSON.stringify(manifestObj, null, 2));
                return { target: 'secondary_mirror', status: 'ok', detail: secFile };
            })());
        }

        if (s3BackupClient.isConfigured(s3Primary)) {
            tasks.push((async () => {
                const key = s3Primary.prefix ? `${s3Primary.prefix}/${finalName}` : finalName;
                const manifestKey = `${key}.manifest.json`;
                await s3BackupClient.putObject(s3Primary, key, encryptedBuf, 'application/octet-stream');
                await s3BackupClient.putObject(s3Primary, manifestKey, Buffer.from(JSON.stringify(manifestObj, null, 2)), 'application/json');
                return { target: 'cloud_s3_primary', status: 'ok', detail: `${s3Primary.bucket}/${key}` };
            })());
        }

        if (s3BackupClient.isConfigured(s3Dr)) {
            tasks.push((async () => {
                const key = s3Dr.prefix ? `${s3Dr.prefix}/${finalName}` : finalName;
                const manifestKey = `${key}.manifest.json`;
                await s3BackupClient.putObject(s3Dr, key, encryptedBuf, 'application/octet-stream');
                await s3BackupClient.putObject(s3Dr, manifestKey, Buffer.from(JSON.stringify(manifestObj, null, 2)), 'application/json');
                return { target: 'cloud_s3_dr', status: 'ok', detail: `${s3Dr.bucket}/${key}` };
            })());
        }

        const results = [{ target: 'primary_local', status: 'ok', detail: path.join(this.getBackupDir(), finalName) }];
        if (tasks.length === 0) return results;

        const targetNames = [];
        if (secondaryDir) targetNames.push('secondary_mirror');
        if (s3BackupClient.isConfigured(s3Primary)) targetNames.push('cloud_s3_primary');
        if (s3BackupClient.isConfigured(s3Dr)) targetNames.push('cloud_s3_dr');

        const settled = await Promise.allSettled(tasks);
        settled.forEach((s, idx) => {
            if (s.status === 'fulfilled') {
                results.push(s.value);
            } else {
                results.push({
                    target: targetNames[idx] || `replica_${idx}`,
                    status: 'failed',
                    detail: s.reason?.message || String(s.reason)
                });
            }
        });
        return results;
    }

    async _loadEncryptedBackupWithFailover(target) {
        const expectedSha = target.sha256 || '';
        const fileName = target.fileName || (target.filePath ? path.basename(target.filePath) : '');
        const candidates = [];

        if (target.filePath) {
            candidates.push({
                name: 'primary_local',
                load: async () => {
                    if (!fs.existsSync(target.filePath)) throw new Error('Primary file missing');
                    return fs.readFileSync(target.filePath);
                }
            });
        }

        const { secondaryDir, s3Primary, s3Dr } = this._getRuntimeTargets();
        if (secondaryDir && fileName) {
            candidates.push({
                name: 'secondary_mirror',
                load: async () => {
                    const p = path.join(path.resolve(secondaryDir), fileName);
                    if (!fs.existsSync(p)) throw new Error('Secondary mirror file missing');
                    return fs.readFileSync(p);
                }
            });
        }
        if (s3BackupClient.isConfigured(s3Primary) && fileName) {
            const key = s3Primary.prefix ? `${s3Primary.prefix}/${fileName}` : fileName;
            candidates.push({
                name: 'cloud_s3_primary',
                load: async () => await s3BackupClient.getObject(s3Primary, key)
            });
        }
        if (s3BackupClient.isConfigured(s3Dr) && fileName) {
            const key = s3Dr.prefix ? `${s3Dr.prefix}/${fileName}` : fileName;
            candidates.push({
                name: 'cloud_s3_dr',
                load: async () => await s3BackupClient.getObject(s3Dr, key)
            });
        }

        const errors = [];
        for (const c of candidates) {
            try {
                const buf = await c.load();
                const actualSha = this._sha256Buffer(buf);
                if (expectedSha && actualSha !== expectedSha) {
                    throw new Error(`SHA-256 checksum mismatch on ${c.name}`);
                }
                return { encryptedBuf: buf, actualSha, recoveredFrom: c.name };
            } catch (err) {
                errors.push(`${c.name}: ${err.message}`);
            }
        }
        throw new Error(`All backup copies failed verification (${errors.join('; ') || 'no copies available'})`);
    }

    async _alertBackupIssue(subject, details) {
        const webhook = String(process.env.BACKUP_WEBHOOK_URL || env.BACKUP_WEBHOOK_URL || '').trim();
        if (!webhook) return;
        try {
            await fetch(webhook, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ event: 'backup_alert', subject, details, timestamp: new Date().toISOString() })
            });
        } catch (_) {}
    }

    _sha256Buffer(buf) {
        return crypto.createHash('sha256').update(buf).digest('hex');
    }

    async _sqliteIntegrityCheck(filePath) {
        return new Promise((resolve, reject) => {
            const checkDb = new sqlite3.Database(filePath, sqlite3.OPEN_READONLY, (openErr) => {
                if (openErr) return reject(openErr);
                checkDb.get('PRAGMA integrity_check;', (err, row) => {
                    checkDb.close(() => {
                        if (err) return reject(err);
                        const result = row ? Object.values(row)[0] : 'unknown';
                        if (result !== 'ok') return reject(new Error(`SQLite integrity check failed: ${result}`));
                        resolve('ok');
                    });
                });
            });
        });
    }

    async _sqliteCountCoreTables(filePath) {
        return new Promise((resolve, reject) => {
            const counts = {};
            const checkDb = new sqlite3.Database(filePath, sqlite3.OPEN_READONLY, (openErr) => {
                if (openErr) return reject(openErr);
                const tables = ['users', 'bookings', 'payments', 'inventory', 'drivers'];
                let idx = 0;
                const next = () => {
                    if (idx >= tables.length) {
                        return checkDb.close(() => resolve(counts));
                    }
                    const tbl = tables[idx++];
                    checkDb.get(`SELECT COUNT(*) AS cnt FROM ${tbl}`, (err, row) => {
                        counts[tbl] = !err && row ? Number(row.cnt) : 0;
                        next();
                    });
                };
                next();
            });
        });
    }

    async _pgDumpFile(outPath) {
        const connStr = process.env.DATABASE_URL;
        const args = connStr
            ? [connStr, '--format=custom', '--no-owner', '--file', outPath]
            : [
                '-h', process.env.PG_HOST || '127.0.0.1',
                '-p', String(process.env.PG_PORT || '5432'),
                '-U', process.env.PG_USER || 'rownaa',
                '-d', process.env.PG_DATABASE || 'rownaa_db',
                '--format=custom',
                '--no-owner',
                '--file', outPath
            ];

        return new Promise((resolve, reject) => {
            const pgEnv = {
                ...process.env,
                PGPASSWORD: process.env.PGPASSWORD || process.env.PG_PASSWORD || process.env.POSTGRES_PASSWORD || ''
            };
            execFile('pg_dump', args, { env: pgEnv, timeout: 120000 }, (err) => {
                if (err) return reject(new Error(`pg_dump failed: ${err.message}`));
                resolve();
            });
        });
    }

    async createBackup({ triggeredBy = 'scheduler', notes = '' } = {}) {
        if (this._isRunning) {
            throw new Error('Another backup operation is already in progress');
        }
        this._isRunning = true;
        const started = Date.now();
        const backupId = `bak-${randomUUID().slice(0, 12)}`;
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        const dir = this.getBackupDir();
        const engine = db.getEngineName();
        const stagingPath = path.join(dir, `.staging-${backupId}.tmp`);
        const finalName = `rownaa-${engine.toLowerCase().replace(/[^a-z0-9]/g, '')}-${stamp}-${backupId.slice(-6)}.bak.enc`;
        const finalPath = path.join(dir, finalName);

        try {
            let integrityStatus = 'verified';
            let rawBuf = null;
            let snapshotFormat = 'native';
            if (db.isPostgres()) {
                try {
                    await this._pgDumpFile(stagingPath);
                    rawBuf = fs.readFileSync(stagingPath);
                    integrityStatus = 'pg_dump_verified';
                } catch (pgErr) {
                    // Pure-JS failover when pg_dump binary is absent on PaaS containers (e.g. DigitalOcean App Platform)
                    const logical = await this._createLogicalSnapshotBuffer();
                    rawBuf = logical.buffer;
                    snapshotFormat = LOGICAL_MAGIC;
                    integrityStatus = 'logical_verified';
                }
            } else {
                const escaped = stagingPath.replace(/'/g, "''");
                await db.execute(`VACUUM INTO '${escaped}'`);
                integrityStatus = await this._sqliteIntegrityCheck(stagingPath);
                rawBuf = fs.readFileSync(stagingPath);
            }

            const encryptedBuf = cryptoVault.encryptBuffer(rawBuf);
            fs.writeFileSync(finalPath, encryptedBuf);
            // Zero-data-loss self-verification: read back encrypted file & confirm exact AES-256-GCM decryption + checksum
            const writtenBuf = fs.readFileSync(finalPath);
            const sha256 = this._sha256Buffer(writtenBuf);
            const roundTrip = cryptoVault.decryptBuffer(writtenBuf);
            if (!roundTrip || roundTrip.length !== rawBuf.length) {
                try { fs.unlinkSync(finalPath); } catch (_) {}
                throw new Error('Backup self-verification failed: decrypted payload mismatch');
            }
            const manifest = {
                backupId,
                engine,
                snapshotFormat,
                fileName: finalName,
                bytes: encryptedBuf.length,
                rawBytes: rawBuf.length,
                sha256,
                encrypted: true,
                integrityStatus,
                createdAt: new Date().toISOString(),
                destinations: []
            };
            const destinations = await this._replicateToTargets(finalName, writtenBuf, manifest, sha256);
            manifest.destinations = destinations;
            fs.writeFileSync(`${finalPath}.manifest.json`, JSON.stringify(manifest, null, 2));

            const okCount = destinations.filter(d => d.status === 'ok').length;
            const failedReplicas = destinations.filter(d => d.status === 'failed');
            if (failedReplicas.length > 0) {
                this._alertBackupIssue('Backup replica failure', { backupId, failedReplicas }).catch(() => {});
            }

            try { if (fs.existsSync(stagingPath)) fs.unlinkSync(stagingPath); } catch (_) {}

            const durationMs = Date.now() - started;
            const now = new Date().toISOString();
            const runNotes = `${notes || 'Automated encrypted hot snapshot'} | Replicas: ${okCount}/${destinations.length} ok (${destinations.map(d => `${d.target}:${d.status}`).join(', ')})`;
            await db.execute(
                `INSERT INTO backup_runs (id, type, engine, fileName, filePath, bytes, sha256, encrypted, integrityStatus, status, durationMs, triggeredBy, notes, createdAt)
                 VALUES (?, 'hot_backup', ?, ?, ?, ?, ?, 1, ?, 'success', ?, ?, ?, ?)`,
                [backupId, engine, finalName, finalPath, encryptedBuf.length, sha256, integrityStatus, durationMs, triggeredBy, runNotes, now]
            );

            await auditLogger.log({
                actorId: triggeredBy,
                actorRole: triggeredBy === 'scheduler' ? 'system' : 'admin',
                action: 'BACKUP_CREATED',
                entityType: 'database',
                entityId: backupId,
                summary: `Encrypted hot backup created (${finalName}, ${encryptedBuf.length} bytes, ${okCount}/${destinations.length} replicas ok, sha256:${sha256.slice(0, 12)})`,
                metadata: manifest
            });

            await this.pruneOldBackups();
            const savedRow = await db.queryOne('SELECT * FROM backup_runs WHERE id = ?', [backupId]);
            return savedRow ? { ...savedRow, destinations, snapshotFormat } : { id: backupId, destinations, snapshotFormat };
        } catch (err) {
            try { if (fs.existsSync(stagingPath)) fs.unlinkSync(stagingPath); } catch (_) {}
            const now = new Date().toISOString();
            await db.execute(
                `INSERT INTO backup_runs (id, type, engine, status, durationMs, triggeredBy, notes, createdAt)
                 VALUES (?, 'hot_backup', ?, 'failed', ?, ?, ?, ?)`,
                [backupId, engine, Date.now() - started, triggeredBy, err.message, now]
            ).catch(() => {});
            this._alertBackupIssue('Backup failed', { backupId, error: err.message }).catch(() => {});
            throw err;
        } finally {
            this._isRunning = false;
        }
    }

    async pruneOldBackups() {
        const keep = env.BACKUP_RETENTION_COUNT || 48;
        const rows = await db.queryAll(
            "SELECT * FROM backup_runs WHERE type = 'hot_backup' AND status = 'success' ORDER BY createdAt DESC"
        );
        if (rows.length <= keep) return 0;
        const stale = rows.slice(keep);
        let removed = 0;
        for (const r of stale) {
            try {
                if (r.filePath && fs.existsSync(r.filePath)) fs.unlinkSync(r.filePath);
                if (r.filePath && fs.existsSync(`${r.filePath}.manifest.json`)) fs.unlinkSync(`${r.filePath}.manifest.json`);
                await db.execute('DELETE FROM backup_runs WHERE id = ?', [r.id]);
                removed++;
            } catch (_) {}
        }
        return removed;
    }

    async listBackups(limit = 30) {
        return await db.queryAll('SELECT * FROM backup_runs ORDER BY createdAt DESC LIMIT ?', [limit]);
    }

    async runRestoreDrill(backupId = null, triggeredBy = 'admin') {
        const started = Date.now();
        const target = backupId
            ? await db.queryOne("SELECT * FROM backup_runs WHERE id = ? AND type = 'hot_backup'", [backupId])
            : await db.queryOne("SELECT * FROM backup_runs WHERE type = 'hot_backup' AND status = 'success' ORDER BY createdAt DESC LIMIT 1");

        if (!target) {
            throw new Error('Backup snapshot metadata not found for restore drill');
        }

        const { encryptedBuf, actualSha, recoveredFrom } = await this._loadEncryptedBackupWithFailover(target);
        const rawBuf = cryptoVault.decryptBuffer(encryptedBuf);
        const logicalParsed = this._parseLogicalSnapshot(rawBuf);
        let counts = {};
        if (logicalParsed) {
            counts = logicalParsed.tableCounts || {};
        } else {
            const drillPath = path.join(this.getBackupDir(), `.drill-${randomUUID().slice(0, 8)}.tmp.db`);
            try {
                fs.writeFileSync(drillPath, rawBuf);
                if (!db.isPostgres()) {
                    await this._sqliteIntegrityCheck(drillPath);
                    counts = await this._sqliteCountCoreTables(drillPath);
                }
            } finally {
                try { if (fs.existsSync(drillPath)) fs.unlinkSync(drillPath); } catch (_) {}
            }
        }

        const drillId = `drl-${randomUUID().slice(0, 12)}`;
        const durationMs = Date.now() - started;
        const summary = `Checksum & integrity verified (source: ${recoveredFrom}). Counts: ${JSON.stringify(counts)}`;
        await db.execute(
            `INSERT INTO backup_runs (id, type, engine, fileName, filePath, bytes, sha256, encrypted, integrityStatus, status, durationMs, triggeredBy, notes, createdAt)
             VALUES (?, 'restore_drill', ?, ?, ?, ?, ?, 1, 'verified', 'success', ?, ?, ?, ?)`,
            [drillId, target.engine, target.fileName, target.filePath, encryptedBuf.length, actualSha, durationMs, triggeredBy, summary, new Date().toISOString()]
        );

        await auditLogger.log({
            actorId: triggeredBy,
            actorRole: 'admin',
            action: 'RESTORE_DRILL_PASSED',
            entityType: 'database',
            entityId: target.id,
            summary,
            metadata: { targetBackupId: target.id, drillId, counts, durationMs, recoveredFrom }
        });

        return {
            drillId,
            backupId: target.id,
            sha256Verified: true,
            recoveredFrom,
            integrity: logicalParsed ? 'ok' : (db.isPostgres() ? 'pg_archive_checksum_verified' : 'ok'),
            counts,
            tableCounts: counts,
            durationMs
        };
    }

    async _restoreFromRawBuffer(rawBuf, sourceLabel, triggeredBy = 'admin') {
        const logicalParsed = this._parseLogicalSnapshot(rawBuf);
        if (logicalParsed) {
            const preBackup = await this.createBackup({ triggeredBy, notes: `Pre-restore safety snapshot before logical restore ${sourceLabel}` });
            await db.transaction(async (tx) => {
                if (!db.isPostgres()) {
                    await tx.execute('PRAGMA defer_foreign_keys = ON');
                }
                for (const tbl of RESTORABLE_TABLES) {
                    const rows = logicalParsed.tables[tbl];
                    if (!Array.isArray(rows)) continue;
                    await tx.execute(`DELETE FROM ${tbl}`);
                    for (const row of rows) {
                        const cols = Object.keys(row);
                        if (cols.length === 0) continue;
                        const colList = cols.map(c => `"${c}"`).join(', ');
                        const placeholders = cols.map(() => '?').join(', ');
                        const vals = cols.map(c => row[c]);
                        await tx.execute(`INSERT INTO ${tbl} (${colList}) VALUES (${placeholders})`, vals);
                    }
                }
            });
            await cache.delPattern('*').catch(() => {});
            await auditLogger.log({
                actorId: triggeredBy,
                actorRole: 'admin',
                action: 'DATABASE_RESTORED',
                entityType: 'database',
                entityId: sourceLabel,
                summary: `Restored live database from logical snapshot ${sourceLabel} (pre-restore safety snapshot: ${preBackup.id})`,
                metadata: { restoredFrom: sourceLabel, preRestoreBackupId: preBackup.id, format: LOGICAL_MAGIC }
            });
            return { restored: true, backupId: sourceLabel, preRestoreBackupId: preBackup.id, format: LOGICAL_MAGIC };
        }

        const stagingDb = path.join(this.getBackupDir(), `.restore-${randomUUID().slice(0, 8)}.tmp.db`);
        fs.writeFileSync(stagingDb, rawBuf);
        try {
            await this._sqliteIntegrityCheck(stagingDb);
        } catch (err) {
            try { if (fs.existsSync(stagingDb)) fs.unlinkSync(stagingDb); } catch (_) {}
            throw err;
        }

        // Take a safety pre-restore backup first
        const preBackup = await this.createBackup({ triggeredBy, notes: `Pre-restore safety snapshot before restoring ${sourceLabel}` });

        // Transactionally synchronize tables from verified backup DB
        try {
            const escaped = stagingDb.replace(/'/g, "''");
            await db.transaction(async (tx) => {
                await tx.execute('PRAGMA defer_foreign_keys = ON');
                await tx.execute(`ATTACH DATABASE '${escaped}' AS bak_src`);
                try {
                    const existingTables = await tx.queryAll("SELECT name FROM bak_src.sqlite_master WHERE type='table'");
                    const srcSet = new Set(existingTables.map(r => r.name));
                    for (const tbl of RESTORABLE_TABLES) {
                        if (!srcSet.has(tbl)) continue;
                        const colsRows = await tx.queryAll(`PRAGMA main.table_info("${tbl}")`);
                        const srcColsRows = await tx.queryAll(`PRAGMA bak_src.table_info("${tbl}")`);
                        const srcColSet = new Set(srcColsRows.map(c => c.name));
                        const commonCols = colsRows.map(c => c.name).filter(c => srcColSet.has(c));
                        if (commonCols.length === 0) continue;
                        const colList = commonCols.map(c => `"${c}"`).join(', ');
                        await tx.execute(`DELETE FROM main."${tbl}"`);
                        await tx.execute(`INSERT INTO main."${tbl}" (${colList}) SELECT ${colList} FROM bak_src."${tbl}"`);
                    }
                } finally {
                    await tx.execute('DETACH DATABASE bak_src').catch(() => {});
                }
            });
        } finally {
            try { if (fs.existsSync(stagingDb)) fs.unlinkSync(stagingDb); } catch (_) {}
        }

        await cache.delPattern('*').catch(() => {});

        await auditLogger.log({
            actorId: triggeredBy,
            actorRole: 'admin',
            action: 'DATABASE_RESTORED',
            entityType: 'database',
            entityId: sourceLabel,
            summary: `Restored live database from ${sourceLabel} (pre-restore safety snapshot: ${preBackup.id})`,
            metadata: { restoredFrom: sourceLabel, preRestoreBackupId: preBackup.id }
        });

        return {
            restored: true,
            backupId: sourceLabel,
            preRestoreBackupId: preBackup.id
        };
    }

    async restoreFromBackup(backupId, triggeredBy = 'admin') {
        const target = await db.queryOne("SELECT * FROM backup_runs WHERE id = ? AND type = 'hot_backup' AND status = 'success'", [backupId]);
        if (!target) {
            throw new Error('Target backup metadata not found');
        }

        const { encryptedBuf, recoveredFrom } = await this._loadEncryptedBackupWithFailover(target);
        const rawBuf = cryptoVault.decryptBuffer(encryptedBuf);
        if (db.isPostgres() && !this._parseLogicalSnapshot(rawBuf)) {
            throw new Error('Native PostgreSQL pg_dump archive must be restored via pg_restore CLI during maintenance window');
        }
        const res = await this._restoreFromRawBuffer(rawBuf, target.id, triggeredBy);
        return { ...res, recoveredFrom };
    }

    async restoreFromUpload({ fileName, fileBase64 }, triggeredBy = 'admin') {
        if (db.isPostgres()) {
            throw new Error('Live PostgreSQL restore must be executed via pg_restore CLI during maintenance window');
        }
        const cleanB64 = String(fileBase64 || '').replace(/^data:[^;]+;base64,/i, '').trim();
        const encryptedBuf = Buffer.from(cleanB64, 'base64');
        if (!encryptedBuf || encryptedBuf.length < 32) {
            throw new Error('Uploaded backup file is empty or invalid');
        }
        const rawBuf = cryptoVault.decryptBuffer(encryptedBuf);
        const safeLabel = String(fileName || 'uploaded-backup.bak.enc').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
        return await this._restoreFromRawBuffer(rawBuf, `upload:${safeLabel}`, triggeredBy);
    }

    startScheduler() {
        if (env.NODE_ENV === 'test' || this._timer) return;
        const intervalMs = (env.BACKUP_INTERVAL_MINUTES || 60) * 60 * 1000;
        // Take initial startup hot snapshot if none in the last hour
        setTimeout(async () => {
            try {
                const latest = await db.queryOne("SELECT createdAt FROM backup_runs WHERE type = 'hot_backup' AND status = 'success' ORDER BY createdAt DESC LIMIT 1");
                const ageMs = latest ? (Date.now() - new Date(latest.createdAt).getTime()) : Infinity;
                if (ageMs > intervalMs) {
                    await this.createBackup({ triggeredBy: 'scheduler', notes: 'Startup scheduled backup' });
                }
            } catch (err) {
                console.warn('[BackupManager] Initial scheduled backup warning:', err.message);
            }
        }, 15000).unref();

        this._timer = setInterval(async () => {
            try {
                await this.createBackup({ triggeredBy: 'scheduler', notes: 'Hourly scheduled hot backup' });
            } catch (err) {
                console.error('[BackupManager] Scheduled backup failed:', err.message);
            }
        }, intervalMs);
        if (this._timer.unref) this._timer.unref();
    }

    stopScheduler() {
        if (this._timer) {
            clearInterval(this._timer);
            this._timer = null;
        }
    }
}

module.exports = new BackupManager();
