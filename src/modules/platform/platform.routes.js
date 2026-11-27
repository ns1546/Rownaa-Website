const express = require('express');
const platformController = require('./platform.controller');
const { authGuard, requireRole } = require('../../middlewares/authGuard');

function createSubscriptionsRouter() {
    const router = express.Router();
    router.get('/plans', (req, res, next) => platformController.listPlans(req, res, next));
    router.post('/plans', authGuard, requireRole('admin'), (req, res, next) => platformController.createPlan(req, res, next));
    router.put('/plans/:id', authGuard, requireRole('admin'), (req, res, next) => platformController.updatePlan(req, res, next));
    router.delete('/plans/:id', authGuard, requireRole('admin'), (req, res, next) => platformController.deletePlan(req, res, next));

    router.get('/partners', authGuard, requireRole('admin'), (req, res, next) => platformController.listPartnerSubs(req, res, next));
    router.post('/partners/assign', authGuard, requireRole('admin'), (req, res, next) => platformController.assignPartnerSub(req, res, next));
    router.post('/partners/:id/remind', authGuard, requireRole('admin'), (req, res, next) => platformController.remindPartnerSub(req, res, next));
    return router;
}

function createSettingsRouter() {
    const router = express.Router();
    router.get('/', (req, res, next) => platformController.getSettings(req, res, next));
    router.put('/', authGuard, requireRole('admin'), (req, res, next) => platformController.updateSettings(req, res, next));
    return router;
}

function createPayoutsRouter() {
    const router = express.Router();
    router.get('/', authGuard, requireRole('admin', 'owner'), (req, res, next) => platformController.listPayouts(req, res, next));
    router.post('/:bookingId/mark-paid', authGuard, requireRole('admin'), (req, res, next) => platformController.markBookingPaid(req, res, next));
    return router;
}

function createAlertsRouter() {
    const router = express.Router();
    router.get('/urgent', authGuard, requireRole('admin'), (req, res, next) => platformController.getUrgentAlerts(req, res, next));
    return router;
}

module.exports = {
    subscriptionsRoutes: createSubscriptionsRouter(),
    settingsRoutes: createSettingsRouter(),
    payoutsRoutes: createPayoutsRouter(),
    alertsRoutes: createAlertsRouter()
};
