# BioAnalyzer — Phase 9.4 SAST Security Assessment Report

- **Generated (UTC):** `2026-12-13T16:52:30Z`
- **Repository:** `Harshav-info/Bio-analyzer-app`
- **Branch:** `feat/selenium-e2e-framework`
- **HEAD Commit:** `b1c5ee6dc446e6a9aa22572c9aeb3568c6d512a9`
- **Frontend Scanned:** `expo/` (`63` files, excluding `node_modules`, `dist`, `.expo`, `.git`)
- **Backend Scanned:** `/home/arshav_/BioAnalyzer-Backend` (`49` files, excluding `__pycache__`, `.git`)
- **SAST Verdict:** **PASS WITH LOW FINDINGS** (`0` Critical, `0` High, `0` Medium, `4` Low [`3` Confirmed, `1` Suspected], `2` Informational [`1` Confirmed, `1` False Positive])
- **Machine-Readable Companion:** `docs/security-reports/sast-report.json`

---

## 1. Tools & Rulesets

| Tool | Version | Scope & Rulesets | Raw Output Summary |
|---|---|---|---|
| **Semgrep** | `1.189.0` | `p/owasp-top-ten`, `p/javascript`, `p/typescript`, `p/react`, `p/python`, `p/secrets` | Frontend: `2` `WARNING` (`0` errors); Backend: `0` findings (`0` errors) |
| **Trivy** | `0.77.0` | `fs --scanners misconfig,secret` | Frontend: `2` secrets (synthetic test fixtures), `0` misconfig; Backend: `0` secrets, `0` misconfig |
| **Gitleaks** | `8.30.1` | `dir --redact` | Frontend: `1` alert (synthetic test fixture); Backend: `1` alert (untracked `.env`) |

---

## 2. Severity Summary

| Severity | Total | Confirmed | Suspected | False Positive |
|---|---:|---:|---:|---:|
| **Critical** | `0` | `0` | `0` | `0` |
| **High** | `0` | `0` | `0` | `0` |
| **Medium** | `0` | `0` | `0` | `0` |
| **Low** | `4` | `3` | `1` | `0` |
| **Informational** | `2` | `1` | `0` | `1` |

---

## 3. Verified Security Controls (No Deficiencies Found)

- Asymmetric JWKS JWT verification (`ES256`/`RS256` only; `HS256`/`none` rejected) with `aud`, `iss`, `sub`, `exp`, `iat` checks in `api/auth.py:44-122`.
- Bearer auth (`Depends(require_authenticated_user)`) enforced on all mutation, docking (`/prepare`, `/run`, `/jobs/*`, `/score`, `/optimize`), and HelixBot endpoints.
- Per-user session/job isolation (`user_id` checked in `docking_engine.py`) and Supabase RLS (`auth.uid() = user_id` and `auth.uid()::text` storage folder prefix in `expo/supabase/*.sql`).
- Subprocess invocations in `api/docking_engine.py` use argument lists (`shell=False`), `tempfile.TemporaryDirectory`, and explicit timeouts (`120s`/`300s`).
- Payload size caps (`MAX_PROTEIN_BYTES`, `MAX_LIGAND_BYTES` -> HTTP 413) and sanitized error responses (no stack traces returned to clients).

---

## 4. Detailed Findings

