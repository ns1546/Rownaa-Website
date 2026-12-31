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
