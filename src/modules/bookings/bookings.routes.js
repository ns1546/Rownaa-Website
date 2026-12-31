const express = require('express');
const bookingsController = require('./bookings.controller');
const { authGuard, requireRole, requireCapability, requireStaffCapIfAdmin } = require('../../middlewares/authGuard');
const { validate } = require('../../middlewares/validator');
const {
    createBookingSchema,
    updateBookingStatusSchema,
    assignBookingSchema,
    swapDriverSchema,
    applyOvertimeSchema,
    quoteBookingSchema,
    confirmQuoteSchema
} = require('../../../shared/validations');

const router = express.Router();

router.get('/health', (req, res) => res.json({ status: 'ok', service: 'booking-service' }));
router.get('/', authGuard, requireStaffCapIfAdmin('bookings_read', 'bookings_manage', 'payments_manage', 'analytics_read'), (req, res, next) => bookingsController.getAll(req, res, next));
router.get('/:id', authGuard, requireStaffCapIfAdmin('bookings_read', 'bookings_manage', 'payments_manage', 'analytics_read'), (req, res, next) => bookingsController.getById(req, res, next));
router.post('/', authGuard, requireStaffCapIfAdmin('bookings_manage'), validate(createBookingSchema), (req, res, next) => bookingsController.create(req, res, next));
router.patch('/:id/assign', authGuard, requireCapability('bookings_manage'), validate(assignBookingSchema), (req, res, next) => bookingsController.assign(req, res, next));
router.patch('/:id/swap-driver', authGuard, requireCapability('bookings_manage'), validate(swapDriverSchema), (req, res, next) => bookingsController.swapDriver(req, res, next));
router.patch('/:id/overtime', authGuard, requireCapability('bookings_manage'), validate(applyOvertimeSchema), (req, res, next) => bookingsController.applyOvertime(req, res, next));
router.patch('/:id/quote', authGuard, requireCapability('bookings_manage'), validate(quoteBookingSchema), (req, res, next) => bookingsController.quote(req, res, next));
router.post('/:id/confirm-quote', authGuard, requireRole('customer', 'admin'), requireStaffCapIfAdmin('bookings_manage'), validate(confirmQuoteSchema), (req, res, next) => bookingsController.confirmQuote(req, res, next));
router.patch('/:id/status', authGuard, requireStaffCapIfAdmin('bookings_manage'), validate(updateBookingStatusSchema), (req, res, next) => bookingsController.updateStatus(req, res, next));
router.delete('/:id', authGuard, requireStaffCapIfAdmin('bookings_manage', 'trash_manage'), (req, res, next) => bookingsController.delete(req, res, next));
router.patch('/:id/restore', authGuard, requireCapability('bookings_manage', 'trash_manage'), (req, res, next) => bookingsController.restore(req, res, next));

module.exports = router;
