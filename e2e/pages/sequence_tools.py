"""Page Object Models for the 9 primary sequence-analysis BioAnalyzer tools."""

from __future__ import annotations

from e2e.framework.base_page import BasePage


class GCContentPage(BasePage):
    SEQUENCE_INPUT = "gc-sequence-input"
    ANALYZE_BUTTON = "gc-analyze-button"
    CLEAR_BUTTON = "gc-clear-button"
    RESULT = "gc-result"
    EXPORT_BUTTON = "gc-export-button"

    STATIC_TEST_IDS: tuple[str, ...] = (
        SEQUENCE_INPUT,
        ANALYZE_BUTTON,
        CLEAR_BUTTON,
        RESULT,
        EXPORT_BUTTON,
    )

    def analyze(self, sequence: str) -> str:
        self.clear_and_type_testid(self.SEQUENCE_INPUT, sequence)
        self.click_testid(self.ANALYZE_BUTTON)
        return self.get_text_testid(self.RESULT)


class ReverseComplementPage(BasePage):
    SEQUENCE_INPUT = "rc-sequence-input"
    COMPUTE_BUTTON = "rc-compute-button"
    CLEAR_BUTTON = "rc-clear-button"
    RESULT = "rc-result"
    EXPORT_BUTTON = "rc-export-button"

    STATIC_TEST_IDS: tuple[str, ...] = (
        SEQUENCE_INPUT,
        COMPUTE_BUTTON,
        CLEAR_BUTTON,
        RESULT,
        EXPORT_BUTTON,
    )

    def compute(self, sequence: str) -> str:
        self.clear_and_type_testid(self.SEQUENCE_INPUT, sequence)
        self.click_testid(self.COMPUTE_BUTTON)
        return self.get_text_testid(self.RESULT)


class ProteinTranslationPage(BasePage):
    SEQUENCE_INPUT = "translate-sequence-input"
    RUN_BUTTON = "translate-run-button"
    CLEAR_BUTTON = "translate-clear-button"
    RESULT = "translate-result"
    EXPORT_BUTTON = "translate-export-button"

    STATIC_TEST_IDS: tuple[str, ...] = (
        SEQUENCE_INPUT,
        RUN_BUTTON,
        CLEAR_BUTTON,
        RESULT,
        EXPORT_BUTTON,
    )

    def translate(self, sequence: str) -> str:
        self.clear_and_type_testid(self.SEQUENCE_INPUT, sequence)
        self.click_testid(self.RUN_BUTTON)
        return self.get_text_testid(self.RESULT)


class SequenceAlignmentPage(BasePage):
    SEQ1_INPUT = "align-seq1-input"
    SEQ2_INPUT = "align-seq2-input"
    ERROR = "align-error"
    RUN_BUTTON = "align-run-button"
    CLEAR_BUTTON = "align-clear-button"
    RESULT = "align-result"
    EXPORT_BUTTON = "align-export-button"

    STATIC_TEST_IDS: tuple[str, ...] = (
        SEQ1_INPUT,
        SEQ2_INPUT,
        ERROR,
        RUN_BUTTON,
        CLEAR_BUTTON,
        RESULT,
        EXPORT_BUTTON,
    )

    def align(self, seq1: str, seq2: str) -> str:
        self.clear_and_type_testid(self.SEQ1_INPUT, seq1)
        self.clear_and_type_testid(self.SEQ2_INPUT, seq2)
        self.click_testid(self.RUN_BUTTON)
        return self.get_text_testid(self.RESULT)


class RestrictionEnzymesPage(BasePage):
    SEQUENCE_INPUT = "re-sequence-input"
    FIND_BUTTON = "re-find-button"
    CLEAR_BUTTON = "re-clear-button"
    RESULT = "re-result"
    EXPORT_BUTTON = "re-export-button"

    STATIC_TEST_IDS: tuple[str, ...] = (
        SEQUENCE_INPUT,
        FIND_BUTTON,
        CLEAR_BUTTON,
        RESULT,
        EXPORT_BUTTON,
    )

    def find_sites(self, sequence: str) -> str:
        self.clear_and_type_testid(self.SEQUENCE_INPUT, sequence)
        self.click_testid(self.FIND_BUTTON)
        return self.get_text_testid(self.RESULT)


class ORFFinderPage(BasePage):
    SEQUENCE_INPUT = "orf-sequence-input"
    FIND_BUTTON = "orf-find-button"
    CLEAR_BUTTON = "orf-clear-button"
    RESULT = "orf-result"
    EXPORT_BUTTON = "orf-export-button"

    STATIC_TEST_IDS: tuple[str, ...] = (
        SEQUENCE_INPUT,
        FIND_BUTTON,
        CLEAR_BUTTON,
        RESULT,
        EXPORT_BUTTON,
    )

    def find_orfs(self, sequence: str) -> str:
        self.clear_and_type_testid(self.SEQUENCE_INPUT, sequence)
        self.click_testid(self.FIND_BUTTON)
        return self.get_text_testid(self.RESULT)


class PrimerDesignerPage(BasePage):
    SEQUENCE_INPUT = "primer-sequence-input"
    DESIGN_BUTTON = "primer-design-button"
    CLEAR_BUTTON = "primer-clear-button"
    NO_RESULT = "primer-no-result"
    RESULT = "primer-result"
    EXPORT_BUTTON = "primer-export-button"
    ALTERNATIVES = "primer-alternatives"

    STATIC_TEST_IDS: tuple[str, ...] = (
        SEQUENCE_INPUT,
        DESIGN_BUTTON,
        CLEAR_BUTTON,
        NO_RESULT,
        RESULT,
        EXPORT_BUTTON,
        ALTERNATIVES,
    )

    def design(self, sequence: str) -> str:
        self.clear_and_type_testid(self.SEQUENCE_INPUT, sequence)
        self.click_testid(self.DESIGN_BUTTON)
        return self.get_text_testid(self.RESULT)


class CodonUsagePage(BasePage):
    SEQUENCE_INPUT = "codon-sequence-input"
    ANALYZE_BUTTON = "codon-analyze-button"
    CLEAR_BUTTON = "codon-clear-button"
    RESULT = "codon-result"
    EXPORT_BUTTON = "codon-export-button"

    STATIC_TEST_IDS: tuple[str, ...] = (
        SEQUENCE_INPUT,
        ANALYZE_BUTTON,
        CLEAR_BUTTON,
        RESULT,
        EXPORT_BUTTON,
    )

    def analyze(self, sequence: str) -> str:
        self.clear_and_type_testid(self.SEQUENCE_INPUT, sequence)
        self.click_testid(self.ANALYZE_BUTTON)
        return self.get_text_testid(self.RESULT)


class MolecularWeightPage(BasePage):
    SEQUENCE_INPUT = "mw-sequence-input"
    CALCULATE_BUTTON = "mw-calculate-button"
    CLEAR_BUTTON = "mw-clear-button"
    RESULT = "mw-result"
    EXPORT_BUTTON = "mw-export-button"

    STATIC_TEST_IDS: tuple[str, ...] = (
        SEQUENCE_INPUT,
        CALCULATE_BUTTON,
        CLEAR_BUTTON,
        RESULT,
        EXPORT_BUTTON,
    )

    def calculate(self, sequence: str) -> str:
        self.clear_and_type_testid(self.SEQUENCE_INPUT, sequence)
        self.click_testid(self.CALCULATE_BUTTON)
        return self.get_text_testid(self.RESULT)
