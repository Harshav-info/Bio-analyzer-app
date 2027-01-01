"""Approved live_prod_readonly Batch 2 Navigation & Input Validation Selenium tests.

Inventory cases covered (26, all requires_qa_auth):
Navigation (12):
- BA-7G-NAV-001 through BA-7G-NAV-012

Input Validation (14):
- BA-7G-INP-001 through BA-7G-INP-014
"""

from __future__ import annotations

import pytest
from selenium.webdriver.remote.webdriver import WebDriver

from e2e.framework.config import TestConfig
from e2e.pages import (
    AuthPage,
    CodonUsagePage,
    FastaParserPage,
    GCContentPage,
    HelixBotDrawer,
    LigandDockingPage,
    MolecularWeightPage,
    MotifFinderPage,
    MutantViewerPage,
    NavigationPage,
    ORFFinderPage,
    PDBViewerPage,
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


# ---------------------------------------------------------------------------
# Navigation Tests (12: BA-7G-NAV-001 .. BA-7G-NAV-012)
# ---------------------------------------------------------------------------


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-NAV-001")
def test_ba_7g_nav_001_default_landing_tool_is_gc_content(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-NAV-001: Default active tool after QA login is GC Content."""
    driver, _auth, nav = authenticated_session
    nav.wait_visible(GCContentPage.SEQUENCE_INPUT)
    nav.wait_visible(GCContentPage.ANALYZE_BUTTON)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-NAV-002")
def test_ba_7g_nav_002_sequence_core_primary_tabs_mount_and_unmount(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-NAV-002: Switching across Sequence Core primary tabs mounts each input and unmounts prior."""
    driver, _auth, nav = authenticated_session
    transitions = (
        (NavigationPage.NAV_REVERSE_COMPLEMENT, ReverseComplementPage.SEQUENCE_INPUT, GCContentPage.SEQUENCE_INPUT),
        (NavigationPage.NAV_PROTEIN_TRANSLATION, ProteinTranslationPage.SEQUENCE_INPUT, ReverseComplementPage.SEQUENCE_INPUT),
        (NavigationPage.NAV_SEQUENCE_ALIGNMENT, SequenceAlignmentPage.SEQ1_INPUT, ProteinTranslationPage.SEQUENCE_INPUT),
        (NavigationPage.NAV_RESTRICTION_ENZYMES, RestrictionEnzymesPage.SEQUENCE_INPUT, SequenceAlignmentPage.SEQ1_INPUT),
    )
    for nav_id, target_marker, prior_marker in transitions:
        nav.open_and_assert_visible(nav_id, target_marker)
        assert not nav.is_visible(prior_marker, timeout=1.5)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-NAV-003")
def test_ba_7g_nav_003_analysis_primary_tabs_mount_and_unmount(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-NAV-003: Switching across Analysis primary tabs (ORF, Primer, Codon, MW) mounts cleanly."""
    driver, _auth, nav = authenticated_session
    transitions = (
        (NavigationPage.NAV_ORF_FINDER, ORFFinderPage.SEQUENCE_INPUT, GCContentPage.SEQUENCE_INPUT),
        (NavigationPage.NAV_PRIMER_DESIGNER, PrimerDesignerPage.SEQUENCE_INPUT, ORFFinderPage.SEQUENCE_INPUT),
        (NavigationPage.NAV_CODON_USAGE, CodonUsagePage.SEQUENCE_INPUT, PrimerDesignerPage.SEQUENCE_INPUT),
        (NavigationPage.NAV_MOLECULAR_WEIGHT, MolecularWeightPage.SEQUENCE_INPUT, CodonUsagePage.SEQUENCE_INPUT),
    )
    for nav_id, target_marker, prior_marker in transitions:
        nav.open_and_assert_visible(nav_id, target_marker)
        assert not nav.is_visible(prior_marker, timeout=1.5)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-NAV-004")
def test_ba_7g_nav_004_structural_primary_tabs_mount_readonly_with_zero_backend_calls(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-NAV-004: Mutant Viewer & Ligand Docking tabs mount read-only with 0 backend compute calls."""
    driver, _auth, nav = authenticated_session
    before_api = [u for u in get_performance_resource_urls(driver) if "/api/v1/" in u]

    nav.open_and_assert_visible(NavigationPage.NAV_MUTANT_VIEWER, MutantViewerPage.UPLOAD_BUTTON)
    assert not nav.is_visible(GCContentPage.SEQUENCE_INPUT, timeout=1.5)

    nav.open_and_assert_visible(NavigationPage.NAV_LIGAND_DOCKING, LigandDockingPage.UPLOAD_PROTEIN_BUTTON)
    assert not nav.is_visible(MutantViewerPage.UPLOAD_BUTTON, timeout=1.5)

    after_api = [u for u in get_performance_resource_urls(driver) if "/api/v1/" in u]
    assert len(after_api) == len(before_api), "Unexpected backend /api/v1/ request on structural tab navigation."
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-NAV-005")
def test_ba_7g_nav_005_advanced_dropdown_opens_with_all_four_tools(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-NAV-005: Advanced dropdown opens nav-advanced-menu listing all 4 advanced tools."""
    driver, _auth, nav = authenticated_session
    nav.open_advanced_menu()
    for adv_tab in NavigationPage.ADVANCED_TOOL_TABS:
        nav.wait_visible(adv_tab)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-NAV-006")
def test_ba_7g_nav_006_advanced_dropdown_close_preserves_active_tool(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-NAV-006: Closing Advanced dropdown via nav-advanced-close preserves active primary tool."""
    driver, _auth, nav = authenticated_session
    nav.wait_visible(GCContentPage.SEQUENCE_INPUT)
    nav.open_advanced_menu()
    nav.close_advanced_menu()
    assert not nav.is_visible(NavigationPage.ADVANCED_MENU, timeout=1.0)
    assert nav.is_visible(GCContentPage.SEQUENCE_INPUT)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-NAV-007")
def test_ba_7g_nav_007_advanced_select_fasta_parser_closes_menu_and_mounts(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-NAV-007: Selecting FASTA Parser auto-closes dropdown and mounts upload CTA."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_FASTA_PARSER, FastaParserPage.UPLOAD_BUTTON)
    assert not nav.is_visible(NavigationPage.ADVANCED_MENU, timeout=1.0)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-NAV-008")
def test_ba_7g_nav_008_advanced_select_pdb_viewer_closes_menu_and_mounts(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-NAV-008: Selecting 3D PDB Viewer auto-closes dropdown and mounts PDB upload CTA."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_PDB_VIEWER, PDBViewerPage.UPLOAD_BUTTON)
    assert not nav.is_visible(NavigationPage.ADVANCED_MENU, timeout=1.0)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-NAV-009")
def test_ba_7g_nav_009_advanced_switch_motif_finder_to_phylogenetic_tree(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-NAV-009: Switching between Motif Finder and Phylogenetic Tree via Advanced dropdown."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_MOTIF_FINDER, MotifFinderPage.SEQUENCE_INPUT)
    assert not nav.is_visible(NavigationPage.ADVANCED_MENU, timeout=1.0)

    nav.open_and_assert_visible(NavigationPage.NAV_PHYLOGENETIC_TREE, PhylogeneticTreePage.LABEL_INPUT)
    assert not nav.is_visible(NavigationPage.ADVANCED_MENU, timeout=1.0)
    assert not nav.is_visible(MotifFinderPage.SEQUENCE_INPUT, timeout=1.5)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-NAV-010")
def test_ba_7g_nav_010_return_from_advanced_tool_to_primary_tab(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-NAV-010: Returning from Motif Finder to GC Content unmounts Motif Finder cleanly."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_MOTIF_FINDER, MotifFinderPage.SEQUENCE_INPUT)
    nav.open_and_assert_visible(NavigationPage.NAV_GC_CONTENT, GCContentPage.SEQUENCE_INPUT)
    assert not nav.is_visible(MotifFinderPage.SEQUENCE_INPUT, timeout=1.5)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-NAV-011")
def test_ba_7g_nav_011_helixbot_drawer_open_and_close_leaves_workspace_interactive(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-NAV-011: HelixBot drawer opens and closes cleanly without disrupting GC Content."""
    driver, _auth, nav = authenticated_session
    bot = HelixBotDrawer(driver, timeout=test_config.explicit_wait_seconds)
    bot.open()
    assert bot.is_visible(HelixBotDrawer.DRAWER)
    bot.close()
    assert not bot.is_visible(HelixBotDrawer.DRAWER, timeout=1.0)
    assert nav.is_visible(GCContentPage.SEQUENCE_INPUT)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-NAV-012")
def test_ba_7g_nav_012_helixbot_context_banner_updates_across_tool_switches(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-NAV-012: HelixBot context banner updates when switching from GC Content to Ligand Docking."""
    driver, _auth, nav = authenticated_session
    bot = HelixBotDrawer(driver, timeout=test_config.explicit_wait_seconds)

    bot.open()
    gc_banner = bot.get_text_testid(HelixBotDrawer.CONTEXT_BANNER)
    bot.close()

    nav.open_and_assert_visible(NavigationPage.NAV_LIGAND_DOCKING, LigandDockingPage.UPLOAD_PROTEIN_BUTTON)
    bot.open()
    dock_banner = bot.get_text_testid(HelixBotDrawer.CONTEXT_BANNER)
    bot.close()

    assert gc_banner != dock_banner, (
        f"Expected HelixBot context banner to update after switching tools; stayed '{gc_banner}'."
    )
    assert "dock" in dock_banner.lower(), f"Expected Docking context in banner, got: '{dock_banner}'"
    assert_zero_severe_console_errors(driver, test_config.secret_values())


# ---------------------------------------------------------------------------
# Input Validation Tests (14: BA-7G-INP-001 .. BA-7G-INP-014)
# ---------------------------------------------------------------------------


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-INP-001")
def test_ba_7g_inp_001_gc_content_rejects_empty_and_invalid_characters(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-INP-001: GC Content shows exact inline errors for empty and non-DNA inputs."""
    driver, _auth, _nav = authenticated_session
    gc = GCContentPage(driver, timeout=test_config.explicit_wait_seconds)

    gc.click_testid(GCContentPage.ANALYZE_BUTTON)
    assert "Enter a DNA sequence" in gc.get_text_testid("gc-error")
    assert not gc.is_visible(GCContentPage.RESULT, timeout=1.0)

    gc.clear_and_type_testid(GCContentPage.SEQUENCE_INPUT, "12345XYZ")
    gc.click_testid(GCContentPage.ANALYZE_BUTTON)
    assert "Only A, T, G, C" in gc.get_text_testid("gc-error")
    assert not gc.is_visible(GCContentPage.RESULT, timeout=1.0)


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-INP-002")
def test_ba_7g_inp_002_gc_content_normalizes_lowercase_and_whitespace(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-INP-002: GC Content normalizes lowercase + whitespace and computes exact 75.00% GC."""
    driver, _auth, _nav = authenticated_session
    gc = GCContentPage(driver, timeout=test_config.explicit_wait_seconds)
    result_text = gc.analyze("  atg cgg cc  ")
    assert not gc.is_visible("gc-error", timeout=1.0)
    assert "75.00" in result_text


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-INP-003")
def test_ba_7g_inp_003_reverse_complement_rejects_empty_and_invalid_bases(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-INP-003: Reverse Complement rejects empty and invalid characters in rc-error."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_REVERSE_COMPLEMENT, ReverseComplementPage.SEQUENCE_INPUT)
    rc = ReverseComplementPage(driver, timeout=test_config.explicit_wait_seconds)

    rc.click_testid(ReverseComplementPage.COMPUTE_BUTTON)
    assert "Enter a sequence" in rc.get_text_testid("rc-error")
    assert not rc.is_visible(ReverseComplementPage.RESULT, timeout=1.0)

    rc.clear_and_type_testid(ReverseComplementPage.SEQUENCE_INPUT, "ATGB123")
    rc.click_testid(ReverseComplementPage.COMPUTE_BUTTON)
    assert "Only A, T, G, C" in rc.get_text_testid("rc-error")
    assert not rc.is_visible(ReverseComplementPage.RESULT, timeout=1.0)


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-INP-004")
def test_ba_7g_inp_004_protein_translation_rejects_short_and_invalid_sequences(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-INP-004: Protein Translation rejects <3 bp and invalid characters in translate-error."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_PROTEIN_TRANSLATION, ProteinTranslationPage.SEQUENCE_INPUT)
    tr = ProteinTranslationPage(driver, timeout=test_config.explicit_wait_seconds)

    tr.clear_and_type_testid(ProteinTranslationPage.SEQUENCE_INPUT, "AT")
    tr.click_testid(ProteinTranslationPage.RUN_BUTTON)
    assert "Need at least 3 bases" in tr.get_text_testid("translate-error")

    tr.clear_and_type_testid(ProteinTranslationPage.SEQUENCE_INPUT, "123XYZ")
    tr.click_testid(ProteinTranslationPage.RUN_BUTTON)
    assert "Only A, T, G, C" in tr.get_text_testid("translate-error")


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-INP-005")
def test_ba_7g_inp_005_sequence_alignment_rejects_missing_second_sequence(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-INP-005: Sequence Alignment displays 'Enter both sequences' when seq2 is blank."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_SEQUENCE_ALIGNMENT, SequenceAlignmentPage.SEQ1_INPUT)
    al = SequenceAlignmentPage(driver, timeout=test_config.explicit_wait_seconds)

    al.clear_and_type_testid(SequenceAlignmentPage.SEQ1_INPUT, "ATGC")
    al.click_testid(SequenceAlignmentPage.RUN_BUTTON)
    assert "Enter both sequences" in al.get_text_testid(SequenceAlignmentPage.ERROR)
    assert not al.is_visible(SequenceAlignmentPage.RESULT, timeout=1.0)


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-INP-006")
def test_ba_7g_inp_006_sequence_alignment_enforces_200bp_cap(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-INP-006: Sequence Alignment enforces 200 bp max length per sequence."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_SEQUENCE_ALIGNMENT, SequenceAlignmentPage.SEQ1_INPUT)
    al = SequenceAlignmentPage(driver, timeout=test_config.explicit_wait_seconds)

    too_long = "A" * 201
    al.clear_and_type_testid(SequenceAlignmentPage.SEQ1_INPUT, too_long)
    al.clear_and_type_testid(SequenceAlignmentPage.SEQ2_INPUT, too_long)
    al.click_testid(SequenceAlignmentPage.RUN_BUTTON)
    assert "Max 200 bp each" in al.get_text_testid(SequenceAlignmentPage.ERROR)
    assert not al.is_visible(SequenceAlignmentPage.RESULT, timeout=1.0)


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-INP-007")
def test_ba_7g_inp_007_restriction_enzymes_rejects_empty_and_non_dna(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-INP-007: Restriction Enzymes rejects empty and invalid characters in re-error."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_RESTRICTION_ENZYMES, RestrictionEnzymesPage.SEQUENCE_INPUT)
    re_page = RestrictionEnzymesPage(driver, timeout=test_config.explicit_wait_seconds)

    re_page.click_testid(RestrictionEnzymesPage.FIND_BUTTON)
    assert "Enter a sequence" in re_page.get_text_testid("re-error")

    re_page.clear_and_type_testid(RestrictionEnzymesPage.SEQUENCE_INPUT, "XYZ999")
    re_page.click_testid(RestrictionEnzymesPage.FIND_BUTTON)
    assert "Only A, T, G, C" in re_page.get_text_testid("re-error")


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-INP-008")
def test_ba_7g_inp_008_orf_finder_rejects_short_and_invalid_sequences(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-INP-008: ORF Finder rejects <6 bp and non-DNA input in orf-error."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_ORF_FINDER, ORFFinderPage.SEQUENCE_INPUT)
    orf = ORFFinderPage(driver, timeout=test_config.explicit_wait_seconds)

    orf.clear_and_type_testid(ORFFinderPage.SEQUENCE_INPUT, "ATGTA")
    orf.click_testid(ORFFinderPage.FIND_BUTTON)
    assert "Sequence too short (need at least 6 bp)" in orf.get_text_testid("orf-error")

    orf.clear_and_type_testid(ORFFinderPage.SEQUENCE_INPUT, "ATG123TAA")
    orf.click_testid(ORFFinderPage.FIND_BUTTON)
    assert "Only A, T, G, C" in orf.get_text_testid("orf-error")


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-INP-009")
def test_ba_7g_inp_009_primer_designer_rejects_short_and_invalid_templates(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-INP-009: Primer Designer rejects <40 bp and invalid characters in primer-error."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_PRIMER_DESIGNER, PrimerDesignerPage.SEQUENCE_INPUT)
    pr = PrimerDesignerPage(driver, timeout=test_config.explicit_wait_seconds)

    pr.clear_and_type_testid(PrimerDesignerPage.SEQUENCE_INPUT, "ATGC" * 5)
    pr.click_testid(PrimerDesignerPage.DESIGN_BUTTON)
    assert "Need at least 40 bp" in pr.get_text_testid("primer-error")

    pr.clear_and_type_testid(PrimerDesignerPage.SEQUENCE_INPUT, "12345" * 10)
    pr.click_testid(PrimerDesignerPage.DESIGN_BUTTON)
    assert "Only A, T, G, C" in pr.get_text_testid("primer-error")


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-INP-010")
def test_ba_7g_inp_010_codon_usage_rejects_short_and_invalid_sequences(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-INP-010: Codon Usage rejects <3 bp and invalid characters in codon-error."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_CODON_USAGE, CodonUsagePage.SEQUENCE_INPUT)
    cu = CodonUsagePage(driver, timeout=test_config.explicit_wait_seconds)

    cu.clear_and_type_testid(CodonUsagePage.SEQUENCE_INPUT, "AT")
    cu.click_testid(CodonUsagePage.ANALYZE_BUTTON)
    assert "Need at least 3 bases" in cu.get_text_testid("codon-error")

    cu.clear_and_type_testid(CodonUsagePage.SEQUENCE_INPUT, "XYZ123")
    cu.click_testid(CodonUsagePage.ANALYZE_BUTTON)
    assert "Only A, T, G, C" in cu.get_text_testid("codon-error")


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-INP-011")
def test_ba_7g_inp_011_molecular_weight_rejects_empty_and_invalid_sequences(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-INP-011: Molecular Weight rejects empty and non-DNA inputs in mw-error."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_MOLECULAR_WEIGHT, MolecularWeightPage.SEQUENCE_INPUT)
    mw = MolecularWeightPage(driver, timeout=test_config.explicit_wait_seconds)

    mw.click_testid(MolecularWeightPage.CALCULATE_BUTTON)
    assert "Enter a sequence" in mw.get_text_testid("mw-error")
    assert not mw.is_visible(MolecularWeightPage.RESULT, timeout=1.0)

    mw.clear_and_type_testid(MolecularWeightPage.SEQUENCE_INPUT, "12345XYZ")
    mw.click_testid(MolecularWeightPage.CALCULATE_BUTTON)
    assert "Only A, T, G, C" in mw.get_text_testid("mw-error")
    assert not mw.is_visible(MolecularWeightPage.RESULT, timeout=1.0)


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-INP-012")
def test_ba_7g_inp_012_motif_finder_rejects_invalid_sequence_and_custom_pattern(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-INP-012: Motif Finder rejects non-DNA sequence and invalid IUPAC custom pattern."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_MOTIF_FINDER, MotifFinderPage.SEQUENCE_INPUT)
    mf = MotifFinderPage(driver, timeout=test_config.explicit_wait_seconds)

    mf.clear_and_type_testid(MotifFinderPage.SEQUENCE_INPUT, "123XYZ")
    assert "Only A, T, G, C" in mf.get_text_testid("motif-error")

    mf.clear_and_type_testid(MotifFinderPage.SEQUENCE_INPUT, "TATAAAATGCGC")
    mf.clear_and_type_testid(MotifFinderPage.PATTERN_INPUT, "TATA123!")
    mf.click_testid(MotifFinderPage.SEARCH_BUTTON)
    assert "Invalid pattern characters" in mf.get_text_testid(MotifFinderPage.PATTERN_ERROR)


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-INP-013")
def test_ba_7g_inp_013_phylogenetic_tree_rejects_protein_chars_and_length_mismatch(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-INP-013: Phylogenetic Tree rejects non-DNA characters and unequal sequence lengths."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_PHYLOGENETIC_TREE, PhylogeneticTreePage.LABEL_INPUT)
    ph = PhylogeneticTreePage(driver, timeout=test_config.explicit_wait_seconds)

    ph.add_entry("BadProt", "MKWLP")
    assert "Only A, T, G, C, and - gap characters allowed" in ph.get_text_testid(PhylogeneticTreePage.ERROR)

    ph.add_entry("Taxon_A", "ATGCGT")
    ph.add_entry("Taxon_B", "ATGC")
    assert "Must match aligned length (6 bp)" in ph.get_text_testid(PhylogeneticTreePage.ERROR)


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-INP-014")
def test_ba_7g_inp_014_ligand_docking_custom_box_upper_bound_and_volume_warning(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-INP-014: Ligand Docking Custom Box rejects >40 A axis and warns on >27,000 A^3 volume."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_LIGAND_DOCKING, LigandDockingPage.BOX_MODE_CUSTOM)
    dk = LigandDockingPage(driver, timeout=test_config.explicit_wait_seconds)
    before_api = [u for u in get_performance_resource_urls(driver) if "/api/v1/" in u]

    dk.click_testid(LigandDockingPage.BOX_MODE_CUSTOM)
    dk.clear_and_type_testid(LigandDockingPage.BOX_SIZE_X, "50")
    out_of_range = dk.get_text_testid(LigandDockingPage.BOX_VOLUME_STATUS)
    assert "between 5 and 40" in out_of_range

    dk.clear_and_type_testid(LigandDockingPage.BOX_SIZE_X, "35")
    dk.clear_and_type_testid(LigandDockingPage.BOX_SIZE_Y, "35")
    dk.clear_and_type_testid(LigandDockingPage.BOX_SIZE_Z, "35")
    vol_warn = dk.get_text_testid(LigandDockingPage.BOX_VOLUME_STATUS)
    assert "27,000" in vol_warn and "Exceeds" in vol_warn

    after_api = [u for u in get_performance_resource_urls(driver) if "/api/v1/" in u]
    assert len(after_api) == len(before_api), "Unexpected backend /api/v1/ call during client box validation."
