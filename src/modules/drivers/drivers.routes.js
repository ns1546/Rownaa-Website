const express = require('express');
const driversController = require('./drivers.controller');
const { authGuard, requireRole, requireCapability, requireStaffCapIfAdmin } = require('../../middlewares/authGuard');
const { validate } = require('../../middlewares/validator');
const { publicDriverApplySchema, registerDriverSchema, updateDriverSchema, updateDriverStatusSchema, customerNoteSchema } = require('../../../shared/validations');

const router = express.Router();

router.post('/apply', validate(publicDriverApplySchema), (req, res, next) => driversController.applyPublic(req, res, next));
router.get('/', authGuard, requireRole('admin', 'owner', 'driver'), requireStaffCapIfAdmin('fleet_read', 'fleet_manage', 'registration_review', 'bookings_manage', 'bookings_read'), (req, res, next) => driversController.getAll(req, res, next));
router.get('/:id/profile', authGuard, requireRole('admin', 'owner', 'driver'), requireStaffCapIfAdmin('fleet_read', 'fleet_manage', 'registration_review', 'bookings_manage', 'bookings_read'), (req, res, next) => driversController.getFullProfile(req, res, next));
router.post('/:id/notes', authGuard, requireCapability('fleet_manage', 'registration_review', 'bookings_manage'), validate(customerNoteSchema), (req, res, next) => driversController.addNote(req, res, next));
router.get('/:id', authGuard, requireRole('admin', 'owner', 'driver'), requireStaffCapIfAdmin('fleet_read', 'fleet_manage', 'registration_review', 'bookings_manage', 'bookings_read'), (req, res, next) => driversController.getById(req, res, next));
router.post('/', authGuard, requireRole('admin', 'owner', 'driver'), requireStaffCapIfAdmin('fleet_manage', 'registration_review'), validate(registerDriverSchema), (req, res, next) => driversController.register(req, res, next));
router.post('/register', authGuard, requireRole('admin', 'owner', 'driver'), requireStaffCapIfAdmin('fleet_manage', 'registration_review'), validate(registerDriverSchema), (req, res, next) => driversController.register(req, res, next));
router.put('/:id', authGuard, requireRole('admin', 'owner', 'driver'), requireStaffCapIfAdmin('fleet_manage', 'registration_review'), validate(updateDriverSchema), (req, res, next) => driversController.update(req, res, next));
router.patch('/:id', authGuard, requireRole('admin', 'owner', 'driver'), requireStaffCapIfAdmin('fleet_manage', 'registration_review'), validate(updateDriverSchema), (req, res, next) => driversController.update(req, res, next));
router.patch('/:id/status', authGuard, requireRole('admin', 'owner', 'driver'), requireStaffCapIfAdmin('fleet_manage', 'registration_review'), validate(updateDriverStatusSchema), (req, res, next) => driversController.updateStatus(req, res, next));
router.delete('/:id', authGuard, requireRole('admin', 'owner', 'driver'), requireStaffCapIfAdmin('fleet_manage', 'registration_review'), (req, res, next) => driversController.remove(req, res, next));

module.exports = router;
