# BioAnalyzer — Phase 7 Testing Architecture & Strict Approval-Gate Specification

## 1. Testing Layers & Execution Targets

BioAnalyzer's approval suite is organized across distinct execution layers and explicit execution targets so offline CI tests are never confused with live production tests:

| Execution Target | Meaning | Production Impact |
| :--- | :--- | :--- |
| `ci_offline` | Runs locally or in CI against Node/Python `TestClient`/mocked transports or build artifacts (`dist/`). | None (never touches live production URL, DB, or compute). |
| `live_prod_readonly` | Runs against the deployed `BASE_URL` (or live read-only `/health`) using non-mutating flows and a dedicated QA account. | Read-only; cannot mutate real user data, trigger expensive docking/mutation jobs, or pollute auth/DB tables. |
| `staging_qa_write` | Runs against an isolated staging environment or dedicated QA-isolated test project/account with mandatory cleanup. | Isolated from production user data; permits OpenMM/Vina compute, DB/Storage writes, RLS isolation checks, and rate-limit tests. |
| `manual_device` | Executed manually on physical Android/iOS devices, secondary browsers, or native file pickers where automated WebDriver coverage is unreliable. | Verified per release checklist. |

---

## 2. Mandatory Selenium Live-URL Rule

All Selenium browser tests **MUST** execute strictly against the deployed website specified by `BASE_URL`:

- **FORBIDDEN targets for Selenium:** `localhost`, `127.0.0.1`, `0.0.0.0`, `::1`, local Expo dev servers (`:8081`, `:19006`), or unapproved temporary URLs.
- **Fail-Closed Rule:** If `BASE_URL` is missing, malformed, points to a local host, or fails live verification, the pipeline **MUST FAIL CLEARLY** and **NEVER** silently substitute a local server.
- **PR Policy:** Pull requests run configuration validation, TypeScript checks, frontend/backend scientific tests, security scans, and Expo Web export **without** running Selenium.
- **Post-Deploy Policy:** Live Selenium tests run **only after** a successful deployment to `BASE_URL` and passing live deployment verification.

---

## 3. Mandatory Future CI/CD Pipeline Sequence (Phase 7D)

1. Validate configuration (`npm run validate:config`).
2. Run TypeScript checks (`npm run typecheck`).
3. Run frontend tests (`npm run test:frontend`).
4. Run backend unit/API/CORS/HelixBot tests (`api/validate_*.py`).
5. Run scientific correctness tests (Frontend 15-tool math + Backend OpenMM & Vina suites).
6. Run security checks (`npm run security:scan-bundle`, auth/CORS/RLS checks).
7. Build/export Expo Web (`npm run build:web:gh-pages` with `EXPO_BASE_URL`, `.nojekyll`, `404.html`).
8. Deploy production website (GitHub Pages artifact deployment).
9. Verify deployed URL (`BASE_URL` HTTP 200, expected bundle hash, zero 404 assets).
10. Run Selenium against `BASE_URL` only (`live_prod_readonly` suite).
11. Generate HTML, XLSX, and JSON reports.
12. Save failure screenshots and browser/execution logs.
13. Publish GitHub Actions job summary (`$GITHUB_STEP_SUMMARY`).
14. Upload artifacts with 30-day retention (`retention-days: 30`, `if: always()`).

---

## 4. Mathematically Unambiguous Approval-Gate Specification

### 4.1 Definition of $N_{\text{scheduled}}$
$N_{\text{scheduled}}$ is the exact number of **distinct test cases actually selected and scheduled for execution in the current test run**.

The following are **explicitly EXCLUDED** from $N_{\text{scheduled}}$ and must **NEVER** be silently counted as `skipped`:
- `Planned` tests that have not yet been implemented.
- Tests not selected for the current workflow/run (e.g., `ci_offline` tests during a `live_prod_readonly` Selenium run).
- `manual_device` tests not performed in an automated CI run.
- Tests belonging to a different execution environment (e.g., `staging_qa_write` tests during a production smoke run).
- Tests that have not been triggered.

### 4.2 Six Mutually Exclusive Test Outcomes
Every test case counted in $N_{\text{scheduled}}$ MUST resolve to **exactly one** outcome:

