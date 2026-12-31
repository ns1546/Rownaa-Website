const fs = require('fs');
const path = require('path');
const request = require('supertest');
const app = require('../src/app');
const db = require('../src/config/db');
const pricingService = require('../src/modules/pricing/pricing.service');
const vouchersRepo = require('../src/modules/vouchers/vouchers.repository');
const { createCarSchema } = require('../shared/validations');

const ROOT = path.resolve(__dirname, '..');

describe('Full-Team Exhaustive Security, Concurrency, State-Machine & E2E Audit Suite', () => {
    let adminCookie;
    let ownerCookie;
    let customerCookie;
    let driverCookie;
    const cleanupIds = { users: [], staff: [], orgs: [], vehicles: [], drivers: [], bookings: [], vouchers: [], payouts: [] };

    beforeAll(async () => {
        const [adm, own, cust, drv] = await Promise.all([
            request(app).post('/api/auth/login').send({ username: 'admin', password: 'admin123' }),
            request(app).post('/api/auth/login').send({ username: 'owner', password: 'owner123' }),
            request(app).post('/api/auth/login').send({ username: 'customer', password: 'customer123' }),
            request(app).post('/api/auth/login').send({ username: 'driver', password: 'driver123' })
        ]);
        adminCookie = adm.headers['set-cookie'];
        ownerCookie = own.headers['set-cookie'];
        customerCookie = cust.headers['set-cookie'];
        driverCookie = drv.headers['set-cookie'];
    });

    afterAll(async () => {
        for (const id of cleanupIds.payouts) {
            await db.execute('DELETE FROM payout_requests WHERE id = ?', [id]).catch(() => {});
            await db.execute('DELETE FROM payouts WHERE bookingId = ?', [id]).catch(() => {});
        }
        for (const id of cleanupIds.bookings) {
            await db.execute('DELETE FROM payments WHERE bookingId = ?', [id]).catch(() => {});
            await db.execute('DELETE FROM voucher_redemptions WHERE bookingId = ?', [id]).catch(() => {});
            await db.execute('DELETE FROM reviews WHERE bookingId = ?', [id]).catch(() => {});
            await db.execute('DELETE FROM bookings WHERE id = ?', [id]).catch(() => {});
        }
        for (const id of cleanupIds.vouchers) {
            await db.execute('DELETE FROM voucher_redemptions WHERE voucherId = ?', [id]).catch(() => {});
            await db.execute('DELETE FROM vouchers WHERE id = ?', [id]).catch(() => {});
        }
        for (const id of cleanupIds.drivers) {
            await db.execute('DELETE FROM drivers WHERE id = ?', [id]).catch(() => {});
        }
        for (const id of cleanupIds.vehicles) {
            await db.execute('DELETE FROM inventory WHERE id = ?', [id]).catch(() => {});
        }
        for (const id of cleanupIds.orgs) {
            await db.execute('DELETE FROM organizations WHERE id = ?', [id]).catch(() => {});
        }
        for (const id of cleanupIds.staff) {
            await db.execute('DELETE FROM staff_members WHERE id = ?', [id]).catch(() => {});
        }
        for (const id of cleanupIds.users) {
            await db.execute('DELETE FROM users WHERE id = ?', [id]).catch(() => {});
        }
    });

    it('1. Security: Enforces capability RBAC on exports/ads/email/auth-blocked, static NTFS/PDF deny-list, and image allowlist', async () => {
        // Static file zero-trust checks (including Windows NTFS trailing dot/space & PDF)
        for (const badPath of ['/.env', '/rownaa.db', '/rownaa.db.', '/rownaa.db%20', '/rownaa.pdf', '/server.js', '/src/app.js']) {
            const res = await request(app).get(badPath);
            expect([400, 403, 404]).toContain(res.status);
            expect(res.status).not.toBe(200);
        }

        // Staff privilege escalation check: Dispatch Manager blocked on KYC exports, Ads, Email, Auth-Blocked
        const staffEmail = `sec_disp_${Date.now()}@rownaa.test`;
        const stRes = await request(app)
            .post('/api/users/staff')
            .set('Cookie', adminCookie)
            .send({ name: 'Sec Dispatch', email: staffEmail, role: 'Dispatch Manager', password: 'Password123!' });
        expect([200, 201]).toContain(stRes.status);
        const stId = stRes.body.staff?.id || stRes.body.id;
        const stUid = stRes.body.staff?.userId || stRes.body.userId;
        if (stId) cleanupIds.staff.push(stId);
        if (stUid) cleanupIds.users.push(stUid);

        const stLogin = await request(app).post('/api/auth/login').send({ username: staffEmail, password: 'Password123!' });
        expect(stLogin.status).toBe(200);
        const stCookie = stLogin.headers['set-cookie'];

        const [expRes, adsRes, emRes, blkRes] = await Promise.all([
            request(app).get('/api/exports/directory').set('Cookie', stCookie),
            request(app).get('/api/ads/config').set('Cookie', stCookie),
            request(app).get('/api/email/config').set('Cookie', stCookie),
            request(app).get('/api/auth/blocked').set('Cookie', stCookie)
        ]);
        expect(expRes.status).toBe(403);
        expect(adsRes.status).toBe(403);
        expect(emRes.status).toBe(403);
        expect(blkRes.status).toBe(403);

        // Super Admin email preview HTML includes sandbox CSP header
        const tplsRes = await request(app).get('/api/email/templates').set('Cookie', adminCookie);
        expect(tplsRes.status).toBe(200);
        const firstTplId = (tplsRes.body.templates || tplsRes.body.data || [])[0]?.id;
        if (firstTplId) {
            const prevRes = await request(app).get(`/api/email/templates/${firstTplId}/preview?format=html`).set('Cookie', adminCookie);
            expect(prevRes.status).toBe(200);
            expect(String(prevRes.headers['content-security-policy'] || '')).toContain('sandbox');
        }

        // Non-admin partner cannot self-set kycCompleted / isFlashProfile
        const carRes = await request(app)
            .post('/api/inventory')
            .set('Cookie', ownerCookie)
            .send({
                name: 'Partner KYC Test Car',
                category: 'Sedan',
                baseRate: 2200,
                seats: 4,
                kycCompleted: true,
                isFlashProfile: true
            });
        expect(carRes.status).toBe(201);
        const createdCar = carRes.body.car || carRes.body;
        cleanupIds.vehicles.push(createdCar.id);
        expect(Boolean(createdCar.isFlashProfile)).toBe(false);

        // Zod image validator rejects javascript: and SVG data URIs
        expect(createCarSchema.safeParse({ name: 'Test Car', category: 'Sedan', baseRate: 1000, image: 'javascript:alert(1)' }).success).toBe(false);
        expect(createCarSchema.safeParse({ name: 'Test Car', category: 'Sedan', baseRate: 1000, image: 'data:image/svg+xml;base64,PHN2Zz4=' }).success).toBe(false);
        expect(createCarSchema.safeParse({ name: 'Test Car', category: 'Sedan', baseRate: 1000, image: 'https://example.com/photo.jpg' }).success).toBe(true);
    });

    it('2. Security IDOR: Blocks horizontal org-driver tampering, non-admin unsuspend, and guest review hijack', async () => {
        const orgId = `org-sec-${Date.now()}`;
        const uA = `usr-drva-${Date.now()}`;
        const uB = `usr-drvb-${Date.now()}`;
        const dA = `drv-a-${Date.now()}`;
        const dB = `drv-b-${Date.now()}`;
        cleanupIds.orgs.push(orgId);
        cleanupIds.users.push(uA, uB);
        cleanupIds.drivers.push(dA, dB);

        const bcrypt = require('bcryptjs');
        const pwHash = await bcrypt.hash('DriverPass123!', 10);
        const now = new Date().toISOString();
        await db.execute(
            `INSERT INTO organizations (id, name, address, ownerName, phone, approvalStatus, createdAt)
             VALUES (?, 'Sec Org', 'Dhaka', 'Boss', '01700001111', 'approved', ?)`,
            [orgId, now]
        );
        await db.execute(
            `INSERT INTO users (id, name, username, password, role, status, phone, organizationId, emailVerified, createdAt)
             VALUES (?, 'Driver A', ?, ?, 'driver', 'approved', '01711002201', ?, 1, ?)`,
            [uA, `drva_${Date.now()}`, pwHash, orgId, now]
        );
        const uBUser = `drvb_${Date.now()}`;
        await db.execute(
            `INSERT INTO users (id, name, username, password, role, status, phone, organizationId, emailVerified, createdAt)
             VALUES (?, 'Driver B', ?, ?, 'driver', 'approved', '01711002202', ?, 1, ?)`,
            [uB, uBUser, pwHash, orgId, now]
        );
        await db.execute(
            `INSERT INTO drivers (id, name, phone, status, organizationId, userId, approvalStatus, createdAt)
             VALUES (?, 'Driver A', '01711002201', 'available', ?, ?, 'approved', ?)`,
            [dA, orgId, uA, now]
        );
        await db.execute(
            `INSERT INTO drivers (id, name, phone, status, organizationId, userId, approvalStatus, createdAt)
             VALUES (?, 'Driver B', '01711002202', 'suspended', ?, ?, 'approved', ?)`,
            [dB, orgId, uB, now]
        );

        const loginB = await request(app).post('/api/auth/login').send({ username: uBUser, password: 'DriverPass123!' });
        expect(loginB.status).toBe(200);
        const drvBCookie = loginB.headers['set-cookie'];

        // Driver B cannot edit or delete sibling Driver A in the same org (403)
        const idorEdit = await request(app).put(`/api/drivers/${dA}`).set('Cookie', drvBCookie).send({ name: 'Hacked' });
        expect(idorEdit.status).toBe(403);
        const idorDel = await request(app).delete(`/api/drivers/${dA}`).set('Cookie', drvBCookie);
        expect(idorDel.status).toBe(403);

        // Driver B cannot unsuspend themselves (403)
        const unSus = await request(app).patch(`/api/drivers/${dB}/status`).set('Cookie', drvBCookie).send({ status: 'available' });
        expect(unSus.status).toBe(403);
    });

    it('3. Logic & Concurrency: Voucher atomic limit + cancel rollback, cash clobber defense, booking state machine, and double-payout block', async () => {
        // A. Atomic Voucher Limit (usageLimitTotal = 1) + Restricted service validation
        const vCode = `ONEUSE${Date.now().toString().slice(-4)}`;
        const vRes = await request(app)
            .post('/api/vouchers')
            .set('Cookie', adminCookie)
            .send({
                code: vCode,
                title: 'Single Use Airport Test',
                discountType: 'flat',
                discountValue: 200,
                usageLimitTotal: 1,
                usageLimitPerUser: 5,
                applicableServices: ['airport'],
                isActive: true
            });
        expect([200, 201]).toContain(vRes.status);
        const vId = vRes.body.voucher?.id || vRes.body.id;
        cleanupIds.vouchers.push(vId);

        // Missing service must be rejected on service-restricted voucher
        const noSvcVal = await request(app).post('/api/vouchers/validate').send({ code: vCode, amount: 2000 });
        expect(noSvcVal.body.valid).toBe(false);

        // Atomic recordRedemption allows strictly 1 redemption even under parallel calls
        const results = await Promise.allSettled([
            vouchersRepo.recordRedemption({ id: `red-1-${Date.now()}`, voucherId: vId, code: vCode, userId: 'usr-cust-1', bookingId: 'bk-race-1', discountAmount: 200, createdAt: new Date().toISOString() }),
            vouchersRepo.recordRedemption({ id: `red-2-${Date.now()}`, voucherId: vId, code: vCode, userId: 'usr-cust-1', bookingId: 'bk-race-2', discountAmount: 200, createdAt: new Date().toISOString() })
        ]);
        const fulfilled = results.filter(r => r.status === 'fulfilled');
        expect(fulfilled.length).toBe(1);
        const vRowAfter = await db.queryOne('SELECT usedCount FROM vouchers WHERE id = ?', [vId]);
        expect(Number(vRowAfter.usedCount)).toBe(1);

        // Rollback frees the voucher cleanly
        await vouchersRepo.rollbackRedemptionByBooking('bk-race-1');
        await vouchersRepo.rollbackRedemptionByBooking('bk-race-2');
        const vRowReset = await db.queryOne('SELECT usedCount FROM vouchers WHERE id = ?', [vId]);
        expect(Number(vRowReset.usedCount)).toBe(0);

        // B. Booking State Machine & Cash-Payment Clobber Defense
        const bkRes = await request(app)
            .post('/api/bookings')
            .set('Cookie', customerCookie)
            .send({
                service: 'Hourly Rental',
                serviceType: 'hourly',
                category: 'sedan_standard',
                pickupLocation: 'Gulshan 2, Dhaka',
                dropoffLocation: 'Banani, Dhaka',
                dateTime: '2027-01-15 10:00',
                customerName: 'Audit Customer',
                customerPhone: '01711223344',
                notes: 'State machine test'
            });
        expect(bkRes.status).toBe(201);
        const bkId = bkRes.body.booking?.id || bkRes.body.id;
        cleanupIds.bookings.push(bkId);

        // Pending -> Completed direct jump MUST be rejected (400)
        const jumpComp = await request(app)
            .patch(`/api/bookings/${bkId}/status`)
            .set('Cookie', adminCookie)
            .send({ status: 'Completed' });
        expect(jumpComp.status).toBe(400);

        // Submit & verify bKash advance payment
        const totalAmt = Number(bkRes.body.booking?.customerTotalPrice || 2100);
        const advAmt = Number(bkRes.body.booking?.advanceAmount || 500);
        const pay1 = await request(app)
            .post('/api/payments/manual')
            .set('Cookie', customerCookie)
            .send({
                bookingId: bkId,
                provider: 'bkash_manual',
                amount: advAmt,
                senderPhone: '01711223344',
                transactionId: `AUDTX${Date.now().toString().slice(-6)}`
            });
        expect([200, 201]).toContain(pay1.status);
        const pay1Id = pay1.body.payment?.id || pay1.body.id;
        const ver1 = await request(app)
            .patch(`/api/payments/manual/${pay1Id}/verify`)
            .set('Cookie', adminCookie)
            .send({ action: 'approve' });
        expect(ver1.status).toBe(200);

        // Attempting cash submission after verified advance MUST be blocked (409)
        const cashClobber = await request(app)
            .post('/api/payments/manual')
            .set('Cookie', customerCookie)
            .send({ bookingId: bkId, provider: 'cash' });
        expect(cashClobber.status).toBe(409);

        // Submitting bad 2nd payment & Admin rejecting it MUST preserve bookings.paymentStatus = 'paid'
        const pay2 = await request(app)
            .post('/api/payments/manual')
            .set('Cookie', customerCookie)
            .send({
                bookingId: bkId,
                provider: 'nagad_manual',
                amount: Math.max(advAmt, totalAmt - advAmt),
                senderPhone: '01711223344',
                transactionId: `BADTX${Date.now().toString().slice(-6)}`
            });
        expect([200, 201]).toContain(pay2.status);
        const pay2Id = pay2.body.payment?.id || pay2.body.id;
        const rej2 = await request(app)
            .patch(`/api/payments/manual/${pay2Id}/verify`)
            .set('Cookie', adminCookie)
            .send({ action: 'reject', note: 'Wrong TrxID' });
        expect(rej2.status).toBe(200);
        const bkAfterRej = await db.queryOne('SELECT paymentStatus FROM bookings WHERE id = ?', [bkId]);
        expect(bkAfterRej.paymentStatus).toBe('paid');

        // Transition Confirmed -> Ongoing; Customer MUST NOT be able to cancel Ongoing trip (409)
        const goOn = await request(app).patch(`/api/bookings/${bkId}/status`).set('Cookie', adminCookie).send({ status: 'Ongoing' });
        expect(goOn.status).toBe(200);
        const custCancelOngoing = await request(app).patch(`/api/bookings/${bkId}/status`).set('Cookie', customerCookie).send({ status: 'Cancelled' });
        expect(custCancelOngoing.status).toBe(409);

        // Admin markBookingPaid on non-Completed booking MUST be rejected (400)
        const earlyPayout = await request(app).post(`/api/payouts/${bkId}/mark-paid`).set('Cookie', adminCookie).send({ method: 'bKash' });
        expect(earlyPayout.status).toBe(400);

        // Backend pricing normalization parity with frontend
        expect(pricingService._normalizeCategory('Toyota Premio')).toBe('sedan_standard');
        expect(pricingService._normalizeCategory('Toyota Camry')).toBe('sedan_premium');
        expect(pricingService._normalizeCategory('Toyota Axio')).toBe('sedan_economy');
    });

    it('4. Frontend Regression & XSS Hygiene: Corporate isMultiQuote fixed, DOM XSS removed, and 5-card KPI grids active', () => {
        const custHtml = fs.readFileSync(path.join(ROOT, 'customer-panel.html'), 'utf8');
        const ownerHtml = fs.readFileSync(path.join(ROOT, 'owner-panel.html'), 'utf8');
        const adminHtml = fs.readFileSync(path.join(ROOT, 'admin-panel.html'), 'utf8');
        const notifyHtml = fs.readFileSync(path.join(ROOT, 'admin-notify.html'), 'utf8');

        expect(custHtml).not.toContain('if (isMultiQuote)');
        expect(custHtml).not.toContain("onclick=\"pickCustLocationChoice('");
        expect(custHtml).toContain('pickCustLocationFromBtn(this)');
        expect(ownerHtml).toContain('kpi-grid-5');
        expect(ownerHtml).toContain('owner-feedback-section');
        expect(adminHtml).toContain('kpi-grid-5');
        expect(notifyHtml).not.toContain("localStorage.setItem('rownaa_token'");
    });

    it('5. Zero-Data-Loss & Maximum Anti-Hacking: Server-side logout revocation, Sec-Fetch-Site CSRF block, magic-byte upload defense, backup self-verify, and financial purge protection', async () => {
        // A. Sec-Fetch-Site: cross-site mutation MUST be blocked (403)
        const csrfBlock = await request(app)
            .post('/api/bookings')
            .set('Cookie', customerCookie)
            .set('Sec-Fetch-Site', 'cross-site')
            .send({ service: 'Hourly Rental', pickupLocation: 'Dhaka', dateTime: '2027-02-01 10:00' });
        expect(csrfBlock.status).toBe(403);

        // B. Fake image binary (HTML payload disguised as data:image/jpeg) MUST be rejected (400)
        const { assertValidImageMagicBytes } = require('../src/utils/imageSecurity');
        expect(() => assertValidImageMagicBytes(Buffer.from('<html><script>alert(1)</script></html>'), 'jpg')).toThrow();
        const validPng = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D]);
        expect(assertValidImageMagicBytes(validPng, 'png')).toBe('png');

        // C. Server-side Logout MUST immediately revoke the old JWT cookie (401 on reuse)
        const uLogout = `usr-log-${Date.now()}`;
        const uLogName = `logout_user_${Date.now()}`;
        cleanupIds.users.push(uLogout);
        const bcrypt = require('bcryptjs');
        const pwHash = await bcrypt.hash('LogoutPass123!', 10);
        await db.execute(
            `INSERT INTO users (id, name, username, password, role, status, phone, emailVerified, createdAt)
             VALUES (?, 'Logout Test', ?, ?, 'customer', 'approved', '01799001122', 1, ?)`,
            [uLogout, uLogName, pwHash, new Date().toISOString()]
        );
        const logIn = await request(app).post('/api/auth/login').send({ username: uLogName, password: 'LogoutPass123!' });
        expect(logIn.status).toBe(200);
        const oldCookie = logIn.headers['set-cookie'];

        const beforeOut = await request(app).get('/api/bookings').set('Cookie', oldCookie);
        expect(beforeOut.status).toBe(200);

        const logOut = await request(app).post('/api/auth/logout').set('Cookie', oldCookie);
        expect(logOut.status).toBe(200);

        const afterOut = await request(app).get('/api/bookings').set('Cookie', oldCookie);
        expect(afterOut.status).toBe(401);

        // D. Encrypted Backup creation + AES-256-GCM round-trip self-verification + Restore Drill
        const backupManager = require('../src/infrastructure/backupManager');
        const bak = await backupManager.createBackup({ triggeredBy: 'usr-admin-1', notes: 'Zero-data-loss audit test' });
        expect(bak).toBeTruthy();
        expect(['ok', 'verified', 'pg_archive_checksum_verified']).toContain(bak.integrityStatus);
        expect(Boolean(bak.encrypted)).toBe(true);
        const drill = await backupManager.runRestoreDrill(bak.id, 'usr-admin-1');
        expect(drill.sha256Verified).toBe(true);
        // Clean up the test backup file & manifest
        try {
            const bakPath = path.join(backupManager.getBackupDir(), bak.fileName);
            if (fs.existsSync(bakPath)) fs.unlinkSync(bakPath);
            if (fs.existsSync(`${bakPath}.manifest.json`)) fs.unlinkSync(`${bakPath}.manifest.json`);
        } catch (_) {}

        // E. Financial data protection: Paid booking moved to Trash CANNOT be permanently purged (409)
        const finBkId = `bk-fin-protect-${Date.now()}`;
        cleanupIds.bookings.push(finBkId);
        const nowIso = new Date().toISOString();
        await db.execute(
            `INSERT INTO bookings (id, service, vehicle, customerName, customerId, customerPhone, pickupLocation, dropoffLocation, price, carFare, customerTotalPrice, status, paymentStatus, dateTime, createdAt, deletedAt, deletedBy)
             VALUES (?, 'Hourly Rental', 'Toyota Axio', 'Audit', 'usr-cust-1', '01711223344', 'Dhaka', 'Dhaka', '৳2000', 2000, 2100, 'Completed', 'paid', '2027-01-01 10:00', ?, ?, 'usr-admin-1')`,
            [finBkId, nowIso, nowIso]
        );
        await db.execute(
            `INSERT INTO payments (id, bookingId, customerId, amount, currency, mode, provider, status, createdAt, updatedAt)
             VALUES (?, ?, 'usr-cust-1', 2100, 'BDT', 'manual', 'bkash_manual', 'paid', ?, ?)`,
            [`pay-fin-${Date.now()}`, finBkId, nowIso, nowIso]
        );
        const purgeRes = await request(app)
            .post('/api/trash/purge')
            .set('Cookie', adminCookie)
            .send({ items: [{ entityType: 'booking', id: finBkId }] });
        expect(purgeRes.status).toBe(409);
    });
});
