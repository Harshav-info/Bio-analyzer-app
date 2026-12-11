"""Core Selenium WebDriver framework infrastructure for BioAnalyzer."""

from .base_page import BasePage, by_testid
from .config import (
    DEFAULT_ALLOWED_HOSTS,
    ProductionSafetyError,
    TestConfig,
    UrlGuardError,
    validate_live_base_url,
)
from .driver import (
    capture_failure_screenshot,
    collect_browser_console_logs,
    create_chrome_driver,
    quit_driver,
)
from .logging_utils import SecretRedactingFilter, configure_test_logger, redact_secrets

__all__ = [
    "BasePage",
    "DEFAULT_ALLOWED_HOSTS",
    "ProductionSafetyError",
    "SecretRedactingFilter",
    "TestConfig",
    "UrlGuardError",
    "by_testid",
    "capture_failure_screenshot",
    "collect_browser_console_logs",
    "configure_test_logger",
    "create_chrome_driver",
    "quit_driver",
    "redact_secrets",
    "validate_live_base_url",
]
