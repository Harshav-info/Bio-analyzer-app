"""Page Object Models for the 4 Advanced dropdown BioAnalyzer tools."""

from __future__ import annotations

import re
from typing import Literal

from e2e.framework.base_page import BasePage


def _slugify_kebab(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")


class FastaParserPage(BasePage):
    UPLOAD_BUTTON = "fasta-upload-button"
    UPLOAD_NEW_BUTTON = "fasta-upload-new-button"
    CLEAR_BUTTON = "fasta-clear-button"
    LIST_RESULT = "fasta-list-result"
    EXPORT_CSV_BUTTON = "fasta-export-csv-button"
    FILTER_INPUT = "fasta-filter-input"
    EXPORT_SELECTED_BUTTON = "fasta-export-selected-button"
    STATS_RESULT = "fasta-stats-result"
    ALIGN_RESULT = "fasta-align-result"
    RUN_ALIGNMENT_BUTTON = "fasta-run-alignment-button"
    EXPORT_ALIGNMENT_BUTTON = "fasta-export-alignment-button"

    STATIC_TEST_IDS: tuple[str, ...] = (
        UPLOAD_BUTTON,
        UPLOAD_NEW_BUTTON,
        CLEAR_BUTTON,
        LIST_RESULT,
        EXPORT_CSV_BUTTON,
        FILTER_INPUT,
        EXPORT_SELECTED_BUTTON,
        STATS_RESULT,
        ALIGN_RESULT,
        RUN_ALIGNMENT_BUTTON,
        EXPORT_ALIGNMENT_BUTTON,
    )

    @staticmethod
    def view_tab_id(view: Literal["list", "stats", "align"]) -> str:
        return f"fasta-view-{view}"

    def switch_view(self, view: Literal["list", "stats", "align"]) -> None:
        self.click_testid(self.view_tab_id(view))


class PDBViewerPage(BasePage):
    UPLOAD_BUTTON = "pdb-upload-button"
    INFO_RESULT = "pdb-info-result"
    VIEWER_CARD = "pdb-viewer-card"

    STATIC_TEST_IDS: tuple[str, ...] = (
        UPLOAD_BUTTON,
        INFO_RESULT,
        VIEWER_CARD,
    )

    @staticmethod
    def style_chip_id(style_key: str) -> str:
        return f"pdb-style-{style_key}"

    @staticmethod
    def color_chip_id(color_key: str) -> str:
        return f"pdb-color-{color_key}"


class MotifFinderPage(BasePage):
    SEQUENCE_INPUT = "motif-sequence-input"
    PATTERN_INPUT = "motif-pattern-input"
    PATTERN_ERROR = "motif-pattern-error"
    MISMATCH_TOGGLE = "motif-mismatch-toggle"
    SEARCH_BUTTON = "motif-search-button"
    CLEAR_BUTTON = "motif-clear-button"
    RESULT = "motif-result"
    EXPORT_BUTTON = "motif-export-button"

    STATIC_TEST_IDS: tuple[str, ...] = (
        SEQUENCE_INPUT,
        PATTERN_INPUT,
        PATTERN_ERROR,
        MISMATCH_TOGGLE,
        SEARCH_BUTTON,
        CLEAR_BUTTON,
        RESULT,
        EXPORT_BUTTON,
    )

    @staticmethod
    def preset_chip_id(motif_name: str) -> str:
        return f"motif-preset-{_slugify_kebab(motif_name)}"

    def search(self, sequence: str, pattern: str, *, toggle_mismatch: bool = False) -> str:
        self.clear_and_type_testid(self.SEQUENCE_INPUT, sequence)
        self.clear_and_type_testid(self.PATTERN_INPUT, pattern)
        if toggle_mismatch:
            self.click_testid(self.MISMATCH_TOGGLE)
        self.click_testid(self.SEARCH_BUTTON)
        return self.get_text_testid(self.RESULT)


class PhylogeneticTreePage(BasePage):
    UPLOAD_BUTTON = "phylo-upload-button"
    LABEL_INPUT = "phylo-label-input"
    SEQUENCE_INPUT = "phylo-sequence-input"
    ERROR = "phylo-error"
    ADD_BUTTON = "phylo-add-button"
    CLEAR_BUTTON = "phylo-clear-button"
    ENTRIES_CARD = "phylo-entries-card"
    BUILD_BUTTON = "phylo-build-button"
    RESULT = "phylo-result"
    EXPORT_BUTTON = "phylo-export-button"
    NEWICK = "phylo-newick"

    STATIC_TEST_IDS: tuple[str, ...] = (
        UPLOAD_BUTTON,
        LABEL_INPUT,
        SEQUENCE_INPUT,
        ERROR,
        ADD_BUTTON,
        CLEAR_BUTTON,
        ENTRIES_CARD,
        BUILD_BUTTON,
        RESULT,
        EXPORT_BUTTON,
        NEWICK,
    )

    @staticmethod
    def remove_entry_id(entry_id: str) -> str:
        return f"phylo-remove-{_slugify_kebab(entry_id)}"

    def add_entry(self, label: str, sequence: str) -> None:
        self.clear_and_type_testid(self.LABEL_INPUT, label)
        self.clear_and_type_testid(self.SEQUENCE_INPUT, sequence)
        self.click_testid(self.ADD_BUTTON)

    def build_tree(self) -> str:
        self.click_testid(self.BUILD_BUTTON)
        return self.get_text_testid(self.NEWICK)
