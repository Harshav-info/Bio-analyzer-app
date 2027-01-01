"""Canonical report models, inventory reconciliation, and Phase 7A approval-gate math."""

from __future__ import annotations

import json
import platform
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Optional

import pytest
import selenium

from e2e.framework.logging_utils import redact_secrets

SCHEMA_VERSION = "1.0.0"

# Six mutually exclusive Phase 7A outcomes (docs/phase7/testing-architecture.md:58-68)
VALID_OUTCOMES: frozenset[str] = frozenset(
    {"passed", "failed_app", "failed_infra", "blocked", "skipped", "flaky"}
)

# Exact 3 approved PARTIAL cases from Phase 7B.4 audit
PARTIAL_COVERAGE_REGISTRY: dict[str, str] = {
    "BA-FA-009": (
        "FastaTab uses file-picker-only upload (expo-document-picker) with no text paste box; "
        "live E2E verifies Advanced navigation, upload CTA, title, and 0 console errors, "
        "while 3-record paste and List/Stats parsing are covered offline."
    ),
    "BA-DK-019": (
        "Camera Orbit and Drag Ligand controls mount only after backend /api/v1/docking/prepare "
        "(forbidden in live_prod_readonly); live E2E verifies pre-prepare controls, Custom Box "
        "X=3 5-40 A validation, Heuristic pH warning, Vina disclaimer, and 0 console errors."
    ),
    "BA-SEC-006": (
        "Substitutes Phylogenetic Tree free-text header input (phylo-label-input) for absent "
        "FASTA paste box alongside GC input and HelixBot chat; verifies JS non-execution "
        "(window.__xss === None) across all three surfaces."
    ),
}

# Approved Phase 7A Zero-Tolerance categories mapped to live_prod_readonly Selenium IDs
ZERO_TOLERANCE_CASE_IDS: dict[str, str] = {
    "BA-AUTH-001": "Authentication bypass",
    "BA-AUTH-002": "Authentication bypass",
    "BA-AUTH-007": "Authentication bypass",
    "BA-AUTH-008": "Authentication bypass",
    "BA-DEP-003": "Live-site verification failure",
    "BA-RESP-004": "Live-site verification failure",
    "BA-SEC-006": "Security / XSS execution",
    "BA-SEC-009": "Security / HTTPS mixed-content",
}

DEFAULT_INVENTORY_PATH = (
    Path(__file__).resolve().parents[2] / "docs" / "phase7" / "test-inventory.json"
)


def load_approved_live_selenium_inventory(
    inventory_path: Path = DEFAULT_INVENTORY_PATH,
) -> dict[str, dict[str, Any]]:
    """Read the approved 38 live_prod_readonly Selenium cases without modifying the file."""
    raw = json.loads(inventory_path.read_text(encoding="utf-8"))
    cases = raw["cases"] if isinstance(raw, dict) else raw
    result: dict[str, dict[str, Any]] = {}
    for entry in cases:
        if (
            entry.get("execution_target") == "live_prod_readonly"
            and entry.get("execution_layer") == "Selenium Live E2E (BASE_URL)"
        ):
            result[entry["test_id"]] = entry
    return result


def validate_artifact_path(path: Path | str, reports_dir: Path) -> str:
    """Resolve and validate that an artifact resides inside reports_dir; return POSIX relative path."""
    reports_root = reports_dir.resolve()
    candidate = Path(path)
    if not candidate.is_absolute():
        candidate = reports_root / candidate
    resolved = candidate.resolve()
    try:
        rel = resolved.relative_to(reports_root)
    except ValueError as exc:
        raise ValueError(
            f"Artifact path '{path}' escapes reports directory '{reports_root}'."
        ) from exc
    return rel.as_posix()


def compute_display_status(execution_outcome: str, coverage_scope: str, *, uncollected: bool = False) -> str:
    """Compute honest display status; partial cases never display as unqualified PASS."""
    if uncollected and execution_outcome == "blocked":
        return "BLOCKED_UNCOLLECTED"
    if execution_outcome == "passed":
        return "PARTIAL" if coverage_scope == "partial" else "PASS"
    return execution_outcome.upper()


