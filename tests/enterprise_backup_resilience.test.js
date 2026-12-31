const fs = require('fs');
const os = require('os');
const path = require('path');
const request = require('supertest');
const app = require('../src/app');
const db = require('../src/config/db');
const backupManager = require('../src/infrastructure/backupManager');
const s3BackupClient = require('../src/infrastructure/s3BackupClient');
const cryptoVault = require('../src/utils/cryptoVault');

describe('Enterprise 3-2-1 Multi-Location Encrypted Backup & Automatic Failover Suite', () => {
    const origFetch = global.fetch;
    const savedEnv = {};
    const tempDirs = [];
    let adminCookie;

    function makeTempDir(prefix) {
        const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
        tempDirs.push(d);
        return d;
    }

    beforeAll(async () => {
        [
            'BACKUP_SECONDARY_DIR',
            'BACKUP_S3_ENDPOINT', 'BACKUP_S3_BUCKET', 'BACKUP_S3_REGION', 'BACKUP_S3_ACCESS_KEY_ID', 'BACKUP_S3_SECRET_ACCESS_KEY', 'BACKUP_S3_PREFIX',
            'BACKUP_S3_DR_ENDPOINT', 'BACKUP_S3_DR_BUCKET', 'BACKUP_S3_DR_REGION', 'BACKUP_S3_DR_ACCESS_KEY_ID', 'BACKUP_S3_DR_SECRET_ACCESS_KEY', 'BACKUP_S3_DR_PREFIX'
        ].forEach(k => { savedEnv[k] = process.env[k]; });

        const adm = await request(app).post('/api/auth/login').send({ username: 'admin', password: 'admin123' });
        expect(adm.status).toBe(200);
        adminCookie = adm.headers['set-cookie'];
    });

    afterEach(() => {
        global.fetch = origFetch;
        Object.keys(savedEnv).forEach(k => {
            if (savedEnv[k] === undefined) delete process.env[k];
            else process.env[k] = savedEnv[k];
        });
    });

    afterAll(async () => {
        for (const d of tempDirs) {
            try { fs.rmSync(d, { recursive: true, force: true }); } catch (_) {}
        }
    });

    test('1. AWS SigV4 signing produces valid Authorization, x-amz-date, and x-amz-content-sha256 headers', () => {
        const body = Buffer.from('ROWNA_ENCRYPTED_PAYLOAD');
        const payloadHash = s3BackupClient.sha256Hex(body);
        const headers = s3BackupClient.signRequest({
            method: 'PUT',
            url: 'https://rownaa-vault.sgp1.digitaloceanspaces.com/rownaa-backups/test.bak.enc',
            region: 'sgp1',
            accessKeyId: 'AKIAEXAMPLE123',
            secretAccessKey: 'SECRETEXAMPLE456',
            payloadHash,
            contentType: 'application/octet-stream',
            now: new Date('2026-12-30T00:00:00.000Z')
        });
        expect(headers.Authorization).toMatch(/^AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE123\/20261230\/sgp1\/s3\/aws4_request, SignedHeaders=/);
        expect(headers['x-amz-content-sha256']).toBe(payloadHash);
        expect(headers['x-amz-date']).toBe('20261230T000000Z');
    });

    test('2. Multi-destination 3-2-1 replication succeeds across remaining targets even when S3 Primary fails (HTTP 500)', async () => {
        const secDir = makeTempDir('rownaa-sec-bak-');
        process.env.BACKUP_SECONDARY_DIR = secDir;
        process.env.BACKUP_S3_ENDPOINT = 'https://sgp1.digitaloceanspaces.com';
        process.env.BACKUP_S3_BUCKET = 'rownaa-primary-vault';
        process.env.BACKUP_S3_REGION = 'sgp1';
        process.env.BACKUP_S3_ACCESS_KEY_ID = 'TESTKEY1';
        process.env.BACKUP_S3_SECRET_ACCESS_KEY = 'TESTSECRET1';
        process.env.BACKUP_S3_PREFIX = 'prod';

        process.env.BACKUP_S3_DR_ENDPOINT = 'https://r2.example.cloudflarestorage.com';
        process.env.BACKUP_S3_DR_BUCKET = 'rownaa-dr-vault';
        process.env.BACKUP_S3_DR_REGION = 'auto';
        process.env.BACKUP_S3_DR_ACCESS_KEY_ID = 'TESTKEY2';
        process.env.BACKUP_S3_DR_SECRET_ACCESS_KEY = 'TESTSECRET2';
        process.env.BACKUP_S3_DR_PREFIX = 'dr';

        const uploadedKeys = [];
        global.fetch = jest.fn(async (url) => {
            const u = String(url);
            if (u.includes('rownaa-primary-vault')) {
                return { ok: false, status: 500, text: async () => 'Simulated Spaces Outage' };
            }
            if (u.includes('rownaa-dr-vault')) {
                uploadedKeys.push(u);
                return { ok: true, status: 200, headers: { get: () => '"etag-ok"' } };
            }
            throw new Error(`Unexpected fetch URL: ${u}`);
        });

        const result = await backupManager.createBackup({ triggeredBy: 'admin', notes: '3-2-1 failover test' });
        expect(result.status).toBe('success');
        expect(Array.isArray(result.destinations)).toBe(true);

        const byTarget = Object.fromEntries(result.destinations.map(d => [d.target, d.status]));
        expect(byTarget.primary_local).toBe('ok');
        expect(byTarget.secondary_mirror).toBe('ok');
        expect(byTarget.cloud_s3_primary).toBe('failed');
        expect(byTarget.cloud_s3_dr).toBe('ok');
        expect(uploadedKeys.length).toBeGreaterThanOrEqual(1);

        // Verify Secondary Mirror copy exists & matches SHA-256
        const mirrorPath = path.join(secDir, result.fileName);
        expect(fs.existsSync(mirrorPath)).toBe(true);

        // 3. Automatic Restore Drill Failover when PRIMARY backup file is deleted
        fs.unlinkSync(result.filePath);
        const drillMissing = await backupManager.runRestoreDrill(result.id, 'admin');
        expect(drillMissing.sha256Verified).toBe(true);
        expect(drillMissing.recoveredFrom).toBe('secondary_mirror');
        expect(drillMissing.integrity).toBe('ok');
        expect(drillMissing.tableCounts.users).toBeGreaterThanOrEqual(1);

        // 4. Automatic Restore Drill Failover when PRIMARY backup file is corrupted/tampered
        fs.writeFileSync(result.filePath, Buffer.from('CORRUPTED_TAMPERED_BYTES_123456'));
        const drillTampered = await backupManager.runRestoreDrill(result.id, 'admin');
        expect(drillTampered.sha256Verified).toBe(true);
        expect(drillTampered.recoveredFrom).toBe('secondary_mirror');

        // Cleanup generated primary backup artifacts & DB record
        try { if (fs.existsSync(result.filePath)) fs.unlinkSync(result.filePath); } catch (_) {}
        try { if (fs.existsSync(`${result.filePath}.manifest.json`)) fs.unlinkSync(`${result.filePath}.manifest.json`); } catch (_) {}
        await db.execute('DELETE FROM backup_runs WHERE id = ?', [result.id]).catch(() => {});
    });

    test('3. Pure-JS Logical Encrypted Snapshot (RWNJ1) creates, encrypts, decrypts, and parses accurately without pg_dump', async () => {
        const snap = await backupManager.createLogicalSnapshot();
        expect(snap.format).toBe('RWNJ1');
        expect(snap.encryptedBytes).toBeGreaterThan(33);
        expect(snap.tableCounts.users).toBeGreaterThanOrEqual(1);
        expect(snap.sha256).toMatch(/^[a-f0-9]{64}$/);

        const raw = cryptoVault.decryptBuffer(snap.encryptedBuffer);
        const parsed = backupManager._parseLogicalSnapshot(raw);
        expect(parsed).toBeTruthy();
        expect(parsed.format).toBe('RWNJ1');
        expect(Array.isArray(parsed.tables.users)).toBe(true);
        expect(parsed.tables.users.length).toBe(snap.tableCounts.users);
    });

    test('4. GET /api/settings/system/diagnostics exposes live 3-2-1 backup destinations status', async () => {
        const res = await request(app).get('/api/settings/system/diagnostics').set('Cookie', adminCookie);
        expect(res.status).toBe(200);
        const dests = res.body.diagnostics?.backups?.destinations;
        expect(dests).toBeDefined();
        expect(dests.primaryLocal.configured).toBe(true);
        expect(dests).toHaveProperty('secondaryMirror');
        expect(dests).toHaveProperty('cloudS3Primary');
        expect(dests).toHaveProperty('cloudS3Dr');
        expect(dests).toHaveProperty('managedPostgresPitr');
        expect(dests.strategy).toContain('AES-256-GCM');
    });

    test('5. Super-Admin-only GET /api/settings/db/emergency-export blocks non-Super-Admin users and exports password-free full JSON with SHA-256', async () => {
        const unauth = await request(app).get('/api/settings/db/emergency-export');
        expect(unauth.status).toBe(401);

        const custLogin = await request(app).post('/api/auth/login').send({ username: 'customer', password: 'customer123' });
        const custRes = await request(app).get('/api/settings/db/emergency-export').set('Cookie', custLogin.headers['set-cookie']);
        expect(custRes.status).toBe(403);

        // Restricted sub-staff must also be blocked (403)
        const stamp = Date.now();
        const staffEmail = `noexport_${stamp}@rownaa.com`;
        const staffCreate = await request(app).post('/api/users/staff').set('Cookie', adminCookie).send({
            name: 'No Export Staff', email: staffEmail, role: 'Support Agent', hub: 'Dhaka', password: 'StaffPassword@123'
        });
        expect(staffCreate.status).toBe(201);
        const staffLogin = await request(app).post('/api/auth/login').send({ username: staffEmail, password: 'StaffPassword@123' });
        const staffRes = await request(app).get('/api/settings/db/emergency-export').set('Cookie', staffLogin.headers['set-cookie']);
        expect(staffRes.status).toBe(403);

        // Super Admin succeeds with full JSON, SHA-256 checksum, and zero password hashes
        const adminRes = await request(app).get('/api/settings/db/emergency-export').set('Cookie', adminCookie);
        expect(adminRes.status).toBe(200);
        expect(String(adminRes.headers['content-disposition'] || '')).toContain('rownaa-emergency-all-data-');
        const parsed = JSON.parse(adminRes.text);
        expect(parsed.sha256).toMatch(/^[a-f0-9]{64}$/);
        expect(Array.isArray(parsed.data.users)).toBe(true);
        expect(parsed.data.users.length).toBeGreaterThanOrEqual(1);
        expect(parsed.data.users.every(u => u.password === undefined)).toBe(true);
        expect(Array.isArray(parsed.data.bookings)).toBe(true);

        // Cleanup temp staff
        await db.execute('DELETE FROM staff_members WHERE id = ?', [staffCreate.body.staff.id]).catch(() => {});
        await db.execute('DELETE FROM users WHERE id = ?', [staffCreate.body.staff.userId]).catch(() => {});

        // Confirm Admin Panel HTML exposes the Super-Admin button, banner & handler
        const adminHtml = fs.readFileSync(path.resolve(__dirname, '../admin-panel.html'), 'utf8');
        expect(adminHtml).toContain('id="btn-emergency-export-all"');
        expect(adminHtml).toContain('id="admin-db-emergency-banner"');
        expect(adminHtml).toContain('window.downloadEmergencyAllData = async function');
    });
});
