const platformService = require('./platform.service');

class PlatformController {
    async listPlans(req, res, next) {
        try {
            const plans = await platformService.listPlans();
            res.json({ success: true, count: plans.length, plans });
        } catch (err) { next(err); }
    }

    async createPlan(req, res, next) {
        try {
            const plan = await platformService.createPlan(req.body);
            res.status(201).json({ success: true, plan });
        } catch (err) { next(err); }
    }

    async updatePlan(req, res, next) {
        try {
            const plan = await platformService.updatePlan(req.params.id, req.body);
            res.json({ success: true, plan });
        } catch (err) { next(err); }
    }

    async deletePlan(req, res, next) {
        try {
            await platformService.deletePlan(req.params.id);
            res.json({ success: true, message: 'Plan deleted successfully' });
        } catch (err) { next(err); }
    }

    async listPartnerSubs(req, res, next) {
        try {
            const subscriptions = await platformService.listPartnerSubscriptions();
            res.json({ success: true, count: subscriptions.length, subscriptions });
        } catch (err) { next(err); }
    }

    async assignPartnerSub(req, res, next) {
        try {
            const subscription = await platformService.assignPartnerSubscription(req.body);
            res.status(201).json({ success: true, subscription });
        } catch (err) { next(err); }
    }

    async remindPartnerSub(req, res, next) {
        try {
            const result = await platformService.remindPartnerSubscription(req.params.id, req.body?.ownerName || '');
            res.json(result);
        } catch (err) { next(err); }
    }

    async getSettings(req, res, next) {
        try {
            const settings = await platformService.getSettings();
            res.json({ success: true, settings });
        } catch (err) { next(err); }
    }

    async updateSettings(req, res, next) {
        try {
            const settings = await platformService.updateSettings(req.body, req.user);
            res.json({ success: true, message: 'Platform settings published live', settings });
        } catch (err) { next(err); }
    }

    async listPayouts(req, res, next) {
        try {
            const payouts = await platformService.listPayouts(req.user);
            res.json({ success: true, count: payouts.length, payouts });
        } catch (err) { next(err); }
    }

    async markBookingPaid(req, res, next) {
        try {
            const payout = await platformService.markBookingPaid(req.params.bookingId, req.body || {}, req.user);
            res.json({ success: true, message: 'Owner payout marked as Paid', payout });
        } catch (err) { next(err); }
    }

    async getUrgentAlerts(req, res, next) {
        try {
            const alerts = await platformService.getUrgentAlerts();
            res.json({ success: true, count: alerts.length, alerts });
        } catch (err) { next(err); }
    }
}

module.exports = new PlatformController();
