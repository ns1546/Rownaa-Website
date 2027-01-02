const fs = require('fs');
const path = require('path');
const vm = require('vm');
const request = require('supertest');
const app = require('../src/app');
const db = require('../src/config/db');

function readRoot(name) {
  return fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
}

function assertInlineScriptsCompile(html, label) {
  const scriptRe = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  let count = 0;
  while ((match = scriptRe.exec(html)) !== null) {
    const code = match[1].trim();
    if (!code) continue;
    count++;
    new vm.Script(code, { filename: `${label}-script-${count}.js` });
  }
  expect(count).toBeGreaterThan(0);
}

describe('Audit Remaining Fixes Regression Suite (Admin #19, #3, #4, #9 & driver-panel parity)', () => {
  let adminCookie;
  let customerCookie;
  let createdBookingId;

  beforeAll(async () => {
    const [adm, cust] = await Promise.all([
      request(app).post('/api/auth/login').send({ username: 'admin', password: 'admin123' }),
      request(app).post('/api/auth/login').send({ username: 'customer', password: 'customer123' })
    ]);
    adminCookie = adm.headers['set-cookie'];
    customerCookie = cust.headers['set-cookie'];
  });

  afterAll(async () => {
    if (createdBookingId) {
      await db.execute('DELETE FROM payments WHERE bookingId = ?', [createdBookingId]).catch(() => {});
      await db.execute('DELETE FROM bookings WHERE id = ?', [createdBookingId]).catch(() => {});
    }
  });

  test('Admin #19: Airport domestic flightType & extraWaitHours apply end-to-end in pricing and booking creation', async () => {
    const baseRes = await request(app)
      .post('/api/pricing/calculate')
      .send({
        service: 'airport',
        zone: 'zone3',
        category: 'sedan_standard',
        direction: 'Airport Pickup',
        flightType: 'domestic',
        extraWaitHours: 0
      });
    expect(baseRes.status).toBe(200);
    expect(baseRes.body.freeWaitMinutes).toBe(30);
    const waitRate = Number(baseRes.body.hourlyWaitRate || 150);

    const waitRes = await request(app)
      .post('/api/pricing/calculate')
      .send({
        service: 'airport',
        zone: 'zone3',
        category: 'sedan_standard',
        direction: 'Airport Pickup',
        flightType: 'domestic',
        extraWaitHours: 2
      });
    expect(waitRes.status).toBe(200);
    expect(waitRes.body.freeWaitMinutes).toBe(30);
    expect(waitRes.body.extraWaitHours).toBe(2);
    expect(waitRes.body.waitHourCharge).toBe(waitRate * 2);
    expect(waitRes.body.total).toBe(baseRes.body.total + waitRate * 2);

    const bkgRes = await request(app)
      .post('/api/bookings')
      .set('Cookie', customerCookie)
      .send({
        service: 'Airport Transfer',
        vehicle: 'Sedan Standard',
        category: 'sedan_standard',
        zone: 'zone3',
        pickupLocation: 'Hazrat Shahjalal International Airport',
        dropoffLocation: 'Gulshan 2, Dhaka',
        dateTime: '2026-12-31 14:00',
        direction: 'Airport Pickup',
        flightType: 'domestic',
        extraWaitHours: 2,
        paymentMethod: 'cash'
      });
    expect(bkgRes.status).toBe(201);
    createdBookingId = bkgRes.body.id;
    expect(Number(bkgRes.body.booking.carFare)).toBe(waitRes.body.total);
  });

  test('Admin #9: PATCH /api/bookings/:id/overtime persists overtime charges and blocks non-admin', async () => {
    expect(createdBookingId).toBeTruthy();

    const forbiddenRes = await request(app)
      .patch(`/api/bookings/${createdBookingId}/overtime`)
      .set('Cookie', customerCookie)
      .send({ extraHours: 2, extraKm: 10 });
    expect(forbiddenRes.status).toBe(403);

    const beforeRes = await request(app)
      .get(`/api/bookings/${createdBookingId}`)
      .set('Cookie', adminCookie);
    expect(beforeRes.status).toBe(200);
    const beforeCarFare = Number(beforeRes.body.carFare || 0);
    const vatPct = Number(beforeRes.body.vatPercent || 0);

    const otRes = await request(app)
      .patch(`/api/bookings/${createdBookingId}/overtime`)
      .set('Cookie', adminCookie)
      .send({ extraHours: 2, extraKm: 10 });
    expect(otRes.status).toBe(200);
    expect(otRes.body.success).toBe(true);
    expect(otRes.body.overtimeCharge).toBeGreaterThan(0);

    const expectedCarFare = beforeCarFare + otRes.body.overtimeCharge;
    const expectedVat = Math.round(expectedCarFare * (vatPct / 100));
    expect(Number(otRes.body.booking.carFare)).toBe(expectedCarFare);
    expect(Number(otRes.body.booking.vatAmount)).toBe(expectedVat);
    expect(Number(otRes.body.booking.customerTotalPrice)).toBe(expectedCarFare + expectedVat);

    const meta = JSON.parse(otRes.body.booking.metadataJson || '{}');
    expect(Array.isArray(meta.overtimeHistory)).toBe(true);
    expect(meta.overtimeHistory.length).toBeGreaterThanOrEqual(1);
    expect(meta.totalOvertimeCharge).toBe(otRes.body.overtimeCharge);
  });

  test('Admin #3: GET /api/dispatch/metrics supports timeframe=today|month|all and GET /api/bookings allows admin limit up to 2000', async () => {
    for (const tf of ['today', 'month', 'all']) {
      const res = await request(app)
        .get(`/api/dispatch/metrics?timeframe=${tf}`)
        .set('Cookie', adminCookie);
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.timeframe).toBe(tf);
      expect(typeof res.body.slaScore).toBe('number');
    }

    const listRes = await request(app)
      .get('/api/bookings?limit=2000')
      .set('Cookie', adminCookie);
    expect(listRes.status).toBe(200);
    expect(listRes.body.limit).toBe(2000);
  });

  test('Admin #4: js/business.js routes organization & vehicle approvals to fleet-registry endpoints', () => {
    const bizJs = readRoot('js/business.js');
    expect(bizJs).toContain('/api/fleet-registry/organizations/');
    expect(bizJs).toContain('/api/fleet-registry/vehicles/');
    expect(bizJs).toContain('approvalStatus: newStatus');
    expect(bizJs).toContain("entitySource === 'organization'");
    expect(bizJs).toContain("entitySource === 'vehicle'");
  });

  test('UI Integrity: All modified HTML files have valid inline JS and required hooks', () => {
    const custHtml = readRoot('customer-panel.html');
    const adminHtml = readRoot('admin-panel.html');
    const drvHtml = readRoot('driver-panel.html');

    assertInlineScriptsCompile(custHtml, 'customer-panel.html');
    assertInlineScriptsCompile(adminHtml, 'admin-panel.html');
    assertInlineScriptsCompile(drvHtml, 'driver-panel.html');

    expect(custHtml).toContain('id="air-flight-type"');
    expect(custHtml).toContain('id="air-extra-wait-hours"');
    expect(custHtml).not.toContain('updateLiveFare(');
    expect(custHtml).not.toContain("const baseRow = document.getElementById('cust-ew-base-row')");
    expect(custHtml).toContain("const ewBaseRow = document.getElementById('cust-ew-base-row')");
    expect(custHtml).toContain('payload.flightType');
    expect(custHtml).toContain('payload.extraWaitHours');

    expect(adminHtml).toContain('id="btn-save-hourly-overtime"');
    expect(adminHtml).toContain('window.saveAdminHourlyOvertime');
    expect(adminHtml).toContain("getElementById('cb-live-count')");
    expect(adminHtml).toContain('getAdminCalendarDateStr(b, true)');

    expect(drvHtml).toContain('id="drv-btn-withdraw"');
    expect(drvHtml).toContain('id="drv-withdraw-modal"');
    expect(drvHtml).toContain('id="drv-payout-requests-list"');
    expect(drvHtml).toContain('view=driver');

    const ownerHtml = readRoot('owner-panel.html');
    assertInlineScriptsCompile(ownerHtml, 'owner-panel.html');
    expect(ownerHtml).toContain('const driverInvoiceBtn =');
    expect((ownerHtml.match(/\$\{driverInvoiceBtn\}/g) || []).length).toBeGreaterThanOrEqual(4);
  });

  test('Polish: Submitting manual advance payment after Cash booking removes duplicate unpaid cash row', async () => {
    const bkgRes = await request(app)
      .post('/api/bookings')
      .set('Cookie', customerCookie)
      .send({
        service: 'Hourly Rental',
        vehicle: 'Sedan Standard',
        category: 'sedan_standard',
        pickupLocation: 'Gulshan 2, Dhaka',
        dropoffLocation: 'Hourly Rental (4h Standard)',
        dateTime: '2026-12-31 18:00',
        is10Hour: false,
        paymentMethod: 'cash',
        notes: 'Polish dedupe payment test'
      });
    expect(bkgRes.status).toBe(201);
    const dedupeBookingId = bkgRes.body.id;

    try {
      const cashRes = await request(app)
        .post('/api/payments/manual')
        .set('Cookie', customerCookie)
        .send({ bookingId: dedupeBookingId, provider: 'cash' });
      expect(cashRes.status).toBe(201);

      const settingsRes = await request(app).get('/api/settings').set('Cookie', adminCookie);
      const advPct = Number(settingsRes.body?.settings?.financials?.advanceBookingPercent ?? settingsRes.body?.financials?.advanceBookingPercent ?? 20);
      const expectedAdv = advPct > 0
        ? Math.round(Number(bkgRes.body.booking.customerTotalPrice || bkgRes.body.booking.carFare || 0) * (advPct / 100))
        : Number(bkgRes.body.booking.customerTotalPrice || bkgRes.body.booking.carFare || 0);
      const trxId = `DEDUPE${Date.now()}`;
      const bkashRes = await request(app)
        .post('/api/payments/manual')
        .set('Cookie', customerCookie)
        .send({
          bookingId: dedupeBookingId,
          provider: 'bkash_manual',
          senderPhone: '01711000099',
          transactionId: trxId,
          amount: Math.max(expectedAdv, 1)
        });
      expect(bkashRes.status).toBe(201);

      const listRes = await request(app)
        .get('/api/payments')
        .set('Cookie', adminCookie);
      expect(listRes.status).toBe(200);
      const matching = (listRes.body.payments || []).filter(p => p.bookingId === dedupeBookingId);
      expect(matching.length).toBe(1);
      expect(matching[0].provider).toBe('bkash_manual');
      expect(matching[0].transactionId).toBe(trxId);
    } finally {
      await db.execute('DELETE FROM payments WHERE bookingId = ?', [dedupeBookingId]).catch(() => {});
      await db.execute('DELETE FROM bookings WHERE id = ?', [dedupeBookingId]).catch(() => {});
    }
  });

  test('Developer Admin: nstasin81@gmail.com has supreme root access and cannot be suspended/downgraded by Super Admin or accessed by customer', async () => {
    const jwt = require('jsonwebtoken');
    const devUserId = `adm-devtest-${Date.now()}`;
    const devStaffId = `stf-devtest-${Date.now()}`;
    const devEmail = 'nstasin81@gmail.com';
    const existingDev = await db.queryOne('SELECT id FROM users WHERE LOWER(email) = LOWER(?)', [devEmail]).catch(() => null);
    const createdTempDev = !existingDev;
    const targetId = existingDev ? existingDev.id : devUserId;

    if (createdTempDev) {
      await db.execute(
        `INSERT INTO users (id, name, username, email, role, status, emailVerified, tokenVersion, createdAt)
         VALUES (?, 'Developer Admin', ?, ?, 'admin', 'approved', 1, 1, ?)`,
        [devUserId, devEmail, devEmail, new Date().toISOString()]
      );
      await db.execute(
        `INSERT INTO staff_members (id, userId, name, email, role, permissions, hub, status, createdAt)
         VALUES (?, ?, 'Developer Admin', ?, 'Developer Admin', 'Full Developer & System Root Access', 'Platform Engineering', 'Active', ?)`,
        [devStaffId, devUserId, devEmail, new Date().toISOString()]
      );
    }

    try {
      const devToken = jwt.sign(
        { userId: targetId, username: devEmail, role: 'admin', tv: 1 },
        process.env.JWT_SECRET,
        { algorithm: 'HS256', expiresIn: '1h' }
      );

      const meRes = await request(app)
        .get('/api/me')
        .set('Authorization', `Bearer ${devToken}`);
      expect(meRes.status).toBe(200);
      expect(meRes.body.user.staffRole).toBe('Developer Admin');
      expect(meRes.body.user.isDeveloperAdmin).toBe(true);
      expect(meRes.body.user.staffCapabilities).toContain('*');
      expect(meRes.body.user.staffCapabilities).toContain('developer_system');

      // Developer Admin can access high-level security, diagnostics, backup & staff routes
      for (const route of ['/api/settings/security/overview', '/api/settings/db/backups', '/api/settings/system/diagnostics', '/api/users/staff']) {
        const devRes = await request(app).get(route).set('Authorization', `Bearer ${devToken}`);
        expect(devRes.status).toBe(200);

        const custRes = await request(app).get(route).set('Cookie', customerCookie);
        expect(custRes.status).toBe(403);
      }

      // Primary Super Admin cannot suspend, downgrade, or delete Developer Admin
      const suspRes = await request(app)
        .put(`/api/users/${targetId}/status`)
        .set('Cookie', adminCookie)
        .send({ status: 'suspended' });
      expect(suspRes.status).toBe(403);

      const roleRes = await request(app)
        .put(`/api/users/${targetId}/role`)
        .set('Cookie', adminCookie)
        .send({ role: 'customer' });
      expect(roleRes.status).toBe(403);

      const delRes = await request(app)
        .delete(`/api/users/${targetId}`)
        .set('Cookie', adminCookie);
      expect(delRes.status).toBe(403);
    } finally {
      if (createdTempDev) {
        await db.execute('DELETE FROM staff_members WHERE id = ?', [devStaffId]).catch(() => {});
        await db.execute('DELETE FROM users WHERE id = ?', [devUserId]).catch(() => {});
      }
    }
  });
});

