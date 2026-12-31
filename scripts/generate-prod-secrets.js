#!/usr/bin/env node
/**
 * Generate cryptographically strong random production secrets for .env
 * Usage: npm run security:gen-keys
 */
const crypto = require('crypto');

const jwtSecret = crypto.randomBytes(48).toString('hex');
const cookieSecret = crypto.randomBytes(48).toString('hex');
const kycKey = crypto.randomBytes(48).toString('hex');

console.log('\n============================================================');
console.log('  ROWNAA PRODUCTION CRYPTOGRAPHIC SECRETS (COPY TO .env)');
console.log('============================================================');
console.log(`JWT_SECRET=${jwtSecret}`);
console.log(`COOKIE_SECRET=${cookieSecret}`);
console.log(`KYC_ENCRYPTION_KEY=${kycKey}`);
console.log('============================================================');
console.log('Keep these values strictly private in your live server .env.');
console.log('Never commit .env to Git or share it in chat/email.\n');
