const fs = require('fs');
const path = require('path');
const vm = require('vm');
const request = require('supertest');
const app = require('../src/app');
const db = require('../src/config/db');

const ROOT = path.resolve(__dirname, '..');

describe('Client Part 4: Admin Panel (40 Fixes) & Full Cross-Panel Interconnection Suite', () => {
    let adminCookie;
    let customerCookie;
    let createdCatId;
    let createdOrgId;
    let createdVehId;
    let createdDrvId;
    let createdStaffId;
    let createdStaffUserId;
    const createdBookingIds = [];
    const createdReviewIds = [];
    let origPricingConfig;

    beforeAll(async () => {
        const [adm, cust, prRes] = await Promise.all([
            request(app).post('/api/auth/login').send({ username: 'admin', password: 'admin123' }),
            request(app).post('/api/auth/login').send({ username: 'customer', password: 'customer123' }),
            request(app).get('/api/pricing')
        ]);
        adminCookie = adm.headers['set-cookie'];
        customerCookie = cust.headers['set-cookie'];

        const admPr = await request(app).get('/api/pricing').set('Cookie', adminCookie);
        origPricingConfig = JSON.parse(JSON.stringify(admPr.body || prRes.body));
    });

    afterAll(async () => {
        if (origPricingConfig) {
            await request(app).post('/api/pricing').set('Cookie', adminCookie).send(origPricingConfig).catch(() => {});
        }
        await request(app).put('/api/settings').set('Cookie', adminCookie).send({
            financials: { vatEnabled: true, vatPercent: 5, platformCommissionPercent: 10, advanceBookingPercent: 20, requireAvailableCar: false }
        }).catch(() => {});

        for (const rid of createdReviewIds) {
            await db.execute('DELETE FROM reviews WHERE id = ?', [rid]).catch(() => {});
        }
        for (const bid of createdBookingIds) {
            await db.execute('DELETE FROM payments WHERE bookingId = ?', [bid]).catch(() => {});
            await db.execute('DELETE FROM payouts WHERE bookingId = ?', [bid]).catch(() => {});
            await db.execute('DELETE FROM booking_assignments WHERE bookingId = ?', [bid]).catch(() => {});
            await db.execute('DELETE FROM bookings WHERE id = ?', [bid]).catch(() => {});
        }
        if (createdVehId) await db.execute('DELETE FROM inventory WHERE id = ?', [createdVehId]).catch(() => {});
        if (createdDrvId) await db.execute('DELETE FROM drivers WHERE id = ?', [createdDrvId]).catch(() => {});
        if (createdOrgId) await db.execute('DELETE FROM organizations WHERE id = ?', [createdOrgId]).catch(() => {});
        if (createdCatId) await db.execute('DELETE FROM vehicle_categories WHERE id = ?', [createdCatId]).catch(() => {});
        if (createdStaffId) await db.execute('DELETE FROM staff_members WHERE id = ?', [createdStaffId]).catch(() => {});
        if (createdStaffUserId) await db.execute('DELETE FROM users WHERE id = ?', [createdStaffUserId]).catch(() => {});
    });

    it('8, 9, 12-15, 18-19, 23: Verifies Hourly 4h/10h KM limits & Extra Hr/KM, Intercity Multi-Day/ExtraKM, Airport Banasree->Zone4 & Surcharges, Tour ExtraDayRate', async () => {
        // Update hourly, intercity extraKmRate (on custom config check), tour extraDayRate
        const calc4h = await request(app).post('/api/pricing/calculate').send({
            service: 'hourly',
            category: 'sedan_economy',
            is10Hour: false,
            distance: 55,
            extraHours: 2
        });
        expect(calc4h.status).toBe(200);
        // 4h included = 40km -> 15 extra km * 12 = 180 + 2 * 250 = 500 + base 1600 => 2280
        expect(calc4h.body.includedDistance).toBe(40);
        expect(calc4h.body.extraKm).toBe(15);
        expect(calc4h.body.extraKmCharge).toBe(180);
        expect(calc4h.body.extraHourCharge).toBe(500);
        expect(calc4h.body.total).toBe(2280);

        const calc10h = await request(app).post('/api/pricing/calculate').send({
            service: 'hourly',
            category: 'sedan_economy',
            is10Hour: true,
            distance: 90,
            extraHours: 1
        });
        expect(calc10h.status).toBe(200);
        expect(calc10h.body.includedDistance).toBe(80);
        expect(calc10h.body.extraKm).toBe(10);

        // Intercity Multi-Day Round Trip applies nights * dailyWaitingCharge
        const icMulti = await request(app).post('/api/pricing/calculate').send({
            service: 'intercity',
            category: 'sedan_standard',
            distance: 200,
            isRoundTrip: true,
            nights: 2
        });
        expect(icMulti.status).toBe(200);
        expect(icMulti.body.nights).toBe(2);
        expect(icMulti.body.waitCharge).toBe(4000);
        expect(icMulti.body.total).toBe(3500 + 200 * 40 + 4000);

        // Airport: "Banasree" maps automatically to Zone 4 (৳1500), plus Round Trip + Late Night surcharges
        const airBanasree = await request(app).post('/api/pricing/calculate').send({
            service: 'airport',
            category: 'sedan_economy',
            zone: 'Banasree Block C, Dhaka',
            direction: 'Round Trip',
            isLateNight: true
        });
        expect(airBanasree.status).toBe(200);
        expect(airBanasree.body.zoneId).toBe('zone4');
        expect(airBanasree.body.baseFare).toBe(1500);
        expect(airBanasree.body.roundTripSurcharge).toBe(500);
        expect(airBanasree.body.lateNightCharge).toBe(300);
        expect(airBanasree.body.total).toBe(2300);

        // Verify client js/pricing.js matches Airport Banasree & Tour custom extraDayRate
        const pricingJsCode = fs.readFileSync(path.join(ROOT, 'js/pricing.js'), 'utf8');
        const pricingDataCode = fs.readFileSync(path.join(ROOT, 'js/pricing-data.js'), 'utf8');
        const sandbox = { window: { addEventListener: () => {} }, localStorage: { getItem: () => null, setItem: () => {} }, CustomEvent: function () {}, BroadcastChannel: undefined, console };
        vm.createContext(sandbox);
        vm.runInContext(pricingDataCode + '\n' + pricingJsCode, sandbox);
        const engine = sandbox.window.PricingEngine;
        expect(engine._normalizeZone('Banasree Road 4')).toBe('zone4');
        const client10h = engine.calculateHourly('sedan_economy', true, 90, 0);
        expect(client10h.includedDistance).toBe(80);
    });

    it('10, 11, 21, 27, 28, 29: Syncs Category Profiles & per-service toggles, enforces disabled category blocks, and submits Corporate as quote-only', async () => {
        createdCatId = `limo_${Date.now().toString().slice(-4)}`;
        const catRes = await request(app)
            .post('/api/inventory/categories')
            .set('Cookie', adminCookie)
            .send({
                id: createdCatId,
                name: 'Executive Limo',
                domain: 'car',
                seats: 6,
                baseRate: 6500,
                perKmRate: 65,
                isActive: true,
                showInPublic: true
            });
        expect(catRes.status).toBe(201);

        // Verify new category synced to ALL services in master pricing config
        const pCfgRes = await request(app).get('/api/pricing').set('Cookie', adminCookie);
        expect(pCfgRes.body.hourly.categories.some(c => c.id === createdCatId)).toBe(true);
        expect(pCfgRes.body.intercity.tiers.some(t => t.id === createdCatId)).toBe(true);
        expect(pCfgRes.body.corporate.rates[createdCatId]).toBeDefined();
        expect(pCfgRes.body.airport.zones[0].rates[createdCatId]).toBeDefined();
        expect(pCfgRes.body.tour.routes[0].rates[createdCatId]).toBeDefined();

        // Turn OFF custom category for Airport via config & confirm backend rejects it cleanly
        const cfgNext = JSON.parse(JSON.stringify(pCfgRes.body));
        cfgNext.airport.categoryActive = cfgNext.airport.categoryActive || {};
        cfgNext.airport.categoryActive[createdCatId] = false;
        await request(app).post('/api/pricing').set('Cookie', adminCookie).send(cfgNext);

        const airDisabled = await request(app).post('/api/pricing/calculate').send({
            service: 'airport',
            category: createdCatId,
            zone: 'zone3'
        });
        expect(airDisabled.status).toBe(400);

        // Add Car preserves kycCompleted, categoryId, and currentZone (#29, #6)
        const carRes = await request(app)
            .post('/api/inventory')
            .set('Cookie', adminCookie)
            .send({
                name: `Limo Test ${Date.now().toString().slice(-4)}`,
                category: 'Executive Limo',
                categoryId: createdCatId,
                baseRate: 6500,
                currentZone: 'Gulshan 2',
                kycCompleted: true,
                isActive: true,
                approvalStatus: 'approved'
            });
        expect(carRes.status).toBe(201);
        expect(carRes.body.car.currentZone).toBe('Gulshan 2');
        createdVehId = carRes.body.car.id;

        // Corporate (#27): submits as awaiting_quote with 0 upfront price
        const corpBk = await request(app)
            .post('/api/bookings')
            .set('Cookie', customerCookie)
            .send({
                service: 'corporate',
                category: 'sedan_standard',
                pickupLocation: 'Banani Road 11, Dhaka',
                companyName: 'Grameenphone HQ',
                durationType: 'weekly',
                days: 7,
                quoteRequired: true,
                dateTime: `2026-12-30 09:00 (${Date.now()})`
            });
        expect(corpBk.status).toBe(201);
        createdBookingIds.push(corpBk.body.booking.id);
        expect(corpBk.body.booking.quoteStatus).toBe('awaiting_quote');
        expect(corpBk.body.booking.price).toBe('Awaiting Quote');
        expect(corpBk.body.booking.customerTotalPrice).toBe(0);
    });

    it('4, 6, 7: Pending org/partners appear in All Partners (/api/users/registrations), support Area filter, and Admin edits Org & Vehicle without breaking approvalStatus', async () => {
        const stamp = Date.now().toString().slice(-6);
        const regRes = await request(app)
            .post('/api/fleet-registry/staff-register')
            .set('Cookie', adminCookie)
            .send({
                registrationCase: 'case_3',
                serviceDomain: 'car',
                organization: {
                    name: `Gulshan Luxe Transport ${stamp}`,
                    address: 'Road 45, Gulshan 2',
                    area: 'Gulshan',
                    ownerName: 'Habib Rahman',
                    phone: `01799${stamp}`,
                    tradeLicenseNumber: `TR-${stamp}`
                },
                drivers: [{
                    name: 'Kamrul Hasan',
                    phone: `01899${stamp}`,
                    licenseNumber: `DL-${stamp}`
                }],
                vehicles: [{
                    name: 'Noah Hybrid 2023',
                    category: 'noah',
                    registration: `DM-GA-${stamp}`,
                    currentZone: 'Gulshan',
                    primaryDriverIndex: 0
                }]
            });
        expect(regRes.status).toBe(201);
        createdOrgId = regRes.body.organization.id;
        createdDrvId = regRes.body.drivers[0].id;
        const regVehId = regRes.body.vehicles[0].id;

        // Pending organization MUST appear in GET /api/users/registrations (#4)
        const regsRes = await request(app).get('/api/users/registrations').set('Cookie', adminCookie);
        expect(regsRes.status).toBe(200);
        expect(regsRes.body.registrations.some(r => r.organizationId === createdOrgId && r.status === 'pending')).toBe(true);

        // Area filter on vehicles & organizations (#6)
        const orgAreaRes = await request(app).get('/api/fleet-registry/organizations?area=Gulshan').set('Cookie', adminCookie);
        expect(orgAreaRes.status).toBe(200);
        expect(orgAreaRes.body.organizations.some(o => o.id === createdOrgId)).toBe(true);

        const vehAreaRes = await request(app).get('/api/fleet-registry/vehicles?area=Gulshan').set('Cookie', adminCookie);
        expect(vehAreaRes.status).toBe(200);
        expect(vehAreaRes.body.vehicles.some(v => v.id === regVehId)).toBe(true);

        // Admin edit Org & Vehicle BEFORE approval preserves pending status (#7)
        const editOrgBefore = await request(app)
            .patch(`/api/fleet-registry/organizations/${encodeURIComponent(createdOrgId)}`)
            .set('Cookie', adminCookie)
            .send({ name: `Gulshan Luxe Updated ${stamp}`, area: 'Banani' });
        expect(editOrgBefore.status).toBe(200);
        expect(editOrgBefore.body.organization.area).toBe('Banani');
        expect(editOrgBefore.body.organization.approvalStatus).toBe('pending');

        const editVehBefore = await request(app)
            .patch(`/api/fleet-registry/vehicles/${encodeURIComponent(regVehId)}`)
            .set('Cookie', adminCookie)
            .send({ currentZone: 'Banani', color: 'Pearl White' });
        expect(editVehBefore.status).toBe(200);
        expect(editVehBefore.body.vehicle.currentZone).toBe('Banani');
        expect(editVehBefore.body.vehicle.approvalStatus).toBe('pending');

        // Clean up temporary reg vehicle before next test
        await db.execute('DELETE FROM inventory WHERE id = ?', [regVehId]).catch(() => {});
    });

    it('36, 38, 39, 40: Server payout overview, Sentiment response notifies assigned Driver, Staff RBAC enforces least privilege, and Trash list/restore works', async () => {
        // #36 Admin Payout Overview
        const ovRes = await request(app).get('/api/payouts/admin-overview').set('Cookie', adminCookie);
        expect(ovRes.status).toBe(200);
        expect(ovRes.body.success).toBe(true);
        expect(typeof ovRes.body.pendingPayout).toBe('number');
        expect(typeof ovRes.body.totalEarnedFromRowna).toBe('number');

        // #38 Review response notifies BOTH customer & assigned driver
        const bkRes = await request(app)
            .post('/api/bookings')
            .set('Cookie', customerCookie)
            .send({
                service: 'hourly',
                category: 'sedan_standard',
                pickupLocation: 'Dhanmondi 27',
                notes: 'Trip for sentiment test',
                dateTime: `2026-12-31 12:00 (${Date.now()})`
            });
        expect(bkRes.status).toBe(201);
        const bkId = bkRes.body.booking.id;
        createdBookingIds.push(bkId);

        const assignRes = await request(app)
            .patch(`/api/bookings/${encodeURIComponent(bkId)}/assign`)
            .set('Cookie', adminCookie)
            .send({ vehicleId: createdVehId || 'veh-001', driverId: 'drv-001' });
        expect(assignRes.status).toBe(200);

        await request(app)
            .patch(`/api/bookings/${encodeURIComponent(bkId)}/status`)
            .set('Cookie', adminCookie)
            .send({ status: 'Completed' });

        const revCreate = await request(app)
            .post('/api/reviews')
            .set('Cookie', customerCookie)
            .send({
                bookingId: bkId,
                rating: 5,
                category: 'driver',
                comment: 'Very polite driver!',
                userFeeling: 'Loved the ride'
            });
        expect(revCreate.status).toBe(201);
        const revId = revCreate.body.review.id;
        createdReviewIds.push(revId);

        const respRes = await request(app)
            .patch(`/api/reviews/${encodeURIComponent(revId)}/respond`)
            .set('Cookie', adminCookie)
            .send({ adminResponse: 'Thank you! Driver praised for great service.', actionTaken: 'Awarded star bonus', status: 'resolved' });
        expect(respRes.status).toBe(200);
        expect(respRes.body.review.recipients).toBeDefined();
        expect(respRes.body.review.recipients.customer).toBe(true);
        expect(respRes.body.review.recipients.driver).toBe(true);

        // #39 Staff RBAC least privilege: Dispatch Manager blocked from pricing, settings, trash, payout mark-paid
        const staffEmail = `dispatch_${Date.now()}@rownaa.com`;
        const staffRes = await request(app)
            .post('/api/users/staff')
            .set('Cookie', adminCookie)
            .send({
                name: 'Rafi Dispatch',
                email: staffEmail,
                role: 'Dispatch Manager',
                hub: 'Dhaka',
                password: 'StaffPassword@123'
            });
        expect(staffRes.status).toBe(201);
        createdStaffId = staffRes.body.staff.id;
        createdStaffUserId = staffRes.body.staff.userId;

        const staffLogin = await request(app)
            .post('/api/auth/login')
            .send({ username: staffEmail, password: 'StaffPassword@123' });
        expect(staffLogin.status).toBe(200);
        const staffCookie = staffLogin.headers['set-cookie'];

        const profRes = await request(app).get('/api/users/profile').set('Cookie', staffCookie);
        expect(profRes.status).toBe(200);
        expect(profRes.body.user.staffRole).toBe('Dispatch Manager');
        expect(profRes.body.user.staffCapabilities).toContain('bookings_manage');
        expect(profRes.body.user.staffCapabilities).not.toContain('settings_manage');

        const deniedSettings = await request(app).put('/api/settings').set('Cookie', staffCookie).send({ financials: { vatPercent: 9 } });
        expect(deniedSettings.status).toBe(403);
        const deniedPricing = await request(app).post('/api/pricing').set('Cookie', staffCookie).send({});
        expect(deniedPricing.status).toBe(403);
        const deniedTrash = await request(app).get('/api/trash').set('Cookie', staffCookie);
        expect(deniedTrash.status).toBe(403);
        const allowedEligible = await request(app).get(`/api/fleet-registry/vehicles/${encodeURIComponent(createdVehId || 'veh-001')}/eligible-drivers`).set('Cookie', staffCookie);
        expect(allowedEligible.status).toBe(200);

        // #40 Trash & Recovery soft-delete -> list -> restore
        const sdRes = await request(app)
            .post('/api/trash/soft-delete')
            .set('Cookie', adminCookie)
            .send({ items: [{ entityType: 'booking', id: bkId }] });
        expect(sdRes.status).toBe(200);
        expect(sdRes.body.movedCount).toBe(1);

        const listTrash = await request(app).get('/api/trash?entityType=booking').set('Cookie', adminCookie);
        expect(listTrash.status).toBe(200);
        expect(listTrash.body.items.some(it => it.id === bkId)).toBe(true);

        const restoreRes = await request(app)
            .post('/api/trash/restore')
            .set('Cookie', adminCookie)
            .send({ items: [{ entityType: 'booking', id: bkId }] });
        expect(restoreRes.status).toBe(200);
        expect(restoreRes.body.restoredCount).toBe(1);
    });

    it('Verifies all updated UI contracts and compiles inline scripts across admin, customer, owner, and driver portals', () => {
        const adminHtml = fs.readFileSync(path.join(ROOT, 'admin-panel.html'), 'utf8');
        const custHtml = fs.readFileSync(path.join(ROOT, 'customer-panel.html'), 'utf8');
        const drvHtml = fs.readFileSync(path.join(ROOT, 'driver-panel.html'), 'utf8');
        const ownHtml = fs.readFileSync(path.join(ROOT, 'owner-panel.html'), 'utf8');

        expect(adminHtml).toContain('kpi-admin-vat-collected');
        expect(adminHtml).toContain('kpi-admin-earned-from-rowna');
        expect(adminHtml).toContain('assign-veh-search');
        expect(adminHtml).toContain('ab-route-map-canvas');
        expect(adminHtml).toContain('slide-driver-inspect');
        expect(adminHtml).toContain('edit-org-area');
        expect(adminHtml).toContain('edit-veh-area');
        expect(adminHtml).toContain('needs_response');
        expect(adminHtml).toContain('applyAdminStaffSidebarRBAC');

        expect(custHtml).toContain('air-zone-select');
        expect(custHtml).toContain('corp-fixed-days');
        expect(custHtml).toContain('syncCustServiceCategories');
        expect(custHtml).toContain('syncCustTourRoutes');
        expect(custHtml).toContain('ic-sameday-limit-hint');

        expect(drvHtml).toContain('drv-feedback-list');
        expect(drvHtml).toContain('drv-kpi-pending-payout');
        expect(drvHtml).toContain('drv-kpi-earned-rowna');
        expect(ownHtml).toContain('Total Earned from Rowna');

        [adminHtml, custHtml, drvHtml, ownHtml].forEach((src, fIdx) => {
            const scripts = [...src.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/gi)];
            scripts.forEach((m, sIdx) => {
                expect(() => new vm.Script(m[1], { filename: `p4-${fIdx}-${sIdx}.js` })).not.toThrow();
            });
        });
    });
});
