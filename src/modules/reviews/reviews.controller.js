const reviewsService = require('./reviews.service');
const db = require('../../config/db');

function redactReview(r, req) {
    if (!r) return r;
    const isAdmin = req?.user?.role === 'admin';
    if (isAdmin) return r;
    const isAuthor = req?.user?.userId && r.customerId && r.customerId === req.user.userId;
    if (isAuthor) return r;
    const { customerId: _cid, adminRespondedBy: _arb, userFeeling: _uf, bookingOwnerId: _boid, bookingDriverId: _bdid, ...safe } = r;
    return safe;
}

class ReviewsController {
    async getAll(req, res, next) {
        try {
            let list = await reviewsService.getAll();
            if (req.user && (req.user.role === 'owner' || req.user.role === 'driver')) {
                const drvRows = await db.queryAll('SELECT id FROM drivers WHERE userId = ? AND deletedAt IS NULL', [req.user.userId]).catch(() => []);
                const myDriverIds = new Set([req.user.userId, ...drvRows.map(d => d.id)]);
                list = list.filter(r =>
                    (r.bookingOwnerId && r.bookingOwnerId === req.user.userId)
                    || (r.bookingDriverId && myDriverIds.has(r.bookingDriverId))
                );
            }
            const reviews = list.map(r => redactReview(r, req));
            res.json({ success: true, count: reviews.length, reviews });
        } catch (err) {
            next(err);
        }
    }

    async getById(req, res, next) {
        try {
            const review = await reviewsService.getById(req.params.id);
            if (!review) {
                return res.status(404).json({ success: false, message: 'Review not found' });
            }
            res.json({ success: true, review: redactReview(review, req) });
        } catch (err) {
            next(err);
        }
    }

    async getByBookingId(req, res, next) {
        try {
            const review = await reviewsService.getByBookingId(req.params.bookingId);
            res.json({ success: true, review: redactReview(review, req) });
        } catch (err) {
            next(err);
        }
    }

    async create(req, res, next) {
        try {
            const review = await reviewsService.addReview(req.body, req.user);
            res.status(201).json({ success: true, message: 'Review submitted', review });
        } catch (err) {
            next(err);
        }
    }

    async respond(req, res, next) {
        try {
            const updated = await reviewsService.respondToReview(req.params.id, req.body, req.user);
            res.json({ success: true, message: 'Admin response published successfully', review: updated });
        } catch (err) {
            next(err);
        }
    }

    async getMetrics(req, res, next) {
        try {
            const metrics = await reviewsService.getExperienceMetrics();
            res.json({ success: true, metrics });
        } catch (err) {
            next(err);
        }
    }
}

module.exports = new ReviewsController();
