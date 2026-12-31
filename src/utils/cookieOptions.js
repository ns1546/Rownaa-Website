const { TRUST_PROXY } = require('../config/env');

function getCookieOptions(req, maxAgeMs = 7 * 24 * 60 * 60 * 1000) {
    const xfProto = TRUST_PROXY
        ? String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase()
        : '';
    const isHttps = Boolean(req && (req.secure || xfProto === 'https'));
    return {
        httpOnly: true,
        secure: isHttps,
        sameSite: 'lax',
        path: '/',
        maxAge: maxAgeMs
    };
}

module.exports = { getCookieOptions };
