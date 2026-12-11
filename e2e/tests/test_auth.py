"""Approved live_prod_readonly Authentication & Session Selenium tests.

Inventory cases covered (9):
- BA-AUTH-001 (no_auth)
- BA-AUTH-002 (requires_qa_auth)
- BA-AUTH-004 (no_auth)
- BA-AUTH-005 (no_auth)
- BA-AUTH-006 (no_auth)
- BA-AUTH-007 (requires_qa_auth)
- BA-AUTH-008 (requires_qa_auth)
- BA-AUTH-009 (requires_qa_auth)
- BA-AUTH-010 (requires_qa_auth)

Excluded by production safety policy:
- BA-AUTH-003 (staging_qa_write)
- BA-AUTH-011 (Frontend Unit/Scientific Node test, not Selenium)
"""

from __future__ import annotations

import time

import pytest
from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.remote.webdriver import WebDriver

from e2e.framework.config import TestConfig
from e2e.pages import AuthPage, NavigationPage
from e2e.tests._helpers import (
    assert_zero_severe_console_errors,
    get_performance_resource_urls,
)


@pytest.mark.live_prod_readonly
@pytest.mark.no_auth
@pytest.mark.case_id("BA-AUTH-001")
def test_ba_auth_001_unauthenticated_visitor_gated_to_auth_screen(
    driver: WebDriver,
    test_config: TestConfig,
) -> None:
    """BA-AUTH-001: Unauthenticated visitor on BASE_URL is gated to AuthScreen; dashboard inaccessible."""
    driver.get(test_config.base_url)
    auth = AuthPage(driver, timeout=test_config.explicit_wait_seconds)
    auth.wait_for_document_ready()
    auth.wait_for_auth_screen()

    assert not auth.is_visible(AuthPage.SIGN_OUT_BUTTON, timeout=1.5)
    assert not auth.is_visible(NavigationPage.TAB_BAR, timeout=1.5)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-AUTH-002")
def test_ba_auth_002_qa_login_unlocks_dashboard(
    driver: WebDriver,
    test_config: TestConfig,
    qa_credentials: tuple[str, str],
) -> None:
    """BA-AUTH-002: Dedicated QA account logs into BASE_URL and unlocks dashboard within 5,000 ms."""
    email, password = qa_credentials
    driver.get(test_config.base_url)
    auth = AuthPage(driver, timeout=test_config.explicit_wait_seconds)
    auth.wait_for_auth_screen()

    auth.enter_credentials(email, password)
    t0 = time.perf_counter()
    auth.submit()
    auth.wait_visible(AuthPage.SIGN_OUT_BUTTON, timeout=5.0)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    assert elapsed_ms <= 5000.0, f"Login unlock took {elapsed_ms:.1f} ms (> 5000 ms)"

    nav = NavigationPage(driver, timeout=test_config.explicit_wait_seconds)
    nav.wait_for_dashboard()
    for tab_id in NavigationPage.PRIMARY_TOOL_TABS:
        assert nav.wait_present(tab_id) is not None


@pytest.mark.live_prod_readonly
@pytest.mark.no_auth
@pytest.mark.case_id("BA-AUTH-004")
def test_ba_auth_004_client_validation_blocks_malformed_email_and_blank_password(
    driver: WebDriver,
    test_config: TestConfig,
) -> None:
    """BA-AUTH-004: Client-side validation rejects invalid email & blank password with 0 /auth/v1/token calls."""
    driver.get(test_config.base_url)
    auth = AuthPage(driver, timeout=test_config.explicit_wait_seconds)
    auth.wait_for_auth_screen()

    before_token = [u for u in get_performance_resource_urls(driver) if "/auth/v1/token" in u]

    auth.enter_credentials("not-an-email", "Secret123")
    auth.submit()
    assert "Please enter a valid email address." in auth.get_error_text()

    auth.enter_credentials("qa@example.com", "")
    auth.submit()
    assert "Please enter your password." in auth.get_error_text()

    after_token = [u for u in get_performance_resource_urls(driver) if "/auth/v1/token" in u]
    assert len(after_token) == len(before_token), "Unexpected /auth/v1/token request fired."


@pytest.mark.live_prod_readonly
@pytest.mark.no_auth
@pytest.mark.case_id("BA-AUTH-005")
def test_ba_auth_005_signup_mode_toggle_clears_error_and_validates_password(
    driver: WebDriver,
    test_config: TestConfig,
) -> None:
    """BA-AUTH-005: Signup toggle clears prior banner and validates >=6 char & confirmation match locally."""
    driver.get(test_config.base_url)
    auth = AuthPage(driver, timeout=test_config.explicit_wait_seconds)
    auth.wait_for_auth_screen()

    before_signup = [u for u in get_performance_resource_urls(driver) if "/auth/v1/signup" in u]

    # Trigger a client-side login error first
    auth.enter_credentials("not-an-email", "Secret123")
    auth.submit()
    assert auth.is_visible(AuthPage.ERROR_BANNER)

    # Switch to signup mode -> prior banner clears & confirm-password mounts
    auth.select_mode("signup")
    auth.wait_visible(AuthPage.CONFIRM_PASSWORD_INPUT)
    assert not auth.is_visible(AuthPage.ERROR_BANNER, timeout=1.0)

    # 5-char password rejected client-side
    auth.clear_and_type_testid(AuthPage.EMAIL_INPUT, "qa.signup.check@example.com")
    auth.clear_and_type_testid(AuthPage.PASSWORD_INPUT, "12345")
    auth.clear_and_type_testid(AuthPage.CONFIRM_PASSWORD_INPUT, "12345")
    auth.submit()
    assert "at least 6 characters" in auth.get_error_text().lower()

    # Mismatched passwords rejected client-side
    auth.clear_and_type_testid(AuthPage.PASSWORD_INPUT, "Password1")
    auth.clear_and_type_testid(AuthPage.CONFIRM_PASSWORD_INPUT, "Password2")
    auth.submit()
    assert "Passwords do not match." in auth.get_error_text()

    after_signup = [u for u in get_performance_resource_urls(driver) if "/auth/v1/signup" in u]
    assert len(after_signup) == len(before_signup), "Unexpected /auth/v1/signup request fired."


