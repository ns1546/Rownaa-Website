const express = require('express');
const pricingController = require('./pricing.controller');
const { authGuard, optionalAuth, requireCapability } = require('../../middlewares/authGuard');
const { validate } = require('../../middlewares/validator');
const { calculatePricingSchema } = require('../../../shared/validations');

const router = express.Router();

router.get('/', optionalAuth, (req, res, next) => pricingController.getConfig(req, res, next));
router.post('/', authGuard, requireCapability('pricing_manage'), (req, res, next) => pricingController.updateConfig(req, res, next));
router.put('/', authGuard, requireCapability('pricing_manage'), (req, res, next) => pricingController.updateConfig(req, res, next));
router.put('/config', authGuard, requireCapability('pricing_manage'), (req, res, next) => pricingController.updateConfig(req, res, next));
router.post('/calculate', validate(calculatePricingSchema), (req, res, next) => pricingController.calculate(req, res, next));
router.get('/health', (req, res) => res.json({ status: 'ok', service: 'pricing-service' }));

module.exports = router;
