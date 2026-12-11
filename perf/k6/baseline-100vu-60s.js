/**
 * BioAnalyzer — Phase 8.2 Baseline Load Test (100 VUs / 60s Sustained)
 *
 * Targets ONLY read-only, unauthenticated FastAPI health endpoints on the local WSL backend:
 *   - GET /api/v1/health
 *   - GET /api/v1/docking/health
 *
 * Safety:
 *   - Default K6_BASE_URL is http://127.0.0.1:8000.
 *   - Refuses non-local hosts (e.g., GitHub Pages or Supabase) unless K6_ALLOW_NON_LOCAL=true.
 *   - Zero credentials, zero write operations, zero external API calls.
 */

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';

const BASE_URL = (__ENV.K6_BASE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
const THINK_TIME_MS = Math.max(0, Number(__ENV.K6_THINK_TIME_MS || '500'));
const REQUEST_TIMEOUT = __ENV.K6_TIMEOUT || '10s';
const SUMMARY_JSON_PATH = __ENV.K6_SUMMARY_JSON || 'docs/perf-reports/baseline-100vu-60s-summary.json';
const SUMMARY_MD_PATH = __ENV.K6_SUMMARY_MD || 'docs/perf-reports/baseline-100vu-60s-summary.md';

// Guard against accidental traffic to GitHub Pages, Supabase, or non-local hosts.
const LOCAL_HOST_RE = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i;
if (!LOCAL_HOST_RE.test(BASE_URL) && __ENV.K6_ALLOW_NON_LOCAL !== 'true') {
  throw new Error(
    `Refusing to run baseline load test against non-local URL "${BASE_URL}". ` +
      'Use http://127.0.0.1:8000 (default) or explicitly set K6_ALLOW_NON_LOCAL=true with approval.'
  );
}

// Per-endpoint custom metrics
const healthDuration = new Trend('endpoint_health_duration', true);
const dockingHealthDuration = new Trend('endpoint_docking_health_duration', true);
const healthRequests = new Counter('endpoint_health_requests');
const healthFailures = new Counter('endpoint_health_failures');
const dockingHealthRequests = new Counter('endpoint_docking_health_requests');
const dockingHealthFailures = new Counter('endpoint_docking_health_failures');

// HTTP status-code distribution counters
const status200 = new Counter('http_status_200');
const status4xx = new Counter('http_status_4xx');
const status5xx = new Counter('http_status_5xx');
const statusConnOrTimeout = new Counter('http_status_conn_or_timeout');
const statusOther = new Counter('http_status_other');

export const options = {
  stages: [
    { duration: '15s', target: 100 }, // Ramp-up 0 -> 100 VUs
    { duration: '60s', target: 100 }, // Sustained 100-VU baseline
    { duration: '15s', target: 0 },   // Graceful ramp-down
  ],
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(50)', 'p(90)', 'p(95)', 'p(99)'],
  // Initial baseline target thresholds (not guaranteed outcomes)
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    checks: ['rate>0.99'],
  },
};

function recordStatus(code) {
  if (code === 200) status200.add(1);
  else if (code === 0) statusConnOrTimeout.add(1);
  else if (code >= 400 && code < 500) status4xx.add(1);
  else if (code >= 500 && code < 600) status5xx.add(1);
  else statusOther.add(1);
}

function parseJsonSafe(res) {
  try {
    return res.json();
  } catch (_e) {
    return null;
  }
}

export default function () {
  // Deterministic 50/50 split across the two verified read-only health endpoints
  const hitMainHealth = (__VU + __ITER) % 2 === 0;

  if (hitMainHealth) {
    const res = http.get(`${BASE_URL}/api/v1/health`, {
      timeout: REQUEST_TIMEOUT,
      tags: { endpoint: 'health' },
    });
    const body = parseJsonSafe(res);
    const ok = check(res, {
      'health: status is 200': (r) => r.status === 200,
      'health: valid JSON object': () => body !== null && typeof body === 'object',
      'health: status field present': () => body !== null && typeof body.status === 'string' && body.status.length > 0,
      'health: openmm_available boolean present': () => body !== null && typeof body.openmm_available === 'boolean',
    });

    healthRequests.add(1);
    healthDuration.add(res.timings.duration);
    if (!ok) healthFailures.add(1);
    recordStatus(res.status);
  } else {
    const res = http.get(`${BASE_URL}/api/v1/docking/health`, {
      timeout: REQUEST_TIMEOUT,
      tags: { endpoint: 'docking_health' },
    });
    const body = parseJsonSafe(res);
    const ok = check(res, {
      'docking_health: status is 200': (r) => r.status === 200,
      'docking_health: valid JSON object': () => body !== null && typeof body === 'object',
      'docking_health: status field present': () => body !== null && typeof body.status === 'string' && body.status.length > 0,
      'docking_health: vina_available boolean present': () => body !== null && typeof body.vina_available === 'boolean',
    });

    dockingHealthRequests.add(1);
    dockingHealthDuration.add(res.timings.duration);
    if (!ok) dockingHealthFailures.add(1);
    recordStatus(res.status);
  }

  if (THINK_TIME_MS > 0) {
    sleep(THINK_TIME_MS / 1000);
  }
}

