const { randomUUID } = require('crypto');
const reviewsRepo = require('./reviews.repository');
const notificationsService = require('../notifications/notifications.service');
const bookingsRepo = require('../bookings/bookings.repository');
const eventBus = require('../../infrastructure/eventBus');
const { AppError } = require('../../middlewares/errorHandler');
const { sanitizePlainText } = require('../../utils/sanitize');
const customerActivityService = require('../users/customerActivity.service');

class ReviewsService {
    async getAll() {
        return await reviewsRepo.findAll();
    }

    async getById(id) {
        return await reviewsRepo.findById(id);
    }

    async getByBookingId(bookingId) {
        return await reviewsRepo.findByBookingId(bookingId);
    }

    async addReview({ bookingId, customerId, rating, comment, sentiment, category, userFeeling }, user) {
        if (!bookingId || !String(bookingId).trim()) {
            throw new AppError('A valid bookingId is required to submit a review.', 400);
        }
        const linkedBooking = await bookingsRepo.findById(bookingId);
        if (!linkedBooking || linkedBooking.deletedAt) {
            throw new AppError('Referenced booking not found.', 404);
        }
        if (user?.role !== 'admin') {
            if (linkedBooking.customerId && linkedBooking.customerId !== user?.userId) {
                throw new AppError('Forbidden: You can only review your own booking.', 403);
            }
            if (!linkedBooking.customerId) {
                throw new AppError('Forbidden: Guest bookings cannot be claimed for review by another account.', 403);
            }
        }

        const existing = await reviewsRepo.findByBookingId(bookingId);
        if (existing) {
            throw new AppError('This trip has already been reviewed.', 400);
        }

        const parsedRating = parseInt(rating, 10);
        if (isNaN(parsedRating) || parsedRating < 1 || parsedRating > 5) {
            throw new AppError('Rating must be an integer between 1 and 5.', 400);
        }

        // Automatic sentiment deduction if not explicitly supplied
        let derivedSentiment = sentiment;
        if (!derivedSentiment) {
            if (parsedRating === 5) derivedSentiment = 'delighted';
            else if (parsedRating === 4) derivedSentiment = 'positive';
            else if (parsedRating === 3) derivedSentiment = 'constructive';
            else derivedSentiment = 'frustrated';
        }

        const id = `REV-${randomUUID().slice(0, 6).toUpperCase()}`;
        const createdAt = new Date().toISOString();
        const finalCustomerId = (user && user.userId) ? user.userId : (linkedBooking.customerId || customerId || '');
        const cleanComment = sanitizePlainText(comment || '', '');
        const cleanFeeling = sanitizePlainText(userFeeling || comment || '', '');

        const createdReview = await reviewsRepo.create({
            id,
            bookingId,
            customerId: finalCustomerId,
            rating: parsedRating,
            comment: cleanComment,
            sentiment: derivedSentiment,
            category: sanitizePlainText(category || 'overall', 'overall'),
            userFeeling: cleanFeeling,
            createdAt
        });

        // Publish to real-time eventBus scoped strictly to Admin channel (never leak customerId/feedback globally)
        eventBus.publish('user_experience:created', {
            reviewId: id,
            bookingId,
            customerId: finalCustomerId,
            rating: parsedRating,
            sentiment: derivedSentiment,
            userFeeling: cleanFeeling
        }, { room: 'admin', broadcastWs: true });

        await customerActivityService.recordActivity({
            customerId: finalCustomerId,
            bookingId,
            activityType: parsedRating <= 2 ? 'COMPLAINT_SUBMITTED' : 'REVIEW_SUBMITTED',
            title: `${parsedRating}-Star ${parsedRating <= 2 ? 'Complaint / Feedback' : 'Trip Review'} Submitted`,
            description: cleanFeeling || `Rated ${parsedRating}/5 (${derivedSentiment})`,
            status: derivedSentiment,
            actorId: finalCustomerId,
            actorRole: 'customer',
            metadata: { reviewId: id, rating: parsedRating, category: category || 'overall' }
        });

        return createdReview;
    }

