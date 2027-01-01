# BioAnalyzer — Phase 9.3 Dependency & Secret Scanning Report

- **Generated (UTC):** `2026-12-11T22:22:24Z`
- **Repository:** `Harshav-info/Bio-analyzer-app`
- **Branch:** `feat/selenium-e2e-framework`
- **HEAD Commit:** `b1c5ee6dc446e6a9aa22572c9aeb3568c6d512a9`
- **WSL Backend:** `/home/arshav_/BioAnalyzer-Backend` (Conda env `bioanalyzer-rosetta`, untouched)
- **Machine-Readable Companion:** `docs/security-reports/dependency-report.json`

---

## A. Executive Summary

| Metric | Result |
|---|---|
| **Overall Dependency & Secret Risk Rating** | **LOW** |
| **Critical Vulnerabilities** | `0` |
| **High Vulnerabilities** | `0` |
| **Medium / Moderate Vulnerabilities (Unique CVEs)** | `2` (in `1` transitive build-time npm package: `minimatch@10.2.6`) |
| **Low Vulnerabilities** | `0` |
| **Python Vulnerabilities (`root`, `e2e`, `backend`)** | `0` across `142` audited package entries (`33` root + `22` E2E + `87` backend) |
| **Real Secrets in Git History or Tracked Repo** | `0` |
| **Synthetic Test-Fixture Secret Alerts (False Positives)** | `5` (all inside unit tests that verify secret redaction) |
| **Real Local Untracked Runtime Secrets** | `1` (`/home/arshav_/BioAnalyzer-Backend/.env`, local-only, not in Git; permissions `0644` -> recommend `0600`) |
| **Scanners Completed** | `4 / 5` (`npm audit`, `pip-audit`, `Trivy`, `Gitleaks`) |
| **Scanners Installed / Incomplete** | `1` (`OWASP Dependency-Check 13.0.0` — requires `NVD_API_KEY` for initial NVD database hydration) |

---

## B. Scanner Results

### 1. `npm audit`
- **Version:** `npm 11.8.0` / `Node.js v24.13.1` (Windows)
- **Targets:** `expo/package.json`, `expo/package-lock.json`
- **Commands:**
  - `npm audit --json` (full dependency tree)
  - `npm audit --omit=dev --json` (production dependency tree)
- **Results (Identical for Full and Production):**
  - Audited `531` packages (`509` prod, `0` dev, `23` optional)
  - Exit code: `1` (vulnerabilities present)
  - Severity summary: `0` critical, `0` high, **`3` moderate** affected package-tree nodes (`expo`, `@expo/fingerprint`, `minimatch`), `0` low — all caused by **`2` unique advisories** on transitive `minimatch@10.2.6` (`GHSA-g3hv-75wg-m249`, `GHSA-c859-jr93-m5j4`).

### 2. `pip-audit`
- **Version:** `pip-audit 2.10.1` (isolated WSL venv `~/.venvs/pip-audit`)
- **Targets & Results:**

| Target | Flags | Packages Audited | Vulnerable | Total Vulns | Skipped | Exit Code |
|---|---|---:|---:|---:|---:|---:|
| Root `requirements.txt` | default | 33 | 0 | 0 | 0 | `0` |
| E2E `e2e/requirements.txt` | default | 22 | 0 | 0 | 0 | `0` |
| WSL Backend `bioanalyzer-rosetta` freeze | `--no-deps --disable-pip` | 87 | 0 | 0 | 0 | `0` |

> **Note:** An initial pip-resolving run against the backend Conda freeze failed while generating native build metadata for `pycairo`. Re-running with `--no-deps --disable-pip` audited all `87` exact pinned backend packages directly against PyPI/OSV with `0` skipped packages.

### 3. `Trivy`
- **Version:** `Trivy 0.77.0` (WSL `~/.local/bin/trivy`, vulnerability DB `trivy-db:2`)
- **Targets & Results:**

