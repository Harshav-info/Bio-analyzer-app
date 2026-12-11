# BioAnalyzer — Latest Live Selenium E2E Summary

- **Execution Date (UTC):** `2026-12-11` (`2026-12-11T17:30:34Z`)
- **Workflow:** `bioanalyzer-pages-e2e.yml` — **Run #14** (attempt `1`, [`48835582775`](https://github.com/Harshav-info/Bio-analyzer-app/actions/runs/48835582775))
- **Branch:** `feat/selenium-e2e-framework`
- **Commit:** `514673b287f35c7e4757abd89fd968ae375ea1be` (`514673b`)
- **Deployment URL:** https://harshav-info.github.io/Bio-analyzer-app/
- **Report Completeness:** `COMPLETE`
- **Gate Verdict:** `APPROVED`
- **Archived Run Summary:** [`history/2026-12-11_run-14/summary.md`](./history/2026-12-11_run-14/summary.md)
- **Machine-Readable Metrics:** [`history/2026-12-11_run-14/metrics.json`](./history/2026-12-11_run-14/metrics.json)

## Combined Execution Metrics

| Metric | Value |
| :--- | ---: |
| Total Live Test Cases | 93 |
| Executed | 93 |
| Passed (Clean) | 92 |
| Full Coverage (`PASS`) | 89 |
| Partial Coverage (`PARTIAL`) | 3 |
| Flaky (Recovered on Retry) | 0 |
| Failed (`failed_app` + `failed_infra`) | 1 (1 app / 0 infra) |
| Skipped | 0 |
| Blocked | 0 |
| Clean Pass Rate (of 93) | 98.92% |
| Critical Failures | 0 / 8 (0.0%) |
| Flaky Rate | `0.0%` (`MEASURED`; 0 flaky) |

## Archived Suite Reports

- **Authenticated (`requires_qa_auth`)** (`failure`): [HTML Report](./history/2026-12-11_run-14/authenticated/report.html) · [Automation Excel](./history/2026-12-11_run-14/authenticated/Automation_Test_Report.xlsx) · [Summary Excel](./history/2026-12-11_run-14/authenticated/Summary_Report.xlsx)
- **Unauthenticated (`no_auth`)** (`success`): [HTML Report](./history/2026-12-11_run-14/unauthenticated/report.html) · [Automation Excel](./history/2026-12-11_run-14/unauthenticated/Automation_Test_Report.xlsx) · [Summary Excel](./history/2026-12-11_run-14/unauthenticated/Summary_Report.xlsx)

## Failed Test Cases

| Test ID | Module | Severity | Outcome | Attempts | Failure Reason |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `BA-7G-FORM-010` | Motif Finder | High | `failed\_app` | 2 | e2e/tests/test\_forms\_errors\_and\_crud.py:269: in test\_ba\_7g\_form\_010\_motif\_finder\_preset\_populates\_pattern\_and\_clear\_resets\_all     assert "TATA Box" in res and "Custom Pattern" in res E   AssertionError: assert \('TATA Box' in 'Search Result |
