# BioAnalyzer Selenium E2E Reports Archive

This directory permanently archives verified, redacted **live read-only Selenium E2E** test reports produced by the [`bioanalyzer-pages-e2e.yml`](../../.github/workflows/bioanalyzer-pages-e2e.yml) GitHub Actions workflow against the deployed HTTPS GitHub Pages application (`https://harshav-info.github.io/Bio-analyzer-app/`).

GitHub Actions workflow artifacts expire after **30 days**. Archiving combined Markdown summaries, machine-readable `metrics.json`, self-contained HTML reports, and structured Excel summaries (`Automation_Test_Report.xlsx`, `Summary_Report.xlsx`) here provides a durable, auditable execution record without storing secrets, credentials, screenshots, or browser console logs in Git.

## Quick Links

<!-- QUICK_LINKS_START -->
- **Latest Verified Summary:** [`latest-summary.md`](./latest-summary.md)
- **Machine-Readable Run Index:** [`index.json`](./index.json)
- **Latest Archived Run (`2026-12-11_run-23`):** [`history/2026-12-11_run-23/summary.md`](./history/2026-12-11_run-23/summary.md)
<!-- QUICK_LINKS_END -->

## Execution History

<!-- HISTORY_TABLE_START -->
| Date (UTC) | Run | Commit | Completeness | Executed | Passed (Clean) | Flaky | Failed | Flaky Rate | Summary | Reports |
| :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :--- |
| 2026-12-11 | [#23 (`48862398448`)](https://github.com/Harshav-info/Bio-analyzer-app/actions/runs/48862398448) | `df17f52` | `COMPLETE` | 135 | 135 (100.0%) | 0 | 0 | `0.0%` (`MEASURED`) | [`summary.md`](./history/2026-12-11_run-23/summary.md) | [Auth HTML](./history/2026-12-11_run-23/authenticated/report.html) · [No-Auth HTML](./history/2026-12-11_run-23/unauthenticated/report.html) · [JSON](./history/2026-12-11_run-23/metrics.json) |
| 2026-12-11 | [#22 (`48851392082`)](https://github.com/Harshav-info/Bio-analyzer-app/actions/runs/48851392082) | `db667b1` | `COMPLETE` | 135 | 135 (100.0%) | 0 | 0 | `0.0%` (`MEASURED`) | [`summary.md`](./history/2026-12-11_run-22/summary.md) | [Auth HTML](./history/2026-12-11_run-22/authenticated/report.html) · [No-Auth HTML](./history/2026-12-11_run-22/unauthenticated/report.html) · [JSON](./history/2026-12-11_run-22/metrics.json) |
| 2026-12-11 | [#21 (`48849578615`)](https://github.com/Harshav-info/Bio-analyzer-app/actions/runs/48849578615) | `1dc6f50` | `COMPLETE` | 135 | 133 (98.52%) | 0 | 2 | `0.0%` (`MEASURED`) | [`summary.md`](./history/2026-12-11_run-21/summary.md) | [Auth HTML](./history/2026-12-11_run-21/authenticated/report.html) · [No-Auth HTML](./history/2026-12-11_run-21/unauthenticated/report.html) · [JSON](./history/2026-12-11_run-21/metrics.json) |
| 2026-12-11 | [#20 (`48847889035`)](https://github.com/Harshav-info/Bio-analyzer-app/actions/runs/48847889035) | `593b763` | `COMPLETE` | 135 | 133 (98.52%) | 0 | 2 | `0.0%` (`MEASURED`) | [`summary.md`](./history/2026-12-11_run-20/summary.md) | [Auth HTML](./history/2026-12-11_run-20/authenticated/report.html) · [No-Auth HTML](./history/2026-12-11_run-20/unauthenticated/report.html) · [JSON](./history/2026-12-11_run-20/metrics.json) |
| 2026-12-11 | [#19 (`48846562646`)](https://github.com/Harshav-info/Bio-analyzer-app/actions/runs/48846562646) | `e28f431` | `COMPLETE` | 135 | 133 (98.52%) | 0 | 2 | `0.0%` (`MEASURED`) | [`summary.md`](./history/2026-12-11_run-19/summary.md) | [Auth HTML](./history/2026-12-11_run-19/authenticated/report.html) · [No-Auth HTML](./history/2026-12-11_run-19/unauthenticated/report.html) · [JSON](./history/2026-12-11_run-19/metrics.json) |
| 2026-12-11 | [#18 (`48845388116`)](https://github.com/Harshav-info/Bio-analyzer-app/actions/runs/48845388116) | `b166de6` | `COMPLETE` | 135 | 133 (98.52%) | 0 | 2 | `0.0%` (`MEASURED`) | [`summary.md`](./history/2026-12-11_run-18/summary.md) | [Auth HTML](./history/2026-12-11_run-18/authenticated/report.html) · [No-Auth HTML](./history/2026-12-11_run-18/unauthenticated/report.html) · [JSON](./history/2026-12-11_run-18/metrics.json) |
| 2026-12-11 | [#17 (`48842077255`)](https://github.com/Harshav-info/Bio-analyzer-app/actions/runs/48842077255) | `a1185f8` | `COMPLETE` | 109 | 109 (100.0%) | 0 | 0 | `0.0%` (`MEASURED`) | [`summary.md`](./history/2026-12-11_run-17/summary.md) | [Auth HTML](./history/2026-12-11_run-17/authenticated/report.html) · [No-Auth HTML](./history/2026-12-11_run-17/unauthenticated/report.html) · [JSON](./history/2026-12-11_run-17/metrics.json) |
| 2026-12-11 | [#16 (`48840211663`)](https://github.com/Harshav-info/Bio-analyzer-app/actions/runs/48840211663) | `216c1ba` | `COMPLETE` | 109 | 108 (99.08%) | 0 | 1 | `0.0%` (`MEASURED`) | [`summary.md`](./history/2026-12-11_run-16/summary.md) | [Auth HTML](./history/2026-12-11_run-16/authenticated/report.html) · [No-Auth HTML](./history/2026-12-11_run-16/unauthenticated/report.html) · [JSON](./history/2026-12-11_run-16/metrics.json) |
| 2026-12-11 | [#15 (`48837358488`)](https://github.com/Harshav-info/Bio-analyzer-app/actions/runs/48837358488) | `f516043` | `COMPLETE` | 93 | 93 (100.0%) | 0 | 0 | `0.0%` (`MEASURED`) | [`summary.md`](./history/2026-12-11_run-15/summary.md) | [Auth HTML](./history/2026-12-11_run-15/authenticated/report.html) · [No-Auth HTML](./history/2026-12-11_run-15/unauthenticated/report.html) · [JSON](./history/2026-12-11_run-15/metrics.json) |
| 2026-12-11 | [#14 (`48835582775`)](https://github.com/Harshav-info/Bio-analyzer-app/actions/runs/48835582775) | `514673b` | `COMPLETE` | 93 | 92 (98.92%) | 0 | 1 | `0.0%` (`MEASURED`) | [`summary.md`](./history/2026-12-11_run-14/summary.md) | [Auth HTML](./history/2026-12-11_run-14/authenticated/report.html) · [No-Auth HTML](./history/2026-12-11_run-14/unauthenticated/report.html) · [JSON](./history/2026-12-11_run-14/metrics.json) |
| 2026-12-11 | [#13 (`48832152755`)](https://github.com/Harshav-info/Bio-analyzer-app/actions/runs/48832152755) | `168a03f` | `COMPLETE` | 72 | 72 (100.0%) | 0 | 0 | `0.0%` (`MEASURED`) | [`summary.md`](./history/2026-12-11_run-13/summary.md) | [Auth HTML](./history/2026-12-11_run-13/authenticated/report.html) · [No-Auth HTML](./history/2026-12-11_run-13/unauthenticated/report.html) · [JSON](./history/2026-12-11_run-13/metrics.json) |
| 2026-12-11 | [#12 (`48828784670`)](https://github.com/Harshav-info/Bio-analyzer-app/actions/runs/48828784670) | `ff66ff9` | `COMPLETE` | 46 | 46 (100.0%) | 0 | 0 | `0.0%` (`MEASURED`) | [`summary.md`](./history/2026-12-11_run-12/summary.md) | [Auth HTML](./history/2026-12-11_run-12/authenticated/report.html) · [No-Auth HTML](./history/2026-12-11_run-12/unauthenticated/report.html) · [JSON](./history/2026-12-11_run-12/metrics.json) |
| 2026-12-11 | [#11 (`48826880464`)](https://github.com/Harshav-info/Bio-analyzer-app/actions/runs/48826880464) | `13ee223` | `COMPLETE` | 46 | 45 (97.83%) | 0 | 1 | `0.0%` (`MEASURED`) | [`summary.md`](./history/2026-12-11_run-11/summary.md) | [Auth HTML](./history/2026-12-11_run-11/authenticated/report.html) · [No-Auth HTML](./history/2026-12-11_run-11/unauthenticated/report.html) · [JSON](./history/2026-12-11_run-11/metrics.json) |
| 2026-12-11 | [#9 (`48816600103`)](https://github.com/Harshav-info/Bio-analyzer-app/actions/runs/48816600103) | `f9991d9` | `COMPLETE` | 38 | 38 (100.0%) | 0 | 0 | `0.0%` (`MEASURED`) | [`summary.md`](./history/2026-12-11_run-9/summary.md) | [Auth HTML](./history/2026-12-11_run-9/authenticated/report.html) · [No-Auth HTML](./history/2026-12-11_run-9/unauthenticated/report.html) · [JSON](./history/2026-12-11_run-9/metrics.json) |
| 2026-12-11 | [#4 (`48774916381`)](https://github.com/Harshav-info/Bio-analyzer-app/actions/runs/48774916381) | `27d6174` | `COMPLETE` | 38 | 38 (100.0%) | 0 | 0 | `NOT_MEASURED` | [`summary.md`](./history/2026-12-11_run-4/summary.md) | [Auth HTML](./history/2026-12-11_run-4/authenticated/report.html) · [No-Auth HTML](./history/2026-12-11_run-4/unauthenticated/report.html) |
<!-- HISTORY_TABLE_END -->

## Full vs. Partial Coverage

Per the approved Phase 7A/7B.5 reporting standard ([`docs/phase7/testing-architecture.md`](../phase7/testing-architecture.md)):

- **Full coverage (`PASS`):** Every assertion defined in the approved `live_prod_readonly` inventory case was executed and verified end-to-end against the live HTTPS deployment.
- **Partial coverage (`PARTIAL`):** The live Selenium test executed and passed all safe read-only assertions, while specific sub-behaviors (such as native OS file-picker uploads or backend compute endpoints forbidden in `live_prod_readonly` mode) are explicitly documented and covered by offline validation suites. Partial cases are counted once within `passed` (`passed_full + passed_partial_coverage == passed`) and are never reported as unqualified full coverage.

## Retry-Aware Flaky Reporting

- Live Selenium CI jobs execute with controlled retries (`--reruns 1 --reruns-delay 2`), enabling **`MEASURED`** flaky-rate reporting (`flaky_rate_pct`). Tests that fail initially and pass on retry are classified separately as **`flaky`** (never hidden as clean passes).
- Historical runs executed before retry support was enabled (such as Run #4, `retries_enabled: false`) preserve **`NOT_MEASURED`** (`flaky_rate_pct: null`) and **`NOT_EVALUATED`** for the Phase 7A flaky-rate gate—never retroactively rewritten as `0%`.