### SAST-001 — External 3Dmol.js CDN Script Loaded Without Subresource Integrity (SRI)
- **Severity:** `LOW` | **Classification:** `CONFIRMED` | **CWE:** `CWE-345` | **OWASP:** `A08:2021 - Software and Data Integrity Failures`
- **Source:** Manual Security Review
- **Locations:** `expo/App.tsx:1424`, `expo/App.tsx:2022`, `expo/src/services/dockingViewer.ts:90`, `expo/src/services/mutationAnimation.ts:143`
- **Description:** Four 3D molecular viewer HTML templates embed `<script src="https://cdnjs.cloudflare.com/ajax/libs/3Dmol/2.1.0/3Dmol-min.js"></script>` without `integrity` or `crossorigin="anonymous"` attributes.
- **Potential Impact:** On Expo Web, the viewer iframe uses `sandbox="allow-scripts allow-same-origin"`, sharing the parent origin. If the CDN or transit path were compromised, untrusted script execution could occur inside the viewer frame.
- **Reproduction Evidence:** Inspect `expo/src/services/dockingViewer.ts:90`, `expo/src/services/mutationAnimation.ts:143`, and `expo/App.tsx:1424,2022` for `<script src="https://cdnjs.cloudflare.com/ajax/libs/3Dmol/2.1.0/3Dmol-min.js"></script>`.
- **Recommended Remediation:** Add the pinned SHA-384 `integrity` hash and `crossorigin="anonymous"` to all four 3Dmol `<script>` tags, or bundle `3Dmol-min.js` locally as a static asset.

### SAST-002 — Wildcard targetOrigin ('*') in Web iframe postMessage Calls
- **Severity:** `LOW` | **Classification:** `CONFIRMED` | **CWE:** `CWE-346` | **OWASP:** `A01:2021 - Broken Access Control`
- **Source:** Semgrep 1.189.0 (`javascript.browser.security.wildcard-postmessage-configuration.wildcard-postmessage-configuration`) + Manual Review
- **Locations:** `expo/App.tsx:366`, `expo/App.tsx:379`, `expo/App.tsx:413`, `expo/src/services/dockingViewer.ts:109`
- **Description:** Parent-to-iframe commands (`SET_FRAME`, `DOCKING_CMD`) and iframe-to-parent telemetry (`postToHost`) pass `'*'` as `targetOrigin`, alongside `sandbox="allow-scripts allow-same-origin"` on `expo/App.tsx:413`.
- **Potential Impact:** Low in current usage because payloads contain only non-secret 3D frame indices and rigid-body coordinates, and the host listener at `expo/App.tsx:398` verifies `ev.source !== iframeRef.current.contentWindow`. However, wildcard `targetOrigin` weakens defense-in-depth.
- **Reproduction Evidence:** `semgrep-frontend.json` flags `expo/App.tsx:366` and `expo/App.tsx:379`; `expo/src/services/dockingViewer.ts:109` calls `window.parent.postMessage(obj, '*')`.
- **Recommended Remediation:** Use `window.location.origin` instead of `'*'` when `Platform.OS === 'web'` (for same-origin `srcDoc` iframes), and validate `ev.source === window.parent` inside iframe message listeners.

### SAST-003 — Permissive Filesystem Mode (0644) on Untracked Backend .env File
- **Severity:** `LOW` | **Classification:** `CONFIRMED` | **CWE:** `CWE-732` | **OWASP:** `A05:2021 - Security Misconfiguration`
- **Source:** Gitleaks 8.30.1 (`generic-api-key`, redacted) + File Mode Check
- **Locations:** `/home/arshav_/BioAnalyzer-Backend/.env:2`
- **Description:** Local untracked `/home/arshav_/BioAnalyzer-Backend/.env` holds `SUPABASE_KEY` with mode `0644` (`-rw-r--r--`), making it world-readable to other local OS accounts on the WSL host.
- **Potential Impact:** Not committed to any Git repository (backend directory is not Git-tracked), so there is zero remote/repo exposure; local multi-user exposure only.
- **Reproduction Evidence:** Gitleaks `dir --redact` flagged line 2 (`SUPABASE_KEY`) in `/home/arshav_/BioAnalyzer-Backend/.env`; `ls -la` showed `-rw-r--r--`.
- **Recommended Remediation:** Run `chmod 600 /home/arshav_/BioAnalyzer-Backend/.env` in WSL and keep `.env` in `.gitignore`.

