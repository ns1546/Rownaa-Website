const { randomUUID } = require('crypto');
const platformRepo = require('./platform.repository');
const db = require('../../config/db');
const { AppError } = require('../../middlewares/errorHandler');

const DEFAULT_SETTINGS = {
    services: {
        airport: true,
        hourly: true,
        intercity: true,
        corporate: true,
        tour: true,
        ambulance: true,
        event_wedding: true
    },
    homepage: {
        headline: 'Rent your desired car',
        subtext: 'Anywhere you are headed.',
        bannerImage: ''
    },
    notifications: {
        adminNewBookingEmail: true,
        adminNewRegEmail: true,
        smsCustomerConfirm: true,
        smsTripStarted: true
    }
};

class PlatformService {
    // --- Subscription Plans ---
    async listPlans() {
        return await platformRepo.listPlans();
    }

    async createPlan(data) {
        const name = String(data.name || '').trim();
        const price = String(data.price || '').trim();
        if (!name || !price) throw new AppError('Plan name and price are required', 400);

        const now = new Date().toISOString();
        return await platformRepo.createPlan({
            id: `plan-${randomUUID().slice(0, 8)}`,
            name,
            price,
            duration: String(data.duration || '1 Month').trim(),
            carLimit: String(data.carLimit || data.limit || 'Unlimited').trim(),
            priority: String(data.priority || 'Standard (0)').trim(),
            status: data.status || 'Active',
            createdAt: now,
            updatedAt: now
        });
    }

    async updatePlan(id, data) {
        const existing = await platformRepo.findPlanById(id);
        if (!existing) throw new AppError('Subscription plan not found', 404);
        return await platformRepo.updatePlan(id, {
            name: data.name !== undefined ? String(data.name).trim() : existing.name,
            price: data.price !== undefined ? String(data.price).trim() : existing.price,
            duration: data.duration !== undefined ? String(data.duration).trim() : existing.duration,
            carLimit: (data.carLimit ?? data.limit) !== undefined ? String(data.carLimit ?? data.limit).trim() : existing.carLimit,
            priority: data.priority !== undefined ? String(data.priority).trim() : existing.priority,
            status: data.status !== undefined ? String(data.status).trim() : existing.status
        });
    }

    async deletePlan(id) {
        const deleted = await platformRepo.deletePlan(id);
        if (!deleted) throw new AppError('Subscription plan not found', 404);
        return { success: true };
    }

    // --- Partner Subscriptions ---
    async listPartnerSubscriptions() {
        const existing = await platformRepo.listPartnerSubscriptions();
        if (existing.length > 0) return existing;

        // Dynamically derive baseline partner list from real owner accounts if no explicit subscriptions yet
        const owners = await db.queryAll("SELECT id, name, username, status, createdAt FROM users WHERE role = 'owner' ORDER BY createdAt DESC");
        return owners.map(o => ({
            id: `sub-${o.id}`,
            ownerId: o.id,
            ownerName: o.name || o.username || 'Fleet Partner',
            planId: 'plan-1',
            planName: 'Base Tier',
            startedAt: o.createdAt || new Date().toISOString(),
            expiresAt: 'Unlimited',
            status: o.status === 'approved' || o.status === 'active' ? 'Active' : 'Pending',
            lastRemindedAt: null
        }));
    }

    async assignPartnerSubscription(data) {
        const ownerId = data.ownerId || null;
        let ownerName = String(data.ownerName || '').trim();
        if (ownerId && !ownerName) {
            const owner = await db.queryOne('SELECT name, username FROM users WHERE id = ?', [ownerId]);
            ownerName = owner ? (owner.name || owner.username) : 'Fleet Partner';
        }
        if (!ownerName) throw new AppError('Partner name or ownerId is required', 400);

        const plan = data.planId ? await platformRepo.findPlanById(data.planId) : null;
        const planName = plan ? plan.name : String(data.planName || 'Premium Agency');
        const now = new Date();
        const expires = data.expiresAt || new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

        return await platformRepo.upsertPartnerSub({
            id: data.id || `sub-${ownerId || randomUUID().slice(0, 8)}`,
            ownerId,
            ownerName,
            planId: plan ? plan.id : (data.planId || 'plan-2'),
            planName,
            startedAt: data.startedAt || now.toISOString().slice(0, 10),
            expiresAt: expires,
            status: data.status || 'Active',
            lastRemindedAt: null,
            createdAt: now.toISOString()
        });
    }

