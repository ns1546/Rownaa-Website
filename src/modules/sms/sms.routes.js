const express = require('express');
const smsController = require('./sms.controller');
const { authGuard, requireRole, requireCapability } = require('../../middlewares/authGuard');
const { validate } = require('../../middlewares/validator');
const { smsDispatchSchema } = require('../../../shared/validations');

const router = express.Router();

router.get('/logs', authGuard, requireRole('admin'), requireCapability('bookings_manage', 'settings_manage'), (req, res, next) => smsController.getLogs(req, res, next));
router.post('/dispatch', authGuard, requireRole('admin'), requireCapability('bookings_manage', 'settings_manage'), validate(smsDispatchSchema), (req, res, next) => smsController.dispatch(req, res, next));

module.exports = router;