@pytest.mark.live_prod_readonly
@pytest.mark.no_auth
@pytest.mark.case_id("BA-AUTH-006")
def test_ba_auth_006_password_visibility_toggle(
    driver: WebDriver,
    test_config: TestConfig,
) -> None:
    """BA-AUTH-006: Password visibility toggle switches input type password -> text -> password."""
    driver.get(test_config.base_url)
    auth = AuthPage(driver, timeout=test_config.explicit_wait_seconds)
    auth.wait_for_auth_screen()

    auth.clear_and_type_testid(AuthPage.PASSWORD_INPUT, "SamplePass123")
    assert auth.get_attribute_testid(AuthPage.PASSWORD_INPUT, "type") == "password"

    auth.toggle_password_visibility()
    assert auth.get_attribute_testid(AuthPage.PASSWORD_INPUT, "type") == "text"

    auth.toggle_password_visibility()
    assert auth.get_attribute_testid(AuthPage.PASSWORD_INPUT, "type") == "password"


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-AUTH-007")
def test_ba_auth_007_session_persists_across_browser_reload(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-AUTH-007: Authenticated session persists across driver.refresh() without returning to login."""
    driver, auth, nav = authenticated_session
    driver.refresh()
    nav.wait_for_document_ready()
    auth.wait_visible(AuthPage.SIGN_OUT_BUTTON)
    assert not auth.is_visible(AuthPage.EMAIL_INPUT, timeout=1.5)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-AUTH-008")
def test_ba_auth_008_signout_confirm_cancel_and_accept_clears_storage(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-AUTH-008: Sign-out Cancel keeps session; Accept clears sb-*-auth-token and stays logged out."""
    driver, auth, nav = authenticated_session

    # Dismiss confirm -> session stays active
    auth.sign_out(accept_confirm=False)
    assert auth.is_visible(AuthPage.SIGN_OUT_BUTTON)
    assert nav.is_visible(NavigationPage.TAB_BAR)

    # Accept confirm -> returns to AuthScreen and clears localStorage auth token
    auth.sign_out(accept_confirm=True)
    remaining_tokens = driver.execute_script(
        "return Object.keys(window.localStorage).filter(k => /^sb-.*-auth-token$/.test(k));"
    )
    assert remaining_tokens == [], f"Auth token remained in localStorage: {remaining_tokens}"

    # Reload stays logged out
    driver.refresh()
    auth.wait_for_auth_screen()
    assert not auth.is_visible(AuthPage.SIGN_OUT_BUTTON, timeout=1.5)


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-AUTH-009")
def test_ba_auth_009_double_click_login_submit_prevents_duplicate_race(
    driver: WebDriver,
    test_config: TestConfig,
    qa_credentials: tuple[str, str],
) -> None:
    """BA-AUTH-009: Rapid double-click on auth-submit disables button and completes single clean login."""
    email, password = qa_credentials
    driver.get(test_config.base_url)
    auth = AuthPage(driver, timeout=test_config.explicit_wait_seconds)
    auth.wait_for_auth_screen()
    auth.enter_credentials(email, password)

    before_token = [u for u in get_performance_resource_urls(driver) if "/auth/v1/token" in u]
    submit_btn = auth.wait_clickable(AuthPage.SUBMIT_BUTTON)
    ActionChains(driver).double_click(submit_btn).perform()

    auth.wait_visible(AuthPage.SIGN_OUT_BUTTON)
    assert not auth.is_visible(AuthPage.ERROR_BANNER, timeout=1.0)
    after_token = [u for u in get_performance_resource_urls(driver) if "/auth/v1/token" in u]
    assert len(after_token) - len(before_token) == 1, (
        f"Expected exactly 1 /auth/v1/token request on double-click, "
        f"observed {len(after_token) - len(before_token)}."
    )
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-AUTH-010")
def test_ba_auth_010_email_trims_whitespace_and_normalizes_uppercase(
    driver: WebDriver,
    test_config: TestConfig,
    qa_credentials: tuple[str, str],
) -> None:
    """BA-AUTH-010: Email input trims whitespace and normalizes uppercase before signInWithPassword."""
    email, password = qa_credentials
    driver.get(test_config.base_url)
    auth = AuthPage(driver, timeout=test_config.explicit_wait_seconds)
    auth.wait_for_auth_screen()

    auth.enter_credentials(f"  {email.upper()}  ", password)
    auth.submit()
    auth.wait_visible(AuthPage.SIGN_OUT_BUTTON, timeout=5.0)
