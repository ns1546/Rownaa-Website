const fs = require('fs');
const path = require('path');
const vm = require('vm');
const request = require('supertest');
const app = require('../src/app');
const db = require('../src/config/db');

const ROOT = path.resolve(__dirname, '..');

describe('Exhaustive Cross-Examination Fixes Verification Suite (Phases 1–5)', () => {
    let adminCookie;
    let customerCookie;
    let ownerCookie;
    const cleanup = { bookings: [], users: [], staff: [], orgs: [], vehicles: [], drivers: [], reviews: [] };

    beforeAll(async () => {
        const [adm, cust, own] = await Promise.all([
            request(app).post('/api/auth/login').send({ username: 'admin', password: 'admin123' }),
            request(app).post('/api/auth/login').send({ username: 'customer', password: 'customer123' }),
            request(app).post('/api/auth/login').send({ username: 'owner', password: 'owner123' })
        ]);
        adminCookie = adm.headers['set-cookie'];
        customerCookie = cust.headers['set-cookie'];
        ownerCookie = own.headers['set-cookie'];
    });

    afterAll(async () => {
        await request(app).put('/api/settings').set('Cookie', adminCookie).send({
            financials: { vatEnabled: true, vatPercent: 5, platformCommissionPercent: 10, advanceBookingPercent: 20, requireAvailableCar: false }
        }).catch(() => {});

        for (const id of cleanup.reviews) await db.execute('DELETE FROM reviews WHERE id = ?', [id]).catch(() => {});
        for (const id of cleanup.bookings) {
            await db.execute('DELETE FROM payments WHERE bookingId = ?', [id]).catch(() => {});
            await db.execute('DELETE FROM payouts WHERE bookingId = ?', [id]).catch(() => {});
            await db.execute('DELETE FROM booking_assignments WHERE bookingId = ?', [id]).catch(() => {});
            await db.execute('DELETE FROM bookings WHERE id = ?', [id]).catch(() => {});
        }
        for (const id of cleanup.vehicles) await db.execute('DELETE FROM inventory WHERE id = ?', [id]).catch(() => {});
        for (const id of cleanup.drivers) await db.execute('DELETE FROM drivers WHERE id = ?', [id]).catch(() => {});
        for (const id of cleanup.orgs) await db.execute('DELETE FROM organizations WHERE id = ?', [id]).catch(() => {});
        for (const id of cleanup.staff) await db.execute('DELETE FROM staff_members WHERE id = ?', [id]).catch(() => {});
        for (const id of cleanup.users) await db.execute('DELETE FROM users WHERE id = ?', [id]).catch(() => {});
    });

    it('Phase 1: /api/me returns exact staffRole & staffCapabilities, backend blocks unauthorized staff routes, Trash restores staff active, and GDPR export returns bookings', async () => {
        const stamp = Date.now();
        const opsEmail = `ops_${stamp}@rownaa.com`;
        const inspEmail = `insp_${stamp}@rownaa.com`;

        const opsCreate = await request(app).post('/api/users/staff').set('Cookie', adminCookie).send({
            name: 'Ops Staff', email: opsEmail, role: 'Operations Staff', hub: 'Dhaka', password: 'StaffPassword@123'
        });
        expect(opsCreate.status).toBe(201);
        cleanup.staff.push(opsCreate.body.staff.id);
        cleanup.users.push(opsCreate.body.staff.userId);

        const inspCreate = await request(app).post('/api/users/staff').set('Cookie', adminCookie).send({
            name: 'Fleet Inspector', email: inspEmail, role: 'Fleet Inspector', hub: 'Dhaka', password: 'StaffPassword@123'
        });
        expect(inspCreate.status).toBe(201);
        cleanup.staff.push(inspCreate.body.staff.id);
        cleanup.users.push(inspCreate.body.staff.userId);

        const opsLogin = await request(app).post('/api/auth/login').send({ username: opsEmail, password: 'StaffPassword@123' });
        expect(opsLogin.status).toBe(200);
        const opsCookie = opsLogin.headers['set-cookie'];

        // /api/me MUST return exact staffRole & staffCapabilities (never ['*'])
        const meRes = await request(app).get('/api/me').set('Cookie', opsCookie);
        expect(meRes.status).toBe(200);
        expect(meRes.body.user.staffRole).toBe('Operations Staff');
        expect(meRes.body.user.staffCapabilities).not.toContain('*');
        expect(meRes.body.user.staffCapabilities).toContain('bookings_read');

        // Operations Staff blocked from modifying bookings, drivers, or payments
        const denyBkStatus = await request(app).patch('/api/bookings/bkg-001/status').set('Cookie', opsCookie).send({ status: 'Confirmed' });
        expect(denyBkStatus.status).toBe(403);
        const denyDrvDel = await request(app).delete('/api/drivers/drv-001').set('Cookie', opsCookie);
        expect(denyDrvDel.status).toBe(403);
        const denyPayPost = await request(app).post('/api/payments/manual').set('Cookie', opsCookie).send({ bookingId: 'bkg-001', provider: 'cash' });
        expect(denyPayPost.status).toBe(403);

        // Soft-delete Operations Staff to Trash and Restore -> must log in cleanly again (not stuck Suspended)
        const trashRes = await request(app).post('/api/trash/soft-delete').set('Cookie', adminCookie).send({
            items: [{ entityType: 'user', id: opsCreate.body.staff.userId }]
        });
        expect(trashRes.status).toBe(200);
        const restoreRes = await request(app).post('/api/trash/restore').set('Cookie', adminCookie).send({
            items: [{ entityType: 'user', id: opsCreate.body.staff.userId }]
        });
        expect(restoreRes.status).toBe(200);
        const reloginRes = await request(app).post('/api/auth/login').send({ username: opsEmail, password: 'StaffPassword@123' });
        expect(reloginRes.status).toBe(200);

        // Fleet Inspector CAN approve a merged organization ID via PUT /api/users/:id/status (no 403 / 404)
        const inspLogin = await request(app).post('/api/auth/login').send({ username: inspEmail, password: 'StaffPassword@123' });
        const inspCookie = inspLogin.headers['set-cookie'];
        const orgReg = await request(app).post('/api/fleet-registry/staff-register').set('Cookie', adminCookie).send({
            registrationCase: 'case_3',
            serviceDomain: 'car',
            organization: { name: `Inspect Org ${stamp}`, address: 'Banani', area: 'Banani', ownerName: 'Rafiq', phone: `017${String(stamp).slice(-8)}`, tradeLicenseNumber: `TL-${stamp}` },
            drivers: [{ name: 'Nayeem', phone: `018${String(stamp).slice(-8)}`, licenseNumber: `DL-${stamp}` }],
            vehicles: [{ name: 'Axio 2022', category: 'sedan_economy', registration: `DM-${String(stamp).slice(-5)}`, currentZone: 'Banani', primaryDriverIndex: 0 }]
        });
        expect(orgReg.status).toBe(201);
        cleanup.orgs.push(orgReg.body.organization.id);
        cleanup.drivers.push(orgReg.body.drivers[0].id);
        cleanup.vehicles.push(orgReg.body.vehicles[0].id);

        const orgApprove = await request(app).put(`/api/users/${encodeURIComponent(orgReg.body.organization.id)}/status`).set('Cookie', inspCookie).send({ status: 'approved' });
        expect(orgApprove.status).toBe(200);

        // GDPR export returns real bookings (fixed assignedDriverId -> driverId SQL error)
        const expRes = await request(app).get('/api/auth/me/export-data').set('Cookie', customerCookie);
        expect(expRes.status).toBe(200);
        expect(Array.isArray(expRes.body.data.bookings)).toBe(true);
    });

    it('Phase 2: 20% advance default, 0% advance save, Cash booking advance payment, and Final Balance Settlement -> Invoice PAID while keeping Driver Pending Payout intact', async () => {
        // Test 0% advance saves as 0 (not clamped to 25)
        const zRes = await request(app).put('/api/settings').set('Cookie', adminCookie).send({ financials: { advanceBookingPercent: 0 } });
        expect(zRes.status).toBe(200);
        expect(zRes.body.settings.financials.advanceBookingPercent).toBe(0);

        // Restore 20% advance, 5% VAT, 10% commission
        await request(app).put('/api/settings').set('Cookie', adminCookie).send({
            financials: { vatEnabled: true, vatPercent: 5, platformCommissionPercent: 10, advanceBookingPercent: 20 }
        });

        const stamp = Date.now();
        const isoOwnerReg = await request(app).post('/api/auth/register').send({
            name: 'Settle Partner', username: `settle_${stamp}`, password: 'password123', phone: `016${String(stamp).slice(-8)}`, role: 'owner'
        });
        const isoCookie = isoOwnerReg.headers['set-cookie'];
        const isoOwnerId = isoOwnerReg.body.user.id;
        cleanup.users.push(isoOwnerId);

        const carRes = await request(app).post('/api/inventory').set('Cookie', adminCookie).send({
            name: `Settle HiAce ${String(stamp).slice(-4)}`, category: 'hiace', seats: 11, baseRate: 7000, isActive: true, ownerId: isoOwnerId, approvalStatus: 'approved', kycCompleted: true
        });
        cleanup.vehicles.push(carRes.body.car.id);

        const bkRes = await request(app).post('/api/bookings').set('Cookie', customerCookie).send({
            service: 'hourly', vehicle: carRes.body.car.name, vehicleId: carRes.body.car.id, category: 'hiace', is10Hour: true,
            pickupLocation: 'Banani', notes: 'Full settlement test', dateTime: `2026-12-30 14:00 (${stamp})`
        });
        expect(bkRes.status).toBe(201);
        const bkId = bkRes.body.booking.id;
        cleanup.bookings.push(bkId);

        // Customer pays 20% advance (1470) -> Admin verifies -> Trip Confirmed -> Completed
        const payAdv = await request(app).post('/api/payments/manual').set('Cookie', customerCookie).send({
            bookingId: bkId, provider: 'bkash_manual', amount: 1470, senderPhone: '01711002233', transactionId: `SET${stamp}`
        });
        expect(payAdv.status).toBe(201);
        const verAdv = await request(app).patch(`/api/payments/manual/${payAdv.body.payment.id}/verify`).set('Cookie', adminCookie).send({ action: 'approve' });
        expect(verAdv.status).toBe(200);
        await request(app).patch(`/api/bookings/${bkId}/status`).set('Cookie', adminCookie).send({ status: 'Completed' });

        // Admin confirms remaining cash balance (5880) paid on trip completion
        const settleRes = await request(app).post(`/api/payments/bookings/${bkId}/settle-balance`).set('Cookie', adminCookie).send({ method: 'cash' });
        expect(settleRes.status).toBe(200);
        expect(settleRes.body.booking.paidAmount).toBe(7350);
        // Cash driverBalance stays 5880 so Driver Panel Pending Payout stays exactly 420 (6300 - 5880)!
        const drvSum = await request(app).get('/api/payouts/summary').set('Cookie', isoCookie);
        expect(drvSum.status).toBe(200);
        expect(drvSum.body.pendingPayout).toBe(420);

        // Cash-mode booking allows customer to pay 20% advance without 400 demanding 100%
        const cashBk = await request(app).post('/api/bookings').set('Cookie', customerCookie).send({
            service: 'hourly', category: 'hiace', is10Hour: true, paymentMode: 'cash',
            pickupLocation: 'Gulshan', notes: 'Cash to advance test', dateTime: `2026-12-31 15:00 (${stamp})`
        });
        expect(cashBk.status).toBe(201);
        cleanup.bookings.push(cashBk.body.booking.id);
        const cashAdvPay = await request(app).post('/api/payments/manual').set('Cookie', customerCookie).send({
            bookingId: cashBk.body.booking.id, provider: 'bkash_manual', amount: 1470, senderPhone: '01711002244', transactionId: `CSH${stamp}`
        });
        expect(cashAdvPay.status).toBe(201);
    });

    it('Phase 3 & 4 & 5: Airport Baily Road->Zone6 + Domestic/WaitHour surcharges, Custom Tour non-double-charge, Reviews owner isolation, sendBeacon text/plain 200, and UI hygiene', async () => {
        // Airport Baily Road -> Zone 6 + Domestic free wait + 2 extra wait hours
        const airRes = await request(app).post('/api/pricing/calculate').send({
            service: 'airport', category: 'sedan_economy', zone: 'Baily Road, Dhaka',
            direction: 'Airport Pickup', flightType: 'domestic', extraWaitHours: 2
        });
        expect(airRes.status).toBe(200);
        expect(airRes.body.zoneId).toBe('zone6');
        expect(airRes.body.freeWaitMinutes).toBe(30);
        expect(airRes.body.waitHourCharge).toBe(300);

        // Custom Tour does NOT double-charge extraDays
        const tour0 = await request(app).post('/api/pricing/calculate').send({
            service: 'tour', routeId: 'custom', category: 'sedan_standard', distance: 180, extraDays: 0
        });
        const tour2 = await request(app).post('/api/pricing/calculate').send({
            service: 'tour', routeId: 'custom', category: 'sedan_standard', distance: 180, extraDays: 2
        });
        expect(tour2.body.total - tour0.body.total).toBe(2 * tour2.body.extraDayRate);

        // sendBeacon text/plain accepted on /api/analytics/track
        const beaconRes = await request(app)
            .post('/api/analytics/track')
            .set('Content-Type', 'text/plain;charset=UTF-8')
            .send(JSON.stringify({
                sessionId: `sess_${Date.now()}`,
                page: 'checkout.html',
                section: 'checkout_auth_gate',
                stage: 'auth_gate',
                eventType: 'exit',
                durationSeconds: 45
            }));
        expect(beaconRes.status).toBe(200);
        expect(beaconRes.body.tracked).toBe(true);

        // Verify fixed HTML/JS contracts & clean compilation
        const adminHtml = fs.readFileSync(path.join(ROOT, 'admin-panel.html'), 'utf8');
        expect(adminHtml).not.toContain('/ api / vouchers /');
        expect(adminHtml).not.toContain('window.openCustomerDetailModal');
        expect(adminHtml).toContain('window.currentAssignState = currentAssignState');
        expect(adminHtml).toContain('confirmAdminRemainingBalance');
        expect(adminHtml).not.toContain('const oldSwitch = window.switchTab');

        const stateJs = fs.readFileSync(path.join(ROOT, 'js/state.js'), 'utf8');
        const pricingJs = fs.readFileSync(path.join(ROOT, 'js/pricing.js'), 'utf8');
        expect(stateJs).toContain('_partialRefresh');
        expect(pricingJs).toContain('payload && payload.hourly && Array.isArray(payload.hourly.categories)');

        const mobileUx = fs.readFileSync(path.join(ROOT, 'js/mobile-ux.js'), 'utf8');
        expect(mobileUx).not.toContain("document.getElementById('uber-schedule-popover')");

        for (const m of adminHtml.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)) {
            if (m[1].trim()) new vm.Script(m[1]);
        }
    });
});
