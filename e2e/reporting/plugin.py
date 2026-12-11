"""Opt-in pytest reporting plugin merging setup/call/teardown phases and artifacts."""

from __future__ import annotations

import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional
from urllib.parse import urlparse

import pytest

from e2e.framework.logging_utils import redact_secrets
from e2e.reporting.generators import generate_all_reports
from e2e.reporting.models import (
    TestCaseResult,
    build_canonical_report,
    load_approved_live_selenium_inventory,
    validate_artifact_path,
)

_INFRA_ERROR_MARKERS = (
    "WebDriverException",
    "SessionNotCreatedException",
    "TimeoutError",
    "ConnectionResetError",
    "MaxRetryError",
    "NewConnectionError",
    "URLError",
    "ERR_CONNECTION",
    "ERR_NAME_NOT_RESOLVED",
    "net::ERR_",
)


def _is_reporting_enabled(config: pytest.Config) -> bool:
    if bool(config.getoption("--bioanalyzer-report", default=False)):
        return True
    env_val = (os.environ.get("E2E_GENERATE_REPORTS") or "").strip().lower()
    return env_val in {"1", "true", "yes", "on"}


def _classify_failure_outcome(failure_text: str) -> str:
    for marker in _INFRA_ERROR_MARKERS:
        if marker in failure_text:
            return "failed_infra"
    return "failed_app"


def _extract_failure_reason(report: pytest.TestReport, secrets: tuple[str, ...]) -> Optional[str]:
    if not report.failed and not report.skipped and getattr(report, "outcome", None) != "rerun":
        return None
    text = ""
    if hasattr(report, "longreprtext") and report.longreprtext:
        text = report.longreprtext
    elif report.longrepr:
        text = str(report.longrepr)
    text = text.strip()
    if len(text) > 1200:
        text = text[:1200] + "... [truncated]"
    return redact_secrets(text, secrets) if text else None


