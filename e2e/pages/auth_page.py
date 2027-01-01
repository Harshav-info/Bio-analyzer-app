"""Page Object Model for BioAnalyzer AuthScreen and SignOutButton."""

from __future__ import annotations

from typing import Literal, Optional

from selenium.webdriver.support import expected_conditions as EC

from e2e.framework.base_page import BasePage


class AuthPage(BasePage):
    """Encapsulates login, signup mode switching, validation banners, and sign-out."""

    MODE_LOGIN = "auth-mode-login"
    MODE_SIGNUP = "auth-mode-signup"
    EMAIL_INPUT = "auth-email"
    PASSWORD_INPUT = "auth-password"
    TOGGLE_PASSWORD = "auth-toggle-password"
    CONFIRM_PASSWORD_INPUT = "auth-confirm-password"
    SUBMIT_BUTTON = "auth-submit"
    SWITCH_MODE_LINK = "auth-switch-mode"
    ERROR_BANNER = "auth-error"
    INFO_BANNER = "auth-info"
    RESEND_BUTTON = "auth-resend"
    LOADING_VIEW = "auth-loading"
    SIGN_OUT_BUTTON = "header-signout"

    STATIC_TEST_IDS: tuple[str, ...] = (
        EMAIL_INPUT,
        PASSWORD_INPUT,
        TOGGLE_PASSWORD,
        CONFIRM_PASSWORD_INPUT,
        SUBMIT_BUTTON,
        SWITCH_MODE_LINK,
        ERROR_BANNER,
        INFO_BANNER,
        RESEND_BUTTON,
        LOADING_VIEW,
        SIGN_OUT_BUTTON,
    )

    @staticmethod
    def mode_tab_id(mode: Literal["login", "signup"]) -> str:
        return f"auth-mode-{mode}"

    def wait_for_auth_screen(self, timeout: Optional[float] = None) -> None:
        self.wait_visible(self.EMAIL_INPUT, timeout=timeout)
        self.wait_visible(self.PASSWORD_INPUT, timeout=timeout)
        self.wait_visible(self.SUBMIT_BUTTON, timeout=timeout)

    def select_mode(self, mode: Literal["login", "signup"]) -> None:
        self.click_testid(self.mode_tab_id(mode))

    def click_switch_mode_link(self) -> None:
        self.click_testid(self.SWITCH_MODE_LINK)

    def toggle_password_visibility(self) -> None:
        self.click_testid(self.TOGGLE_PASSWORD)

    def enter_credentials(self, email: str, password: str) -> None:
        self.clear_and_type_testid(self.EMAIL_INPUT, email)
        self.clear_and_type_testid(self.PASSWORD_INPUT, password)

    def submit(self) -> None:
        self.click_testid(self.SUBMIT_BUTTON)

    def login(self, email: str, password: str, *, wait_for_dashboard: bool = True) -> None:
        self.wait_for_auth_screen()
        self.enter_credentials(email, password)
        self.submit()
        if wait_for_dashboard:
            self.wait_visible("nav-tab-bar")

    def get_error_text(self) -> str:
        return self.get_text_testid(self.ERROR_BANNER)

    def sign_out(self, *, accept_confirm: bool = True) -> None:
        self.click_testid(self.SIGN_OUT_BUTTON)
        alert = self._wait().until(EC.alert_is_present())
        if accept_confirm:
            alert.accept()
            self.wait_for_auth_screen()
        else:
            alert.dismiss()
