# Phase 9.13 — Backend Repository & Publication Manifest Reconciliation

**Date:** 2026-12-14
**Frontend Repository:** `Harshav-info/Bio-analyzer-app` (branch `feat/selenium-e2e-framework`, HEAD `b1c5ee6dc446e6a9aa22572c9aeb3568c6d512a9`)
**Backend Location:** `<WSL_HOME>/BioAnalyzer-Backend` (local WSL Ubuntu directory)
**Verdict:** **READY FOR STAGING** (Frontend Repository `feat/selenium-e2e-framework` 23-file manifest; Backend remains **local-only / not a Git repository** and is not published to GitHub)

---

## 1. Frontend Repository Publication Status

- **Branch / HEAD:** `feat/selenium-e2e-framework` at `b1c5ee6dc446e6a9aa22572c9aeb3568c6d512a9` (in sync with `origin/feat/selenium-e2e-framework`; `0` ahead, `0` behind).
- **Main Branch:** `main` (`c88cb64`) and `origin/main` (`37ec180`) are untouched.
- **Staged / Deleted / Renamed:** `0` staged, `0` deleted, `0` renamed.
- **`git diff --check`:** Passed (`exit 0`).
- **Ignored Artifacts:** `expo/dist/`, `expo/.expo/`, `expo/node_modules/`, `e2e/reports/`, `e2e/.pytest_cache/`, and `**/__pycache__/` are properly ignored by `.gitignore` and excluded from Git tracking.

---

## 2. Backend Repository Git Status (`BioAnalyzer-Backend`)

- **Is it a Git repository?** **No.** `git rev-parse --is-inside-work-tree` returned `fatal: not a git repository (or any of the parent directories): .git`, and no `.git` directory exists under `<WSL_HOME>`.
- **Branch / HEAD / Remote / Upstream:** **None** (uninitialized local WSL directory; never committed or pushed to any remote).
- **Verified Security Controls on Disk:**
  - `api/fastapi_app.py`: Contains `_security_headers_middleware` (lines 87–93) setting `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and `Cache-Control: no-store` (plus CSP and production `/docs`/`/openapi.json` `404` disablement).
  - `api/docking_engine.py`: Contains the Phase 9.11 Meeko cache fix (`MEEKO_CACHE_DIR` `0o700`, `TemporaryDirectory` `0o700`, `os.chmod(..., 0o600)`, atomic `os.replace`).
  - `.env`: Verified at mode `0600` (owner-only read/write; contents never read or printed).

---

## 3. Backend/Frontend Publication Relationship

- `<WSL_HOME>/BioAnalyzer-Backend` is a **local-only WSL backend**, intentionally separate from the frontend GitHub repository `Harshav-info/Bio-analyzer-app`.
- **Important Qualification:** Backend security fixes (`SAST-004`, `DAST-001` backend headers, `DAST-002` prod `/docs`) exist locally on disk and were verified at runtime in Phases 9.10–9.12, **but they are NOT committed or pushed to any Git remote**. Publishing the frontend reports does not publish backend code.

### Exact Backend Files Requiring Publication (if/when backend is initialized as a Git repo)
- `api/fastapi_app.py` (Phase 9.9 security headers + CORS + prod `/docs` disablement)
- `api/docking_engine.py` (Phase 9.11 private `0700` Meeko cache + atomic `0600` initialization)
- Supporting `api/*.py`, `app.py`, `mutation_prototype/`, and `.gitignore` (strictly excluding `.env`, `__pycache__/`, and local cache files).

---

## 4. Reconciled Frontend Publication Manifest (`24`/`25` vs. `22`/`23`)

Prior to creating this report, `git status -u --short` reported **`24`** entries (`10` modified tracked + `14` untracked). Including this `phase913-publication-reconciliation.md` report, there are **`25`** entries (`10` modified + `15` untracked).

- **Difference (`24 - 22 = 2`, or `25 - 23 = 2`):** The `2` excluded files are local-only Windows/WSL hotspot dev scripts (`expo/scripts/bioanalyzer-hotspot.ps1` and `expo/scripts/HOTSPOT-STARTUP.md`).
- **All `23` files approved for staging:**

### Category A — Source-Code & Security Remediations (`7` files)
1. `expo/App.tsx`
2. `expo/src/services/dockingViewer.ts`
3. `expo/src/services/mutationAnimation.ts`
4. `expo/scripts/postexport-web.mjs`
5. `expo/src/theme.ts`
6. `expo/src/auth/AuthScreen.tsx`
7. `expo/src/auth/SignOutButton.tsx`

### Category B — Security Reports & Evidence (`13` files)
8. `docs/security-reports/sast-report.md`
9. `docs/security-reports/sast-report.json`
10. `docs/security-reports/dast-report.md`
11. `docs/security-reports/dast-report.json`
12. `docs/security-reports/dependency-report.md`
13. `docs/security-reports/dependency-report.json`
14. `docs/security-reports/security-remediation-plan.md`
15. `docs/security-reports/phase99-remediation-report.md`
16. `docs/security-reports/phase910-independent-retest-report.md`
17. `docs/security-reports/phase911-meeko-cache-fix-report.md`
18. `docs/security-reports/phase912-final-security-closure-report.md`
19. `docs/security-reports/final-publication-review.md`
20. `docs/security-reports/phase913-publication-reconciliation.md`

### Category C — QA Workbook, Dashboard & Guide (`3` files)
21. `docs/selenium-reports/BioAnalyzer_QA_Master.xlsx`
22. `docs/selenium-reports/qa-dashboard.html`
23. `docs/selenium-reports/QA-REPORT-GUIDE.md`

### Excluded Files (`2` untracked + ignored dirs + backend `.env`)
- `expo/scripts/bioanalyzer-hotspot.ps1` (optional local dev hotspot script)
- `expo/scripts/HOTSPOT-STARTUP.md` (optional local dev hotspot guide)
- Ignored build/cache dirs (`expo/dist/`, `expo/.expo/`, `expo/node_modules/`, `e2e/reports/`, `e2e/.pytest_cache/`, `**/__pycache__/`)
- `<WSL_HOME>/BioAnalyzer-Backend/.env` (`0600`, outside frontend repo)

---

## 5. Remaining Blockers & Recommended Publication Order

- **Blockers for Frontend Staging:** None (`0` secret hits, `git diff --check` clean, `18/18` frontend tests + `typecheck` + `build:web` + `security:scan-bundle` pass).
- **Backend Caveat:** Backend has no Git repo/remote yet.
- **Recommended Order:**
  1. **Frontend:** Stage and commit the **23** reconciled files (Categories A, B, C) on `feat/selenium-e2e-framework` and push to `origin/feat/selenium-e2e-framework`.
  2. **Backend (when ready to publish backend):** Run `git init` in `<WSL_HOME>/BioAnalyzer-Backend`, verify `.gitignore` excludes `.env`, `__pycache__/`, and cache dirs, commit `api/` + `app.py` + `mutation_prototype/`, and push to a dedicated private/backend GitHub repository.
