const { randomUUID } = require('crypto');
const bcrypt = require('bcryptjs');
const usersRepo = require('./users.repository');
const db = require('../../config/db');
const { AppError } = require('../../middlewares/errorHandler');

const ROLE_PERMISSIONS_MAP = {
    'Dispatch Manager': 'Trip Scheduling & Chauffeur Allocation',
    'Fleet Inspector': 'Document Verification & Fitness QA',
    'Finance Auditor': 'Payout Authorization & Revenue Audits',
    'Super Admin': 'Full System Access'
};

class UsersService {
    async getCustomers() {
        return await usersRepo.findCustomers();
    }

    async getOwners() {
        return await usersRepo.findOwners();
    }

    async getRegistrations() {
        return await usersRepo.findRegistrations();
    }

    async getProfile(userId) {
        const existing = await usersRepo.findById(userId);
        if (!existing) throw new AppError('User not found', 404);
        return existing;
    }

    async updateProfile(userId, { name, phone, zones, payoutMethods }) {
        const existing = await usersRepo.findById(userId);
        if (!existing) throw new AppError('User not found', 404);
        return await usersRepo.updateProfile(userId, { name, phone, zones, payoutMethods });
    }

    async savePayoutMethod(userId, { type, account, label }) {
        const existing = await usersRepo.findById(userId);
        if (!existing) throw new AppError('User not found', 404);
        if (!type || !account || !String(account).trim()) {
            throw new AppError('Payout type and account number are required', 400);
        }

        const current = Array.isArray(existing.payoutMethods) ? [...existing.payoutMethods] : [];
        const cleanType = String(type).trim();
        const cleanAcc = String(account).trim();
        const idx = current.findIndex(m => String(m.type).toLowerCase() === cleanType.toLowerCase());
        const entry = {
            type: cleanType,
            account: cleanAcc,
            label: label ? String(label).trim() : (cleanType === 'Bank' ? 'Bank Account' : `${cleanType} (Primary)`),
            updatedAt: new Date().toISOString()
        };
        if (idx >= 0) current[idx] = entry;
        else current.push(entry);

        return await usersRepo.updateProfile(userId, { payoutMethods: current });
    }

    async updateStatus(id, status) {
        const allowed = ['pending', 'approved', 'rejected', 'active', 'suspended', 'Pending', 'Approved', 'Rejected'];
        if (!status || !allowed.includes(status)) {
            throw new AppError('Invalid partner status', 400);
        }
        const existing = await usersRepo.findById(id);
        if (!existing) throw new AppError('Partner record not found', 404);
        return await usersRepo.updateStatus(id, String(status).toLowerCase());
    }

    // --- Staff Access Control ---
    async listStaff() {
        return await usersRepo.listStaff();
    }

    async createStaff({ name, email, role, hub, password }) {
        const cleanName = String(name || '').trim();
        const cleanEmail = String(email || '').trim().toLowerCase();
        const cleanRole = String(role || 'Dispatch Manager').trim();
        const cleanHub = String(hub || 'Dhaka Central Hub').trim();

        if (!cleanName || !cleanEmail) {
            throw new AppError('Staff name and email are required', 400);
        }

        const existing = await usersRepo.findStaffByEmail(cleanEmail);
        if (existing) {
            throw new AppError('A staff member with this email already exists', 409);
        }

        const now = new Date().toISOString();
        const staffId = `stf-${randomUUID().slice(0, 8)}`;
        const userId = `adm-${randomUUID().slice(0, 8)}`;
        const permissions = ROLE_PERMISSIONS_MAP[cleanRole] || 'Standard Operation Access';

        // Sync to users table with hashed password so staff can authenticate securely
        const rawPass = password && String(password).length >= 6 ? String(password) : randomUUID();
        const hashed = await bcrypt.hash(rawPass, 10);
        const existingUser = await db.queryOne('SELECT id FROM users WHERE LOWER(username) = LOWER(?)', [cleanEmail]);
        let linkedUserId = existingUser ? existingUser.id : userId;
        if (!existingUser) {
            await db.execute(
                `INSERT INTO users (id, name, username, password, role, status, createdAt)
                 VALUES (?, ?, ?, ?, 'admin', 'approved', ?)`,
                [userId, cleanName, cleanEmail, hashed, now]
            );
        }

        return await usersRepo.createStaff({
            id: staffId,
            userId: linkedUserId,
            name: cleanName,
            email: cleanEmail,
            role: cleanRole,
            permissions,
            hub: cleanHub,
            status: 'Active',
            createdAt: now
        });
    }

    async toggleStaffStatus(id, desiredStatus) {
        const existing = await usersRepo.findStaffById(id);
        if (!existing) throw new AppError('Staff member not found', 404);
        if (existing.role === 'Super Admin') {
            throw new AppError('Super Admin status cannot be modified', 403);
        }
        const nextStatus = desiredStatus || (existing.status === 'Active' ? 'Suspended' : 'Active');
        return await usersRepo.updateStaffStatus(id, nextStatus);
    }

    async deleteStaff(id) {
        const existing = await usersRepo.findStaffById(id);
        if (!existing) throw new AppError('Staff member not found', 404);
        if (existing.role === 'Super Admin') {
            throw new AppError('Super Admin access cannot be revoked', 403);
        }
        await usersRepo.deleteStaff(id);
        if (existing.userId) {
            await db.execute("UPDATE users SET status = 'suspended' WHERE id = ? AND role = 'admin'", [existing.userId]);
        }
        return { success: true };
    }
}

module.exports = new UsersService();