### SAST-004 — Predictable Shared-/tmp Cache Filenames for Meeko Residue/Cofactor Templates
- **Severity:** `LOW` | **Classification:** `SUSPECTED` | **CWE:** `CWE-377` | **OWASP:** `A04:2021 - Insecure Design`
- **Source:** Manual Security Review
- **Locations:** `/home/arshav_/BioAnalyzer-Backend/api/docking_engine.py:75`, `/home/arshav_/BioAnalyzer-Backend/api/docking_engine.py:724`
- **Description:** `MEEKO_TEMPLATE_CACHE_PATH` and cofactor template cache paths are constructed deterministically inside `tempfile.gettempdir()` (`/tmp`).
- **Potential Impact:** Partial-write corruption is mitigated by atomic `os.replace()` (`docking_engine.py:13`), and single-user WSL risk is minimal, but on shared multi-user Linux hosts predictable `/tmp` filenames can allow pre-creation/tampering.
- **Reproduction Evidence:** `api/docking_engine.py:75` sets `Path(tempfile.gettempdir()) / "bioanalyzer_meeko_residue_templates_cache.json"`.
- **Recommended Remediation:** Store persistent Meeko caches in an owner-only (`0700`) application cache directory under `$XDG_CACHE_HOME` or `Path.home() / '.cache' / 'bioanalyzer'` rather than world-writable `/tmp`.

### SAST-005 — Local Development Origins Configured in Backend BIOANALYZER_CORS_ORIGINS
- **Severity:** `INFO` | **Classification:** `CONFIRMED` | **CWE:** `CWE-942` | **OWASP:** `A05:2021 - Security Misconfiguration`
- **Source:** Manual Security Review
- **Locations:** `/home/arshav_/BioAnalyzer-Backend/api/fastapi_app.py:26`, `/home/arshav_/BioAnalyzer-Backend/.env:3`
- **Description:** `BIOANALYZER_CORS_ORIGINS` currently permits local Expo dev origins (`localhost:8081`, `127.0.0.1:8081`, `localhost:8082`, `127.0.0.1:8082`, `172.20.10.5:8082`) with `allow_credentials=False` and no wildcards.
- **Potential Impact:** Appropriate for local development; `resolve_cors_origins()` fails closed in `production` if empty or wildcarded.
- **Reproduction Evidence:** `api/fastapi_app.py:41-88` and `/home/arshav_/BioAnalyzer-Backend/.env`.
- **Recommended Remediation:** Keep local dev origins out of production `.env`; configure only exact HTTPS production origin(s) when deploying.

### SAST-006 — Synthetic JWT/Key Test Fixtures Flagged by Secret Scanners (False Positives)
- **Severity:** `INFO` | **Classification:** `FALSE_POSITIVE` | **CWE:** `N/A` | **OWASP:** `N/A`
- **Source:** Trivy 0.77.0 (`jwt-token`) + Gitleaks 8.30.1 (`jwt`)
- **Locations:** `expo/validate-batch11-offline.mjs:225`, `expo/validate-helixbot-context.mjs:264`
- **Description:** Synthetic placeholder JWT strings used in unit tests verifying that `BioAnalyzerContext.sanitizeContextString()` redacts JWT-shaped strings.
- **Potential Impact:** None — intentionally fake test strings; zero real credentials exist in frontend or backend source.
- **Reproduction Evidence:** Lines 221-227 of `expo/validate-batch11-offline.mjs` and lines 263-268 of `expo/validate-helixbot-context.mjs`.
- **Recommended Remediation:** Retain test coverage; optionally construct synthetic tokens dynamically or add a scoped `.gitleaksignore` entry to suppress scanner noise.

---

## 5. Scan Coverage & Limitations

- SAST was strictly read-only; runtime behavior and live HTTP/DAST controls are deferred to Phase 9.5 (DAST).
- Third-party `node_modules` and Conda environment internals were excluded from SAST (covered in Phase 9.3 SCA).
- Zero raw secret values, JWTs, or `.env` credentials were printed or included in reports.
