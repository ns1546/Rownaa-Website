const express = require('express');
const fleetRegistryController = require('./fleetRegistry.controller');
const { authGuard, optionalAuth, requireRole, requireCapability, requireStaffCapIfAdmin } = require('../../middlewares/authGuard');
const { validate } = require('../../middlewares/validator');
const {
    staffRegisterSchema,
    ownerAddVehicleSchema,
    approveVehicleSchema,
    approveDriverSchema,
    approveOrganizationSchema,
    updateOrganizationSchema,
    updateRegistryVehicleSchema,
    renewDocumentSchema,
    completeFlashProfileSchema
} = require('../../../shared/validations');

const router = express.Router();

router.post('/staff-register', authGuard, requireCapability('registration_review', 'fleet_manage'), validate(staffRegisterSchema), (req, res, next) => fleetRegistryController.staffRegister(req, res, next));
router.post('/register', optionalAuth, validate(staffRegisterSchema), (req, res, next) => fleetRegistryController.publicRegister(req, res, next));
router.get('/my-profile-status', authGuard, requireRole('owner', 'driver'), (req, res, next) => fleetRegistryController.getMyProfileStatus(req, res, next));
router.post('/complete-flash-profile', express.json({ limit: '25mb' }), authGuard, requireRole('owner', 'driver'), validate(completeFlashProfileSchema), (req, res, next) => fleetRegistryController.completeFlashProfile(req, res, next));
router.post('/owner-add-vehicle', authGuard, requireRole('owner', 'driver', 'admin'), requireStaffCapIfAdmin('fleet_manage', 'registration_review'), validate(ownerAddVehicleSchema), (req, res, next) => fleetRegistryController.ownerAddVehicle(req, res, next));

router.get('/vehicles', authGuard, requireRole('admin', 'owner', 'driver'), requireStaffCapIfAdmin('fleet_read', 'fleet_manage', 'registration_review', 'bookings_manage', 'bookings_read'), (req, res, next) => fleetRegistryController.listVehicles(req, res, next));
router.get('/vehicles/:id/eligible-drivers', authGuard, requireCapability('bookings_manage', 'fleet_manage', 'registration_review'), (req, res, next) => fleetRegistryController.getEligibleDrivers(req, res, next));
router.get('/vehicles/:id', authGuard, requireRole('admin', 'owner', 'driver'), requireStaffCapIfAdmin('fleet_read', 'fleet_manage', 'registration_review', 'bookings_manage', 'bookings_read'), (req, res, next) => fleetRegistryController.getVehicleDetail(req, res, next));
router.put('/vehicles/:id', authGuard, requireCapability('registration_review', 'fleet_manage'), validate(updateRegistryVehicleSchema), (req, res, next) => fleetRegistryController.updateVehicle(req, res, next));
router.patch('/vehicles/:id', authGuard, requireCapability('registration_review', 'fleet_manage'), validate(updateRegistryVehicleSchema), (req, res, next) => fleetRegistryController.updateVehicle(req, res, next));
router.get('/drivers', authGuard, requireRole('admin', 'owner', 'driver'), requireStaffCapIfAdmin('fleet_read', 'fleet_manage', 'registration_review', 'bookings_manage', 'bookings_read'), (req, res, next) => fleetRegistryController.listDrivers(req, res, next));

router.get('/organizations', authGuard, requireCapability('registration_review', 'fleet_read', 'bookings_manage'), (req, res, next) => fleetRegistryController.listOrganizations(req, res, next));
router.get('/organizations/:id', authGuard, requireCapability('registration_review', 'fleet_read', 'bookings_manage'), (req, res, next) => fleetRegistryController.getOrganizationDetail(req, res, next));
router.put('/organizations/:id', authGuard, requireCapability('registration_review', 'fleet_manage'), validate(updateOrganizationSchema), (req, res, next) => fleetRegistryController.updateOrganization(req, res, next));
router.patch('/organizations/:id', authGuard, requireCapability('registration_review', 'fleet_manage'), validate(updateOrganizationSchema), (req, res, next) => fleetRegistryController.updateOrganization(req, res, next));

router.patch('/vehicles/:id/approve', authGuard, requireCapability('registration_review'), validate(approveVehicleSchema), (req, res, next) => fleetRegistryController.approveVehicle(req, res, next));
router.patch('/vehicles/:id/renew-document', authGuard, requireRole('owner', 'driver', 'admin'), requireStaffCapIfAdmin('fleet_manage', 'registration_review'), validate(renewDocumentSchema), (req, res, next) => fleetRegistryController.renewVehicleDocument(req, res, next));
router.patch('/drivers/:id/approve', authGuard, requireCapability('registration_review'), validate(approveDriverSchema), (req, res, next) => fleetRegistryController.approveDriver(req, res, next));
router.patch('/organizations/:id/approve', authGuard, requireCapability('registration_review'), validate(approveOrganizationSchema), (req, res, next) => fleetRegistryController.approveOrganization(req, res, next));

module.exports = router;
