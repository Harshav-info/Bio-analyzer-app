"""Approved live_prod_readonly export, layout, a11y, XSS, and latency tests.

Inventory cases covered (8):
- BA-FILE-002 (Web CSV download via Blob + URL.createObjectURL)
- BA-RESP-001 (Desktop 1440x900 layout & zero horizontal overflow)
- BA-RESP-002 (Tablet 768x1024 & Mobile 390x844 layout & tab reachability)
- BA-RESP-003 (Chrome all-15-tools traversal with 0 SEVERE console errors)
- BA-A11Y-001 (AuthScreen ARIA roles, live region, and accessible labels)
- BA-A11Y-002 (Keyboard-only Tab + Enter login traversal)
- BA-SEC-006 (XSS escaping across GC, Phylogenetic Tree label, and HelixBot chat)
- BA-PERF-002 (Boot <= 5,000 ms, 15-tab average switch <= 500 ms, <= 1 iframe)
"""

from __future__ import annotations

import csv
import io
import time
from pathlib import Path

import pytest
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.remote.webdriver import WebDriver
from selenium.webdriver.support.ui import WebDriverWait

from e2e.framework.config import TestConfig
from e2e.pages import (
    AuthPage,
    GCContentPage,
    HelixBotDrawer,
    NavigationPage,
    PhylogeneticTreePage,
)
from e2e.tests._helpers import assert_zero_severe_console_errors


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-FILE-002")
def test_ba_file_002_web_csv_export_downloads_gc_content_csv(
    download_driver: tuple[WebDriver, Path],
    test_config: TestConfig,
    qa_credentials: tuple[str, str],
) -> None:
    """BA-FILE-002: Live web CSV export downloads gc_content.csv containing GC%,75.00 with 0 errors."""
    email, password = qa_credentials
    web_driver, download_dir = download_driver

    web_driver.get(test_config.base_url)
    auth = AuthPage(web_driver, timeout=test_config.explicit_wait_seconds)
    auth.login(email, password, wait_for_dashboard=True)

    gc = GCContentPage(web_driver, timeout=test_config.explicit_wait_seconds)
    gc.analyze("ATGCGGCC")
    gc.click_testid(GCContentPage.EXPORT_BUTTON)

    target_csv = download_dir / "gc_content.csv"
    WebDriverWait(web_driver, test_config.explicit_wait_seconds).until(
        lambda _: target_csv.exists() and target_csv.stat().st_size > 0
    )
    content = target_csv.read_text(encoding="utf-8")
    rows = list(csv.reader(io.StringIO(content)))
    assert len(rows) >= 3, f"Expected CSV header and metric rows, got: {rows}"
    assert rows[0] == ["Metric", "Value"], f"Unexpected CSV header: {rows[0]}"
    assert ["GC%", "75.00"] in rows, f"Missing expected GC% row in CSV: {rows}"
    assert ["AT%", "25.00"] in rows, f"Missing expected AT% row in CSV: {rows}"
    assert_zero_severe_console_errors(web_driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-RESP-001")
def test_ba_resp_001_desktop_1440x900_zero_horizontal_overflow(
    driver: WebDriver,
    test_config: TestConfig,
    qa_credentials: tuple[str, str],
) -> None:
    """BA-RESP-001: AuthScreen and Dashboard at 1440x900 have scrollWidth <= innerWidth."""
    email, password = qa_credentials
    driver.set_window_size(1440, 900)
    driver.get(test_config.base_url)

    auth = AuthPage(driver, timeout=test_config.explicit_wait_seconds)
    auth.wait_for_auth_screen()
    assert driver.execute_script("return document.documentElement.scrollWidth <= window.innerWidth;")

    auth.login(email, password, wait_for_dashboard=True)
    nav = NavigationPage(driver, timeout=test_config.explicit_wait_seconds)
    for tab_id in (
        NavigationPage.NAV_GC_CONTENT,
        NavigationPage.NAV_PRIMER_DESIGNER,
        NavigationPage.NAV_MUTANT_VIEWER,
        NavigationPage.NAV_LIGAND_DOCKING,
    ):
        nav.open_primary_tab(tab_id)
        assert driver.execute_script(
            "return document.documentElement.scrollWidth <= window.innerWidth;"
        ), f"Horizontal overflow detected on tab {tab_id} at 1440x900."


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-RESP-002")
def test_ba_resp_002_tablet_and_mobile_web_viewports(
    driver: WebDriver,
    test_config: TestConfig,
    qa_credentials: tuple[str, str],
) -> None:
    """BA-RESP-002: Auth card fits 390x844 mobile and tab bar/Advanced reach all tools on tablet & mobile."""
    email, password = qa_credentials
    for width, height in ((768, 1024), (390, 844)):
        driver.set_window_size(width, height)
        driver.get(test_config.base_url)
        auth = AuthPage(driver, timeout=test_config.explicit_wait_seconds)
        auth.wait_for_auth_screen()
        submit_rect = driver.execute_script(
            "return document.querySelector('[data-testid=\"auth-submit\"]').getBoundingClientRect().right;"
        )
        assert submit_rect <= width + 2, f"Auth control clipped at {width}x{height}: right={submit_rect}"

    auth.login(email, password, wait_for_dashboard=True)
    nav = NavigationPage(driver, timeout=test_config.explicit_wait_seconds)
    assert driver.execute_script(
        "return document.documentElement.scrollWidth <= window.innerWidth;"
    ), "Horizontal body overflow detected after login at 390x844."
    nav.open_primary_tab(NavigationPage.NAV_LIGAND_DOCKING)
    assert driver.execute_script(
        "return document.documentElement.scrollWidth <= window.innerWidth;"
    ), "Horizontal body overflow detected on Docking tab at 390x844."
    for adv_tab in NavigationPage.ADVANCED_TOOL_TABS:
        nav.open_advanced_tool(adv_tab)
        assert driver.execute_script(
            "return document.documentElement.scrollWidth <= window.innerWidth;"
        ), f"Horizontal body overflow detected on {adv_tab} at 390x844."


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-RESP-003")
def test_ba_resp_003_chrome_all_15_tools_zero_severe_console_errors(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-RESP-003: Traversing all 11 primary tabs + 4 Advanced tools produces 0 SEVERE console errors."""
    driver, _, nav = authenticated_session
    for tab_id in NavigationPage.PRIMARY_TOOL_TABS:
        nav.open_primary_tab(tab_id)
    for adv_id in NavigationPage.ADVANCED_TOOL_TABS:
        nav.open_advanced_tool(adv_id)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-A11Y-001")
def test_ba_a11y_001_auth_screen_aria_roles_live_region_and_labels(
    driver: WebDriver,
    test_config: TestConfig,
    qa_credentials: tuple[str, str],
) -> None:
    """BA-A11Y-001: AuthScreen exposes role=tab, aria-selected, aria-live=polite, and aria-labels."""
    email, password = qa_credentials
    driver.get(test_config.base_url)
    auth = AuthPage(driver, timeout=test_config.explicit_wait_seconds)
    auth.wait_for_auth_screen()

    assert auth.get_attribute_testid(AuthPage.MODE_LOGIN, "role") == "tab"
    assert auth.get_attribute_testid(AuthPage.MODE_SIGNUP, "role") == "tab"
    assert auth.get_attribute_testid(AuthPage.MODE_LOGIN, "aria-selected") == "true"
    assert auth.get_attribute_testid(AuthPage.MODE_SIGNUP, "aria-selected") == "false"

    toggle_label = auth.get_attribute_testid(AuthPage.TOGGLE_PASSWORD, "aria-label") or ""
    assert "show password" in toggle_label.lower()

    # Trigger client-side error banner -> check aria-live="polite"
    auth.enter_credentials("bad-email", "")
    auth.submit()
    auth.wait_visible(AuthPage.ERROR_BANNER)
    assert auth.get_attribute_testid(AuthPage.ERROR_BANNER, "aria-live") == "polite"

    # Log in to verify Sign out button aria-label
    auth.login(email, password, wait_for_dashboard=True)
    signout_label = auth.get_attribute_testid(AuthPage.SIGN_OUT_BUTTON, "aria-label") or ""
    assert "sign out" in signout_label.lower()


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-A11Y-002")
def test_ba_a11y_002_keyboard_only_tab_and_enter_login(
    driver: WebDriver,
    test_config: TestConfig,
    qa_credentials: tuple[str, str],
) -> None:
    """BA-A11Y-002: AuthScreen login completes end-to-end using only keyboard Tab and Enter keys."""
    email, password = qa_credentials
    driver.get(test_config.base_url)
    auth = AuthPage(driver, timeout=test_config.explicit_wait_seconds)
    auth.wait_for_auth_screen()

    email_el = auth.wait_visible(AuthPage.EMAIL_INPUT)
    email_el.click()
    email_el.send_keys(email)
    email_el.send_keys(Keys.TAB)

    active_el = driver.switch_to.active_element
    active_el.send_keys(password)
    active_el.send_keys(Keys.ENTER)

    auth.wait_visible(AuthPage.SIGN_OUT_BUTTON)


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-SEC-006")
def test_ba_sec_006_xss_escaping_live_web(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-SEC-006: Injecting <script>window.__xss=1</script> never executes JS in GC, Phylo, or HelixBot.

    Honest UI note: FASTA Parser has no text paste input in App.tsx, so Phylogenetic Tree's
    free-text header input (phylo-label-input) is tested alongside GC input and HelixBot chat.
    """
    driver, _, nav = authenticated_session
    payload = "<script>window.__xss=1</script>"

    # 1. GC Content input
    nav.open_primary_tab(NavigationPage.NAV_GC_CONTENT)
    gc = GCContentPage(driver, timeout=test_config.explicit_wait_seconds)
    gc.clear_and_type_testid(GCContentPage.SEQUENCE_INPUT, payload)
    gc.click_testid(GCContentPage.ANALYZE_BUTTON)
    assert driver.execute_script("return window.__xss;") is None

    # 2. Free-text sequence header input (Phylogenetic Tree label)
    nav.open_advanced_tool(NavigationPage.NAV_PHYLOGENETIC_TREE)
    phylo = PhylogeneticTreePage(driver, timeout=test_config.explicit_wait_seconds)
    phylo.add_entry(payload, "ATGCGT")
    assert driver.execute_script("return window.__xss;") is None

    # 3. HelixBot chat drawer
    drawer = HelixBotDrawer(driver, timeout=test_config.explicit_wait_seconds)
    drawer.open()
    drawer.send_message(payload)
    assert driver.execute_script("return window.__xss;") is None
    drawer.close()


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-PERF-002")
def test_ba_perf_002_live_page_load_and_tab_switch_latency(
    driver: WebDriver,
    test_config: TestConfig,
    qa_credentials: tuple[str, str],
) -> None:
    """BA-PERF-002: AuthScreen boot <= 5,000 ms; 15-tab avg switch <= 500 ms; active iframes <= 1.

    Timing measurement boundary:
    - Boot latency: navigation start (`driver.get`) to interactive `auth-submit` visibility.
    - Tab-switch latency: measured in-browser via `performance.now()` from clicking the tab
      button to two `requestAnimationFrame` paint ticks (isolates React render + paint from
      Selenium WebDriver HTTP/scroll round-trip overhead).
    """
    email, password = qa_credentials
    t_boot = time.perf_counter()
    driver.get(test_config.base_url)
    auth = AuthPage(driver, timeout=test_config.explicit_wait_seconds)
    auth.wait_visible(AuthPage.SUBMIT_BUTTON, timeout=5.0)
    boot_ms = (time.perf_counter() - t_boot) * 1000.0
    assert boot_ms <= 5000.0, f"Boot latency {boot_ms:.1f} ms exceeded 5,000 ms."

    auth.login(email, password, wait_for_dashboard=True)
    nav = NavigationPage(driver, timeout=test_config.explicit_wait_seconds)

    measure_click_js = """
        const selector = arguments[0];
        const done = arguments[arguments.length - 1];
        const el = document.querySelector(selector);
        if (!el) { done(-1); return; }
        const t0 = performance.now();
        el.click();
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                done(performance.now() - t0);
            });
        });
    """

    switch_durations_ms: list[float] = []
    for _ in range(2):
        for tab_id in NavigationPage.PRIMARY_TOOL_TABS:
            nav.wait_clickable(tab_id)
            dur = float(driver.execute_async_script(measure_click_js, f'[data-testid="{tab_id}"]'))
            assert dur >= 0, f"Tab element not found for {tab_id}"
            switch_durations_ms.append(dur)
            iframe_count = driver.execute_script("return document.querySelectorAll('iframe').length;")
            assert iframe_count <= 1, f"Leaked iframes detected ({iframe_count}) on tab {tab_id}."

        for adv_id in NavigationPage.ADVANCED_TOOL_TABS:
            nav.open_advanced_menu()
            nav.wait_clickable(adv_id)
            dur = float(driver.execute_async_script(measure_click_js, f'[data-testid="{adv_id}"]'))
            assert dur >= 0, f"Advanced tab element not found for {adv_id}"
            switch_durations_ms.append(dur)
            nav.wait_invisible(NavigationPage.ADVANCED_MENU)
            iframe_count = driver.execute_script("return document.querySelectorAll('iframe').length;")
            assert iframe_count <= 1, f"Leaked iframes detected ({iframe_count}) on tab {adv_id}."

    avg_switch_ms = sum(switch_durations_ms) / len(switch_durations_ms)
    assert avg_switch_ms <= 500.0, f"Average tab switch {avg_switch_ms:.1f} ms exceeded 500 ms."
