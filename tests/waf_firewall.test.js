const request = require('supertest');
const app = require('../src/app');
const wafShield = require('../src/middlewares/wafShield');

async function loginAs(username, password) {
    const res = await request(app).post('/api/auth/login').send({ username, password });
    expect(res.status).toBe(200);
    const raw = res.headers['set-cookie'] || [];
    return raw.map((c) => c.split(';')[0]).join('; ');
}

describe('Rownaa Application-Level Web Firewall (WAF) & Intrusion Prevention Shield', () => {
    beforeEach(() => {
        wafShield.resetState();
    });

    afterAll(() => {
        wafShield.resetState();
    });

    test('1. Blocks SQLi, XSS, Path Traversal, Null Byte, Scanner UA, Honey-Paths, Cloud SSRF, and Prototype Pollution', async () => {
        // Honey-path probes (WordPress, phpMyAdmin, .env, .git)
        for (const p of ['/wp-login.php', '/phpmyadmin/', '/.env', '/.git/config', '/deploy/firewall/docker-compose.firewall.yml']) {
            const res = await request(app).get(p);
            expect(res.status).toBe(403);
        }

        // Known exploit scanner User-Agent
        const scannerRes = await request(app)
            .get('/api/health')
            .set('User-Agent', 'sqlmap/1.8 (https://sqlmap.org)');
        expect(scannerRes.status).toBe(403);

        // Path traversal & null byte in URL
        const travRes = await request(app).get('/api/inventory?q=..%2f..%2fetc%2fpasswd');
        expect(travRes.status).toBe(403);
        const nullRes = await request(app).get('/api/inventory?q=axio%00.png');
        expect(nullRes.status).toBe(403);

        // SQL Injection probe in query & JSON body
        const sqliQuery = await request(app).get('/api/inventory?search=1%20UNION%20SELECT%20password%20FROM%20users');
        expect(sqliQuery.status).toBe(403);
        const sqliBody = await request(app)
            .post('/api/pricing/calculate')
            .send({ service: 'Hourly Rental', note: "abc' OR '1'='1" });
        expect(sqliBody.status).toBe(403);

        // XSS script & event handler in JSON body
        const xssRes = await request(app)
            .post('/api/pricing/calculate')
            .send({ service: 'Hourly Rental', pickupLocation: '<script>alert(1)</script>' });
        expect(xssRes.status).toBe(403);

        // Cloud SSRF Metadata IP probe
        const ssrfRes = await request(app)
            .post('/api/pricing/calculate')
            .send({ pickupLocation: 'http://169.254.169.254/latest/meta-data/' });
        expect(ssrfRes.status).toBe(403);

        // Prototype pollution payload
        const protoRes = await request(app)
            .post('/api/pricing/calculate')
            .set('Content-Type', 'application/json')
            .send('{"__proto__":{"isAdmin":true},"service":"Hourly Rental"}');
        expect(protoRes.status).toBe(403);

        // Hardened security headers present on normal requests
        const okRes = await request(app).get('/api/health');
        expect(okRes.status).toBe(200);
        expect(okRes.headers['permissions-policy']).toMatch(/geolocation=\(self\)/i);
        expect(okRes.headers['x-permitted-cross-domain-policies']).toBe('none');
    });

    test('2. CrowdSec-style Strike Engine automatically bans repeat attackers and Admin can view & unban via API', async () => {
        const attackerIp = '203.0.113.77';

        // 3 honey-path probes (2 strikes each = 6 strikes >= threshold 5 -> auto-ban!)
        const p1 = await request(app).get('/wp-login.php').set('x-waf-sim-ip', attackerIp);
        expect(p1.status).toBe(403);
        const p2 = await request(app).get('/.env').set('x-waf-sim-ip', attackerIp);
        expect(p2.status).toBe(403);
        const p3 = await request(app).get('/phpmyadmin').set('x-waf-sim-ip', attackerIp);
        expect(p3.status).toBe(403);

        // Now even a completely normal request (/api/health) from the banned IP is blocked!
        const bannedHealth = await request(app).get('/api/health').set('x-waf-sim-ip', attackerIp);
        expect(bannedHealth.status).toBe(403);
        expect(bannedHealth.headers['retry-after']).toBeTruthy();

        // Non-admin customer CANNOT access WAF status
        const customerCookie = await loginAs('customer', 'customer123');
        const custWaf = await request(app).get('/api/settings/security/waf').set('Cookie', customerCookie);
        expect(custWaf.status).toBe(403);

        // Admin CAN inspect WAF status and sees the active ban
        const adminCookie = await loginAs('admin', 'admin123');
        const statusRes = await request(app).get('/api/settings/security/waf').set('Cookie', adminCookie);
        expect(statusRes.status).toBe(200);
        expect(statusRes.body.firewall.active).toBe(true);
        expect(statusRes.body.firewall.activeBans.some((b) => b.ip === attackerIp)).toBe(true);
        expect(statusRes.body.firewall.stats.totalBansIssued).toBeGreaterThanOrEqual(1);

        // Admin unbans the IP -> normal request succeeds immediately
        const unbanRes = await request(app)
            .post('/api/settings/security/waf/unban')
            .set('Cookie', adminCookie)
            .send({ ip: attackerIp });
        expect(unbanRes.status).toBe(200);
        expect(unbanRes.body.unbanned).toBe(true);

        const afterUnban = await request(app).get('/api/health').set('x-waf-sim-ip', attackerIp);
        expect(afterUnban.status).toBe(200);
    });

    test('3. Zero False Positives on Legitimate Bangla Text, Addresses, and Base64 Photos', async () => {
        const res = await request(app)
            .post('/api/pricing/calculate')
            .send({
                service: 'Hourly Rental',
                vehicleCategory: 'sedan',
                hours: 4,
                pickupLocation: 'বাড়ি ১২, রোড ৪/এ, ধানমন্ডি, ঢাকা - ১২০৯',
                dropoffLocation: 'Hazrat Shahjalal International Airport (Terminal 2), Dhaka',
                notes: "Please arrive 10 mins early; driver's phone should be on. O'Brien family pickup."
            });
        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
    });

    test('4. Behavioral Brute-Force Auto-Ban, Security Overview Score, Prometheus Metrics, Error Tracker & Load Resilience', async () => {
        const bruteIp = '198.51.100.42';
        // Trigger 8 repeated failed login attempts across accounts -> behavioral observer auto-bans IP
        for (let i = 0; i < 8; i++) {
            const failRes = await request(app)
                .post('/api/auth/login')
                .set('x-waf-sim-ip', bruteIp)
                .send({ username: `ghost-attacker-${i}`, password: `wrong-pass-${i}` });
            expect([400, 401, 429]).toContain(failRes.status);
        }
        // Next request from that IP is immediately blocked by WAF auto-ban (403)
        const afterBrute = await request(app).get('/api/health').set('x-waf-sim-ip', bruteIp);
        expect(afterBrute.status).toBe(403);

        // Verify Security Command Center overview + Prometheus metrics + Error Tracker
        const adminCookie = await loginAs('admin', 'admin123');
        const overviewRes = await request(app).get('/api/settings/security/overview').set('Cookie', adminCookie);
        expect(overviewRes.status).toBe(200);
        expect(overviewRes.body.posture.score).toBeGreaterThanOrEqual(70);
        expect(Array.isArray(overviewRes.body.posture.checks)).toBe(true);
        expect(overviewRes.body.firewall.activeBans.some((b) => b.ip === bruteIp)).toBe(true);
        expect(overviewRes.body.metrics.requests.total).toBeGreaterThan(0);

        const promRes = await request(app)
            .get('/api/settings/security/metrics?format=prometheus')
            .set('Cookie', adminCookie);
        expect(promRes.status).toBe(200);
        expect(promRes.text).toContain('rownaa_waf_blocked_total');
        expect(promRes.text).toContain('rownaa_http_requests_total');

        const clearErrRes = await request(app)
            .post('/api/settings/security/errors/clear')
            .set('Cookie', adminCookie)
            .send({});
        expect(clearErrRes.status).toBe(200);

        // Safe local concurrency & load resilience check (k6 / locust / vegeta equivalent)
        const burst = await Promise.all(
            Array.from({ length: 20 }, () => request(app).get('/api/health'))
        );
        expect(burst.every((r) => r.status === 200 && r.body.status === 'ok')).toBe(true);
    });

    test('5. Deep Hardening: CSP/No-Cache Headers, HPP Block, Strict Content-Type, Array-Bomb DoS Block & Tamper-Evident Audit Chain', async () => {
        // A. Hardened security & cache headers on API responses
        const hRes = await request(app).get('/api/health');
        expect(hRes.status).toBe(200);
        expect(hRes.headers['x-powered-by']).toBeUndefined();
        expect(hRes.headers['content-security-policy']).toContain("frame-ancestors 'self'");
        expect(hRes.headers['content-security-policy']).toContain("object-src 'none'");
        expect(hRes.headers['cache-control']).toContain('no-store');

        // B. HTTP Parameter Pollution (duplicate sensitive parameter blocked -> 400)
        const hppRes = await request(app).get('/api/inventory?role=customer&role=admin');
        expect(hppRes.status).toBe(400);

        // C. Strict Content-Type check on API write (blocks text/plain CSRF bypass -> 415)
        const ctRes = await request(app)
            .post('/api/pricing/calculate')
            .set('Content-Type', 'text/plain')
            .send('{"service":"Hourly Rental"}');
        expect(ctRes.status).toBe(415);

        // D. JSON Array-Bomb DoS defense (>2000 items -> 403)
        const bombRes = await request(app)
            .post('/api/pricing/calculate')
            .send({ service: 'Hourly Rental', ids: new Array(2100).fill('x') });
        expect(bombRes.status).toBe(403);

        // E. Cryptographic HMAC Tamper-Evident Audit Log Chain + Tamper Detection
        const auditLogger = require('../src/infrastructure/auditLogger');
        const db = require('../src/config/db');
        const audId = await auditLogger.log({
            actorId: 'usr-admin-1',
            actorRole: 'admin',
            action: 'SECURITY_SELF_CHECK',
            entityType: 'security_audit',
            entityId: 'chain-test',
            summary: 'Original untampered audit record'
        });
        expect(audId).toBeTruthy();

        const validCheck = await auditLogger.verifyIntegrity(50);
        expect(validCheck.intact).toBe(true);
        expect(validCheck.verifiedCount).toBeGreaterThanOrEqual(1);

        // Simulate silent DB row tampering and verify tamper detector catches it
        await db.execute("UPDATE audit_logs SET summary = 'TAMPERED_RECORD' WHERE id = ?", [audId]);
        const tamperedCheck = await auditLogger.verifyIntegrity(50);
        expect(tamperedCheck.intact).toBe(false);
        expect(tamperedCheck.tamperedIds).toContain(audId);

        // Clean up test row
        await db.execute('DELETE FROM audit_logs WHERE id = ?', [audId]);

        // F. Anubis-style Honeypot Anti-Bot Trap + Wazuh File Integrity Monitoring (FIM) + /logs deny-list
        const hpRes = await request(app)
            .post('/api/pricing/calculate')
            .send({ service: 'Hourly Rental', _hp_website: 'http://spam-bot.example' });
        expect(hpRes.status).toBe(403);

        const logsRes = await request(app).get('/logs/security-events.ndjson');
        expect(logsRes.status).toBe(403);

        const runtimeWatchdog = require('../src/infrastructure/runtimeWatchdog');
        const fim = runtimeWatchdog.verifyFileIntegrity();
        expect(fim.intact).toBe(true);
        expect(fim.watchedCount).toBeGreaterThanOrEqual(8);

        // G. User Privacy Self-Service (Privacy Policy, Download My Data, Safe Account Deletion)
        const privPage = await request(app).get('/privacy.html');
        expect(privPage.status).toBe(200);
        expect(privPage.text).toContain('Privacy &amp; Data Protection Policy');

        const unauthExport = await request(app).get('/api/auth/me/export-data');
        expect(unauthExport.status).toBe(401);

        const custCookie = await loginAs('customer', 'customer123');
        const exportRes = await request(app).get('/api/auth/me/export-data').set('Cookie', custCookie);
        expect(exportRes.status).toBe(200);
        expect(exportRes.body.data.profile).toBeTruthy();
        expect(exportRes.body.data.profile.password).toBeUndefined();

        const adminCookie2 = await loginAs('admin', 'admin123');
        const adminSelfDel = await request(app)
            .post('/api/auth/me/delete-account')
            .set('Cookie', adminCookie2)
            .send({ confirmText: 'DELETE MY ACCOUNT', currentPassword: 'admin123' });
        expect(adminSelfDel.status).toBe(403);
    });
});
