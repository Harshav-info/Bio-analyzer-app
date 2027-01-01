# BioAnalyzer — Baseline Load Testing (Grafana k6)

Safe, reproducible baseline load test targeting the local WSL FastAPI backend (`http://127.0.0.1:8000`) using read-only, unauthenticated health endpoints only.

---

## 1. Prerequisites & Installation

- **Grafana k6 CLI** installed in WSL (`~/.local/bin/k6`) — verify with:
  ```bash
  k6 version
  ```
- **Local FastAPI backend** running on `http://127.0.0.1:8000` (inside WSL).
- **Output directory:** Ensure `docs/perf-reports/` exists before running:
  ```bash
  mkdir -p docs/perf-reports
  ```

---

## 2. Verified Target Endpoints (50 / 50 Split)

| Weight | Method & Path | Auth | Checks |
| :---: | :--- | :---: | :--- |
| 50% | `GET /api/v1/health` | None | HTTP `200`, valid JSON object, non-empty `status`, boolean `openmm_available` |
| 50% | `GET /api/v1/docking/health` | None | HTTP `200`, valid JSON object, non-empty `status`, boolean `vina_available` |

> **Safety Guard:** `baseline-100vu-60s.js` refuses non-local URLs (including GitHub Pages and Supabase) unless `K6_ALLOW_NON_LOCAL=true` is explicitly provided. Never run load traffic against production or external rate-limited services without approval.

---

## 3. Workload Profile & Initial Target Thresholds

- **Stages (90s total):**
  1. Ramp-up: `0 → 100 VUs` over `15s`
  2. Sustained baseline: `100 VUs` for `60s`
  3. Graceful ramp-down: `100 → 0 VUs` over `15s`
- **Default Think Time:** `500 ms` per iteration (`K6_THINK_TIME_MS`)
- **Request Timeout:** `10s` (`K6_TIMEOUT`)
- **Initial Target Thresholds *(targets only — not measured results)*:**
  - `http_req_failed`: `< 1%` (`rate<0.01`)
  - `http_req_duration`: `p(95) < 500 ms`, `p(99) < 1000 ms`
  - `checks`: `> 99%` (`rate>0.99`)

---

## 4. Running the Baseline Test (When Approved)

From the repository root inside WSL:

```bash
mkdir -p docs/perf-reports
k6 run perf/k6/baseline-100vu-60s.js
```

### Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `K6_BASE_URL` | `http://127.0.0.1:8000` | Target backend base URL (local-only by default) |
| `K6_THINK_TIME_MS` | `500` | Per-iteration think time in milliseconds |
| `K6_TIMEOUT` | `10s` | HTTP request timeout |
| `K6_SUMMARY_JSON` | `docs/perf-reports/baseline-100vu-60s-summary.json` | Machine-readable JSON summary path |
| `K6_SUMMARY_MD` | `docs/perf-reports/baseline-100vu-60s-summary.md` | Human-readable Markdown summary path |
| `K6_ALLOW_NON_LOCAL` | *(unset)* | Must be `'true'` to override local-only host guard |

---

## 5. Generated Report Locations

Reports are generated **only** by an actual `k6 run` execution via `handleSummary()`:

- `docs/perf-reports/baseline-100vu-60s-summary.json` — Total/successful/failed requests, RPS, avg/min/max/p50/p90/p95/p99 latency, HTTP status-code distribution, per-endpoint latency and failures, configuration, duration, and UTC timestamp.
- `docs/perf-reports/baseline-100vu-60s-summary.md` — Formatted Markdown summary table of all baseline metrics.

### Syntax Validation Without Sending Traffic

```bash
k6 inspect perf/k6/baseline-100vu-60s.js
```
