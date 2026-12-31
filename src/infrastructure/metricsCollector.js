/**
 * Built-In Observability, Metrics & Runtime Anomaly Collector
 * Inspired by Prometheus, Grafana, Loki, Uptime Kuma & Falco.
 */

const MAX_LATENCY_SAMPLES = 500;
const MAX_SLOW_REQUESTS = 30;
const MAX_ANOMALIES = 40;
const SLOW_THRESHOLD_MS = 500;

const latencySamples = [];
const slowRequests = [];
const anomalies = [];
const routeHits = new Map();

const counters = {
    startedAt: Date.now(),
    totalRequests: 0,
    activeRequests: 0,
    status2xx: 0,
    status3xx: 0,
    status4xx: 0,
    status5xx: 0,
    totalDurationMs: 0
};

function recordAnomaly(severity, code, message, meta = {}) {
    anomalies.unshift({
        timestamp: new Date().toISOString(),
        severity, // 'info' | 'warning' | 'critical'
        code,
        message: String(message || '').slice(0, 240),
        meta
    });
    if (anomalies.length > MAX_ANOMALIES) anomalies.pop();
}

function metricsMiddleware(req, res, next) {
    const startHr = process.hrtime.bigint();
    counters.activeRequests += 1;

    res.on('finish', () => {
        counters.activeRequests = Math.max(0, counters.activeRequests - 1);
        const durationMs = Number(process.hrtime.bigint() - startHr) / 1e6;
        const status = res.statusCode || 200;

        counters.totalRequests += 1;
        counters.totalDurationMs += durationMs;

        if (status >= 500) counters.status5xx += 1;
        else if (status >= 400) counters.status4xx += 1;
        else if (status >= 300) counters.status3xx += 1;
        else counters.status2xx += 1;

        latencySamples.push(durationMs);
        if (latencySamples.length > MAX_LATENCY_SAMPLES) latencySamples.shift();

        const cleanRoute = String(req.path || '/').split('?')[0].slice(0, 80);
        if (routeHits.size < 200 || routeHits.has(cleanRoute)) {
            routeHits.set(cleanRoute, (routeHits.get(cleanRoute) || 0) + 1);
        }

        if (durationMs >= SLOW_THRESHOLD_MS) {
            slowRequests.unshift({
                timestamp: new Date().toISOString(),
                method: req.method,
                path: cleanRoute,
                status,
                durationMs: Math.round(durationMs)
            });
            if (slowRequests.length > MAX_SLOW_REQUESTS) slowRequests.pop();
        }

        if (status >= 500) {
            recordAnomaly('critical', 'RUNTIME_5XX_ERROR', `Server returned ${status} on ${req.method} ${cleanRoute}`, {
                status,
                durationMs: Math.round(durationMs)
            });
        }
    });

    next();
}

function computePercentile(arr, p) {
    if (!arr.length) return 0;
    const sorted = [...arr].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
    return Math.round(sorted[idx] * 10) / 10;
}

function getSnapshot() {
    const mem = process.memoryUsage();
    const uptimeSeconds = Math.round(process.uptime());
    const avgLatencyMs = counters.totalRequests > 0
        ? Math.round((counters.totalDurationMs / counters.totalRequests) * 10) / 10
        : 0;
    const p95LatencyMs = computePercentile(latencySamples, 95);
    const p99LatencyMs = computePercentile(latencySamples, 99);
    const errorRatePct = counters.totalRequests > 0
        ? Math.round((counters.status5xx / counters.totalRequests) * 10000) / 100
        : 0;

    const topRoutes = Array.from(routeHits.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([path, hits]) => ({ path, hits }));

    return {
        uptimeSeconds,
        startedAt: new Date(counters.startedAt).toISOString(),
        requests: {
            total: counters.totalRequests,
            active: counters.activeRequests,
            status2xx: counters.status2xx,
            status3xx: counters.status3xx,
            status4xx: counters.status4xx,
            status5xx: counters.status5xx,
            errorRatePct
        },
        latency: {
            avgMs: avgLatencyMs,
            p95Ms: p95LatencyMs,
            p99Ms: p99LatencyMs,
            slowThresholdMs: SLOW_THRESHOLD_MS,
            recentSlowRequests: slowRequests.slice(0, 10)
        },
        memory: {
            rssMb: Math.round((mem.rss / 1048576) * 10) / 10,
            heapUsedMb: Math.round((mem.heapUsed / 1048576) * 10) / 10,
            heapTotalMb: Math.round((mem.heapTotal / 1048576) * 10) / 10
        },
        topRoutes,
        anomalies: anomalies.slice(0, 20)
    };
}

function toPrometheusText(wafStats = {}) {
    const snap = getSnapshot();
    const lines = [
        '# HELP rownaa_uptime_seconds Process uptime in seconds',
        '# TYPE rownaa_uptime_seconds gauge',
        `rownaa_uptime_seconds ${snap.uptimeSeconds}`,
        '# HELP rownaa_http_requests_total Total HTTP requests handled',
        '# TYPE rownaa_http_requests_total counter',
        `rownaa_http_requests_total{status="2xx"} ${snap.requests.status2xx}`,
        `rownaa_http_requests_total{status="3xx"} ${snap.requests.status3xx}`,
        `rownaa_http_requests_total{status="4xx"} ${snap.requests.status4xx}`,
        `rownaa_http_requests_total{status="5xx"} ${snap.requests.status5xx}`,
        '# HELP rownaa_http_latency_p95_ms 95th percentile HTTP response latency in ms',
        '# TYPE rownaa_http_latency_p95_ms gauge',
        `rownaa_http_latency_p95_ms ${snap.latency.p95Ms}`,
        '# HELP rownaa_memory_rss_mb Resident set size memory in MB',
        '# TYPE rownaa_memory_rss_mb gauge',
        `rownaa_memory_rss_mb ${snap.memory.rssMb}`,
        '# HELP rownaa_waf_blocked_total Total requests blocked by application WAF',
        '# TYPE rownaa_waf_blocked_total counter',
        `rownaa_waf_blocked_total ${Number(wafStats.totalBlocked || 0)}`,
        '# HELP rownaa_waf_active_bans Currently active IP bans',
        '# TYPE rownaa_waf_active_bans gauge',
        `rownaa_waf_active_bans ${Number(wafStats.activeBanCount || 0)}`
    ];
    return lines.join('\n') + '\n';
}

function reset() {
    latencySamples.length = 0;
    slowRequests.length = 0;
    anomalies.length = 0;
    routeHits.clear();
    counters.totalRequests = 0;
    counters.activeRequests = 0;
    counters.status2xx = 0;
    counters.status3xx = 0;
    counters.status4xx = 0;
    counters.status5xx = 0;
    counters.totalDurationMs = 0;
}

module.exports = {
    metricsMiddleware,
    recordAnomaly,
    getSnapshot,
    toPrometheusText,
    reset
};
