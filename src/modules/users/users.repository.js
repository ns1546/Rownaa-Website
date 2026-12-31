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
        email: r.email || null,
        emailVerified: r.emailVerified === undefined || r.emailVerified === null ? true : Boolean(r.emailVerified),
        authProvider: r.authProvider || 'local',
        role: r.role,
        phone: r.phone,
        status: r.status,
        zones: r.zones || 'Dhaka',
        avatar: r.avatar || null,
        payoutMethods,
        createdAt: r.createdAt
    };
}

class UsersRepository {
    async findAll({ limit = 2000, offset = 0 } = {}) {
        const safeLimit = Math.max(1, Math.min(2000, parseInt(limit, 10) || 2000));
        const safeOffset = Math.max(0, parseInt(offset, 10) || 0);
        const rows = await db.queryAll(
            "SELECT id, name, username, email, emailVerified, authProvider, role, phone, status, zones, avatar, payoutMethodsJson, createdAt FROM users WHERE deletedAt IS NULL ORDER BY createdAt DESC, name ASC LIMIT ? OFFSET ?",
            [safeLimit, safeOffset]
        );
        return rows.map(formatUserRow);
    }

    async findCustomers({ limit = 2000, offset = 0 } = {}) {
        const safeLimit = Math.max(1, Math.min(2000, parseInt(limit, 10) || 2000));
        const safeOffset = Math.max(0, parseInt(offset, 10) || 0);
        const rows = await db.queryAll(
            "SELECT id, name, username, email, emailVerified, authProvider, role, phone, status, zones, avatar, payoutMethodsJson, createdAt FROM users WHERE role = 'customer' AND deletedAt IS NULL ORDER BY name ASC LIMIT ? OFFSET ?",
            [safeLimit, safeOffset]
        );
        return rows.map(formatUserRow);
    }

    async findOwners({ limit = 2000, offset = 0 } = {}) {
        const safeLimit = Math.max(1, Math.min(2000, parseInt(limit, 10) || 2000));
        const safeOffset = Math.max(0, parseInt(offset, 10) || 0);
        const rows = await db.queryAll(
            "SELECT id, name, username, email, emailVerified, authProvider, role, phone, status, zones, avatar, payoutMethodsJson, createdAt FROM users WHERE role = 'owner' AND deletedAt IS NULL ORDER BY name ASC LIMIT ? OFFSET ?",
            [safeLimit, safeOffset]
        );
        return rows.map(formatUserRow);
    }

