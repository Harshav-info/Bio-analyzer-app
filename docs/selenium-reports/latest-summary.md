# BioAnalyzer — Latest Live Selenium E2E Summary

- **Execution Date (UTC):** `2026-12-11` (`2026-12-11T18:44:41Z`)
- **Workflow:** `bioanalyzer-pages-e2e.yml` — **Run #20** (attempt `1`, [`48847889035`](https://github.com/Harshav-info/Bio-analyzer-app/actions/runs/48847889035))
- **Branch:** `feat/selenium-e2e-framework`
- **Commit:** `593b763f2ddf4d77e580146c09100c767ba4dcf8` (`593b763`)
- **Deployment URL:** https://harshav-info.github.io/Bio-analyzer-app/
- **Report Completeness:** `COMPLETE`
- **Gate Verdict:** `APPROVED`
- **Archived Run Summary:** [`history/2026-12-11_run-20/summary.md`](./history/2026-12-11_run-20/summary.md)
- **Machine-Readable Metrics:** [`history/2026-12-11_run-20/metrics.json`](./history/2026-12-11_run-20/metrics.json)

## Combined Execution Metrics

| Metric | Value |
| :--- | ---: |
| Total Live Test Cases | 135 |
| Executed | 135 |
| Passed (Clean) | 133 |
| Full Coverage (`PASS`) | 130 |
| Partial Coverage (`PARTIAL`) | 3 |
| Flaky (Recovered on Retry) | 0 |
| Failed (`failed_app` + `failed_infra`) | 2 (2 app / 0 infra) |
| Skipped | 0 |
| Blocked | 0 |
| Clean Pass Rate (of 135) | 98.52% |
| Critical Failures | 0 / 8 (0.0%) |
| Flaky Rate | `0.0%` (`MEASURED`; 0 flaky) |

## Archived Suite Reports

- **Authenticated (`requires_qa_auth`)** (`failure`): [HTML Report](./history/2026-12-11_run-20/authenticated/report.html) · [Automation Excel](./history/2026-12-11_run-20/authenticated/Automation_Test_Report.xlsx) · [Summary Excel](./history/2026-12-11_run-20/authenticated/Summary_Report.xlsx)
- **Unauthenticated (`no_auth`)** (`success`): [HTML Report](./history/2026-12-11_run-20/unauthenticated/report.html) · [Automation Excel](./history/2026-12-11_run-20/unauthenticated/Automation_Test_Report.xlsx) · [Summary Excel](./history/2026-12-11_run-20/unauthenticated/Summary_Report.xlsx)

## Failed Test Cases

| Test ID | Module | Severity | Outcome | Attempts | Failure Reason |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `BA-7G-A11Y-005` | HelixBot Drawer | Medium | `failed\_app` | 2 | e2e/tests/test\_a11y\_resp\_perf\_regression.py:222: in test\_ba\_7g\_a11y\_005\_helixbot\_drawer\_accessible\_controls\_and\_focus\_flow     assert rect\["width"\] \>= 24 and rect\["height"\] \>= 24, f"Control {btn\_id} too small: {rect}" E   AssertionError: Co |
| `BA-7G-RESP-005` | Tablet & Mobile Web \(768x1024, 390x844\) | Medium | `failed\_app` | 2 | e2e/tests/test\_a11y\_resp\_perf\_regression.py:378: in test\_ba\_7g\_resp\_005\_mobile\_landscape\_667x375\_zero\_overflow     nav.open\_and\_assert\_visible\(NavigationPage.NAV\_PHYLOGENETIC\_TREE, PhylogeneticTreePage.LABEL\_INPUT\) e2e/pages/navigation\_page |
