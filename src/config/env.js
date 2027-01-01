require('dotenv').config();

const NODE_ENV = process.env.NODE_ENV || 'development';
const INSECURE_DEFAULTS = new Set([
    'super_secret_local_dev_key_123',
    'super_secret_development_key',
    'ub3r_s3cur3_faang_l3v3l_k3y_9988776655',
    'cookie_secret_key_rownaa_456',
    'changeme',
    'secret'
]);

const JWT_SECRET = process.env.JWT_SECRET || (NODE_ENV === 'production' ? '' : 'super_secret_local_dev_key_123');
const COOKIE_SECRET = process.env.COOKIE_SECRET || (NODE_ENV === 'production' ? '' : 'cookie_secret_key_rownaa_456');
const KYC_ENCRYPTION_KEY = process.env.KYC_ENCRYPTION_KEY || (NODE_ENV === 'production' ? '' : 'dev_only_kyc_aes256_key_32chars_min!');

if (NODE_ENV === 'production') {
    if (!JWT_SECRET || JWT_SECRET.length < 32 || INSECURE_DEFAULTS.has(JWT_SECRET)) {
        throw new Error('[FATAL] Production startup blocked: JWT_SECRET must be set to a unique cryptographically strong secret (min 32 characters).');
    }
    if (!COOKIE_SECRET || COOKIE_SECRET.length < 32 || INSECURE_DEFAULTS.has(COOKIE_SECRET)) {
        throw new Error('[FATAL] Production startup blocked: COOKIE_SECRET must be set to a unique cryptographically strong secret (min 32 characters).');
    }
    if (!KYC_ENCRYPTION_KEY || KYC_ENCRYPTION_KEY.length < 32 || KYC_ENCRYPTION_KEY.startsWith('dev_only_')) {
        throw new Error('[FATAL] Production startup blocked: KYC_ENCRYPTION_KEY must be set to a unique secret (min 32 characters) for field-level KYC/NID encryption.');
    }
}