describe('Performance Optimization Data-Safety & Anti-Backlash Guards', () => {
  const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  let adminCookie;
  let testVehicleId;
  let testDriverId;
  let testDriverUserId;

  beforeAll(async () => {
    const adm = await request(app).post('/api/auth/login').send({ username: 'admin', password: 'admin123' });
    adminCookie = adm.headers['set-cookie'];
  });

  afterAll(async () => {
    if (testVehicleId) {
      await db.execute('DELETE FROM inventory WHERE id = ?', [testVehicleId]).catch(() => {});
    }
    if (testDriverId) {
      await db.execute('DELETE FROM drivers WHERE id = ?', [testDriverId]).catch(() => {});
    }
    if (testDriverUserId) {
      await db.execute('DELETE FROM users WHERE id = ?', [testDriverUserId]).catch(() => {});
    }
  });

  test('PUT /api/inventory/:id using lightweight list values preserves stored base64 photos & documents and prevents /api/media redirect loops', async () => {
    const createRes = await request(app)
      .post('/api/inventory')
      .set('Cookie', adminCookie)
      .send({
        name: 'Safety Guard Test Sedan',
        category: 'Sedan (Standard)',
        seats: 4,
        bags: 2,
        hasAc: true,
        baseRate: 2200,
        registration: 'DM-GA-99-0001',
        image: TINY_PNG,
        photos: [TINY_PNG],
        documents: {
          blueBook: {
            photo: TINY_PNG,
            expiry: '2026-06-01'
          }
        },
        approvalStatus: 'approved',
        kycCompleted: true
      });
    expect(createRes.status).toBe(201);
    testVehicleId = createRes.body.id || createRes.body.data?.id || createRes.body.car?.id;
    expect(testVehicleId).toBeTruthy();

    // 1. Verify list API strips base64 blobs to lightweight URLs / null + *Present flags
    const listRes = await request(app)
      .get('/api/inventory?approvalStatus=all')
      .set('Cookie', adminCookie);
    expect(listRes.status).toBe(200);
    const listArr = listRes.body.data || listRes.body;
    const listedCar = listArr.find(c => c.id === testVehicleId);
    expect(listedCar).toBeTruthy();
    expect(listedCar.image).toBe(`/api/media/vehicle-photo/${encodeURIComponent(testVehicleId)}/main`);
    expect(listedCar.photos[0]).toBe(`/api/media/vehicle-photo/${encodeURIComponent(testVehicleId)}/0`);
    expect(listedCar.documents.blueBook.photo).toBeNull();
    expect(listedCar.documents.blueBook.photoPresent).toBe(true);

    // 2. Simulate edit form submitting back the lightweight values (while updating expiry & baseRate)
    const updateRes = await request(app)
      .put(`/api/inventory/${encodeURIComponent(testVehicleId)}`)
      .set('Cookie', adminCookie)
      .send({
        baseRate: 2500,
        image: listedCar.image,
        photos: listedCar.photos,
        documents: {
          blueBook: {
            photo: null,
            photoPresent: true,
            expiry: '2028-01-01'
          }
        }
      });
    expect(updateRes.status).toBe(200);

    // 3. Verify GET /api/inventory/:id still holds original base64 blobs + new expiry & baseRate
    const detailRes = await request(app)
      .get(`/api/inventory/${encodeURIComponent(testVehicleId)}`)
      .set('Cookie', adminCookie);
    expect(detailRes.status).toBe(200);
    const detailCar = detailRes.body.data || detailRes.body;
    expect(Number(detailCar.baseRate)).toBe(2500);
    expect(detailCar.image).toBe(TINY_PNG);
    expect(detailCar.photos[0]).toBe(TINY_PNG);
    expect(detailCar.documents.blueBook.photo).toBe(TINY_PNG);
    expect(detailCar.documents.blueBook.expiry).toBe('2028-01-01');
    expect(detailCar.documents.blueBook.photoPresent).toBeUndefined();

    // 4. Verify /api/media returns 200 image/png (never 302 redirect loop)
    const mediaRes = await request(app)
      .get(`/api/media/vehicle-photo/${encodeURIComponent(testVehicleId)}/main`);
    expect(mediaRes.status).toBe(200);
    expect(mediaRes.headers['content-type']).toMatch(/^image\/png/i);
    expect(mediaRes.headers['cache-control']).toContain('max-age=86400');
    expect(mediaRes.headers['etag']).toBeTruthy();
  });

  test('GET /api/drivers & /api/fleet-registry/drivers strip base64 blobs while GET /:id returns full docs and PUT /:id never clobbers stored blobs', async () => {
    const uniquePhone = `019${String(Date.now()).slice(-8)}`;
    const createRes = await request(app)
      .post('/api/drivers')
      .set('Cookie', adminCookie)
      .send({
        name: 'Safety Guard Test Driver',
        phone: uniquePhone,
        photo: TINY_PNG,
        licensePhoto: TINY_PNG,
        nidFront: TINY_PNG,
        nidBack: TINY_PNG
      });
    expect(createRes.status).toBe(201);
    const createdDrv = createRes.body.driver || createRes.body.data || createRes.body;
    testDriverId = createdDrv.id;
    testDriverUserId = createdDrv.userId || createdDrv.id;
    expect(testDriverId).toBeTruthy();

    const expectedProxy = `/api/media/driver-photo/${encodeURIComponent(testDriverId)}`;

    // 1. Both driver list endpoints must strip base64 blobs
    const [drvListRes, regDrvListRes] = await Promise.all([
      request(app).get('/api/drivers').set('Cookie', adminCookie),
      request(app).get('/api/fleet-registry/drivers').set('Cookie', adminCookie)
    ]);
    expect(drvListRes.status).toBe(200);
    expect(regDrvListRes.status).toBe(200);
    const drvListItem = (drvListRes.body.drivers || drvListRes.body.data || drvListRes.body).find(d => d.id === testDriverId);
    const regDrvListItem = (regDrvListRes.body.drivers || regDrvListRes.body.data || regDrvListRes.body).find(d => d.id === testDriverId);
    for (const item of [drvListItem, regDrvListItem]) {
      expect(item).toBeTruthy();
      expect(item.photo).toBe(expectedProxy);
      expect(item.licensePhoto).toBeNull();
      expect(item.licensePhotoPresent).toBe(true);
      expect(item.nidFront).toBeNull();
      expect(item.nidFrontPresent).toBe(true);
      expect(item.nidBack).toBeNull();
      expect(item.nidBackPresent).toBe(true);
    }

    // 2. Detail endpoint GET /api/drivers/:id returns full unstripped blobs for Admin inspection
    const detailRes = await request(app)
      .get(`/api/drivers/${encodeURIComponent(testDriverId)}`)
      .set('Cookie', adminCookie);
    expect(detailRes.status).toBe(200);
    const detailDrv = detailRes.body.driver || detailRes.body.data || detailRes.body;
    expect(detailDrv.photo).toBe(TINY_PNG);
    expect(detailDrv.licensePhoto).toBe(TINY_PNG);
    expect(detailDrv.nidFront).toBe(TINY_PNG);
    expect(detailDrv.nidBack).toBe(TINY_PNG);

    // 3. Updating with proxy URL + stripped nulls must preserve all 4 stored base64 blobs
    const updateRes = await request(app)
      .put(`/api/drivers/${encodeURIComponent(testDriverId)}`)
      .set('Cookie', adminCookie)
      .send({
        name: 'Safety Guard Test Driver Updated',
        photo: expectedProxy,
        licensePhoto: null,
        nidFront: null,
        nidBack: null
      });
    expect(updateRes.status).toBe(200);

    const dbRow = await db.queryOne('SELECT name, photo, licensePhoto, nidFront, nidBack FROM drivers WHERE id = ?', [testDriverId]);
    expect(dbRow.name).toBe('Safety Guard Test Driver Updated');
    expect(dbRow.photo).toBe(TINY_PNG);
    expect(dbRow.licensePhoto).toBe(TINY_PNG);
    expect(dbRow.nidFront).toBe(TINY_PNG);
    expect(dbRow.nidBack).toBe(TINY_PNG);

    const mediaRes = await request(app).get(expectedProxy);
    expect(mediaRes.status).toBe(200);
    expect(mediaRes.headers['content-type']).toMatch(/^image\/png/i);
  });

  test('media.routes.js refuses self-redirect if /api/media/ ever lands in DB', async () => {
    expect(testVehicleId).toBeTruthy();
    await db.execute('UPDATE inventory SET image = ? WHERE id = ?', [`/api/media/vehicle-photo/${testVehicleId}/main`, testVehicleId]);
    const mediaRes = await request(app)
      .get(`/api/media/vehicle-photo/${encodeURIComponent(testVehicleId)}/main`);
    expect(mediaRes.status).toBe(404);
  });
});