| Target | Scanners | Vulnerabilities | Secrets | Exit Code |
|---|---|---:|---:|---:|
| Main Repo (clean ext4 clone of `b1c5ee6`) | `vuln,secret` | `2` (`MEDIUM`: `CVE-2026-118764`, `CVE-2026-140006` in `expo/package-lock.json`) | `2` (both synthetic test fixtures) | `0` |
| WSL Backend Source (`/home/arshav_/BioAnalyzer-Backend`) | `vuln,secret` | `0` | `0` | `0` |
| WSL Backend Package Freeze (`requirements.txt` snapshot) | `vuln` | `0` | N/A | `0` |

### 4. `Gitleaks` (Strictly Redacted)
- **Version:** `Gitleaks 8.30.1` (WSL `~/.local/bin/gitleaks`, `--redact` enabled on every run)
- **Targets & Results:**

| Target | Raw Alerts | Real Repo Secrets | Synthetic Test Fixtures | Local Untracked `.env` | Exit Code |
|---|---:|---:|---:|---:|---:|
| Main Repo Git History (`gitleaks git --redact`) | 4 | 0 | 4 | 0 | `1` |
| Main Repo Working Tree (`gitleaks dir --redact`) | 4 | 0 | 4 | 0 | `1` |
| WSL Backend Directory (`gitleaks dir --redact`) | 1 | 0 | 0 | 1 | `1` |

### 5. `OWASP Dependency-Check`
- **Version:** `OWASP Dependency-Check CLI 13.0.0` (installed in WSL `~/.local/opt/dependency-check`, runtime `OpenJDK 21.0.13.1`)
- **Status:** **INSTALLED — INCOMPLETE (`exit 13`)**
- **Reason:** `NVD_API_KEY` is not configured in the environment and no local H2 NVD database cache exists. Running with `--noupdate` returned:
  ```text
  [ERROR] One or more fatal errors occurred
  [ERROR] Autoupdate is disabled and the database does not exist
  ```
- **Action to Complete:** Supply an NVD API key (`NVD_API_KEY`) to hydrate the local NVD database and re-run against `expo/package-lock.json`, `requirements.txt`, and `e2e/requirements.txt`.

### 6. `GitHub Dependency Review`
- **Status:** **CI-ONLY (Deferred)** — Runs exclusively on GitHub Pull Requests via `actions/dependency-review-action`; workflow edits are out of scope for Phase 9.3.

---

## C. Dependency Inventory

| Component | Manifest / Source | Direct Specs | Audited Packages | Vulnerabilities |
|---|---|---:|---:|---:|
| Frontend (Expo Web / React Native) | `expo/package.json` + `expo/package-lock.json` | `12` deps + `3` devDeps | `531` (`509` prod, `23` optional) | `2` unique CVEs (`minimatch@10.2.6`) |
| Root Python (Legacy Streamlit) | `requirements.txt` | `3` (`streamlit>=1.35`, `pandas`, `requests`) | `33` resolved | `0` |
| Selenium E2E & Reporting | `e2e/requirements.txt` | `4` (`selenium==4.55.0`, `pytest==9.2.0`, `pytest-rerunfailures==16.7`, `openpyxl==3.1.5`) | `22` resolved | `0` |
| WSL FastAPI Scientific Backend | Conda `bioanalyzer-rosetta` (no repo manifest; audited via temp freeze) | N/A | `87` installed pip packages | `0` |

**Key WSL Backend Runtime Packages Verified Clean:** `biopython==1.88`, `cryptography==51.0.1`, `fastapi==0.166.0`, `httpx==0.28.1`, `numpy==2.4.6`, `OpenMM==8.6.1`, `pydantic==2.14.4`, `PyJWT==2.15.1`, `rdkit==2026.3.1`, `requests==2.34.2`, `scipy==1.17.1`, `starlette==1.10.0`, `supabase==2.34.1`, `uvicorn==0.56.0`, `vina==1.2.7`