const rawAppUrl = String(process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`).trim().replace(/\/+$/, '');
const rawAllowedOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',')
    : ['http://localhost:8080', 'http://127.0.0.1:8080', 'http://localhost:3000', 'http://127.0.0.1:3000'];
const normalizedAllowedOrigins = Array.from(new Set([
    ...rawAllowedOrigins.map(o => String(o || '').trim().replace(/\/+$/, '')).filter(Boolean),
    ...(rawAppUrl ? [rawAppUrl] : [])
]));

const rawTrustProxy = String(process.env.TRUST_PROXY ?? '').trim().toLowerCase();
const parsedTrustProxy = rawTrustProxy === '0' || rawTrustProxy === 'false'
    ? 0
    : (/^\d+$/.test(rawTrustProxy)
        ? Math.max(1, parseInt(rawTrustProxy, 10))
        : (rawTrustProxy === 'true' || NODE_ENV === 'production' ? 1 : 0));

const DEVELOPER_ADMIN_EMAILS = Array.from(new Set(
    String(process.env.DEVELOPER_ADMIN_EMAILS || 'nstasin81@gmail.com')
        .split(',')
        .map(e => String(e || '').trim().toLowerCase())
        .filter(Boolean)
));

function isDeveloperAdminEmail(val) {
    const clean = String(val || '').trim().toLowerCase();
    return Boolean(clean && DEVELOPER_ADMIN_EMAILS.includes(clean));
}

module.exports = {
    PORT: process.env.PORT || 3000,
    NODE_ENV,
    JWT_SECRET,
    JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
    ADMIN_JWT_EXPIRES_IN: process.env.ADMIN_JWT_EXPIRES_IN || '8h',
    ADMIN_LOGIN_SLUG: String(process.env.ADMIN_LOGIN_SLUG || '').trim().replace(/^\/+|\/+$/g, ''),
    DEVELOPER_ADMIN_EMAILS,
    isDeveloperAdminEmail,
    COOKIE_SECRET,
    KYC_ENCRYPTION_KEY,
    BACKUP_DIR: process.env.BACKUP_DIR || './backups',
    BACKUP_SECONDARY_DIR: process.env.BACKUP_SECONDARY_DIR || '',
    BACKUP_INTERVAL_MINUTES: Math.max(5, parseInt(process.env.BACKUP_INTERVAL_MINUTES || '60', 10) || 60),
    BACKUP_RETENTION_COUNT: Math.max(3, parseInt(process.env.BACKUP_RETENTION_COUNT || '48', 10) || 48),
    BACKUP_S3: {
        endpoint: String(process.env.BACKUP_S3_ENDPOINT || '').trim().replace(/\/+$/, ''),
        bucket: String(process.env.BACKUP_S3_BUCKET || '').trim(),
        region: String(process.env.BACKUP_S3_REGION || 'us-east-1').trim(),
        accessKeyId: String(process.env.BACKUP_S3_ACCESS_KEY_ID || '').trim(),
        secretAccessKey: String(process.env.BACKUP_S3_SECRET_ACCESS_KEY || '').trim(),
        prefix: String(process.env.BACKUP_S3_PREFIX || 'rownaa-backups').trim().replace(/^\/+|\/+$/g, ''),
        forcePathStyle: process.env.BACKUP_S3_FORCE_PATH_STYLE === 'true'
    },
    BACKUP_S3_DR: {
        endpoint: String(process.env.BACKUP_S3_DR_ENDPOINT || '').trim().replace(/\/+$/, ''),
        bucket: String(process.env.BACKUP_S3_DR_BUCKET || '').trim(),
        region: String(process.env.BACKUP_S3_DR_REGION || 'auto').trim(),
        accessKeyId: String(process.env.BACKUP_S3_DR_ACCESS_KEY_ID || '').trim(),
        secretAccessKey: String(process.env.BACKUP_S3_DR_SECRET_ACCESS_KEY || '').trim(),
        prefix: String(process.env.BACKUP_S3_DR_PREFIX || 'rownaa-backups-dr').trim().replace(/^\/+|\/+$/g, ''),
        forcePathStyle: process.env.BACKUP_S3_DR_FORCE_PATH_STYLE === 'true'
    },
    BACKUP_ALERT_EMAIL: String(process.env.BACKUP_ALERT_EMAIL || '').trim(),
    BACKUP_WEBHOOK_URL: String(process.env.BACKUP_WEBHOOK_URL || '').trim(),
    DB_ENGINE: process.env.DB_ENGINE || (process.env.DATABASE_URL ? 'postgres' : 'sqlite'),
    TRUST_PROXY: parsedTrustProxy,
    APP_URL: rawAppUrl,
    ALLOWED_ORIGINS: normalizedAllowedOrigins,
    MANUAL_PAYMENT: {
        bkashNumber: process.env.MANUAL_BKASH_NUMBER || '',
        nagadNumber: process.env.MANUAL_NAGAD_NUMBER || '',
        rocketNumber: process.env.MANUAL_ROCKET_NUMBER || '',
        bankAccount: process.env.MANUAL_BANK_ACCOUNT || ''
    },
    PAYMENT_GATEWAYS: {
        sslcommerz: {
            storeId: process.env.SSLCZ_STORE_ID || '',
            storePasswd: process.env.SSLCZ_STORE_PASSWD || '',
            isLive: process.env.SSLCZ_IS_LIVE === 'true'
        },
        bkash: {
            appKey: process.env.BKASH_APP_KEY || '',
            appSecret: process.env.BKASH_APP_SECRET || '',
            username: process.env.BKASH_USERNAME || '',
            password: process.env.BKASH_PASSWORD || '',
            baseUrl: process.env.BKASH_BASE_URL || 'https://tokenized.pay.bka.sh/v1.2.0-beta'
        },
        nagad: {
            merchantId: process.env.NAGAD_MERCHANT_ID || '',
            publicKey: process.env.NAGAD_PUBLIC_KEY || '',
            privateKey: process.env.NAGAD_PRIVATE_KEY || '',
            baseUrl: process.env.NAGAD_BASE_URL || 'https://api.mynagad.com/api/dfs'
        }
    },
    EMAIL: {
        host: process.env.SMTP_HOST || '',
        port: parseInt(process.env.SMTP_PORT || '587', 10),
        secure: process.env.SMTP_SECURE === 'true',
        user: process.env.SMTP_USER || '',
        pass: process.env.SMTP_PASS || '',
        from: process.env.EMAIL_FROM || 'Rownaa Official <noreply@rownaa.com>',
        apiProvider: String(process.env.EMAIL_API_PROVIDER || '').trim().toLowerCase(),
        apiKey: String(process.env.EMAIL_API_KEY || '').trim(),
        appsScriptUrl: String(process.env.EMAIL_APPS_SCRIPT_URL || '').trim(),
        appsScriptSecret: String(process.env.EMAIL_APPS_SCRIPT_SECRET || '').trim()
    },
    GOOGLE_AUTH: {
        clientId: process.env.GOOGLE_CLIENT_ID || '',
        clientSecret: process.env.GOOGLE_CLIENT_SECRET || ''
    },
    SMS: {
        provider: process.env.SMS_PROVIDER || 'bulksmsbd',
        apiKey: process.env.SMS_API_KEY || '',
        senderId: process.env.SMS_SENDER_ID || '',
        baseUrl: process.env.SMS_BASE_URL || 'https://bulksmsbd.net/api/smsapi',
        adminAlertPhone: process.env.ADMIN_ALERT_PHONE || ''
    },
    GEO: {
        googleMapsApiKey: String(process.env.GOOGLE_MAPS_API_KEY || '').trim(),
        barikoiApiKey: String(process.env.BARIKOI_API_KEY || '').trim()
    }
};
