// js/fast-api.js
// Enterprise Instant-Click API Acceleration Layer
// - In-flight GET request deduplication (concurrent identical calls share 1 request)
// - Short 8-second in-memory cache for same-origin GET list/metrics endpoints (0ms tab clicks)
// - Never caches auth/me/media/health/db or single-item inspection/edit detail endpoints
// - Zero-stale-data guarantee: ANY POST/PUT/PATCH/DELETE to /api/ clears the cache immediately
(function () {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  if (window.RownaaFastApi) return;

  const nativeFetch = window.fetch.bind(window);
  const TTL_MS = 8000;
  const MAX_ENTRIES = 80;
  const memCache = new Map();
  const inFlight = new Map();

  const NEVER_CACHE_PREFIXES = [
    '/api/auth',
    '/api/me',
    '/api/settings/db',
    '/api/media',
    '/api/health',
    '/api/otp',
    '/api/payments/bkash',
    '/api/payments/nagad',
    '/api/payments/ssl'
  ];

  // Single-item detail endpoints used by inspection/edit modals must always read fresh from server
  const DETAIL_ITEM_PATTERNS = [
    /^\/api\/fleet-registry\/vehicles\/[^/?#]+/i,
    /^\/api\/fleet-registry\/organizations\/[^/?#]+/i,
    /^\/api\/drivers\/[^/?#]+/i,
    /^\/api\/inventory\/(?!categories(?:$|[?#]))[^/?#]+/i,
    /^\/api\/bookings\/[^/?#]+/i,
    /^\/api\/users\/(?!owners(?:$|[?#])|customers(?:$|[?#])|staff(?:$|[?#]))[^/?#]+/i
  ];

  function clear() {
    memCache.clear();
  }

  function invalidatePrefix(prefix) {
    const p = String(prefix || '');
    for (const key of Array.from(memCache.keys())) {
      if (key.startsWith(p)) memCache.delete(key);
    }
  }

  function parseRequestMeta(input, init) {
    const rawUrl = typeof input === 'string'
      ? input
      : (input && typeof input.url === 'string' ? input.url : '');
    if (!rawUrl) return null;

    let url;
    try {
      url = new URL(rawUrl, window.location.origin);
    } catch (_) {
      return null;
    }

    if (url.origin !== window.location.origin) return null;
    if (!url.pathname.startsWith('/api/')) return null;

    const method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    const cacheMode = (init && init.cache) || (input && input.cache) || '';
    let hasNoCacheHeader = false;
    const rawHeaders = init && init.headers;
    if (rawHeaders) {
      if (typeof rawHeaders.get === 'function') {
        hasNoCacheHeader = Boolean(rawHeaders.get('X-No-Cache') || rawHeaders.get('x-no-cache'));
      } else if (typeof rawHeaders === 'object') {
        hasNoCacheHeader = Boolean(rawHeaders['X-No-Cache'] || rawHeaders['x-no-cache']);
      }
    }

    return {
      key: url.pathname + url.search,
      pathname: url.pathname,
      method,
      skipCache: cacheMode === 'no-store' || hasNoCacheHeader
    };
  }

  function isCacheableGet(meta) {
    if (!meta || meta.method !== 'GET' || meta.skipCache) return false;
    for (let i = 0; i < NEVER_CACHE_PREFIXES.length; i++) {
      if (meta.pathname.startsWith(NEVER_CACHE_PREFIXES[i])) return false;
    }
    for (let i = 0; i < DETAIL_ITEM_PATTERNS.length; i++) {
      if (DETAIL_ITEM_PATTERNS[i].test(meta.pathname)) return false;
    }
    return true;
  }

  function setCache(key, entry) {
    if (memCache.size >= MAX_ENTRIES) {
      const oldestKey = memCache.keys().next().value;
      if (oldestKey !== undefined) memCache.delete(oldestKey);
    }
    memCache.set(key, entry);
  }

  window.fetch = function (input, init) {
    const meta = parseRequestMeta(input, init);
    if (!meta) return nativeFetch(input, init);

    if (meta.method !== 'GET' && meta.method !== 'HEAD') {
      // Any write immediately clears the client GET cache so subsequent reads are always fresh
      clear();
      return nativeFetch(input, init).then((res) => {
        clear();
        return res;
      });
    }

    if (!isCacheableGet(meta)) {
      return nativeFetch(input, init);
    }

    const now = Date.now();
    const cached = memCache.get(meta.key);
    if (cached && cached.expiresAt > now) {
      return Promise.resolve(cached.response.clone());
    }
    if (cached) memCache.delete(meta.key);

    const existingFlight = inFlight.get(meta.key);
    if (existingFlight) {
      return existingFlight.then((res) => res.clone());
    }

    const reqPromise = nativeFetch(input, init)
      .then((res) => {
        inFlight.delete(meta.key);
        if (res && res.ok && res.status === 200) {
          const ct = String(res.headers.get('content-type') || '');
          if (ct.includes('application/json')) {
            setCache(meta.key, {
              response: res.clone(),
              expiresAt: Date.now() + TTL_MS
            });
          }
        }
        return res;
      })
      .catch((err) => {
        inFlight.delete(meta.key);
        throw err;
      });

    inFlight.set(meta.key, reqPromise);
    return reqPromise.then((res) => res.clone());
  };

  ['bookingUpdated', 'paymentUpdated', 'inventoryUpdated', 'driverUpdated', 'ownerUpdated'].forEach((evt) => {
    window.addEventListener(evt, clear);
  });

  window.RownaaFastApi = {
    clear,
    invalidatePrefix
  };
})();