@dataclass
class TestCaseResult:
    """Single canonical test case result entry."""

    __test__ = False

    case_id: str
    test_name: str
    nodeid: str
    category: str
    tool_or_feature: str
    severity: str
    description: str
    inventory_status: str
    execution_outcome: str
    duration_seconds: float
    timestamp_utc: str
    failure_reason: Optional[str] = None
    screenshot: Optional[str] = None
    console_log: Optional[str] = None
    uncollected: bool = False
    attempts: int = 1
    initial_outcome: Optional[str] = None
    initial_failure_reason: Optional[str] = None
    coverage_scope: str = field(init=False)
    display_status: str = field(init=False)
    documented_limitation: Optional[str] = field(init=False)

    def __post_init__(self) -> None:
        if self.execution_outcome not in VALID_OUTCOMES:
            raise ValueError(
                f"Invalid execution_outcome '{self.execution_outcome}'; "
                f"expected one of {sorted(VALID_OUTCOMES)}."
            )
        limitation = PARTIAL_COVERAGE_REGISTRY.get(self.case_id)
        self.coverage_scope = "partial" if limitation else "full"
        self.documented_limitation = limitation
        self.display_status = compute_display_status(
            self.execution_outcome, self.coverage_scope, uncollected=self.uncollected
        )

    def to_dict(self, secrets: Iterable[str] = ()) -> dict[str, Any]:
        return {
            "case_id": self.case_id,
            "test_name": redact_secrets(self.test_name, secrets),
            "nodeid": redact_secrets(self.nodeid, secrets),
            "category": self.category,
            "tool_or_feature": self.tool_or_feature,
            "severity": self.severity,
            "description": self.description,
            "inventory_status": self.inventory_status,
            "execution_outcome": self.execution_outcome,
            "coverage_scope": self.coverage_scope,
            "display_status": self.display_status,
            "documented_limitation": self.documented_limitation,
            "duration_seconds": round(float(self.duration_seconds), 3),
            "timestamp_utc": self.timestamp_utc,
            "failure_reason": (
                redact_secrets(self.failure_reason, secrets)
                if self.failure_reason
                else None
            ),
            "attempts": int(self.attempts) if self.attempts and self.attempts >= 1 else 1,
            "initial_outcome": self.initial_outcome or self.execution_outcome,
            "initial_failure_reason": (
                redact_secrets(self.initial_failure_reason, secrets)
                if self.initial_failure_reason
                else None
            ),
            "artifacts": {
                "screenshot": self.screenshot,
                "console_log": self.console_log,
            },
        }


