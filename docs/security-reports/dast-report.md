# BioAnalyzer — Phase 9.5 DAST Security Assessment Report

- **Generated (UTC):** `2026-12-13T16:59:47Z`
- **Repository:** `Harshav-info/Bio-analyzer-app`
- **Branch:** `feat/selenium-e2e-framework`
- **HEAD Commit:** `b1c5ee6dc446e6a9aa22572c9aeb3568c6d512a9`
- **Targets Tested (Local Only):** `http://127.0.0.1:8000` (FastAPI) & `http://localhost:8082` (Expo Web)
- **DAST Verdict:** **PASS WITH LOW FINDINGS** (`0` Critical, `0` High, `0` Medium, `1` Low, `2` Informational [`1` Confirmed, `1` False Positive])
- **Machine-Readable Companion:** `docs/security-reports/dast-report.json`

---

## 1. Coverage & Tooling Summary

| Metric | Value |
|---|---|
| **Total Endpoints Discovered** | `12` (`11` FastAPI OpenAPI routes + `1` Expo Web root) |
| **Endpoints Tested** | `12` |
| **Controlled DAST Checks Executed** | `39` (`39` passed, `0` failed) |
| **Authenticated Checks Not Executed** | `2` (cross-user IDOR & authenticated scientific fuzzing) |
| **DAST Tooling** | Custom Python `urllib` DAST harness (`OWASP ZAP`, `Nuclei`, `Nikto` not installed) |

---

## 2. Findings by Severity

| ID | Title | Severity | Status | CWE |
|---|---|---|---|---|
| `DAST-001` | Missing Defensive HTTP Security Headers on Local FastAPI and Expo Web Responses | **LOW** | `CONFIRMED` | `CWE-693` |
| `DAST-002` | OpenAPI Schema, Swagger UI, and Server Header Exposed by FastAPI | **INFO** | `CONFIRMED` | `CWE-200` |
| `DAST-003` | Expo Web SPA Fallback Returns HTTP 200 HTML for Non-Existent Dotfile Paths | **INFO** | `FALSE_POSITIVE` | `N/A` |

---

## 3. Detailed Findings

### DAST-001 — Missing Defensive HTTP Security Headers on Local FastAPI and Expo Web Responses
- **Severity:** `LOW` | **Classification:** `CONFIRMED` | **CWE:** `CWE-693`
- **Targets:** `http://127.0.0.1:8000/api/v1/health`, `http://127.0.0.1:8000/api/v1/docking/health`, `http://localhost:8082/`
- **Description:** Neither FastAPI nor the Expo Web dev server emits `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options` (or CSP `frame-ancestors`), `Referrer-Policy`, or `Cache-Control: no-store` headers. (Missing `Strict-Transport-Security` is excluded because this is a local HTTP environment.)
- **Impact:** Low in local development; in production, missing `X-Content-Type-Options`, CSP, and framing protections weaken defense-in-depth against MIME sniffing and clickjacking.
- **Evidence:** Observed `None` for all 5 headers in `DAST-HDR-001`, `DAST-HDR-002`, and `DAST-HDR-003`.
- **Recommended Remediation:** Add a lightweight security-headers middleware on FastAPI for API responses (`X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, `X-Frame-Options: DENY`) and configure CSP/framing headers on the production web host.

### DAST-002 — OpenAPI Schema, Swagger UI, and Server Header Exposed by FastAPI
- **Severity:** `INFO` | **Classification:** `CONFIRMED` | **CWE:** `CWE-200`
- **Targets:** `http://127.0.0.1:8000/openapi.json`, `http://127.0.0.1:8000/docs`, `http://127.0.0.1:8000/redoc`
- **Description:** `/openapi.json`, `/docs`, and `/redoc` return `HTTP 200`, and API responses include `Server: uvicorn`.
- **Impact:** Expected in local development; exposes full API schema metadata if left enabled in production.
- **Evidence:** `DAST-DISC-001`, `DAST-DISC-002`, `DAST-DISC-003` returned `HTTP 200`.
- **Recommended Remediation:** Set `docs_url=None, redoc_url=None, openapi_url=None` when `BIOANALYZER_ENV == 'production'` and run Uvicorn with `--no-server-header` in production.

### DAST-003 — Expo Web SPA Fallback Returns HTTP 200 HTML for Non-Existent Dotfile Paths
- **Severity:** `INFO` | **Classification:** `FALSE_POSITIVE` | **CWE:** `N/A`
- **Targets:** `http://localhost:8082/.env`, `http://localhost:8082/.git/config`
- **Description:** Probing `/.env` and `/.git/config` on Expo Web (`8082`) returned `HTTP 200` (`1270` bytes, `Content-Type: text/html`), which is the Expo/Metro single-page-app HTML shell (`index.html`), not secret or Git files.
- **Impact:** None — no `.env` or `.git` data is exposed.
- **Evidence:** `DAST-DISC-006` and `DAST-DISC-007` returned `text/html` (`1270` bytes), identical to `DAST-HDR-003` (`/`).
- **Recommended Remediation:** No action required for dev SPA fallback; ensure production static hosting does not deploy dotfiles.

---

## 4. Key Test Categories Verified (`39/39` Passed)

- **Authentication & JWT Enforcement (`14/14` HTTP 401):** All `9` protected FastAPI endpoints rejected unauthenticated requests (`401`), and `5` malformed/forged JWT probes (`Token` scheme, empty Bearer, malformed JWT, `alg=none`, `HS256`) were rejected (`401`).
- **CORS Policy (`7/7` Passed):** Approved local origins (`localhost:8082`, `127.0.0.1:8082`, `172.20.10.5:8082`, `localhost:8081`) returned `HTTP 200` with exact `Access-Control-Allow-Origin` and `Access-Control-Allow-Credentials` absent; unapproved origins (`evil.example.com`, `null`, `localhost:9999`) were rejected with `HTTP 400` and no ACAO header.
- **HTTP Methods, Injection & Error Handling (`6/6` Passed):** Unsupported methods returned `405`; harmless SQLi/CMDi probes returned clean `200`/`401` responses with zero stack traces.
- **Frontend Reflected XSS & Availability (`2/2` Passed):** Expo Web (`8082`) did not reflect `<script>alert(1)</script>` in HTML, and `5/5` sequential health checks returned `HTTP 200`.

---

## 5. Not Executed Tests & Limitations

- **`DAST-AUTHZ-CROSS-001` (Cross-User Authorization (IDOR)):** Not executed in DAST because no live dual-user test JWTs were minted (per Phase 9.5 restriction against inventing tokens or mutating Supabase/docking state).
- **`DAST-SCI-AUTH-001` (Authenticated Scientific Input Fuzzing):** Not executed in DAST because all protected endpoints rejected unauthenticated probes with HTTP 401 prior to payload parsing.
- OWASP ZAP, Nuclei, and Nikto were not installed in the environment; safe Python HTTP-based DAST checks were used instead.
- Authenticated cross-user IDOR and authenticated scientific payload fuzzing were not executed to avoid fabricating JWTs, running expensive OpenMM/Vina jobs, or mutating Supabase data.
- Only local endpoints (127.0.0.1:8000 and localhost:8082) were tested; production GitHub Pages was excluded.
