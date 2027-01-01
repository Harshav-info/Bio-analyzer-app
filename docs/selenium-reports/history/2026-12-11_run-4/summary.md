# BioAnalyzer Selenium E2E Historical Summary — Run #4 (2026-12-11)

> **Immutable Archive Record:** This summary records the verified results of GitHub Actions Run #4 and must not be overwritten by future runs.

## Run Metadata

| Field | Value |
| :--- | :--- |
| **Execution Date (UTC)** | `2026-12-11` (`11:40:01Z` unauthenticated · `11:41:48Z` authenticated) |
| **Workflow** | `bioanalyzer-pages-e2e.yml` |
| **Workflow Run** | Run #4 — [`48774916381`](https://github.com/Harshav-info/Bio-analyzer-app/actions/runs/48774916381) |
| **Branch** | `feat/selenium-e2e-framework` |
| **Commit SHA** | `27d6174fef9202d2b1e16b66aeaf342cd9147230` |
| **Target Host** | `harshav-info.github.io` (`https://harshav-info.github.io/Bio-analyzer-app/`) |
| **Execution Mode** | `live_prod_readonly` |
| **Tooling** | Python `3.11.18` · Selenium `4.55.0` · Pytest `9.2.0` |

## Verified Metrics

| Metric | Authenticated (`requires_qa_auth`) | Unauthenticated (`no_auth`) | Combined |
| :--- | ---: | ---: | ---: |
| **Scheduled / Executed** | 32 | 6 | **38** |
| **Passed** | 32 | 6 | **38** |
| **Failed** | 0 | 0 | **0** |
| **Full Coverage (`PASS`)** | 29 | 6 | **35** |
| **Partial Coverage (`PARTIAL`)** | 3 | 0 | **3** |
| **Overall Pass Rate** | 100.0% | 100.0% | **100.0%** |
| **Critical Failures** | 0 / 6 (0.0%) | 0 / 2 (0.0%) | **0 / 8 (0.0%)** |
| **Flaky Rate** | `NOT_MEASURED` | `NOT_MEASURED` | **`NOT_MEASURED`** |
| **Gate Verdict** | `APPROVED` | `APPROVED` | **`APPROVED`** *(flaky gate `NOT_EVALUATED`)* |

## Partial-Coverage Explanations (From Source Reports)

1. **`BA-DK-019` (High — Ligand Docking):**
   Camera Orbit and Drag Ligand controls mount only after backend `/api/v1/docking/prepare` (forbidden in `live_prod_readonly`); live E2E verifies pre-prepare controls, Custom Box `X=3` (`5–40 Å`) validation, Heuristic pH warning, Vina disclaimer, and 0 console errors.
2. **`BA-FA-009` (High — FASTA Parser):**
   `FastaTab` uses file-picker-only upload (`expo-document-picker`) with no text paste box; live E2E verifies Advanced navigation, upload CTA, title, and 0 console errors, while 3-record paste and List/Stats parsing are covered offline.
3. **`BA-SEC-006` (Critical — XSS Escaping, Live Web):**
   Substitutes Phylogenetic Tree free-text header input (`phylo-label-input`) for absent FASTA paste box alongside GC input and HelixBot chat; verifies JS non-execution (`window.__xss === None`) across all three surfaces.

## Flaky-Rate Qualification

Flaky-rate measurement was **not evaluated** (`flaky_rate_pct: null`, `NOT_MEASURED`) because automated retries were disabled during this run.

## Archived HTML Reports

- **Authenticated (32 cases):** [`authenticated/report.html`](./authenticated/report.html)
- **Unauthenticated (6 cases):** [`unauthenticated/report.html`](./unauthenticated/report.html)
- **Archive Index:** [`../../README.md`](../../README.md) · **Latest Summary:** [`../../latest-summary.md`](../../latest-summary.md)