- `passed` — Executed cleanly and passed on the first attempt.
- `failed_app` — Executed cleanly and failed due to an application, scientific, UI, API, or security defect.
- `failed_infra` — Failed due to runner, network, browser-driver, or third-party CDN infrastructure error (not an application defect).
- `blocked` — Scheduled for the run, but could not execute because a prerequisite gate, environment dependency, or upstream step failed.
- `skipped` — Scheduled for the run, but intentionally or conditionally skipped during execution.
- `flaky` — Failed on the initial attempt and passed only after retry.

**Strict Non-Passing Rule:** `blocked`, `skipped`, `flaky`, and `failed_infra` tests are **NEVER** counted in the numerator of `passed`.

### 4.3 Infrastructure Failure Gate
- If `failed_infra > 0`:
  - Run verdict = **`INCONCLUSIVE / INFRA_FAIL`** (NEVER approved).
  - Infrastructure failures are reported separately from `failed_app` so engineering investigates runner/CDN stability rather than misattributing them to application defects.
  - Requires re-run; does **NOT** trigger automatic production rollback.

### 4.4 Exact Percentage Formulas & Flaky-Rate Rule
Let:
$$N_{\text{scheduled}} = \text{passed} + \text{failed\_app} + \text{failed\_infra} + \text{blocked} + \text{skipped} + \text{flaky}$$

1. **Overall Pass Percentage:**
   $$\text{OverallPass\%} = \frac{\text{passed}}{N_{\text{scheduled}}} \times 100$$
   - **Approval Gate:** **FAIL** if $\text{OverallPass\%} < 95.0\%$ (or if $N_{\text{scheduled}} = 0$).

2. **Critical Failure Percentage:**
   Let $C_{\text{total}}$ be the total number of scheduled `Critical` tests in the current run. Every scheduled `Critical` test that does not achieve first-attempt `passed` — specifically `failed_app`, `blocked`, `skipped`, `flaky`, or `failed_infra` — counts as a Critical non-pass:
   $$C_{\text{nonpass}} = C_{\text{failed\_app}} + C_{\text{blocked}} + C_{\text{skipped}} + C_{\text{flaky}} + C_{\text{failed\_infra}}$$
   $$\text{CriticalFail\%} = \frac{C_{\text{nonpass}}}{C_{\text{total}}} \times 100$$
   - **Approval Gate:** **FAIL** if $\text{CriticalFail\%} > 5.0\%$ (or if $C_{\text{total}} = 0$).

3. **Mandatory Flaky-Rate Rule:**
   $$\text{flaky\_rate} = \frac{\text{flaky}}{N_{\text{scheduled}}} \times 100$$
   - Every test passing only on retry MUST be recorded as `flaky` (never silently converted to `passed`) in JSON, XLSX, HTML, and `$GITHUB_STEP_SUMMARY`.
   - **Warning & Mandatory Triage Gate:** If $\text{flaky\_rate} > 2.0\%$, emit an explicit **FLAKY RATE WARNING** and require **mandatory triage before approval**.
   - **No Automatic Production Rollback:** Flaky tests or infrastructure failures must **never** trigger automatic production rollback; rollback requires confirmed deployment, live-verification, or application failure.

### 4.5 Zero-Tolerance Hard-Fail Overrides
Even if $\text{OverallPass\%} \ge 95.0\%$ AND $\text{CriticalFail\%} \le 5.0\%$, **ANY single confirmed failure** (`failed_app`) in any of the following categories causes an **immediate, non-overridable FAIL**:

1. **Secret leakage** (exposed API keys, `service_role`, private keys, or credentials in bundle, repo, or logs).
2. **Authentication bypass** (unauthenticated access to protected dashboard or API routes).
3. **Cross-user data exposure** (User B reading/modifying/downloading User A records or sessions).
4. **RLS or Storage isolation failure** (PostgreSQL RLS or private Storage bucket policy breach).
5. **Data corruption** (corrupted PDB/mutation history records or silently dropped molecular data).
6. **Deployment failure** (web build or GitHub Pages deployment failure).
7. **Live-site verification failure** (`BASE_URL` unreachable, HTTP != 200, or broken/404 bundle assets).
8. **Missing mandatory test evidence** (missing HTML report, XLSX report, JSON results, execution/console logs, or failure screenshots).

