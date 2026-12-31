const request = require('supertest');
const fs = require('fs');
const path = require('path');
const app = require('../src/app');
const db = require('../src/config/db');
const totp = require('../src/utils/totp');

describe('Private Admin Login Door, 8-Hour Admin Session & Free Google Authenticator 2FA', () => {
    const SLUG = 'hq-vault-test-9482';
    let origSlug;

    beforeAll(() => {
        origSlug = process.env.ADMIN_LOGIN_SLUG;
    });

    afterEach(async () => {
        if (origSlug === undefined) delete process.env.ADMIN_LOGIN_SLUG;
        else process.env.ADMIN_LOGIN_SLUG = origSlug;
    });

    afterAll(async () => {
        if (origSlug === undefined) delete process.env.ADMIN_LOGIN_SLUG;
        else process.env.ADMIN_LOGIN_SLUG = origSlug;
        await db.execute(
            "UPDATE users SET totpSecret = NULL, totpEnabled = 0, totpRecoveryHashesJson = NULL WHERE LOWER(username) = 'admin'"
        ).catch(() => {});
    });

    test('1. Pure-Node RFC 6238 TOTP generates and verifies 6-digit codes and rejects wrong codes', () => {
        const secret = totp.generateSecret(20);
        expect(secret.length).toBeGreaterThanOrEqual(26);
        const now = Date.now();
        const code = totp.generateTotp(secret, now);
        expect(code).toMatch(/^\d{6}$/);
        expect(totp.verifyTotp(secret, code, 1, now)).toBe(true);
        expect(totp.verifyTotp(secret, code === '000000' ? '111111' : '000000', 1, now)).toBe(false);
        const uri = totp.buildOtpAuthUri({ account: 'admin@rownaa.com', issuer: 'Rownaa Admin', secret });
        expect(uri).toContain('otpauth://totp/');
        expect(uri).toContain(secret);
    });

    test('2. Private Admin Login slug hides admin-login.html, blocks Admin on public login, and issues 8-hour cookie', async () => {
        process.env.ADMIN_LOGIN_SLUG = SLUG;

        // Public login rejects Admin with generic Invalid credentials (no discovery or lockout DoS)
        const pubAdmin = await request(app).post('/api/auth/login').send({ username: 'admin', password: 'admin123' });
        expect(pubAdmin.status).toBe(400);
        expect(pubAdmin.body.error).toBe('Invalid credentials');

        // Public login still works normally for Customers
        const pubCust = await request(app).post('/api/auth/login').send({ username: 'customer', password: 'customer123' });
        expect(pubCust.status).toBe(200);
        expect(pubCust.body.role).toBe('customer');

        // Direct /admin-login.html returns 404, while secret /<slug> returns 200
        const directRes = await request(app).get('/admin-login.html');
        expect(directRes.status).toBe(404);
        const slugPageRes = await request(app).get(`/${SLUG}`);
        expect(slugPageRes.status).toBe(200);
        expect(slugPageRes.text).toContain('Administrator Sign In');

        // Wrong slug API returns 404
        const badGate = await request(app).post('/api/auth/admin-gate/wrong-slug/login').send({ username: 'admin', password: 'admin123' });
        expect(badGate.status).toBe(404);

        // Customer cannot use private Admin gate
        const custGate = await request(app).post(`/api/auth/admin-gate/${SLUG}/login`).send({ username: 'customer', password: 'customer123' });
        expect(custGate.status).toBe(400);

        // Admin succeeds on secret slug with 8-hour Max-Age=28800 cookie
        const okGate = await request(app).post(`/api/auth/admin-gate/${SLUG}/login`).send({ username: 'admin', password: 'admin123' });
        expect(okGate.status).toBe(200);
        expect(okGate.body.role).toBe('admin');
        const tokenCookie = (okGate.headers['set-cookie'] || []).find(c => c.startsWith('token=')) || '';
        expect(tokenCookie).toContain('Max-Age=28800');
    });

    test('3. Full Google Authenticator 2FA lifecycle (setup -> enable -> require on login -> TOTP login -> recovery code consume -> disable)', async () => {
        process.env.ADMIN_LOGIN_SLUG = SLUG;

        const login1 = await request(app).post(`/api/auth/admin-gate/${SLUG}/login`).send({ username: 'admin', password: 'admin123' });
        expect(login1.status).toBe(200);
        const adminCookie = login1.headers['set-cookie'];

        // Customer cannot access Admin 2FA setup
        const custLogin = await request(app).post('/api/auth/login').send({ username: 'customer', password: 'customer123' });
        const custSetup = await request(app).post('/api/auth/2fa/setup').set('Cookie', custLogin.headers['set-cookie']);
        expect(custSetup.status).toBe(403);

        // Admin starts setup & enables 2FA with live TOTP code
        const setupRes = await request(app).post('/api/auth/2fa/setup').set('Cookie', adminCookie);
        expect(setupRes.status).toBe(200);
        const { secret } = setupRes.body;
        const liveCode = totp.generateTotp(secret);

        const enableRes = await request(app).post('/api/auth/2fa/enable').set('Cookie', adminCookie).send({ secret, code: liveCode });
        expect(enableRes.status).toBe(200);
        expect(enableRes.body.enabled).toBe(true);
        expect(enableRes.body.recoveryCodes.length).toBe(6);
        const firstRecovery = enableRes.body.recoveryCodes[0];

        // Login without 2FA code -> 401 requires2FA
        const noCode = await request(app).post(`/api/auth/admin-gate/${SLUG}/login`).send({ username: 'admin', password: 'admin123' });
        expect(noCode.status).toBe(401);
        expect(noCode.body.requires2FA).toBe(true);

        // Login with wrong code -> 401
        const badCode = await request(app).post(`/api/auth/admin-gate/${SLUG}/login`).send({ username: 'admin', password: 'admin123', totpCode: liveCode === '999999' ? '888888' : '999999' });
        expect(badCode.status).toBe(401);

        // Login with valid TOTP code -> 200
        const okTotp = await request(app).post(`/api/auth/admin-gate/${SLUG}/login`).send({ username: 'admin', password: 'admin123', totpCode: totp.generateTotp(secret) });
        expect(okTotp.status).toBe(200);

        // Login with one-time recovery code -> 200, reusing same recovery code -> 401
        const okRec = await request(app).post(`/api/auth/admin-gate/${SLUG}/login`).send({ username: 'admin', password: 'admin123', totpCode: firstRecovery });
        expect(okRec.status).toBe(200);
        const reuseRec = await request(app).post(`/api/auth/admin-gate/${SLUG}/login`).send({ username: 'admin', password: 'admin123', totpCode: firstRecovery });
        expect(reuseRec.status).toBe(401);

        // Disable 2FA cleanly
        const disableRes = await request(app).post('/api/auth/2fa/disable').set('Cookie', okTotp.headers['set-cookie']).send({
            currentPassword: 'admin123',
            code: totp.generateTotp(secret)
        });
        expect(disableRes.status).toBe(200);
        expect(disableRes.body.enabled).toBe(false);

        // Verify UI elements exist
        const adminHtml = fs.readFileSync(path.resolve(__dirname, '../admin-panel.html'), 'utf8');
        expect(adminHtml).toContain('id="admin-2fa-card"');
        expect(adminHtml).toContain('window.startAdmin2faSetup');
    });
});
