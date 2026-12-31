const express = require('express');
const crypto = require('crypto');
const db = require('../../config/db');

const router = express.Router();

const DATA_IMAGE_RE = /^data:(image\/(?:png|jpe?g|webp|gif|avif|svg\+xml));base64,([A-Za-z0-9+/=\s]+)$/i;

function serveMediaValue(req, res, rawVal) {
    if (!rawVal || typeof rawVal !== 'string') {
        return res.status(404).end();
    }
    const trimmed = rawVal.trim();
    if (!trimmed) {
        return res.status(404).end();
    }
    const match = trimmed.match(DATA_IMAGE_RE);
    if (match) {
        const mime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
        const b64 = match[2].replace(/\s+/g, '');
        const buf = Buffer.from(b64, 'base64');
        const etag = `W/"${crypto.createHash('sha1').update(buf).digest('hex').slice(0, 20)}"`;
        res.set('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
        res.set('ETag', etag);
        res.set('X-Content-Type-Options', 'nosniff');
        if (req.headers['if-none-match'] === etag) {
            return res.status(304).end();
        }
        if (mime === 'image/svg+xml') {
            res.set('Content-Security-Policy', "default-src 'none'; sandbox");
        }
        res.type(mime);
        return res.send(buf);
    }
    if (/^\/api\/media\//i.test(trimmed)) {
        return res.status(404).end();
    }
    if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/') || /^assets\//i.test(trimmed) || /^uploads\//i.test(trimmed)) {
        const target = (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/')) ? trimmed : `/${trimmed}`;
        res.set('Cache-Control', 'public, max-age=86400');
        return res.redirect(302, target);
    }
    return res.status(404).end();
}

router.get('/driver-photo/:driverId', async (req, res, next) => {
    try {
        const driverId = String(req.params.driverId || '').trim();
        if (!driverId) return res.status(404).end();
        const row = await db.queryOne('SELECT photo FROM drivers WHERE id = ? AND deletedAt IS NULL', [driverId]);
        return serveMediaValue(req, res, row?.photo);
    } catch (err) {
        next(err);
    }
});

router.get('/vehicle-photo/:vehicleId/:slot', async (req, res, next) => {
    try {
        const vehicleId = String(req.params.vehicleId || '').trim();
        const slot = String(req.params.slot || 'main').trim().toLowerCase();
        if (!vehicleId) return res.status(404).end();
        const row = await db.queryOne('SELECT image, photosJson FROM inventory WHERE id = ? AND deletedAt IS NULL', [vehicleId]);
        if (!row) return res.status(404).end();
        if (slot === 'main') {
            return serveMediaValue(req, res, row.image);
        }
        if (/^\d+$/.test(slot)) {
            const idx = parseInt(slot, 10);
            if (idx < 0 || idx > 20) return res.status(404).end();
            let photos = [];
            try {
                photos = row.photosJson ? JSON.parse(row.photosJson) : [];
            } catch (_) {
                photos = [];
            }
            return serveMediaValue(req, res, Array.isArray(photos) ? photos[idx] : null);
        }
        return res.status(404).end();
    } catch (err) {
        next(err);
    }
});

module.exports = router;
