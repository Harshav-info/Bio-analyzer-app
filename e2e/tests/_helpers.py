"""Shared read-only assertion helpers for approved live_prod_readonly Selenium tests."""

from __future__ import annotations

from typing import Iterable
from selenium.webdriver.remote.webdriver import WebDriver

from e2e.framework.driver import collect_browser_console_logs


def get_severe_console_errors(
    driver: WebDriver,
    secrets: Iterable[str] = (),
) -> list[dict]:
    """Return SEVERE Chromium browser console log entries (secrets redacted)."""
    entries = collect_browser_console_logs(driver, secrets=secrets)
    return [e for e in entries if str(e.get("level", "")).upper() == "SEVERE"]


def assert_zero_severe_console_errors(
    driver: WebDriver,
    secrets: Iterable[str] = (),
) -> None:
    """Assert that zero SEVERE browser console errors occurred."""
    severe = get_severe_console_errors(driver, secrets=secrets)
    assert len(severe) == 0, f"Unexpected SEVERE browser console errors: {severe}"


def get_performance_resource_urls(driver: WebDriver) -> list[str]:
    """Return all resource URLs observed via the Performance Resource Timing API."""
    urls = driver.execute_script(
        "return performance.getEntriesByType('resource').map(e => e.name || '');"
    )
    return [str(u) for u in (urls or [])]
