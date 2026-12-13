# BioAnalyzer — Phase 9.8 Security Remediation Plan

- **Generated (UTC):** `2026-12-13`
- **Repository:** `Harshav-info/Bio-analyzer-app` (`feat/selenium-e2e-framework`)
- **Source Reports:** `docs/security-reports/sast-report.md` / `.json` & `docs/security-reports/dast-report.md` / `.json`
- **Scope:** Read-only remediation plan for all outstanding **Low** findings (`SAST-001`..`SAST-004`, `DAST-001`). There are **0 Critical**, **0 High**, and **0 Medium** findings.

---

## Prioritized Remediation Summary

| Priority | Finding ID | Change Type | Summary | Target Component |
|---|---|---|---|---|
| **P1 (Immediate Host Config)** | `SAST-003` | System Config (No Code) | Restrict `/home/arshav_/BioAnalyzer-Backend/.env` permissions from `0644` to `0600` | WSL Backend Host |
| **P2 (Supply-Chain Hardening)** | `SAST-001` | Frontend Code | Add pinned SHA-384 SRI `integrity` + `crossorigin="anonymous"` to all 4 `3Dmol-min.js` CDN `<script>` tags | `expo/App.tsx`, `dockingViewer.ts`, `mutationAnimation.ts` |
| **P2 (Backend Security Headers)** | `DAST-001` | Backend Code + Prod Host | Add `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Cache-Control: no-store` on FastAPI + CSP/framing headers on Web | `api/fastapi_app.py`, `expo/scripts/postexport-web.mjs` |
| **P3 (Defense-in-Depth)** | `SAST-002` | Frontend Code | Replace wildcard `'*'` in Web `postMessage` calls with explicit same-origin (`window.location.origin`) & validate `ev.source === window.parent` inside iframe listeners | `expo/App.tsx`, `expo/src/services/dockingViewer.ts` |
| **P3 (Temp Cache Isolation)** | `SAST-004` | Backend Code | Move predictable Meeko `/tmp` cache files into an owner-only (`0700`) per-user cache directory (`$XDG_CACHE_HOME` / `~/.cache/bioanalyzer`) | `api/docking_engine.py` |

---

## Detailed Remediation Specifications

### 1. `SAST-003` — Permissive Backend `.env` File Mode (`0644`)
- **Current Status:** **CONFIRMED (Still Present)**
- **Priority:** **P1 (System Configuration Change — No Code)**
- **Affected Files:** `/home/arshav_/BioAnalyzer-Backend/.env` (line `2`, `SUPABASE_KEY`, untracked outside Git)
- **Root Cause:** Default `umask` created `.env` with `-rw-r--r--` (`0644`), allowing other local OS users on the WSL host to read runtime secrets.
- **Recommended Fix:** Restrict file permissions to owner read/write only (`0600`).
- **Implementation Steps:**
  1. Run `chmod 600 /home/arshav_/BioAnalyzer-Backend/.env` in WSL.
  2. Confirm `/home/arshav_/BioAnalyzer-Backend/.gitignore` retains `.env`.
- **Compatibility Risks:** None. Uvicorn runs as `arshav_`, which owns the file.
- **Validation & Retesting:** `stat -c '%a %U' /home/arshav_/BioAnalyzer-Backend/.env` returns `600 arshav_`; re-run `Gitleaks` check to verify classification updated.

---

### 2. `SAST-001` — External `3Dmol-min.js` CDN Scripts Missing SRI
- **Current Status:** **CONFIRMED (Still Present)**
- **Priority:** **P2 (Frontend Code Change)**
- **Affected Files:**
  - `expo/App.tsx:1424` (`build3DmolHTML`)
  - `expo/App.tsx:2022` (`MutantViewerTab` static HTML)
  - `expo/src/services/dockingViewer.ts:90` (`buildInteractiveDockingHTML`)
  - `expo/src/services/mutationAnimation.ts:143` (`buildMultiFrameMutantHTML`)