class BioAnalyzerReportCollector:
    """Three-phase pytest collector merging setup/call/teardown TestReports by nodeid."""

    def __init__(
        self,
        *,
        reports_dir: Path,
        inventory: Optional[dict[str, dict[str, Any]]] = None,
        secrets: tuple[str, ...] = (),
        target_host: str = "unconfigured",
        retries_enabled: bool = False,
    ) -> None:
        self.reports_dir = reports_dir
        self.inventory = (
            inventory if inventory is not None else load_approved_live_selenium_inventory()
        )
        self.secrets = secrets
        self.target_host = target_host
        self.retries_enabled = bool(retries_enabled)

        self.deselected_count: int = 0
        self.collected_count: int = 0
        self.scheduled_ids: list[str] = []
        self.case_id_by_nodeid: dict[str, str] = {}
        self.test_name_by_nodeid: dict[str, str] = {}
        self.duplicate_case_ids: dict[str, list[str]] = {}
        self.unmapped_nodeids: list[str] = []
        self.unexpected_case_ids: list[str] = []
        self.invalid_artifact_paths: list[dict[str, str]] = []
        self._phases: dict[str, dict[str, Any]] = {}

    def record_deselected(self, count: int) -> None:
        self.deselected_count += count

    def record_collection(
        self,
        items: list[pytest.Item],
        *,
        marker_expr: str = "",
    ) -> None:
        self.collected_count = len(items)
        by_case: dict[str, list[str]] = {}
        for item in items:
            self.test_name_by_nodeid[item.nodeid] = item.name
            marks = list(item.iter_markers(name="case_id"))
            if len(marks) != 1:
                self.unmapped_nodeids.append(item.nodeid)
                continue
            cid = str(marks[0].args[0])
            if cid not in self.inventory:
                self.unexpected_case_ids.append(cid)
                continue
            self.case_id_by_nodeid[item.nodeid] = cid
            by_case.setdefault(cid, []).append(item.nodeid)

        self.duplicate_case_ids = {
            cid: nids for cid, nids in by_case.items() if len(nids) > 1
        }

        # Determine scheduled scope:
        # Full live_prod_readonly run schedules all 38 approved inventory cases;
        # narrowed auth-scope runs schedule their exact approved inventory subset.
        norm_expr = marker_expr.strip().lower()
        if norm_expr in {"", "live_prod_readonly"}:
            self.scheduled_ids = sorted(self.inventory.keys())
        elif (
            "no_auth" in norm_expr
            and "requires_qa_auth" not in norm_expr
            and "not no_auth" not in norm_expr
        ):
            self.scheduled_ids = sorted(
                cid
                for cid, entry in self.inventory.items()
                if str(entry.get("requires_qa_account_or_data", "")).lower() == "none"
            )
        elif (
            "requires_qa_auth" in norm_expr
            and "no_auth" not in norm_expr
            and "not requires_qa_auth" not in norm_expr
        ):
            self.scheduled_ids = sorted(
                cid
                for cid, entry in self.inventory.items()
                if str(entry.get("requires_qa_account_or_data", "")).lower() != "none"
            )
        else:
            self.scheduled_ids = sorted(by_case.keys())

    def ingest_logreport(self, report: pytest.TestReport) -> None:
        """Merge setup, call, and teardown TestReports for a single nodeid."""
        nodeid = report.nodeid
        if nodeid not in self.case_id_by_nodeid:
            return

        rec = self._phases.setdefault(
            nodeid,
            {
                "outcome": None,
                "duration": 0.0,
                "timestamp_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "failure_reason": None,
                "screenshot": None,
                "console_log": None,
                "attempts": 1,
                "had_rerun": False,
                "seen_rerun_indices": set(),
                "active_rerun_phase_group": False,
                "initial_outcome": None,
                "initial_failure_reason": None,
            },
        )
        rec["duration"] += float(getattr(report, "duration", 0.0) or 0.0)

        rerun_idx = getattr(report, "rerun", None)
        if isinstance(rerun_idx, int) and rerun_idx >= 0:
            rec["attempts"] = max(rec["attempts"], rerun_idx + 1)

        # Merge artifact user_properties safely (fixture teardown populates these on teardown)
        props = dict(getattr(report, "user_properties", ()) or ())
        for prop_key, field_name in (
            ("artifact_screenshot", "screenshot"),
            ("artifact_console_log", "console_log"),
        ):
            raw_val = props.get(prop_key)
            if not raw_val:
                continue
            try:
                rec[field_name] = validate_artifact_path(raw_val, self.reports_dir)
            except ValueError as exc:
                self.invalid_artifact_paths.append(
                    {
                        "case_id": self.case_id_by_nodeid[nodeid],
                        "nodeid": nodeid,
                        "artifact": prop_key,
                        "detail": redact_secrets(str(exc), self.secrets),
                    }
                )

        # Handle pytest-rerunfailures intermediate rerun report.
        # Deduplicate per attempt using report.rerun (or phase-group guard when absent)
        # so multi-phase failures within one attempt (e.g., call + teardown) count once.
        if getattr(report, "outcome", None) == "rerun":
            rec["had_rerun"] = True
            if isinstance(rerun_idx, int) and rerun_idx >= 0:
                rec["seen_rerun_indices"].add(rerun_idx)
                rec["attempts"] = max(rec["attempts"], rerun_idx + 2)
            elif not rec["active_rerun_phase_group"]:
                rec["attempts"] += 1
                rec["active_rerun_phase_group"] = True

            reason = _extract_failure_reason(report, self.secrets) or "Initial attempt failed (rerun scheduled)"
            if rec["initial_outcome"] in {None, "passed"}:
                rec["initial_outcome"] = (
                    "blocked" if report.when == "setup" else _classify_failure_outcome(reason)
                )
                rec["initial_failure_reason"] = reason
            return

        if report.when == "setup":
            rec["active_rerun_phase_group"] = False
            if report.failed:
                reason = _extract_failure_reason(report, self.secrets)
                rec["outcome"] = "blocked"
                rec["failure_reason"] = reason
                if rec["initial_outcome"] is None:
                    rec["initial_outcome"] = "blocked"
                    rec["initial_failure_reason"] = reason
            elif report.skipped:
                rec["outcome"] = "skipped"
                rec["failure_reason"] = _extract_failure_reason(report, self.secrets)
                if rec["initial_outcome"] is None:
                    rec["initial_outcome"] = "skipped"
        elif report.when == "call":
            if report.passed:
                if rec["had_rerun"]:
                    rec["outcome"] = "flaky"
                    rec["failure_reason"] = rec["initial_failure_reason"]
                else:
                    rec["outcome"] = "passed"
                    if rec["initial_outcome"] is None:
                        rec["initial_outcome"] = "passed"
            elif report.skipped:
                rec["outcome"] = "skipped"
                rec["failure_reason"] = _extract_failure_reason(report, self.secrets)
                if rec["initial_outcome"] is None:
                    rec["initial_outcome"] = "skipped"
            elif report.failed:
                reason = _extract_failure_reason(report, self.secrets) or "Test assertion failed"
                classified = _classify_failure_outcome(reason)
                rec["outcome"] = classified
                rec["failure_reason"] = reason
                if rec["initial_outcome"] in {None, "passed"}:
                    rec["initial_outcome"] = classified
                    rec["initial_failure_reason"] = reason
        elif report.when == "teardown":
            if report.failed and rec["outcome"] in {None, "passed", "flaky"}:
                reason = _extract_failure_reason(report, self.secrets) or "Fixture teardown failed"
                classified = _classify_failure_outcome(reason)
                rec["outcome"] = classified
                rec["failure_reason"] = reason
                if rec["initial_outcome"] in {None, "passed"}:
                    rec["initial_outcome"] = classified
                    rec["initial_failure_reason"] = reason

    def finalize_report_data(self) -> dict[str, Any]:
        executed_results: list[TestCaseResult] = []
        for nodeid, cid in self.case_id_by_nodeid.items():
            if nodeid not in self._phases:
                continue
            ph = self._phases[nodeid]
            meta = self.inventory.get(cid, {})
            outcome = ph["outcome"] or "blocked"
            executed_results.append(
                TestCaseResult(
                    case_id=cid,
                    test_name=self.test_name_by_nodeid.get(nodeid, nodeid),
                    nodeid=nodeid,
                    category=str(meta.get("category", "Unknown")),
                    tool_or_feature=str(meta.get("tool_or_feature", "Unknown")),
                    severity=str(meta.get("severity", "Unknown")),
                    description=str(meta.get("description", "")),
                    inventory_status=str(meta.get("test_status", "Unknown")),
                    execution_outcome=outcome,
                    duration_seconds=ph["duration"],
                    timestamp_utc=ph["timestamp_utc"],
                    failure_reason=ph["failure_reason"],
                    screenshot=ph["screenshot"],
                    console_log=ph["console_log"],
                    attempts=ph["attempts"],
                    initial_outcome=ph["initial_outcome"] or outcome,
                    initial_failure_reason=ph["initial_failure_reason"],
                )
            )

        return build_canonical_report(
            executed_results=executed_results,
            inventory=self.inventory,
            scheduled_ids=self.scheduled_ids,
            collected_count=self.collected_count,
            deselected_count=self.deselected_count,
            duplicate_case_ids=self.duplicate_case_ids,
            unmapped_nodeids=self.unmapped_nodeids,
            unexpected_case_ids=self.unexpected_case_ids,
            invalid_artifact_paths=self.invalid_artifact_paths,
            target_host=self.target_host,
            retries_enabled=self.retries_enabled,
            secrets=self.secrets,
        )


