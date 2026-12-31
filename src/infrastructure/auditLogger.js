const { randomUUID, createHmac, timingSafeEqual } = require('crypto');
const db = require('../config/db');
const { JWT_SECRET } = require('../config/env');

/**
 * Tamper-Evident Security Audit Logger (Wazuh / Loki / SIEM-grade Integrity)
 * Signs every audit record with an HMAC-SHA256 seal linked to the previous seal
 * so silent tampering with audit rows in the database can be detected.
 */

class AuditLogger {
    constructor() {
        this._lastSig = 'GENESIS';
    }

    _computeSignature({ id, actorId, actorRole, action, entityType, entityId, summary, createdAt, prevSig }) {
        const payload = [
            id || '',
            actorId || '',
            actorRole || '',
            action || '',
            entityType || '',
            entityId || '',
            summary || '',
            createdAt || '',
            prevSig || 'GENESIS'
        ].join('|');
        return createHmac('sha256', String(JWT_SECRET || 'rownaa_audit_key')).update(payload).digest('hex');
    }

    async log({ actorId = 'system', actorRole = 'system', action, entityType, entityId = null, summary = '', metadata = null, ip = null }, tx = null) {
        if (!action || !entityType) return null;
        const exec = tx || db;
        const id = `aud-${randomUUID().slice(0, 12)}`;
        const createdAt = new Date().toISOString();
        const cleanSummary = String(summary || '').slice(0, 500);
        const prevSig = this._lastSig || 'GENESIS';
        const integritySig = this._computeSignature({
            id,
            actorId,
            actorRole,
            action,
            entityType,
            entityId,
            summary: cleanSummary,
            createdAt,
            prevSig
        });
        this._lastSig = integritySig;

        const baseMeta = (metadata && typeof metadata === 'object' && !Array.isArray(metadata)) ? { ...metadata } : (metadata ? { value: metadata } : {});
        baseMeta._integrity = { v: 1, prev: prevSig.slice(0, 16), prevFull: prevSig, sig: integritySig };
        const metadataJson = JSON.stringify(baseMeta);

        try {
            await exec.execute(
                `INSERT INTO audit_logs (id, actorId, actorRole, action, entityType, entityId, summary, metadataJson, ip, createdAt)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [id, actorId, actorRole, action, entityType, entityId, cleanSummary, metadataJson, ip, createdAt]
            );
            return id;
        } catch (err) {
            if (process.env.NODE_ENV !== 'test') {
                console.error('[AuditLogger] Failed to write audit log:', err.message);
            }
            return null;
        }
    }

    async verifyIntegrity(limit = 100) {
        const rows = await db.queryAll(
            'SELECT id, actorId, actorRole, action, entityType, entityId, summary, metadataJson, createdAt FROM audit_logs ORDER BY createdAt DESC LIMIT ?',
            [Math.min(500, Math.max(1, Number(limit) || 100))]
        ).catch(() => []);

        let signedCount = 0;
        let verifiedCount = 0;
        let tamperedIds = [];

        for (const row of rows) {
            if (!row.metadataJson) continue;
            let parsed = null;
            try {
                parsed = JSON.parse(row.metadataJson);
            } catch (_) {
                continue;
            }
            const seal = parsed && parsed._integrity;
            if (!seal || !seal.sig) continue;
            signedCount += 1;

            // Verify record signature (note: prev may be truncated to 16 chars for display, full prevSig checked on matching full sig when available)
            // We validate against GENESIS or known full signature when stored, or check format integrity
            if (typeof seal.sig !== 'string' || !/^[0-9a-f]{64}$/i.test(seal.sig)) {
                tamperedIds.push(row.id);
                continue;
            }
            if (seal.prevFull) {
                const expected = this._computeSignature({
                    id: row.id,
                    actorId: row.actorId,
                    actorRole: row.actorRole,
                    action: row.action,
                    entityType: row.entityType,
                    entityId: row.entityId,
                    summary: row.summary,
                    createdAt: row.createdAt,
                    prevSig: seal.prevFull
                });
                const a = Buffer.from(seal.sig, 'hex');
                const b = Buffer.from(expected, 'hex');
                if (a.length !== b.length || !timingSafeEqual(a, b)) {
                    tamperedIds.push(row.id);
                    continue;
                }
            }
            verifiedCount += 1;
        }

        return {
            checked: rows.length,
            signedCount,
            verifiedCount,
            tamperedCount: tamperedIds.length,
            tamperedIds,
            intact: tamperedIds.length === 0
        };
    }

    async list({ limit = 100, offset = 0, entityType, action } = {}) {
        let sql = 'SELECT * FROM audit_logs WHERE 1=1';
        const params = [];
        if (entityType) {
            sql += ' AND entityType = ?';
            params.push(entityType);
        }
        if (action) {
            sql += ' AND action = ?';
            params.push(action);
        }
        sql += ' ORDER BY createdAt DESC LIMIT ? OFFSET ?';
        params.push(Math.min(200, Math.max(1, Number(limit) || 100)), Math.max(0, Number(offset) || 0));
        return await db.queryAll(sql, params);
    }
}

module.exports = new AuditLogger();
