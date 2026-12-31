const express = require('express');
const usersController = require('./users.controller');
const { authGuard, requireRole, requireCapability } = require('../../middlewares/authGuard');
const { validate } = require('../../middlewares/validator');
const {
    updateProfileSchema,
    payoutMethodSchema,
    customerNoteSchema,
    updateUserStatusSchema,
    updateUserRoleSchema,
    assignUserPasswordSchema,
    createStaffSchema,
    toggleStaffStatusSchema
} = require('../../../shared/validations');

const router = express.Router();

router.get('/health', (req, res) => res.json({ status: 'ok', service: 'users-service' }));

// Self-service authenticated profile & payout endpoints
router.get('/profile', authGuard, (req, res, next) => usersController.getProfile(req, res, next));
router.put('/profile', authGuard, validate(updateProfileSchema), (req, res, next) => usersController.updateProfile(req, res, next));
router.put('/payout-methods', authGuard, validate(payoutMethodSchema), (req, res, next) => usersController.savePayoutMethod(req, res, next));

// Admin-only CRM & Partner management
router.get('/all', authGuard, requireCapability('staff_manage', 'bookings_read', 'registration_review'), (req, res, next) => usersController.getAllUsers(req, res, next));
router.get('/customers', authGuard, requireCapability('bookings_read', 'reviews_respond'), (req, res, next) => usersController.getCustomers(req, res, next));
router.get('/customers/:id/profile', authGuard, requireCapability('bookings_read', 'reviews_respond'), (req, res, next) => usersController.getCustomerFullProfile(req, res, next));
router.post('/customers/:id/notes', authGuard, requireCapability('bookings_manage', 'reviews_respond'), validate(customerNoteSchema), (req, res, next) => usersController.addCustomerNote(req, res, next));
router.get('/owners', authGuard, requireCapability('registration_review', 'fleet_read', 'payments_manage', 'bookings_manage'), (req, res, next) => usersController.getOwners(req, res, next));
router.get('/registrations', authGuard, requireCapability('registration_review', 'fleet_read'), (req, res, next) => usersController.getRegistrations(req, res, next));
router.put('/:id/status', authGuard, requireCapability('registration_review', 'staff_manage'), validate(updateUserStatusSchema), (req, res, next) => usersController.updateStatus(req, res, next));
router.put('/:id/role', authGuard, requireCapability('staff_manage'), validate(updateUserRoleSchema), (req, res, next) => usersController.updateUserRole(req, res, next));
router.put('/:id/password', authGuard, requireCapability('staff_manage'), validate(assignUserPasswordSchema), (req, res, next) => usersController.assignUserPassword(req, res, next));

// Admin-only Enterprise Staff Access Control
router.get('/staff', authGuard, requireCapability('staff_manage'), (req, res, next) => usersController.listStaff(req, res, next));
router.post('/staff', authGuard, requireCapability('staff_manage'), validate(createStaffSchema), (req, res, next) => usersController.createStaff(req, res, next));
router.patch('/staff/:id/status', authGuard, requireCapability('staff_manage'), validate(toggleStaffStatusSchema), (req, res, next) => usersController.toggleStaffStatus(req, res, next));
router.delete('/staff/:id', authGuard, requireCapability('staff_manage'), (req, res, next) => usersController.deleteStaff(req, res, next));
router.delete('/:id', authGuard, requireCapability('staff_manage'), (req, res, next) => usersController.deleteUser(req, res, next));

module.exports = router;