### 4.6 Concrete Numerical Examples

1. **Example A — Successful Run (Live Production Smoke, 40 Scheduled Tests, 20 Critical):**
   - Scheduled: $N_{\text{scheduled}} = 40$ (other inventory cases are `ci_offline`/`staging`/`manual`/`Planned` and excluded from $N_{\text{scheduled}}$).
   - Outcomes: `passed = 39`, `failed_app = 1` (Medium severity), `failed_infra = 0`, `blocked = 0`, `skipped = 0`, `flaky = 0`; zero-tolerance failures = `0`.
   - $\text{OverallPass\%} = 39 / 40 \times 100 = 97.5\% \ge 95.0\%$ (PASS).
   - $\text{CriticalFail\%} = 0 / 20 \times 100 = 0.0\% \le 5.0\%$ (PASS).
   - $\text{flaky\_rate} = 0 / 40 \times 100 = 0.0\% \le 2.0\%$ (PASS).
   - **Verdict: APPROVED.**

2. **Example B — Infrastructure Failure (Runner / CDN Outage, 40 Scheduled Tests, 20 Critical):**
   - Outcomes: `passed = 39`, `failed_app = 0`, `failed_infra = 1` (`3Dmol.org` CDN HTTP 503), `blocked = 0`, `skipped = 0`, `flaky = 0`.
   - Even though $\text{OverallPass\%} = 39 / 40 \times 100 = 97.5\% \ge 95.0\%$, because `failed_infra = 1 > 0`:
   - **Verdict: `INCONCLUSIVE / INFRA_FAIL`** (NOT approved; requires re-run; does **NOT** trigger automatic production rollback).

3. **Example C — Retry-Success / Flaky Run (40 Scheduled Tests, 20 Critical):**
   - Outcomes: `passed = 38`, `failed_app = 0`, `failed_infra = 0`, `blocked = 0`, `skipped = 0`, `flaky = 2` (1 Critical test + 1 High test failed attempt 1 and passed on retry).
   - $\text{OverallPass\%} = 38 / 40 \times 100 = 95.0\% \ge 95.0\%$ (passes overall threshold because `flaky` is NOT counted as `passed`).
   - $\text{CriticalFail\%} = 1 / 20 \times 100 = 5.0\% \le 5.0\%$ (at boundary).
   - $\text{flaky\_rate} = 2 / 40 \times 100 = 5.0\% > 2.0\%$ → **FLAKY RATE WARNING + MANDATORY TRIAGE BEFORE APPROVAL** (no automatic production rollback).

4. **Example D — Blocked or Skipped Critical Tests (40 Scheduled Tests, 20 Critical):**
   - Outcomes: `passed = 38`, `failed_app = 0`, `failed_infra = 0`, `blocked = 1` (Critical), `skipped = 1` (Critical), `flaky = 0`.
   - $\text{OverallPass\%} = 38 / 40 \times 100 = 95.0\%$ (passes overall threshold).
   - Critical non-pass count: $C_{\text{nonpass}} = 0 + 1 + 1 + 0 + 0 = 2$.
   - $\text{CriticalFail\%} = 2 / 20 \times 100 = 10.0\% > 5.0\%$ → **Verdict: FAIL** (blocked/skipped Critical tests cannot hide behind overall pass rate).

---

## 5. Git History Safety & Non-Destructive Reconciliation Plan

- Local workspace (`BioAnalyzer-Expo-SDK58`): unborn `master` branch (`No commits yet`), Expo SDK 58 files untracked.
- Remote `origin` (`https://github.com/Harshav-info/Bio-analyzer-app.git`): `origin/main` contains 3 legacy Streamlit commits (`88972d1`, `d0ff474`, `a442280`).
- **Safe Reconciliation (requires explicit approval before execution):**
  1. Archive legacy remote `main`: `git fetch origin && git branch archive/streamlit-legacy origin/main && git push origin archive/streamlit-legacy`.
  2. Create `main` on top of `origin/main` (`git checkout -b main origin/main`), replace root working tree with Expo SDK 58 in a normal forward commit, and push with standard `git push origin main` (zero `--force`, zero deleted branches, zero lost history).
