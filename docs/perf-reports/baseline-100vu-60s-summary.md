# BioAnalyzer — Baseline Load Test Summary (100 VUs / 60s)

- **Timestamp (UTC):** `2026-12-11T21:04:35.300Z`
- **Target Base URL:** `http://127.0.0.1:8000`
- **Workload:** 0 → 100 VUs (15s) · 100 VUs sustained (60s) · 100 → 0 VUs (15s)
- **Actual Run Duration:** `90.49s`
- **Think Time:** `500 ms` · **Timeout:** `10s`

## Overall Throughput & Reliability

| Metric | Value |
| :--- | ---: |
| Total Requests | 14992 |
| Successful Requests | 14992 |
| Failed Requests | 0 (0%) |
| Requests / Second (RPS) | 165.68 |
| Checks Pass Rate | 100% |

## Overall Latency (ms)

| Avg | Min | p50 | p90 | p95 | p99 | Max |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1.63 | 0.42 | 1.29 | 2.58 | 3.43 | 7.3 | 42.36 |

## HTTP Status-Code Distribution

| Status Bucket | Count |
| :--- | ---: |
| HTTP 200 | 14992 |
| HTTP 4xx | 0 |
| HTTP 5xx | 0 |
| Timeout / Connection Error (0) | 0 |
| Other | 0 |

## Endpoint-Level Breakdown

| Endpoint | Requests | Failed | Avg (ms) | p50 (ms) | p90 (ms) | p95 (ms) | p99 (ms) | Max (ms) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `GET /api/v1/health` | 7498 | 0 | 1.41 | 1.11 | 2.27 | 2.98 | 5.16 | 36.93 |
| `GET /api/v1/docking/health` | 7494 | 0 | 1.85 | 1.44 | 2.87 | 3.81 | 8.84 | 42.36 |
