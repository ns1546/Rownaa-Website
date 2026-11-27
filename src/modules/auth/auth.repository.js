const db = require('../../config/db');

function formatAuthUser(r) {
    if (!r) return null;
    let payoutMethods = [];
    if (r.payoutMethodsJson) {
        try { payoutMethods = JSON.parse(r.payoutMethodsJson); } catch (_) { payoutMethods = []; }
    }
    return {
        id: r.id,
        name: r.name,
        username: r.username,
        role: r.role,
        status: r.status,
        phone: r.phone,
        zones: r.zones || 'Dhaka',
        payoutMethods,
        createdAt: r.createdAt
    };
}

class AuthRepository {
    async findByUsername(username) {
        return await db.queryOne('SELECT * FROM users WHERE username = ?', [username]);
    }

    async findById(id) {
        const row = await db.queryOne('SELECT id, name, username, role, status, phone, zones, payoutMethodsJson, createdAt FROM users WHERE id = ?', [id]);
        return formatAuthUser(row);
    }

    async create({ id, name, username, password, role, status, phone, createdAt }) {
        await db.execute(
            `INSERT INTO users (id, name, username, password, role, status, phone, createdAt)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [id, name, username, password, role, status, phone || null, createdAt]
        );
        return this.findById(id);
    }
}

module.exports = new AuthRepository();
