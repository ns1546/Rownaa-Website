const { AppError } = require('../middlewares/errorHandler');

/**
 * Verifies real binary file magic bytes for uploaded images so attackers
 * cannot disguise HTML/JS/SVG/EXE payloads with a fake data:image/jpeg prefix.
 */
function detectImageMagicBytes(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
        buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47 &&
        buf[4] === 0x0D && buf[5] === 0x0A && buf[6] === 0x1A && buf[7] === 0x0A
    ) {
        return 'png';
    }
    // JPEG: FF D8 FF
    if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) {
        return 'jpg';
    }
    // WebP: RIFF....WEBP
    if (
        buf.slice(0, 4).toString('ascii') === 'RIFF' &&
        buf.slice(8, 12).toString('ascii') === 'WEBP'
    ) {
        return 'webp';
    }
    // GIF: GIF87a or GIF89a
    const gifSig = buf.slice(0, 6).toString('ascii');
    if (gifSig === 'GIF87a' || gifSig === 'GIF89a') {
        return 'gif';
    }
    return null;
}

function assertValidImageMagicBytes(buf, declaredExt = '') {
    const detected = detectImageMagicBytes(buf);
    if (!detected) {
        throw new AppError('Invalid image file signature. Only authentic PNG, JPEG, WebP, or GIF binaries are permitted.', 400);
    }
    const normDecl = String(declaredExt || '').toLowerCase().replace(/^\./, '').replace('jpeg', 'jpg');
    if (normDecl && normDecl !== detected) {
        throw new AppError(`Uploaded file signature (${detected}) does not match declared image type (${normDecl}).`, 400);
    }
    return detected;
}

module.exports = {
    detectImageMagicBytes,
    assertValidImageMagicBytes
};