function metricVal(metrics, name, field, fallback = 0) {
  if (!metrics || !metrics[name] || !metrics[name].values) return fallback;
  const v = metrics[name].values[field];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function round(n, digits = 2) {
  return Number((Number(n) || 0).toFixed(digits));
}

function extractTrend(metrics, name) {
  return {
    avg_ms: round(metricVal(metrics, name, 'avg')),
    min_ms: round(metricVal(metrics, name, 'min')),
    max_ms: round(metricVal(metrics, name, 'max')),
    p50_ms: round(metricVal(metrics, name, 'p(50)', metricVal(metrics, name, 'med'))),
    p90_ms: round(metricVal(metrics, name, 'p(90)')),
    p95_ms: round(metricVal(metrics, name, 'p(95)')),
    p99_ms: round(metricVal(metrics, name, 'p(99)')),
  };
}

export function handleSummary(data) {
  const m = data.metrics || {};
  const totalReqs = Math.round(metricVal(m, 'http_reqs', 'count'));
  const rps = round(metricVal(m, 'http_reqs', 'rate'));
  const failedReqs = Math.round(metricVal(m, 'http_req_failed', 'passes'));
  const succeededReqs = Math.max(0, totalReqs - failedReqs);
  const failureRatePct = totalReqs > 0 ? round((failedReqs / totalReqs) * 100, 3) : 0;
  const checksPassPct = round(metricVal(m, 'checks', 'rate') * 100, 2);
  const runDurationSec = round((data.state && data.state.testRunDurationMs ? data.state.testRunDurationMs : 0) / 1000, 2);
  const timestampUtc = new Date().toISOString();

  const overallLatency = extractTrend(m, 'http_req_duration');
  const healthCount = Math.round(metricVal(m, 'endpoint_health_requests', 'count'));
  const healthFail = Math.round(metricVal(m, 'endpoint_health_failures', 'count'));
  const dockCount = Math.round(metricVal(m, 'endpoint_docking_health_requests', 'count'));
  const dockFail = Math.round(metricVal(m, 'endpoint_docking_health_failures', 'count'));

  const statusDist = {
    '200': Math.round(metricVal(m, 'http_status_200', 'count')),
    '4xx': Math.round(metricVal(m, 'http_status_4xx', 'count')),
    '5xx': Math.round(metricVal(m, 'http_status_5xx', 'count')),
    'timeout_or_connection_error': Math.round(metricVal(m, 'http_status_conn_or_timeout', 'count')),
    'other': Math.round(metricVal(m, 'http_status_other', 'count')),
  };

  const thresholds = {};
  for (const [k, def] of Object.entries(m)) {
    if (def && def.thresholds) {
      thresholds[k] = def.thresholds;
    }
  }

  const report = {
    schema_version: '1.0.0',
    test_name: 'BioAnalyzer Baseline Load Test (100 VUs / 60s)',
    timestamp_utc: timestampUtc,
    configuration: {
      target_base_url: BASE_URL,
      stages: options.stages,
      peak_vus: 100,
      sustained_seconds: 60,
      think_time_ms: THINK_TIME_MS,
      request_timeout: REQUEST_TIMEOUT,
      endpoints: ['GET /api/v1/health', 'GET /api/v1/docking/health'],
      distribution: '50% / 50%',
    },
    execution: {
      duration_seconds: runDurationSec,
      total_requests: totalReqs,
      successful_requests: succeededReqs,
      failed_requests: failedReqs,
      failure_rate_pct: failureRatePct,
      requests_per_second: rps,
      checks_pass_rate_pct: checksPassPct,
    },
    latency_ms: overallLatency,
    http_status_distribution: statusDist,
    endpoints: {
      'GET /api/v1/health': {
        requests: healthCount,
        failed_checks: healthFail,
        failure_rate_pct: healthCount > 0 ? round((healthFail / healthCount) * 100, 3) : 0,
        latency_ms: extractTrend(m, 'endpoint_health_duration'),
      },
      'GET /api/v1/docking/health': {
        requests: dockCount,
        failed_checks: dockFail,
        failure_rate_pct: dockCount > 0 ? round((dockFail / dockCount) * 100, 3) : 0,
        latency_ms: extractTrend(m, 'endpoint_docking_health_duration'),
      },
    },
    thresholds,
  };

  const md = [
    '# BioAnalyzer — Baseline Load Test Summary (100 VUs / 60s)',
    '',
    `- **Timestamp (UTC):** \`${timestampUtc}\``,
    `- **Target Base URL:** \`${BASE_URL}\``,
    `- **Workload:** 0 → 100 VUs (15s) · 100 VUs sustained (60s) · 100 → 0 VUs (15s)`,
    `- **Actual Run Duration:** \`${runDurationSec}s\``,
    `- **Think Time:** \`${THINK_TIME_MS} ms\` · **Timeout:** \`${REQUEST_TIMEOUT}\``,
    '',
    '## Overall Throughput & Reliability',
    '',
    '| Metric | Value |',
    '| :--- | ---: |',
    `| Total Requests | ${totalReqs} |`,
    `| Successful Requests | ${succeededReqs} |`,
    `| Failed Requests | ${failedReqs} (${failureRatePct}%) |`,
    `| Requests / Second (RPS) | ${rps} |`,
    `| Checks Pass Rate | ${checksPassPct}% |`,
    '',
    '## Overall Latency (ms)',
    '',
    '| Avg | Min | p50 | p90 | p95 | p99 | Max |',
    '| ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    `| ${overallLatency.avg_ms} | ${overallLatency.min_ms} | ${overallLatency.p50_ms} | ${overallLatency.p90_ms} | ${overallLatency.p95_ms} | ${overallLatency.p99_ms} | ${overallLatency.max_ms} |`,
    '',
    '## HTTP Status-Code Distribution',
    '',
    '| Status Bucket | Count |',
    '| :--- | ---: |',
    `| HTTP 200 | ${statusDist['200']} |`,
    `| HTTP 4xx | ${statusDist['4xx']} |`,
    `| HTTP 5xx | ${statusDist['5xx']} |`,
    `| Timeout / Connection Error (0) | ${statusDist['timeout_or_connection_error']} |`,
    `| Other | ${statusDist['other']} |`,
    '',
    '## Endpoint-Level Breakdown',
    '',
    '| Endpoint | Requests | Failed | Avg (ms) | p50 (ms) | p90 (ms) | p95 (ms) | p99 (ms) | Max (ms) |',
    '| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    `| \`GET /api/v1/health\` | ${healthCount} | ${healthFail} | ${report.endpoints['GET /api/v1/health'].latency_ms.avg_ms} | ${report.endpoints['GET /api/v1/health'].latency_ms.p50_ms} | ${report.endpoints['GET /api/v1/health'].latency_ms.p90_ms} | ${report.endpoints['GET /api/v1/health'].latency_ms.p95_ms} | ${report.endpoints['GET /api/v1/health'].latency_ms.p99_ms} | ${report.endpoints['GET /api/v1/health'].latency_ms.max_ms} |`,
    `| \`GET /api/v1/docking/health\` | ${dockCount} | ${dockFail} | ${report.endpoints['GET /api/v1/docking/health'].latency_ms.avg_ms} | ${report.endpoints['GET /api/v1/docking/health'].latency_ms.p50_ms} | ${report.endpoints['GET /api/v1/docking/health'].latency_ms.p90_ms} | ${report.endpoints['GET /api/v1/docking/health'].latency_ms.p95_ms} | ${report.endpoints['GET /api/v1/docking/health'].latency_ms.p99_ms} | ${report.endpoints['GET /api/v1/docking/health'].latency_ms.max_ms} |`,
    '',
  ].join('\n');

  return {
    [SUMMARY_JSON_PATH]: JSON.stringify(report, null, 2) + '\n',
    [SUMMARY_MD_PATH]: md,
    stdout: `\n[BioAnalyzer k6 Baseline] Total=${totalReqs}, RPS=${rps}, Failed=${failedReqs} (${failureRatePct}%), p95=${overallLatency.p95_ms}ms, p99=${overallLatency.p99_ms}ms\nReports written to:\n  - ${SUMMARY_JSON_PATH}\n  - ${SUMMARY_MD_PATH}\n`,
  };
}
