"""Approved live_prod_readonly Batch 4 UI Validation & File Upload UI Presence Selenium tests.

Inventory cases covered (16, all requires_qa_auth):
UI Validation (14):
- BA-7G-UI-001 through BA-7G-UI-014

File Upload UI Presence (2):
- BA-7G-FILE-001 through BA-7G-FILE-002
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
# UI Validation Tests (14: BA-7G-UI-001 .. BA-7G-UI-014)
# ---------------------------------------------------------------------------


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-UI-001")
def test_ba_7g_ui_001_workspace_header_branding_tagline_and_global_controls(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-UI-001: Authenticated workspace header displays branding, tagline, and global action controls."""
    driver, _auth, nav = authenticated_session
    nav.wait_for_dashboard()

    page_text = driver.execute_script("return document.body.innerText || '';")
    assert "BioAnalyzer" in page_text
    assert "DNA · FASTA · MOTIF · PHYLO · 3D STRUCTURE" in page_text

    nav.wait_visible(NavigationPage.ADVANCED_BUTTON)
    nav.wait_visible(AuthPage.SIGN_OUT_BUTTON)
    nav.wait_visible(HelixBotDrawer.OPEN_BUTTON)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-UI-002")
def test_ba_7g_ui_002_gc_content_classification_badges_and_tm_formula_thresholds(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-UI-002: GC Content displays AT-rich/Balanced/GC-rich badges and Wallace (<14 bp) vs Basic Tm (>=14 bp)."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_GC_CONTENT, GCContentPage.SEQUENCE_INPUT)
    gc = GCContentPage(driver, timeout=test_config.explicit_wait_seconds)

    # <40% GC and <14 bp -> AT-rich + Wallace rule
    at_res = gc.analyze("AAATTTAAA")
    assert "AT-rich" in at_res
    assert "Wallace rule" in at_res

    # 40-60% GC and >=14 bp -> Balanced + Basic Tm formula
    bal_res = gc.analyze("ATGCATGCATGCATGC")
    assert "Balanced" in bal_res
    assert "Basic Tm formula" in bal_res

    # >60% GC -> GC-rich
    gc_res = gc.analyze("GGCCGGCCGGCCGGCC")
    assert "GC-rich" in gc_res
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-UI-003")
def test_ba_7g_ui_003_reverse_complement_orientation_labels_and_export_cta(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-UI-003: Reverse Complement renders all 4 orientation labels and Export TXT CTA."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_REVERSE_COMPLEMENT, ReverseComplementPage.SEQUENCE_INPUT)
    rc = ReverseComplementPage(driver, timeout=test_config.explicit_wait_seconds)

    res = rc.compute("ATGCGT")
    for label in ("Original", "Complement", "Reverse", "Reverse Complement"):
        assert label in res, f"Missing '{label}' in reverse complement result: {res}"
    export_txt = rc.get_text_testid(ReverseComplementPage.EXPORT_BUTTON)
    assert "Export TXT" in export_txt
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-UI-004")
def test_ba_7g_ui_004_protein_translation_aa_badge_trailing_base_notice_and_export(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-UI-004: Protein Translation displays aa count badge, trailing-base remainder notice, and Export CSV."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_PROTEIN_TRANSLATION, ProteinTranslationPage.SEQUENCE_INPUT)
    tr = ProteinTranslationPage(driver, timeout=test_config.explicit_wait_seconds)

    res = tr.translate("ATGGCTTG")
    assert "2 aa" in res
    assert "Frame +1" in res
    assert "2 trailing bases ignored" in res
    tr.wait_visible(ProteinTranslationPage.EXPORT_BUTTON)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-UI-005")
def test_ba_7g_ui_005_sequence_alignment_scoring_header_legend_and_export_cta(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-UI-005: Sequence Alignment displays Needleman-Wunsch scoring header, legend, and Export TXT."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_SEQUENCE_ALIGNMENT, SequenceAlignmentPage.SEQ1_INPUT)
    al = SequenceAlignmentPage(driver, timeout=test_config.explicit_wait_seconds)

    page_text = driver.execute_script("return document.body.innerText || '';")
    assert "Global Alignment" in page_text
    assert "Needleman" in page_text and "Match +1" in page_text

    res = al.align("ATGCGT", "ATGGCT")
    for token in ("Identity", "Matches", "Score", "match", "mismatch", "gap"):
        assert token in res, f"Missing '{token}' in alignment result: {res}"
    assert "Export TXT" in al.get_text_testid(SequenceAlignmentPage.EXPORT_BUTTON)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-UI-006")
def test_ba_7g_ui_006_restriction_enzymes_hit_badge_and_conditional_export_visibility(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-UI-006: Restriction Enzymes shows hit badge + export when hits exist and hides export on 0 hits."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_RESTRICTION_ENZYMES, RestrictionEnzymesPage.SEQUENCE_INPUT)
    re_page = RestrictionEnzymesPage(driver, timeout=test_config.explicit_wait_seconds)

    page_text = driver.execute_script("return document.body.innerText || '';")
    assert "15 common restriction enzyme" in page_text

    hit_res = re_page.find_sites("GAATTC")
    assert "1 hit" in hit_res
    re_page.wait_visible(RestrictionEnzymesPage.EXPORT_BUTTON)

    re_page.clear_and_type_testid(RestrictionEnzymesPage.SEQUENCE_INPUT, "AAAAAAAAAAAAAAAA")
    re_page.click_testid(RestrictionEnzymesPage.FIND_BUTTON)
    zero_res = re_page.wait_text_changes(RestrictionEnzymesPage.RESULT, hit_res)
    assert "0 hits" in zero_res and "No recognition sites found." in zero_res
    assert not re_page.is_visible(RestrictionEnzymesPage.EXPORT_BUTTON, timeout=1.0)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-UI-007")
def test_ba_7g_ui_007_orf_finder_header_disclosure_and_export_cta(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-UI-007: ORF Finder displays six-frame header disclosure and Export CSV CTA after search."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_ORF_FINDER, ORFFinderPage.SEQUENCE_INPUT)
    orf = ORFFinderPage(driver, timeout=test_config.explicit_wait_seconds)

    page_text = driver.execute_script("return document.body.innerText || '';")
    assert "Open Reading Frame Finder" in page_text
    assert "ORF FINDER · 6-FRAME" in page_text

    res = orf.find_orfs("ATGGCTTGGTAA")
    assert "MAW" in res
    orf.wait_visible(ORFFinderPage.EXPORT_BUTTON)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-UI-008")
def test_ba_7g_ui_008_codon_usage_table_column_headers_and_export_cta(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-UI-008: Codon Usage renders CODON/AA/COUNT table headers and Export CSV CTA."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_CODON_USAGE, CodonUsagePage.SEQUENCE_INPUT)
    cu = CodonUsagePage(driver, timeout=test_config.explicit_wait_seconds)

    res = cu.analyze("ATGGCCGCCTAA")
    for header in ("CODON", "AA", "COUNT"):
        assert header in res, f"Missing table header '{header}' in codon usage output: {res}"
    cu.wait_visible(CodonUsagePage.EXPORT_BUTTON)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-UI-009")
def test_ba_7g_ui_009_molecular_weight_header_cards_and_export_cta(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-UI-009: Molecular Weight displays header pill, ssDNA/dsDNA result readouts, and Export CSV."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_MOLECULAR_WEIGHT, MolecularWeightPage.SEQUENCE_INPUT)
    mw = MolecularWeightPage(driver, timeout=test_config.explicit_wait_seconds)

    page_text = driver.execute_script("return document.body.innerText || '';")
    assert "MW Calculator" in page_text

    res = mw.calculate("ATGC")
    assert "Da" in res
    mw.wait_visible(MolecularWeightPage.EXPORT_BUTTON)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-UI-010")
def test_ba_7g_ui_010_motif_finder_ten_common_motifs_reference_and_preset_chips(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-UI-010: Motif Finder displays Common Motifs Reference with all 10 preset chips visible."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_MOTIF_FINDER, MotifFinderPage.SEQUENCE_INPUT)
    mf = MotifFinderPage(driver, timeout=test_config.explicit_wait_seconds)

    expected_presets = (
        ("TATA Box", "TATAAA"),
        ("Kozak", "GCCACCATG"),
        ("Shine-Dalgarno", "AGGAGG"),
        ("CpG Island", "CG"),
        ("Pribnow Box", "TATAAT"),
        ("Poly-A Signal", "AATAAA"),
        ("EcoRI Site", "GAATTC"),
        ("BamHI Site", "GGATCC"),
        ("SP1 Site", "GGGCGG"),
        ("AP1 Site", "TGACTCA"),
    )
    for name, pattern in expected_presets:
        chip_id = MotifFinderPage.preset_chip_id(name)
        assert pattern in mf.get_text_testid(chip_id), f"Preset chip {chip_id} missing pattern {pattern}"
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-UI-011")
def test_ba_7g_ui_011_pdb_viewer_disclaimer_and_empty_state_guide(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-UI-011: 3D PDB Viewer shows 3Dmol.js disclaimer and How it works empty-state card before upload."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_PDB_VIEWER, PDBViewerPage.UPLOAD_BUTTON)
    pdb = PDBViewerPage(driver, timeout=test_config.explicit_wait_seconds)

    page_text = driver.execute_script("return document.body.innerText || '';")
    assert "Protein Structure Viewer" in page_text
    assert "3Dmol.js" in page_text
    assert "does not compute biophysical energy properties" in page_text
    assert "How it works" in page_text
    assert not pdb.is_visible(PDBViewerPage.INFO_RESULT, timeout=1.0)
    assert not pdb.is_visible(PDBViewerPage.VIEWER_CARD, timeout=1.0)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-UI-012")
def test_ba_7g_ui_012_mutant_viewer_openmm_disclaimer_and_backend_log_toggle(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-UI-012: Mutant Viewer displays OpenMM disclaimer and collapsible backend execution log with 0 API calls."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_MUTANT_VIEWER, MutantViewerPage.UPLOAD_BUTTON)
    mv = MutantViewerPage(driver, timeout=test_config.explicit_wait_seconds)
    before_api = [u for u in get_performance_resource_urls(driver) if "/api/v1/" in u]

    page_text = driver.execute_script("return document.body.innerText || '';")
    assert "Structural Mutation Modelling" in page_text
    assert "PDBFixer + OpenMM" in page_text
    assert "500 standard residues" in page_text

    # Toggle collapsible internal backend execution log open and closed
    before_toggle = mv.get_text_testid(MutantViewerPage.BACKEND_LOG_TOGGLE)
    assert "Show" in before_toggle
    mv.click_testid(MutantViewerPage.BACKEND_LOG_TOGGLE)
    after_open = mv.get_text_testid(MutantViewerPage.BACKEND_LOG_TOGGLE)
    assert "Hide" in after_open
    mv.click_testid(MutantViewerPage.BACKEND_LOG_TOGGLE)
    assert "Show" in mv.get_text_testid(MutantViewerPage.BACKEND_LOG_TOGGLE)

    after_api = [u for u in get_performance_resource_urls(driver) if "/api/v1/" in u]
    assert len(after_api) == len(before_api), "Unexpected /api/v1/ request on Mutant Viewer UI check."
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-UI-013")
def test_ba_7g_ui_013_ligand_docking_vina_header_and_empirical_ph_warning(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-UI-013: Ligand Docking shows AutoDock Vina header, upload section, and empirical pH heuristic warning."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_LIGAND_DOCKING, LigandDockingPage.UPLOAD_PROTEIN_BUTTON)
    dk = LigandDockingPage(driver, timeout=test_config.explicit_wait_seconds)
    before_api = [u for u in get_performance_resource_urls(driver) if "/api/v1/" in u]

    page_text = driver.execute_script("return document.body.innerText || '';")
    assert "Molecular Docking & Interactive Scoring" in page_text
    assert "AutoDock Vina" in page_text
    assert "1. UPLOAD PROTEIN & LIGAND" in page_text

    dk.click_testid(LigandDockingPage.PROTONATION_HEURISTIC)
    warn = dk.get_text_testid(LigandDockingPage.PH_WARNING)
    assert "Empirical bulk-water Open Babel pH heuristic" in warn
    assert "does not model binding-site pKa shifts" in warn

    after_api = [u for u in get_performance_resource_urls(driver) if "/api/v1/" in u]
    assert len(after_api) == len(before_api), "Unexpected /api/v1/ request on Docking UI check."
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-UI-014")
def test_ba_7g_ui_014_helixbot_context_banner_updates_across_active_tools(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-UI-014: HelixBot status subtitle and context banner update dynamically across active tool tabs."""
    driver, _auth, nav = authenticated_session
    drawer = HelixBotDrawer(driver, timeout=test_config.explicit_wait_seconds)

    # On GC Content (detailed context not yet supported)
    nav.open_and_assert_visible(NavigationPage.NAV_GC_CONTENT, GCContentPage.SEQUENCE_INPUT)
    drawer.open()
    assert "BACKEND PENDING" in drawer.get_text_testid(HelixBotDrawer.STATUS_SUBTITLE)
    gc_banner = drawer.get_text_testid(HelixBotDrawer.CONTEXT_BANNER)
    assert "GC Content" in gc_banner
    drawer.close()

    # Switch to Ligand Docking (supports detailed context -> Waiting for analysis)
    nav.open_and_assert_visible(NavigationPage.NAV_LIGAND_DOCKING, LigandDockingPage.UPLOAD_PROTEIN_BUTTON)
    drawer.open()
    dock_banner = drawer.get_text_testid(HelixBotDrawer.CONTEXT_BANNER)
    assert "Molecular Docking" in dock_banner
    assert dock_banner != gc_banner
    drawer.close()
    assert_zero_severe_console_errors(driver, test_config.secret_values())


# ---------------------------------------------------------------------------
# File Upload UI Presence Tests (2: BA-7G-FILE-001 .. BA-7G-FILE-002)
# ---------------------------------------------------------------------------


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-FILE-001")
def test_ba_7g_file_001_client_side_file_upload_ctas_visible_with_format_hints(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-FILE-001: FASTA Parser, 3D PDB Viewer, and Phylogenetic Tree display upload CTAs and format hints."""
    driver, _auth, nav = authenticated_session

    # FASTA Parser upload CTA
    nav.open_and_assert_visible(NavigationPage.NAV_FASTA_PARSER, FastaParserPage.UPLOAD_BUTTON)
    fasta_btn = nav.get_text_testid(FastaParserPage.UPLOAD_BUTTON)
    assert "Tap to upload FASTA file" in fasta_btn
    assert ".fasta" in fasta_btn

    # 3D PDB Viewer upload CTA
    nav.open_and_assert_visible(NavigationPage.NAV_PDB_VIEWER, PDBViewerPage.UPLOAD_BUTTON)
    pdb_btn = nav.get_text_testid(PDBViewerPage.UPLOAD_BUTTON)
    assert "Tap to upload .pdb file" in pdb_btn
    assert "RCSB Protein Data Bank" in pdb_btn

    # Phylogenetic Tree FASTA upload CTA
    nav.open_and_assert_visible(NavigationPage.NAV_PHYLOGENETIC_TREE, PhylogeneticTreePage.UPLOAD_BUTTON)
    phylo_btn = nav.get_text_testid(PhylogeneticTreePage.UPLOAD_BUTTON)
    assert "Upload FASTA File" in phylo_btn
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-FILE-002")
def test_ba_7g_file_002_structural_tool_file_upload_ctas_visible_with_size_limits(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-FILE-002: Mutant Viewer and Ligand Docking display protein/ligand upload CTAs and limits with 0 API calls."""
    driver, _auth, nav = authenticated_session
    before_api = [u for u in get_performance_resource_urls(driver) if "/api/v1/" in u]

    # Mutant Viewer PDB upload CTA
    nav.open_and_assert_visible(NavigationPage.NAV_MUTANT_VIEWER, MutantViewerPage.UPLOAD_BUTTON)
    mv_btn = nav.get_text_testid(MutantViewerPage.UPLOAD_BUTTON)
    assert "Tap to upload .pdb file" in mv_btn
    assert "max 500 residues" in mv_btn

    # Ligand Docking protein & ligand upload CTAs
    nav.open_and_assert_visible(NavigationPage.NAV_LIGAND_DOCKING, LigandDockingPage.UPLOAD_PROTEIN_BUTTON)
    prot_btn = nav.get_text_testid(LigandDockingPage.UPLOAD_PROTEIN_BUTTON)
    assert "Tap to upload receptor .pdb" in prot_btn
    assert "max 5 MB" in prot_btn

    lig_btn = nav.get_text_testid(LigandDockingPage.UPLOAD_LIGAND_BUTTON)
    assert "Tap to upload ligand" in lig_btn
    assert "max 150 heavy atoms" in lig_btn

    after_api = [u for u in get_performance_resource_urls(driver) if "/api/v1/" in u]
    assert len(after_api) == len(before_api), "Unexpected /api/v1/ request on upload CTA inspection."
    assert_zero_severe_console_errors(driver, test_config.secret_values())