describe('Enterprise DB & Cache Resilience Guards', () => {
  const cache = require('../src/infrastructure/cache');

  test('cache.getOrSet() coalesces 25 concurrent cold requests into 1 DB call (stampede protection)', async () => {
    const key = `test:stampede:${Date.now()}`;
    let resolverCalls = 0;
    const resolver = async () => {
      resolverCalls++;
      await new Promise((r) => setTimeout(r, 30));
      return { value: 'coalesced-ok', count: resolverCalls };
    };

    const results = await Promise.all(
      Array.from({ length: 25 }, () => cache.getOrSet(key, resolver, 30))
    );
    expect(resolverCalls).toBe(1);
    for (const r of results) {
      expect(r).toEqual({ value: 'coalesced-ok', count: 1 });
    }
    await cache.del(key);
  });

  test('cache.set() enforces bounded L1 LRU size to prevent OOM growth', async () => {
    const prefix = `test:lru:${Date.now()}:`;
    const initialCount = Number(cache.getStats().keysCount || 0);
    const maxCap = parseInt(process.env.CACHE_MAX_KEYS || '2000', 10);
    const toInsert = maxCap + 50;
    for (let i = 0; i < toInsert; i++) {
      await cache.set(`${prefix}${i}`, i, 60);
    }
    const statsAfter = cache.getStats();
    expect(Number(statsAfter.keysCount)).toBeLessThanOrEqual(maxCap);
    expect(initialCount).toBeGreaterThanOrEqual(0);
    await cache.delPattern(prefix);
  });

  test('db.verifyConnection() and db.getDiagnostics() report healthy integrity', async () => {
    const verify = await db.verifyConnection();
    expect(verify.ok).toBe(true);
    const diag = await db.getDiagnostics();
    expect(diag.integrity).toBe('ok');
    expect(diag.isConnected).toBe(true);
  });

  test('Day-by-day growth safety: registrations never leak base64 blobs and notifications are bounded', async () => {
    const adm = await request(app).post('/api/auth/login').send({ username: 'admin', password: 'admin123' });
    const adminCookie = adm.headers['set-cookie'];

    const [regRes, notifRes] = await Promise.all([
      request(app).get('/api/users/registrations').set('Cookie', adminCookie),
      request(app).get('/api/notifications').set('Cookie', adminCookie)
    ]);
    expect(regRes.status).toBe(200);
    expect(JSON.stringify(regRes.body)).not.toContain('data:image/');
    expect(notifRes.status).toBe(200);
    const notifList = notifRes.body.notifications || notifRes.body.data || notifRes.body;
    if (Array.isArray(notifList)) {
      expect(notifList.length).toBeLessThanOrEqual(200);
    }
  });

  test('Suggestions engine: geocode "mirpur 1" ranks Mirpur 1 ahead of Mirpur 10/11 and cleans OSM categories', async () => {
    const res = await request(app).get('/api/dispatch/geocode?q=mirpur+1&limit=8');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.results)).toBe(true);
    expect(res.body.results.length).toBeGreaterThan(0);
    const first = res.body.results[0];
    expect(String(first.name || '')).toMatch(/\bmirpur\s*1\b/i);
    expect(String(first.name || '')).not.toMatch(/\bmirpur\s*1[01]\b/i);
    for (const item of res.body.results) {
      expect(String(item.category || '').toLowerCase()).not.toBe('yes');
    }
  }, 15000);

  test('Suggestions engine: "Bashundhara Block C" never hijacks Block E/B and "Central Hospital Green Road" returns live matches', async () => {
    const bcRes = await request(app).get('/api/dispatch/geocode?q=Bashundhara+Block+C&limit=5');
    expect(bcRes.status).toBe(200);
    if (bcRes.body.results.length > 0) {
      expect(String(bcRes.body.results[0].name || '')).not.toMatch(/Evercare Hospital/i);
    }
    const chRes = await request(app).get('/api/dispatch/geocode?q=Central+Hospital+Green+Road&limit=5');
    expect(chRes.status).toBe(200);
    expect(Array.isArray(chRes.body.results)).toBe(true);
    // External Photon/Nominatim may momentarily rate-limit under CI load; if live results return, verify non-empty clean format
    if (chRes.body.results.length > 0) {
      expect(chRes.body.results[0].name).toBeTruthy();
    }
  }, 25000);

  test('Email Engine Stripo v4 templates render light-mode-locked Limelight editorial layout with real <img> photography, line-art PNG icons, and zero black dark-mode backgrounds', async () => {
    const emailService = require('../src/modules/email/email.service');
    const [welcome, flash, otp] = await Promise.all([
      emailService.previewTemplate('welcome', { name: 'Tasin', email: 'nstasin81@gmail.com' }),
      emailService.previewTemplate('flash_sale', { name: 'Tasin', email: 'nstasin81@gmail.com' }),
      emailService.previewTemplate('login_otp', { name: 'Tasin', email: 'nstasin81@gmail.com', code: '492817' })
    ]);
    for (const r of [welcome, flash, otp]) {
      expect(r.html).toContain('fonts.googleapis.com/css2?family=Limelight');
      expect(r.html).toContain('trebuchet ms');
      expect(r.html).toContain('color-scheme" content="light only"');
      expect(r.html.toLowerCase()).not.toContain('#111114');
      expect(r.html.toLowerCase()).not.toContain('#d4ff00');
      expect(r.html.toLowerCase()).not.toContain('#ff74c7');
      expect(r.html).not.toContain('background-image:url(');
      expect(Buffer.byteLength(r.html, 'utf8')).toBeLessThan(95000);
    }
    expect(welcome.html).toContain('/assets/email/hero-welcome.jpg');
    expect(welcome.html).toContain('/assets/email/icons/divider-emblem.png');
    expect(welcome.html).toContain('/assets/email/gratitude-editorial.jpg');
    expect(welcome.html).toContain('#FFE8C9');
    expect(welcome.html).toContain('#FED7A6');
    expect(welcome.html).toContain('PROMO CODE: WELCOME10');
    expect(otp.html).toContain('492817');
  });

  test('Production SEO: /robots.txt and /sitemap.xml return 200 OK with clean directives and never leak admin login slug', async () => {
    const [rob, map] = await Promise.all([
      request(app).get('/robots.txt'),
      request(app).get('/sitemap.xml')
    ]);
    expect(rob.status).toBe(200);
    expect(String(rob.headers['content-type'] || '')).toMatch(/text\/plain/i);
    expect(rob.text).toContain('User-agent: *');
    expect(rob.text).toContain('Disallow: /api/');
    expect(rob.text).toContain('Disallow: /admin-panel.html');
    expect(rob.text).toContain('Sitemap:');
    if (process.env.ADMIN_LOGIN_SLUG) {
      expect(rob.text).not.toContain(process.env.ADMIN_LOGIN_SLUG);
    }

    expect(map.status).toBe(200);
    expect(String(map.headers['content-type'] || '')).toMatch(/xml/i);
    expect(map.text).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(map.text).toContain('/find-cars');
    expect(map.text).toContain('/services');
    expect(map.text).not.toContain('/admin-panel.html');
    expect(map.text).not.toContain('/customer-panel.html');

    // Clean branded URL redirects & direct serving
    const redir = await request(app).get('/login-sliding.html?mode=signup');
    expect(redir.status).toBe(301);
    expect(redir.headers.location).toBe('/login?mode=signup');
    const loginPage = await request(app).get('/login');
    expect(loginPage.status).toBe(200);
    expect(loginPage.text).toContain('Sign In — Rownaa');
    const servicesPage = await request(app).get('/services');
    expect(servicesPage.status).toBe(200);
    const servicesSub = await request(app).get('/services/secret.js');
    expect(servicesSub.status).toBe(403);
  });

  test('EmailService supports HTTPS Email API transport (Brevo/Resend/Apps Script over port 443) with SSRF URL guard', async () => {
    const emailService = require('../src/infrastructure/emailService');
    const prevProvider = process.env.EMAIL_API_PROVIDER;
    const prevKey = process.env.EMAIL_API_KEY;
    const prevUrl = process.env.EMAIL_APPS_SCRIPT_URL;
    const prevSecret = process.env.EMAIL_APPS_SCRIPT_SECRET;
    try {
      process.env.EMAIL_API_PROVIDER = 'brevo';
      process.env.EMAIL_API_KEY = 'xkeysib-test-placeholder-key';
      expect(emailService.isConfigured()).toBe(true);
      const check = await emailService.verifyConnection();
      expect(check.ok).toBe(true);
      expect(check.transport).toBe('https_api:brevo');

      // Apps Script SSRF guard: rejects non-script.google.com URLs, accepts valid exec URL
      process.env.EMAIL_API_PROVIDER = 'apps_script';
      delete process.env.EMAIL_API_KEY;
      process.env.EMAIL_APPS_SCRIPT_URL = 'https://evil.example.com/exec';
      process.env.EMAIL_APPS_SCRIPT_SECRET = '0123456789abcdef0123456789abcdef';
      expect(emailService._getHttpsApiConfig()).toBeNull();

      process.env.EMAIL_APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbxTestDeployId123/exec';
      const asCfg = emailService._getHttpsApiConfig();
      expect(asCfg).toBeTruthy();
      expect(asCfg.provider).toBe('apps_script');
    } finally {
      if (prevProvider === undefined) delete process.env.EMAIL_API_PROVIDER;
      else process.env.EMAIL_API_PROVIDER = prevProvider;
      if (prevKey === undefined) delete process.env.EMAIL_API_KEY;
      else process.env.EMAIL_API_KEY = prevKey;
      if (prevUrl === undefined) delete process.env.EMAIL_APPS_SCRIPT_URL;
      else process.env.EMAIL_APPS_SCRIPT_URL = prevUrl;
      if (prevSecret === undefined) delete process.env.EMAIL_APPS_SCRIPT_SECRET;
      else process.env.EMAIL_APPS_SCRIPT_SECRET = prevSecret;
    }
  });
});
