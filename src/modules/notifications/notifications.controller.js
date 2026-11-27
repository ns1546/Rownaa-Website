const notificationsService = require('./notifications.service');
const { AppError } = require('../../middlewares/errorHandler');

class NotificationsController {
    _resolveTargetUserId(req, candidateUserId) {
        if (req.user.role === 'admin') {
            return candidateUserId || req.user.userId;
        }
        return req.user.userId;
    }

    async getMyNotifications(req, res, next) {
        try {
            const userId = this._resolveTargetUserId(req, req.query.userId);
            const data = await notificationsService.getUserNotifications(userId);
            res.json({ success: true, ...data });
        } catch (err) {
            next(err);
        }
    }

    async create(req, res, next) {
        try {
            const requestedUserId = req.body?.userId;
            if (req.user.role !== 'admin' && requestedUserId && requestedUserId !== req.user.userId) {
                throw new AppError('Forbidden: Cannot create notifications for another user.', 403);
            }
            const targetUserId = req.user.role === 'admin'
                ? (requestedUserId || req.user.userId)
                : req.user.userId;
            const notif = await notificationsService.createNotification({
                ...req.body,
                userId: targetUserId
            });
            res.status(201).json({ success: true, notification: notif });
        } catch (err) {
            next(err);
        }
    }

    async markRead(req, res, next) {
        try {
            const userId = this._resolveTargetUserId(req, req.body?.userId);
            await notificationsService.markRead(req.params.id, userId);
            res.json({ success: true, message: 'Notification marked as read' });
        } catch (err) {
            next(err);
        }
    }

    async markAllRead(req, res, next) {
        try {
            const userId = this._resolveTargetUserId(req, req.body?.userId);
            await notificationsService.markAllRead(userId);
            res.json({ success: true, message: 'All notifications marked as read' });
        } catch (err) {
            next(err);
        }
    }

    async clear(req, res, next) {
        try {
            const userId = this._resolveTargetUserId(req, req.query?.userId);
            await notificationsService.clear(userId);
            res.json({ success: true, message: 'Notifications cleared' });
        } catch (err) {
            next(err);
        }
    }
}

module.exports = new NotificationsController();
