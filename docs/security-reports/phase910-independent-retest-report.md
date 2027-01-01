# BioAnalyzer — Phase 9.10 Independent SAST/DAST Retest Report

- **Retest Date (UTC):** `2026-12-13`
- **Repository:** `Harshav-info/Bio-analyzer-app` (`feat/selenium-e2e-framework` @ `b1c5ee6dc446e6a9aa22572c9aeb3568c6d512a9`)
- **Backend:** `/home/arshav_/BioAnalyzer-Backend`
- **Overall Independent Verdict:** **FAIL** — Four of five remediations (`SAST-001`, `SAST-002`, `SAST-003`, `DAST-001`) are independently verified as closed/passing, **but a functional regression was discovered in `SAST-004`** (`tempfile.mkstemp` pre-creates an empty 0-byte `.tmp.json` file that causes Meeko `--cache_templates` to crash during cold-cache receptor preparation).

---

## 1. Independent Finding-by-Finding Retest

| Finding ID | Orig. Severity & Status | Retest Result | Closed? | Retest Method & Evidence | Residual Risk / Limitation |
|---|---|---|---|---|---|
| **`SAST-001`** | `LOW` (Confirmed) | **PASS** | **Yes** | Independently fetched `https://cdnjs.cloudflare.com/ajax/libs/3Dmol/2.1.0/3Dmol-min.js` (`485,223` bytes) and computed SHA-384 `sha384-TxfnTy2TY3ms7kc3hVNjePx2ekn5oouyllBzqjsaZMmtran9oNs+yTKd0TY+x0eY`. Verified all 4 `<script>` tags (`App.tsx:1435,2033`, `dockingViewer.ts:90`, `mutationAnimation.ts:143`) carry this exact `integrity` + `crossorigin="anonymous"` and zero unprotected `3Dmol` tags remain. | Physical mobile iOS/Android `WebView` SRI rendering was not executed in this offline retest. |
| **`SAST-002`** | `LOW` (Confirmed) | **PASS** | **Yes** | Audited every `postMessage` & `message` listener in `expo/` (`App.tsx:370,388,414`, `dockingViewer.ts:107,113,234`, `mutationAnimation.ts:195`). Confirmed zero wildcard `'*'` `targetOrigin` calls, explicit `window.location.origin` (non-`'null'`) check, and `ev.origin === window.location.origin && ev.source === window.parent` / `iframeRef.current.contentWindow` validation. `Semgrep 1.189.0` frontend `wildcard-postmessage-configuration` dropped from `2` to `0`. | Uses `sandbox="allow-scripts allow-same-origin"` so `srcDoc` inherits parent origin cleanly. |
| **`SAST-003`** | `LOW` (Confirmed) | **PASS** | **Yes** | Verified `stat -c '%a %U:%G %n' /home/arshav_/BioAnalyzer-Backend/.env` → `600 arshav_:arshav_` without reading or printing contents. | None. |
| **`SAST-004`** | `LOW` (Suspected) | **FAIL** | **No (Regression)** | `MEEKO_CACHE_DIR` (`/home/arshav_/.cache/bioanalyzer/meeko`) is `0o700` and zero `tempfile.gettempdir()` references remain in `api/docking_engine.py`. **However**, running `prepare_receptor_pdbqt` on `api/test_data/3PTB.pdb` failed (`ValueError: Receptor preparation failed during PDBQT generation`) because `tempfile.mkstemp(...)` (`line 757`) pre-creates an empty 0-byte `.tmp.json` file, causing Meeko `--cache_templates` to attempt `json.load()` on an empty file (`Expecting value: line 1 column 1 (char 0)`). | Cold-cache Meeko receptor preparation is broken until the temp path is created inside a `0700` `mkdtemp` subdirectory without pre-creating the target `.tmp.json` file. |
| **`DAST-001`** | `LOW` (Confirmed) | **PASS** | **Yes (within hosting limits)** | Live FastAPI (`127.0.0.1:8000`) `/api/v1/health` & `/api/v1/docking/health` (`HTTP 200`) returned `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, and `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`. `/docs` (`HTTP 200`) omitted `default-src 'none'`. `BIOANALYZER_ENV=production` returned `404` on `/docs` and `/openapi.json`. `dist/index.html` & `dist/404.html` carry `<meta name="referrer" content="no-referrer" />` and `<meta http-equiv="Content-Security-Policy" ... />`. | `frame-ancestors` is **not** enforced by `<meta>` CSP (must be an HTTP header); GitHub Pages static hosting cannot emit custom HTTP response headers on static HTML. |

---

## 2. Full Security Scanner Comparison (Phase 9.4 vs Phase 9.10)

| Scanner | Phase 9.4 Raw Output | Phase 9.10 Retest Output | Assessment |
|---|---|---|---|
| **Semgrep Frontend** (`1.189.0`) | `2 WARNING` (`App.tsx:366,379` wildcard `postMessage`) | **`0` findings (`0` errors)** | `SAST-002` confirmed resolved. |
| **Semgrep Backend** (`1.189.0`) | `0` findings (`0` errors) | `2 WARNING` (`docking_engine.py:80,84` `insecure-file-permissions` on `os.chmod(cache_dir, 0o700)`) | **False Positive** — `0o700` is strictly owner-only on a directory (execute bit required for traversal; Semgrep rule misapplies file `0o644` guidance). |
| **Trivy** (`0.77.0`, `misconfig,secret`) | FE: `2` secrets (synthetic), `0` misconfig; BE: `0` | FE: `2` secrets (synthetic), `0` misconfig; BE: `0` | Unchanged (`2` synthetic test fixtures in `validate-batch11-offline.mjs:225`, `validate-helixbot-context.mjs:264`). |
| **Gitleaks** (`8.30.1`, `--redact`) | FE: `1` alert (synthetic); BE: `1` alert (`.env`) | FE: `1` alert (`jwt`, synthetic); BE: `1` alert (`generic-api-key`, `.env` now `0600`) | Zero real secrets in tracked repo. |

---

## 3. DAST Regression Retest (Phase 9.5 vs Phase 9.10)

- **Executed Checks:** **`39 / 39` PASSED (`0` failed)** against live local FastAPI (`http://127.0.0.1:8000`) and Expo Web (`http://localhost:8082`):
  - `DAST-HDR-001..003` (`3/3` PASS), `DAST-DISC-001..007` (`7/7` PASS — SPA fallback `/.env` & `/.git/config` confirmed HTML shell), `DAST-AUTH-001..009` (`9/9` HTTP `401`), `DAST-JWT-001..005` (`5/5` HTTP `401`), `DAST-API-001..003` (`3/3` HTTP `405`), `DAST-INJ-001..003` (`3/3` PASS, `0` stack traces), `DAST-CORS-001..007` (`7/7` PASS), `DAST-FE-001` (`1/1` PASS, no reflected XSS), `DAST-RATE-001` (`1/1` PASS, `5/5` HTTP `200`).
