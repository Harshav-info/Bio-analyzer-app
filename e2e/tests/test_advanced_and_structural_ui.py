"""Approved live_prod_readonly tests for Advanced, Structural, and HelixBot UI.

Inventory cases covered (7):
- BA-FA-009 (FASTA Parser — see docstring note on upload-only UI)
- BA-PDB-008 (3D PDB Viewer empty state)
- BA-MV-014 (Mutant Viewer read-only mount)
- BA-DK-019 (Ligand Docking read-only controls, box validation, heuristic pH warning)
- BA-MF-009 (Motif Finder IUPAC TATAWR + 1-mismatch toggle)
- BA-PH-008 (Phylogenetic Tree 3 aligned entries -> Newick + distance matrix)
- BA-HB-003 (HelixBot drawer disabled state & 0 external AI calls)

Excluded by production safety policy:
- BA-MV-015 (staging_qa_write)
- BA-DK-020 (staging_qa_write)
"""

from __future__ import annotations

import pytest
from selenium.webdriver.remote.webdriver import WebDriver

from e2e.framework.config import TestConfig
from e2e.pages import (
    AuthPage,
    FastaParserPage,
    HelixBotDrawer,
    LigandDockingPage,
    MotifFinderPage,
    MutantViewerPage,
    NavigationPage,
    PDBViewerPage,
    PhylogeneticTreePage,
)
from e2e.tests._helpers import (
    assert_zero_severe_console_errors,
    get_performance_resource_urls,
)


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-FA-009")
def test_ba_fa_009_fasta_parser_advanced_dropdown_and_upload_mount(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-FA-009: Advanced dropdown opens FASTA Parser with upload CTA and 0 console errors.

    Honest UI note: FastaTab in App.tsx supports file upload via expo-document-picker
    (transient off-DOM <input type="file">) and does not have a text paste box;
    this live read-only test verifies navigation, upload CTA, format guidance, and
    clean mounting without inventing fake UI controls.
    """
    driver, _, nav = authenticated_session
    nav.open_advanced_tool(NavigationPage.NAV_FASTA_PARSER)
    page = FastaParserPage(driver, timeout=test_config.explicit_wait_seconds)

    upload_el = page.wait_visible(FastaParserPage.UPLOAD_BUTTON)
    assert "fasta" in upload_el.text.lower()
    body_text = driver.execute_script("return document.body.innerText || '';")
    assert "Multi-Sequence FASTA Parser" in body_text
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-PDB-008")
def test_ba_pdb_008_pdb_viewer_empty_state_and_disclaimer(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-PDB-008: Advanced dropdown opens 3D PDB Viewer with upload CTA, rcsb.org guidance, 0 errors."""
    driver, _, nav = authenticated_session
    nav.open_advanced_tool(NavigationPage.NAV_PDB_VIEWER)
    page = PDBViewerPage(driver, timeout=test_config.explicit_wait_seconds)

    upload_text = page.get_text_testid(PDBViewerPage.UPLOAD_BUTTON)
    assert "pdb" in upload_text.lower()
    body_text = driver.execute_script("return document.body.innerText || '';").lower()
    assert "rcsb" in body_text or "pdb" in body_text
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-MV-014")
def test_ba_mv_014_mutant_viewer_read_only_mount_and_disclaimer(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-MV-014: Mutant tab mounts with upload CTA, OpenMM disclaimer, and 0 console errors."""
    driver, _, nav = authenticated_session
    nav.open_primary_tab(NavigationPage.NAV_MUTANT_VIEWER)
    page = MutantViewerPage(driver, timeout=test_config.explicit_wait_seconds)

    upload_text = page.get_text_testid(MutantViewerPage.UPLOAD_BUTTON)
    assert "upload" in upload_text.lower() or "pdb" in upload_text.lower()
    body_text = driver.execute_script("return document.body.innerText || '';").lower()
    assert "openmm" in body_text or "pdbfixer" in body_text
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-DK-019")
def test_ba_dk_019_ligand_docking_controls_box_validation_and_ph_warning(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-DK-019: Docking tab validates Custom Box X=3 (5-40 A), toggles Heuristic pH, shows disclaimer.

    Honest UI note: Camera Orbit / Drag Ligand buttons render only after backend /prepare;
    pre-prepare read-only UI exposes protonation modes, binding-site modes, box validation,
    and computational-score disclaimers without triggering backend compute.
    """
    driver, _, nav = authenticated_session
    nav.open_primary_tab(NavigationPage.NAV_LIGAND_DOCKING)
    page = LigandDockingPage(driver, timeout=test_config.explicit_wait_seconds)

    page.wait_visible(LigandDockingPage.UPLOAD_PROTEIN_BUTTON)
    page.wait_visible(LigandDockingPage.UPLOAD_LIGAND_BUTTON)

    # Custom box validation: X=3 must trigger 5-40 Å validation warning
    page.click_testid(LigandDockingPage.BOX_MODE_CUSTOM)
    page.clear_and_type_testid(LigandDockingPage.BOX_SIZE_X, "3")
    page.clear_and_type_testid(LigandDockingPage.BOX_SIZE_Y, "22")
    page.clear_and_type_testid(LigandDockingPage.BOX_SIZE_Z, "22")
    vol_status = page.get_text_testid(LigandDockingPage.BOX_VOLUME_STATUS)
    assert "5" in vol_status and "40" in vol_status

    # Toggle Heuristic pH (Open Babel) -> warning must appear
    page.click_testid(LigandDockingPage.PROTONATION_HEURISTIC)
    page.wait_visible(LigandDockingPage.PH_INPUT)
    ph_warn = page.get_text_testid(LigandDockingPage.PH_WARNING)
    assert "open babel" in ph_warn.lower() or "heuristic" in ph_warn.lower()

    body_text = driver.execute_script("return document.body.innerText || '';").lower()
    assert "vina" in body_text
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-MF-009")
def test_ba_mf_009_motif_finder_iupac_and_one_mismatch_toggle(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-MF-009: Motif Finder searches TATAWR exact (pos 13) and 1-mismatch (+pos 4) with 0 errors."""
    driver, _, nav = authenticated_session
    nav.open_advanced_tool(NavigationPage.NAV_MOTIF_FINDER)
    page = MotifFinderPage(driver, timeout=test_config.explicit_wait_seconds)

    exact_text = page.search("GGGTATCAAGGGTATAAA", "TATAWR", toggle_mismatch=False)
    assert "Custom Pattern" in exact_text
    assert "TATAWR" in exact_text
    assert "pos 13" in exact_text
    assert "1MM" not in exact_text

    page.click_testid(MotifFinderPage.MISMATCH_TOGGLE)
    page.click_testid(MotifFinderPage.SEARCH_BUTTON)
    mismatch_text = page.wait_text_changes(MotifFinderPage.RESULT, exact_text)
    assert "Custom Pattern" in mismatch_text
    assert "TATAWR" in mismatch_text
    assert "pos 13" in mismatch_text
    assert "pos 4 (1MM)" in mismatch_text
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-PH-008")
def test_ba_ph_008_phylogenetic_tree_manual_entries_and_newick(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-PH-008: Phylogenetic Tree adds 3 aligned DNA entries and renders balanced Newick + matrix."""
    driver, _, nav = authenticated_session
    nav.open_advanced_tool(NavigationPage.NAV_PHYLOGENETIC_TREE)
    page = PhylogeneticTreePage(driver, timeout=test_config.explicit_wait_seconds)

    page.add_entry("Seq1", "ATGCGT")
    page.add_entry("Seq2", "ATGGGT")
    page.add_entry("Seq3", "CCCCCC")

    newick = page.build_tree()
    for taxon in ("Seq1", "Seq2", "Seq3"):
        assert taxon in newick, f"Missing taxon {taxon} in Newick output: {newick}"
    assert newick.count("(") == newick.count(")") and newick.strip().endswith(";")
    result_text = page.get_text_testid(PhylogeneticTreePage.RESULT)
    assert "Seq1" in result_text and "Seq3" in result_text
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-HB-003")
def test_ba_hb_003_helixbot_drawer_disabled_state_and_zero_ai_calls(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-HB-003: HelixBot drawer shows context banner, ignores blank input, replies unavailable, 0 AI calls."""
    driver, _, _ = authenticated_session
    drawer = HelixBotDrawer(driver, timeout=test_config.explicit_wait_seconds)
    drawer.open()

    drawer.wait_visible(HelixBotDrawer.CONTEXT_BANNER)
    before_msgs = drawer.get_text_testid(HelixBotDrawer.MESSAGES)

    # Blank input must be ignored
    drawer.send_message("   ")
    assert drawer.get_text_testid(HelixBotDrawer.MESSAGES) == before_msgs

    # Valid question displays AI-unavailable notice without calling Groq or Gemini
    drawer.send_message("Explain GC%")
    updated_msgs = drawer.get_text_testid(HelixBotDrawer.MESSAGES)
    assert "Explain GC%" in updated_msgs
    assert "temporarily unavailable" in updated_msgs.lower() or "backend" in updated_msgs.lower()

    urls = get_performance_resource_urls(driver)
    forbidden_ai = [
        u for u in urls if "api.groq.com" in u.lower() or "generativelanguage.googleapis.com" in u.lower()
    ]
    assert forbidden_ai == [], f"Unexpected direct AI provider calls from browser: {forbidden_ai}"
    drawer.close()
