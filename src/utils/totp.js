const crypto = require('crypto');

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buf) {
    const bytes = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
    let bits = 0;
    let value = 0;
    let out = '';
    for (let i = 0; i < bytes.length; i++) {
        value = (value << 8) | bytes[i];
        bits += 8;
        while (bits >= 5) {
            out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
            bits -= 5;
        }
    }
    if (bits > 0) {
        out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
    }
    return out;
}

function base32Decode(str) {
    const clean = String(str || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
    let bits = 0;
    let value = 0;
    const out = [];
    for (let i = 0; i < clean.length; i++) {
        const idx = BASE32_ALPHABET.indexOf(clean[i]);
        if (idx === -1) continue;
        value = (value << 5) | idx;
        bits += 5;
        if (bits >= 8) {
            out.push((value >>> (bits - 8)) & 255);
            bits -= 8;
        }
    }
    return Buffer.from(out);
}

function generateSecret(byteLength = 20) {
    return base32Encode(crypto.randomBytes(byteLength));
}

function generateTotp(secret, timeMs = Date.now(), stepSec = 30, digits = 6) {
    const key = base32Decode(secret);
    if (!key.length) throw new Error('Invalid TOTP secret');
    const counter = Math.floor(timeMs / 1000 / stepSec);
    const counterBuf = Buffer.alloc(8);
    counterBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
    counterBuf.writeUInt32BE(counter >>> 0, 4);

    const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;
    const binary = (
        ((hmac[offset] & 0x7f) << 24) |
        ((hmac[offset + 1] & 0xff) << 16) |
        ((hmac[offset + 2] & 0xff) << 8) |
        (hmac[offset + 3] & 0xff)
    );
    const otp = binary % Math.pow(10, digits);
    return String(otp).padStart(digits, '0');
}

function verifyTotp(secret, token, window = 1, timeMs = Date.now(), stepSec = 30, digits = 6) {
    const cleanToken = String(token || '').replace(/\s+/g, '');
    if (!/^\d{6}$/.test(cleanToken)) return false;
    const tokenBuf = Buffer.from(cleanToken, 'utf8');
    let matched = false;
    for (let w = -window; w <= window; w++) {
        try {
            const candidate = generateTotp(secret, timeMs + w * stepSec * 1000, stepSec, digits);
            const candBuf = Buffer.from(candidate, 'utf8');
            if (candBuf.length === tokenBuf.length && crypto.timingSafeEqual(candBuf, tokenBuf)) {
                matched = true;
            }
        } catch (_) {
            return false;
        }
    }
    return matched;
}

function buildOtpAuthUri({ account, issuer = 'Rownaa Admin', secret }) {
    const encIssuer = encodeURIComponent(issuer);
    const encAccount = encodeURIComponent(String(account || 'admin'));
    return `otpauth://totp/${encIssuer}:${encAccount}?secret=${encodeURIComponent(secret)}&issuer=${encIssuer}&algorithm=SHA1&digits=6&period=30`;
}

function generateRecoveryCodes(count = 6) {
    const codes = [];
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let i = 0; i < count; i++) {
        const raw = crypto.randomBytes(10);
        let code = '';
        for (let j = 0; j < 10; j++) {
            if (j === 4) code += '-';
            code += chars[raw[j] % chars.length];
        }
        codes.push(code);
    }
    return codes;
}

function hashRecoveryCode(code) {
    const normalized = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    return crypto.createHash('sha256').update(`rownaa-2fa-rec:${normalized}`).digest('hex');
}

module.exports = {
    base32Encode,
    base32Decode,
    generateSecret,
    generateTotp,
    verifyTotp,
    buildOtpAuthUri,
    generateRecoveryCodes,
    hashRecoveryCode
};
