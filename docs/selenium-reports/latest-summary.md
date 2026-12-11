# BioAnalyzer — Latest Live Selenium E2E Summary

- **Execution Date (UTC):** `2026-12-11` (`2026-12-11T16:41:25Z`)
- **Workflow:** `bioanalyzer-pages-e2e.yml` — **Run #11** (attempt `1`, [`48826880464`](https://github.com/Harshav-info/Bio-analyzer-app/actions/runs/48826880464))
- **Branch:** `feat/selenium-e2e-framework`
- **Commit:** `13ee223278b078e5bc558d4084854b5fa087e8c1` (`13ee223`)
- **Deployment URL:** https://harshav-info.github.io/Bio-analyzer-app/
- **Report Completeness:** `COMPLETE`
- **Gate Verdict:** `FAIL`
- **Archived Run Summary:** [`history/2026-12-11_run-11/summary.md`](./history/2026-12-11_run-11/summary.md)
- **Machine-Readable Metrics:** [`history/2026-12-11_run-11/metrics.json`](./history/2026-12-11_run-11/metrics.json)

## Combined Execution Metrics

| Metric | Value |
| :--- | ---: |
| Total Live Test Cases | 46 |
| Executed | 46 |
| Passed (Clean) | 45 |
| Full Coverage (`PASS`) | 42 |
| Partial Coverage (`PARTIAL`) | 3 |
| Flaky (Recovered on Retry) | 0 |
| Failed (`failed_app` + `failed_infra`) | 1 (1 app / 0 infra) |
| Skipped | 0 |
| Blocked | 0 |
| Clean Pass Rate (of 46) | 97.83% |
| Critical Failures | 0 / 8 (0.0%) |
| Flaky Rate | `0.0%` (`MEASURED`; 0 flaky) |

## Archived Suite Reports

- **Authenticated (`requires_qa_auth`)** (`success`): [HTML Report](./history/2026-12-11_run-11/authenticated/report.html) · [Automation Excel](./history/2026-12-11_run-11/authenticated/Automation_Test_Report.xlsx) · [Summary Excel](./history/2026-12-11_run-11/authenticated/Summary_Report.xlsx)
- **Unauthenticated (`no_auth`)** (`failure`): [HTML Report](./history/2026-12-11_run-11/unauthenticated/report.html) · [Automation Excel](./history/2026-12-11_run-11/unauthenticated/Automation_Test_Report.xlsx) · [Summary Excel](./history/2026-12-11_run-11/unauthenticated/Summary_Report.xlsx)

## Failed Test Cases

| Test ID | Module | Severity | Outcome | Attempts | Failure Reason |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `BA-7G-AUTHZ-001` | Auth & Session | High | `failed\_app` | 2 | e2e/tests/test\_auth.py:486: in test\_ba\_7g\_authz\_001\_direct\_subpath\_and\_hash\_access\_gated\_unauthenticated     assert\_zero\_severe\_console\_errors\(driver, test\_config.secret\_values\(\)\) e2e/tests/\_helpers.py:26: in assert\_zero\_severe\_console\_erro |
