# BioAnalyzer — Honest 421-Case Master QA Reporting Guide

This guide documents the synchronized HTML and Excel QA reporting deliverables for the BioAnalyzer verification program.

---

## 1. Official Reporting Scope (421 In-Scope + 91 Separate Domain = 512 Total)

- **Official QA Report Scope:** **421 genuine semantically classified test cases** across the 14 original QA categories (**zero cross-mapping**, **zero quota-fill loops**, **zero dropped functional cases**).
- **Planning Target Transparency:** The original 470-case quotas are retained as planning targets (`421 / 470 = 89.6%` net). The report explicitly shows all **9 category shortfalls (`-63` gross)** and **3 category overages (`+14`)**, and **never claims that 421 cases satisfy the original 470 quotas**.
- **Separate Out-of-Scope Domain Tests (`91`):**
  - `Scientific Correctness`: **75** (`75` Offline Executable `PASS` in CI Run #23)
  - `Backend Scientific`: **16** (`16` Environment-Blocked `BLOCKED` — OpenMM / AutoDock Vina compute)
  - Disclosed separately in `Execution Metrics` (Excel) and the Supplementary Domain Register (HTML); excluded from the official `421` totals.
- **Framework Self-Checks (`73`):** Offline pytest checks (`pytest -m framework`) validating the Selenium framework, URL guards, and report generators are tracked separately outside the `512`-record inventory.

---

## 2. Verified Run #23 Execution Reconciliation (`48862398448`)

- **Branch / Commit:** `feat/selenium-e2e-framework` @ `df17f5253fc07561382e04d0ae99d5417900d8f5`
- **Deployment URL:** https://harshav-info.github.io/Bio-analyzer-app/
- **Execution Timestamp (UTC):** `2026-12-11T19:59:11Z`

| Scope / Execution Type | Total | PASS | PARTIAL | FAIL | BLOCKED | NOT EXECUTED | Notes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Live Selenium (In-Scope)** | 135 | 132 | 3 | 0 | 0 | 0 | `11` no-auth + `124` auth; `3` documented partial (`BA-DK-019`, `BA-FA-009`, `BA-SEC-006`) |
| **Offline Executable (In-Scope)** | 244 | 244 | 0 | 0 | 0 | 0 | Validated in CI Run #23 via `npm run test:frontend` (`18/18` suites) |
| **Environment-Blocked (In-Scope)** | 41 | 0 | 0 | 0 | 41 | 0 | Staging-write, mobile device, cross-browser, or manual QA |
| **Unscheduled Live Script (`BA-AUTH-011`)** | 1 | 0 | 0 | 0 | 0 | 1 | `scripts/check-supabase.mjs` (`npm run test:supabase`) was not invoked in CI Run #23 |
| **Official In-Scope Total** | **421** | **376** | **3** | **0** | **41** | **1** | **Executed: 379 · Strict Pass Rate (`PASS/Executed`): 99.2%** |
| *Separate Domain Tests (`Scientific + Backend`)* | *91* | *75* | *0* | *0* | *16* | *0* | *Excluded from official 421 totals (`421 + 91 = 512` canonical inventory)* |

---

## 3. Deliverables & Exact 6-Worksheet Excel Structure

1. [`qa-dashboard.html`](./qa-dashboard.html) — Self-contained interactive dashboard displaying the 421 official scope, 14-category planning quota variance table, separate status views (`All`, `Executed`, `Passed`, `Partial`, `Failed`, `Blocked`, `Not Executed`), live search/filters, CSV export, supplementary 91-case domain register, and archived CI history.
2. [`BioAnalyzer_QA_Master.xlsx`](./BioAnalyzer_QA_Master.xlsx) — Contains **exactly six worksheets**:
   - **`Executed Test Cases`**: All **421** official in-scope cases (`Test ID`, `Module`, `Test Name`, `Status`, `Execution Time`, `Priority`, plus supporting diagnostic columns).
   - **`Passed Tests`**: All **376** verified in-scope `PASS` cases.
   - **`Failed Test Cases`**: Explicitly reports **0 confirmed FAIL** cases in Run #23.
   - **`Skipped Tests`**: All **42** unexecuted in-scope cases (`41 BLOCKED` + `1 NOT EXECUTED` `BA-AUTH-011`) with explicit reasons.
   - **`Execution Metrics`**: Formula-driven Execution Type breakdown, 14-category summary table with Planning Quota & Variance (`Shortfall / Overage`), supplementary 91-case domain disclosure, and append-only archived CI history (`Run #4` → `Run #23`).
   - **`Defect Summary`**: Explicitly reports **zero confirmed failures / defects** in Run #23.
3. [`QA-REPORT-GUIDE.md`](./QA-REPORT-GUIDE.md) — This reference guide.
