const db = require('../../config/db');
const cryptoVault = require('../../utils/cryptoVault');

class DriversRepository {
    async findAll(status, scope = null) {
        const clauses = ['deletedAt IS NULL'];
        const params = [];
        if (status) {
            clauses.push('status = ?');
            params.push(status);
        }
        if (scope && (scope.ownerId || scope.organizationId || scope.userId)) {
            const orParts = [];
            if (scope.ownerId) {
                orParts.push('ownerId = ?');
                params.push(scope.ownerId);
            }
            if (scope.organizationId && scope.role !== 'driver') {
                orParts.push('organizationId = ?');
                params.push(scope.organizationId);
            }
            if (scope.userId) {
                orParts.push('userId = ?');
                params.push(scope.userId);
            }
            clauses.push(`(${orParts.join(' OR ')})`);
        }
        const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
        return await db.queryAll(
            `SELECT id, name, phone, licenseNumber, nidNumber, vehicleAssigned, status, rating, totalTrips, createdAt,
                    organizationId, ownerId, userId, vehicleId, registrationCase, approvalStatus, isOwnerDriver,
                    permanentAddress, presentAddress, licenseExpiry, emergencyPhone, payoutMethod, payoutDetailsJson,
                    tinNumber, deletedAt, deletedBy, kycCompleted, isFlashProfile,
                    emergencyContact, licenseType, experience,
                    CASE WHEN photo LIKE 'data:image/%' THEN '/api/media/driver-photo/' || id ELSE photo END AS photo,
                    CASE WHEN licensePhoto LIKE 'data:%' THEN NULL ELSE licensePhoto END AS licensePhoto,
                    CASE WHEN licensePhoto LIKE 'data:%' THEN 1 ELSE 0 END AS licensePhotoPresent,
                    CASE WHEN nidFront LIKE 'data:%' THEN NULL ELSE nidFront END AS nidFront,
                    CASE WHEN nidFront LIKE 'data:%' THEN 1 ELSE 0 END AS nidFrontPresent,
                    CASE WHEN nidBack LIKE 'data:%' THEN NULL ELSE nidBack END AS nidBack,
                    CASE WHEN nidBack LIKE 'data:%' THEN 1 ELSE 0 END AS nidBackPresent
             FROM drivers ${where} ORDER BY createdAt DESC`,
            params
        );
    }

    async findById(id) {
        return await db.queryOne('SELECT * FROM drivers WHERE id = ? AND deletedAt IS NULL', [id]);
    }

    async findByPhone(phone) {
        return await db.queryOne('SELECT * FROM drivers WHERE phone = ? AND deletedAt IS NULL', [phone]);
    }

    async create({
        id, name, phone, licenseNumber, licenseExpiry = null, nidNumber,
        emergencyPhone = null, permanentAddress = null, presentAddress = null,
        photo = null, licensePhoto = null, nidFront = null, nidBack = null,
        vehicleId = null, vehicleAssigned, status = 'available', rating = 5.0,
        totalTrips = 0, createdAt, ownerId = null, organizationId = null,
        userId = null, approvalStatus = 'approved', registrationCase = 'case_3'
    }) {
        const encNid = nidNumber ? cryptoVault.encryptField(String(nidNumber).trim()) : null;
        await db.execute(
            `INSERT INTO drivers (
                id, name, phone, licenseNumber, licenseExpiry, nidNumber,
                emergencyPhone, permanentAddress, presentAddress,
                photo, licensePhoto, nidFront, nidBack,
                vehicleId, vehicleAssigned, status, rating, totalTrips, createdAt,
                ownerId, organizationId, userId, approvalStatus, registrationCase
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                id, name, phone, licenseNumber, licenseExpiry, encNid,
                emergencyPhone, permanentAddress, presentAddress,
                photo, licensePhoto, nidFront, nidBack,
                vehicleId, vehicleAssigned, status, rating, totalTrips, createdAt,
                ownerId, organizationId, userId, approvalStatus, registrationCase
            ]
        );
        return await this.findById(id);
    }

    async update(id, updates) {
        const allowed = [
            'name', 'phone', 'licenseNumber', 'licenseExpiry', 'nidNumber',
            'emergencyPhone', 'permanentAddress', 'presentAddress',
            'photo', 'licensePhoto', 'nidFront', 'nidBack',
            'vehicleId', 'vehicleAssigned', 'status'
        ];
        const fields = [];
        const values = [];
        for (const k of allowed) {
            if (updates[k] !== undefined) {
                fields.push(`${k} = ?`);
                if (k === 'nidNumber') {
                    values.push(updates[k] ? cryptoVault.encryptField(String(updates[k]).trim()) : null);
                } else {
                    values.push(updates[k]);
                }
            }
        }
        if (fields.length > 0) {
            values.push(id);
            await db.execute(`UPDATE drivers SET ${fields.join(', ')} WHERE id = ? AND deletedAt IS NULL`, values);
        }
        return await this.findById(id);
    }

    async softDelete(id, deletedBy = null) {
        const now = new Date().toISOString();
        const res = await db.execute(
            'UPDATE drivers SET deletedAt = ?, deletedBy = ? WHERE id = ? AND deletedAt IS NULL',
            [now, deletedBy, id]
        );
        return res.changes > 0;
    }

    async updateStatus(id, status) {
        await db.execute('UPDATE drivers SET status = ? WHERE id = ?', [status, id]);
        return await this.findById(id);
    }

    async incrementTrips(id) {
        await db.execute('UPDATE drivers SET totalTrips = totalTrips + 1 WHERE id = ?', [id]);
        return await this.findById(id);
    }
}

module.exports = new DriversRepository();
