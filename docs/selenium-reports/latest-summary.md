# BioAnalyzer — Latest Live Selenium E2E Summary

- **Execution Date (UTC):** `2026-12-11` (`11:40:01Z` – `11:41:48Z`)
- **Workflow:** `bioanalyzer-pages-e2e.yml` — **Run #4** ([`48774916381`](https://github.com/Harshav-info/Bio-analyzer-app/actions/runs/48774916381))
- **Branch:** `feat/selenium-e2e-framework`
- **Commit:** `27d6174fef9202d2b1e16b66aeaf342cd9147230`
- **Target Host:** `harshav-info.github.io` (`live_prod_readonly`)
- **Environment:** Python `3.11.18` · Selenium `4.55.0` · Pytest `9.2.0`
- **Archived Run Summary:** [`history/2026-12-11_run-4/summary.md`](./history/2026-12-11_run-4/summary.md)

## Combined Results (38 Approved Live Read-Only Cases)

| Metric | Value |
| :--- | ---: |
| Total executed | 38 |
| Passed | 38 |
| Failed | 0 |
| Full coverage | 35 |
| Partial coverage | 3 |
| Overall pass rate | 100.0% |
| Critical failures | 0 (0 / 8) |
| Flaky rate | `NOT_MEASURED` *(retries disabled)* |

## Breakdown by Suite

| Suite | Scheduled / Executed | Passed | Full / Partial | Critical Fail | Flaky Rate | Gate Verdict | Detailed HTML Report |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **Authenticated (`requires_qa_auth`)** | 32 / 32 | 32 (100.0%) | 29 / 3 | 0 / 6 (0.0%) | `NOT_MEASURED` | `APPROVED` *(flaky gate `NOT_EVALUATED`)* | [`authenticated/report.html`](./history/2026-12-11_run-4/authenticated/report.html) |
| **Unauthenticated (`no_auth`)** | 6 / 6 | 6 (100.0%) | 6 / 0 | 0 / 2 (0.0%) | `NOT_MEASURED` | `APPROVED` *(flaky gate `NOT_EVALUATED`)* | [`unauthenticated/report.html`](./history/2026-12-11_run-4/unauthenticated/report.html) |
| **Combined** | **38 / 38** | **38 (100.0%)** | **35 / 3** | **0 / 8 (0.0%)** | **`NOT_MEASURED`** | **`APPROVED` (with flaky qualification)** | See links above |

## Documented Partial-Coverage Cases (3)

| Case ID | Severity | Tool / Feature | Documented Scope Qualification |
| :--- | :---: | :--- | :--- |
| `BA-DK-019` | High | Ligand Docking | Camera Orbit and Drag Ligand controls mount only after backend `/api/v1/docking/prepare` (forbidden in `live_prod_readonly`); live E2E verifies pre-prepare controls, Custom Box `X=3` (`5–40 Å`) validation, Heuristic pH warning, Vina disclaimer, and 0 console errors. |
| `BA-FA-009` | High | FASTA Parser | `FastaTab` uses file-picker-only upload (`expo-document-picker`) with no text paste box; live E2E verifies Advanced navigation, upload CTA, title, and 0 console errors, while 3-record paste and List/Stats parsing are covered offline. |
| `BA-SEC-006` | Critical | XSS Escaping (Live Web) | Substitutes Phylogenetic Tree free-text header input (`phylo-label-input`) for absent FASTA paste box alongside GC input and HelixBot chat; verifies JS non-execution (`window.__xss === None`) across all three surfaces. |

## Flaky-Rate Qualification

Retries were disabled during Run #4 (`retries_enabled: false`). Therefore `flaky_rate_pct` is `null` (`NOT_MEASURED`), and the Phase 7A flaky-rate gate is **`NOT_EVALUATED`**. This qualification is preserved intentionally and must not be interpreted as `0%` flaky.
