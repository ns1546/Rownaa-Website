const fs = require('fs');
const path = require('path');
const vm = require('vm');
const request = require('supertest');
const app = require('../src/app');
const db = require('../src/config/db');

const ROOT = path.resolve(__dirname, '..');

describe('Full System End-to-End Integration Audit (Cross-Portal, Security, DB & UI Contracts)', () => {
    let adminCookie;
    let customerCookie;
    const cleanup = {
        bookings: [],
        payments: [],
        payouts: [],
        payoutRequests: [],
        reviews: [],
        vehicles: [],
        drivers: [],
        orgs: [],
        staff: [],
        users: [],
        notifications: [],
        categories: []
    };

    beforeAll(async () => {
        const [adm, cust] = await Promise.all([
            request(app).post('/api/auth/login').send({ username: 'admin', password: 'admin123' }),
            request(app).post('/api/auth/login').send({ username: 'customer', password: 'customer123' })
        ]);
        expect(adm.status).toBe(200);
        expect(cust.status).toBe(200);
        adminCookie = adm.headers['set-cookie'];
        customerCookie = cust.headers['set-cookie'];
    });

    afterAll(async () => {
        await request(app).put('/api/settings').set('Cookie', adminCookie).send({
            financials: { vatEnabled: true, vatPercent: 5, platformCommissionPercent: 10, advanceBookingPercent: 20, requireAvailableCar: false },
            notifications: { adminNewBookingEmail: true, adminNewRegEmail: true, smsCustomerConfirm: true, smsTripStarted: true }
        }).catch(() => {});

        for (const id of cleanup.categories) {
            await request(app).delete(`/api/inventory/categories/${encodeURIComponent(id)}`).set('Cookie', adminCookie).catch(() => {});
        }
        for (const id of cleanup.reviews) await db.execute('DELETE FROM reviews WHERE id = ?', [id]).catch(() => {});
        for (const id of cleanup.payoutRequests) await db.execute('DELETE FROM payout_requests WHERE id = ?', [id]).catch(() => {});
        for (const id of cleanup.payouts) await db.execute('DELETE FROM payouts WHERE id = ?', [id]).catch(() => {});
        for (const id of cleanup.bookings) {
            await db.execute('DELETE FROM payments WHERE bookingId = ?', [id]).catch(() => {});
            await db.execute('DELETE FROM payouts WHERE bookingId = ?', [id]).catch(() => {});
            await db.execute('DELETE FROM booking_assignments WHERE bookingId = ?', [id]).catch(() => {});
            await db.execute('DELETE FROM notifications WHERE message LIKE ?', [`%${id}%`]).catch(() => {});
            await db.execute('DELETE FROM bookings WHERE id = ?', [id]).catch(() => {});
        }
        for (const id of cleanup.vehicles) await db.execute('DELETE FROM inventory WHERE id = ?', [id]).catch(() => {});
        for (const id of cleanup.drivers) await db.execute('DELETE FROM drivers WHERE id = ?', [id]).catch(() => {});
        for (const id of cleanup.orgs) await db.execute('DELETE FROM organizations WHERE id = ?', [id]).catch(() => {});
        for (const id of cleanup.staff) await db.execute('DELETE FROM staff_members WHERE id = ?', [id]).catch(() => {});
        for (const id of cleanup.users) await db.execute('DELETE FROM users WHERE id = ?', [id]).catch(() => {});
        for (const id of cleanup.notifications) await db.execute('DELETE FROM notifications WHERE id = ?', [id]).catch(() => {});
    });

    it('1. Full Cross-Portal Financial & Dispatch Lifecycle (Book -> 20% Adv -> Verify -> Assign -> Reassign -> Complete -> Withdraw -> Mark Paid -> Block Double-Payout -> Settle Balance)', async () => {
        const stamp = Date.now();
        await request(app).put('/api/settings').set('Cookie', adminCookie).send({
            financials: { vatEnabled: true, vatPercent: 5, platformCommissionPercent: 10, advanceBookingPercent: 20 }
        });

        // Provision Owner A & Owner B + vehicles
        const regA = await request(app).post('/api/auth/register').send({
            name: 'Audit Owner A', username: `audownA_${stamp}`, password: 'Password123!', phone: `015${String(stamp).slice(-8)}`, role: 'owner'
        });
        expect(regA.status).toBe(200);
        const ownerACookie = regA.headers['set-cookie'];
        const ownerAId = regA.body.user.id;
        cleanup.users.push(ownerAId);

        const regB = await request(app).post('/api/auth/register').send({
            name: 'Audit Owner B', username: `audownB_${stamp}`, password: 'Password123!', phone: `014${String(stamp).slice(-8)}`, role: 'owner'
        });
        expect(regB.status).toBe(200);
        const ownerBCookie = regB.headers['set-cookie'];
        const ownerBId = regB.body.user.id;
        cleanup.users.push(ownerBId);

        const carARes = await request(app).post('/api/inventory').set('Cookie', adminCookie).send({
            name: `Audit HiAce A ${String(stamp).slice(-4)}`, category: 'hiace', seats: 11, baseRate: 7000, isActive: true, ownerId: ownerAId, approvalStatus: 'approved', kycCompleted: true
        });
        const carBRes = await request(app).post('/api/inventory').set('Cookie', adminCookie).send({
            name: `Audit HiAce B ${String(stamp).slice(-4)}`, category: 'hiace', seats: 11, baseRate: 7000, isActive: true, ownerId: ownerBId, approvalStatus: 'approved', kycCompleted: true
        });
        expect(carARes.status).toBe(201);
        expect(carBRes.status).toBe(201);
        const carA = carARes.body.car;
        const carB = carBRes.body.car;
        cleanup.vehicles.push(carA.id, carB.id);

        // Customer creates Hourly 10h booking (7000 fare + 5% VAT = 7350 total, 20% advance = 1470)
        const bkRes = await request(app).post('/api/bookings').set('Cookie', customerCookie).send({
            service: 'hourly', category: 'hiace', is10Hour: true,
            pickupLocation: 'Gulshan 2, Dhaka', notes: 'Executive full-day audit trip',
            dateTime: `2027-01-15 10:00 (${stamp})`
        });
        expect(bkRes.status).toBe(201);
        const bkId = bkRes.body.booking.id;
        cleanup.bookings.push(bkId);

        // Customer submits 20% advance -> Admin verifies
        const advPay = await request(app).post('/api/payments/manual').set('Cookie', customerCookie).send({
            bookingId: bkId, provider: 'bkash_manual', amount: 1470, senderPhone: '01711223344', transactionId: `AUD${stamp}`
        });
        expect(advPay.status).toBe(201);
        cleanup.payments.push(advPay.body.payment.id);
        const verRes = await request(app).patch(`/api/payments/manual/${advPay.body.payment.id}/verify`).set('Cookie', adminCookie).send({ action: 'approve' });
        expect(verRes.status).toBe(200);

        // Admin assigns Owner A, then reassigns to Owner B (displaced Owner A receives notification)
        const assignA = await request(app).patch(`/api/bookings/${bkId}/assign`).set('Cookie', adminCookie).send({
            vehicleId: carA.id, forceReassign: true
        });
        expect(assignA.status).toBe(200);

        const assignB = await request(app).patch(`/api/bookings/${bkId}/assign`).set('Cookie', adminCookie).send({
            vehicleId: carB.id, forceReassign: true
        });
        expect(assignB.status).toBe(200);

        const displacedNotifs = await db.queryAll(
            'SELECT * FROM notifications WHERE userId = ? AND message LIKE ?',
            [ownerAId, `%${bkId.slice(0, 8)}%`]
        );
        expect(displacedNotifs.length).toBeGreaterThanOrEqual(1);

        // Complete trip: Ongoing -> Completed (completedAt populated)
        await request(app).patch(`/api/bookings/${bkId}/status`).set('Cookie', adminCookie).send({ status: 'Ongoing' }).expect(200);
        const compRes = await request(app).patch(`/api/bookings/${bkId}/status`).set('Cookie', adminCookie).send({ status: 'Completed' }).expect(200);
        const bkRow = await db.queryOne('SELECT status, completedAt, driverBalance FROM bookings WHERE id = ?', [bkId]);
        expect(bkRow.status).toBe('Completed');
        expect(bkRow.completedAt).toBeTruthy();

        // Owner B earnings check (VAT-free: fare=7000, comm=700, net=6300, cash=5880, pending=420)
        const sumB = await request(app).get('/api/payouts/summary').set('Cookie', ownerBCookie);
        expect(sumB.status).toBe(200);
        expect(sumB.body.pendingPayout).toBe(420);

        // Owner B saves payout method in profile first (enforced by business logic), then withdraws pending payout
        const savePayMethod = await request(app).put('/api/users/profile').set('Cookie', ownerBCookie).send({
            payoutMethods: [{ type: 'bKash', account: '01712345678' }]
        });
        expect(savePayMethod.status).toBe(200);

        const wdRes = await request(app).post('/api/payouts/request').set('Cookie', ownerBCookie).send({
            method: 'bKash', accountNumber: '01712345678'
        });
        expect(wdRes.status).toBe(201);
        const prId = (wdRes.body.request || wdRes.body.payoutRequest || wdRes.body).id;
        cleanup.payoutRequests.push(prId);

        const sumBAfterWd = await request(app).get('/api/payouts/summary').set('Cookie', ownerBCookie);
        expect(sumBAfterWd.body.pendingPayout).toBe(0);

        // Admin marks payout request Paid -> duplicate markBookingPaid is blocked (409)
        const markReqPaid = await request(app).patch(`/api/payouts/requests/${prId}/mark-paid`).set('Cookie', adminCookie).send({
            reference: `TRX-${stamp}`
        });
        expect(markReqPaid.status).toBe(200);

        const dupPayout = await request(app).post(`/api/payouts/${bkId}/mark-paid`).set('Cookie', adminCookie).send({
            method: 'bKash', reference: `DUP-${stamp}`
        });
        expect([400, 409]).toContain(dupPayout.status);

        // Admin settles remaining cash balance (5880) -> SQL paidAmount hits full 7350 (Invoice PAID!)
        const settleRes = await request(app).post(`/api/payments/bookings/${bkId}/settle-balance`).set('Cookie', adminCookie).send({
            method: 'cash'
        });
        expect(settleRes.status).toBe(200);
        expect(settleRes.body.booking.paidAmount).toBe(7350);

        const sumBFinal = await request(app).get('/api/payouts/summary').set('Cookie', ownerBCookie);
        expect(sumBFinal.body.pendingPayout).toBe(0);
    });

    it('2. Strict RBAC Enforcement Matrix across Staff Roles', async () => {
        const stamp = Date.now();
        const staffEmail = `support_${stamp}@rownaa.com`;
        const createRes = await request(app).post('/api/users/staff').set('Cookie', adminCookie).send({
            name: 'Support Audit', email: staffEmail, role: 'Support Agent', hub: 'Dhaka', password: 'StaffPassword@123'
        });
        expect(createRes.status).toBe(201);
        cleanup.staff.push(createRes.body.staff.id);
        cleanup.users.push(createRes.body.staff.userId);

        const loginRes = await request(app).post('/api/auth/login').send({ username: staffEmail, password: 'StaffPassword@123' });
        expect(loginRes.status).toBe(200);
        const sCookie = loginRes.headers['set-cookie'];

        const meRes = await request(app).get('/api/me').set('Cookie', sCookie);
        expect(meRes.status).toBe(200);
        expect(meRes.body.user.staffRole).toBe('Support Agent');
        expect(Array.isArray(meRes.body.user.staffCapabilities)).toBe(true);
        expect(meRes.body.user.staffCapabilities).not.toContain('*');

        // Restricted endpoints MUST return 403
        const denySettings = await request(app).put('/api/settings').set('Cookie', sCookie).send({ financials: { vatPercent: 9 } });
        expect(denySettings.status).toBe(403);
        const denyPayouts = await request(app).get('/api/payouts').set('Cookie', sCookie);
        expect(denyPayouts.status).toBe(403);
        const denyTrash = await request(app).get('/api/trash').set('Cookie', sCookie);
        expect(denyTrash.status).toBe(403);

        // Soft-delete staff -> verify login blocked -> restore from Trash -> verify login succeeds
        await request(app).post('/api/trash/soft-delete').set('Cookie', adminCookie).send({
            items: [{ entityType: 'user', id: createRes.body.staff.userId }]
        }).expect(200);
        const blockedLogin = await request(app).post('/api/auth/login').send({ username: staffEmail, password: 'StaffPassword@123' });
        expect([401, 403]).toContain(blockedLogin.status);

        await request(app).post('/api/trash/restore').set('Cookie', adminCookie).send({
            items: [{ entityType: 'user', id: createRes.body.staff.userId }]
        }).expect(200);
        const restoredLogin = await request(app).post('/api/auth/login').send({ username: staffEmail, password: 'StaffPassword@123' });
        expect(restoredLogin.status).toBe(200);
    });

    it('3. Notification Toggles, Reviews Privacy Isolation & Category Service-Tag Filtering', async () => {
        const stamp = Date.now();
        // Disable adminNewRegEmail -> fleet registration must NOT insert admin warning notification
        await request(app).put('/api/settings').set('Cookie', adminCookie).send({
            notifications: { adminNewRegEmail: false }
        }).expect(200);

        const beforeCntRow = await db.queryOne("SELECT COUNT(*) as c FROM notifications WHERE userId = 'admin' AND title = 'New Fleet / Partner Registration'");
        const regPhone = `019${String(stamp).slice(-8)}`;
        const regRes = await request(app).post('/api/fleet-registry/register').send({
            registrationCase: 'case_1',
            serviceDomain: 'car',
            owner: { name: `Quiet Owner ${stamp}`, phone: regPhone, area: 'Uttara' },
            driver: { name: `Quiet Driver ${stamp}`, phone: regPhone, licenseNumber: `DL-Q-${String(stamp).slice(-5)}` },
            vehicle: { name: `Quiet Sedan ${stamp}`, category: 'sedan_economy', registration: `DM-Q-${String(stamp).slice(-5)}` }
        });
        expect(regRes.status).toBe(201);
        if (regRes.body.organization?.id) cleanup.orgs.push(regRes.body.organization.id);
        if (regRes.body.drivers?.[0]?.id) cleanup.drivers.push(regRes.body.drivers[0].id);
        if (regRes.body.vehicles?.[0]?.id) cleanup.vehicles.push(regRes.body.vehicles[0].id);
        if (regRes.body.user?.id) cleanup.users.push(regRes.body.user.id);

        const afterCntRow = await db.queryOne("SELECT COUNT(*) as c FROM notifications WHERE userId = 'admin' AND title = 'New Fleet / Partner Registration'");
        expect(Number(afterCntRow.c)).toBe(Number(beforeCntRow.c));

        // Category Profile with serviceTags: ['hourly'] only syncs into hourly
        const catRes = await request(app).post('/api/inventory/categories').set('Cookie', adminCookie).send({
            name: `AuditHourlyOnly_${String(stamp).slice(-4)}`,
            baseRate: 3200,
            seats: 4,
            serviceTags: ['hourly'],
            isActive: true
        });
        expect([200, 201]).toContain(catRes.status);
        const catId = catRes.body.category?.id || catRes.body.id;
        cleanup.categories.push(catId);
        const pricingRes = await request(app).get('/api/pricing');
        expect(pricingRes.status).toBe(200);
        const pricingCfg = pricingRes.body.config || pricingRes.body;
        const hrCats = (pricingCfg?.hourly?.categories || []).map(c => c.id);
        const airCats = (pricingCfg?.airport?.categories || []).map(c => c.id);
        expect(hrCats).toContain(catId);
        expect(airCats).not.toContain(catId);

        // Reviews Privacy Isolation: Owner A cannot see Owner B's private review
        const rA = await request(app).post('/api/auth/register').send({
            name: 'Rev Own A', username: `revA_${stamp}`, password: 'Password123!', phone: `013${String(stamp).slice(-8)}`, role: 'owner'
        });
        const rB = await request(app).post('/api/auth/register').send({
            name: 'Rev Own B', username: `revB_${stamp}`, password: 'Password123!', phone: `017${String(stamp).slice(-8)}`, role: 'owner'
        });
        cleanup.users.push(rA.body.user.id, rB.body.user.id);
        const revId = `rev-aud-${stamp}`;
        const privBkId = `bkg-aud-${stamp}`;
        await db.execute(
            `INSERT INTO bookings (id, customerId, service, vehicle, price, status, ownerId, createdAt)
             VALUES (?, 'usr-cust-1', 'hourly', 'Toyota Axio', '৳ 2000', 'Completed', ?, ?)`,
            [privBkId, rB.body.user.id, new Date().toISOString()]
        );
        await db.execute(
            `INSERT INTO reviews (id, bookingId, customerId, rating, comment, status, createdAt)
             VALUES (?, ?, 'usr-cust-1', 2, 'PRIVATE_OWNER_B_ONLY_TEXT', 'pending', ?)`,
            [revId, privBkId, new Date().toISOString()]
        );
        cleanup.bookings.push(privBkId);
        cleanup.reviews.push(revId);

        const listA = await request(app).get('/api/reviews').set('Cookie', rA.headers['set-cookie']);
        expect(listA.status).toBe(200);
        expect(JSON.stringify(listA.body)).not.toContain('PRIVATE_OWNER_B_ONLY_TEXT');
    });

    it('4. Admin Database Backup / Download / Drill / Restore Handlers & Live Portal HTTP Smoke Checks', async () => {
        const adminHtml = fs.readFileSync(path.join(ROOT, 'admin-panel.html'), 'utf8');

        // Confirm downloadAdminDbBackup performs GET .../download (NEVER POST .../restore)
        const dlStart = adminHtml.indexOf('window.downloadAdminDbBackup =');
        const dlEnd = adminHtml.indexOf('window.triggerAdminDbBackup =');
        expect(dlStart).toBeGreaterThan(-1);
        expect(dlEnd).toBeGreaterThan(dlStart);
        const dlSnippet = adminHtml.slice(dlStart, dlEnd);
        expect(dlSnippet).toContain('/download');
        expect(dlSnippet).not.toContain('/restore');

        // Confirm all 3 previously missing handlers are defined and wired to correct endpoints
        expect(adminHtml).toContain('window.triggerAdminDbBackup = async function');
        expect(adminHtml).toContain('window.runAdminRestoreDrill = async function');
        expect(adminHtml).toContain('window.restoreAdminDbBackup = async function');
        expect(adminHtml).toContain('id="reg-drv-area-filter"');

        // Confirm all inline script blocks parse with zero syntax errors
        for (const m of adminHtml.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)) {
            if (m[1].trim()) new vm.Script(m[1]);
        }

        // Live HTTP 200 smoke test across main portals + security headers
        const portals = [
            '/',
            '/customer-panel.html',
            '/owner-panel.html',
            '/admin-panel.html',
            '/checkout.html',
            '/invoice.html',
            '/login-sliding.html',
            '/driver-register.html',
            '/owner-register.html',
            '/api/health'
        ];
        for (const url of portals) {
            const res = await request(app).get(url);
            expect(res.status).toBe(200);
            expect(res.headers['x-content-type-options']).toBe('nosniff');
        }
    });

    it('5. DigitalOcean Domainless Resilience: Same-Host Origin Allowed, Cross-Site Origin Blocked & Staff RBAC 403 Does Not WAF-Ban', async () => {
        // Same-host .ondigitalocean.app-style Origin + matching Host MUST succeed (no 403 CORS)
        const doHost = 'rownaa-staging-xyz.ondigitalocean.app';
        const sameHostRes = await request(app)
            .post('/api/pricing/calculate')
            .set('Host', doHost)
            .set('Origin', `https://${doHost}`)
            .send({ service: 'hourly', category: 'sedan_economy' });
        expect(sameHostRes.status).toBe(200);
        expect(sameHostRes.headers['access-control-allow-origin']).toBe(`https://${doHost}`);

        // Mismatched third-party cross-site Origin MUST still be blocked with 403
        const crossSiteRes = await request(app)
            .post('/api/pricing/calculate')
            .set('Host', doHost)
            .set('Origin', 'https://evil-attacker.example.com')
            .send({ service: 'hourly', category: 'sedan_economy' });
        expect(crossSiteRes.status).toBe(403);

        // Logged-in restricted staff hitting /api/settings/system/diagnostics (403 RBAC) 10x MUST NOT trigger WAF IP ban
        const stamp = Date.now();
        const staffEmail = `wafsafe_${stamp}@rownaa.com`;
        const createRes = await request(app).post('/api/users/staff').set('Cookie', adminCookie).send({
            name: 'WAF Safe Staff', email: staffEmail, role: 'Support Agent', hub: 'Dhaka', password: 'StaffPassword@123'
        });
        expect(createRes.status).toBe(201);
        cleanup.staff.push(createRes.body.staff.id);
        cleanup.users.push(createRes.body.staff.userId);
        const loginRes = await request(app).post('/api/auth/login').send({ username: staffEmail, password: 'StaffPassword@123' });
        const sCookie = loginRes.headers['set-cookie'];
        const simIp = '198.51.100.211';

        for (let i = 0; i < 10; i++) {
            const r = await request(app)
                .get('/api/settings/system/diagnostics')
                .set('Cookie', sCookie)
                .set('x-waf-sim-ip', simIp);
            expect(r.status).toBe(403);
        }

        // Health check from same IP must still return 200 (NOT banned by WAF!)
        const healthAfter = await request(app).get('/api/health').set('x-waf-sim-ip', simIp);
        expect(healthAfter.status).toBe(200);
    });
});
