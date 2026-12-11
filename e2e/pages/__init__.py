"""Page Object Models for BioAnalyzer authentication, navigation, and all 15 tools."""

from .advanced_tools import (
    FastaParserPage,
    MotifFinderPage,
    PDBViewerPage,
    PhylogeneticTreePage,
)
from .auth_page import AuthPage
from .navigation_page import HelixBotDrawer, NavigationPage
from .sequence_tools import (
    CodonUsagePage,
    GCContentPage,
    MolecularWeightPage,
    ORFFinderPage,
    PrimerDesignerPage,
    ProteinTranslationPage,
    RestrictionEnzymesPage,
    ReverseComplementPage,
    SequenceAlignmentPage,
)
from .structural_tools import LigandDockingPage, MutantViewerPage

ALL_PAGE_CLASSES = (
    AuthPage,
    NavigationPage,
    HelixBotDrawer,
    GCContentPage,
    ReverseComplementPage,
    ProteinTranslationPage,
    SequenceAlignmentPage,
    RestrictionEnzymesPage,
    ORFFinderPage,
    PrimerDesignerPage,
    CodonUsagePage,
    MolecularWeightPage,
    FastaParserPage,
    PDBViewerPage,
    MotifFinderPage,
    PhylogeneticTreePage,
    MutantViewerPage,
    LigandDockingPage,
)

__all__ = [
    "ALL_PAGE_CLASSES",
    "AuthPage",
    "CodonUsagePage",
    "FastaParserPage",
    "GCContentPage",
    "HelixBotDrawer",
    "LigandDockingPage",
    "MolecularWeightPage",
    "MotifFinderPage",
    "MutantViewerPage",
    "NavigationPage",
    "ORFFinderPage",
    "PDBViewerPage",
    "PhylogeneticTreePage",
    "PrimerDesignerPage",
    "ProteinTranslationPage",
    "RestrictionEnzymesPage",
    "ReverseComplementPage",
    "SequenceAlignmentPage",
]
