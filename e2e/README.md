# BioAnalyzer Selenium POM Framework (Phase 7B.3)

This directory contains the Selenium WebDriver + Page Object Model (POM) infrastructure for BioAnalyzer's approved `live_prod_readonly` browser test suite.

## Strict Live-Environment Safety Rules

- **HTTPS Only:** `BASE_URL` must use `https://`. Non-HTTPS schemes (`http://`, `file://`, etc.) are rejected.
- **No Localhost Fallback:** Missing `BASE_URL` fails closed. `localhost`, `127.0.0.1`, `::1`, private IPs, `.local` hosts, and local dev ports are always rejected.
- **Approved Host Allowlist:** `BASE_URL` host must match `BIOANALYZER_ALLOWED_HOSTS` (default: `harshav-info.github.io`).
- **Read-Only Production Guard:** The framework enforces `live_prod_readonly` mode. The 3 `staging_qa_write` Selenium cases (`BA-MV-015`, `BA-DK-020`, `BA-AUTH-003`) are excluded from production execution.
- **No Hardcoded Secrets:** QA credentials (`QA_EMAIL`, `QA_PASSWORD`) are read only from environment variables and redacted from all logs. Service-role keys are forbidden.

## Installation

```bash
python -m pip install -r e2e/requirements.txt
```

## Environment Variables (for future live runs)

| Variable | Required | Description |
|---|---|---|
| `BASE_URL` | Yes (live runs) | Deployed HTTPS BioAnalyzer URL (e.g. `https://harshav-info.github.io/Bio-analyzer-app/`) |
| `BIOANALYZER_ALLOWED_HOSTS` | No | Comma-separated approved HTTPS hosts (default: `harshav-info.github.io`) |
| `QA_EMAIL` | For auth tests | Dedicated QA account email |
| `QA_PASSWORD` | For auth tests | Dedicated QA account password (redacted in logs) |
| `E2E_HEADLESS` | No | `true` (default) or `false` |
| `E2E_EXPLICIT_WAIT` | No | Explicit wait timeout in seconds (default: `15`) |
| `E2E_PAGE_LOAD_TIMEOUT` | No | Page load timeout in seconds (default: `30`) |

## Running Framework Self-Validation

```bash
pytest -c e2e/pytest.ini e2e/tests/test_framework.py
```
