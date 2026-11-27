const express = require('express');
const notificationsController = require('./notifications.controller');
const { authGuard } = require('../../middlewares/authGuard');

const router = express.Router();

router.get('/', authGuard, (req, res, next) => notificationsController.getMyNotifications(req, res, next));
router.post('/', authGuard, (req, res, next) => notificationsController.create(req, res, next));
router.patch('/read-all', authGuard, (req, res, next) => notificationsController.markAllRead(req, res, next));
router.patch('/:id/read', authGuard, (req, res, next) => notificationsController.markRead(req, res, next));
router.delete('/', authGuard, (req, res, next) => notificationsController.clear(req, res, next));

module.exports = router;
