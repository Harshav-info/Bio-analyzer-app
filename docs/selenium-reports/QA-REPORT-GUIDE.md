# BioAnalyzer — Master QA Reporting Guide

This guide documents the synchronized HTML and Excel QA reporting deliverables for the BioAnalyzer 470-case verification program.

---

## 1. Deliverables

| File | Purpose | Audience |
| --- | --- | --- |
| [`qa-dashboard.html`](./qa-dashboard.html) | Self-contained, responsive HTML dashboard with KPI cards, 14-category pass rates, 3-tier execution breakdown, interactive search/filters, CSV export, and CI history | Engineering, QA leads, and stakeholders (opens directly in any browser, offline or online) |
| [`BioAnalyzer_QA_Master.xlsx`](./BioAnalyzer_QA_Master.xlsx) | Editable, formula-driven Excel Master Workbook with 5 structured worksheets (`Executive Summary`, `Master Test Register`, `Execution History`, `Future Appium Tests`, `Status Definitions`) | QA engineers, audit reviewers, and future mobile test authors |
| [`QA-REPORT-GUIDE.md`](./QA-REPORT-GUIDE.md) | Usage, synchronization, and maintenance documentation | Contributors and release engineers |

---

## 2. Verified Run #23 Baseline (`48862398448`)

- **Branch / Commit:** `feat/selenium-e2e-framework` @ `df17f5253fc07561382e04d0ae99d5417900d8f5`
- **Deployment URL:** https://harshav-info.github.io/Bio-analyzer-app/
- **Execution Timestamp (UTC):** `2026-12-11T19:59:11Z`
- **Archive Commit:** `2da2f2d396fd717d39664e4c226d7bc389bd7f94`

### Mutually Exclusive 470-Case Breakdown

| Classification | Count | CI Run #23 Status |
| --- | ---: | --- |
| **Live Selenium (`LIVE_EXECUTABLE`)** | **135** | **135/135 PASSED** (`132 PASS` + `3 PARTIAL`: `BA-DK-019`, `BA-FA-009`, `BA-SEC-006`; `0` failed, `0` flaky) |
| **Offline Executable (`OFFLINE_ONLY`)** | **280** | **280/280 PASSED** via `npm run test:frontend` (`18/18` Node.js suites) |
| **Environment-Blocked (`BLOCKED_ENVIRONMENT`)** | **55** | **NOT EXECUTED** (staging-write, physical Android/iOS, cross-browser, or manual QA) |
| **Total In-Quota Valid Unique** | **470** | **415 executed & passed in CI** + **55 environment-blocked** |

> **Important Accounting Notes:**
> - **73 pytest framework self-checks** (`pytest -m framework`) validate the Selenium runner, URL guards, Excel/HTML/JSON report generators, and archival pipeline. They are tracked separately and are **not** counted toward the 470 inventory cases.
> - **42 domain-excess offline records** exist in `docs/phase7/test-inventory.json` (`512` total records) and are excluded from the 470 quota so no category exceeds its original Phase 7 cap.
> - **No invented durations:** Live Selenium durations come directly from archived Run #23 `Automation_Test_Report.xlsx`. Per-case Node.js durations are marked `NOT RECORDED`; unexecuted environment-blocked cases are marked `N/A`.

---

## 3. Workbook Structure (`BioAnalyzer_QA_Master.xlsx`)

1. **`Executive Summary`**: Formula-driven (`COUNTIF`/`COUNTIFS`) breakdown by execution type and across all 14 categories, automatically updating whenever statuses change in `Master Test Register`.
2. **`Master Test Register`**: All **470** valid unique in-quota cases in an Excel Table (`MasterTestRegister`) with frozen headers, AutoFilters, and dropdown validations for `Priority`, `Execution Type`, and `Status`.
3. **`Execution History`**: Append-only chronological record of archived CI runs (`Run #4` through `Run #23`). Never overwrite past rows when adding a new run.
4. **`Future Appium Tests`**: Editable, expandable Excel Table (`FutureAppiumTests`) for future Android/iOS mobile automation. Includes dropdown validations (`Platform`, `Priority`, `Automation Tool`, `Status`) and `COUNTA`/`COUNTIFS` counters that ignore empty template rows and never alter the 470 baseline.
5. **`Status Definitions`**: Authoritative definitions for `PASS`, `PARTIAL`, `FAIL`, `BLOCKED`, `NOT EXECUTED`, execution classifications, and reporting conventions.

---

## 4. Keeping Deliverables Synchronized & Adding Future Tests

- **Single Canonical Source:** Both `qa-dashboard.html` and `BioAnalyzer_QA_Master.xlsx` are generated from the same canonical pipeline combining `docs/phase7/test-inventory.json`, archived `index.json`, and the latest archived CI run's `Automation_Test_Report.xlsx` + `metrics.json`.
- **Adding Future Selenium or Offline Tests:**
  1. Add the test implementation and register its unique `test_id` in `docs/phase7/test-inventory.json`.
  2. Run CI so the new run is archived to `docs/selenium-reports/history/<date>_run-<N>/` and appended to `docs/selenium-reports/index.json`.
  3. Refresh `BioAnalyzer_QA_Master.xlsx` and `qa-dashboard.html` from the canonical data source — existing rows in `Execution History` are always preserved.
- **Adding Future Appium Mobile Tests:**
  1. Enter new Android/iOS test cases directly into the `Future Appium Tests` worksheet (table `FutureAppiumTests`) using a dedicated mobile ID prefix (e.g., `BA-APPIUM-001`).
  2. Do **not** modify or replace the 470 records in `Master Test Register` unless explicitly retiring/promoting an environment-blocked mobile case in `docs/phase7/test-inventory.json`.
