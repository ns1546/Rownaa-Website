const express = require('express');
const platformController = require('./platform.controller');
const { authGuard, optionalAuth, requireRole, requireCapability, requireStaffCapIfAdmin } = require('../../middlewares/authGuard');
const { validate } = require('../../middlewares/validator');
const {
    wipeOperationalDataSchema,
    factoryResetChallengeSchema,
    factoryResetExecuteSchema,
    uploadRestoreSchema,
    createPlanSchema,
    updatePlanSchema,
    markPaidSchema,
    createPayoutRequestSchema,
    markPayoutRequestPaidSchema,
    customerPosterCreateSchema,
    customerPosterUpdateSchema
} = require('../../../shared/validations');

function createSubscriptionsRouter() {
    const router = express.Router();
    router.get('/plans', (req, res, next) => platformController.listPlans(req, res, next));
    router.post('/plans', authGuard, requireCapability('pricing_manage', 'settings_manage'), validate(createPlanSchema), (req, res, next) => platformController.createPlan(req, res, next));
    router.put('/plans/:id', authGuard, requireCapability('pricing_manage', 'settings_manage'), validate(updatePlanSchema), (req, res, next) => platformController.updatePlan(req, res, next));
    router.delete('/plans/:id', authGuard, requireCapability('pricing_manage', 'settings_manage'), (req, res, next) => platformController.deletePlan(req, res, next));

    router.get('/partners', authGuard, requireCapability('payments_manage', 'analytics_read'), (req, res, next) => platformController.listPartnerSubs(req, res, next));
    router.post('/partners/assign', authGuard, requireCapability('payments_manage', 'settings_manage'), (req, res, next) => platformController.assignPartnerSub(req, res, next));
    router.post('/partners/:id/remind', authGuard, requireCapability('payments_manage'), (req, res, next) => platformController.remindPartnerSub(req, res, next));
    return router;
}

function createSettingsRouter() {
    const router = express.Router();
    router.get('/', (req, res, next) => platformController.getSettings(req, res, next));
    router.put('/', authGuard, requireCapability('settings_manage'), (req, res, next) => platformController.updateSettings(req, res, next));
    router.get('/system/diagnostics', authGuard, requireCapability('settings_manage'), (req, res, next) => platformController.getSystemDiagnostics(req, res, next));
    router.get('/db/backups', authGuard, requireCapability('settings_manage'), (req, res, next) => platformController.listDatabaseBackups(req, res, next));
    router.post('/db/backup', authGuard, requireCapability('settings_manage'), (req, res, next) => platformController.triggerDatabaseBackup(req, res, next));
    router.post('/db/backups/:id/drill', authGuard, requireCapability('settings_manage'), (req, res, next) => platformController.runDatabaseRestoreDrill(req, res, next));
    router.post('/db/backups/:id/restore', authGuard, requireCapability('settings_manage'), (req, res, next) => platformController.restoreDatabaseBackup(req, res, next));
    router.post('/db/restore-upload', express.json({ limit: '25mb' }), authGuard, requireCapability('settings_manage'), validate(uploadRestoreSchema), (req, res, next) => platformController.restoreDatabaseFromUpload(req, res, next));
    router.post('/db/wipe', authGuard, requireCapability('settings_manage'), validate(wipeOperationalDataSchema), (req, res, next) => platformController.wipeOperationalData(req, res, next));
    router.post('/db/factory-reset/challenge', authGuard, requireCapability('settings_manage'), validate(factoryResetChallengeSchema), (req, res, next) => platformController.requestFactoryResetChallenge(req, res, next));
    router.post('/db/factory-reset/execute', authGuard, requireCapability('settings_manage'), validate(factoryResetExecuteSchema), (req, res, next) => platformController.executeFactoryReset(req, res, next));
    router.get('/db/backups/:id/download', authGuard, requireCapability('settings_manage'), (req, res, next) => platformController.downloadDatabaseBackup(req, res, next));
    router.get('/db/emergency-export', authGuard, requireCapability('settings_manage'), (req, res, next) => platformController.downloadEmergencyDataPack(req, res, next));
    router.get('/audit-logs', authGuard, requireCapability('settings_manage', 'analytics_read'), (req, res, next) => platformController.listAuditLogs(req, res, next));
    router.get('/security/overview', authGuard, requireCapability('settings_manage'), (req, res, next) => platformController.getSecurityOverview(req, res, next));
    router.get('/security/metrics', authGuard, requireCapability('settings_manage'), (req, res, next) => platformController.getSecurityMetrics(req, res, next));
    router.post('/security/errors/clear', authGuard, requireCapability('settings_manage'), (req, res, next) => platformController.clearTrackedErrors(req, res, next));
    router.get('/security/waf', authGuard, requireCapability('settings_manage'), (req, res, next) => platformController.getWafStatus(req, res, next));
    router.post('/security/waf/unban', authGuard, requireCapability('settings_manage'), (req, res, next) => platformController.unbanWafIp(req, res, next));
    router.post('/site-photos', express.json({ limit: '15mb' }), authGuard, requireCapability('settings_manage'), (req, res, next) => platformController.uploadSitePhoto(req, res, next));
    router.get('/posters', optionalAuth, (req, res, next) => platformController.listCustomerPosters(req, res, next));
    router.post('/posters', express.json({ limit: '15mb' }), authGuard, requireCapability('settings_manage'), validate(customerPosterCreateSchema), (req, res, next) => platformController.createCustomerPoster(req, res, next));
    router.put('/posters/:id', express.json({ limit: '15mb' }), authGuard, requireCapability('settings_manage'), validate(customerPosterUpdateSchema), (req, res, next) => platformController.updateCustomerPoster(req, res, next));
    router.delete('/posters/:id', authGuard, requireCapability('settings_manage'), (req, res, next) => platformController.deleteCustomerPoster(req, res, next));
    return router;
}

