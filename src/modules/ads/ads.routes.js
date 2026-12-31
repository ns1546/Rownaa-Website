const express = require('express');
const adsController = require('./ads.controller');
const { authGuard, requireRole, requireCapability } = require('../../middlewares/authGuard');
const { validate } = require('../../middlewares/validator');
const { adsConfigSchema } = require('../../../shared/validations');

const router = express.Router();

// Safe storefront tracking IDs only (ZERO secrets/tokens/internal IDs ever included)
router.get('/public', (req, res, next) => adsController.getPublicTags(req, res, next));

// Strictly Super-Admin / Settings-Capable Ads Management & Encrypted Credential Vault
router.get('/config', authGuard, requireRole('admin'), requireCapability('settings_manage'), (req, res, next) => adsController.getAdminConfig(req, res, next));
router.put('/config', authGuard, requireRole('admin'), requireCapability('settings_manage'), validate(adsConfigSchema), (req, res, next) => adsController.updateAdminConfig(req, res, next));
router.post('/meta/test-capi', authGuard, requireRole('admin'), requireCapability('settings_manage'), (req, res, next) => adsController.sendMetaTestCapi(req, res, next));
router.post('/google/validate', authGuard, requireRole('admin'), requireCapability('settings_manage'), (req, res, next) => adsController.validateGoogleAds(req, res, next));
router.get('/security-audit', authGuard, requireRole('admin'), requireCapability('settings_manage'), (req, res, next) => adsController.getSecurityAudit(req, res, next));

module.exports = router;
