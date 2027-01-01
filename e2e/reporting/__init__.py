"""Canonical reporting package for BioAnalyzer Selenium E2E runs (Phase 7B.5)."""

from .ci_summary import build_combined_ci_summary, escape_markdown
from .generators import (
    generate_all_reports,
    sanitize_excel_cell,
    write_automation_test_report_xlsx,
    write_excel_report,
    write_failed_cases_xlsx,
    write_html_report,
    write_json_report,
    write_markdown_summary,
    write_passed_cases_xlsx,
    write_summary_report_xlsx,
)
from .models import (
    PARTIAL_COVERAGE_REGISTRY,
    VALID_OUTCOMES,
    TestCaseResult,
    build_canonical_report,
    load_approved_live_selenium_inventory,
    validate_artifact_path,
)

__all__ = [
    "PARTIAL_COVERAGE_REGISTRY",
    "TestCaseResult",
    "VALID_OUTCOMES",
    "build_canonical_report",
    "generate_all_reports",
    "load_approved_live_selenium_inventory",
    "sanitize_excel_cell",
    "validate_artifact_path",
    "write_excel_report",
    "write_html_report",
    "write_json_report",
    "write_markdown_summary",
]
