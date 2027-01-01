"""Page Object Models for main navigation, Advanced dropdown, and HelixBot drawer."""

from __future__ import annotations

from typing import Optional

from e2e.framework.base_page import BasePage


class NavigationPage(BasePage):
    """Encapsulates the primary tab bar and Advanced Tools dropdown for all 15 tools."""

    TAB_BAR = "nav-tab-bar"
    ADVANCED_BUTTON = "nav-advanced-button"
    ADVANCED_MENU = "nav-advanced-menu"
    ADVANCED_CLOSE = "nav-advanced-close"

    # Primary tab bar (11 tools)
    NAV_GC_CONTENT = "nav-gc-content"
    NAV_REVERSE_COMPLEMENT = "nav-reverse-complement"
    NAV_PROTEIN_TRANSLATION = "nav-protein-translation"
    NAV_SEQUENCE_ALIGNMENT = "nav-sequence-alignment"
    NAV_RESTRICTION_ENZYMES = "nav-restriction-enzymes"
    NAV_ORF_FINDER = "nav-orf-finder"
    NAV_PRIMER_DESIGNER = "nav-primer-designer"
    NAV_CODON_USAGE = "nav-codon-usage"
    NAV_MOLECULAR_WEIGHT = "nav-molecular-weight"
    NAV_MUTANT_VIEWER = "nav-mutant-viewer"
    NAV_LIGAND_DOCKING = "nav-ligand-docking"

    # Advanced dropdown (4 tools)
    NAV_FASTA_PARSER = "nav-fasta-parser"
    NAV_PDB_VIEWER = "nav-pdb-viewer"
    NAV_MOTIF_FINDER = "nav-motif-finder"
    NAV_PHYLOGENETIC_TREE = "nav-phylogenetic-tree"

    PRIMARY_TOOL_TABS: tuple[str, ...] = (
        NAV_GC_CONTENT,
        NAV_REVERSE_COMPLEMENT,
        NAV_PROTEIN_TRANSLATION,
        NAV_SEQUENCE_ALIGNMENT,
        NAV_RESTRICTION_ENZYMES,
        NAV_ORF_FINDER,
        NAV_PRIMER_DESIGNER,
        NAV_CODON_USAGE,
        NAV_MOLECULAR_WEIGHT,
        NAV_MUTANT_VIEWER,
        NAV_LIGAND_DOCKING,
    )

    ADVANCED_TOOL_TABS: tuple[str, ...] = (
        NAV_FASTA_PARSER,
        NAV_PDB_VIEWER,
        NAV_MOTIF_FINDER,
        NAV_PHYLOGENETIC_TREE,
    )

    STATIC_TEST_IDS: tuple[str, ...] = (
        TAB_BAR,
        ADVANCED_BUTTON,
        ADVANCED_MENU,
        ADVANCED_CLOSE,
        *PRIMARY_TOOL_TABS,
        *ADVANCED_TOOL_TABS,
    )

    def wait_for_dashboard(self, timeout: Optional[float] = None) -> None:
        self.wait_visible(self.TAB_BAR, timeout=timeout)

    def open_primary_tab(self, nav_test_id: str) -> None:
        if nav_test_id not in self.PRIMARY_TOOL_TABS:
            raise ValueError(f"Unknown primary tab testID: {nav_test_id}")
        self.click_testid(nav_test_id)

    def open_advanced_menu(self) -> None:
        self.click_testid(self.ADVANCED_BUTTON)
        self.wait_visible(self.ADVANCED_MENU)

    def close_advanced_menu(self) -> None:
        self.click_testid(self.ADVANCED_CLOSE)
        self.wait_invisible(self.ADVANCED_MENU)

    def open_advanced_tool(self, nav_test_id: str) -> None:
        if nav_test_id not in self.ADVANCED_TOOL_TABS:
            raise ValueError(f"Unknown advanced tool testID: {nav_test_id}")
        self.open_advanced_menu()
        self.click_testid(nav_test_id)
        self.wait_invisible(self.ADVANCED_MENU)

    def open_tool(self, nav_test_id: str) -> None:
        if nav_test_id in self.PRIMARY_TOOL_TABS:
            self.open_primary_tab(nav_test_id)
        elif nav_test_id in self.ADVANCED_TOOL_TABS:
            self.open_advanced_tool(nav_test_id)
        else:
            raise ValueError(f"Unknown tool navigation testID: {nav_test_id}")

    def open_and_assert_visible(self, nav_test_id: str, marker_test_id: str) -> None:
        """Open a primary or advanced tool and wait for its marker control to become visible."""
        self.open_tool(nav_test_id)
        self.wait_visible(marker_test_id)


class HelixBotDrawer(BasePage):
    """Encapsulates the HelixBot assistant drawer (currently disabled pending backend)."""

    OPEN_BUTTON = "helixbot-open-button"
    OVERLAY = "helixbot-overlay"
    DRAWER = "helixbot-drawer"
    STATUS_SUBTITLE = "helixbot-status-subtitle"
    CLOSE_BUTTON = "helixbot-close-button"
    CONTEXT_BANNER = "helixbot-context-banner"
    MESSAGES = "helixbot-messages"
    INPUT = "helixbot-input"
    SEND_BUTTON = "helixbot-send-button"

    STATIC_TEST_IDS: tuple[str, ...] = (
        OPEN_BUTTON,
        OVERLAY,
        DRAWER,
        STATUS_SUBTITLE,
        CLOSE_BUTTON,
        CONTEXT_BANNER,
        MESSAGES,
        INPUT,
        SEND_BUTTON,
    )

    @staticmethod
    def message_id(role: str, index: int) -> str:
        return f"helixbot-message-{role}-{index}"

    def open(self) -> None:
        self.click_testid(self.OPEN_BUTTON)
        self.wait_visible(self.DRAWER)

    def close(self) -> None:
        self.click_testid(self.CLOSE_BUTTON)
        self.wait_invisible(self.DRAWER)

    def send_message(self, text: str) -> None:
        self.clear_and_type_testid(self.INPUT, text)
        self.click_testid(self.SEND_BUTTON)
