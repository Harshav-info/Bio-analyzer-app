"""Approved live_prod_readonly deployment smoke, subpath, palette, and HTTPS tests.

Inventory cases covered (4):
- BA-DEP-003
- BA-RESP-004
- BA-RESP-006
- BA-SEC-009
"""

from __future__ import annotations

import re
import threading
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin
from urllib.request import Request, urlopen

import pytest
from selenium.webdriver.remote.webdriver import WebDriver

from e2e.framework.config import TestConfig
from e2e.pages import AuthPage, NavigationPage
from e2e.tests._helpers import (
    assert_zero_severe_console_errors,
    get_performance_resource_urls,
    get_severe_console_errors,
)


def _http_get(url: str, timeout: float = 20.0) -> tuple[int, str, str]:
    req = Request(url, headers={"User-Agent": "BioAnalyzer-E2E-Smoke/1.0"})
    with urlopen(req, timeout=timeout) as resp:
        status = getattr(resp, "status", 200)
        content_type = resp.headers.get("Content-Type", "")
        body = resp.read().decode("utf-8", errors="replace")
        return status, content_type, body


@pytest.mark.live_prod_readonly
@pytest.mark.no_auth
@pytest.mark.case_id("BA-DEP-003")
def test_ba_dep_003_live_url_and_asset_bundle_http_200(test_config: TestConfig) -> None:
    """BA-DEP-003: Poll GET BASE_URL (max 120s) for HTTP 200 BioAnalyzer HTML and JS bundle HTTP 200."""
    deadline = time.monotonic() + 120.0
    wait_event = threading.Event()
    interval = 2.0
    last_error = "No response received"
    html = ""

    while True:
        try:
            status, _, body = _http_get(test_config.base_url)
            if status == 200 and "<title>BioAnalyzer</title>" in body:
                html = body
                break
            last_error = f"HTTP {status} (title match={('<title>BioAnalyzer</title>' in body)})"
        except (HTTPError, URLError, TimeoutError, OSError) as exc:
            last_error = f"{type(exc).__name__}: {exc}"

        remaining = deadline - time.monotonic()
        if remaining <= 0:
            pytest.fail(
                f"BASE_URL {test_config.base_url} did not return HTTP 200 BioAnalyzer HTML "
                f"within 120s (last error: {last_error})"
            )
        wait_event.wait(min(interval, remaining))
        interval = min(interval * 1.5, 5.0)

    scripts = re.findall(r'<script[^>]+src=["\']([^"\']+)["\']', html, flags=re.IGNORECASE)
    assert scripts, "No <script src=...> bundle reference found in live HTML."

    bundle_url = urljoin(test_config.base_url, scripts[0])
    assert bundle_url.startswith("https://"), f"Bundle URL is not HTTPS: {bundle_url}"
    js_status, js_ct, js_body = _http_get(bundle_url)
    assert js_status == 200, f"Expected HTTP 200 from JS bundle {bundle_url}, got {js_status}"
    assert "javascript" in js_ct.lower(), f"Unexpected JS Content-Type: {js_ct}"
    assert len(js_body) > 1000


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-RESP-004")
def test_ba_resp_004_browser_refresh_and_subpath_routing(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-RESP-004: Refresh and direct BASE_URL navigation return HTTP 200 SPA without GH Pages 404."""
    driver, auth, nav = authenticated_session
    driver.refresh()
    nav.wait_for_document_ready()
    nav.wait_for_dashboard()
    assert driver.title == "BioAnalyzer"
    root_len = driver.execute_script(
        "var r = document.getElementById('root'); return r ? r.innerHTML.length : 0;"
    )
    assert root_len > 0

    driver.get(test_config.base_url)
    nav.wait_for_document_ready()
    assert driver.title == "BioAnalyzer"
    assert "404" not in (driver.title or "")
    assert auth.is_visible(AuthPage.SIGN_OUT_BUTTON, timeout=test_config.explicit_wait_seconds)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.no_auth
@pytest.mark.case_id("BA-RESP-006")
def test_ba_resp_006_dark_theme_root_palette(
    driver: WebDriver,
    test_config: TestConfig,
) -> None:
    """BA-RESP-006: Root container renders BioAnalyzer dark theme background (#020b12 / rgb(2, 11, 18))."""
    driver.get(test_config.base_url)
    auth = AuthPage(driver, timeout=test_config.explicit_wait_seconds)
    auth.wait_for_document_ready()
    auth.wait_for_auth_screen()

    bg_colors = driver.execute_script(
        """
        const candidates = [document.body, document.getElementById('root'),
          document.querySelector('#root > div'), document.querySelector('#root > div > div')];
        return candidates.filter(Boolean).map(el => getComputedStyle(el).backgroundColor);
        """
    )
    assert "rgb(2, 11, 18)" in (bg_colors or []), (
        f"Expected dark theme rgb(2, 11, 18) in root background colors, got {bg_colors}"
    )


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-SEC-009")
def test_ba_sec_009_https_mixed_content_hygiene(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-SEC-009: Live HTTPS BASE_URL loads zero insecure http:// subresources or mixed-content warnings."""
    driver, _, _ = authenticated_session
    resource_urls = get_performance_resource_urls(driver)
    insecure = [u for u in resource_urls if u.lower().startswith("http://")]
    assert insecure == [], f"Insecure http:// subresources detected: {insecure}"

    severe = get_severe_console_errors(driver, test_config.secret_values())
    mixed = [e for e in severe if "mixed content" in str(e.get("message", "")).lower()]
    assert mixed == [], f"Mixed-content browser console warnings detected: {mixed}"
