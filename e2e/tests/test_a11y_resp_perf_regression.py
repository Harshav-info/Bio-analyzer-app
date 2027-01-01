"""Approved live_prod_readonly Batch 5 Accessibility, Responsive, Performance & Regression Selenium tests.

Inventory cases covered (26, all requires_qa_auth):
Accessibility (6):
- BA-7G-A11Y-001 through BA-7G-A11Y-006

Responsive Design (5):
- BA-7G-RESP-001 through BA-7G-RESP-005

Performance Smoke (5):
- BA-7G-PERF-001 through BA-7G-PERF-005

Regression (10):
- BA-7G-REG-001 through BA-7G-REG-010
"""

from __future__ import annotations

import re
import time
from pathlib import Path

import pytest
from selenium.webdriver.remote.webdriver import WebDriver
from selenium.webdriver.support.ui import WebDriverWait

from e2e.framework.config import TestConfig
from e2e.pages import (
    AuthPage,
    GCContentPage,
    HelixBotDrawer,
    LigandDockingPage,
    MolecularWeightPage,
    MotifFinderPage,
    MutantViewerPage,
    NavigationPage,
    ORFFinderPage,
    PhylogeneticTreePage,
    PrimerDesignerPage,
    ProteinTranslationPage,
    RestrictionEnzymesPage,
    ReverseComplementPage,
    SequenceAlignmentPage,
)
from e2e.tests._helpers import (
    assert_zero_severe_console_errors,
    get_performance_resource_urls,
)


def _assert_no_horizontal_overflow(driver: WebDriver, label: str) -> None:
    metrics = driver.execute_script(
        "return {sw: document.documentElement.scrollWidth, iw: window.innerWidth};"
    )
    assert metrics["sw"] <= metrics["iw"] + 2, (
        f"Horizontal overflow at {label}: scrollWidth={metrics['sw']} > innerWidth={metrics['iw']}"
    )


def _assert_element_focusable(driver: WebDriver, element) -> None:
    driver.execute_script("arguments[0].focus();", element)
    is_focused = driver.execute_script("return document.activeElement === arguments[0];", element)
    assert is_focused, "Target input element did not accept keyboard focus."


