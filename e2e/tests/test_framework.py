"""Framework-level validation tests for Phase 7B.3 (offline, no live site calls).

Covers:
- Missing BASE_URL rejection
- HTTP and non-HTTPS URL rejection
- Localhost / loopback / private IP / local dev port rejection
- Unapproved host rejection
- Approved HTTPS URL acceptance
- Production safety guards (staging_qa_write & service-role key rejection)
- Credential redaction in strings, logger streams, and log files
- Real headless Chrome setup, screenshot capture, console log collection, and teardown
- Page Object Model selector verification against actual frontend source & live DOM
"""

from __future__ import annotations

import logging
import os
import re
from pathlib import Path
from urllib.parse import quote

import pytest
from selenium.common.exceptions import WebDriverException

from e2e.framework.base_page import BasePage, by_testid
from e2e.framework.config import (
    EXCLUDED_STAGING_WRITE_TEST_IDS,
    ProductionSafetyError,
    TestConfig,
    UrlGuardError,
    validate_live_base_url,
)
from e2e.framework.driver import (
    capture_failure_screenshot,
    collect_browser_console_logs,
    create_chrome_driver,
    quit_driver,
)
from e2e.framework.logging_utils import REDACTED, configure_test_logger, redact_secrets
from e2e.pages import (
    ALL_PAGE_CLASSES,
    AuthPage,
    FastaParserPage,
    GCContentPage,
    HelixBotDrawer,
    LigandDockingPage,
    MotifFinderPage,
    MutantViewerPage,
    NavigationPage,
    PDBViewerPage,
    PhylogeneticTreePage,
)

REPO_ROOT = Path(__file__).resolve().parents[2]


def _resolve_frontend_root() -> Path:
    override = (os.environ.get("BIOANALYZER_FRONTEND_DIR") or "").strip()
    if override:
        return Path(override).resolve()
    expo_dir = REPO_ROOT / "expo"
    if (expo_dir / "App.tsx").is_file():
        return expo_dir
    return REPO_ROOT


FRONTEND_ROOT = _resolve_frontend_root()


@pytest.mark.framework
class TestLiveUrlGuard:
    @pytest.mark.parametrize("bad_url", [None, "", "   ", "\t\n"])
    def test_missing_base_url_rejected(self, bad_url):
        with pytest.raises(UrlGuardError, match="BASE_URL is required"):
            validate_live_base_url(bad_url)

    @pytest.mark.parametrize(
        "bad_url",
        [
            "http://harshav-info.github.io/Bio-analyzer-app/",
            "ftp://harshav-info.github.io/Bio-analyzer-app/",
            "file:///C:/Users/index.html",
            "javascript:alert(1)",
            "harshav-info.github.io/Bio-analyzer-app/",
        ],
    )
    def test_non_https_url_rejected(self, bad_url):
        with pytest.raises(UrlGuardError, match="must use HTTPS"):
            validate_live_base_url(bad_url)

    @pytest.mark.parametrize(
        "bad_url",
        [
            "https://localhost/",
            "https://localhost:8081/",
            "https://127.0.0.1/",
            "https://127.0.0.1:19006/",
            "https://0.0.0.0/",
            "https://[::1]/",
            "https://sub.localhost/",
            "https://bioanalyzer.local/",
            "https://192.168.1.50/",
            "https://10.0.2.2/",
            "https://host.docker.internal/",
            "https://harshav-info.github.io:8081/Bio-analyzer-app/",
        ],
    )
    def test_localhost_and_private_targets_rejected(self, bad_url):
        with pytest.raises(UrlGuardError):
            validate_live_base_url(bad_url)

    @pytest.mark.parametrize(
        "bad_url",
        [
            "https://example.com/Bio-analyzer-app/",
            "https://evil-harshav-info.github.io/Bio-analyzer-app/",
            "https://harshav-info.github.io.evil.com/",
            "https://user:secret@harshav-info.github.io/Bio-analyzer-app/",
        ],
    )
    def test_unapproved_host_or_embedded_creds_rejected(self, bad_url):
        with pytest.raises(UrlGuardError):
            validate_live_base_url(bad_url)

    def test_localhost_cannot_be_smuggled_into_allowlist(self):
        with pytest.raises(UrlGuardError, match="forbidden local"):
            validate_live_base_url("https://localhost/", allowed_hosts=["localhost"])

    def test_approved_https_url_accepted_and_normalized(self):
        result = validate_live_base_url(
            "https://harshav-info.github.io/Bio-analyzer-app"
        )
        assert result == "https://harshav-info.github.io/Bio-analyzer-app/"

    def test_from_env_accepts_approved_https_and_custom_allowlist(self):
        cfg = TestConfig.from_env(
            {
                "BASE_URL": "https://bioanalyzer.example.org/app",
                "BIOANALYZER_ALLOWED_HOSTS": "bioanalyzer.example.org",
                "QA_EMAIL": "qa@example.org",
                "QA_PASSWORD": "SuperSecretPassword!99",
                "E2E_HEADLESS": "true",
            }
        )
        assert cfg.base_url == "https://bioanalyzer.example.org/app/"
        assert cfg.execution_mode == "live_prod_readonly"
        assert cfg.has_qa_credentials is True
        # Password must never appear in repr(cfg)
        assert "SuperSecretPassword!99" not in repr(cfg)

    def test_production_safety_rejects_write_mode_and_service_role_key(self):
        with pytest.raises(ProductionSafetyError, match="live_prod_readonly"):
            TestConfig.from_env(
                {
                    "BASE_URL": "https://harshav-info.github.io/Bio-analyzer-app/",
                    "E2E_EXECUTION_MODE": "staging_qa_write",
                }
            )
        with pytest.raises(ProductionSafetyError, match="service-role"):
            TestConfig.from_env(
                {
                    "BASE_URL": "https://harshav-info.github.io/Bio-analyzer-app/",
                    "SUPABASE_SERVICE_ROLE_KEY": "sb_secret_dummy_value_12345678",
                }
            )
        assert EXCLUDED_STAGING_WRITE_TEST_IDS == {
            "BA-MV-015",
            "BA-DK-020",
            "BA-AUTH-003",
        }


