"""Page Object Models for Mutant Viewer and Ligand Docking tools."""

from __future__ import annotations

from typing import Literal

from e2e.framework.base_page import BasePage


class MutantViewerPage(BasePage):
    UPLOAD_BUTTON = "mutant-upload-button"
    RUN_BUTTON = "mutant-run-button"
    CANCEL_BUTTON = "mutant-cancel-button"
    ERROR = "mutant-error"
    VIEWER_CARD = "mutant-viewer-card"
    TOGGLE_WT = "mutant-toggle-wt"
    TOGGLE_MUTANT = "mutant-toggle-mutant"
    ANIM_PLAY_BUTTON = "mutant-anim-play-button"
    ANIM_RESET_BUTTON = "mutant-anim-reset-button"
    ANIM_PREV_BUTTON = "mutant-anim-prev-button"
    ANIM_NEXT_BUTTON = "mutant-anim-next-button"
    HISTORY_REFRESH_BUTTON = "mutant-history-refresh-button"
    HISTORY_LOAD_MORE_BUTTON = "mutant-history-load-more-button"
    BACKEND_LOG_TOGGLE = "mutant-backend-log-toggle"

    STATIC_TEST_IDS: tuple[str, ...] = (
        UPLOAD_BUTTON,
        RUN_BUTTON,
        CANCEL_BUTTON,
        ERROR,
        VIEWER_CARD,
        TOGGLE_WT,
        TOGGLE_MUTANT,
        ANIM_PLAY_BUTTON,
        ANIM_RESET_BUTTON,
        ANIM_PREV_BUTTON,
        ANIM_NEXT_BUTTON,
        HISTORY_REFRESH_BUTTON,
        HISTORY_LOAD_MORE_BUTTON,
        BACKEND_LOG_TOGGLE,
    )

    @staticmethod
    def residue_chip_id(chain: str, res_seq: int, icode: str = "") -> str:
        chain_part = (chain or "none").lower()
        return f"mutant-residue-{chain_part}-{res_seq}{icode.lower()}"

    @staticmethod
    def target_aa_chip_id(aa_three_letter: str) -> str:
        return f"mutant-target-aa-{aa_three_letter.lower()}"

    @staticmethod
    def history_reopen_id(row_id: str) -> str:
        return f"mutant-history-reopen-{row_id}"

    @staticmethod
    def history_delete_id(row_id: str) -> str:
        return f"mutant-history-delete-{row_id}"


class LigandDockingPage(BasePage):
    UPLOAD_PROTEIN_BUTTON = "docking-upload-protein-button"
    UPLOAD_LIGAND_BUTTON = "docking-upload-ligand-button"
    PROTONATION_PRESERVE = "docking-protonation-preserve"
    PROTONATION_HEURISTIC = "docking-protonation-heuristic"
    PH_INPUT = "docking-ph-input"
    PH_WARNING = "docking-ph-warning"
    TOGGLE_REMOVE_WATERS = "docking-toggle-remove-waters"
    TOGGLE_REMOVE_HET = "docking-toggle-remove-het"
    TOGGLE_RETAIN_COFACTORS = "docking-toggle-retain-cofactors"
    BOX_MODE_REFERENCE = "docking-box-mode-reference"
    BOX_MODE_CUSTOM = "docking-box-mode-custom"
    BOX_MODE_RECEPTOR_CENTER = "docking-box-mode-receptor-center"
    REF_LIGAND_INPUT = "docking-ref-ligand-input"
    BOX_CENTER_X = "docking-box-center-x"
    BOX_CENTER_Y = "docking-box-center-y"
    BOX_CENTER_Z = "docking-box-center-z"
    BOX_SIZE_X = "docking-box-size-x"
    BOX_SIZE_Y = "docking-box-size-y"
    BOX_SIZE_Z = "docking-box-size-z"
    BOX_VOLUME_STATUS = "docking-box-volume-status"
    PREPARE_BUTTON = "docking-prepare-button"
    ERROR = "docking-error"
    PREP_SUMMARY = "docking-prep-summary"
    MODE_ORBIT = "docking-mode-orbit"
    MODE_DRAG = "docking-mode-drag"
    RESET_POSE_BUTTON = "docking-reset-pose-button"
    SAVE_POSE_BUTTON = "docking-save-pose-button"
    RESET_CAMERA_BUTTON = "docking-reset-camera-button"
    RETRY_SCORE_BUTTON = "docking-retry-score-button"
    OPTIMIZE_BUTTON = "docking-optimize-button"
    ACCEPT_OPTIMIZED_BUTTON = "docking-accept-optimized-button"
    REJECT_OPTIMIZED_BUTTON = "docking-reject-optimized-button"
    RESUME_POLL_BUTTON = "docking-resume-poll-button"
    RUN_AUTODOCK_BUTTON = "docking-run-autodock-button"
    CANCEL_AUTODOCK_BUTTON = "docking-cancel-autodock-button"

    STATIC_TEST_IDS: tuple[str, ...] = (
        UPLOAD_PROTEIN_BUTTON,
        UPLOAD_LIGAND_BUTTON,
        PROTONATION_PRESERVE,
        PROTONATION_HEURISTIC,
        PH_INPUT,
        PH_WARNING,
        TOGGLE_REMOVE_WATERS,
        TOGGLE_REMOVE_HET,
        TOGGLE_RETAIN_COFACTORS,
        BOX_MODE_REFERENCE,
        BOX_MODE_CUSTOM,
        BOX_MODE_RECEPTOR_CENTER,
        REF_LIGAND_INPUT,
        BOX_CENTER_X,
        BOX_CENTER_Y,
        BOX_CENTER_Z,
        BOX_SIZE_X,
        BOX_SIZE_Y,
        BOX_SIZE_Z,
        BOX_VOLUME_STATUS,
        PREPARE_BUTTON,
        ERROR,
        PREP_SUMMARY,
        MODE_ORBIT,
        MODE_DRAG,
        RESET_POSE_BUTTON,
        SAVE_POSE_BUTTON,
        RESET_CAMERA_BUTTON,
        RETRY_SCORE_BUTTON,
        OPTIMIZE_BUTTON,
        ACCEPT_OPTIMIZED_BUTTON,
        REJECT_OPTIMIZED_BUTTON,
        RESUME_POLL_BUTTON,
        RUN_AUTODOCK_BUTTON,
        CANCEL_AUTODOCK_BUTTON,
    )

    @staticmethod
    def translate_step_id(
        axis: Literal["x", "y", "z", "X", "Y", "Z"],
        direction: Literal["dec", "inc"],
    ) -> str:
        return f"docking-translate-{axis.lower()}-{direction}"

    @staticmethod
    def rotate_step_id(
        axis: Literal["x", "y", "z", "X", "Y", "Z"],
        direction: Literal["dec", "inc"],
    ) -> str:
        return f"docking-rotate-{axis.lower()}-{direction}"

    @staticmethod
    def exhaustiveness_chip_id(value: int) -> str:
        return f"docking-exhaustiveness-{value}"

    @staticmethod
    def nposes_chip_id(value: int) -> str:
        return f"docking-nposes-{value}"

    @staticmethod
    def pose_load_drag_id(rank: int) -> str:
        return f"docking-pose-load-drag-{rank}"

    @staticmethod
    def saved_pose_load_id(pose_id: str) -> str:
        return f"docking-saved-pose-load-{pose_id}"
