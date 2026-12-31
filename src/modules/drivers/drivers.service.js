const { randomUUID } = require('crypto');
const bcrypt = require('bcryptjs');
const driversRepo = require('./drivers.repository');
const db = require('../../config/db');
const cache = require('../../infrastructure/cache');
const cryptoVault = require('../../utils/cryptoVault');
const eventBus = require('../../infrastructure/eventBus');
const { AppError } = require('../../middlewares/errorHandler');

class DriversService {
    constructor() {
        this.io = null;
    }

    setSocketIO(io) {
        this.io = io;
    }

    async _resolveOwnerScope(user) {
        if (!user || user.role === 'admin') return null;
        const row = await db.queryOne('SELECT organizationId FROM users WHERE id = ?', [user.userId]);
        return { ownerId: user.userId, userId: user.userId, role: user.role, organizationId: row?.organizationId || null };
    }

    _assertDriverScope(driver, scope) {
        if (!scope) return;
        const matchesOwner = driver.ownerId && driver.ownerId === scope.ownerId;
        const matchesSelf = scope.userId && driver.userId && driver.userId === scope.userId;
        // Restrict org-wide driver management strictly to fleet owners, never sibling employee drivers
        const matchesOrg = scope.role === 'owner' && scope.organizationId && driver.organizationId && driver.organizationId === scope.organizationId;
        if (!matchesOwner && !matchesSelf && !matchesOrg) {
            throw new AppError('Forbidden: Access denied to this driver record', 403);
        }
    }

    _redactForNonAdmin(driver, user) {
        if (!driver || user?.role === 'admin') return driver;
        const clean = { ...driver };
        delete clean.nidNumber;
        delete clean.nidFront;
        delete clean.nidBack;
        delete clean.tinNumber;
        delete clean.payoutMethod;
        delete clean.payoutDetailsJson;
        delete clean.permanentAddress;
        delete clean.presentAddress;
        return clean;
    }

    _stripListBlobs(driver) {
        if (!driver || typeof driver !== 'object') return driver;
        const out = { ...driver };
        if (typeof out.photo === 'string' && out.photo.startsWith('data:image/') && out.id) {
            out.photo = `/api/media/driver-photo/${encodeURIComponent(out.id)}`;
        }
        for (const k of ['licensePhoto', 'nidFront', 'nidBack']) {
            const pKey = `${k}Present`;
            if (typeof out[k] === 'string' && out[k].startsWith('data:')) {
                out[pKey] = true;
                out[k] = null;
            } else if (out[pKey] !== undefined) {
                if (Number(out[pKey]) === 1 || out[pKey] === true) {
                    out[pKey] = true;
                } else {
                    delete out[pKey];
                }
            }
        }
        return out;
    }

    async getAllDrivers(status, user = null) {
        const scope = await this._resolveOwnerScope(user);
        const list = await driversRepo.findAll(status, scope);
        return list.map(d => this._stripListBlobs(this._redactForNonAdmin(d, user)));
    }

    async getDriverById(id, user = null) {
        const driver = await driversRepo.findById(id);
        if (!driver) {
            throw new AppError('Driver not found', 404);
        }
        const scope = await this._resolveOwnerScope(user);
        this._assertDriverScope(driver, scope);
        return this._redactForNonAdmin(driver, user);
    }

