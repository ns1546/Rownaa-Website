const bookingsService = require('./bookings.service');

class BookingsController {
    async getAll(req, res, next) {
        try {
            const { page, limit, status, search, includeDeleted, ownerId, customerId } = req.query;
            const clampedPage = Math.max(1, parseInt(page, 10) || 1);
            const maxLimit = req.user?.role === 'admin' ? 2000 : 100;
            const clampedLimit = Math.min(maxLimit, Math.max(1, parseInt(limit, 10) || 50));
            const result = await bookingsService.getBookings({
                user: req.user,
                page: clampedPage,
                limit: clampedLimit,
                status,
                search,
                includeDeleted: includeDeleted === 'true' || includeDeleted === '1',
                ownerId,
                customerId
            });
            res.json(result);
        } catch (err) {
            next(err);
        }
    }

    async getById(req, res, next) {
        try {
            const booking = await bookingsService.getBookingById(req.params.id, req.user);
            res.json(booking);
        } catch (err) {
            next(err);
        }
    }

    async create(req, res, next) {
        try {
            const created = await bookingsService.createBooking(req.body, req.user);
            res.status(201).json({
                success: true,
                message: created.quoteStatus === 'awaiting_quote'
                    ? 'Our representative will contact you very soon.'
                    : 'Booking confirmed successfully',
                id: created.id,
                booking: created
            });
        } catch (err) {
            next(err);
        }
    }

    async assign(req, res, next) {
        try {
            const updated = await bookingsService.assignBooking(req.params.id, req.body, req.user);
            res.json({
                success: true,
                message: 'Vehicle and driver assigned successfully',
                booking: updated
            });
        } catch (err) {
            next(err);
        }
    }

    async swapDriver(req, res, next) {
        try {
            const updated = await bookingsService.swapDriver(req.params.id, req.body, req.user);
            res.json({
                success: true,
                message: 'Driver swapped successfully',
                booking: updated
            });
        } catch (err) {
            next(err);
        }
    }

    async applyOvertime(req, res, next) {
        try {
            const result = await bookingsService.applyOvertime(req.params.id, req.body, req.user);
            res.json(result);
        } catch (err) {
            next(err);
        }
    }

    async quote(req, res, next) {
        try {
            const updated = await bookingsService.quoteBooking(req.params.id, req.body, req.user);
            res.json({
                success: true,
                message: 'Quote saved and customer notified',
                booking: updated
            });
        } catch (err) {
            next(err);
        }
    }

    async confirmQuote(req, res, next) {
        try {
            const updated = await bookingsService.confirmQuote(req.params.id, req.body, req.user);
            res.json({
                success: true,
                message: 'Quote confirmed and advance payment recorded',
                booking: updated
            });
        } catch (err) {
            next(err);
        }
    }

    async updateStatus(req, res, next) {
        try {
            const updated = await bookingsService.updateStatus(req.params.id, req.body, req.user);
            res.json({
                success: true,
                message: `Booking status updated to ${updated.status}`,
                booking: updated
            });
        } catch (err) {
            next(err);
        }
    }

    async delete(req, res, next) {
        try {
            await bookingsService.deleteBooking(req.params.id, req.user);
            res.json({ success: true, message: 'Booking soft-deleted successfully' });
        } catch (err) {
            next(err);
        }
    }

    async restore(req, res, next) {
        try {
            const restored = await bookingsService.restoreBooking(req.params.id, req.user);
            res.json({ success: true, message: 'Booking restored successfully', booking: restored });
        } catch (err) {
            next(err);
        }
    }
}

module.exports = new BookingsController();
