# BioAnalyzer Selenium E2E Reports Archive

This directory permanently archives verified, redacted **live read-only Selenium E2E** test reports produced by the [`bioanalyzer-pages-e2e.yml`](../../.github/workflows/bioanalyzer-pages-e2e.yml) GitHub Actions workflow against the deployed HTTPS GitHub Pages application (`https://harshav-info.github.io/Bio-analyzer-app/`).

GitHub Actions workflow artifacts expire after 14 days. Archiving combined Markdown summaries and self-contained HTML reports here provides a durable, auditable execution record without storing secrets, credentials, screenshots, or binary artifacts in Git.

## Quick Links

- **Latest Verified Summary:** [`latest-summary.md`](./latest-summary.md)
- **Run #4 Historical Summary (2026-12-11):** [`history/2026-12-11_run-4/summary.md`](./history/2026-12-11_run-4/summary.md)
- **Run #4 Authenticated HTML Report (32 cases):** [`history/2026-12-11_run-4/authenticated/report.html`](./history/2026-12-11_run-4/authenticated/report.html) *(note: GitHub displays `.html` files as source; download or open locally for styled rendering)*
- **Run #4 Unauthenticated HTML Report (6 cases):** [`history/2026-12-11_run-4/unauthenticated/report.html`](./history/2026-12-11_run-4/unauthenticated/report.html)

## Execution History

| Date (UTC) | Run | Commit | Executed | Passed | Full / Partial | Critical Fail | Flaky Rate | Summary | HTML Reports |
| :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :--- | :--- |
| 2026-12-11 | [#4 (`48774916381`)](https://github.com/Harshav-info/Bio-analyzer-app/actions/runs/48774916381) | `27d6174` | 38 | 38 (100%) | 35 / 3 | 0 / 8 (0.0%) | `NOT_MEASURED` | [`summary.md`](./history/2026-12-11_run-4/summary.md) | [Auth](./history/2026-12-11_run-4/authenticated/report.html) · [No-Auth](./history/2026-12-11_run-4/unauthenticated/report.html) |

## Full vs. Partial Coverage

Per the approved Phase 7A/7B.5 reporting standard ([`docs/phase7/testing-architecture.md`](../phase7/testing-architecture.md)):

- **Full coverage (`PASS`):** Every assertion defined in the approved `live_prod_readonly` inventory case was executed and verified end-to-end against the live HTTPS deployment.
- **Partial coverage (`PARTIAL`):** The live Selenium test executed and passed all safe read-only assertions, while specific sub-behaviors (such as native OS file-picker uploads or backend compute endpoints forbidden in `live_prod_readonly` mode) are explicitly documented and covered by offline validation suites. Partial cases are counted once within `passed` (`passed_full + passed_partial_coverage == passed`) and are never reported as unqualified full coverage.

## Flaky-Rate Qualification

Automated retries are disabled (`retries_enabled: false`) in the current CI configuration. Consequently, flaky rate is reported as **`NOT_MEASURED`** (`flaky_rate_pct: null`) and the Phase 7A flaky-rate gate is **`NOT_EVALUATED`**—never reported as `0%` flaky.
