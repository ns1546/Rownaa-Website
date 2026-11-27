const express = require('express');
const bookingsController = require('./bookings.controller');
const { authGuard, requireRole } = require('../../middlewares/authGuard');
const { validate } = require('../../middlewares/validator');
const {
    createBookingSchema,
    updateBookingStatusSchema,
    assignBookingSchema,
    swapDriverSchema,
    quoteBookingSchema,
    confirmQuoteSchema
} = require('../../../shared/validations');

const router = express.Router();

router.get('/health', (req, res) => res.json({ status: 'ok', service: 'booking-service' }));
router.get('/', authGuard, (req, res, next) => bookingsController.getAll(req, res, next));
router.get('/:id', authGuard, (req, res, next) => bookingsController.getById(req, res, next));
router.post('/', authGuard, validate(createBookingSchema), (req, res, next) => bookingsController.create(req, res, next));
router.patch('/:id/assign', authGuard, requireRole('admin'), validate(assignBookingSchema), (req, res, next) => bookingsController.assign(req, res, next));
router.patch('/:id/swap-driver', authGuard, requireRole('admin'), validate(swapDriverSchema), (req, res, next) => bookingsController.swapDriver(req, res, next));
router.patch('/:id/quote', authGuard, requireRole('admin'), validate(quoteBookingSchema), (req, res, next) => bookingsController.quote(req, res, next));
router.post('/:id/confirm-quote', authGuard, requireRole('customer', 'admin'), validate(confirmQuoteSchema), (req, res, next) => bookingsController.confirmQuote(req, res, next));
router.patch('/:id/status', authGuard, validate(updateBookingStatusSchema), (req, res, next) => bookingsController.updateStatus(req, res, next));
router.delete('/:id', authGuard, (req, res, next) => bookingsController.delete(req, res, next));
router.patch('/:id/restore', authGuard, (req, res, next) => bookingsController.restore(req, res, next));

module.exports = router;
