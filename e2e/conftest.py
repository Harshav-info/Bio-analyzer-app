"""Pytest fixtures for BioAnalyzer Selenium E2E execution and failure diagnostics."""

from __future__ import annotations

import logging
import sys
from pathlib import Path
from typing import Generator

import pytest
from selenium.webdriver.remote.webdriver import WebDriver

# Ensure repository root is importable when pytest runs with `-c e2e/pytest.ini`
_REPO_ROOT = Path(__file__).resolve().parents[1]
if str(_REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(_REPO_ROOT))

from e2e.framework.config import TestConfig
from e2e.framework.driver import (
    capture_failure_screenshot,
    collect_and_save_browser_console_logs,
    create_chrome_driver,
    quit_driver,
)
from e2e.framework.logging_utils import configure_test_logger
from e2e.pages import AuthPage, NavigationPage
from e2e.reporting.models import validate_artifact_path
from e2e.reporting.plugin import (  # noqa: F401
    pytest_addoption,
    pytest_collection_modifyitems,
    pytest_configure,
    pytest_deselected,
    pytest_runtest_logreport,
    pytest_sessionfinish,
    pytest_sessionstart,
)


@pytest.hookimpl(hookwrapper=True, tryfirst=True)
def pytest_runtest_makereport(item: pytest.Item, call: pytest.CallInfo) -> Generator:
    """Attach phase outcome (setup/call/teardown) onto item for failure hooks."""
    outcome = yield
    rep = outcome.get_result()
    setattr(item, f"rep_{rep.when}", rep)


@pytest.fixture(scope="session")
def test_config() -> TestConfig:
    """Validated live_prod_readonly TestConfig from environment variables.

    Fails closed if BASE_URL is missing, non-HTTPS, localhost, or unapproved.
    """
    cfg = TestConfig.from_env()
    cfg.ensure_artifact_dirs()
    return cfg


@pytest.fixture(scope="session")
def e2e_logger(test_config: TestConfig) -> logging.Logger:
    """Session-scoped structured logger with automatic credential redaction."""
    return configure_test_logger(
        name="bioanalyzer.e2e",
        log_file=test_config.logs_dir / "e2e.log",
        secrets=test_config.secret_values(),
    )


def _managed_chrome_driver(
    request: pytest.FixtureRequest,
    test_config: TestConfig,
    e2e_logger: logging.Logger,
    *,
    download_dir: Path | None = None,
) -> Generator[WebDriver, None, None]:
    """Shared Chrome WebDriver lifecycle with failure screenshot & console-log evidence."""
    e2e_logger.info("Starting Chrome WebDriver for %s", request.node.name)
    web_driver = create_chrome_driver(
        headless=test_config.headless,
        window_width=test_config.window_width,
        window_height=test_config.window_height,
        page_load_timeout_seconds=test_config.page_load_timeout_seconds,
        download_dir=download_dir,
    )
    try:
        yield web_driver
    finally:
        try:
            rep_setup = getattr(request.node, "rep_setup", None)
            rep_call = getattr(request.node, "rep_call", None)
            failed = bool((rep_setup and rep_setup.failed) or (rep_call and rep_call.failed))
            if failed:
                existing_keys = {k for k, _ in request.node.user_properties}
                shot_path = None
                log_path = None
                if "artifact_screenshot" not in existing_keys:
                    shot_path = capture_failure_screenshot(
                        web_driver,
                        test_config.screenshots_dir,
                        request.node.name,
                        logger=e2e_logger,
                    )
                if "artifact_console_log" not in existing_keys:
                    _, log_path = collect_and_save_browser_console_logs(
                        web_driver,
                        output_dir=test_config.logs_dir,
                        test_name=request.node.name,
                        secrets=test_config.secret_values(),
                        logger=e2e_logger,
                    )
                if shot_path is not None:
                    rel_shot = validate_artifact_path(shot_path, test_config.reports_dir)
                    request.node.user_properties.append(("artifact_screenshot", rel_shot))
                if log_path is not None:
                    rel_log = validate_artifact_path(log_path, test_config.reports_dir)
                    request.node.user_properties.append(("artifact_console_log", rel_log))
        except Exception as exc:
            e2e_logger.warning(
                "Failure evidence capture failed for %s: %s", request.node.name, exc
            )
        finally:
            quit_driver(web_driver, logger=e2e_logger)
            e2e_logger.info("Closed Chrome WebDriver for %s", request.node.name)


@pytest.fixture(scope="function")
def driver(
    request: pytest.FixtureRequest,
    test_config: TestConfig,
    e2e_logger: logging.Logger,
) -> Generator[WebDriver, None, None]:
    """Function-scoped Chrome WebDriver with failure screenshot & console log capture."""
    yield from _managed_chrome_driver(request, test_config, e2e_logger)


@pytest.fixture(scope="function")
def download_driver(
    request: pytest.FixtureRequest,
    test_config: TestConfig,
    e2e_logger: logging.Logger,
    tmp_path: Path,
) -> Generator[tuple[WebDriver, Path], None, None]:
    """Download-enabled Chrome WebDriver sharing the exact same failure-evidence hooks."""
    download_dir = tmp_path / "downloads"
    for web_driver in _managed_chrome_driver(
        request, test_config, e2e_logger, download_dir=download_dir
    ):
        yield web_driver, download_dir


@pytest.fixture(scope="function")
def qa_credentials(test_config: TestConfig) -> tuple[str, str]:
    """Return configured QA credentials or skip cleanly if not provided."""
    if not test_config.has_qa_credentials:
        pytest.skip("QA_EMAIL and QA_PASSWORD are required for authenticated live tests.")
    assert test_config.qa_email is not None and test_config.qa_password is not None
    return test_config.qa_email, test_config.qa_password


@pytest.fixture(scope="function")
def authenticated_session(
    driver: WebDriver,
    test_config: TestConfig,
    qa_credentials: tuple[str, str],
) -> tuple[WebDriver, AuthPage, NavigationPage]:
    """Navigate to BASE_URL, sign in with the dedicated QA account, and verify dashboard."""
    email, password = qa_credentials
    driver.get(test_config.base_url)
    auth = AuthPage(driver, timeout=test_config.explicit_wait_seconds)
    auth.wait_for_document_ready()
    auth.login(email, password, wait_for_dashboard=True)
    nav = NavigationPage(driver, timeout=test_config.explicit_wait_seconds)
    nav.wait_for_dashboard()
    return driver, auth, nav
