const crypto = require('crypto');

function hmac(key, data) {
    return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data) {
    return crypto.createHash('sha256').update(data).digest('hex');
}

function encodeS3Path(key) {
    return String(key || '')
        .split('/')
        .map(seg => encodeURIComponent(seg).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase()))
        .join('/');
}

function isConfigured(cfg) {
    return Boolean(
        cfg &&
        cfg.bucket &&
        cfg.accessKeyId &&
        cfg.secretAccessKey &&
        (cfg.endpoint || cfg.region)
    );
}

function buildObjectUrl(cfg, key) {
    const cleanKey = String(key || '').replace(/^\/+/, '');
    const encodedKey = encodeS3Path(cleanKey);
    const region = String(cfg.region || 'us-east-1').trim();
    const bucket = String(cfg.bucket || '').trim();
    const endpoint = String(cfg.endpoint || '').trim().replace(/\/+$/, '');

    if (endpoint) {
        const u = new URL(endpoint);
        if (cfg.forcePathStyle) {
            return `${u.protocol}//${u.host}/${encodeURIComponent(bucket)}/${encodedKey}`;
        }
        return `${u.protocol}//${bucket}.${u.host}/${encodedKey}`;
    }
    if (cfg.forcePathStyle) {
        return `https://s3.${region}.amazonaws.com/${encodeURIComponent(bucket)}/${encodedKey}`;
    }
    return `https://${bucket}.s3.${region}.amazonaws.com/${encodedKey}`;
}

function signRequest({ method, url, region = 'us-east-1', accessKeyId, secretAccessKey, payloadHash, contentType, now = new Date() }) {
    const parsed = new URL(url);
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const service = 's3';
    const host = parsed.host;
    const hash = payloadHash || sha256Hex('');

    const canonicalHeadersMap = {
        host,
        'x-amz-content-sha256': hash,
        'x-amz-date': amzDate
    };
    if (contentType) {
        canonicalHeadersMap['content-type'] = contentType;
    }

    const sortedKeys = Object.keys(canonicalHeadersMap).sort();
    const canonicalHeaders = sortedKeys.map(k => `${k}:${String(canonicalHeadersMap[k]).trim()}\n`).join('');
    const signedHeaders = sortedKeys.join(';');

    const canonicalUri = parsed.pathname || '/';
    const canonicalQuery = Array.from(parsed.searchParams.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
        .join('&');

    const canonicalRequest = [
        method.toUpperCase(),
        canonicalUri,
        canonicalQuery,
        canonicalHeaders,
        signedHeaders,
        hash
    ].join('\n');

    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
    const stringToSign = [
        'AWS4-HMAC-SHA256',
        amzDate,
        credentialScope,
        sha256Hex(canonicalRequest)
    ].join('\n');

    const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
    const kRegion = hmac(kDate, region);
    const kService = hmac(kRegion, service);
    const kSigning = hmac(kService, 'aws4_request');
    const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

    const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    const headers = {
        Host: host,
        'x-amz-date': amzDate,
        'x-amz-content-sha256': hash,
        Authorization: authorization
    };
    if (contentType) headers['Content-Type'] = contentType;
    return headers;
}

async function putObject(cfg, key, buffer, contentType = 'application/octet-stream') {
    if (!isConfigured(cfg)) {
        throw new Error('S3 backup destination is not configured');
    }
    const url = buildObjectUrl(cfg, key);
    const payload = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    const payloadHash = sha256Hex(payload);
    const headers = signRequest({
        method: 'PUT',
        url,
        region: cfg.region || 'us-east-1',
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
        payloadHash,
        contentType
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    if (timer.unref) timer.unref();
    try {
        const res = await fetch(url, {
            method: 'PUT',
            headers,
            body: payload,
            signal: controller.signal
        });
        if (!res.ok) {
            const errTxt = await res.text().catch(() => '');
            throw new Error(`S3 PUT ${cfg.bucket}/${key} failed with HTTP ${res.status}${errTxt ? ': ' + errTxt.slice(0, 120) : ''}`);
        }
        return {
            ok: true,
            url,
            bucket: cfg.bucket,
            key,
            sha256: payloadHash,
            etag: res.headers?.get ? (res.headers.get('etag') || '') : ''
        };
    } finally {
        clearTimeout(timer);
    }
}

async function getObject(cfg, key) {
    if (!isConfigured(cfg)) {
        throw new Error('S3 backup destination is not configured');
    }
    const url = buildObjectUrl(cfg, key);
    const headers = signRequest({
        method: 'GET',
        url,
        region: cfg.region || 'us-east-1',
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
        payloadHash: sha256Hex('')
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    if (timer.unref) timer.unref();
    try {
        const res = await fetch(url, {
            method: 'GET',
            headers,
            signal: controller.signal
        });
        if (!res.ok) {
            throw new Error(`S3 GET ${cfg.bucket}/${key} failed with HTTP ${res.status}`);
        }
        const ab = await res.arrayBuffer();
        return Buffer.from(ab);
    } finally {
        clearTimeout(timer);
    }
}

module.exports = {
    isConfigured,
    buildObjectUrl,
    signRequest,
    putObject,
    getObject,
    sha256Hex
};
