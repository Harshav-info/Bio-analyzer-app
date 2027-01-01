"""Approved live_prod_readonly Batch 3 Forms, Error Handling & Client CRUD Selenium tests.

Inventory cases covered (21, all requires_qa_auth):
Forms (12):
- BA-7G-FORM-001 through BA-7G-FORM-012

Error Handling (6):
- BA-7G-ERR-001 through BA-7G-ERR-006

CRUD Operations (3):
- BA-7G-CRUD-001 through BA-7G-CRUD-003
"""

from __future__ import annotations

import pytest
from selenium.webdriver.remote.webdriver import WebDriver

from e2e.framework.config import TestConfig
from e2e.pages import (
    AuthPage,
    CodonUsagePage,
    GCContentPage,
    LigandDockingPage,
    MolecularWeightPage,
    MotifFinderPage,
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
    get_severe_console_errors,
)


# ---------------------------------------------------------------------------
# Forms Tests (12: BA-7G-FORM-001 .. BA-7G-FORM-012)
# ---------------------------------------------------------------------------


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-FORM-001")
def test_ba_7g_form_001_gc_content_clear_resets_input_result_and_error(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-FORM-001: GC Content Clear button resets sequence input, result card, and errors."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_GC_CONTENT, GCContentPage.SEQUENCE_INPUT)
    gc = GCContentPage(driver, timeout=test_config.explicit_wait_seconds)

    res = gc.analyze("ATGCGGCC")
    assert "75.00%" in res

    gc.click_testid(GCContentPage.CLEAR_BUTTON)
    assert gc.wait_invisible(GCContentPage.RESULT)
    assert (gc.get_attribute_testid(GCContentPage.SEQUENCE_INPUT, "value") or "") == ""
    assert not gc.is_visible("gc-error", timeout=1.0)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-FORM-002")
def test_ba_7g_form_002_reverse_complement_clear_resets_input_and_result(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-FORM-002: Reverse Complement Clear button resets input and hides result card."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_REVERSE_COMPLEMENT, ReverseComplementPage.SEQUENCE_INPUT)
    rc = ReverseComplementPage(driver, timeout=test_config.explicit_wait_seconds)

    res = rc.compute("ATGGCC")
    assert "GGCCAT" in res

    rc.click_testid(ReverseComplementPage.CLEAR_BUTTON)
    assert rc.wait_invisible(ReverseComplementPage.RESULT)
    assert (rc.get_attribute_testid(ReverseComplementPage.SEQUENCE_INPUT, "value") or "") == ""
    assert not rc.is_visible("rc-error", timeout=1.0)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-FORM-003")
def test_ba_7g_form_003_protein_translation_clear_resets_input_and_codon_map(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-FORM-003: Protein Translation Clear button resets input and hides codon map."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_PROTEIN_TRANSLATION, ProteinTranslationPage.SEQUENCE_INPUT)
    tr = ProteinTranslationPage(driver, timeout=test_config.explicit_wait_seconds)

    res = tr.translate("ATGGCTTGGTAA")
    assert "Met" in res and "Ala" in res

    tr.click_testid(ProteinTranslationPage.CLEAR_BUTTON)
    assert tr.wait_invisible(ProteinTranslationPage.RESULT)
    assert (tr.get_attribute_testid(ProteinTranslationPage.SEQUENCE_INPUT, "value") or "") == ""
    assert not tr.is_visible("translate-error", timeout=1.0)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-FORM-004")
def test_ba_7g_form_004_sequence_alignment_clear_resets_both_inputs_and_result(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-FORM-004: Sequence Alignment Clear resets both sequence inputs, error, and result."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_SEQUENCE_ALIGNMENT, SequenceAlignmentPage.SEQ1_INPUT)
    al = SequenceAlignmentPage(driver, timeout=test_config.explicit_wait_seconds)

    res = al.align("ATGCGT", "ATGCTT")
    assert "Alignment Results" in res

    al.click_testid(SequenceAlignmentPage.CLEAR_BUTTON)
    assert al.wait_invisible(SequenceAlignmentPage.RESULT)
    assert (al.get_attribute_testid(SequenceAlignmentPage.SEQ1_INPUT, "value") or "") == ""
    assert (al.get_attribute_testid(SequenceAlignmentPage.SEQ2_INPUT, "value") or "") == ""
    assert not al.is_visible(SequenceAlignmentPage.ERROR, timeout=1.0)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-FORM-005")
def test_ba_7g_form_005_restriction_enzymes_clear_resets_input_and_cut_sites(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-FORM-005: Restriction Enzymes Clear button resets sequence input and cut sites card."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_RESTRICTION_ENZYMES, RestrictionEnzymesPage.SEQUENCE_INPUT)
    re_page = RestrictionEnzymesPage(driver, timeout=test_config.explicit_wait_seconds)

    res = re_page.find_sites("GAATTCGGATCC")
    assert "EcoRI" in res and "BamHI" in res

    re_page.click_testid(RestrictionEnzymesPage.CLEAR_BUTTON)
    assert re_page.wait_invisible(RestrictionEnzymesPage.RESULT)
    assert (re_page.get_attribute_testid(RestrictionEnzymesPage.SEQUENCE_INPUT, "value") or "") == ""
    assert not re_page.is_visible("re-error", timeout=1.0)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-FORM-006")
def test_ba_7g_form_006_orf_finder_clear_resets_input_and_orf_results(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-FORM-006: ORF Finder Clear button resets sequence input and ORF result card."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_ORF_FINDER, ORFFinderPage.SEQUENCE_INPUT)
    orf = ORFFinderPage(driver, timeout=test_config.explicit_wait_seconds)

    res = orf.find_orfs("ATGGCTTGGTAA")
    assert "MAW" in res

    orf.click_testid(ORFFinderPage.CLEAR_BUTTON)
    assert orf.wait_invisible(ORFFinderPage.RESULT)
    assert (orf.get_attribute_testid(ORFFinderPage.SEQUENCE_INPUT, "value") or "") == ""
    assert not orf.is_visible("orf-error", timeout=1.0)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-FORM-007")
def test_ba_7g_form_007_primer_designer_clear_resets_template_and_results(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-FORM-007: Primer Designer Clear resets 80 bp template, best pair, and alternatives."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_PRIMER_DESIGNER, PrimerDesignerPage.SEQUENCE_INPUT)
    pr = PrimerDesignerPage(driver, timeout=test_config.explicit_wait_seconds)

    template_80bp = (
        "CAGTCATGCTCGATGCTGCTAGCTAGTCAGTCTAGCATCGATCGCTAGTCAGTCAGTCAGTCAGTCAGTCCGATCGATCA"
    )
    res = pr.design(template_80bp)
    assert "Forward Primer" in res
    pr.wait_visible(PrimerDesignerPage.ALTERNATIVES)

    pr.click_testid(PrimerDesignerPage.CLEAR_BUTTON)
    assert pr.wait_invisible(PrimerDesignerPage.RESULT)
    assert not pr.is_visible(PrimerDesignerPage.ALTERNATIVES, timeout=1.0)
    assert (pr.get_attribute_testid(PrimerDesignerPage.SEQUENCE_INPUT, "value") or "") == ""
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-FORM-008")
def test_ba_7g_form_008_codon_usage_clear_resets_input_and_codon_table(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-FORM-008: Codon Usage Clear button resets sequence input and codon table."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_CODON_USAGE, CodonUsagePage.SEQUENCE_INPUT)
    cu = CodonUsagePage(driver, timeout=test_config.explicit_wait_seconds)

    res = cu.analyze("ATGGCCGCCTAA")
    assert "ATG" in res

    cu.click_testid(CodonUsagePage.CLEAR_BUTTON)
    assert cu.wait_invisible(CodonUsagePage.RESULT)
    assert (cu.get_attribute_testid(CodonUsagePage.SEQUENCE_INPUT, "value") or "") == ""
    assert not cu.is_visible("codon-error", timeout=1.0)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-FORM-009")
def test_ba_7g_form_009_molecular_weight_clear_resets_input_and_weight_result(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-FORM-009: Molecular Weight Clear button resets sequence input and result card."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_MOLECULAR_WEIGHT, MolecularWeightPage.SEQUENCE_INPUT)
    mw = MolecularWeightPage(driver, timeout=test_config.explicit_wait_seconds)

    res = mw.calculate("ATGC")
    assert "Da" in res

    mw.click_testid(MolecularWeightPage.CLEAR_BUTTON)
    assert mw.wait_invisible(MolecularWeightPage.RESULT)
    assert (mw.get_attribute_testid(MolecularWeightPage.SEQUENCE_INPUT, "value") or "") == ""
    assert not mw.is_visible("mw-error", timeout=1.0)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-FORM-010")
def test_ba_7g_form_010_motif_finder_preset_populates_pattern_and_clear_resets_all(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-FORM-010: Motif Finder preset chip populates custom pattern and Clear resets both fields."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_MOTIF_FINDER, MotifFinderPage.SEQUENCE_INPUT)
    mf = MotifFinderPage(driver, timeout=test_config.explicit_wait_seconds)

    mf.click_testid(MotifFinderPage.preset_chip_id("TATA Box"))
    assert (mf.get_attribute_testid(MotifFinderPage.PATTERN_INPUT, "value") or "") == "TATAAA"

    mf.clear_and_type_testid(MotifFinderPage.SEQUENCE_INPUT, "AAATATAAAGGG")
    mf.click_testid(MotifFinderPage.SEARCH_BUTTON)
    res = mf.get_text_testid(MotifFinderPage.RESULT)
    assert "TATA Box" in res and "Custom Pattern" in res

    mf.click_testid(MotifFinderPage.CLEAR_BUTTON)
    assert mf.wait_invisible(MotifFinderPage.RESULT)
    assert (mf.get_attribute_testid(MotifFinderPage.SEQUENCE_INPUT, "value") or "") == ""
    assert (mf.get_attribute_testid(MotifFinderPage.PATTERN_INPUT, "value") or "") == ""
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-FORM-011")
def test_ba_7g_form_011_ligand_docking_protonation_and_prep_toggles_readonly(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-FORM-011: Ligand Docking protonation mode and prep toggles switch cleanly with 0 API calls."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_LIGAND_DOCKING, LigandDockingPage.PROTONATION_PRESERVE)
    dk = LigandDockingPage(driver, timeout=test_config.explicit_wait_seconds)
    before_api = [u for u in get_performance_resource_urls(driver) if "/api/v1/" in u]

    # Default protonation mode is preserve_input so pH input is hidden
    assert not dk.is_visible(LigandDockingPage.PH_INPUT, timeout=1.0)

    # Switch to Heuristic pH -> pH input and empirical warning appear
    dk.click_testid(LigandDockingPage.PROTONATION_HEURISTIC)
    dk.wait_visible(LigandDockingPage.PH_INPUT)
    assert "Open Babel" in dk.get_text_testid(LigandDockingPage.PH_WARNING)
    dk.clear_and_type_testid(LigandDockingPage.PH_INPUT, "6.8")
    assert (dk.get_attribute_testid(LigandDockingPage.PH_INPUT, "value") or "") == "6.8"

    # Switch back to Preserve Input -> pH input hides
    dk.click_testid(LigandDockingPage.PROTONATION_PRESERVE)
    assert dk.wait_invisible(LigandDockingPage.PH_INPUT)

    # Toggle Remove waters & Remove heteroatoms off and back on
    for toggle_id in (LigandDockingPage.TOGGLE_REMOVE_WATERS, LigandDockingPage.TOGGLE_REMOVE_HET):
        initial_text = dk.get_text_testid(toggle_id)
        dk.click_testid(toggle_id)
        toggled_text = dk.get_text_testid(toggle_id)
        assert toggled_text != initial_text, f"Toggle {toggle_id} did not change checked state."
        dk.click_testid(toggle_id)
        assert dk.get_text_testid(toggle_id) == initial_text

    # Prepare button remains disabled when no files are uploaded
    prep_el = dk.wait_visible(LigandDockingPage.PREPARE_BUTTON)
    assert prep_el.get_attribute("aria-disabled") == "true" or prep_el.get_attribute("disabled") is not None

    after_api = [u for u in get_performance_resource_urls(driver) if "/api/v1/" in u]
    assert len(after_api) == len(before_api), "Unexpected backend /api/v1/ call during docking form toggles."
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-FORM-012")
def test_ba_7g_form_012_ligand_docking_binding_site_mode_switcher(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-FORM-012: Ligand Docking binding-site switcher toggles Reference, Custom Box, and Receptor Center."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_LIGAND_DOCKING, LigandDockingPage.BOX_MODE_REFERENCE)
    dk = LigandDockingPage(driver, timeout=test_config.explicit_wait_seconds)
    before_api = [u for u in get_performance_resource_urls(driver) if "/api/v1/" in u]

    # Reference mode is default
    dk.clear_and_type_testid(LigandDockingPage.REF_LIGAND_INPUT, "BEN")
    assert (dk.get_attribute_testid(LigandDockingPage.REF_LIGAND_INPUT, "value") or "") == "BEN"

    # Switch to Custom Box
    dk.click_testid(LigandDockingPage.BOX_MODE_CUSTOM)
    dk.wait_visible(LigandDockingPage.BOX_CENTER_X)
    dk.wait_visible(LigandDockingPage.BOX_SIZE_X)
    assert not dk.is_visible(LigandDockingPage.REF_LIGAND_INPUT, timeout=1.0)

    # Switch to Receptor Center
    dk.click_testid(LigandDockingPage.BOX_MODE_RECEPTOR_CENTER)
    assert dk.wait_invisible(LigandDockingPage.BOX_CENTER_X)
    page_text = driver.execute_script("return document.body.innerText || '';")
    assert "Exploratory mode" in page_text

    # Switch back to Reference mode -> previous ref ligand text preserved
    dk.click_testid(LigandDockingPage.BOX_MODE_REFERENCE)
    dk.wait_visible(LigandDockingPage.REF_LIGAND_INPUT)
    assert (dk.get_attribute_testid(LigandDockingPage.REF_LIGAND_INPUT, "value") or "") == "BEN"

    after_api = [u for u in get_performance_resource_urls(driver) if "/api/v1/" in u]
    assert len(after_api) == len(before_api), "Unexpected backend /api/v1/ call during box mode switching."
    assert_zero_severe_console_errors(driver, test_config.secret_values())


# ---------------------------------------------------------------------------
# Error Handling Tests (6: BA-7G-ERR-001 .. BA-7G-ERR-006)
# ---------------------------------------------------------------------------


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-ERR-001")
def test_ba_7g_err_001_gc_and_rc_validation_error_recovery_on_valid_edit(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-ERR-001: GC and RevComp inline errors clear on valid edit and recover cleanly on submit."""
    driver, _auth, nav = authenticated_session

    # GC Content: empty error -> valid edit clears error -> calculate succeeds
    nav.open_and_assert_visible(NavigationPage.NAV_GC_CONTENT, GCContentPage.SEQUENCE_INPUT)
    gc = GCContentPage(driver, timeout=test_config.explicit_wait_seconds)
    gc.click_testid(GCContentPage.ANALYZE_BUTTON)
    assert "Enter a DNA sequence" in gc.get_text_testid("gc-error")

    gc.clear_and_type_testid(GCContentPage.SEQUENCE_INPUT, "ATGCGGCC")
    assert gc.wait_invisible("gc-error")
    gc.click_testid(GCContentPage.ANALYZE_BUTTON)
    assert "75.00%" in gc.get_text_testid(GCContentPage.RESULT)

    # Reverse Complement: invalid char error -> valid edit clears error -> compute succeeds
    nav.open_and_assert_visible(NavigationPage.NAV_REVERSE_COMPLEMENT, ReverseComplementPage.SEQUENCE_INPUT)
    rc = ReverseComplementPage(driver, timeout=test_config.explicit_wait_seconds)
    rc.clear_and_type_testid(ReverseComplementPage.SEQUENCE_INPUT, "1234")
    assert "Only A, T, G, C" in rc.get_text_testid("rc-error")

    rc.clear_and_type_testid(ReverseComplementPage.SEQUENCE_INPUT, "ATGGCC")
    assert rc.wait_invisible("rc-error")
    rc.click_testid(ReverseComplementPage.COMPUTE_BUTTON)
    assert "GGCCAT" in rc.get_text_testid(ReverseComplementPage.RESULT)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-ERR-002")
def test_ba_7g_err_002_alignment_error_clears_on_edit_and_recovers(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-ERR-002: Sequence Alignment error clears immediately on editing second sequence and recovers."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_SEQUENCE_ALIGNMENT, SequenceAlignmentPage.SEQ1_INPUT)
    al = SequenceAlignmentPage(driver, timeout=test_config.explicit_wait_seconds)

    al.clear_and_type_testid(SequenceAlignmentPage.SEQ1_INPUT, "ATGCGT")
    al.click_testid(SequenceAlignmentPage.RUN_BUTTON)
    assert "Enter both sequences" in al.get_text_testid(SequenceAlignmentPage.ERROR)

    al.clear_and_type_testid(SequenceAlignmentPage.SEQ2_INPUT, "ATGCGT")
    assert al.wait_invisible(SequenceAlignmentPage.ERROR)

    al.click_testid(SequenceAlignmentPage.RUN_BUTTON)
    res = al.get_text_testid(SequenceAlignmentPage.RESULT)
    assert "100.0%" in res
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-ERR-003")
def test_ba_7g_err_003_motif_pattern_error_recovers_to_graceful_zero_motif_state(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-ERR-003: Motif pattern error clears on edit and recovers to graceful zero-motif state."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_MOTIF_FINDER, MotifFinderPage.SEQUENCE_INPUT)
    mf = MotifFinderPage(driver, timeout=test_config.explicit_wait_seconds)

    mf.clear_and_type_testid(MotifFinderPage.SEQUENCE_INPUT, "AAAAAAAAAAAA")
    mf.clear_and_type_testid(MotifFinderPage.PATTERN_INPUT, "123!")
    mf.click_testid(MotifFinderPage.SEARCH_BUTTON)
    assert "Invalid pattern characters" in mf.get_text_testid(MotifFinderPage.PATTERN_ERROR)

    mf.clear_and_type_testid(MotifFinderPage.PATTERN_INPUT, "CCCCCCCC")
    assert mf.wait_invisible(MotifFinderPage.PATTERN_ERROR)

    mf.click_testid(MotifFinderPage.SEARCH_BUTTON)
    res = mf.get_text_testid(MotifFinderPage.RESULT)
    assert "0 motifs found" in res
    assert "No motifs found in this sequence." in res
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-ERR-004")
def test_ba_7g_err_004_primer_designer_error_recovers_to_no_suitable_pair_card(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-ERR-004: Primer Designer <40 bp error recovers to graceful primer-no-result rejection summary."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_PRIMER_DESIGNER, PrimerDesignerPage.SEQUENCE_INPUT)
    pr = PrimerDesignerPage(driver, timeout=test_config.explicit_wait_seconds)

    pr.clear_and_type_testid(PrimerDesignerPage.SEQUENCE_INPUT, "ATGCATGC")
    pr.click_testid(PrimerDesignerPage.DESIGN_BUTTON)
    assert "Need at least 40 bp" in pr.get_text_testid("primer-error")

    # Replace with 60 bp poly-A homopolymer: valid DNA >=40 bp, but 0% GC fails primer criteria gracefully
    pr.clear_and_type_testid(PrimerDesignerPage.SEQUENCE_INPUT, "A" * 60)
    assert pr.wait_invisible("primer-error")
    pr.click_testid(PrimerDesignerPage.DESIGN_BUTTON)

    no_res = pr.get_text_testid(PrimerDesignerPage.NO_RESULT)
    assert "No Suitable Primer Pairs" in no_res
    assert "Rejected reasons:" in no_res
    assert not pr.is_visible(PrimerDesignerPage.RESULT, timeout=1.0)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-ERR-005")
def test_ba_7g_err_005_phylo_error_clears_on_edit_and_recovers_on_valid_add(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-ERR-005: Phylogenetic Tree validation error clears on typing and recovers on valid add."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_PHYLOGENETIC_TREE, PhylogeneticTreePage.LABEL_INPUT)
    ph = PhylogeneticTreePage(driver, timeout=test_config.explicit_wait_seconds)

    ph.add_entry("BadSeq", "12345")
    assert "Only A, T, G, C, and - gap characters allowed" in ph.get_text_testid(PhylogeneticTreePage.ERROR)

    ph.clear_and_type_testid(PhylogeneticTreePage.SEQUENCE_INPUT, "ATGCGT")
    assert ph.wait_invisible(PhylogeneticTreePage.ERROR)

    ph.clear_and_type_testid(PhylogeneticTreePage.LABEL_INPUT, "Recovered_A")
    ph.click_testid(PhylogeneticTreePage.ADD_BUTTON)
    entries_text = ph.get_text_testid(PhylogeneticTreePage.ENTRIES_CARD)
    assert "Recovered_A" in entries_text and "Sequences (1/20)" in entries_text
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-ERR-006")
def test_ba_7g_err_006_authenticated_unknown_subpath_recovers_via_spa_fallback(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-ERR-006: Unknown subpath while authenticated recovers to BioAnalyzer workspace via 404.html SPA fallback."""
    driver, _auth, nav = authenticated_session
    base = test_config.base_url.rstrip("/") + "/"
    unknown_url = f"{base}nonexistent-tool-404-check"

    driver.get(unknown_url)
    nav.wait_for_document_ready()
    nav.wait_for_dashboard()
    nav.wait_visible(GCContentPage.SEQUENCE_INPUT)

    # Ignore ONLY the expected GitHub Pages HTTP 404 navigation log for unknown_url;
    # fail on every JS error or other asset/network error.
    severe = get_severe_console_errors(driver, test_config.secret_values())
    unexpected = [
        entry
        for entry in severe
        if not (
            str(entry.get("source", "")).lower() == "network"
            and str(entry.get("message", "")).startswith(f"{unknown_url} ")
            and "404" in str(entry.get("message", ""))
        )
    ]
    assert unexpected == [], f"Unexpected SEVERE browser console errors: {unexpected}"


# ---------------------------------------------------------------------------
# Client-Side CRUD Tests (3: BA-7G-CRUD-001 .. BA-7G-CRUD-003)
# ---------------------------------------------------------------------------


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-CRUD-001")
def test_ba_7g_crud_001_phylo_create_explicit_auto_label_and_reject_duplicate(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-CRUD-001: Phylogenetic Tree creates explicit & auto-labeled entries and rejects duplicates."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_PHYLOGENETIC_TREE, PhylogeneticTreePage.LABEL_INPUT)
    ph = PhylogeneticTreePage(driver, timeout=test_config.explicit_wait_seconds)

    # Create first entry with explicit label -> Build Tree stays hidden (<2 sequences)
    ph.add_entry("Species_A", "ATGCGT")
    entries_1 = ph.get_text_testid(PhylogeneticTreePage.ENTRIES_CARD)
    assert "Sequences (1/20)" in entries_1 and "Species_A" in entries_1
    assert not ph.is_visible(PhylogeneticTreePage.BUILD_BUTTON, timeout=1.0)

    # Create second entry with blank label -> auto-assigned "Seq2" and Build Tree appears
    ph.clear_and_type_testid(PhylogeneticTreePage.LABEL_INPUT, "")
    ph.clear_and_type_testid(PhylogeneticTreePage.SEQUENCE_INPUT, "ATGCTT")
    ph.click_testid(PhylogeneticTreePage.ADD_BUTTON)
    entries_2 = ph.get_text_testid(PhylogeneticTreePage.ENTRIES_CARD)
    assert "Sequences (2/20)" in entries_2 and "Seq2" in entries_2
    ph.wait_visible(PhylogeneticTreePage.BUILD_BUTTON)

    # Reject duplicate label
    ph.add_entry("Species_A", "ATGCGG")
    assert 'Duplicate label "Species_A"' in ph.get_text_testid(PhylogeneticTreePage.ERROR)
    assert "Sequences (2/20)" in ph.get_text_testid(PhylogeneticTreePage.ENTRIES_CARD)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-CRUD-002")
def test_ba_7g_crud_002_phylo_delete_single_row_invalidates_tree_and_rebuilds(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-CRUD-002: Deleting one Phylogenetic Tree row invalidates tree and updates rebuilt Newick."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_PHYLOGENETIC_TREE, PhylogeneticTreePage.LABEL_INPUT)
    ph = PhylogeneticTreePage(driver, timeout=test_config.explicit_wait_seconds)

    ph.add_entry("Alpha", "ATGCGT")
    ph.add_entry("Beta", "ATGCTT")
    ph.add_entry("Gamma", "TTGCGT")

    newick_3 = ph.build_tree()
    for taxon in ("Alpha", "Beta", "Gamma"):
        assert taxon in newick_3

    # Delete middle row "Beta" -> tree invalidates and count drops to 2/20
    ph.click_testid(PhylogeneticTreePage.remove_entry_id("Beta"))
    assert ph.wait_invisible(PhylogeneticTreePage.RESULT)
    entries_after = ph.get_text_testid(PhylogeneticTreePage.ENTRIES_CARD)
    assert "Sequences (2/20)" in entries_after
    assert "Alpha" in entries_after and "Gamma" in entries_after
    assert "Beta" not in entries_after

    # Rebuild tree with remaining 2 taxa
    newick_2 = ph.build_tree()
    assert "Alpha" in newick_2 and "Gamma" in newick_2 and "Beta" not in newick_2
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-7G-CRUD-003")
def test_ba_7g_crud_003_phylo_clear_all_removes_entries_and_restores_empty_state(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-7G-CRUD-003: Phylogenetic Tree Clear All removes all rows and tree and restores empty guide."""
    driver, _auth, nav = authenticated_session
    nav.open_and_assert_visible(NavigationPage.NAV_PHYLOGENETIC_TREE, PhylogeneticTreePage.LABEL_INPUT)
    ph = PhylogeneticTreePage(driver, timeout=test_config.explicit_wait_seconds)

    ph.add_entry("Tax1", "ATGCGT")
    ph.add_entry("Tax2", "ATGCTT")
    ph.build_tree()
    ph.wait_visible(PhylogeneticTreePage.RESULT)

    ph.click_testid(PhylogeneticTreePage.CLEAR_BUTTON)
    assert ph.wait_invisible(PhylogeneticTreePage.ENTRIES_CARD)
    assert ph.wait_invisible(PhylogeneticTreePage.RESULT)
    page_text = driver.execute_script("return document.body.innerText || '';")
    assert "How It Works" in page_text
    assert_zero_severe_console_errors(driver, test_config.secret_values())