@pytest.mark.framework
class TestCredentialRedaction:
    def test_redact_secrets_scrubs_passwords_tokens_and_keys(self):
        pw = "QaPass!2026#XyZ"
        fake_jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3OCJ9.abcdefghijklmno"
        sample = (
            f"Login failed with password={pw}, Authorization: Bearer tok_abc123456789, "
            f"jwt={fake_jwt}, key=sb_secret_1234567890ab, groq=gsk_abcdefghijkl"
        )
        cleaned = redact_secrets(sample, secrets=[pw])
        assert pw not in cleaned
        assert fake_jwt not in cleaned
        assert "tok_abc123456789" not in cleaned
        assert "sb_secret_1234567890ab" not in cleaned
        assert "gsk_abcdefghijkl" not in cleaned
        assert REDACTED in cleaned

    def test_structured_logger_redacts_secrets_in_file(self, tmp_path: Path):
        pw = "TopSecretQA#42"
        log_file = tmp_path / "e2e.log"
        logger = configure_test_logger(
            name="bioanalyzer.e2e.test_redaction",
            log_file=log_file,
            secrets=[pw],
            level=logging.INFO,
        )
        logger.info("Attempted login with password=%s and Bearer secretTok987654", pw)
        for h in list(logger.handlers):
            h.flush()
            h.close()
            logger.removeHandler(h)

        content = log_file.read_text(encoding="utf-8")
        assert pw not in content
        assert "secretTok987654" not in content
        assert REDACTED in content