---

## D. Vulnerability Details

| CVE / GHSA | Package | Installed | Direct / Transitive | Severity | CWE | CVSS | Fixed Version | Scanners |
|---|---|---|---|---|---|---:|---|---|
| `CVE-2026-118764` / `GHSA-g3hv-75wg-m249` | `minimatch` | `10.2.6` | Transitive (`expo@58.1.2` -> `@expo/fingerprint@0.22.0` -> `minimatch@10.2.6`) | **MEDIUM** (`moderate`) | `CWE-405` | N/A | `11.0.1` (`>=11.0.8` fixes both) | `npm audit`, `Trivy` |
| `CVE-2026-140006` / `GHSA-c859-jr93-m5j4` | `minimatch` | `10.2.6` | Transitive (`expo@58.1.2` -> `@expo/fingerprint@0.22.0` -> `minimatch@10.2.6`) | **MEDIUM** (`moderate`) | `CWE-116` | `5.4` | `11.0.8` | `npm audit`, `Trivy` |

### Exploitability & Remediation Assessment (`minimatch@10.2.6`)
- **Exploitability in BioAnalyzer:** **LOW (Build-time only).** `minimatch` is only referenced transitively by `@expo/fingerprint@0.22.0`, an Expo CLI / build-time project fingerprinting package. It is **not** executed in the browser production bundle (`expo/dist/`) or the FastAPI backend, and receives no untrusted user-supplied glob patterns at runtime.
- **Breaking-Fix Warning:** `npm audit` suggests `expo@52.0.49` (`isSemVerMajor: true`), which would be a **breaking downgrade** from Expo SDK 58 (`58.1.2`). **Do NOT run `npm audit fix --force`.** Upgrade transitively once upstream `@expo/fingerprint` adopts `minimatch >= 11.0.8`, or evaluate an explicit `overrides` pin in a dedicated PR with full build and E2E verification.

---

## E. Redacted Secret Detection

> **Strict Redaction Notice:** No raw secret values, tokens, passwords, or credential strings are included anywhere in this report.

| ID | Scope | File | Line | Commit | Scanners / Rules | Classification | Recommended Action |
|---|---|---|---:|---|---|---|---|
| `SEC-001` | Main Repository (Tracked Test File) | `expo/validate-batch11-offline.mjs` | `225` | `df17f5253f` | Trivy 0.77.0 (jwt-token); Gitleaks 8.30.1 (jwt: git history & dir) | **FALSE_POSITIVE_SYNTHETIC_TEST_FIXTURE** | Retain test coverage; optionally add a scoped .gitleaksignore entry or construct the synthetic test token dynamically in a future cleanup PR to reduce scanner noise. |
| `SEC-002` | Main Repository (Tracked Test File) | `expo/validate-helixbot-context.mjs` | `264` | Working tree | Trivy 0.77.0 (jwt-token) | **FALSE_POSITIVE_SYNTHETIC_TEST_FIXTURE** | Retain test coverage; optionally assemble synthetic fixture dynamically in a future cleanup PR. |
| `SEC-003` | Main Repository (Tracked Test File) | `e2e/tests/test_framework.py` | `178` | `406bf1b3a3` | Gitleaks 8.30.1 (jwt: git history & dir) | **FALSE_POSITIVE_SYNTHETIC_TEST_FIXTURE** | Retain test coverage; no real credential present. |
| `SEC-004` | Main Repository (Tracked Test File) | `e2e/tests/test_framework.py` | `181` | `406bf1b3a3` | Gitleaks 8.30.1 (generic-api-key: git history & dir) | **FALSE_POSITIVE_SYNTHETIC_TEST_FIXTURE** | Retain test coverage; no real credential present. |
| `SEC-005` | Main Repository (Tracked Test File) | `e2e/tests/test_reporting.py` | `221` | `406bf1b3a3` | Gitleaks 8.30.1 (jwt: git history & dir) | **FALSE_POSITIVE_SYNTHETIC_TEST_FIXTURE** | Retain test coverage; no real credential present. |
| `SEC-006` | WSL Backend Local Filesystem (Untracked / Non-Git Directory) | `/home/arshav_/BioAnalyzer-Backend/.env` | `2` | Working tree | Gitleaks 8.30.1 (generic-api-key: dir) | **REAL_LOCAL_RUNTIME_SECRET_UNTRACKED** | Restrict filesystem permissions to owner-only (`chmod 600 /home/arshav_/BioAnalyzer-Backend/.env`). If `/home/arshav_/BioAnalyzer-Backend` is ever initialized as a Git repo, add `.env` to `.gitignore` before any `git add`. |

