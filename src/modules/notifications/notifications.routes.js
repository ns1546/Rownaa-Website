const express = require('express');
const notificationsController = require('./notifications.controller');
const { authGuard, requireStaffCapIfAdmin } = require('../../middlewares/authGuard');
const { validate } = require('../../middlewares/validator');
const { createNotificationSchema } = require('../../../shared/validations');

const router = express.Router();

router.get('/', authGuard, (req, res, next) => notificationsController.getMyNotifications(req, res, next));
router.post('/', authGuard, requireStaffCapIfAdmin('bookings_manage', 'settings_manage', 'fleet_manage', 'payments_manage', 'reviews_respond'), validate(createNotificationSchema), (req, res, next) => notificationsController.create(req, res, next));
router.patch('/read-all', authGuard, (req, res, next) => notificationsController.markAllRead(req, res, next));
router.patch('/:id/read', authGuard, (req, res, next) => notificationsController.markRead(req, res, next));
router.delete('/:id', authGuard, requireStaffCapIfAdmin('trash_manage', 'settings_manage', 'bookings_manage'), (req, res, next) => notificationsController.deleteOne(req, res, next));
router.delete('/', authGuard, requireStaffCapIfAdmin('trash_manage', 'settings_manage', 'bookings_manage'), (req, res, next) => notificationsController.clear(req, res, next));

module.exports = router;