- **Root Cause:** `<script src="https://cdnjs.cloudflare.com/ajax/libs/3Dmol/2.1.0/3Dmol-min.js"></script>` loads external JS without `integrity` or `crossorigin="anonymous"`.
- **Recommended Fix:** Pin the verified SHA-384 Subresource Integrity hash for `3Dmol 2.1.0` (`485,223` bytes):
  ```html
  <script src="https://cdnjs.cloudflare.com/ajax/libs/3Dmol/2.1.0/3Dmol-min.js" integrity="sha384-TxfnTy2TY3ms7kc3hVNjePx2ekn5oouyllBzqjsaZMmtran9oNs+yTKd0TY+x0eY" crossorigin="anonymous"></script>
  ```
- **Implementation Steps:**
  1. Update all 4 `<script>` tags to include the verified `integrity` and `crossorigin="anonymous"` attributes (optionally extract a shared constant in `expo/src/services/` so it is never duplicated).
- **Compatibility Risks:**
  - **Expo Web:** Fully supported in all modern browsers (`cdnjs.cloudflare.com` sends `Access-Control-Allow-Origin: *`).
  - **Expo Go (Android/iOS `WebView`):** Android System WebView and iOS `WKWebView` support SRI on HTTPS resources, **provided** `cdnjs.cloudflare.com` sends CORS headers (which `cdnjs` does). Must be smoke-tested on iOS/Android `WebView` in case a corporate/mobile proxy strips CORS headers.
  - **3Dmol:** Version `2.1.0` is already pinned; hash matches byte-for-byte.
- **Validation & Retesting:** Verify 3D PDB Viewer, Mutant Viewer animation, and Molecular Docking 3Dmol rendering on Expo Web and Expo Go with zero browser console SRI errors; update `validate-all-15-tools.mjs` / SAST checks if needed.

---

### 3. `DAST-001` — Missing Defensive HTTP Security Headers
- **Current Status:** **CONFIRMED (Still Present)**
- **Priority:** **P2 (Backend Code Change + Web Deployment Config)**
- **Affected Files:**
  - Backend: `/home/arshav_/BioAnalyzer-Backend/api/fastapi_app.py` (no security-header middleware)
  - Frontend Web: `expo/scripts/postexport-web.mjs` (static GitHub Pages `dist/index.html` lacks meta CSP/referrer fallback; GitHub Pages does not allow custom HTTP response headers)
- **Root Cause:** FastAPI returns default Uvicorn headers only (`Server: uvicorn`), and static GitHub Pages hosting relies on HTML `<meta>` policies for CSP/Referrer-Policy.