---

## F. Remediation Priorities

| Priority | Item | Recommended Action |
|---|---|---|
| **P1 (Quick Local Hardening)** | Restrict permissions on `/home/arshav_/BioAnalyzer-Backend/.env` | Run `chmod 600 /home/arshav_/BioAnalyzer-Backend/.env` in WSL so local runtime credentials are owner-readable only. Ensure `.env` is gitignored if the backend directory is ever placed under Git. |
| **P2 (Tracked Upstream Upgrade)** | Resolve `minimatch@10.2.6` (CVE-2026-118764, CVE-2026-140006) | Do NOT run `npm audit fix --force` (would downgrade Expo SDK 58 to SDK 52). Upgrade when `@expo/fingerprint` supports `minimatch >= 11.0.8`, or evaluate an npm `overrides` pin in a dedicated PR with full Expo web build + E2E regression validation. |
| **P2 (Backend Dependency Hygiene)** | Export a pinned `requirements.txt` / lockfile for `/home/arshav_/BioAnalyzer-Backend` | Currently the WSL backend has no manifest file in its directory, requiring live `pip list --format=freeze` extraction for SCA scanning. Committing a pinned lockfile enables reproducible CI dependency scanning. |
| **P3 (Scanner Noise Reduction & CI Coverage)** | Configure `NVD_API_KEY` for OWASP Dependency-Check & add `.gitleaksignore` for synthetic redaction tests | Supply an NVD API key when running OWASP Dependency-Check v13.0.0 in CI, enable GitHub Dependency Review on PRs in a later CI hardening phase, and optionally allowlist the 5 synthetic redaction test fixtures. |

---

## G. Scan Coverage & Limitations

- All temporary scanner outputs were written outside the repository (`/tmp/phase93-scans/` in WSL and scratch directory on Windows). No application dependencies, lockfiles, or Conda environments were modified.
- Zero raw secret values, tokens, or credentials were printed or written to any report.
- WSL Backend `pip-audit`: Initial pip-resolving mode failed on native `pycairo` wheel metadata generation; re-running with `--no-deps --disable-pip` audited all 87 exact pinned packages directly against PyPI/OSV with 0 skipped packages.
- Trivy & Gitleaks on main repo: Executed against a clean local ext4 clone of exact HEAD (`b1c5ee6dc446e6a9aa22572c9aeb3568c6d512a9`) to avoid WSL 9P `/mnt/c` NTFS traversal overhead while preserving 100% of tracked files and full Git history.
- OWASP Dependency-Check CLI 13.0.0 was installed in `~/.local/opt/dependency-check`, but full NVD CVE database hydration requires `NVD_API_KEY` (unconfigured in this session); `--noupdate` exited with code 13. No OWASP DC findings were fabricated.
- GitHub Dependency Review is a PR-scoped GitHub Actions check and was not executed locally or added to workflows in Phase 9.3.
- Conda-native C/C++ shared libraries inside `bioanalyzer-rosetta` (e.g., OpenSSL/libcurl shipped by conda-forge outside Python wheel metadata) are not audited by `pip-audit` or `trivy fs` on `requirements.txt`; container/OS-level Trivy scanning would be needed if packaged into Docker.