    async applyPublic(driverData) {
        const cleanName = String(driverData?.name || '').trim();
        const cleanPhone = String(driverData?.phone || '').trim();
        const cleanEmail = driverData?.email ? String(driverData.email).trim().toLowerCase() : null;
        const rawPass = driverData?.password ? String(driverData.password).trim() : '';

        if (!cleanName || cleanName.length < 2) {
            throw new AppError('Driver full name is required', 400);
        }
        if (!cleanPhone || cleanPhone.length < 5) {
            throw new AppError('Driver phone number is required', 400);
        }

        const rawDigits = cleanPhone.replace(/\D/g, '');
        const normPhone = (rawDigits.startsWith('880') && rawDigits.length >= 13) ? `0${rawDigits.slice(3)}` : (rawDigits.startsWith('01') && rawDigits.length === 11 ? rawDigits : cleanPhone);
        const phoneCandidates = [...new Set([cleanPhone, rawDigits, normPhone, normPhone.startsWith('01') ? `88${normPhone}` : normPhone, normPhone.startsWith('01') ? `+88${normPhone}` : normPhone].filter(Boolean))];
        const existingDriver = await driversRepo.findByPhone(cleanPhone) || await db.queryOne(
            `SELECT * FROM drivers WHERE phone IN (${phoneCandidates.map(() => '?').join(', ')}) LIMIT 1`,
            phoneCandidates
        );
        if (existingDriver) {
            throw new AppError(`A driver application with phone ${cleanPhone} is already registered.`, 409);
        }

        const phPlaceholders = phoneCandidates.map(() => '?').join(', ');
        const existingUser = await db.queryOne(
            `SELECT id FROM users WHERE phone IN (${phPlaceholders}) OR LOWER(username) = LOWER(?)${cleanEmail ? ' OR LOWER(email) = LOWER(?)' : ''}`,
            cleanEmail ? [...phoneCandidates, cleanPhone, cleanEmail] : [...phoneCandidates, cleanPhone]
        );
        if (existingUser) {
            throw new AppError('An account with this phone number or email already exists. Please sign in instead.', 409);
        }

        const id = `drv-${randomUUID().slice(0, 8)}`;
        const createdAt = new Date().toISOString();
        const username = cleanPhone;
        const passToHash = rawPass.length >= 6 ? rawPass : randomUUID();
        const hashedPass = await bcrypt.hash(passToHash, 10);

        const created = await db.transaction(async (tx) => {
            await tx.execute(
                `INSERT INTO users (id, name, username, email, password, role, status, emailVerified, phone, createdAt)
                 VALUES (?, ?, ?, ?, ?, 'driver', 'pending', 1, ?, ?)`,
                [id, cleanName, username, cleanEmail || null, hashedPass, cleanPhone, createdAt]
            );

            await tx.execute(
                `INSERT INTO drivers (
                    id, name, phone, licenseNumber, nidNumber, vehicleAssigned, status,
                    rating, totalTrips, createdAt, ownerId, organizationId, userId, approvalStatus,
                    registrationCase, photo, permanentAddress, presentAddress, nidFront, nidBack, licensePhoto, licenseExpiry, emergencyPhone
                ) VALUES (?, ?, ?, ?, ?, ?, 'offline', 5.0, 0, ?, NULL, NULL, ?, 'pending', 'solo', ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    id,
                    cleanName,
                    cleanPhone,
                    driverData.licenseNumber ? String(driverData.licenseNumber).trim().toUpperCase() : `DL-DH-${Math.floor(10000 + Math.random() * 90000)}`,
                    driverData.nidNumber ? cryptoVault.encryptField(String(driverData.nidNumber).trim()) : null,
                    driverData.vehicleAssigned ? String(driverData.vehicleAssigned).trim() : 'Seeking Assigned Car',
                    createdAt,
                    id,
                    driverData.photo || null,
                    driverData.permanentAddress || null,
                    driverData.presentAddress || null,
                    driverData.nidFront || null,
                    driverData.nidBack || null,
                    driverData.licensePhoto || null,
                    driverData.licenseExpiry || null,
                    driverData.emergencyPhone || null
                ]
            );

            await tx.execute(
                `INSERT INTO notifications (id, userId, title, message, type, isRead, createdAt)
                 VALUES (?, 'admin', ?, ?, 'warning', 0, ?)`,
                [
                    `notif-${randomUUID().slice(0, 8)}`,
                    'New Solo Driver Application',
                    `${cleanName} (${cleanPhone}) submitted a chauffeur application — pending Admin approval.`,
                    createdAt
                ]
            );

            return await tx.queryOne('SELECT * FROM drivers WHERE id = ?', [id]);
        });

        await cache.delPattern('fleet:*');
        const redactedBroadcast = this._redactForNonAdmin(created, { role: 'public' });
        await eventBus.publish('driver:registered', redactedBroadcast, { room: 'admin', broadcastWs: true });
        if (this.io) {
            this.io.to('admin').emit('driver_registered', redactedBroadcast);
        }

        return {
            driver: redactedBroadcast,
            loginUsername: username,
            userId: id
        };
    }

    async registerDriver(driverData, user = null) {
        const { name, phone, licenseNumber, nidNumber, vehicleAssigned, rating = 5.0, status = 'available' } = driverData;

        if (!name || !name.trim()) {
            throw new AppError('Driver name is required', 400);
        }
        if (!phone || !phone.trim()) {
            throw new AppError('Driver phone number is required', 400);
        }

        const existing = await driversRepo.findByPhone(phone.trim());
        if (existing) {
            throw new AppError(`Driver with phone ${phone} is already registered`, 409);
        }

        const id = `drv-${randomUUID().slice(0, 8)}`;
        const createdAt = new Date().toISOString();
        const isAdmin = user?.role === 'admin';
        const scope = await this._resolveOwnerScope(user);
        if (user?.role === 'driver' && scope?.organizationId) {
            throw new AppError('Forbidden: Organization employee drivers cannot register new drivers under the agency.', 403);
        }

        let resolvedVehicleId = driverData.vehicleId ? String(driverData.vehicleId).trim() : null;
        let resolvedVehicleAssigned = vehicleAssigned ? vehicleAssigned.trim() : null;
        if (resolvedVehicleId) {
            const veh = await db.queryOne('SELECT id, name, ownerId, organizationId FROM inventory WHERE id = ? AND deletedAt IS NULL', [resolvedVehicleId]);
            if (!veh) throw new AppError('Assigned vehicle not found', 404);
            if (!isAdmin) {
                const ownsVeh = (veh.ownerId && veh.ownerId === scope?.ownerId) || (scope?.organizationId && veh.organizationId === scope.organizationId);
                if (!ownsVeh) throw new AppError('Forbidden: You can only assign your own vehicles.', 403);
            }
            resolvedVehicleAssigned = veh.name || resolvedVehicleAssigned;
        }

        // Ensure linked driver login account exists and bind drivers.userId
        let linkedUserId = null;
        try {
            const cleanDigits = phone.replace(/\D/g, '').slice(-8);
            const username = `driver_${cleanDigits || randomUUID().slice(0, 6)}`;
            const rawPass = driverData?.password ? String(driverData.password).trim() : '';
            const existingUser = await db.queryOne(
                'SELECT id, role, organizationId FROM users WHERE (LOWER(username) = LOWER(?) OR phone = ?) AND deletedAt IS NULL',
                [username, phone.trim()]
            );
            if (existingUser) {
                if (existingUser.role !== 'driver') {
                    throw new AppError('Phone number already belongs to a non-driver account.', 409);
                }
                if (!isAdmin && scope?.organizationId && existingUser.organizationId && existingUser.organizationId !== scope.organizationId) {
                    throw new AppError('Driver account is already linked to another organization.', 409);
                }
                linkedUserId = existingUser.id;
                await db.execute("UPDATE users SET status = ? WHERE id = ? AND status IN ('suspended', 'deactivated')", [isAdmin ? 'active' : 'pending', existingUser.id]).catch(() => {});
            } else {
                const passToHash = rawPass.length >= 6 ? rawPass : randomUUID();
                const hashedPass = await bcrypt.hash(passToHash, 10);
                await db.execute(
                    `INSERT INTO users (id, name, username, password, role, status, emailVerified, phone, organizationId, createdAt)
                     VALUES (?, ?, ?, ?, 'driver', ?, 1, ?, ?, ?)`,
                    [id, name.trim(), username, hashedPass, isAdmin ? 'active' : 'pending', phone.trim(), isAdmin ? (driverData.organizationId || null) : (scope?.organizationId || null), createdAt]
                );
                linkedUserId = id;
            }
        } catch (e) {
            if (e instanceof AppError) throw e;
            console.warn('[DriversService] Driver user sync warning:', e.message);
        }

        const created = await driversRepo.create({
            id,
            name: name.trim(),
            phone: phone.trim(),
            licenseNumber: licenseNumber ? licenseNumber.trim().toUpperCase() : null,
            licenseExpiry: driverData.licenseExpiry ? String(driverData.licenseExpiry).trim() : null,
            nidNumber: nidNumber ? nidNumber.trim() : null,
            emergencyPhone: driverData.emergencyPhone ? String(driverData.emergencyPhone).trim() : null,
            permanentAddress: driverData.permanentAddress ? String(driverData.permanentAddress).trim() : null,
            presentAddress: driverData.presentAddress ? String(driverData.presentAddress).trim() : null,
            photo: driverData.photo || null,
            licensePhoto: driverData.licensePhoto || null,
            nidFront: driverData.nidFront || null,
            nidBack: driverData.nidBack || null,
            vehicleId: resolvedVehicleId,
            vehicleAssigned: resolvedVehicleAssigned,
            status,
            rating: parseFloat(rating) || 5.0,
            totalTrips: 0,
            createdAt,
            ownerId: isAdmin ? (driverData.ownerId || null) : (scope?.ownerId || null),
            organizationId: isAdmin ? (driverData.organizationId || null) : (scope?.organizationId || null),
            userId: linkedUserId,
            approvalStatus: isAdmin ? 'approved' : 'pending',
            registrationCase: (scope?.organizationId || driverData.organizationId) ? 'case_3' : 'case_2'
        });

        if (resolvedVehicleId) {
            await db.execute(
                'UPDATE inventory SET primaryDriverId = COALESCE(primaryDriverId, ?) WHERE id = ?',
                [id, resolvedVehicleId]
            ).catch(() => { });
        }

        await cache.delPattern('fleet:*');
        const safeCreated = this._redactForNonAdmin(created, user);

        await eventBus.publish('driver:registered', safeCreated, {
            room: 'admin',
            broadcastWs: true
        });
        if (created.ownerId) {
            await eventBus.publish('driver:updated', safeCreated, { room: `owner_${created.ownerId}`, broadcastWs: true });
        }

        if (this.io) {
            this.io.to('admin').emit('driver_registered', safeCreated);
        }

        return safeCreated;
    }

    async updateDriver(id, data, user = null) {
        const existing = await driversRepo.findById(id);
        if (!existing) throw new AppError('Driver not found', 404);
        const scope = await this._resolveOwnerScope(user);
        this._assertDriverScope(existing, scope);

        const updates = {};
        if (data.name !== undefined) updates.name = String(data.name).trim();
        if (data.phone !== undefined) {
            const cleanPhone = String(data.phone).trim();
            const phoneDup = await db.queryOne('SELECT id FROM drivers WHERE phone = ? AND id != ? AND deletedAt IS NULL', [cleanPhone, id]);
            if (phoneDup) throw new AppError(`Another driver is already registered with phone ${cleanPhone}`, 409);
            updates.phone = cleanPhone;
        }
        if (data.licenseNumber !== undefined) updates.licenseNumber = data.licenseNumber ? String(data.licenseNumber).trim().toUpperCase() : null;
        if (data.licenseExpiry !== undefined) updates.licenseExpiry = data.licenseExpiry ? String(data.licenseExpiry).trim() : null;
        if (data.nidNumber !== undefined && String(data.nidNumber || '').trim()) updates.nidNumber = String(data.nidNumber).trim();
        if (data.emergencyPhone !== undefined) updates.emergencyPhone = data.emergencyPhone ? String(data.emergencyPhone).trim() : null;
        if (data.permanentAddress !== undefined) updates.permanentAddress = data.permanentAddress ? String(data.permanentAddress).trim() : null;
        if (data.presentAddress !== undefined) updates.presentAddress = data.presentAddress ? String(data.presentAddress).trim() : null;
        if (data.photo !== undefined && !(typeof data.photo === 'string' && /^\/api\/media\//i.test(data.photo.trim()))) {
            updates.photo = data.photo || null;
        }
        for (const k of ['licensePhoto', 'nidFront', 'nidBack']) {
            if (data[k] !== undefined) {
                const isBlank = data[k] === null || data[k] === '';
                const hasExistingBlob = typeof existing[k] === 'string' && existing[k].startsWith('data:');
                if (!(isBlank && hasExistingBlob)) {
                    updates[k] = data[k] || null;
                }
            }
        }
        if (data.status !== undefined) updates.status = data.status;

        if (data.vehicleId !== undefined) {
            if (data.vehicleId) {
                const veh = await db.queryOne('SELECT id, name, ownerId, organizationId FROM inventory WHERE id = ? AND deletedAt IS NULL', [data.vehicleId]);
                if (!veh) throw new AppError('Assigned vehicle not found', 404);
                if (user?.role !== 'admin') {
                    const ownsVeh = (veh.ownerId && veh.ownerId === scope?.ownerId) || (scope?.organizationId && veh.organizationId === scope.organizationId);
                    if (!ownsVeh) throw new AppError('Forbidden: You can only assign your own vehicles.', 403);
                }
                updates.vehicleId = veh.id;
                updates.vehicleAssigned = veh.name;
                await db.execute('UPDATE inventory SET primaryDriverId = NULL WHERE primaryDriverId = ? AND id != ?', [id, veh.id]).catch(() => { });
                await db.execute('UPDATE inventory SET primaryDriverId = ? WHERE id = ?', [id, veh.id]).catch(() => { });
            } else {
                updates.vehicleId = null;
                updates.vehicleAssigned = data.vehicleAssigned !== undefined ? (data.vehicleAssigned || null) : null;
                await db.execute('UPDATE inventory SET primaryDriverId = NULL WHERE primaryDriverId = ?', [id]).catch(() => { });
            }
        } else if (data.vehicleAssigned !== undefined) {
            updates.vehicleAssigned = data.vehicleAssigned ? String(data.vehicleAssigned).trim() : null;
        }

        const updated = await driversRepo.update(id, updates);

        if (existing.userId && (updates.name || updates.phone)) {
            await db.execute(
                'UPDATE users SET name = COALESCE(?, name), phone = COALESCE(?, phone) WHERE id = ?',
                [updates.name || null, updates.phone || null, existing.userId]
            ).catch(() => { });
        }

        await cache.delPattern('fleet:*');
        const safeUpdated = this._redactForNonAdmin(updated, user);
        await eventBus.publish('driver:updated', safeUpdated, { room: 'admin', broadcastWs: true });
        if (updated?.ownerId) {
            await eventBus.publish('driver:updated', safeUpdated, { room: `owner_${updated.ownerId}`, broadcastWs: true });
        }
        return safeUpdated;
    }

    async deleteDriver(id, user = null) {
        const existing = await driversRepo.findById(id);
        if (!existing) throw new AppError('Driver not found', 404);
        const scope = await this._resolveOwnerScope(user);
        this._assertDriverScope(existing, scope);

        if (user?.role !== 'admin' && existing.userId && existing.userId === user.userId) {
            throw new AppError('Cannot delete your own primary driver profile.', 400);
        }

        await db.transaction(async (tx) => {
            await tx.execute('UPDATE inventory SET primaryDriverId = NULL WHERE primaryDriverId = ?', [id]);
            await tx.execute(
                'UPDATE drivers SET deletedAt = ?, deletedBy = ? WHERE id = ?',
                [new Date().toISOString(), user?.userId || null, id]
            );
            if (existing.userId) {
                await tx.execute(
                    "UPDATE users SET status = 'suspended', tokenVersion = COALESCE(tokenVersion, 1) + 1 WHERE id = ? AND role = 'driver'",
                    [existing.userId]
                );
            }
        });
        if (existing.userId) {
            await cache.del(`auth:user:${existing.userId}`);
            eventBus.publish('session:revoked', { userId: existing.userId, reason: 'driver_deleted' }, { room: `user_${existing.userId}`, broadcastWs: true });
        }
        await cache.delPattern('inventory:*');
        await cache.delPattern('fleet:*');

        await eventBus.publish('driver:updated', { id, deleted: true }, { room: 'admin', broadcastWs: true });
        if (existing.ownerId) {
            await eventBus.publish('driver:updated', { id, deleted: true }, { room: `owner_${existing.ownerId}`, broadcastWs: true });
        }
        return { success: true };
    }

    async updateStatus(id, status, user = null) {
        const validStatuses = ['available', 'on_trip', 'offline', 'suspended'];
        if (!validStatuses.includes(status)) {
            throw new AppError(`Invalid status: ${status}. Must be one of: ${validStatuses.join(', ')}`, 400);
        }
        const existing = await driversRepo.findById(id);
        if (!existing) {
            throw new AppError('Driver not found', 404);
        }
        const scope = await this._resolveOwnerScope(user);
        this._assertDriverScope(existing, scope);

        if (user?.role !== 'admin' && (status === 'suspended' || existing.status === 'suspended')) {
            throw new AppError('Forbidden: Only administrators can suspend or unsuspend a driver.', 403);
        }

        const updated = await driversRepo.updateStatus(id, status);
        if (!updated) {
            throw new AppError('Driver not found', 404);
        }
        if (status === 'suspended' && existing.userId) {
            await db.execute(
                "UPDATE users SET status = 'suspended', tokenVersion = COALESCE(tokenVersion, 1) + 1 WHERE id = ? AND role = 'driver'",
                [existing.userId]
            );
            await cache.del(`auth:user:${existing.userId}`);
            eventBus.publish('session:revoked', { userId: existing.userId, reason: 'driver_suspended' }, { room: `user_${existing.userId}`, broadcastWs: true });
        }

        const safeUpdated = this._redactForNonAdmin(updated, { role: 'owner' });
        if (this.io) {
            this.io.to('admin').emit('driver_status_updated', safeUpdated);
            if (updated.ownerId) {
                this.io.to(`owner_${updated.ownerId}`).emit('driver_status_updated', safeUpdated);
            }
        }

        return this._redactForNonAdmin(updated, user);
    }
}

module.exports = new DriversService();