    async remindPartnerSubscription(subId, fallbackPartnerName = '') {
        const now = new Date().toISOString();
        let sub = await platformRepo.findPartnerSubById(subId);
        let ownerId = sub?.ownerId || null;
        let ownerName = sub?.ownerName || fallbackPartnerName || 'Fleet Partner';
        let ownerPhone = 'Partner Portal';

        if (!sub && subId.startsWith('sub-')) {
            ownerId = subId.slice(4);
        }
        if (ownerId) {
            const owner = await db.queryOne('SELECT id, name, phone FROM users WHERE id = ?', [ownerId]);
            if (owner) {
                ownerName = owner.name || ownerName;
                ownerPhone = owner.phone || ownerPhone;
            }
        }

        if (sub) {
            await platformRepo.markPartnerReminded(sub.id, now);
        }

        // Persist real notification & SMS dispatch log
        if (ownerId) {
            await db.execute(
                `INSERT INTO notifications (id, userId, title, message, type, isRead, createdAt)
                 VALUES (?, ?, ?, ?, 'warning', 0, ?)`,
                [`ntf-${randomUUID().slice(0, 8)}`, ownerId, 'Subscription Renewal Reminder', `Your Rownaa partner subscription (${sub?.planName || 'Partner Plan'}) is due for renewal.`, now]
            );
        }
        await db.execute(
            `INSERT INTO sms_logs (id, recipient, recipientRole, message, type, status, createdAt)
             VALUES (?, ?, 'owner', ?, 'subscription_reminder', 'Delivered', ?)`,
            [`sms-${randomUUID().slice(0, 8)}`, ownerPhone, `Rownaa Reminder: Hi ${ownerName}, please renew your partner subscription to keep priority fleet listing active.`, now]
        );

        return { success: true, ownerName, remindedAt: now };
    }

    // --- Platform Settings / CMS / Notification Triggers ---
    async getSettings() {
        const stored = await platformRepo.getAllSettings();
        return {
            services: { ...DEFAULT_SETTINGS.services, ...(stored.services || {}) },
            homepage: { ...DEFAULT_SETTINGS.homepage, ...(stored.homepage || {}) },
            notifications: { ...DEFAULT_SETTINGS.notifications, ...(stored.notifications || {}) }
        };
    }

    async updateSettings(payload, adminUser) {
        const current = await this.getSettings();
        const updatedBy = adminUser?.userId || 'admin';

        if (payload.services && typeof payload.services === 'object') {
            await platformRepo.setSetting('services', { ...current.services, ...payload.services }, updatedBy);
        }
        if (payload.homepage && typeof payload.homepage === 'object') {
            await platformRepo.setSetting('homepage', { ...current.homepage, ...payload.homepage }, updatedBy);
        }
        if (payload.notifications && typeof payload.notifications === 'object') {
            await platformRepo.setSetting('notifications', { ...current.notifications, ...payload.notifications }, updatedBy);
        }
        return await this.getSettings();
    }

    // --- Owner Payouts Settlement ---
    async listPayouts(user) {
        const ownerId = user?.role === 'owner' ? user.userId : null;
        return await platformRepo.listPayouts(ownerId);
    }

    async markBookingPaid(bookingId, { method = 'Bank/bKash', reference = '' }, adminUser) {
        const booking = await db.queryOne('SELECT * FROM bookings WHERE id = ?', [bookingId]);
        if (!booking) throw new AppError('Booking not found', 404);

        const carFare = (booking.carFare !== undefined && booking.carFare !== null)
            ? Number(booking.carFare)
            : (parseInt(String(booking.price || '0').replace(/[^0-9]/g, ''), 10) || 0);
        const commission = Math.round(carFare * 0.10);
        const netAmount = Math.max(0, carFare - commission);
        const now = new Date().toISOString();

        const payout = await platformRepo.createOrUpdatePayout({
            id: `pay-${randomUUID().slice(0, 8)}`,
            bookingId,
            ownerId: booking.ownerId || null,
            carFare,
            commission,
            netAmount,
            method: String(method || 'Bank/bKash').trim(),
            reference: String(reference || `TXN-${bookingId.slice(0, 8).toUpperCase()}`).trim(),
            status: 'Paid',
            paidAt: now,
            paidBy: adminUser?.userId || 'admin',
            createdAt: now
        });

        // Notify owner about payout settlement
        if (booking.ownerId) {
            await db.execute(
                `INSERT INTO notifications (id, userId, title, message, type, isRead, createdAt)
                 VALUES (?, ?, ?, ?, 'success', 0, ?)`,
                [
                    `ntf-${randomUUID().slice(0, 8)}`,
                    booking.ownerId,
                    'Payout Settled',
                    `৳${netAmount.toLocaleString()} net payout for booking #${bookingId.slice(0, 8)} has been settled via ${payout.method} (Ref: ${payout.reference}).`,
                    now
                ]
            );
        }

        return payout;
    }