#### 3a. `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Cache-Control` (Backend)
- **Recommended Fix:** Add a lightweight FastAPI `@instance.middleware("http")` in `api/fastapi_app.py`:
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: no-referrer`
  - `Cache-Control: no-store` on `/api/v1/*` JSON responses (and `docs_url=None, redoc_url=None, openapi_url=None` when `BIOANALYZER_ENV == "production"`).
- **Compatibility Risks:** None for Expo Go or Expo Web `fetch()` calls. Keep `CORS` middleware outer-most so `400`/`401` and `OPTIONS` preflight responses still carry CORS headers cleanly.

#### 3b. `Content-Security-Policy` (Frontend Web & Backend)
- **Recommended Fix:**
  - **FastAPI:** `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` on API JSON responses.
  - **Expo Web (`postexport-web.mjs`):** Inject a conservative `<meta http-equiv="Content-Security-Policy" ...>` into `dist/index.html` **only after** testing all 3Dmol `srcDoc` iframes, WebGL/canvas, inline React Native Web styles, and Supabase Auth `connect-src` endpoints (`https://*.supabase.co`, `http://127.0.0.1:8000` in dev).
- **Compatibility Risks (High Care Required):**
  - Overly strict CSP (`script-src 'self'` without `'unsafe-inline'` or `cdnjs.cloudflare.com`, or blocking `data:`/`blob:` for 3Dmol/WebView) will break 3Dmol `srcDoc` iframes and React Native Web inline styles!
  - GitHub Pages ignores `X-Frame-Options` in `<meta>` (must be noted as a hosting limitation; `frame-ancestors` also requires an HTTP header, not `<meta>`).
- **Validation & Retesting:** Re-run Phase 9.5 `DAST-HDR-001`..`003` to confirm all 5 headers on FastAPI; run full Selenium E2E (`135` live cases) against built `dist/` before deploying.

---

### 4. `SAST-002` — Wildcard `postMessage` Target Origins (`'*'`)
- **Current Status:** **CONFIRMED (Still Present)**
- **Priority:** **P3 (Frontend Code Change)**
- **Affected Files:**
  - `expo/App.tsx:366` (`SET_FRAME` `postMessage`)
  - `expo/App.tsx:379` (`DOCKING_CMD` `postMessage`)
  - `expo/App.tsx:413` (`<iframe sandbox="allow-scripts allow-same-origin" srcDoc={html} ...>`)
  - `expo/src/services/dockingViewer.ts:109` (`window.parent.postMessage(obj, '*')`)
- **Root Cause:** `postMessage` calls use `'*'` as `targetOrigin`. Host listener (`App.tsx:398`) already validates `ev.source !== iframeRef.current.contentWindow`.
- **Recommended Fix:**
  1. On Web (`Platform.OS === 'web'`), compute `const targetOrigin = typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '*';` and pass `targetOrigin` to `iframeRef.current?.contentWindow?.postMessage(..., targetOrigin)`.
  2. Inside `dockingViewer.ts` (`postToHost`) and iframe `message` listeners (`dockingViewer.ts:229`, `mutationAnimation.ts:195`), validate `ev.source === window.parent` and pass `window.location.origin !== 'null' ? window.location.origin : '*'` when `sandbox` includes `allow-same-origin`.
- **Compatibility Risks:**
  - **Expo Go (Android/iOS):** Uses `react-native-webview` (`injectJavaScript` + `window.ReactNativeWebView.postMessage`), so `iframe` `postMessage` is Web-only and unaffected on mobile.
  - **Expo Web (`srcDoc` iframe):** Because `sandbox="allow-scripts allow-same-origin"` gives the `srcDoc` iframe the parent's exact `window.location.origin` (`http://localhost:8082` / `https://harshav-info.github.io`), `window.location.origin` matches cleanly; **do not** remove `allow-same-origin` unless switching `targetOrigin` back to `'*'`, or `origin` becomes `'null'` and messages would drop!
- **Validation & Retesting:** Re-run `Semgrep` (`0` `wildcard-postmessage-configuration` findings) + verify Mutant frame slider and Docking drag-and-score on Expo Web (`8082`).

---

### 5. `SAST-004` — Predictable Shared-`/tmp` Cache Filenames (Suspected)
- **Current Status:** **SUSPECTED (Still Present)**
- **Priority:** **P3 (Backend Code Change)**
- **Affected Files:**
  - `/home/arshav_/BioAnalyzer-Backend/api/docking_engine.py:75` (`MEEKO_TEMPLATE_CACHE_PATH`)
  - `/home/arshav_/BioAnalyzer-Backend/api/docking_engine.py:724` (`cache_path` for cofactor templates)
- **Root Cause:** Deterministic filenames in `tempfile.gettempdir()` (`/tmp`). Concurrency corruption is already mitigated by `_MEEKO_TEMPLATE_CACHE_LOCK` + atomic `os.replace(tmp_cache, cache_path)` (`docking_engine.py:741-751`), and temporary job dirs use `tempfile.TemporaryDirectory` (`lines 1378, 1568, 1719, 1847`).
- **Recommended Fix:** Store persistent Meeko caches in an owner-only (`0700`) application cache directory:
  ```python
  _CACHE_DIR = Path(os.getenv("XDG_CACHE_HOME", Path.home() / ".cache")) / "bioanalyzer" / "meeko"
  _CACHE_DIR.mkdir(parents=True, exist_ok=True)
  os.chmod(_CACHE_DIR, 0o700)
  ```
- **Compatibility Risks:** Minimal. Ensure `_CACHE_DIR` is writable under WSL/container user and update any tests asserting `MEEKO_TEMPLATE_CACHE_PATH` location.
- **Validation & Retesting:** Run backend docking validation suites (`validate_docking_phase6c4.py`, `validate_docking_scientific.py`) to confirm Meeko template caching still hits and passes cleanly.
