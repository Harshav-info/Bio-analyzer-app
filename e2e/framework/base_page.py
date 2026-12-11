"""Reusable BasePage with data-testid locators and explicit WebDriverWait helpers."""

from __future__ import annotations

import platform
from typing import Optional

from selenium.common.exceptions import TimeoutException
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.remote.webdriver import WebDriver
from selenium.webdriver.remote.webelement import WebElement
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

Locator = tuple[str, str]


def by_testid(test_id: str) -> Locator:
    """Build a CSS selector targeting React Native Web's rendered data-testid attribute."""
    if not test_id or not test_id.strip():
        raise ValueError("test_id must be a non-empty string.")
    if '"' in test_id or "'" in test_id:
        raise ValueError(f"test_id contains unsafe quote characters: {test_id!r}")
    return (By.CSS_SELECTOR, f'[data-testid="{test_id}"]')


class BasePage:
    """Base Page Object providing explicit-wait element interactions via data-testid."""

    STATIC_TEST_IDS: tuple[str, ...] = ()

    def __init__(self, driver: WebDriver, timeout: float = 15.0) -> None:
        self.driver = driver
        self.timeout = timeout

    def _wait(self, timeout: Optional[float] = None) -> WebDriverWait:
        return WebDriverWait(self.driver, self.timeout if timeout is None else timeout)

    def wait_present(self, test_id: str, timeout: Optional[float] = None) -> WebElement:
        return self._wait(timeout).until(EC.presence_of_element_located(by_testid(test_id)))

    def wait_visible(self, test_id: str, timeout: Optional[float] = None) -> WebElement:
        return self._wait(timeout).until(EC.visibility_of_element_located(by_testid(test_id)))

    def wait_clickable(self, test_id: str, timeout: Optional[float] = None) -> WebElement:
        return self._wait(timeout).until(EC.element_to_be_clickable(by_testid(test_id)))

    def wait_invisible(self, test_id: str, timeout: Optional[float] = None) -> bool:
        return bool(
            self._wait(timeout).until(EC.invisibility_of_element_located(by_testid(test_id)))
        )

    def is_visible(self, test_id: str, timeout: float = 2.0) -> bool:
        try:
            self.wait_visible(test_id, timeout=timeout)
            return True
        except TimeoutException:
            return False

    def scroll_into_view(self, element: WebElement) -> None:
        self.driver.execute_script(
            "arguments[0].scrollIntoView({block: 'center', inline: 'center'});",
            element,
        )

    def click_testid(self, test_id: str, timeout: Optional[float] = None) -> WebElement:
        el = self.wait_clickable(test_id, timeout=timeout)
        self.scroll_into_view(el)
        el.click()
        return el

    def clear_and_type_testid(
        self,
        test_id: str,
        text: str,
        *,
        clear_first: bool = True,
        timeout: Optional[float] = None,
    ) -> WebElement:
        """Type into a React Native Web input/textarea with controlled-state safe clearing."""
        el = self.wait_visible(test_id, timeout=timeout)
        self.scroll_into_view(el)
        el.click()
        if clear_first:
            select_all_mod = Keys.COMMAND if platform.system() == "Darwin" else Keys.CONTROL
            el.send_keys(select_all_mod, "a")
            el.send_keys(Keys.BACKSPACE)
        if text:
            el.send_keys(text)
        return el

    def get_text_testid(self, test_id: str, timeout: Optional[float] = None) -> str:
        return self.wait_visible(test_id, timeout=timeout).text

    def wait_text_changes(
        self,
        test_id: str,
        previous_text: str,
        timeout: Optional[float] = None,
    ) -> str:
        """Explicitly wait until an already-visible data-testid element's text changes."""
        def _changed(driver: WebDriver) -> Optional[str]:
            el = driver.find_element(*by_testid(test_id))
            current = el.text
            return current if current != previous_text else None

        return self._wait(timeout).until(_changed)

    def get_attribute_testid(
        self,
        test_id: str,
        attribute: str,
        timeout: Optional[float] = None,
    ) -> Optional[str]:
        return self.wait_present(test_id, timeout=timeout).get_attribute(attribute)

    def wait_for_document_ready(self, timeout: Optional[float] = None) -> None:
        self._wait(timeout).until(
            lambda d: d.execute_script("return document.readyState") == "complete"
        )