function createPayoutsRouter() {
    const router = express.Router();
    router.get('/admin-overview', authGuard, requireCapability('payments_manage', 'analytics_read'), (req, res, next) => platformController.getAdminPayoutOverview(req, res, next));
    router.get('/summary', authGuard, requireRole('admin', 'owner', 'driver'), requireStaffCapIfAdmin('payments_manage', 'analytics_read'), (req, res, next) => platformController.getEarningsSummary(req, res, next));
    router.get('/requests', authGuard, requireRole('admin', 'owner', 'driver'), requireStaffCapIfAdmin('payments_manage', 'analytics_read'), (req, res, next) => platformController.listPayoutRequests(req, res, next));
    router.post('/request', authGuard, requireRole('admin', 'owner', 'driver'), requireStaffCapIfAdmin('payments_manage'), validate(createPayoutRequestSchema), (req, res, next) => platformController.requestPayout(req, res, next));
    router.patch('/requests/:id/mark-paid', authGuard, requireCapability('payments_manage'), validate(markPayoutRequestPaidSchema), (req, res, next) => platformController.markPayoutRequestPaid(req, res, next));
    router.get('/', authGuard, requireRole('admin', 'owner', 'driver'), requireStaffCapIfAdmin('payments_manage', 'analytics_read'), (req, res, next) => platformController.listPayouts(req, res, next));
    router.post('/:bookingId/mark-paid', authGuard, requireCapability('payments_manage'), validate(markPaidSchema), (req, res, next) => platformController.markBookingPaid(req, res, next));
    return router;
}

function createAlertsRouter() {
    const router = express.Router();
    router.get('/urgent', authGuard, requireCapability('dashboard', 'bookings_read', 'fleet_read'), (req, res, next) => platformController.getUrgentAlerts(req, res, next));
    return router;
}

module.exports = {
    subscriptionsRoutes: createSubscriptionsRouter(),
    settingsRoutes: createSettingsRouter(),
    payoutsRoutes: createPayoutsRouter(),
    alertsRoutes: createAlertsRouter()
};