    // --- Live Urgent Operational Alerts (No Hardcoded Fake Plates) ---
    async getUrgentAlerts() {
        const alerts = [];
        const now = Date.now();
        const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

        // 1. Check expiring / expired vehicle documents in SQLite
        const vehicles = await db.queryAll("SELECT id, name, registration, documentsJson, approvalStatus FROM inventory WHERE deletedAt IS NULL");
        for (const v of vehicles) {
            if (v.approvalStatus === 'pending') {
                alerts.push({
                    type: 'pending_vehicle',
                    severity: 'warning',
                    title: `Vehicle Pending Approval: ${v.name} (${v.registration || 'Plate N/A'})`,
                    message: `Vehicle "${v.name}" is awaiting Admin document verification before dispatch.`,
                    targetTab: 'regs',
                    entityId: v.id
                });
            }
            if (v.documentsJson) {
                try {
                    const docs = JSON.parse(v.documentsJson);
                    for (const [docKey, docVal] of Object.entries(docs || {})) {
                        if (docVal && docVal.expiry) {
                            const expMs = Date.parse(docVal.expiry);
                            if (!isNaN(expMs)) {
                                const diffDays = Math.ceil((expMs - now) / (24 * 60 * 60 * 1000));
                                if (diffDays <= 30) {
                                    const label = docKey.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase());
                                    alerts.push({
                                        type: 'doc_expiry',
                                        severity: diffDays <= 0 ? 'danger' : 'warning',
                                        title: diffDays <= 0
                                            ? `${label} Expired: ${v.registration || v.name}`
                                            : `${label} Expiring (${diffDays}d): ${v.registration || v.name}`,
                                        message: `${label} for ${v.name} (${v.registration || 'N/A'}) ${diffDays <= 0 ? 'expired on' : 'expires on'} ${docVal.expiry}.`,
                                        targetTab: 'regs',
                                        entityId: v.id
                                    });
                                }
                            }
                        }
                    }
                } catch (_) {}
            }
        }

        // 2. Check pending drivers
        const pendingDrivers = await db.queryAll("SELECT id, name, phone FROM drivers WHERE approvalStatus = 'pending'");
        for (const d of pendingDrivers) {
            alerts.push({
                type: 'pending_driver',
                severity: 'warning',
                title: `Driver Approval Needed: ${d.name}`,
                message: `Chauffeur ${d.name} (${d.phone}) is pending license & NID approval.`,
                targetTab: 'regs',
                entityId: d.id
            });
        }

        // 3. Check expiring partner subscriptions
        const subs = await platformRepo.listPartnerSubscriptions();
        for (const s of subs) {
            if (s.expiresAt && s.expiresAt !== 'Unlimited') {
                const expMs = Date.parse(s.expiresAt);
                if (!isNaN(expMs) && expMs - now <= THIRTY_DAYS_MS) {
                    const diffDays = Math.ceil((expMs - now) / (24 * 60 * 60 * 1000));
                    alerts.push({
                        type: 'sub_expiry',
                        severity: 'warning',
                        title: `Sub Expiring: ${s.ownerName} (${diffDays <= 0 ? 'Expired' : diffDays + ' days'})`,
                        message: `${s.ownerName} (${s.planName}) subscription expires on ${s.expiresAt}.`,
                        targetTab: 'subs',
                        entityId: s.id,
                        ownerName: s.ownerName
                    });
                }
            }
        }

        return alerts.slice(0, 15);
    }
}

module.exports = new PlatformService();
