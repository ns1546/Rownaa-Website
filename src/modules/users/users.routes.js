const express = require('express');
const usersController = require('./users.controller');
const { authGuard, requireRole } = require('../../middlewares/authGuard');

const router = express.Router();

router.get('/health', (req, res) => res.json({ status: 'ok', service: 'users-service' }));

// Self-service authenticated profile & payout endpoints
router.get('/profile', authGuard, (req, res, next) => usersController.getProfile(req, res, next));
router.put('/profile', authGuard, (req, res, next) => usersController.updateProfile(req, res, next));
router.put('/payout-methods', authGuard, (req, res, next) => usersController.savePayoutMethod(req, res, next));

// Admin-only CRM & Partner management
router.get('/customers', authGuard, requireRole('admin'), (req, res, next) => usersController.getCustomers(req, res, next));
router.get('/owners', authGuard, requireRole('admin'), (req, res, next) => usersController.getOwners(req, res, next));
router.get('/registrations', authGuard, requireRole('admin'), (req, res, next) => usersController.getRegistrations(req, res, next));
router.put('/:id/status', authGuard, requireRole('admin'), (req, res, next) => usersController.updateStatus(req, res, next));

// Admin-only Enterprise Staff Access Control
router.get('/staff', authGuard, requireRole('admin'), (req, res, next) => usersController.listStaff(req, res, next));
router.post('/staff', authGuard, requireRole('admin'), (req, res, next) => usersController.createStaff(req, res, next));
router.patch('/staff/:id/status', authGuard, requireRole('admin'), (req, res, next) => usersController.toggleStaffStatus(req, res, next));
router.delete('/staff/:id', authGuard, requireRole('admin'), (req, res, next) => usersController.deleteStaff(req, res, next));

module.exports = router;