def build_canonical_report(
    *,
    executed_results: Iterable[TestCaseResult],
    inventory: dict[str, dict[str, Any]],
    scheduled_ids: Iterable[str],
    collected_count: int,
    deselected_count: int = 0,
    duplicate_case_ids: Optional[dict[str, list[str]]] = None,
    unmapped_nodeids: Optional[list[str]] = None,
    unexpected_case_ids: Optional[list[str]] = None,
    invalid_artifact_paths: Optional[list[dict[str, str]]] = None,
    target_host: str = "unconfigured",
    execution_mode: str = "live_prod_readonly",
    retries_enabled: bool = False,
    secrets: Iterable[str] = (),
    generated_at_utc: Optional[str] = None,
) -> dict[str, Any]:
    """Build the single-source-of-truth canonical JSON report with Phase 7A gate math."""
    now_utc = generated_at_utc or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    scheduled_set = sorted(set(scheduled_ids))
    dup_map = dict(duplicate_case_ids or {})
    unmapped = list(unmapped_nodeids or [])
    unexpected = list(unexpected_case_ids or [])
    invalid_artifacts = list(invalid_artifact_paths or [])

    by_case_id: dict[str, TestCaseResult] = {}
    for res in executed_results:
        if res.case_id in scheduled_set and res.case_id not in by_case_id:
            by_case_id[res.case_id] = res

    missing_ids = sorted(set(scheduled_set) - set(by_case_id.keys()))
    final_results: list[TestCaseResult] = []
    for cid in scheduled_set:
        if cid in by_case_id:
            final_results.append(by_case_id[cid])
        else:
            meta = inventory.get(cid, {})
            final_results.append(
                TestCaseResult(
                    case_id=cid,
                    test_name=f"UNCOLLECTED::{cid}",
                    nodeid=f"UNCOLLECTED::{cid}",
                    category=str(meta.get("category", "Unknown")),
                    tool_or_feature=str(meta.get("tool_or_feature", "Unknown")),
                    severity=str(meta.get("severity", "Unknown")),
                    description=str(meta.get("description", "")),
                    inventory_status=str(meta.get("test_status", "Unknown")),
                    execution_outcome="blocked",
                    duration_seconds=0.0,
                    timestamp_utc=now_utc,
                    failure_reason="Scheduled inventory case was not collected by pytest.",
                    uncollected=True,
                )
            )

    # Exact Phase 7A mutually exclusive outcome counts
    counts = {k: 0 for k in ("passed", "failed_app", "failed_infra", "blocked", "skipped", "flaky")}
    passed_full = 0
    passed_partial = 0
    critical_total = 0
    critical_nonpass = 0
    zero_tolerance_violations: list[dict[str, str]] = []

    for r in final_results:
        counts[r.execution_outcome] += 1
        if r.execution_outcome == "passed":
            if r.coverage_scope == "partial":
                passed_partial += 1
            else:
                passed_full += 1
        if r.severity == "Critical":
            critical_total += 1
            if r.execution_outcome != "passed":
                critical_nonpass += 1
        if r.execution_outcome == "failed_app" and r.case_id in ZERO_TOLERANCE_CASE_IDS:
            zero_tolerance_violations.append(
                {
                    "case_id": r.case_id,
                    "rule": ZERO_TOLERANCE_CASE_IDS[r.case_id],
                    "detail": redact_secrets(r.failure_reason or "failed_app", secrets),
                }
            )

    # Evidence-integrity violations (Zero-Tolerance #8)
    if dup_map:
        zero_tolerance_violations.append(
            {
                "case_id": "RECONCILIATION",
                "rule": "Missing/corrupted mandatory test evidence (duplicate case IDs)",
                "detail": f"Duplicate case IDs detected: {sorted(dup_map.keys())}",
            }
        )
    if unmapped:
        zero_tolerance_violations.append(
            {
                "case_id": "RECONCILIATION",
                "rule": "Missing/corrupted mandatory test evidence (unmapped tests)",
                "detail": f"Unmapped test nodeids: {unmapped}",
            }
        )
    if unexpected:
        zero_tolerance_violations.append(
            {
                "case_id": "RECONCILIATION",
                "rule": "Missing/corrupted mandatory test evidence (unexpected case IDs)",
                "detail": f"Unexpected case IDs outside approved inventory: {sorted(unexpected)}",
            }
        )
    if invalid_artifacts:
        for item in invalid_artifacts:
            zero_tolerance_violations.append(
                {
                    "case_id": str(item.get("case_id", "RECONCILIATION")),
                    "rule": "Missing/corrupted mandatory test evidence (invalid artifact path)",
                    "detail": redact_secrets(str(item.get("detail", "Invalid artifact path")), secrets),
                }
            )

    n_scheduled = sum(counts.values())
    assert n_scheduled == len(scheduled_set)
    executed_count = (
        counts["passed"] + counts["failed_app"] + counts["failed_infra"] + counts["flaky"]
    )

    overall_pass_pct = (
        round((counts["passed"] / n_scheduled) * 100.0, 2) if n_scheduled > 0 else 0.0
    )
    critical_fail_pct = (
        round((critical_nonpass / critical_total) * 100.0, 2) if critical_total > 0 else 0.0
    )

    gate_notes: list[str] = []
    if retries_enabled and n_scheduled > 0:
        flaky_measurement_status = "MEASURED"
        flaky_rate_pct: Optional[float] = round((counts["flaky"] / n_scheduled) * 100.0, 2)
        flaky_gate_status = "WARNING_TRIAGE_REQUIRED" if flaky_rate_pct > 2.0 else "PASS"
    else:
        flaky_measurement_status = "NOT_MEASURED"
        flaky_rate_pct = None
        flaky_gate_status = "NOT_EVALUATED"
        gate_notes.append(
            "Flaky-rate gate NOT_EVALUATED (retries disabled; flaky_rate_pct=null)."
        )

    if passed_partial > 0:
        partial_ids = [
            r.case_id
            for r in final_results
            if r.execution_outcome == "passed" and r.coverage_scope == "partial"
        ]
        gate_notes.append(
            f"{passed_partial} case(s) passed with documented partial coverage: "
            f"{', '.join(partial_ids)}."
        )

    # Exact Phase 7A verdict hierarchy (docs/phase7/testing-architecture.md:70-133)
    # 1. Zero-Tolerance overrides or degenerate empty scheduled/critical sets -> FAIL
    # 2. Confirmed application failure exceeding thresholds -> FAIL
    # 3. Pure infrastructure failure (no confirmed failed_app / Zero-Tolerance) -> INCONCLUSIVE / INFRA_FAIL
    # 4. Remaining threshold breach (blocked/skipped/flaky) -> FAIL
    # 5. Flaky rate warning (when retries enabled) -> FLAKY_WARNING_TRIAGE_REQUIRED
    # 6. Otherwise -> APPROVED
    if zero_tolerance_violations or n_scheduled == 0 or critical_total == 0:
        gate_verdict = "FAIL"
    elif counts["failed_app"] > 0 and (overall_pass_pct < 95.0 or critical_fail_pct > 5.0):
        gate_verdict = "FAIL"
    elif counts["failed_infra"] > 0:
        gate_verdict = "INCONCLUSIVE / INFRA_FAIL"
    elif overall_pass_pct < 95.0 or critical_fail_pct > 5.0:
        gate_verdict = "FAIL"
    elif flaky_rate_pct is not None and flaky_rate_pct > 2.0:
        gate_verdict = "FLAKY_WARNING_TRIAGE_REQUIRED"
    else:
        gate_verdict = "APPROVED"

    return {
        "schema_version": SCHEMA_VERSION,
        "run_metadata": {
            "generated_at_utc": now_utc,
            "execution_mode": execution_mode,
            "target_host": redact_secrets(target_host, secrets),
            "python_version": platform.python_version(),
            "selenium_version": selenium.__version__,
            "pytest_version": pytest.__version__,
        },
        "reconciliation": {
            "inventory_target_total": len(inventory),
            "scheduled": n_scheduled,
            "collected": collected_count,
            "executed": executed_count,
            "deselected": deselected_count,
            "missing_or_uncollected": missing_ids,
            "duplicate_case_ids": dup_map,
            "unmapped_nodeids": unmapped,
            "unexpected_case_ids": sorted(unexpected),
            "invalid_artifact_paths": invalid_artifacts,
        },
        "summary": {
            "n_scheduled": n_scheduled,
            "passed": counts["passed"],
            "passed_full": passed_full,
            "passed_partial_coverage": passed_partial,
            "failed_app": counts["failed_app"],
            "failed_infra": counts["failed_infra"],
            "blocked": counts["blocked"],
            "skipped": counts["skipped"],
            "flaky": counts["flaky"],
            "overall_pass_pct": overall_pass_pct,
            "critical_total": critical_total,
            "critical_nonpass": critical_nonpass,
            "critical_fail_pct": critical_fail_pct,
            "retries_enabled": retries_enabled,
            "flaky_measurement_status": flaky_measurement_status,
            "flaky_rate_pct": flaky_rate_pct,
            "flaky_gate_status": flaky_gate_status,
            "zero_tolerance_violations": zero_tolerance_violations,
            "gate_verdict": gate_verdict,
            "gate_notes": gate_notes,
        },
        "documented_limitations": [
            {
                "case_id": cid,
                "severity": str(inventory.get(cid, {}).get("severity", "Unknown")),
                "tool_or_feature": str(inventory.get(cid, {}).get("tool_or_feature", "Unknown")),
                "limitation": lim,
            }
            for cid, lim in PARTIAL_COVERAGE_REGISTRY.items()
        ],
        "results": [r.to_dict(secrets=secrets) for r in final_results],
    }
