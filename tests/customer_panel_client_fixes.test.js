const fs = require('fs');
const path = require('path');
const vm = require('vm');
const request = require('supertest');
const app = require('../src/app');
const db = require('../src/config/db');

const ROOT = path.resolve(__dirname, '..');

describe('Client Customer Panel & Booking Flow Revision Suite (20 Fixes)', () => {
    let adminCookie;
    let customerCookie;
    let createdVehicleId;
    const createdBookingIds = [];

    beforeAll(async () => {
        const [adm, cust] = await Promise.all([
            request(app).post('/api/auth/login').send({ username: 'admin', password: 'admin123' }),
            request(app).post('/api/auth/login').send({ username: 'customer', password: 'customer123' })
        ]);
        adminCookie = adm.headers['set-cookie'];
        customerCookie = cust.headers['set-cookie'];
    });

    afterAll(async () => {
        await request(app)
            .put('/api/settings')
            .set('Cookie', adminCookie)
            .send({
                financials: {
                    vatEnabled: true,
                    vatPercent: 5,
                    platformCommissionPercent: 10,
                    advanceBookingPercent: 20,
                    requireAvailableCar: false
                }
            })
            .catch(() => {});

        for (const bid of createdBookingIds) {
            await db.execute('DELETE FROM payments WHERE bookingId = ?', [bid]).catch(() => {});
            await db.execute('DELETE FROM booking_assignments WHERE bookingId = ?', [bid]).catch(() => {});
            await db.execute('DELETE FROM bookings WHERE id = ?', [bid]).catch(() => {});
        }
        if (createdVehicleId) {
            await db.execute('DELETE FROM inventory WHERE id = ?', [createdVehicleId]).catch(() => {});
        }
    });

    it('6 & 7. Allows direct booking when no car matches category (unless requireAvailableCar toggle ON) and hides driver/car reg until Admin assigns', async () => {
        // Default OFF: Unlisted / non-matching vehicle name submits cleanly without 404
        await request(app)
            .put('/api/settings')
            .set('Cookie', adminCookie)
            .send({ financials: { requireAvailableCar: false, vatEnabled: true, vatPercent: 5, advanceBookingPercent: 20 } });

        const directRes = await request(app)
            .post('/api/bookings')
            .set('Cookie', customerCookie)
            .send({
                service: 'hourly',
                category: 'chander_gari',
                vehicle: 'Chander Gari Special',
                pickupLocation: 'Gulshan 2',
                dateTime: `2026-12-29 10:00 (${Date.now()}-nodrv)`,
                notes: 'Family shopping inside Dhaka'
            });
        expect(directRes.status).toBe(201);
        const bkId = directRes.body.booking.id;
        createdBookingIds.push(bkId);

        // #7: No auto-assigned vehicle registration, car vehicleId, or driver photo/name/phone before Admin assigns
        expect(directRes.body.booking.vehicleId).toBeNull();
        expect(directRes.body.booking.driverId).toBeNull();
        expect(directRes.body.booking.driverName).toBeUndefined();
        expect(directRes.body.booking.driverPhoto).toBeUndefined();
        expect(directRes.body.booking.vehicleRegistration).toBeUndefined();
        expect(directRes.body.booking.notes).toBe('Family shopping inside Dhaka');

        const fetchBefore = await request(app)
            .get(`/api/bookings/${encodeURIComponent(bkId)}`)
            .set('Cookie', customerCookie);
        expect(fetchBefore.status).toBe(200);
        expect(fetchBefore.body.driverPhoto).toBeUndefined();
        expect(fetchBefore.body.vehicleRegistration).toBeUndefined();

        // Turn ON requireAvailableCar toggle -> non-existent car now blocked cleanly
        const onRes = await request(app)
            .put('/api/settings')
            .set('Cookie', adminCookie)
            .send({ financials: { requireAvailableCar: true } });
        expect(onRes.status).toBe(200);

        const blockedRes = await request(app)
            .post('/api/bookings')
            .set('Cookie', customerCookie)
            .send({
                service: 'hourly',
                category: 'chander_gari',
                vehicle: 'NoSuchUnregisteredCar 999',
                pickupLocation: 'Gulshan 2',
                dateTime: `2026-12-29 11:00 (${Date.now()})`
            });
        expect([400, 404]).toContain(blockedRes.status);
        expect(blockedRes.body.error).toMatch(/Car not available/i);

        // Restore OFF
        await request(app)
            .put('/api/settings')
            .set('Cookie', adminCookie)
            .send({ financials: { requireAvailableCar: false } });

        // Admin creates/approves a vehicle with a registration plate and assigns vehicle + driver -> customer NOW sees vehicleRegistration and driver info
        const carRes = await request(app)
            .post('/api/inventory')
            .set('Cookie', adminCookie)
            .send({
                name: `Client Fix Sedan ${Date.now().toString().slice(-4)}`,
                category: 'sedan',
                seats: 4,
                baseRate: 3000,
                registration: 'DM-GA-7788',
                isActive: true,
                approvalStatus: 'approved'
            });
        expect(carRes.status).toBe(201);
        createdVehicleId = carRes.body.car.id;

        const assignRes = await request(app)
            .patch(`/api/bookings/${encodeURIComponent(bkId)}/assign`)
            .set('Cookie', adminCookie)
            .send({ vehicleId: createdVehicleId, driverId: 'drv-001' });
        expect(assignRes.status).toBe(200);

        const fetchAfter = await request(app)
            .get(`/api/bookings/${encodeURIComponent(bkId)}`)
            .set('Cookie', customerCookie);
        expect(fetchAfter.status).toBe(200);
        expect(fetchAfter.body.driverId).toBe('drv-001');
        expect(fetchAfter.body.driverName).toBeTruthy();
        expect(fetchAfter.body.vehicleRegistration).toBe('DM-GA-7788');
    });

    it('10, 11, 12, 13, 14, 15. Tracks customer Amount Paid on advance, updates Admin summary Total/Paid/Due, and prevents premature Paid invoice', async () => {
        await request(app)
            .put('/api/settings')
            .set('Cookie', adminCookie)
            .send({ financials: { vatEnabled: true, vatPercent: 5, advanceBookingPercent: 20 } });

        const bkRes = await request(app)
            .post('/api/bookings')
            .set('Cookie', customerCookie)
            .send({
                service: 'hourly',
                category: 'hiace',
                vehicle: 'HiAce',
                is10Hour: true,
                pickupLocation: 'Banani, Dhaka',
                dateTime: `2026-12-30 09:00 (${Date.now()})`,
                notes: 'Wedding guest shuttle'
            });
        expect(bkRes.status).toBe(201);
        const bk = bkRes.body.booking;
        createdBookingIds.push(bk.id);

        // 7000 + 5% VAT = 7350; 20% Advance = 1470; Due after trip = 5880
        expect(bk.customerTotalPrice).toBe(7350);
        expect(bk.advanceAmount).toBe(1470);
        expect(bk.driverBalance).toBe(5880);

        // Customer submits exact Amount Paid for advance
        const payRes = await request(app)
            .post('/api/payments/manual')
            .set('Cookie', customerCookie)
            .send({
                bookingId: bk.id,
                provider: 'bkash_manual',
                amount: 1470,
                senderPhone: '01755001122',
                transactionId: `ADV${Date.now()}`
            });
        expect(payRes.status).toBe(201);
        expect(payRes.body.payment.amount).toBe(1470);
        expect(payRes.body.booking.paymentStatus).toBe('pending_verification');

        // Admin verifies advance payment
        const verRes = await request(app)
            .patch(`/api/payments/manual/${encodeURIComponent(payRes.body.payment.id)}/verify`)
            .set('Cookie', adminCookie)
            .send({ action: 'approve' });
        expect(verRes.status).toBe(200);
        expect(verRes.body.booking.paymentStatus).toBe('paid');
        expect(verRes.body.booking.paidAmount).toBe(1470);
        expect(verRes.body.booking.driverBalance).toBe(5880);
    });

    it('1-5, 8-20. Verifies UI HTML contracts, empty defaults, stage flow, scripts, labels, gallery modals, and invoice split', () => {
        const custHtml = fs.readFileSync(path.join(ROOT, 'customer-panel.html'), 'utf8');
        const invHtml = fs.readFileSync(path.join(ROOT, 'invoice.html'), 'utf8');
        const adminHtml = fs.readFileSync(path.join(ROOT, 'admin-panel.html'), 'utf8');
        const checkoutHtml = fs.readFileSync(path.join(ROOT, 'checkout.html'), 'utf8');
        const findCarsHtml = fs.readFileSync(path.join(ROOT, 'find-cars.html'), 'utf8');
        const homeUiJs = fs.readFileSync(path.join(ROOT, 'js/customer-home-ui.js'), 'utf8');

        // Customer panel checks (#1-#5, #8-#11, #16-#20)
        expect(custHtml).toContain('data-uber-stage="plan"');
        expect(custHtml).not.toContain('value="Gulshan 2 Circle, Dhaka"');
        expect(custHtml).toContain('id="cust-loc-picker-modal"');
        expect(custHtml).toContain('id="btn-see-prices-map"');
        expect(custHtml).toContain('id="hourly-note"');
        expect(custHtml).toContain('id="cust-hourly-note-modal"');
        expect(custHtml).toContain('Extra hours or extra kilometres beyond your booked package will be charged additionally.');
        expect(custHtml).toContain('id="cust-manual-amount"');
        expect(custHtml).toContain('id="cust-pay-modal-amount"');
        expect(custHtml).toContain('PAYMENT DETAILS');
        expect(custHtml).toContain('Verification Pending');
        expect(custHtml).toContain('Advance Paid');
        expect(custHtml).toContain('After Trip Completion');
        expect(custHtml).toContain('id="cust-car-gallery-modal"');
        expect(custHtml).toContain('uber-tier-pkg');

        // Checkout & Home UI & Find-Cars (#10, #19, #20)
        expect(checkoutHtml).toContain('id="c-manual-amount"');
        expect(homeUiJs).toContain('Choose your car');
        expect(homeUiJs).not.toContain("'All Fleet'");
        expect(findCarsHtml).toContain('id="fc-car-gallery-modal"');

        // Admin Settings & Trip Details Payment Summary (#6, #12, #13, #14)
        expect(adminHtml).toContain('Advance Payment %');
        expect(adminHtml).toContain('VAT %');
        expect(adminHtml).toContain('id="fin-toggle-requireAvailableCar"');
        expect(adminHtml).toContain('id="ab-pay-total"');
        expect(adminHtml).toContain('id="ab-pay-paid"');
        expect(adminHtml).toContain('id="ab-pay-due"');

        // Invoice split & Advance Paid status (#15)
        expect(invHtml).toContain('ADVANCE PAID');
        expect(invHtml).toContain('Due After Trip Completion');
        expect(invHtml).toContain('Official trip receipt · Driver copy');

        // Inline scripts syntax compile cleanly across all modified HTML portals
        [custHtml, invHtml, adminHtml, checkoutHtml, findCarsHtml].forEach((src, fileIdx) => {
            const scripts = [...src.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/gi)];
            scripts.forEach((m, sIdx) => {
                expect(() => new vm.Script(m[1], { filename: `file-${fileIdx}-script-${sIdx}.js` })).not.toThrow();
            });
        });
    });
});
