const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.resolve(__dirname, 'rownaa.db');
const db = new sqlite3.Database(dbPath);

db.serialize(() => {
    // High-Concurrency Enterprise Pragmas (Uber/Pathao Scale SQLite WAL Mode)
    db.run('PRAGMA journal_mode = WAL;');
    db.run('PRAGMA busy_timeout = 10000;');
    db.run('PRAGMA synchronous = NORMAL;');
    db.run('PRAGMA foreign_keys = ON;');

    // 1. Users Table
    db.run(`CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT,
        username TEXT UNIQUE,
        password TEXT,
        role TEXT,
        status TEXT DEFAULT 'pending',
        phone TEXT,
        createdAt TEXT
    )`);
    db.run(`ALTER TABLE users ADD COLUMN status TEXT DEFAULT 'pending'`, () => {});
    db.run(`ALTER TABLE users ADD COLUMN phone TEXT`, () => {});
    db.run(`ALTER TABLE users ADD COLUMN createdAt TEXT`, () => {});
    db.run(`ALTER TABLE users ADD COLUMN organizationId TEXT`, () => {});
    db.run(`ALTER TABLE users ADD COLUMN zones TEXT`, () => {});
    db.run(`ALTER TABLE users ADD COLUMN payoutMethodsJson TEXT`, () => {});

    // 1b. Organizations Table (Case 3: Organization / Rental Company)
    db.run(`CREATE TABLE IF NOT EXISTS organizations (
        id TEXT PRIMARY KEY,
        name TEXT,
        address TEXT,
        ownerName TEXT,
        ownerPhoto TEXT,
        phone TEXT,
        altPhone TEXT,
        ownerPermanentAddress TEXT,
        ownerPresentAddress TEXT,
        tradeLicenseNumber TEXT,
        tradeLicensePhoto TEXT,
        tradeLicenseExpiry TEXT,
        ownerNidNumber TEXT,
        ownerNidFront TEXT,
        ownerNidBack TEXT,
        ownerTin TEXT,
        payoutMethod TEXT,
        payoutDetailsJson TEXT,
        registrationCase TEXT DEFAULT 'case_3',
        serviceDomain TEXT DEFAULT 'car',
        approvalStatus TEXT DEFAULT 'pending',
        registeredByAdminId TEXT,
        otpVerified INTEGER DEFAULT 0,
        createdAt TEXT,
        updatedAt TEXT
    )`);

    // 2. Bookings Table
    db.run(`CREATE TABLE IF NOT EXISTS bookings (
        id TEXT PRIMARY KEY,
        service TEXT,
        customerName TEXT,
        customerId TEXT,
        ownerId TEXT,
        price TEXT,
        status TEXT,
        dateTime TEXT,
        vehicle TEXT,
        pickupLocation TEXT,
        dropoffLocation TEXT,
        customerPhone TEXT,
        createdAt TEXT,
        deletedAt TEXT
    )`);
    db.run(`ALTER TABLE bookings ADD COLUMN vehicle TEXT`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN pickupLocation TEXT`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN dropoffLocation TEXT`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN customerPhone TEXT`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN driverName TEXT`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN driverPhone TEXT`, () => {});

    // 3. Inventory Table
    db.run(`CREATE TABLE IF NOT EXISTS inventory (
        id TEXT PRIMARY KEY,
        name TEXT,
        category TEXT,
        image TEXT,
        seats INTEGER,
        bags INTEGER,
        hasAc BOOLEAN,
        serviceTags TEXT,
        baseRate INTEGER,
        isActive BOOLEAN,
        ownerId TEXT,
        registration TEXT,
        createdAt TEXT,
        deletedAt TEXT
    )`);
    db.run(`ALTER TABLE inventory ADD COLUMN registration TEXT`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN createdAt TEXT`, () => {});

    // 4. Notifications Table
    db.run(`CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        userId TEXT,
        title TEXT,
        message TEXT,
        type TEXT DEFAULT 'info',
        isRead BOOLEAN DEFAULT 0,
        createdAt TEXT
    )`);

    // 5. Reviews & User Experience Table
    db.run(`CREATE TABLE IF NOT EXISTS reviews (
        id TEXT PRIMARY KEY,
        bookingId TEXT UNIQUE,
        customerId TEXT,
        rating INTEGER,
        comment TEXT,
        sentiment TEXT DEFAULT 'positive',
        category TEXT DEFAULT 'overall',
        userFeeling TEXT,
        adminResponse TEXT,
        adminRespondedAt TEXT,
        adminRespondedBy TEXT,
        status TEXT DEFAULT 'pending_review',
        actionTaken TEXT,
        createdAt TEXT
    )`);
    db.run(`ALTER TABLE reviews ADD COLUMN sentiment TEXT DEFAULT 'positive'`, () => {});
    db.run(`ALTER TABLE reviews ADD COLUMN category TEXT DEFAULT 'overall'`, () => {});
    db.run(`ALTER TABLE reviews ADD COLUMN userFeeling TEXT`, () => {});
    db.run(`ALTER TABLE reviews ADD COLUMN adminResponse TEXT`, () => {});
    db.run(`ALTER TABLE reviews ADD COLUMN adminRespondedAt TEXT`, () => {});
    db.run(`ALTER TABLE reviews ADD COLUMN adminRespondedBy TEXT`, () => {});
    db.run(`ALTER TABLE reviews ADD COLUMN status TEXT DEFAULT 'pending_review'`, () => {});
    db.run(`ALTER TABLE reviews ADD COLUMN actionTaken TEXT`, () => {});

    // 6. Pricing Config Table
    db.run(`CREATE TABLE IF NOT EXISTS pricing_config (
        id TEXT PRIMARY KEY,
        configKey TEXT UNIQUE,
        configData TEXT,
        updatedAt TEXT
    )`);

    // Geospatial & Telemetry Columns for Uber/Pathao Fleet Routing
    db.run(`ALTER TABLE bookings ADD COLUMN pickupLat REAL`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN pickupLng REAL`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN dropoffLat REAL`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN dropoffLng REAL`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN distanceKm REAL`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN estimatedMinutes INTEGER`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN surgeMultiplier REAL DEFAULT 1.0`, () => {});

    db.run(`ALTER TABLE inventory ADD COLUMN lat REAL`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN lng REAL`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN currentZone TEXT`, () => {});

    // 3-Case Fleet Registry & Approval Extensions on Inventory
    db.run(`ALTER TABLE inventory ADD COLUMN organizationId TEXT`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN vehicleType TEXT DEFAULT 'car'`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN registrationCase TEXT DEFAULT 'case_3'`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN primaryDriverId TEXT`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN approvalStatus TEXT DEFAULT 'approved'`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN adminCategoryOverride TEXT`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN model TEXT`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN year TEXT`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN color TEXT`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN equipmentChecklist TEXT`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN photosJson TEXT`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN documentsJson TEXT`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN ownerName TEXT`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN ownerPhone TEXT`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN ownerPhoto TEXT`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN ownerPermanentAddress TEXT`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN ownerPresentAddress TEXT`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN ownerNidNumber TEXT`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN ownerNidFront TEXT`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN ownerNidBack TEXT`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN ownerTin TEXT`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN payoutMethod TEXT`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN payoutDetailsJson TEXT`, () => {});
    db.run(`ALTER TABLE inventory ADD COLUMN registeredByAdminId TEXT`, () => {});

    // Event/Wedding, Ambulance & Multi-Car Extensions on Bookings
    db.run(`ALTER TABLE bookings ADD COLUMN serviceType TEXT`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN subType TEXT`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN vehicleId TEXT`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN driverId TEXT`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN organizationId TEXT`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN isReplacementDriver INTEGER DEFAULT 0`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN isInsideDhaka INTEGER`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN totalCars INTEGER DEFAULT 1`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN approximateGuestCount INTEGER`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN quoteStatus TEXT DEFAULT 'priced'`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN carFare REAL`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN decorationTier TEXT`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN decorationCharge REAL DEFAULT 0`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN advancePercent REAL DEFAULT 0`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN advanceAmount REAL DEFAULT 0`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN driverBalance REAL DEFAULT 0`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN customerTotalPrice REAL`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN linkedBookingId TEXT`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN ambulanceCategoryId TEXT`, () => {});
    db.run(`ALTER TABLE bookings ADD COLUMN metadataJson TEXT`, () => {});

    // 7. Drivers Table (Enterprise Chauffeur Registry)
    db.run(`CREATE TABLE IF NOT EXISTS drivers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        phone TEXT NOT NULL,
        licenseNumber TEXT,
        nidNumber TEXT,
        vehicleAssigned TEXT,
        status TEXT DEFAULT 'available',
        rating REAL DEFAULT 5.0,
        totalTrips INTEGER DEFAULT 0,
        createdAt TEXT
    )`);
    db.run(`ALTER TABLE drivers ADD COLUMN organizationId TEXT`, () => {});
    db.run(`ALTER TABLE drivers ADD COLUMN ownerId TEXT`, () => {});
    db.run(`ALTER TABLE drivers ADD COLUMN userId TEXT`, () => {});
    db.run(`ALTER TABLE drivers ADD COLUMN vehicleId TEXT`, () => {});
    db.run(`ALTER TABLE drivers ADD COLUMN registrationCase TEXT DEFAULT 'case_3'`, () => {});
    db.run(`ALTER TABLE drivers ADD COLUMN approvalStatus TEXT DEFAULT 'approved'`, () => {});
    db.run(`ALTER TABLE drivers ADD COLUMN isOwnerDriver INTEGER DEFAULT 0`, () => {});
    db.run(`ALTER TABLE drivers ADD COLUMN photo TEXT`, () => {});
    db.run(`ALTER TABLE drivers ADD COLUMN permanentAddress TEXT`, () => {});
    db.run(`ALTER TABLE drivers ADD COLUMN presentAddress TEXT`, () => {});
    db.run(`ALTER TABLE drivers ADD COLUMN nidFront TEXT`, () => {});
    db.run(`ALTER TABLE drivers ADD COLUMN nidBack TEXT`, () => {});
    db.run(`ALTER TABLE drivers ADD COLUMN licensePhoto TEXT`, () => {});
    db.run(`ALTER TABLE drivers ADD COLUMN licenseExpiry TEXT`, () => {});
    db.run(`ALTER TABLE drivers ADD COLUMN emergencyPhone TEXT`, () => {});
    db.run(`ALTER TABLE drivers ADD COLUMN payoutMethod TEXT`, () => {});
    db.run(`ALTER TABLE drivers ADD COLUMN payoutDetailsJson TEXT`, () => {});
    db.run(`ALTER TABLE drivers ADD COLUMN tinNumber TEXT`, () => {});

    // 7b. Booking Assignments Table (Multi-Car & Driver Assignment Slots)
    db.run(`CREATE TABLE IF NOT EXISTS booking_assignments (
        id TEXT PRIMARY KEY,
        bookingId TEXT NOT NULL,
        rowIndex INTEGER DEFAULT 0,
        slotIndex INTEGER DEFAULT 0,
        requestedCategory TEXT,
        vehicleId TEXT,
        vehicleName TEXT,
        driverId TEXT,
        driverName TEXT,
        driverPhone TEXT,
        organizationId TEXT,
        ownerId TEXT,
        isReplacementDriver INTEGER DEFAULT 0,
        rowCarFare REAL DEFAULT 0,
        status TEXT DEFAULT 'pending',
        createdAt TEXT,
        updatedAt TEXT
    )`);

    // 8. SMS Gateway Dispatch Log Table
    db.run(`CREATE TABLE IF NOT EXISTS sms_logs (
        id TEXT PRIMARY KEY,
        recipient TEXT NOT NULL,
        recipientRole TEXT,
        message TEXT NOT NULL,
        type TEXT DEFAULT 'booking_confirmation',
        bookingId TEXT,
        status TEXT DEFAULT 'Delivered',
        createdAt TEXT
    )`);

    // 9. Subscription Plans Table (Partner Tiers)
    db.run(`CREATE TABLE IF NOT EXISTS subscription_plans (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        price TEXT NOT NULL,
        duration TEXT DEFAULT '1 Month',
        carLimit TEXT DEFAULT 'Unlimited',
        priority TEXT DEFAULT 'Standard (0)',
        status TEXT DEFAULT 'Active',
        createdAt TEXT,
        updatedAt TEXT
    )`);

    // 10. Partner Subscriptions Ledger
    db.run(`CREATE TABLE IF NOT EXISTS partner_subscriptions (
        id TEXT PRIMARY KEY,
        ownerId TEXT,
        ownerName TEXT NOT NULL,
        planId TEXT,
        planName TEXT NOT NULL,
        startedAt TEXT,
        expiresAt TEXT,
        status TEXT DEFAULT 'Active',
        lastRemindedAt TEXT,
        createdAt TEXT
    )`);

    // 11. Platform Settings & CMS Table
    db.run(`CREATE TABLE IF NOT EXISTS platform_settings (
        settingKey TEXT PRIMARY KEY,
        valueJson TEXT NOT NULL,
        updatedAt TEXT,
        updatedBy TEXT
    )`);

    // 12. Enterprise Staff Access Control Table
    db.run(`CREATE TABLE IF NOT EXISTS staff_members (
        id TEXT PRIMARY KEY,
        userId TEXT,
        name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        role TEXT NOT NULL,
        permissions TEXT,
        hub TEXT DEFAULT 'Dhaka Central Hub',
        status TEXT DEFAULT 'Active',
        createdAt TEXT
    )`);

    // 13. Owner Payouts Settlement Ledger
    db.run(`CREATE TABLE IF NOT EXISTS payouts (
        id TEXT PRIMARY KEY,
        bookingId TEXT UNIQUE NOT NULL,
        ownerId TEXT,
        carFare REAL DEFAULT 0,
        commission REAL DEFAULT 0,
        netAmount REAL DEFAULT 0,
        method TEXT DEFAULT 'Bank/bKash',
        reference TEXT,
        status TEXT DEFAULT 'Paid',
        paidAt TEXT,
        paidBy TEXT,
        createdAt TEXT
    )`);

    // Indexes for high performance & geospatial queries
    db.run(`CREATE INDEX IF NOT EXISTS idx_payouts_bookingId ON payouts(bookingId)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_payouts_ownerId ON payouts(ownerId)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_partner_subs_ownerId ON partner_subscriptions(ownerId)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_staff_email ON staff_members(email)`);

    // Seed default subscription plans if fresh
    db.get('SELECT COUNT(*) as count FROM subscription_plans', (err, row) => {
        if (!err && (!row || row.count === 0)) {
            const now = new Date().toISOString();
            const seedPlans = [
                ['plan-1', 'Base Tier', 'Free', 'Unlimited', '3 Cars', 'Standard (0)', 'Active', now, now],
                ['plan-2', 'Premium Agency', '৳ 1,500', '1 Month', 'Unlimited', 'VIP Priority (+10)', 'Active', now, now],
                ['plan-3', 'Corporate Fleet Partner', '৳ 3,500', '3 Months', '25 Cars', 'High (+5)', 'Active', now, now]
            ];
            const stmt = db.prepare('INSERT OR IGNORE INTO subscription_plans (id, name, price, duration, carLimit, priority, status, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
            seedPlans.forEach(p => stmt.run(p));
            stmt.finalize();
        }
    });

    // Seed default Super Admin staff record if fresh
    db.get('SELECT COUNT(*) as count FROM staff_members', (err, row) => {
        if (!err && (!row || row.count === 0)) {
            const now = new Date().toISOString();
            db.run(
                `INSERT OR IGNORE INTO staff_members (id, userId, name, email, role, permissions, hub, status, createdAt)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                ['stf-001', 'admin-1', 'System Admin', 'admin@rownaa.com', 'Super Admin', 'Full System Access', 'Headquarters', 'Active', now]
            );
        }
    });
    db.run(`CREATE INDEX IF NOT EXISTS idx_users_username ON users(username)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_organizations_registrationCase ON organizations(registrationCase)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_bookings_customerId ON bookings(customerId)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_bookings_ownerId ON bookings(ownerId)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings(status)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_inventory_ownerId ON inventory(ownerId)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_inventory_zone ON inventory(currentZone)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_inventory_approvalStatus ON inventory(approvalStatus)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_inventory_organizationId ON inventory(organizationId)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_notifications_userId ON notifications(userId)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_reviews_bookingId ON reviews(bookingId)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_drivers_status ON drivers(status)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_drivers_organizationId ON drivers(organizationId)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_booking_assignments_bookingId ON booking_assignments(bookingId)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_booking_assignments_ownerId ON booking_assignments(ownerId)`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_sms_logs_createdAt ON sms_logs(createdAt)`);

    // Seed initial active drivers if table is fresh
    db.get('SELECT COUNT(*) as count FROM drivers', (err, row) => {
        if (!err && (!row || row.count === 0)) {
            const seedDrivers = [
                ['drv-001', 'Kamal Hossain', '+880 1711 223344', 'DL-DH-44821', '19882694580001', 'Toyota Axio', 'available', 4.9, 142, new Date().toISOString()],
                ['drv-002', 'Rafiq Islam', '+880 1822 334455', 'DL-DH-55912', '19852694580002', 'Toyota Premio', 'available', 4.8, 98, new Date().toISOString()],
                ['drv-003', 'Sultan Mahmud', '+880 1933 445566', 'DL-DH-66723', '19902694580003', 'Toyota Noah', 'available', 5.0, 215, new Date().toISOString()],
                ['drv-004', 'Abdul Gafur', '+880 1644 556677', 'DL-DH-77834', '19872694580004', 'Toyota HiAce', 'available', 4.9, 87, new Date().toISOString()]
            ];
            const stmt = db.prepare('INSERT INTO drivers (id, name, phone, licenseNumber, nidNumber, vehicleAssigned, status, rating, totalTrips, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            seedDrivers.forEach(d => stmt.run(d));
            stmt.finalize();
        }
    });
});

// Async helper extensions for clean repository architecture
db.queryOne = function(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.get(sql, params, (err, row) => {
            if (err) reject(err);
            else resolve(row || null);
        });
    });
};

db.queryAll = function(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.all(sql, params, (err, rows) => {
            if (err) reject(err);
            else resolve(rows || []);
        });
    });
};

db.execute = function(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, params, function(err) {
            if (err) reject(err);
            else resolve({ lastID: this.lastID, changes: this.changes });
        });
    });
};

db.transaction = async function(callback) {
    await db.execute('BEGIN IMMEDIATE');
    try {
        const result = await callback(db);
        await db.execute('COMMIT');
        return result;
    } catch (err) {
        try { await db.execute('ROLLBACK'); } catch (_) {}
        throw err;
    }
};

db.getPoolStats = function() {
    return {
        engine: 'SQLite-WAL',
        journalMode: 'WAL',
        busyTimeoutMs: 10000,
        isConnected: true,
        concurrency: 'Multi-Reader-Single-Writer-NonBlocking'
    };
};

module.exports = db;

