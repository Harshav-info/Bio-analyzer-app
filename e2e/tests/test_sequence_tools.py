"""Approved live_prod_readonly Selenium tests for the 9 primary sequence tools.

Inventory cases covered (10):
- BA-GC-011
- BA-RC-007
- BA-RC-008
- BA-TR-010
- BA-AL-011
- BA-RE-009
- BA-ORF-016
- BA-PR-017
- BA-CU-007
- BA-MW-008
"""

from __future__ import annotations

import pytest
from selenium.webdriver.remote.webdriver import WebDriver

from e2e.framework.config import TestConfig
from e2e.pages import (
    AuthPage,
    CodonUsagePage,
    GCContentPage,
    MolecularWeightPage,
    NavigationPage,
    ORFFinderPage,
    PrimerDesignerPage,
    ProteinTranslationPage,
    RestrictionEnzymesPage,
    ReverseComplementPage,
    SequenceAlignmentPage,
)
from e2e.tests._helpers import assert_zero_severe_console_errors


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-GC-011")
def test_ba_gc_011_gc_content_calculation_and_clear(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-GC-011: GC tab computes ATGCGGCC -> 75.00% GC, 25.00% AT, 8, 28 °C, Wallace note; Clear resets."""
    driver, _, nav = authenticated_session
    nav.open_primary_tab(NavigationPage.NAV_GC_CONTENT)
    page = GCContentPage(driver, timeout=test_config.explicit_wait_seconds)

    text = page.analyze("ATGCGGCC")
    assert "75.00%" in text
    assert "25.00%" in text
    assert "8" in text
    assert "28 °C" in text
    assert "Wallace rule (<14 bp, approx.)" in text

    page.click_testid(GCContentPage.CLEAR_BUTTON)
    assert (page.get_attribute_testid(GCContentPage.SEQUENCE_INPUT, "value") or "") == ""
    assert page.wait_invisible(GCContentPage.RESULT)
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-RC-007")
def test_ba_rc_007_reverse_complement_computes_cleaned_original_and_rc(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-RC-007: RevComp tab cleans 'atg gcc' -> Original 'ATGGCC' and RC 'GGCCAT' with 0 errors."""
    driver, _, nav = authenticated_session
    nav.open_primary_tab(NavigationPage.NAV_REVERSE_COMPLEMENT)
    page = ReverseComplementPage(driver, timeout=test_config.explicit_wait_seconds)

    text = page.compute("atg gcc")
    assert "ATGGCC" in text
    assert "GGCCAT" in text
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-RC-008")
def test_ba_rc_008_tab_switch_away_and_back_preserves_responsiveness(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-RC-008: Switching RevComp -> GC -> RevComp remounts cleanly and computes ATGC -> GCAT."""
    driver, _, nav = authenticated_session
    nav.open_primary_tab(NavigationPage.NAV_REVERSE_COMPLEMENT)
    page = ReverseComplementPage(driver, timeout=test_config.explicit_wait_seconds)
    assert "GGCCAT" in page.compute("ATGGCC")

    nav.open_primary_tab(NavigationPage.NAV_GC_CONTENT)
    nav.open_primary_tab(NavigationPage.NAV_REVERSE_COMPLEMENT)
    text = page.compute("ATGC")
    assert "GCAT" in text
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-TR-010")
def test_ba_tr_010_protein_translation_met_ala_trp_stop(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-TR-010: Protein tab translates ATGGCTTGGTAA -> Met-Ala-Trp-Stop (3 aa) with 0 errors."""
    driver, _, nav = authenticated_session
    nav.open_primary_tab(NavigationPage.NAV_PROTEIN_TRANSLATION)
    page = ProteinTranslationPage(driver, timeout=test_config.explicit_wait_seconds)

    text = page.translate("ATGGCTTGGTAA")
    for token in ("Met", "Ala", "Trp", "Stop", "3"):
        assert token in text, f"Expected '{token}' in translation output: {text}"
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-AL-011")
def test_ba_al_011_sequence_alignment_nw_score_identity_and_gap(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-AL-011: Align tab aligns ATGCGT vs ATGGCGT with NW score, identity%, and 1 '-' gap."""
    driver, _, nav = authenticated_session
    nav.open_primary_tab(NavigationPage.NAV_SEQUENCE_ALIGNMENT)
    page = SequenceAlignmentPage(driver, timeout=test_config.explicit_wait_seconds)

    text = page.align("ATGCGT", "ATGGCGT")
    assert "ATGGCGT" in text
    assert "-" in text
    assert "85.7%" in text
    assert "6" in text
    assert "4" in text
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-RE-009")
def test_ba_re_009_restriction_enzymes_hits_and_zero_sites_reset(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-RE-009: Enzymes tab detects EcoRI/BamHI/HindIII and clears hits on poly-A."""
    driver, _, nav = authenticated_session
    nav.open_primary_tab(NavigationPage.NAV_RESTRICTION_ENZYMES)
    page = RestrictionEnzymesPage(driver, timeout=test_config.explicit_wait_seconds)

    hits_text = page.find_sites("AAAGAATTCGGATCCAAGCTTAAA")
    for token in ("EcoRI", "BamHI", "HindIII", "site: 4", "site: 10", "site: 16"):
        assert token in hits_text, f"Expected '{token}' in restriction output: {hits_text}"

    page.clear_and_type_testid(RestrictionEnzymesPage.SEQUENCE_INPUT, "AAAAAAAAAAAAAAAA")
    page.click_testid(RestrictionEnzymesPage.FIND_BUTTON)
    zero_text = page.wait_text_changes(RestrictionEnzymesPage.RESULT, hits_text)
    for enzyme in ("EcoRI", "BamHI", "HindIII"):
        assert enzyme not in zero_text, f"Stale enzyme hit {enzyme} remained on poly-A."
    assert "0 hits" in zero_text or "no recognition sites found" in zero_text.lower()
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-ORF-016")
def test_ba_orf_016_six_frame_orf_finder_and_incomplete_orf_note(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-ORF-016: ORF tab renders +1, 1-12, MAW for complete ORF and notes incomplete ORFs excluded."""
    driver, _, nav = authenticated_session
    nav.open_primary_tab(NavigationPage.NAV_ORF_FINDER)
    page = ORFFinderPage(driver, timeout=test_config.explicit_wait_seconds)

    orf_text = page.find_orfs("ATGGCTTGGTAA")
    assert "+1" in orf_text
    assert "1–12" in orf_text or "1-12" in orf_text
    assert "12 bp" in orf_text
    assert "3 aa" in orf_text
    assert "MAW" in orf_text

    page.clear_and_type_testid(ORFFinderPage.SEQUENCE_INPUT, "ATGGCTGCTGCT")
    page.click_testid(ORFFinderPage.FIND_BUTTON)
    no_stop_text = page.wait_text_changes(ORFFinderPage.RESULT, orf_text)
    assert "0 ORFs" in no_stop_text
    assert "no complete" in no_stop_text.lower()

    # The incomplete-ORF disclosure lives in the ORF header card (App.tsx:771)
    page_text = driver.execute_script("return document.body.innerText || '';").lower()
    assert "incomplete orfs without a stop codon are not included" in page_text
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-PR-017")
def test_ba_pr_017_primer_designer_best_pair_alternatives_and_disclaimer(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-PR-017: Primer tab designs best pair, alternatives, and displays heuristic Tm disclaimer."""
    driver, _, nav = authenticated_session
    nav.open_primary_tab(NavigationPage.NAV_PRIMER_DESIGNER)
    page = PrimerDesignerPage(driver, timeout=test_config.explicit_wait_seconds)

    # Independently verified against App.tsx designPrimers(): yields bestPair
    # (Fwd AGTCATGCTCGATGCTGCTAGC, Rev GATCGGACTGACTGACTGACTG, Tm 56.7°C, ΔTm 0.0°C)
    # and 4 alternative pairs.
    template_80bp = (
        "CAGTCATGCTCGATGCTGCTAGCTAGTCAGTCTAGCATCGATCGCTAGTCAGTCAGTCAGTCAGTCAGTCCGATCGATCA"
    )
    text = page.design(template_80bp)
    assert "Forward Primer" in text
    assert "Reverse Primer" in text
    assert "AGTCATGCTCGATGCTGCTAGC" in text
    assert "GATCGGACTGACTGACTGACTG" in text
    assert "ΔTm" in text and "0.0 °C" in text

    alts_text = page.get_text_testid(PrimerDesignerPage.ALTERNATIVES)
    assert "Alternative Pairs" in alts_text

    page_text = driver.execute_script("return document.body.innerText || '';")
    assert "Basic Tm" in page_text and "heuristic" in page_text.lower()
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-CU-007")
def test_ba_cu_007_codon_usage_percentages_and_remainder_notice(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-CU-007: Codon tab renders GCT (75%) / ATG (25%) and displays 1 leftover base note for 7 bp."""
    driver, _, nav = authenticated_session
    nav.open_primary_tab(NavigationPage.NAV_CODON_USAGE)
    page = CodonUsagePage(driver, timeout=test_config.explicit_wait_seconds)

    text = page.analyze("ATGGCTGCTGCT")
    assert "GCT" in text and "75" in text
    assert "ATG" in text and "25" in text

    page.clear_and_type_testid(CodonUsagePage.SEQUENCE_INPUT, "ATGGCTA")
    page.click_testid(CodonUsagePage.ANALYZE_BUTTON)
    rem_text = page.wait_text_changes(CodonUsagePage.RESULT, text)
    assert "1 trailing base" in rem_text.lower() or "excluded (incomplete codon)" in rem_text.lower()
    assert_zero_severe_console_errors(driver, test_config.secret_values())


@pytest.mark.live_prod_readonly
@pytest.mark.requires_qa_auth
@pytest.mark.case_id("BA-MW-008")
def test_ba_mw_008_molecular_weight_ssdna_dsdna_and_anhydrous_note(
    authenticated_session: tuple[WebDriver, AuthPage, NavigationPage],
    test_config: TestConfig,
) -> None:
    """BA-MW-008: MW tab displays ssDNA ~1173.8 Da / 1.17 kDa, dsDNA ~2347.7 Da / 2.35 kDa, anhydrous note."""
    driver, _, nav = authenticated_session
    nav.open_primary_tab(NavigationPage.NAV_MOLECULAR_WEIGHT)
    page = MolecularWeightPage(driver, timeout=test_config.explicit_wait_seconds)

    text = page.calculate("ATGC")
    # MWTab renders ssDNA/dsDNA StatCards in kDa (1.17 kDa, 2.35 kDa) and per-base Da rows
    assert "4 bp" in text
    assert "1.17 kDa" in text
    assert "2.35 kDa" in text
    for per_base_da in ("313.2 Da", "304.2 Da", "329.2 Da", "289.2 Da"):
        assert per_base_da in text, f"Expected per-base mass '{per_base_da}' in MW output: {text}"
    assert "anhydrous dNMP residue masses" in text
    assert_zero_severe_console_errors(driver, test_config.secret_values())
