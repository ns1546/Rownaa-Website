#!/usr/bin/env node
/**
 * Rownaa Safe Local Performance & Resilience Check (k6 / Locust / Vegeta inspired)
 * Runs controlled local concurrency checks STRICTLY against localhost/127.0.0.1
 * to measure response speed, P95 latency, and stability without external traffic.
 *
 * Usage: npm run perf:check
 */

const baseUrl = String(process.env.PERF_TARGET_URL || 'http://127.0.0.1:3000').trim();
const parsed = new URL(baseUrl);
if (!['127.0.0.1', 'localhost'].includes(parsed.hostname)) {
    console.error('[Blocked] perf:check only runs against localhost / 127.0.0.1.');
    process.exit(1);
}

const TOTAL_REQUESTS = Math.min(200, Math.max(10, Number(process.env.PERF_REQUESTS) || 60));
const CONCURRENCY = Math.min(20, Math.max(1, Number(process.env.PERF_CONCURRENCY) || 10));
const ENDPOINTS = ['/api/health', '/api/inventory', '/api/pricing'];

async function runBenchmark() {
    const latencies = [];
    let okCount = 0;
    let failCount = 0;
    const started = Date.now();

    let nextIdx = 0;
    async function worker() {
        while (true) {
            const idx = nextIdx++;
            if (idx >= TOTAL_REQUESTS) break;
            const endpoint = ENDPOINTS[idx % ENDPOINTS.length];
            const t0 = Date.now();
            try {
                const res = await fetch(`${baseUrl}${endpoint}`);
                const elapsed = Date.now() - t0;
                latencies.push(elapsed);
                if (res.ok) okCount += 1;
                else failCount += 1;
            } catch (_) {
                failCount += 1;
            }
        }
    }

    await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
    const totalMs = Math.max(1, Date.now() - started);
    latencies.sort((a, b) => a - b);
    const avg = latencies.length ? Math.round(latencies.reduce((s, v) => s + v, 0) / latencies.length) : 0;
    const p95 = latencies.length ? latencies[Math.min(latencies.length - 1, Math.ceil(latencies.length * 0.95) - 1)] : 0;
    const rps = Math.round((TOTAL_REQUESTS / (totalMs / 1000)) * 10) / 10;

    console.log('\n============================================================');
    console.log('  ROWNAA LOCAL PERFORMANCE & CONCURRENCY REPORT');
    console.log('============================================================');
    console.log(`  Target          : ${baseUrl}`);
    console.log(`  Requests        : ${TOTAL_REQUESTS} (${CONCURRENCY} concurrent)`);
    console.log(`  Succeeded       : ${okCount} | Failed: ${failCount}`);
    console.log(`  Throughput      : ${rps} req/sec`);
    console.log(`  Average Latency : ${avg} ms | P95 Latency: ${p95} ms`);
    console.log('============================================================\n');

    if (failCount > 0) process.exit(1);
}

runBenchmark().catch((err) => {
    console.error('[perf:check] Failed (is the local Rownaa server running on port 3000?):', err.message);
    process.exit(1);
});
