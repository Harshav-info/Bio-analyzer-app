# BioAnalyzer — Latest Live Selenium E2E Summary

- **Execution Date (UTC):** `2026-12-11` (`2026-12-11T17:56:02Z`)
- **Workflow:** `bioanalyzer-pages-e2e.yml` — **Run #16** (attempt `1`, [`48840211663`](https://github.com/Harshav-info/Bio-analyzer-app/actions/runs/48840211663))
- **Branch:** `feat/selenium-e2e-framework`
- **Commit:** `216c1ba0b871bf4fc4b2b1951476e9338c306a57` (`216c1ba`)
- **Deployment URL:** https://harshav-info.github.io/Bio-analyzer-app/
- **Report Completeness:** `COMPLETE`
- **Gate Verdict:** `APPROVED`
- **Archived Run Summary:** [`history/2026-12-11_run-16/summary.md`](./history/2026-12-11_run-16/summary.md)
- **Machine-Readable Metrics:** [`history/2026-12-11_run-16/metrics.json`](./history/2026-12-11_run-16/metrics.json)

## Combined Execution Metrics

| Metric | Value |
| :--- | ---: |
| Total Live Test Cases | 109 |
| Executed | 109 |
| Passed (Clean) | 108 |
| Full Coverage (`PASS`) | 105 |
| Partial Coverage (`PARTIAL`) | 3 |
| Flaky (Recovered on Retry) | 0 |
| Failed (`failed_app` + `failed_infra`) | 1 (1 app / 0 infra) |
| Skipped | 0 |
| Blocked | 0 |
| Clean Pass Rate (of 109) | 99.08% |
| Critical Failures | 0 / 8 (0.0%) |
| Flaky Rate | `0.0%` (`MEASURED`; 0 flaky) |

## Archived Suite Reports

- **Authenticated (`requires_qa_auth`)** (`failure`): [HTML Report](./history/2026-12-11_run-16/authenticated/report.html) · [Automation Excel](./history/2026-12-11_run-16/authenticated/Automation_Test_Report.xlsx) · [Summary Excel](./history/2026-12-11_run-16/authenticated/Summary_Report.xlsx)
- **Unauthenticated (`no_auth`)** (`success`): [HTML Report](./history/2026-12-11_run-16/unauthenticated/report.html) · [Automation Excel](./history/2026-12-11_run-16/unauthenticated/Automation_Test_Report.xlsx) · [Summary Excel](./history/2026-12-11_run-16/unauthenticated/Summary_Report.xlsx)

## Failed Test Cases

| Test ID | Module | Severity | Outcome | Attempts | Failure Reason |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `BA-7G-UI-007` | ORF Finder | Low | `failed\_app` | 2 | e2e/tests/test\_ui\_and\_file\_upload.py:199: in test\_ba\_7g\_ui\_007\_orf\_finder\_header\_disclosure\_and\_export\_cta     assert "ORF Finder" in page\_text E   AssertionError: assert 'ORF Finder' in '⬡\\nBioAnalyzer\\nDNA · FASTA · MOTIF · PHYLO · 3D STR |
