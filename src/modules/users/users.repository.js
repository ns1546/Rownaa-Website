const db = require('../../config/db');

function formatUserRow(r) {
    if (!r) return null;
    let payoutMethods = [];
    if (r.payoutMethodsJson) {
        try {
            payoutMethods = JSON.parse(r.payoutMethodsJson);
        } catch (_) {
            payoutMethods = [];
        }
    }
    return {
        id: r.id,
        name: r.name,
        username: r.username,
        role: r.role,
        phone: r.phone,
        status: r.status,
        zones: r.zones || 'Dhaka',
        payoutMethods,
        createdAt: r.createdAt
    };
}

class UsersRepository {
    async findCustomers() {
        const rows = await db.queryAll("SELECT id, name, username, role, phone, status, zones, payoutMethodsJson, createdAt FROM users WHERE role = 'customer' ORDER BY name ASC");
        return rows.map(formatUserRow);
    }

    async findOwners() {
        const rows = await db.queryAll("SELECT id, name, username, role, phone, status, zones, payoutMethodsJson, createdAt FROM users WHERE role = 'owner' ORDER BY name ASC");
        return rows.map(formatUserRow);
    }

    async findRegistrations() {
        const rows = await db.queryAll("SELECT id, name, username, role, phone, status, zones, payoutMethodsJson, createdAt FROM users WHERE role = 'owner' ORDER BY createdAt DESC");
        return rows.map(formatUserRow);
    }

    async findById(id) {
        const row = await db.queryOne("SELECT id, name, username, role, phone, status, zones, payoutMethodsJson, createdAt FROM users WHERE id = ?", [id]);
        return formatUserRow(row);
    }

    async updateProfile(id, { name, phone, zones, payoutMethods }) {
        const payoutJson = payoutMethods !== undefined ? JSON.stringify(payoutMethods) : undefined;
        await db.execute(
            `UPDATE users
             SET name = COALESCE(?, name),
                 phone = COALESCE(?, phone),
                 zones = COALESCE(?, zones),
                 payoutMethodsJson = COALESCE(?, payoutMethodsJson)
             WHERE id = ?`,
            [
                name !== undefined ? name : null,
                phone !== undefined ? phone : null,
                zones !== undefined ? zones : null,
                payoutJson !== undefined ? payoutJson : null,
                id
            ]
        );
        return this.findById(id);
    }

    async updateStatus(id, status) {
        await db.execute("UPDATE users SET status = ? WHERE id = ?", [status, id]);
        return this.findById(id);
    }

    // --- Enterprise Staff Access Control ---
    async listStaff() {
        return await db.queryAll('SELECT * FROM staff_members ORDER BY createdAt ASC');
    }

    async findStaffById(id) {
        return await db.queryOne('SELECT * FROM staff_members WHERE id = ?', [id]);
    }

    async findStaffByEmail(email) {
        return await db.queryOne('SELECT * FROM staff_members WHERE LOWER(email) = LOWER(?)', [email]);
    }

    async createStaff(staff) {
        await db.execute(
            `INSERT INTO staff_members (id, userId, name, email, role, permissions, hub, status, createdAt)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [staff.id, staff.userId || null, staff.name, staff.email, staff.role, staff.permissions, staff.hub, staff.status, staff.createdAt]
        );
        return this.findStaffById(staff.id);
    }

    async updateStaffStatus(id, status) {
        await db.execute('UPDATE staff_members SET status = ? WHERE id = ?', [status, id]);
        return this.findStaffById(id);
    }

    async deleteStaff(id) {
        const res = await db.execute('DELETE FROM staff_members WHERE id = ?', [id]);
        return res.changes > 0;
    }
}

module.exports = new UsersRepository();
