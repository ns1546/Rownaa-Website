const express = require('express');
const smsController = require('./sms.controller');
const { authGuard, requireRole } = require('../../middlewares/authGuard');

const router = express.Router();

router.get('/logs', authGuard, requireRole('admin'), (req, res, next) => smsController.getLogs(req, res, next));
router.post('/dispatch', authGuard, requireRole('admin'), (req, res, next) => smsController.dispatch(req, res, next));

module.exports = router;
