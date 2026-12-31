const fs = require('fs');
const path = require('path');
const vm = require('vm');
const request = require('supertest');
const app = require('../src/app');
const db = require('../src/config/db');

const ROOT = path.resolve(__dirname, '..');

describe('Client Part 3: Driver Management, VAT-Free Earnings, Dynamic Commission %, Driver Invoice & Payout Withdrawals', () => {
    let adminCookie;
    let ownerCookie;
    let otherOwnerCookie;
    let customerCookie;
    let createdDriverId;
    let createdVehicleId;
    const createdBookingIds = [];
    const createdPayoutRequestIds = [];

    beforeAll(async () => {
        const [adm, own, cust] = await Promise.all([
            request(app).post('/api/auth/login').send({ username: 'admin', password: 'admin123' }),
            request(app).post('/api/auth/login').send({ username: 'owner', password: 'owner123' }),
            request(app).post('/api/auth/login').send({ username: 'customer', password: 'customer123' })
        ]);
        adminCookie = adm.headers['set-cookie'];
        ownerCookie = own.headers['set-cookie'];
        customerCookie = cust.headers['set-cookie'];

        const otherReg = await request(app).post('/api/auth/register').send({
            name: 'Other Fleet Owner',
            username: `other_owner_${Date.now()}`,
            password: 'password123',
            role: 'owner'
        });
        otherOwnerCookie = otherReg.headers['set-cookie'];
    });

    afterAll(async () => {
        // Restore default financial settings
        await request(app)
            .put('/api/settings')
            .set('Cookie', adminCookie)
            .send({
                financials: {
                    vatEnabled: true,
                    vatPercent: 5,
                    platformCommissionPercent: 10,
                    advanceBookingPercent: 25
                }
            })
            .catch(() => { });

        for (const rid of createdPayoutRequestIds) {
            await db.execute('DELETE FROM payout_requests WHERE id = ?', [rid]).catch(() => { });
        }
        for (const bid of createdBookingIds) {
            await db.execute('DELETE FROM payouts WHERE bookingId = ?', [bid]).catch(() => { });
            await db.execute('DELETE FROM booking_assignments WHERE bookingId = ?', [bid]).catch(() => { });
            await db.execute('DELETE FROM bookings WHERE id = ?', [bid]).catch(() => { });
        }
        if (createdDriverId) {
            await db.execute('DELETE FROM drivers WHERE id = ?', [createdDriverId]).catch(() => { });
        }
        if (createdVehicleId) {
            await db.execute('DELETE FROM inventory WHERE id = ?', [createdVehicleId]).catch(() => { });
        }
    });

    it('1. Allows partner to Add, List, Edit, and Delete drivers with strict ownership isolation', async () => {
        const phone = `017${Date.now().toString().slice(-8)}`;
        const createRes = await request(app)
            .post('/api/drivers')
            .set('Cookie', ownerCookie)
            .send({
                name: 'Tariq Chauffeur',
                phone,
                licenseNumber: 'DL-DH-88123',
                licenseExpiry: '2029-12-31',
                nidNumber: '1990123456789',
                emergencyPhone: '01811223344',
                presentAddress: 'Banani, Dhaka',
                permanentAddress: 'Comilla'
            });
        expect(createRes.status).toBe(201);
        expect(createRes.body.success).toBe(true);
        createdDriverId = createRes.body.driver.id;
        expect(createRes.body.driver.nidNumber).toBeUndefined();

        const listRes = await request(app)
            .get('/api/fleet-registry/drivers')
            .set('Cookie', ownerCookie);
        expect(listRes.status).toBe(200);
        expect(listRes.body.drivers.some(d => d.id === createdDriverId)).toBe(true);

        // Cross-owner IDOR edit & delete must be blocked
        const idorEdit = await request(app)
            .put(`/api/drivers/${encodeURIComponent(createdDriverId)}`)
            .set('Cookie', otherOwnerCookie)
            .send({ name: 'Hijacked Driver' });
        expect(idorEdit.status).toBe(403);

        const idorDelete = await request(app)
            .delete(`/api/drivers/${encodeURIComponent(createdDriverId)}`)
            .set('Cookie', otherOwnerCookie);
        expect(idorDelete.status).toBe(403);

        // Legitimate owner edit
        const editRes = await request(app)
            .put(`/api/drivers/${encodeURIComponent(createdDriverId)}`)
            .set('Cookie', ownerCookie)
            .send({
                name: 'Tariq Chauffeur Updated',
                licenseNumber: 'DL-DH-99001',
                status: 'offline'
            });
        expect(editRes.status).toBe(200);
        expect(editRes.body.driver.name).toBe('Tariq Chauffeur Updated');
        expect(editRes.body.driver.status).toBe('offline');

        // Legitimate owner delete
        const delRes = await request(app)
            .delete(`/api/drivers/${encodeURIComponent(createdDriverId)}`)
            .set('Cookie', ownerCookie);
        expect(delRes.status).toBe(200);

        const afterList = await request(app)
            .get('/api/fleet-registry/drivers')
            .set('Cookie', ownerCookie);
        expect(afterList.body.drivers.some(d => d.id === createdDriverId)).toBe(false);
    });

    it('2, 3, 4, 6. Computes VAT-free Earnings & Pending Payout, isolates new Commission %, hides VAT/Advance from Driver, and runs Withdraw -> Admin Paid', async () => {
        // Create an isolated test owner + vehicle so existing seeded bookings don't pollute summary math
        const stamp = Date.now().toString();
        const isoOwnerReg = await request(app).post('/api/auth/register').send({
            name: 'Robin Partner',
            username: `robin_${stamp}`,
            password: 'password123',
            phone: `019${stamp.slice(-8)}`,
            role: 'owner'
        });
        expect(isoOwnerReg.status).toBe(200);
        const isoOwnerCookie = isoOwnerReg.headers['set-cookie'];
        const isoOwnerId = isoOwnerReg.body.user.id;

        // Save bKash payout method on partner profile
        const pmRes = await request(app)
            .put('/api/users/payout-methods')
            .set('Cookie', isoOwnerCookie)
            .send({ type: 'bKash', account: '01755667788' });
        expect(pmRes.status).toBe(200);

        // Create approved vehicle for isolated partner
        const carRes = await request(app)
            .post('/api/inventory')
            .set('Cookie', adminCookie)
            .send({
                name: `Robin HiAce ${stamp.slice(-4)}`,
                category: 'hiace',
                seats: 11,
                baseRate: 7000,
                isActive: true,
                ownerId: isoOwnerId,
                approvalStatus: 'approved'
            });
        expect(carRes.status).toBe(201);
        createdVehicleId = carRes.body.car.id;

        // Step A: Admin sets 5% VAT, 10% Commission, 20% Advance
        const set10 = await request(app)
            .put('/api/settings')
            .set('Cookie', adminCookie)
            .send({
                financials: {
                    vatEnabled: true,
                    vatPercent: 5,
                    platformCommissionPercent: 10,
                    advanceBookingPercent: 20
                }
            });
        expect(set10.status).toBe(200);

        // Step B: Create Trip 1 (Hourly HiAce 10h = ৳7,000 base fare in pricing config)
        const bk1Res = await request(app)
            .post('/api/bookings')
            .set('Cookie', customerCookie)
            .send({
                service: 'hourly',
                vehicle: carRes.body.car.name,
                vehicleId: createdVehicleId,
                category: 'hiace',
                is10Hour: true,
                distanceKm: 40,
                pickupLocation: 'Balurpar, Dhaka',
                dropoffLocation: 'Gazipur',
                dateTime: `2026-12-27 10:00 (${stamp}-1)`
            });
        expect(bk1Res.status).toBe(201);
        const bk1Id = bk1Res.body.booking.id;
        createdBookingIds.push(bk1Id);

        // Customer sees base + VAT = customerTotalPrice, plus 20% advance
        const custBk1 = bk1Res.body.booking;
        expect(custBk1.carFare).toBe(7000);
        expect(custBk1.vatAmount).toBe(350);
        expect(custBk1.customerTotalPrice).toBe(7350);
        expect(custBk1.advanceAmount).toBe(1470);
        expect(custBk1.driverBalance).toBe(5880);

        // Driver/Owner NEVER sees VAT or Advance, ONLY carFare (7000), driverBalance (5880), commissionPercent (10)
        const ownBk1 = await request(app)
            .get(`/api/bookings/${encodeURIComponent(bk1Id)}`)
            .set('Cookie', isoOwnerCookie);
        expect(ownBk1.status).toBe(200);
        expect(ownBk1.body.carFare).toBe(7000);
        expect(ownBk1.body.driverBalance).toBe(5880);
        expect(ownBk1.body.commissionPercent).toBe(10);
        expect(ownBk1.body.customerTotalPrice).toBeUndefined();
        expect(ownBk1.body.advanceAmount).toBeUndefined();
        expect(ownBk1.body.vatAmount).toBeUndefined();
        expect(ownBk1.body.vatPercent).toBeUndefined();

        // Confirm then Complete Trip 1
        const conf1 = await request(app)
            .patch(`/api/bookings/${encodeURIComponent(bk1Id)}/status`)
            .set('Cookie', isoOwnerCookie)
            .send({ status: 'Confirmed' });
        expect(conf1.status).toBe(200);
        const comp1 = await request(app)
            .patch(`/api/bookings/${encodeURIComponent(bk1Id)}/status`)
            .set('Cookie', isoOwnerCookie)
            .send({ status: 'Completed' });
        expect(comp1.status).toBe(200);

        // Verify exact Earnings Summary matching client's PDF example:
        // Total Earned = 7000, Commission (10%) = 700, Net Earned = 6300, Pending Payout = 6300 - 5880 = 420
        const sum1 = await request(app)
            .get('/api/payouts/summary')
            .set('Cookie', isoOwnerCookie);
        expect(sum1.status).toBe(200);
        expect(sum1.body.totalEarned).toBe(7000);
        expect(sum1.body.totalCommission).toBe(700);
        expect(sum1.body.netEarned).toBe(6300);
        expect(sum1.body.pendingPayout).toBe(420);

        // Step C: Admin changes Commission % from 10% -> 15%
        const set15 = await request(app)
            .put('/api/settings')
            .set('Cookie', adminCookie)
            .send({ financials: { platformCommissionPercent: 15 } });
        expect(set15.status).toBe(200);

        // Old Trip 1 MUST still calculate at 10% (700 commission, 6300 net, 420 pending)
        const sumAfterChange = await request(app)
            .get('/api/payouts/summary')
            .set('Cookie', isoOwnerCookie);
        expect(sumAfterChange.status).toBe(200);
        expect(sumAfterChange.body.totalCommission).toBe(700);
        expect(sumAfterChange.body.netEarned).toBe(6300);
        expect(sumAfterChange.body.pendingPayout).toBe(420);
        expect(sumAfterChange.body.currentCommissionPercent).toBe(15);

        // New Trip 2 locks in 15%
        const bk2Res = await request(app)
            .post('/api/bookings')
            .set('Cookie', customerCookie)
            .send({
                service: 'hourly',
                vehicle: carRes.body.car.name,
                vehicleId: createdVehicleId,
                category: 'hiace',
                is10Hour: true,
                distanceKm: 40,
                pickupLocation: 'Gulshan 2, Dhaka',
                dropoffLocation: 'Banani, Dhaka',
                dateTime: `2026-12-28 11:00 (${stamp}-2)`
            });
        expect(bk2Res.status).toBe(201);
        const bk2Id = bk2Res.body.booking.id;
        createdBookingIds.push(bk2Id);
        expect(bk2Res.body.booking.commissionPercent).toBe(15);

        // Withdraw Pending Payout (৳420)
        const wdRes = await request(app)
            .post('/api/payouts/request')
            .set('Cookie', isoOwnerCookie)
            .send({ method: 'bKash' });
        expect(wdRes.status).toBe(201);
        expect(wdRes.body.request.amount).toBe(420);
        expect(wdRes.body.request.status).toBe('Pending');
        expect(wdRes.body.request.accountNumber).toBe('01755667788');
        expect(wdRes.body.summary.pendingPayout).toBe(0);
        createdPayoutRequestIds.push(wdRes.body.request.id);

        // Cannot withdraw again when Pending Payout is 0
        const wdZero = await request(app)
            .post('/api/payouts/request')
            .set('Cookie', isoOwnerCookie)
            .send({ method: 'bKash' });
        expect(wdZero.status).toBe(400);

        // Admin sees request & marks it Paid
        const admList = await request(app)
            .get('/api/payouts/requests')
            .set('Cookie', adminCookie);
        expect(admList.status).toBe(200);
        expect(admList.body.requests.some(r => r.id === wdRes.body.request.id && r.status === 'Pending')).toBe(true);

        const markPaidRes = await request(app)
            .patch(`/api/payouts/requests/${encodeURIComponent(wdRes.body.request.id)}/mark-paid`)
            .set('Cookie', adminCookie)
            .send({ reference: `BKASH-${stamp.slice(-5)}` });
        expect(markPaidRes.status).toBe(200);
        expect(markPaidRes.body.request.status).toBe('Paid');

        // Partner sees Paid status & Pending Payout remains 0
        const ownReqs = await request(app)
            .get('/api/payouts/requests')
            .set('Cookie', isoOwnerCookie);
        expect(ownReqs.status).toBe(200);
        const settledReq = ownReqs.body.requests.find(r => r.id === wdRes.body.request.id);
        expect(settledReq.status).toBe('Paid');

        // Cleanup isolated partner user
        await db.execute('DELETE FROM users WHERE id = ?', [isoOwnerId]).catch(() => { });
    });

    it('5. Verifies UI integrity, balanced HTML, valid JS, and required elements across owner-panel, admin-panel, and invoice', () => {
        const ownerHtml = fs.readFileSync(path.join(ROOT, 'owner-panel.html'), 'utf8');
        const adminHtml = fs.readFileSync(path.join(ROOT, 'admin-panel.html'), 'utf8');
        const invoiceHtml = fs.readFileSync(path.join(ROOT, 'invoice.html'), 'utf8');

        // Owner/Driver Panel assertions
        expect(ownerHtml).toContain('openAddDriverModal()');
        expect(ownerHtml).toContain('id="pnl-drivers"');
        expect(ownerHtml).toContain('id="driverFormModal"');
        expect(ownerHtml).toContain('id="btn-open-withdraw-payout"');
        expect(ownerHtml).toContain('id="withdrawPayoutModal"');
        expect(ownerHtml).toContain('Trip Fare');
        expect(ownerHtml).toContain('Collect from Customer');
        expect(ownerHtml).toContain('Your Net Earning');
        expect(ownerHtml).not.toMatch(/decorationCharge|decorationTier/);

        // Admin Panel assertions
        expect(adminHtml).toContain('id="pnl-settings"');
        expect(adminHtml).toContain('id="fin-cfg-platformCommissionPercent"');
        expect(adminHtml).toContain('id="pay-subtab-requests"');
        expect(adminHtml).toContain('markAdminPayoutRequestPaid');

        // Invoice assertions
        expect(invoiceHtml).toContain('Official trip receipt · Driver copy');
        expect(invoiceHtml).toContain('Trip Fare');
        expect(invoiceHtml).toContain('Your Net Earning');
        expect(invoiceHtml).toContain('Collect from Customer');

        // Syntax & DOM integrity checks
        for (const html of [ownerHtml, adminHtml, invoiceHtml]) {
            for (const m of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)) {
                if (m[1].trim()) new vm.Script(m[1]);
            }
            const domOnly = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
            expect((domOnly.match(/<div\b/gi) || []).length).toBe((domOnly.match(/<\/div>/gi) || []).length);
        }
    });
});