    async respondToReview(id, { adminResponse, status = 'resolved', actionTaken = '' }, adminUser) {
        if (!adminResponse || !adminResponse.trim()) {
            throw new AppError('Admin response text is required.', 400);
        }

        const existing = await reviewsRepo.findById(id);
        if (!existing) {
            throw new AppError('Review not found.', 404);
        }

        const adminName = adminUser?.name || adminUser?.username || 'System Administrator';
        const updated = await reviewsRepo.updateAdminResponse(id, {
            adminResponse: adminResponse.trim(),
            adminRespondedBy: adminName,
            adminRespondedAt: new Date().toISOString(),
            status,
            actionTaken: actionTaken.trim()
        });

        const recipients = { customer: false, driver: false, driverName: null, customerName: null };

        // Send real-time notification to the customer
        if (existing.customerId) {
            recipients.customer = true;
            await notificationsService.createNotification({
                userId: existing.customerId,
                title: 'Official Response to Your Trip Feedback',
                message: `Admin (${adminName}) replied to your trip feedback: "${adminResponse.trim()}"`,
                type: 'success'
            }).catch(() => {});

            eventBus.publish('user_experience:responded', {
                reviewId: id,
                bookingId: existing.bookingId || null,
                customerId: existing.customerId,
                adminResponse: adminResponse.trim(),
                status,
                actionTaken,
                targetRole: 'customer'
            }, { room: `user_${existing.customerId}`, broadcastWs: true });
        }

        // Also notify the assigned Driver / Partner Owner so drivers can see Admin responses on trip feedback
        if (existing.bookingId) {
            try {
                const db = require('../../config/db');
                const bk = await db.queryOne('SELECT id, driverId, ownerId, driverName FROM bookings WHERE id = ?', [existing.bookingId]);
                const drvTargets = new Set();
                if (bk?.driverId) {
                    const drvRow = await db.queryOne('SELECT id, userId, ownerId, name FROM drivers WHERE id = ?', [bk.driverId]).catch(() => null);
                    if (drvRow?.userId) drvTargets.add(drvRow.userId);
                    if (drvRow?.ownerId) drvTargets.add(drvRow.ownerId);
                    recipients.driverName = drvRow?.name || bk.driverName || null;
                }
                if (bk?.ownerId) drvTargets.add(bk.ownerId);
                for (const targetUid of drvTargets) {
                    if (targetUid === existing.customerId) continue;
                    recipients.driver = true;
                    await notificationsService.createNotification({
                        userId: targetUid,
                        title: 'Admin Feedback Response (Trip Review)',
                        message: `Admin (${adminName}) responded to trip #${String(existing.bookingId).slice(0, 8)} feedback: "${adminResponse.trim()}"${actionTaken ? ' · Action: ' + actionTaken.trim() : ''}`,
                        type: 'info'
                    }).catch(() => {});
                    eventBus.publish('user_experience:responded', {
                        reviewId: id,
                        bookingId: existing.bookingId,
                        driverId: bk?.driverId || null,
                        adminResponse: adminResponse.trim(),
                        status,
                        actionTaken,
                        targetRole: 'driver'
                    }, { room: `user_${targetUid}`, broadcastWs: true });
                    eventBus.publish('user_experience:responded', {
                        reviewId: id,
                        bookingId: existing.bookingId,
                        driverId: bk?.driverId || null,
                        adminResponse: adminResponse.trim(),
                        status,
                        actionTaken,
                        targetRole: 'driver'
                    }, { room: `owner_${targetUid}`, broadcastWs: true });
                }
            } catch (_) {}
        }

        eventBus.publish('user_experience:responded', {
            reviewId: id,
            bookingId: existing.bookingId || null,
            status,
            actionTaken,
            recipients
        }, { room: 'admin', broadcastWs: true });

        return { ...updated, recipients };
    }

    async getExperienceMetrics() {
        return await reviewsRepo.getExperienceMetrics();
    }
}

module.exports = new ReviewsService();