    async findRegistrations() {
        const ownerRows = await db.queryAll("SELECT id, name, username, email, emailVerified, authProvider, role, phone, status, zones, avatar, payoutMethodsJson, organizationId, createdAt FROM users WHERE role = 'owner' AND deletedAt IS NULL ORDER BY createdAt DESC LIMIT 1000");
        const formattedOwners = ownerRows.map(r => ({
            ...formatUserRow(r),
            organizationId: r.organizationId || null,
            entitySource: 'user'
        }));

        const linkedOrgIds = new Set(ownerRows.map(r => r.organizationId).filter(Boolean));
        const linkedPhones = new Set(ownerRows.map(r => String(r.phone || '').trim()).filter(Boolean));

        const orgRows = await db.queryAll("SELECT id, name, ownerName, phone, approvalStatus, area, address, createdAt FROM organizations WHERE deletedAt IS NULL ORDER BY createdAt DESC LIMIT 1000").catch(() => []);
        const extraOrgPartners = [];
        for (const o of orgRows) {
            const pPhone = String(o.phone || '').trim();
            if (linkedOrgIds.has(o.id) || (pPhone && linkedPhones.has(pPhone))) {
                // Attach org area/status info to matching user entry if present
                const match = formattedOwners.find(u => u.organizationId === o.id || (pPhone && String(u.phone || '').trim() === pPhone));
                if (match) {
                    match.organizationId = o.id;
                    match.organizationName = o.name;
                    if (o.area && (!match.zones || match.zones === 'Dhaka')) match.zones = o.area;
                    if (String(match.status || '').toLowerCase() === 'approved' && String(o.approvalStatus || '').toLowerCase() === 'pending') {
                        // Keep visibility if org itself is still pending
                    }
                }
                continue;
            }
            extraOrgPartners.push({
                id: o.id,
                organizationId: o.id,
                name: o.name || o.ownerName || 'Fleet Organization',
                ownerName: o.ownerName || o.name || '',
                username: o.phone || o.id,
                email: null,
                role: 'owner',
                type: 'Agency',
                phone: o.phone || '',
                status: o.approvalStatus || 'pending',
                zones: o.area || o.address || 'Dhaka',
                avatar: null,
                payoutMethods: [],
                createdAt: o.createdAt,
                entitySource: 'organization'
            });
        }

        // Include Case 1/2 owner-driver applications without owner user row (if any)
        const pendingOwnerVehicles = await db.queryAll(
            "SELECT DISTINCT ownerId, ownerName, ownerPhone, currentZone, ownerPresentAddress, registrationCase, approvalStatus, createdAt FROM inventory WHERE deletedAt IS NULL AND ownerId IS NULL AND ownerPhone IS NOT NULL AND ownerPhone != '' ORDER BY createdAt DESC LIMIT 1000"
        ).catch(() => []);
        for (const v of pendingOwnerVehicles) {
            const ph = String(v.ownerPhone || '').trim();
            if (linkedPhones.has(ph) || extraOrgPartners.some(x => String(x.phone || '').trim() === ph)) continue;
            linkedPhones.add(ph);
            extraOrgPartners.push({
                id: `reg-veh-${ph.replace(/\D/g, '').slice(-8) || Date.now()}`,
                name: v.ownerName || 'Vehicle Partner',
                username: ph,
                email: null,
                role: 'owner',
                type: 'Individual',
                phone: ph,
                status: v.approvalStatus || 'pending',
                zones: v.currentZone || v.ownerPresentAddress || 'Dhaka',
                avatar: null,
                payoutMethods: [],
                createdAt: v.createdAt,
                entitySource: 'vehicle_owner'
            });
        }

        return [...formattedOwners, ...extraOrgPartners].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    }

    async findById(id) {
        const row = await db.queryOne("SELECT id, name, username, email, emailVerified, authProvider, role, phone, status, zones, avatar, payoutMethodsJson, createdAt FROM users WHERE id = ? AND deletedAt IS NULL", [id]);
        return formatUserRow(row);
    }

    async updateProfile(id, { name, email, username, emailVerified, phone, zones, avatar, payoutMethods }) {
        const payoutJson = payoutMethods !== undefined ? JSON.stringify(payoutMethods) : undefined;
        const avatarParam = avatar === '' ? '__CLEAR__' : (avatar !== undefined ? avatar : null);
        await db.execute(
            `UPDATE users
             SET name = COALESCE(?, name),
                 email = COALESCE(?, email),
                 username = COALESCE(?, username),
                 emailVerified = COALESCE(?, emailVerified),
                 phone = COALESCE(?, phone),
                 zones = COALESCE(?, zones),
                 avatar = CASE WHEN ? = '__CLEAR__' THEN NULL WHEN ? IS NOT NULL THEN ? ELSE avatar END,
                 payoutMethodsJson = COALESCE(?, payoutMethodsJson)
             WHERE id = ?`,
            [
                name !== undefined ? name : null,
                email !== undefined ? email : null,
                username !== undefined ? username : null,
                emailVerified !== undefined ? emailVerified : null,
                phone !== undefined ? phone : null,
                zones !== undefined ? zones : null,
                avatarParam,
                avatarParam,
                avatarParam,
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

    async updateRole(id, role) {
        await db.execute("UPDATE users SET role = ? WHERE id = ?", [role, id]);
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
