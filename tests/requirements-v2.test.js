const request = require('supertest');
const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');
const vm = require('vm');
const app = require('../src/app');
const db = require('../src/config/db');

describe('Rownaa Requirements v2 — Ambulance, Event & Wedding, and 3-Case Fleet Registry', () => {
    let adminCookie;
    let customerCookie;
    let ownerCookie;
    let initialPricingConfig;

    beforeAll(async () => {
        const adminRes = await request(app)
            .post('/api/auth/login')
            .send({ username: 'admin', password: 'admin123' });
        adminCookie = adminRes.headers['set-cookie'];

        const custRes = await request(app)
            .post('/api/auth/login')
            .send({ username: 'customer', password: 'customer123' });
        customerCookie = custRes.headers['set-cookie'];

        const ownerRes = await request(app)
            .post('/api/auth/login')
            .send({ username: 'owner', password: 'owner123' });
        ownerCookie = ownerRes.headers['set-cookie'];

        const pricingRes = await request(app)
            .get('/api/pricing')
            .set('Cookie', adminCookie);
        initialPricingConfig = pricingRes.body;
    });

    afterAll(async () => {
        if (initialPricingConfig && adminCookie) {
            await request(app)
                .put('/api/pricing')
                .set('Cookie', adminCookie)
                .send(initialPricingConfig);
        }
    });

    describe('1. Ambulance Service Pricing & Privacy Rules', () => {
        it('GET /api/pricing redacts ambulance rates for non-admins and shows full rates to admin', async () => {
            const pubRes = await request(app).get('/api/pricing');
            expect(pubRes.status).toBe(200);
            expect(Array.isArray(pubRes.body.ambulance.categories)).toBe(true);
            pubRes.body.ambulance.categories.forEach(cat => {
                expect(cat.baseFare).toBeUndefined();
                expect(cat.perKm).toBeUndefined();
                expect(cat.active).not.toBe(false);
            });

            const admRes = await request(app).get('/api/pricing').set('Cookie', adminCookie);
            expect(admRes.status).toBe(200);
            expect(admRes.body.ambulance.categories[0].baseFare).toBeDefined();
            expect(admRes.body.ambulance.categories[0].perKm).toBeDefined();
        });

        it('POST /api/pricing/calculate computes total-only for Ambulance without exposing baseFare or perKm', async () => {
            const res = await request(app)
                .post('/api/pricing/calculate')
                .send({
                    service: 'ambulance',
                    ambulanceCategoryId: 'general_ambulance',
                    distance: 50,
                    isRoundTrip: false
                });
            expect(res.status).toBe(200);
            expect(res.body.hideBreakdown).toBe(true);
            expect(res.body.total).toBe(2500 + (50 * 30)); // 4000
            expect(res.body.vat).toBe(0);
            expect(res.body.baseFare).toBeUndefined();
            expect(res.body.perKm).toBeUndefined();
            expect(res.body.distanceCharge).toBeUndefined();
        });

        it('Admin can toggle an Ambulance category OFF and add a custom category; OFF categories are hidden and rejected', async () => {
            const updatedCategories = initialPricingConfig.ambulance.categories.map(c =>
                c.id === 'freezer_van' ? { ...c, active: false } : c
            );
            updatedCategories.push({
                id: 'neonatal_icu_test',
                name: 'Neonatal ICU Ambulance',
                baseFare: 6000,
                perKm: 55,
                active: true,
                defaultEquipment: ['Incubator', 'Oxygen']
            });

            const saveRes = await request(app)
                .put('/api/pricing')
                .set('Cookie', adminCookie)
                .send({ ambulance: { categories: updatedCategories } });
            expect(saveRes.status).toBe(200);

            // Public GET /api/pricing hides OFF freezer_van and shows new Neonatal ICU
            const pubRes = await request(app).get('/api/pricing');
            const ids = pubRes.body.ambulance.categories.map(c => c.id);
            expect(ids).not.toContain('freezer_van');
            expect(ids).toContain('neonatal_icu_test');

            // Calculate rejects OFF category
            const calcOffRes = await request(app)
                .post('/api/pricing/calculate')
                .send({ service: 'ambulance', ambulanceCategoryId: 'freezer_van', distance: 20 });
            expect(calcOffRes.status).toBe(400);

            // Calculate succeeds for newly added category
            const calcNewRes = await request(app)
                .post('/api/pricing/calculate')
                .send({ service: 'ambulance', ambulanceCategoryId: 'neonatal_icu_test', distance: 10 });
            expect(calcNewRes.status).toBe(200);
            expect(calcNewRes.body.total).toBe(6550);
        });
    });

    describe('2. Event & Wedding Precedence, Decoration Isolation & Cross-Sell Linking', () => {
        let groomBookingId;
        let multiCarBookingId;

        it('Check 1: 2+ cars hides price and sets quoteRequired = true', async () => {
            const res = await request(app)
                .post('/api/pricing/calculate')
                .send({
                    service: 'event_wedding',
                    subType: 'wedding_groom',
                    pickupLocation: 'Gulshan 2, Dhaka',
                    dropoffLocation: 'Banani, Dhaka',
                    rows: [
                        { category: 'noah', quantity: 1 },
                        { category: 'hiace', quantity: 1 }
                    ]
                });
            expect(res.status).toBe(200);
            expect(res.body.quoteRequired).toBe(true);
            expect(res.body.hidePrice).toBe(true);
            expect(res.body.total).toBeNull();
            expect(res.body.netPayable).toBeNull();
            expect(res.body.message).toMatch(/representative will contact you very soon/i);
        });

        it('Check 2: Outside Dhaka uses Intercity rates (including luxury_prado) and rejects customer decoration', async () => {
            const calcRes = await request(app)
                .post('/api/pricing/calculate')
                .send({
                    service: 'event_wedding',
                    subType: 'wedding_groom',
                    pickupLocation: 'Gulshan, Dhaka',
                    dropoffLocation: 'Chittagong',
                    distance: 250,
                    rows: [{ category: 'luxury_prado', quantity: 1 }],
                    decorationTier: 'none'
                });
            expect(calcRes.status).toBe(200);
            expect(calcRes.body.isInsideDhaka).toBe(false);
            expect(calcRes.body.pricingSource).toBe('intercity_outside_dhaka');
            expect(calcRes.body.decorationCharge).toBe(0);
            expect(calcRes.body.carFare).toBe(6500 + (250 * 50)); // 19000

            const badDecRes = await request(app)
                .post('/api/pricing/calculate')
                .send({
                    service: 'event_wedding',
                    subType: 'wedding_groom',
                    pickupLocation: 'Gulshan, Dhaka',
                    dropoffLocation: 'Sylhet',
                    distance: 200,
                    rows: [{ category: 'sedan_economy', quantity: 1 }],
                    decorationTier: 'standard'
                });
            expect(badDecRes.status).toBe(400);
        });

        it('Check 3: 1 car Inside Dhaka uses Groom, Guest & Event separate tables and computes 25% car + 100% decoration advance', async () => {
            const groomRes = await request(app)
                .post('/api/pricing/calculate')
                .send({
                    service: 'event_wedding',
                    subType: 'wedding_groom',
                    pickupLocation: 'Gulshan 2, Dhaka',
                    dropoffLocation: 'Dhanmondi, Dhaka',
                    distance: 10,
                    rows: [{ category: 'sedan_economy', quantity: 1 }],
                    decorationTier: 'standard'
                });
            expect(groomRes.status).toBe(200);
            expect(groomRes.body.pricingSource).toBe('groom_inside_dhaka');
            expect(groomRes.body.carFare).toBe(4400); // 4000 + 10*40
            expect(groomRes.body.decorationCharge).toBe(1500);
            expect(groomRes.body.advanceAmount).toBe(2600); // 25% of 4400 (1100) + 1500
            expect(groomRes.body.driverBalance).toBe(3300);
            expect(groomRes.body.total).toBe(5900);

            const guestRes = await request(app)
                .post('/api/pricing/calculate')
                .send({
                    service: 'event_wedding',
                    subType: 'wedding_guest',
                    pickupLocation: 'Gulshan 2, Dhaka',
                    dropoffLocation: 'Dhanmondi, Dhaka',
                    distance: 10,
                    rows: [{ category: 'sedan_economy', quantity: 1 }]
                });
            expect(guestRes.status).toBe(200);
            expect(guestRes.body.pricingSource).toBe('guest_inside_dhaka');
            expect(guestRes.body.carFare).toBeLessThan(groomRes.body.carFare);

            const eventRes = await request(app)
                .post('/api/pricing/calculate')
                .send({
                    service: 'event_wedding',
                    subType: 'event',
                    pickupLocation: 'Banani, Dhaka',
                    dropoffLocation: 'Motijheel, Dhaka',
                    is10Hour: false,
                    distance: 50,
                    extraHours: 2,
                    rows: [{ category: 'sedan_economy', quantity: 1 }]
                });
            expect(eventRes.status).toBe(200);
            expect(eventRes.body.pricingSource).toBe('event_inside_dhaka_hourly');
            expect(eventRes.body.extraHourCharge).toBeGreaterThan(0);
            expect(eventRes.body.extraKmCharge).toBeGreaterThan(0);
            expect(eventRes.body.carFare).toBeGreaterThan(0);

            // Savar, Dhaka must classify as Outside Dhaka
            const savarRes = await request(app)
                .post('/api/pricing/calculate')
                .send({
                    service: 'event_wedding',
                    subType: 'wedding_guest',
                    pickupLocation: 'Gulshan 2, Dhaka',
                    dropoffLocation: 'Savar, Dhaka',
                    distance: 35,
                    rows: [{ category: 'sedan_economy', quantity: 1 }]
                });
            expect(savarRes.status).toBe(200);
            expect(savarRes.body.isInsideDhaka).toBe(false);
            expect(savarRes.body.pricingSource).toBe('intercity_outside_dhaka');
        });

        it('Groom Decoration Isolation: owner/driver/public NEVER see decorationCharge, customer & admin DO see it', async () => {
            // Create Outside-Dhaka Groom booking (no decoration initially)
            const createRes = await request(app)
                .post('/api/bookings')
                .set('Cookie', customerCookie)
                .send({
                    service: 'Event & Wedding - Wedding Groom Car',
                    serviceType: 'event_wedding',
                    subType: 'wedding_groom',
                    pickupLocation: 'Gulshan 2, Dhaka',
                    dropoffLocation: 'Chittagong',
                    distanceKm: 250,
                    price: '৳1',
                    dateTime: `2026-12-20-${Date.now()}`,
                    vehicleRows: [{ category: 'sedan_economy', quantity: 1 }],
                    approximateGuestCount: 150
                });
            expect(createRes.status).toBe(201);
            groomBookingId = createRes.body.id;
            // Server ignores client-supplied ৳1 price
            expect(createRes.body.booking.carFare).toBeGreaterThan(1000);

            // Admin assigns biz-001's approved seeded vehicle (veh-001) so owner has access
            const assignOwnerVeh = await request(app)
                .patch(`/api/bookings/${groomBookingId}/assign`)
                .set('Cookie', adminCookie)
                .send({ vehicleId: 'veh-001', driverId: 'drv-001' });
            expect(assignOwnerVeh.status).toBe(200);

            // Admin adds manual Decoration Charge of 2500 on car fare 13000
            const quoteRes = await request(app)
                .patch(`/api/bookings/${groomBookingId}/quote`)
                .set('Cookie', adminCookie)
                .send({ carFare: 13000, decorationCharge: 2500, decorationTier: 'premium' });
            expect(quoteRes.status).toBe(200);
            expect(quoteRes.body.booking.carFare).toBe(13000);
            expect(quoteRes.body.booking.decorationCharge).toBe(2500);
            expect(quoteRes.body.booking.customerTotalPrice).toBe(15500);
            expect(quoteRes.body.booking.advanceAmount).toBe(Math.round(13000 * 0.25) + 2500); // 5750
            expect(quoteRes.body.booking.driverBalance).toBe(9750);

            // Customer sees decoration + customerTotalPrice
            const custView = await request(app)
                .get(`/api/bookings/${groomBookingId}`)
                .set('Cookie', customerCookie);
            expect(custView.status).toBe(200);
            expect(custView.body.decorationCharge).toBe(2500);
            expect(custView.body.customerTotalPrice).toBe(15500);

            // Owner NEVER sees decorationCharge, decorationTier, or customerTotalPrice
            const ownerView = await request(app)
                .get(`/api/bookings/${groomBookingId}`)
                .set('Cookie', ownerCookie);
            expect(ownerView.status).toBe(200);
            expect(ownerView.body.decorationCharge).toBeUndefined();
            expect(ownerView.body.decorationTier).toBeUndefined();
            expect(ownerView.body.customerTotalPrice).toBeUndefined();
            expect(ownerView.body.price).toBe('৳13000');

            // Unauthenticated caller is blocked (401)
            const pubView = await request(app).get(`/api/bookings/${groomBookingId}`);
            expect(pubView.status).toBe(401);
        });

        it('Cross-Sell Guest booking links to Groom booking and Multi-Car booking creates assignment slots & confirms quote', async () => {
            const guestCreate = await request(app)
                .post('/api/bookings')
                .set('Cookie', customerCookie)
                .send({
                    service: 'Event & Wedding - Wedding Guest Car',
                    serviceType: 'event_wedding',
                    subType: 'wedding_guest',
                    pickupLocation: 'Gulshan 2, Dhaka',
                    dropoffLocation: 'Banani, Dhaka',
                    dateTime: `2026-12-21-${Date.now()}`,
                    linkedBookingId: groomBookingId,
                    vehicleRows: [
                        { category: 'noah', quantity: 2 },
                        { category: 'hiace', quantity: 1 }
                    ],
                    approximateGuestCount: 28
                });
            expect(guestCreate.status).toBe(201);
            multiCarBookingId = guestCreate.body.id;
            expect(guestCreate.body.booking.quoteStatus).toBe('awaiting_quote');
            expect(guestCreate.body.booking.totalCars).toBe(3);
            expect(guestCreate.body.booking.linkedBookingId).toBe(groomBookingId);
            expect(Array.isArray(guestCreate.body.booking.assignments)).toBe(true);
            expect(guestCreate.body.booking.assignments.length).toBe(3);

            // Admin quotes total manual car fare
            const quoteRes = await request(app)
                .patch(`/api/bookings/${multiCarBookingId}/quote`)
                .set('Cookie', adminCookie)
                .send({ carFare: 24000 });
            expect(quoteRes.status).toBe(200);
            expect(quoteRes.body.booking.quoteStatus).toBe('quoted');

            // Customer confirms quote & pays advance
            const confirmRes = await request(app)
                .post(`/api/bookings/${multiCarBookingId}/confirm-quote`)
                .set('Cookie', customerCookie)
                .send({ paymentMethod: 'bKash' });
            expect(confirmRes.status).toBe(200);
            expect(confirmRes.body.booking.quoteStatus).toBe('confirmed');
            expect(confirmRes.body.booking.status).toBe('Confirmed');
        });
    });

    describe('3. 3-Case Staff Fleet Registration (No OTP), Approval & Driver Swap Rules', () => {
        let case1VehId;
        let case1DrvId;
        let case3OrgId;
        let case3VehId;
        let case3RegDriverId;
        let case3AltDriverId;
        let otherCase1DrvId;

        it('Case 1 (Owner=Driver): Registers without OTP as pending, blocks unapproved assignment, allows category override on approval, and locks driver swap', async () => {
            const regRes = await request(app)
                .post('/api/fleet-registry/staff-register')
                .set('Cookie', adminCookie)
                .send({
                    registrationCase: 'case_1',
                    serviceDomain: 'car',
                    owner: {
                        name: 'Case1 OwnerDriver',
                        phone: `01710${Math.floor(100000 + Math.random() * 899999)}`,
                        permanentAddress: 'Comilla',
                        presentAddress: 'Uttara, Dhaka',
                        nidNumber: '1990123456789',
                        licenseNumber: 'DL-C1-9981',
                        licenseExpiry: '2029-12-31',
                        emergencyPhone: '01810000001',
                        payoutMethod: 'bKash',
                        payoutDetails: { number: '01710000001' }
                    },
                    vehicle: {
                        name: 'Toyota Premio Case1',
                        category: 'Sedan Standard',
                        model: 'Premio G Superior',
                        year: '2020',
                        color: 'Pearl White',
                        seats: 4,
                        registration: 'DM-GA-21-9001',
                        baseRate: 2200
                    }
                });
            expect(regRes.status).toBe(201);
            case1VehId = regRes.body.vehicles[0].id;
            case1DrvId = regRes.body.drivers[0].id;
            expect(regRes.body.vehicles[0].approvalStatus).toBe('pending');

            // Create a second Case 1 driver to test swap rejection
            const reg2Res = await request(app)
                .post('/api/fleet-registry/staff-register')
                .set('Cookie', adminCookie)
                .send({
                    registrationCase: 'case_1',
                    serviceDomain: 'car',
                    owner: {
                        name: 'Other Solo Driver',
                        phone: `01711${Math.floor(100000 + Math.random() * 899999)}`,
                        licenseNumber: 'DL-OTH-1122',
                        emergencyPhone: '01810000002'
                    },
                    vehicle: {
                        name: 'Toyota Axio Case1',
                        category: 'Sedan Economy',
                        registration: 'DM-GA-11-9002'
                    }
                });
            otherCase1DrvId = reg2Res.body.drivers[0].id;

            // Create a pending booking to test assignment
            const bkRes = await request(app)
                .post('/api/bookings')
                .set('Cookie', customerCookie)
                .send({
                    service: 'Hourly Rental',
                    serviceType: 'hourly',
                    pickupLocation: 'Uttara, Dhaka',
                    dateTime: `2026-12-25-${Date.now()}`
                });
            const bkId = bkRes.body.id;

            // Unapproved vehicle MUST fail assignment
            const failUnapproved = await request(app)
                .patch(`/api/bookings/${bkId}/assign`)
                .set('Cookie', adminCookie)
                .send({ vehicleId: case1VehId, driverId: case1DrvId });
            expect(failUnapproved.status).toBe(400);

            // Admin approves vehicle & overrides car category to 'Sedan Premium'
            const approveVeh = await request(app)
                .patch(`/api/fleet-registry/vehicles/${case1VehId}/approve`)
                .set('Cookie', adminCookie)
                .send({ approvalStatus: 'approved', category: 'Sedan Premium' });
            expect(approveVeh.status).toBe(200);
            expect(approveVeh.body.vehicle.approvalStatus).toBe('approved');
            expect(approveVeh.body.vehicle.category).toBe('Sedan Premium');

            // Approve driver
            const approveDrv = await request(app)
                .patch(`/api/fleet-registry/drivers/${case1DrvId}/approve`)
                .set('Cookie', adminCookie)
                .send({ approvalStatus: 'approved' });
            expect(approveDrv.status).toBe(200);

            // Eligible drivers for Case 1 -> canSwap: false
            const eligRes = await request(app)
                .get(`/api/fleet-registry/vehicles/${case1VehId}/eligible-drivers`)
                .set('Cookie', adminCookie);
            expect(eligRes.status).toBe(200);
            expect(eligRes.body.canSwap).toBe(false);

            // Assigning Case 1 vehicle with DIFFERENT driver MUST fail (400)
            const failWrongDrv = await request(app)
                .patch(`/api/bookings/${bkId}/assign`)
                .set('Cookie', adminCookie)
                .send({ vehicleId: case1VehId, driverId: otherCase1DrvId });
            expect(failWrongDrv.status).toBe(400);

            // Assigning Case 1 vehicle with its own owner-driver succeeds
            const okAssign = await request(app)
                .patch(`/api/bookings/${bkId}/assign`)
                .set('Cookie', adminCookie)
                .send({ vehicleId: case1VehId, driverId: case1DrvId });
            expect(okAssign.status).toBe(200);
            expect(okAssign.body.booking.isReplacementDriver).toBe(0);

            // Swapping driver on Case 1 booking MUST fail
            const failSwap = await request(app)
                .patch(`/api/bookings/${bkId}/swap-driver`)
                .set('Cookie', adminCookie)
                .send({ driverId: otherCase1DrvId });
            expect(failSwap.status).toBe(400);
        });

        it('Case 3 (Organization Ambulance & Fleet): Lists org vehicles/drivers, allows same-org Replacement Driver swap, blocks cross-org swap', async () => {
            const reg3Res = await request(app)
                .post('/api/fleet-registry/staff-register')
                .set('Cookie', adminCookie)
                .send({
                    registrationCase: 'case_3',
                    serviceDomain: 'ambulance',
                    organization: {
                        name: 'LifeLine Emergency Ambulance Ltd',
                        address: 'Panthapath, Dhaka',
                        ownerName: 'Md. Tareq Aziz',
                        phone: `01712${Math.floor(100000 + Math.random() * 899999)}`,
                        altPhone: '01812000099',
                        tradeLicenseNumber: 'TRAD-AMB-2026-01',
                        tradeLicenseExpiry: '2028-06-30',
                        ownerNidNumber: '1980123456789',
                        payoutMethod: 'Bank Transfer',
                        payoutDetails: { bankName: 'DBBL', accountNumber: '101.101.9988' }
                    },
                    drivers: [
                        {
                            name: 'Org Regular Driver',
                            phone: `01713${Math.floor(100000 + Math.random() * 899999)}`,
                            licenseNumber: 'DL-ORG-01',
                            licenseExpiry: '2029-01-01',
                            emergencyPhone: '01911000001'
                        },
                        {
                            name: 'Org Standby Driver',
                            phone: `01714${Math.floor(100000 + Math.random() * 899999)}`,
                            licenseNumber: 'DL-ORG-02',
                            licenseExpiry: '2029-01-01',
                            emergencyPhone: '01911000002'
                        }
                    ],
                    vehicles: [
                        {
                            name: 'HiAce ICU Ambulance #1',
                            category: 'icu_oxygen_ambulance',
                            vehicleType: 'ambulance',
                            registration: 'DM-CHA-71-4401',
                            seats: 4,
                            equipmentChecklist: ['Oxygen Cylinder', 'Stretcher', 'AC', 'Ventilator'],
                            primaryDriverIndex: 0
                        }
                    ]
                });
            expect(reg3Res.status).toBe(201);
            case3OrgId = reg3Res.body.organization.id;
            case3VehId = reg3Res.body.vehicles[0].id;
            case3RegDriverId = reg3Res.body.drivers[0].id;
            case3AltDriverId = reg3Res.body.drivers[1].id;

            // Organization Detail returns all org vehicles & drivers
            const orgDetail = await request(app)
                .get(`/api/fleet-registry/organizations/${case3OrgId}`)
                .set('Cookie', adminCookie);
            expect(orgDetail.status).toBe(200);
            expect(orgDetail.body.vehicles.length).toBe(1);
            expect(orgDetail.body.drivers.length).toBe(2);

            // Approve org vehicle and both drivers
            await request(app)
                .patch(`/api/fleet-registry/vehicles/${case3VehId}/approve`)
                .set('Cookie', adminCookie)
                .send({ approvalStatus: 'approved' });
            await request(app)
                .patch(`/api/fleet-registry/drivers/${case3RegDriverId}/approve`)
                .set('Cookie', adminCookie)
                .send({ approvalStatus: 'approved' });
            await request(app)
                .patch(`/api/fleet-registry/drivers/${case3AltDriverId}/approve`)
                .set('Cookie', adminCookie)
                .send({ approvalStatus: 'approved' });
            await request(app)
                .patch(`/api/fleet-registry/drivers/${otherCase1DrvId}/approve`)
                .set('Cookie', adminCookie)
                .send({ approvalStatus: 'approved' });

            // Create Ambulance booking
            const ambBook = await request(app)
                .post('/api/bookings')
                .set('Cookie', customerCookie)
                .send({
                    service: 'Ambulance Service - icu_oxygen_ambulance',
                    serviceType: 'ambulance',
                    ambulanceCategoryId: 'icu_oxygen_ambulance',
                    pickupLocation: 'Dhanmondi, Dhaka',
                    dropoffLocation: 'Evercare Hospital, Bashundhara',
                    distanceKm: 15,
                    dateTime: `2026-12-26-${Date.now()}`
                });
            expect(ambBook.status).toBe(201);
            const ambBkId = ambBook.body.id;

            // Assign regular driver -> isReplacementDriver = 0
            const assignReg = await request(app)
                .patch(`/api/bookings/${ambBkId}/assign`)
                .set('Cookie', adminCookie)
                .send({ vehicleId: case3VehId, driverId: case3RegDriverId });
            expect(assignReg.status).toBe(200);
            expect(assignReg.body.booking.isReplacementDriver).toBe(0);

            // Cross-org swap MUST fail (403/400)
            const crossOrgSwap = await request(app)
                .patch(`/api/bookings/${ambBkId}/swap-driver`)
                .set('Cookie', adminCookie)
                .send({ driverId: otherCase1DrvId });
            expect([400, 403]).toContain(crossOrgSwap.status);

            // Same-org swap succeeds and marks isReplacementDriver = 1
            const sameOrgSwap = await request(app)
                .patch(`/api/bookings/${ambBkId}/swap-driver`)
                .set('Cookie', adminCookie)
                .send({ driverId: case3AltDriverId });
            expect(sameOrgSwap.status).toBe(200);
            expect(sameOrgSwap.body.booking.isReplacementDriver).toBe(1);
            expect(sameOrgSwap.body.booking.driverId).toBe(case3AltDriverId);
            expect(sameOrgSwap.body.booking.vehicleRegistration).toBe('DM-CHA-71-4401');
            expect(Array.isArray(sameOrgSwap.body.booking.vehicleEquipment)).toBe(true);
            expect(sameOrgSwap.body.booking.vehicleEquipment).toContain('Oxygen Cylinder');
        });

        it('Security Hardening: blocks mass-assignment on status, negative distance, unauth SMS/notifications, and pending inventory leak', async () => {
            // 1. Unauthenticated / non-admin SMS & notifications blocked
            const smsUnauth = await request(app).get('/api/sms/logs');
            expect(smsUnauth.status).toBe(401);
            const smsCust = await request(app).get('/api/sms/logs').set('Cookie', customerCookie);
            expect(smsCust.status).toBe(403);
            const notifUnauth = await request(app).get('/api/notifications');
            expect(notifUnauth.status).toBe(401);

            // 2. Negative distance rejected on POST /api/bookings
            const negDist = await request(app)
                .post('/api/bookings')
                .set('Cookie', customerCookie)
                .send({
                    service: 'Ambulance Service',
                    serviceType: 'ambulance',
                    ambulanceCategoryId: 'general_ambulance',
                    distanceKm: -50,
                    pickupLocation: 'Gulshan 2',
                    dropoffLocation: 'Uttara'
                });
            expect(negDist.status).toBe(400);

            // 3. Mass-assignment / customer Confirm bypass blocked on PATCH /status
            const custBook = await request(app)
                .post('/api/bookings')
                .set('Cookie', customerCookie)
                .send({
                    service: 'Hourly Rental',
                    serviceType: 'hourly',
                    pickupLocation: 'Gulshan 2',
                    dateTime: `2026-12-28-${Date.now()}`
                });
            const custBkId = custBook.body.id;

            const tamperStatus = await request(app)
                .patch(`/api/bookings/${custBkId}/status`)
                .set('Cookie', customerCookie)
                .send({ status: 'Confirmed', carFare: 1 });
            expect([400, 403]).toContain(tamperStatus.status);

            // 4. Pending registry vehicle hidden from non-admin GET /api/inventory/:id
            const pendReg = await request(app)
                .post('/api/fleet-registry/staff-register')
                .set('Cookie', adminCookie)
                .send({
                    registrationCase: 'case_1',
                    serviceDomain: 'car',
                    owner: {
                        name: 'Pending KYC Owner',
                        phone: `01719${Math.floor(100000 + Math.random() * 899999)}`,
                        nidNumber: '1999999999999',
                        licenseNumber: 'DL-PEND-1',
                        payoutMethod: 'bKash'
                    },
                    vehicle: {
                        name: 'Hidden Pending Car',
                        category: 'Sedan Standard',
                        registration: 'DM-GA-99-0001'
                    }
                });
            expect(pendReg.status).toBe(201);
            const pendingVehId = pendReg.body.vehicles[0].id;

            const pubPendGet = await request(app).get(`/api/inventory/${pendingVehId}`);
            expect(pubPendGet.status).toBe(404);
        });

        it('Partner Public Registration & Owner Add Vehicle: creates pending 3-case records with full docs/photos and supports Admin inspection dossier', async () => {
            const uniquePhone = `01718${Math.floor(100000 + Math.random() * 899999)}`;
            const pubReg = await request(app)
                .post('/api/fleet-registry/register')
                .send({
                    registrationCase: 'case_2',
                    serviceDomain: 'car',
                    password: 'partnerPass123',
                    owner: {
                        name: 'Partner Case2 Owner',
                        phone: uniquePhone,
                        permanentAddress: 'Sylhet',
                        presentAddress: 'Banani, Dhaka',
                        nidNumber: '1985123456789',
                        tinNumber: 'TIN-889900',
                        payoutMethod: 'Nagad',
                        payoutDetails: { number: uniquePhone }
                    },
                    driver: {
                        name: 'Case2 Dedicated Driver',
                        phone: `01818${Math.floor(100000 + Math.random() * 899999)}`,
                        licenseNumber: 'DL-C2-7788',
                        licenseExpiry: '2029-10-10',
                        emergencyPhone: '01918000001'
                    },
                    vehicle: {
                        name: 'Toyota Allion Case2',
                        category: 'Sedan Standard',
                        model: 'Allion A15',
                        year: '2021',
                        color: 'Silver',
                        seats: 4,
                        registration: 'DM-GA-31-7788',
                        photos: ['front.jpg', 'side.jpg', 'inside.jpg', 'back.jpg'],
                        documents: {
                            blueBook: { expiry: '2028-01-01', photo: 'bb.jpg' },
                            taxToken: { expiry: '2027-06-01', photo: 'tt.jpg' },
                            fitness: { expiry: '2027-09-01', photo: 'fit.jpg' },
                            insurance: { expiry: '2027-12-01', photo: 'ins.jpg' }
                        }
                    }
                });
            expect(pubReg.status).toBe(201);
            expect(pubReg.body.vehicles[0].approvalStatus).toBe('pending');
            const newPartnerCookies = pubReg.headers['set-cookie'];
            expect(newPartnerCookies).toBeDefined();
            const vehId = pubReg.body.vehicles[0].id;

            // Admin inspects full dossier (photos, 4 docs with expiry, owner TIN, driver)
            const adminInspect = await request(app)
                .get(`/api/fleet-registry/vehicles/${vehId}`)
                .set('Cookie', adminCookie);
            expect(adminInspect.status).toBe(200);
            expect(adminInspect.body.vehicle.photos.length).toBe(4);
            expect(adminInspect.body.vehicle.documents.blueBook.expiry).toBe('2028-01-01');
            expect(adminInspect.body.vehicle.ownerTin).toBe('TIN-889900');
            expect(adminInspect.body.primaryDriver.licenseNumber).toBe('DL-C2-7788');

            // Owner adds a second car via /owner-add-vehicle -> enters pending review
            const ownerAdd = await request(app)
                .post('/api/fleet-registry/owner-add-vehicle')
                .set('Cookie', newPartnerCookies)
                .send({
                    name: 'Toyota Noah Partner Add',
                    category: 'Noah',
                    vehicleType: 'car',
                    registration: 'DM-CHA-51-2233',
                    model: 'Noah X',
                    year: '2022',
                    color: 'Black',
                    seats: 7,
                    photos: ['f.jpg', 's.jpg', 'i.jpg', 'b.jpg'],
                    documents: {
                        blueBook: { expiry: '2028-05-01' },
                        taxToken: { expiry: '2027-05-01' },
                        fitness: { expiry: '2027-05-01' },
                        insurance: { expiry: '2027-05-01' }
                    }
                });
            expect(ownerAdd.status).toBe(201);
            expect(ownerAdd.body.vehicle.approvalStatus).toBe('pending');
        });
    });

    describe('4. Frontend Cross-File DOM & Script Contract Verification', () => {
        it('admin-panel.html contains all target pricing & staff registration DOM IDs referenced by js/admin-pricing.js', () => {
            const adminHtml = fs.readFileSync(path.resolve(__dirname, '../admin-panel.html'), 'utf8');
            const $ = cheerio.load(adminHtml);
            const requiredIds = [
                'pricing-ambulance', 'pricing-event-wedding',
                'tb-ambulance', 'tb-ambulance-globals',
                'amb-new-name', 'amb-new-base', 'amb-new-perkm', 'amb-new-active',
                'tb-ew-globals', 'tb-ew-groom', 'tb-ew-guest', 'tb-ew-event',
                'slide-staff-fleet-reg', 'slide-org-detail'
            ];
            requiredIds.forEach(id => {
                expect($(`#${id}`).length).toBe(1);
            });
        });

        it('owner-panel.html has zero references to decorationCharge or decorationTier', () => {
            const ownerHtml = fs.readFileSync(path.resolve(__dirname, '../owner-panel.html'), 'utf8');
            expect(ownerHtml).not.toMatch(/decorationCharge|decorationTier/);
        });

        it('All modified JS files and HTML inline scripts parse cleanly with zero syntax errors', () => {
            const htmlFiles = ['index.html', 'checkout.html', 'customer-panel.html', 'admin-panel.html', 'owner-panel.html', 'owner-register.html', 'driver-register.html', 'invoice.html'];
            htmlFiles.forEach(f => {
                const html = fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8');
                let idx = 0;
                for (const m of html.matchAll(/<script(\s+[^>]*)?>([\s\S]*?)<\/script>/gi)) {
                    const attrs = m[1] || '';
                    const body = m[2] || '';
                    if (!/\bsrc\s*=/i.test(attrs) && body.trim()) {
                        new vm.Script(body, { filename: `${f}:script#${++idx}` });
                    }
                }
                expect(idx).toBeGreaterThan(0);
            });
        });
    });
});