@pytest.mark.framework
class TestPOMSelectorIntegrity:
    def test_all_static_pom_selectors_exist_in_frontend_source(self):
        frontend_sources = "\n".join(
            (FRONTEND_ROOT / rel).read_text(encoding="utf-8")
            for rel in ("App.tsx", "src/auth/AuthScreen.tsx", "src/auth/SignOutButton.tsx")
        )
        missing: list[str] = []
        total_checked = 0
        for page_cls in ALL_PAGE_CLASSES:
            assert hasattr(page_cls, "STATIC_TEST_IDS"), f"{page_cls.__name__} missing STATIC_TEST_IDS"
            for test_id in page_cls.STATIC_TEST_IDS:
                total_checked += 1
                # Confirm locator builder accepts every selector
                by, selector = by_testid(test_id)
                assert selector == f'[data-testid="{test_id}"]'
                if f'"{test_id}"' not in frontend_sources and f"'{test_id}'" not in frontend_sources:
                    missing.append(f"{page_cls.__name__}.{test_id}")

        assert total_checked >= 160, f"Expected >= 160 POM static selectors, checked {total_checked}"
        assert not missing, f"POM selectors not found in frontend source: {missing}"

    def test_dynamic_pom_selector_helpers(self):
        assert AuthPage.mode_tab_id("login") == "auth-mode-login"
        assert AuthPage.mode_tab_id("signup") == "auth-mode-signup"
        assert HelixBotDrawer.message_id("assistant", 0) == "helixbot-message-assistant-0"
        assert FastaParserPage.view_tab_id("stats") == "fasta-view-stats"
        assert PDBViewerPage.style_chip_id("cartoon") == "pdb-style-cartoon"
        assert PDBViewerPage.color_chip_id("spectrum") == "pdb-color-spectrum"
        assert MotifFinderPage.preset_chip_id("TATA Box") == "motif-preset-tata-box"
        assert PhylogeneticTreePage.remove_entry_id("seq_1") == "phylo-remove-seq-1"
        assert MutantViewerPage.residue_chip_id("A", 46) == "mutant-residue-a-46"
        assert MutantViewerPage.residue_chip_id("", 12, "B") == "mutant-residue-none-12b"
        assert MutantViewerPage.target_aa_chip_id("TRP") == "mutant-target-aa-trp"
        assert MutantViewerPage.history_reopen_id("uuid-1") == "mutant-history-reopen-uuid-1"
        assert MutantViewerPage.history_delete_id("uuid-1") == "mutant-history-delete-uuid-1"
        assert LigandDockingPage.translate_step_id("X", "inc") == "docking-translate-x-inc"
        assert LigandDockingPage.rotate_step_id("z", "dec") == "docking-rotate-z-dec"
        assert LigandDockingPage.exhaustiveness_chip_id(8) == "docking-exhaustiveness-8"
        assert LigandDockingPage.nposes_chip_id(5) == "docking-nposes-5"
        assert LigandDockingPage.pose_load_drag_id(1) == "docking-pose-load-drag-1"
        assert LigandDockingPage.saved_pose_load_id("pose-1") == "docking-saved-pose-load-pose-1"

    def test_by_testid_rejects_empty_or_unsafe_quotes(self):
        with pytest.raises(ValueError):
            by_testid("")
        with pytest.raises(ValueError):
            by_testid('bad"id')


@pytest.mark.framework
class TestChromeLifecycleAndDOMResolution:
    def test_chrome_setup_dom_pom_resolution_artifacts_and_teardown(self, tmp_path: Path):
        html = """<!doctype html>
<html>
  <head><title>BioAnalyzer POM Fixture</title></head>
  <body>
    <div data-testid="nav-tab-bar">
      <button data-testid="nav-gc-content" onclick="document.getElementById('status').textContent='GC_OPEN'">GC</button>
    </div>
    <input data-testid="gc-sequence-input" value="" />
    <button data-testid="gc-analyze-button"
      onclick="document.getElementById('res').textContent='GC:' + document.querySelector('[data-testid=gc-sequence-input]').value">
      Analyze
    </button>
    <div id="res" data-testid="gc-result"></div>
    <div id="status" data-testid="gc-status"></div>
    <script>console.warn('fixture-console-check password=SecretLeak99');</script>
  </body>
</html>"""
        driver = create_chrome_driver(headless=True, window_width=1280, window_height=800)
        try:
            driver.get("data:text/html;charset=utf-8," + quote(html))

            nav = NavigationPage(driver, timeout=10.0)
            nav.wait_for_document_ready()
            nav.wait_for_dashboard()
            nav.open_primary_tab(NavigationPage.NAV_GC_CONTENT)

            gc = GCContentPage(driver, timeout=10.0)
            result_text = gc.analyze("ATGCGGCC")
            assert result_text == "GC:ATGCGGCC"

            # Verify failure screenshot helper writes a real PNG
            shot = capture_failure_screenshot(driver, tmp_path / "screenshots", "framework_smoke")
            assert shot is not None and shot.exists() and shot.stat().st_size > 0

            # Verify console log collection + secret redaction
            logs = collect_browser_console_logs(
                driver,
                output_dir=tmp_path / "logs",
                test_name="framework_smoke",
                secrets=["SecretLeak99"],
            )
            for entry in logs:
                assert "SecretLeak99" not in entry["message"]
        finally:
            quit_driver(driver)

        # Confirm clean teardown: ChromeDriver service process has exited
        assert driver.service.process is None or driver.service.process.poll() is not None
