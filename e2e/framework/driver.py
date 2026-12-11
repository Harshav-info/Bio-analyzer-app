"""Chrome WebDriver setup, clean teardown, screenshot capture, and console logs."""

from __future__ import annotations

import json
import logging
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Optional

from selenium import webdriver
from selenium.webdriver.chrome.options import Options as ChromeOptions
from selenium.webdriver.remote.webdriver import WebDriver

from .logging_utils import redact_secrets

_FILENAME_SAFE_RE = re.compile(r"[^A-Za-z0-9_.-]+")


def build_chrome_options(
    *,
    headless: bool = True,
    window_width: int = 1440,
    window_height: int = 900,
    download_dir: Optional[Path] = None,
) -> ChromeOptions:
    """Create standardized ChromeOptions for deterministic CI and local E2E runs."""
    options = ChromeOptions()
    if headless:
        options.add_argument("--headless=new")
    options.add_argument(f"--window-size={window_width},{window_height}")
    options.add_argument("--disable-gpu")
    options.add_argument("--no-sandbox")
    options.add_argument("--disable-dev-shm-usage")
    options.add_argument("--disable-extensions")
    options.add_argument("--disable-notifications")
    options.add_argument("--disable-popup-blocking")
    options.add_argument("--no-first-run")
    options.add_argument("--no-default-browser-check")
    options.add_experimental_option("excludeSwitches", ["enable-logging"])
    if download_dir is not None:
        download_dir.mkdir(parents=True, exist_ok=True)
        options.add_experimental_option(
            "prefs",
            {
                "download.default_directory": str(download_dir.resolve()),
                "download.prompt_for_download": False,
                "download.directory_upgrade": True,
                "safebrowsing.enabled": True,
            },
        )
    # Request Chromium browser console logs where supported
    options.set_capability("goog:loggingPrefs", {"browser": "ALL"})
    return options


def create_chrome_driver(
    *,
    headless: bool = True,
    window_width: int = 1440,
    window_height: int = 900,
    page_load_timeout_seconds: float = 30.0,
    download_dir: Optional[Path] = None,
) -> WebDriver:
    """Launch Chrome via Selenium 4 Selenium Manager with explicit-wait discipline."""
    options = build_chrome_options(
        headless=headless,
        window_width=window_width,
        window_height=window_height,
        download_dir=download_dir,
    )
    driver = webdriver.Chrome(options=options)
    # Enforce explicit waits only; never mix implicit and explicit waits
    driver.implicitly_wait(0)
    driver.set_page_load_timeout(page_load_timeout_seconds)
    return driver


def quit_driver(driver: Optional[WebDriver], logger: Optional[logging.Logger] = None) -> None:
    """Safely terminate a WebDriver session without masking test exceptions."""
    if driver is None:
        return
    try:
        driver.quit()
    except Exception as exc:
        if logger is not None:
            logger.warning("Driver teardown encountered error: %s", exc)


def _sanitize_artifact_name(name: str) -> str:
    cleaned = _FILENAME_SAFE_RE.sub("_", name.strip()).strip("_")
    return cleaned[:100] or "unnamed_test"


def capture_failure_screenshot(
    driver: WebDriver,
    output_dir: Path,
    test_name: str,
    logger: Optional[logging.Logger] = None,
) -> Optional[Path]:
    """Save a PNG screenshot on test failure and return its path."""
    try:
        output_dir.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        filename = f"{_sanitize_artifact_name(test_name)}_{stamp}.png"
        target = output_dir / filename
        saved = driver.save_screenshot(str(target))
        if saved and target.exists():
            if logger is not None:
                logger.info("Saved failure screenshot: %s", target)
            return target
    except Exception as exc:
        if logger is not None:
            logger.warning("Failed to capture screenshot for %s: %s", test_name, exc)
    return None


def collect_and_save_browser_console_logs(
    driver: WebDriver,
    *,
    output_dir: Optional[Path] = None,
    test_name: str = "session",
    secrets: Iterable[str] = (),
    logger: Optional[logging.Logger] = None,
) -> tuple[list[dict[str, Any]], Optional[Path]]:
    """Collect and redact Chromium browser console logs, optionally saving to JSON.

    Returns ``(sanitized_entries, saved_path_or_None)``.
    """
    raw_entries: list[dict[str, Any]] = []
    try:
        raw_entries = driver.get_log("browser")  # type: ignore[attr-defined]
    except Exception as exc:
        if logger is not None:
            logger.info("Browser console logs unavailable for %s: %s", test_name, exc)
        return [], None

    sanitized: list[dict[str, Any]] = []
    for entry in raw_entries:
        sanitized.append(
            {
                "timestamp": entry.get("timestamp"),
                "level": entry.get("level", "INFO"),
                "source": entry.get("source", ""),
                "message": redact_secrets(str(entry.get("message", "")), secrets),
            }
        )

    saved_path: Optional[Path] = None
    if output_dir is not None:
        try:
            output_dir.mkdir(parents=True, exist_ok=True)
            stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
            out_path = output_dir / f"{_sanitize_artifact_name(test_name)}_{stamp}.console.json"
            out_path.write_text(json.dumps(sanitized, indent=2), encoding="utf-8")
            saved_path = out_path
            if logger is not None:
                logger.info("Saved %d browser console log entries: %s", len(sanitized), out_path)
        except Exception as exc:
            if logger is not None:
                logger.warning("Failed writing browser console logs: %s", exc)

    return sanitized, saved_path


def collect_browser_console_logs(
    driver: WebDriver,
    *,
    output_dir: Optional[Path] = None,
    test_name: str = "session",
    secrets: Iterable[str] = (),
    logger: Optional[logging.Logger] = None,
) -> list[dict[str, Any]]:
    """Collect and redact Chromium browser console logs where supported.

    Backward-compatible wrapper returning only the sanitized entry list.
    """
    sanitized, _ = collect_and_save_browser_console_logs(
        driver,
        output_dir=output_dir,
        test_name=test_name,
        secrets=secrets,
        logger=logger,
    )
    return sanitized
