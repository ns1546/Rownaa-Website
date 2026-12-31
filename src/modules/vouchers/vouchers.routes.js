const express = require('express');
const vouchersController = require('./vouchers.controller');
const { authGuard, optionalAuth, requireCapability } = require('../../middlewares/authGuard');
const { validate } = require('../../middlewares/validator');
const { voucherCreateSchema, voucherUpdateSchema, voucherValidateSchema, toggleVoucherSchema } = require('../../../shared/validations');

const router = express.Router();

// Public & Customer Voucher Endpoints
router.get('/active', (req, res, next) => vouchersController.listActivePublic(req, res, next));
router.post('/validate', optionalAuth, validate(voucherValidateSchema), (req, res, next) => vouchersController.validateVoucher(req, res, next));

// Admin-Only Voucher CRUD Controls
router.get('/', authGuard, requireCapability('vouchers_manage'), (req, res, next) => vouchersController.listAllAdmin(req, res, next));
router.post('/', authGuard, requireCapability('vouchers_manage'), validate(voucherCreateSchema), (req, res, next) => vouchersController.createVoucher(req, res, next));
router.put('/:id', authGuard, requireCapability('vouchers_manage'), validate(voucherUpdateSchema), (req, res, next) => vouchersController.updateVoucher(req, res, next));
router.patch('/:id/toggle', authGuard, requireCapability('vouchers_manage'), validate(toggleVoucherSchema), (req, res, next) => vouchersController.toggleVoucher(req, res, next));
router.delete('/:id', authGuard, requireCapability('vouchers_manage'), (req, res, next) => vouchersController.deleteVoucher(req, res, next));

module.exports = router;
