const express = require('express');
const router = express.Router();
const telemetryController = require('./telemetry.controller');
const { authGuard, requireRole, requireCapability } = require('../../middlewares/authGuard');

// Admin-only system telemetry endpoint (protects pool/cache/runtime internals)
router.get('/', authGuard, requireRole('admin'), requireCapability('settings_manage', 'analytics_read'), telemetryController.getMetrics);

module.exports = router;