- **Tests Remaining `NOT EXECUTED` (`2`):**
  - `DAST-AUTHZ-CROSS-001` (cross-user IDOR on `/api/v1/docking/jobs/{job_id}`) — not executed without dual-user test JWTs.
  - `DAST-SCI-AUTH-001` (authenticated scientific input fuzzing) — not executed without authenticated session / to avoid mutating scientific/Supabase state.

---

## 4. Functional Regression Checks & Exit Codes

| Check | Command / Target | Result |
|---|---|---|
| Backend syntax | `python -m py_compile api/*.py` | **PASS** (exit `0`) |
| Backend CORS & auth suite | `python api/validate_fastapi_cors.py` | **PASS** (`10/10`, exit `0`) |
| Meeko cache cold-start test | `prepare_receptor_pdbqt(3PTB.pdb, ReceptorPrepOptions(), tmpdir)` | **FAIL** (exit `1` — `Expecting value: line 1 column 1 (char 0)` from 0-byte `mkstemp` file) |
| Frontend TypeScript | `npm run typecheck` (`tsc --noEmit`) | **PASS** (exit `0`) |
| Frontend validation suites | `npm run test:frontend` | **PASS** (`18/18` suites, exit `0`) |
| Bundle secret scan | `npm run security:scan-bundle` | **PASS** (`23` files, `0` secrets, exit `0`) |
| Post-retest clean shutdown | `task-5039` & `task-5040` stopped; ports `8000`/`8081`/`8082` verified | `WSL_UVICORN: NONE_RUNNING`, `WINDOWS_PORTS_8000_8081_8082: NONE_LISTENING` |

---

## 5. Recommended Next Fix (Out of Scope for Read-Only Phase 9.10)
In `/home/arshav_/BioAnalyzer-Backend/api/docking_engine.py:757`, replace `tempfile.mkstemp(...)` with a private `0700` temporary directory (`with tempfile.TemporaryDirectory(dir=str(cache_path.parent), prefix="tmp_cache_") as ctd:`) and pass `Path(ctd) / cache_path.name` (non-existent path) to `mk_prepare_receptor.py --cache_templates`, then `os.chmod(..., 0o600)` and `os.replace(...)` on success.
