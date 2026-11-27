const usersService = require('./users.service');

class UsersController {
    async getCustomers(req, res, next) {
        try {
            const customers = await usersService.getCustomers();
            res.json({ success: true, count: customers.length, customers });
        } catch (err) { next(err); }
    }

    async getOwners(req, res, next) {
        try {
            const owners = await usersService.getOwners();
            res.json({ success: true, count: owners.length, owners });
        } catch (err) { next(err); }
    }

    async getRegistrations(req, res, next) {
        try {
            const registrations = await usersService.getRegistrations();
            res.json({ success: true, count: registrations.length, registrations });
        } catch (err) { next(err); }
    }

    async getProfile(req, res, next) {
        try {
            const user = await usersService.getProfile(req.user.userId);
            res.json({ success: true, user });
        } catch (err) { next(err); }
    }

    async updateProfile(req, res, next) {
        try {
            // Zero-Trust IDOR protection: non-admins may ONLY update their own profile
            const targetUserId = (req.user.role === 'admin' && req.body.id) ? req.body.id : req.user.userId;
            if (!targetUserId) {
                return res.status(400).json({ success: false, error: 'User ID is required' });
            }
            const updated = await usersService.updateProfile(targetUserId, req.body);
            res.json({ success: true, message: 'Profile updated successfully', user: updated });
        } catch (err) { next(err); }
    }

    async savePayoutMethod(req, res, next) {
        try {
            const updated = await usersService.savePayoutMethod(req.user.userId, req.body || {});
            res.json({ success: true, message: 'Payout method saved successfully', user: updated });
        } catch (err) { next(err); }
    }

    async updateStatus(req, res, next) {
        try {
            const { id } = req.params;
            const { status } = req.body;
            const updated = await usersService.updateStatus(id, status);
            res.json({ success: true, message: `Status updated to ${updated.status}`, user: updated });
        } catch (err) { next(err); }
    }

    async listStaff(req, res, next) {
        try {
            const staff = await usersService.listStaff();
            res.json({ success: true, count: staff.length, staff });
        } catch (err) { next(err); }
    }

    async createStaff(req, res, next) {
        try {
            const member = await usersService.createStaff(req.body || {});
            res.status(201).json({ success: true, message: 'Staff access granted', staff: member });
        } catch (err) { next(err); }
    }

    async toggleStaffStatus(req, res, next) {
        try {
            const updated = await usersService.toggleStaffStatus(req.params.id, req.body?.status);
            res.json({ success: true, staff: updated });
        } catch (err) { next(err); }
    }

    async deleteStaff(req, res, next) {
        try {
            await usersService.deleteStaff(req.params.id);
            res.json({ success: true, message: 'Staff access revoked' });
        } catch (err) { next(err); }
    }
}

module.exports = new UsersController();