# ---------------------------------------------------------------------------
# Accessibility Tests (6: BA-7G-A11Y-001 .. BA-7G-A11Y-006)
# ---------------------------------------------------------------------------


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-A11Y-001")
def test_ba_7g_a11y_001_document_metadata_viewport_zoom_and_favicon_link(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-A11Y-001: Document exposes non-empty title, zoom-friendly viewport meta, and valid icon link."""
    driver, _auth, nav = authenticated_session
    nav.wait_for_dashboard()

    meta = driver.execute_script(
        """
        const vp = document.querySelector('meta[name="viewport"]');
        const icon = document.querySelector('link[rel="icon"]');
        return {
          title: document.title || '',
          lang: document.documentElement.getAttribute('lang') || '',
          viewport: vp ? (vp.getAttribute('content') || '') : '',
          iconHref: icon ? (icon.getAttribute('href') || '') : '',
        };
        """
    )
    assert meta["title"].strip(), "Document title must be non-empty."
    assert meta["viewport"].strip(), "Viewport meta tag must be present."
    assert "user-scalable=no" not in meta["viewport"].lower(), (
        f"Viewport must not block pinch-zoom: {meta['viewport']}"
    )
    assert "favicon.svg" in meta["iconHref"], f"Expected favicon.svg icon link, got: {meta['iconHref']}"
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-A11Y-002")
def test_ba_7g_a11y_002_primary_tab_bar_accessible_labels_and_hit_targets(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-A11Y-002: All 11 primary navigation tabs have visible text labels and >=24px hit targets."""
    driver, _auth, nav = authenticated_session
    nav.wait_for_dashboard()

    primary_tabs = (
        NavigationPage.NAV_GC_CONTENT,
        NavigationPage.NAV_REVERSE_COMPLEMENT,
        NavigationPage.NAV_PROTEIN_TRANSLATION,
        NavigationPage.NAV_SEQUENCE_ALIGNMENT,
        NavigationPage.NAV_RESTRICTION_ENZYMES,
        NavigationPage.NAV_ORF_FINDER,
        NavigationPage.NAV_PRIMER_DESIGNER,
        NavigationPage.NAV_CODON_USAGE,
        NavigationPage.NAV_MOLECULAR_WEIGHT,
        NavigationPage.NAV_MUTANT_VIEWER,
        NavigationPage.NAV_LIGAND_DOCKING,
    )
    for tab_id in primary_tabs:
        el = nav.wait_present(tab_id)
        nav.scroll_into_view(el)
        info = driver.execute_script(
            """
            const el = arguments[0];
            const r = el.getBoundingClientRect();
            return {
              text: (el.innerText || el.getAttribute('aria-label') || '').trim(),
              w: r.width,
              h: r.height,
            };
            """,
            el,
        )
        assert info["text"], f"Tab {tab_id} missing accessible label."
        assert info["w"] >= 24 and info["h"] >= 24, f"Tab {tab_id} hit target too small: {info}"
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-A11Y-003")
def test_ba_7g_a11y_003_sequence_tool_inputs_placeholders_and_keyboard_focus(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-A11Y-003: Core sequence inputs provide non-empty placeholders and accept keyboard focus."""
    driver, _auth, nav = authenticated_session

    checks = (
        (NavigationPage.NAV_GC_CONTENT, (GCContentPage.SEQUENCE_INPUT,)),
        (NavigationPage.NAV_REVERSE_COMPLEMENT, (ReverseComplementPage.SEQUENCE_INPUT,)),
        (NavigationPage.NAV_SEQUENCE_ALIGNMENT, (SequenceAlignmentPage.SEQ1_INPUT, SequenceAlignmentPage.SEQ2_INPUT)),
        (NavigationPage.NAV_MOTIF_FINDER, (MotifFinderPage.SEQUENCE_INPUT, MotifFinderPage.PATTERN_INPUT)),
    )
    for nav_id, input_ids in checks:
        nav.open_and_assert_visible(nav_id, input_ids[0])
        for inp_id in input_ids:
            el = nav.wait_visible(inp_id)
            placeholder = (el.get_attribute("placeholder") or "").strip()
            assert placeholder, f"Input {inp_id} is missing a placeholder."
            _assert_element_focusable(driver, el)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-A11Y-004")
def test_ba_7g_a11y_004_advanced_dropdown_labels_hit_targets_and_close_control(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-A11Y-004: Advanced dropdown renders 4 labeled items with valid hit targets and clean close."""
    driver, _auth, nav = authenticated_session
    nav.wait_for_dashboard()
    nav.open_advanced_menu()

    advanced_items = (
        (NavigationPage.NAV_FASTA_PARSER, "FASTA Parser"),
        (NavigationPage.NAV_PDB_VIEWER, "3D PDB Viewer"),
        (NavigationPage.NAV_MOTIF_FINDER, "Motif Finder"),
        (NavigationPage.NAV_PHYLOGENETIC_TREE, "Phylogenetic Tree"),
    )
    for item_id, expected_label in advanced_items:
        el = nav.wait_visible(item_id)
        rect = driver.execute_script("return arguments[0].getBoundingClientRect();", el)
        assert expected_label in (el.text or ""), f"Dropdown item {item_id} missing label {expected_label}."
        assert rect["width"] >= 80 and rect["height"] >= 28, f"Dropdown item {item_id} too small: {rect}"

    nav.close_advanced_menu()
    assert not nav.is_visible(NavigationPage.ADVANCED_MENU, timeout=1.5)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-A11Y-005")
def test_ba_7g_a11y_005_helixbot_drawer_accessible_controls_and_focus_flow(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-A11Y-005: HelixBot drawer exposes labeled input, >=24px controls, and clean close."""
    driver, _auth, nav = authenticated_session
    nav.wait_for_dashboard()
    drawer = HelixBotDrawer(driver, timeout=test_config.explicit_wait_seconds)

    drawer.open()
    inp = drawer.wait_visible(HelixBotDrawer.INPUT)
    assert "Ask about your results" in (inp.get_attribute("placeholder") or "")
    _assert_element_focusable(driver, inp)

    for btn_id in (HelixBotDrawer.CLOSE_BUTTON, HelixBotDrawer.SEND_BUTTON):
        btn = drawer.wait_visible(btn_id)
        rect = driver.execute_script("return arguments[0].getBoundingClientRect();", btn)
        assert rect["width"] >= 24 and rect["height"] >= 24, f"Control {btn_id} too small: {rect}"

    drawer.close()
    assert not drawer.is_visible(HelixBotDrawer.DRAWER, timeout=1.5)
    nav.wait_visible(NavigationPage.TAB_BAR)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-A11Y-006")
def test_ba_7g_a11y_006_docking_and_phylo_controls_disabled_semantics_and_placeholders(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-A11Y-006: Docking disabled prepare gate, mode buttons, and Phylo inputs satisfy a11y semantics."""
    driver, _auth, nav = authenticated_session

    nav.open_and_assert_visible(NavigationPage.NAV_LIGAND_DOCKING, LigandDockingPage.PREPARE_BUTTON)
    prep = nav.wait_visible(LigandDockingPage.PREPARE_BUTTON)
    assert prep.get_attribute("aria-disabled") == "true" or prep.get_attribute("disabled") is not None

    for mode_id in (
        LigandDockingPage.BOX_MODE_REFERENCE,
        LigandDockingPage.BOX_MODE_CUSTOM,
        LigandDockingPage.BOX_MODE_RECEPTOR_CENTER,
    ):
        el = nav.wait_visible(mode_id)
        rect = driver.execute_script("return arguments[0].getBoundingClientRect();", el)
        assert (el.text or "").strip(), f"Docking mode button {mode_id} missing text."
        assert rect["height"] >= 24

    nav.open_and_assert_visible(NavigationPage.NAV_PHYLOGENETIC_TREE, PhylogeneticTreePage.LABEL_INPUT)
    for phylo_inp_id in (PhylogeneticTreePage.LABEL_INPUT, PhylogeneticTreePage.SEQUENCE_INPUT):
        el = nav.wait_visible(phylo_inp_id)
        assert (el.get_attribute("placeholder") or "").strip(), f"Missing placeholder on {phylo_inp_id}."
        _assert_element_focusable(driver, el)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


# ---------------------------------------------------------------------------
# Responsive Design Tests (5: BA-7G-RESP-001 .. BA-7G-RESP-005)
# ---------------------------------------------------------------------------


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-RESP-001")
def test_ba_7g_resp_001_full_hd_1920x1080_zero_horizontal_overflow(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-RESP-001: 1920x1080 desktop layout maintains zero horizontal overflow across core & docking tools."""
    driver, _auth, nav = authenticated_session
    original_size = driver.get_window_size()
    try:
        driver.set_window_size(1920, 1080)
        for nav_id, marker in (
            (NavigationPage.NAV_GC_CONTENT, GCContentPage.SEQUENCE_INPUT),
            (NavigationPage.NAV_SEQUENCE_ALIGNMENT, SequenceAlignmentPage.SEQ1_INPUT),
            (NavigationPage.NAV_LIGAND_DOCKING, LigandDockingPage.UPLOAD_PROTEIN_BUTTON),
        ):
            nav.open_and_assert_visible(nav_id, marker)
            _assert_no_horizontal_overflow(driver, f"1920x1080/{nav_id}")
    finally:
        driver.set_window_size(original_size["width"], original_size["height"])
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-RESP-002")
def test_ba_7g_resp_002_laptop_1280x720_zero_overflow_and_global_controls_visible(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-RESP-002: 1280x720 laptop viewport renders global controls with zero horizontal overflow."""
    driver, _auth, nav = authenticated_session
    original_size = driver.get_window_size()
    try:
        driver.set_window_size(1280, 720)
        nav.wait_for_dashboard()
        nav.wait_visible(NavigationPage.ADVANCED_BUTTON)
        nav.wait_visible(AuthPage.SIGN_OUT_BUTTON)
        nav.wait_visible(HelixBotDrawer.OPEN_BUTTON)
        _assert_no_horizontal_overflow(driver, "1280x720")
    finally:
        driver.set_window_size(original_size["width"], original_size["height"])
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-RESP-003")
def test_ba_7g_resp_003_tablet_landscape_1024x768_motif_finder_layout(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-RESP-003: 1024x768 tablet landscape renders Motif Finder inputs within viewport without overflow."""
    driver, _auth, nav = authenticated_session
    original_size = driver.get_window_size()
    try:
        driver.set_window_size(1024, 768)
        nav.open_and_assert_visible(NavigationPage.NAV_MOTIF_FINDER, MotifFinderPage.SEQUENCE_INPUT)
        nav.wait_visible(MotifFinderPage.PATTERN_INPUT)
        nav.wait_visible(MotifFinderPage.SEARCH_BUTTON)
        _assert_no_horizontal_overflow(driver, "1024x768/motif")
    finally:
        driver.set_window_size(original_size["width"], original_size["height"])
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-RESP-004")
def test_ba_7g_resp_004_mobile_portrait_375x667_zero_overflow_and_helixbot_fits(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-RESP-004: 375x667 compact mobile portrait keeps zero overflow and HelixBot drawer inside viewport."""
    driver, _auth, nav = authenticated_session
    original_size = driver.get_window_size()
    drawer = HelixBotDrawer(driver, timeout=test_config.explicit_wait_seconds)
    try:
        driver.set_window_size(375, 667)
        nav.open_and_assert_visible(NavigationPage.NAV_GC_CONTENT, GCContentPage.SEQUENCE_INPUT)
        _assert_no_horizontal_overflow(driver, "375x667/gc")

        drawer.open()
        drawer_el = drawer.wait_visible(HelixBotDrawer.DRAWER)
        fit = driver.execute_script(
            "const r = arguments[0].getBoundingClientRect(); return {right: r.right, iw: window.innerWidth};",
            drawer_el,
        )
        assert fit["right"] <= fit["iw"] + 2, f"HelixBot drawer overflows mobile viewport: {fit}"
        drawer.close()
    finally:
        driver.set_window_size(original_size["width"], original_size["height"])
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-RESP-005")
def test_ba_7g_resp_005_mobile_landscape_667x375_zero_overflow(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-RESP-005: 667x375 mobile landscape renders GC Content and Phylogenetic Tree without overflow."""
    driver, _auth, nav = authenticated_session
    original_size = driver.get_window_size()
    try:
        driver.set_window_size(667, 375)
        nav.open_and_assert_visible(NavigationPage.NAV_GC_CONTENT, GCContentPage.SEQUENCE_INPUT)
        _assert_no_horizontal_overflow(driver, "667x375/gc")

        nav.open_and_assert_visible(NavigationPage.NAV_PHYLOGENETIC_TREE, PhylogeneticTreePage.LABEL_INPUT)
        _assert_no_horizontal_overflow(driver, "667x375/phylo")
    finally:
        driver.set_window_size(original_size["width"], original_size["height"])
    assert_zero_severe_console_errors(driver, test_config.secret_values())


# ---------------------------------------------------------------------------
# Performance Smoke Tests (5: BA-7G-PERF-001 .. BA-7G-PERF-005)
# ---------------------------------------------------------------------------


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-PERF-001")
def test_ba_7g_perf_001_gc_content_10kb_client_compute_smoke(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-PERF-001: GC Content computes a 10,000 bp sequence accurately within 8.0s."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_GC_CONTENT, GCContentPage.SEQUENCE_INPUT)
    gc = GCContentPage(driver, timeout=test_config.explicit_wait_seconds)

    seq_10kb = "ATGCGGCC" * 1250  # 10,000 bp, exact 75.00% GC
    inp = gc.wait_visible(GCContentPage.SEQUENCE_INPUT)
    # Set large sequence via native value setter + input event to measure compute time rather than keystroke typing
    driver.execute_script(
        """
        const el = arguments[0], val = arguments[1];
        const proto = Object.getPrototypeOf(el);
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
          || Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
          || Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        setter.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        """,
        inp,
        seq_10kb,
    )
    t0 = time.monotonic()
    gc.click_testid(GCContentPage.ANALYZE_BUTTON)
    res = gc.get_text_testid(GCContentPage.RESULT)
    elapsed = time.monotonic() - t0

    assert "75.00%" in res and "10000" in res
    assert elapsed < 8.0, f"10 kb GC compute exceeded 8.0s budget: {elapsed:.2f}s"
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-PERF-002")
def test_ba_7g_perf_002_reverse_complement_6kb_client_compute_smoke(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-PERF-002: Reverse Complement computes a 6,000 bp sequence within 8.0s."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_REVERSE_COMPLEMENT, ReverseComplementPage.SEQUENCE_INPUT)
    rc = ReverseComplementPage(driver, timeout=test_config.explicit_wait_seconds)

    seq_6kb = "ATGGCC" * 1000
    inp = rc.wait_visible(ReverseComplementPage.SEQUENCE_INPUT)
    driver.execute_script(
        """
        const el = arguments[0], val = arguments[1];
        const proto = Object.getPrototypeOf(el);
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
          || Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
          || Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        setter.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        """,
        inp,
        seq_6kb,
    )
    t0 = time.monotonic()
    rc.click_testid(ReverseComplementPage.COMPUTE_BUTTON)
    res = rc.get_text_testid(ReverseComplementPage.RESULT)
    elapsed = time.monotonic() - t0

    assert "GGCCAT" in res
    assert elapsed < 8.0, f"6 kb RevComp compute exceeded 8.0s budget: {elapsed:.2f}s"
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-PERF-003")
def test_ba_7g_perf_003_alignment_180bp_near_limit_compute_smoke(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-PERF-003: Needleman-Wunsch aligns two 180 bp sequences within 8.0s with 100.0% identity."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_SEQUENCE_ALIGNMENT, SequenceAlignmentPage.SEQ1_INPUT)
    al = SequenceAlignmentPage(driver, timeout=test_config.explicit_wait_seconds)

    seq_180 = "ATGCGTTAGC" * 18
    al.clear_and_type_testid(SequenceAlignmentPage.SEQ1_INPUT, seq_180)
    al.clear_and_type_testid(SequenceAlignmentPage.SEQ2_INPUT, seq_180)
    t0 = time.monotonic()
    al.click_testid(SequenceAlignmentPage.RUN_BUTTON)
    res = al.get_text_testid(SequenceAlignmentPage.RESULT)
    elapsed = time.monotonic() - t0

    assert "100.0%" in res and "180" in res
    assert elapsed < 8.0, f"180 bp alignment exceeded 8.0s budget: {elapsed:.2f}s"
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-PERF-004")
def test_ba_7g_perf_004_motif_finder_5kb_scan_smoke(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-PERF-004: Motif Finder scans a 5,000 bp sequence with custom IUPAC pattern within 8.0s."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_MOTIF_FINDER, MotifFinderPage.SEQUENCE_INPUT)
    mf = MotifFinderPage(driver, timeout=test_config.explicit_wait_seconds)

    seq_5kb = "TATAAAGAATTC" + ("ACGT" * 1247)
    inp = mf.wait_visible(MotifFinderPage.SEQUENCE_INPUT)
    driver.execute_script(
        """
        const el = arguments[0], val = arguments[1];
        const proto = Object.getPrototypeOf(el);
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
          || Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
          || Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        setter.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        """,
        inp,
        seq_5kb,
    )
    mf.clear_and_type_testid(MotifFinderPage.PATTERN_INPUT, "TATAWR")
    t0 = time.monotonic()
    mf.click_testid(MotifFinderPage.SEARCH_BUTTON)
    res = mf.get_text_testid(MotifFinderPage.RESULT)
    elapsed = time.monotonic() - t0

    assert "TATA Box" in res and "EcoRI Site" in res and "Custom Pattern" in res
    assert elapsed < 8.0, f"5 kb motif scan exceeded 8.0s budget: {elapsed:.2f}s"
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-PERF-005")
def test_ba_7g_perf_005_rapid_primary_tab_cycling_latency_smoke(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-PERF-005: Rapid cycling across all 11 primary tabs completes within 15.0s with 0 errors."""
    driver, _auth, nav = authenticated_session
    tabs = (
        (NavigationPage.NAV_GC_CONTENT, GCContentPage.SEQUENCE_INPUT),
        (NavigationPage.NAV_REVERSE_COMPLEMENT, ReverseComplementPage.SEQUENCE_INPUT),
        (NavigationPage.NAV_PROTEIN_TRANSLATION, ProteinTranslationPage.SEQUENCE_INPUT),
        (NavigationPage.NAV_SEQUENCE_ALIGNMENT, SequenceAlignmentPage.SEQ1_INPUT),
        (NavigationPage.NAV_RESTRICTION_ENZYMES, RestrictionEnzymesPage.SEQUENCE_INPUT),
        (NavigationPage.NAV_ORF_FINDER, ORFFinderPage.SEQUENCE_INPUT),
        (NavigationPage.NAV_PRIMER_DESIGNER, PrimerDesignerPage.SEQUENCE_INPUT),
        (NavigationPage.NAV_CODON_USAGE, "codon-sequence-input"),
        (NavigationPage.NAV_MOLECULAR_WEIGHT, MolecularWeightPage.SEQUENCE_INPUT),
        (NavigationPage.NAV_MUTANT_VIEWER, MutantViewerPage.UPLOAD_BUTTON),
        (NavigationPage.NAV_LIGAND_DOCKING, LigandDockingPage.UPLOAD_PROTEIN_BUTTON),
    )
    t0 = time.monotonic()
    for nav_id, marker in tabs:
        nav.open_and_assert_visible(nav_id, marker)
    elapsed = time.monotonic() - t0

    assert elapsed < 15.0, f"Rapid 11-tab cycling exceeded 15.0s budget: {elapsed:.2f}s"
    assert_zero_severe_console_errors(driver, test_config.secret_values())


# ---------------------------------------------------------------------------
# Regression Tests (10: BA-7G-REG-001 .. BA-7G-REG-010)
# ---------------------------------------------------------------------------


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-REG-001")
def test_ba_7g_reg_001_github_pages_favicon_svg_returns_http_200(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-REG-001: Deployed favicon.svg resolves under base path with HTTP 200 and valid SVG markup."""
    driver, _auth, nav = authenticated_session
    nav.wait_for_dashboard()

    result = driver.execute_async_script(
        """
        const done = arguments[arguments.length - 1];
        const link = document.querySelector('link[rel="icon"]');
        if (!link || !link.href) { done({ ok: false, error: 'missing icon link' }); return; }
        fetch(link.href).then(async r => {
          const text = await r.text();
          done({ ok: r.ok, status: r.status, href: link.href, hasSvg: text.includes('<svg') });
        }).catch(err => done({ ok: false, error: String(err) }));
        """
    )
    assert result.get("ok") is True and result.get("status") == 200, f"Favicon fetch failed: {result}"
    assert result.get("hasSvg") is True, f"Favicon body did not contain <svg: {result}"
    assert "favicon.svg" in result.get("href", "")
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-REG-002")
def test_ba_7g_reg_002_molecular_weight_dsdna_not_double_ssdna_for_poly_a(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-REG-002: Molecular Weight computes complementary strand dsDNA != 2*ssDNA for AAAA."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_MOLECULAR_WEIGHT, MolecularWeightPage.SEQUENCE_INPUT)
    mw = MolecularWeightPage(driver, timeout=test_config.explicit_wait_seconds)

    res = mw.calculate("AAAA")
    # Extract Da values (e.g. "1,190.8 Da" / "2,345.6 Da") and confirm dsDNA != 2 * ssDNA
    da_vals = [float(v.replace(",", "")) for v in re.findall(r"([\d,]+\.\d+)\s*Da", res)]
    assert len(da_vals) >= 2, f"Expected ssDNA and dsDNA Da values in MW output: {res}"
    ss_mw, ds_mw = da_vals[0], da_vals[1]
    assert abs(ds_mw - (2.0 * ss_mw)) > 1.0, (
        f"dsDNA MW ({ds_mw}) must account for complementary T strand rather than 2*ssDNA ({2 * ss_mw})."
    )
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-REG-003")
def test_ba_7g_reg_003_orf_finder_reverse_strand_frame_minus_one_mapping(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-REG-003: ORF Finder detects reverse-strand -1 ORF (TTAAGCCAT -> ATGGCTTAA, MA, 1-9)."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_ORF_FINDER, ORFFinderPage.SEQUENCE_INPUT)
    orf = ORFFinderPage(driver, timeout=test_config.explicit_wait_seconds)

    res = orf.find_orfs("TTAAGCCAT")
    assert "-1" in res
    assert "MA" in res
    assert "1–9" in res or "1-9" in res
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-REG-004")
def test_ba_7g_reg_004_motif_finder_overlapping_hits_on_tandem_repeat(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-REG-004: Motif Finder detects overlapping hits on tandem repeat CGCGCG for pattern CGCG."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_MOTIF_FINDER, MotifFinderPage.SEQUENCE_INPUT)
    mf = MotifFinderPage(driver, timeout=test_config.explicit_wait_seconds)

    res = mf.search("CGCGCG", "CGCG")
    assert "Custom Pattern" in res and "CGCG" in res
    assert "CpG Island" in res
    # Overlapping CGCG occurs at positions 1 and 3 on + strand
    assert "1" in res and "3" in res
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-REG-005")
def test_ba_7g_reg_005_restriction_enzymes_multiple_occurrences_and_cut_positions(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-REG-005: Restriction Enzymes reports exact multi-occurrence site and cut positions for EcoRI."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_RESTRICTION_ENZYMES, RestrictionEnzymesPage.SEQUENCE_INPUT)
    re_page = RestrictionEnzymesPage(driver, timeout=test_config.explicit_wait_seconds)

    res = re_page.find_sites("GAATTCAAAGAATTC")
    assert "EcoRI" in res
    assert "2×" in res
    assert "site: 1, 10" in res
    assert "cut: 1, 10" in res
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-REG-006")
def test_ba_7g_reg_006_phylo_tree_distance_matrix_diagonal_zero_and_newick(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-REG-006: Phylogenetic Tree renders 3-taxa UPGMA Newick and 0.00 diagonal distance matrix."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_PHYLOGENETIC_TREE, PhylogeneticTreePage.LABEL_INPUT)
    ph = PhylogeneticTreePage(driver, timeout=test_config.explicit_wait_seconds)

    ph.add_entry("TaxA", "ATGCGT")
    ph.add_entry("TaxB", "ATGGGT")
    ph.add_entry("TaxC", "CCCCCC")
    newick = ph.build_tree()

    assert newick.count("(") == newick.count(")") and newick.strip().endswith(";")
    for taxon in ("TaxA", "TaxB", "TaxC"):
        assert taxon in newick
    page_text = driver.execute_script("return document.body.innerText || '';")
    assert "DISTANCE MATRIX" in page_text and "0.00" in page_text
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-REG-007")
def test_ba_7g_reg_007_reverse_complement_web_txt_export_downloads_exact_content(
    download_driver: tuple[WebDriver, Path],
    test_config: TestConfig,
    qa_credentials: tuple[str, str],
) -> None:
    """BA-7G-REG-007: Reverse Complement TXT export downloads reverse_complement.txt with exact sequences."""
    email, password = qa_credentials
    web_driver, download_dir = download_driver

    web_driver.get(test_config.base_url)
    auth = AuthPage(web_driver, timeout=test_config.explicit_wait_seconds)
    auth.login(email, password, wait_for_dashboard=True)
    nav = NavigationPage(web_driver, timeout=test_config.explicit_wait_seconds)
    nav.open_and_assert_visible(NavigationPage.NAV_REVERSE_COMPLEMENT, ReverseComplementPage.SEQUENCE_INPUT)

    rc = ReverseComplementPage(web_driver, timeout=test_config.explicit_wait_seconds)
    rc.compute("ATGGCC")
    rc.click_testid(ReverseComplementPage.EXPORT_BUTTON)

    target_txt = download_dir / "reverse_complement.txt"
    WebDriverWait(web_driver, test_config.explicit_wait_seconds).until(
        lambda _: target_txt.exists() and target_txt.stat().st_size > 0
    )
    content = target_txt.read_text(encoding="utf-8")
    assert "Original:" in content and "ATGGCC" in content
    assert "Reverse Complement:" in content and "GGCCAT" in content
    assert_zero_severe_console_errors(web_driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-REG-008")
def test_ba_7g_reg_008_xss_payload_in_phylo_label_rendered_inertly(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-REG-008: HTML/JS injection payload in Phylogenetic Tree label is escaped and never executes."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_PHYLOGENETIC_TREE, PhylogeneticTreePage.LABEL_INPUT)
    ph = PhylogeneticTreePage(driver, timeout=test_config.explicit_wait_seconds)

    payload = '<img src=x onerror="window.__ba_xss_phylo=1">'
    ph.add_entry(payload, "ATGCGT")
    entries_text = ph.get_text_testid(PhylogeneticTreePage.ENTRIES_CARD)
    assert "<img" in entries_text
    executed = driver.execute_script("return Boolean(window.__ba_xss_phylo);")
    assert executed is False, "XSS payload executed in Phylogenetic Tree label!"
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-REG-009")
def test_ba_7g_reg_009_dom_and_network_free_of_provider_keys_and_ai_calls(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-REG-009: Authenticated DOM and resource list contain zero AI provider calls or leaked key prefixes."""
    driver, _auth, nav = authenticated_session
    nav.wait_for_dashboard()

    html = driver.execute_script("return document.documentElement.innerHTML || '';")
    forbidden_prefixes = ("gsk" + "_", "AI" + "zaSy")
    for prefix in forbidden_prefixes:
        assert prefix not in html, f"Unexpected provider key prefix detected in live DOM."

    urls = get_performance_resource_urls(driver)
    forbidden_hosts = ("api.groq.com", "generativelanguage.googleapis.com")
    leaked_ai = [u for u in urls if any(h in u.lower() for h in forbidden_hosts)]
    assert leaked_ai == [], f"Unexpected direct AI provider network requests: {leaked_ai}"
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-REG-010")
def test_ba_7g_reg_010_authenticated_workspace_dark_theme_and_https_hygiene(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-REG-010: Authenticated workspace retains dark palette and loads zero insecure http:// assets."""
    driver, _auth, nav = authenticated_session
    nav.wait_for_dashboard()

    bg_rgb = driver.execute_script(
        """
        const candidates = [document.body, document.documentElement, document.getElementById('root')];
        for (const el of candidates) {
          if (!el) continue;
          const bg = getComputedStyle(el).backgroundColor;
          if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') return bg;
        }
        return 'rgb(0, 0, 0)';
        """
    )
    nums = [int(n) for n in re.findall(r"\d+", bg_rgb)[:3]]
    assert len(nums) == 3, f"Unexpected backgroundColor format: {bg_rgb}"
    luminance = (0.2126 * nums[0] + 0.7152 * nums[1] + 0.0722 * nums[2]) / 255.0
    assert luminance < 0.2, f"Expected dark workspace background (lum < 0.2), got {bg_rgb} (lum={luminance:.3f})"

    urls = get_performance_resource_urls(driver)
    insecure = [u for u in urls if u.lower().startswith("http://")]
    assert insecure == [], f"Insecure http:// subresource URLs loaded on HTTPS workspace: {insecure}"
    assert_zero_severe_console_errors(driver, test_config.secret_values())