def pytest_addoption(parser: pytest.Parser) -> None:
    group = parser.getgroup("bioanalyzer", "BioAnalyzer E2E reporting options")
    group.addoption(
        "--bioanalyzer-report",
        action="store_true",
        default=False,
        help="Generate canonical JSON, HTML, Excel (.xlsx), and Markdown reports in e2e/reports/.",
    )
    group.addoption(
        "--bioanalyzer-report-dir",
        action="store",
        default=None,
        help="Override report output directory (defaults to e2e/reports/).",
    )


def _get_collector(config: pytest.Config) -> Optional[BioAnalyzerReportCollector]:
    return getattr(config, "_bioanalyzer_report_collector", None)


def pytest_configure(config: pytest.Config) -> None:
    if not _is_reporting_enabled(config):
        return
    override_dir = config.getoption("--bioanalyzer-report-dir", default=None) or os.environ.get(
        "E2E_REPORTS_DIR"
    )
    reports_dir = (
        Path(override_dir)
        if override_dir
        else Path(__file__).resolve().parents[1] / "reports"
    )
    base_url = (os.environ.get("BASE_URL") or "").strip()
    target_host = urlparse(base_url).hostname or "unconfigured" if base_url else "unconfigured"
    secrets_list = [
        v
        for v in (
            os.environ.get("QA_PASSWORD") or "",
            os.environ.get("E2E_TEST_PASSWORD") or "",
        )
        if v
    ]
    reruns_opt = 0
    try:
        reruns_opt = int(config.getoption("reruns", default=0) or 0)
    except (TypeError, ValueError):
        reruns_opt = 0
    collector = BioAnalyzerReportCollector(
        reports_dir=reports_dir,
        secrets=tuple(secrets_list),
        target_host=target_host,
        retries_enabled=reruns_opt > 0,
    )
    setattr(config, "_bioanalyzer_report_collector", collector)


def pytest_deselected(items: list[pytest.Item]) -> None:
    if not items:
        return
    collector = _get_collector(items[0].config)
    if collector is not None:
        collector.record_deselected(len(items))


@pytest.hookimpl(trylast=True)
def pytest_collection_modifyitems(
    session: pytest.Session,
    config: pytest.Config,
    items: list[pytest.Item],
) -> None:
    collector = _get_collector(config)
    if collector is None:
        return
    marker_expr = str(getattr(config.option, "markexpr", "") or "")
    collector.record_collection(items, marker_expr=marker_expr)


def pytest_runtest_logreport(report: pytest.TestReport) -> None:
    # Pytest does not pass config directly to pytest_runtest_logreport; store on active plugin via session hook
    collector = _ACTIVE_COLLECTOR
    if collector is not None:
        collector.ingest_logreport(report)


_ACTIVE_COLLECTOR: Optional[BioAnalyzerReportCollector] = None


def pytest_sessionstart(session: pytest.Session) -> None:
    global _ACTIVE_COLLECTOR
    _ACTIVE_COLLECTOR = _get_collector(session.config)


def pytest_sessionfinish(session: pytest.Session, exitstatus: int) -> None:
    global _ACTIVE_COLLECTOR
    collector = _get_collector(session.config)
    if collector is None:
        _ACTIVE_COLLECTOR = None
        return
    try:
        if session.config.option.collectonly:
            return
        report_data = collector.finalize_report_data()
        generate_all_reports(
            report_data,
            collector.reports_dir,
            secrets=collector.secrets,
        )
    finally:
        _ACTIVE_COLLECTOR = None
