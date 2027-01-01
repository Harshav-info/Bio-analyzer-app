"""Automatic historical Selenium E2E report archiver with mandatory secret scanning.

Archives whitelisted HTML, Excel, Markdown, and machine-readable metrics from GitHub
Actions runs into ``docs/selenium-reports/history/<YYYY-MM-DD>_run-<N>/``, updates
``docs/selenium-reports/index.json``, ``latest-summary.md``, and ``README.md``, and
rejects any secret, credential, JWT, private key, or prohibited diagnostic binary
before files are written to the repository archive.
"""

from __future__ import annotations

import argparse
import html
import json
import os
import re
import shutil
import sys
import tempfile
import xml.etree.ElementTree as ET
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Optional

from e2e.reporting.ci_summary import escape_markdown

ARCHIVE_SCHEMA_VERSION = "1.0.0"

# Whitelisted files copied per suite into the Git history archive
ARCHIVED_SUITE_FILES: tuple[str, ...] = (
    "report.html",
    "Automation_Test_Report.xlsx",
    "Summary_Report.xlsx",
)

# Strictly prohibited extensions and directory names (kept in 30-day CI artifacts only)
PROHIBITED_EXTENSIONS: frozenset[str] = frozenset(
    {".png", ".jpg", ".jpeg", ".gif", ".bmp", ".webp", ".log", ".env", ".pem", ".key"}
)
PROHIBITED_DIR_NAMES: frozenset[str] = frozenset({"screenshots", "logs"})

# Structural secret patterns (matched values are NEVER logged or returned)
SECRET_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("supabase_service_role", re.compile(r"service_role", re.IGNORECASE)),
    (
        "supabase_secret_key",
        re.compile(r"\bsb_secret_[A-Za-z0-9_-]{8,}\b|\bsbp_[A-Za-z0-9]{16,}\b"),
    ),
    (
        "jwt_token",
        re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b"),
    ),
    ("bearer_token", re.compile(r"\bBearer\s+[A-Za-z0-9._~+/=-]{16,}", re.IGNORECASE)),
    (
        "github_token",
        re.compile(r"\b(?:ghp|ghs|gho|ghu)_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{20,}\b"),
    ),
    ("google_api_key", re.compile(r"\bAIza[0-9A-Za-z_-]{35}\b")),
    ("private_key", re.compile(r"-----BEGIN\s+(?:[A-Z ]+)?PRIVATE KEY-----")),
    ("local_user_path", re.compile(r"C:\\Users\\|/home/arshav_")),
)

README_QUICK_LINKS_START = "<!-- QUICK_LINKS_START -->"
README_QUICK_LINKS_END = "<!-- QUICK_LINKS_END -->"
README_HISTORY_START = "<!-- HISTORY_TABLE_START -->"
README_HISTORY_END = "<!-- HISTORY_TABLE_END -->"


class SecretScanError(RuntimeError):
    """Raised when pre-commit archive scanning detects a secret or prohibited file."""

    def __init__(self, findings: list[tuple[str, str]]) -> None:
        self.findings = findings
        summary = ", ".join(f"{path} [{rule}]" for path, rule in findings)
        super().__init__(f"Archive secret scan failed ({len(findings)} finding(s)): {summary}")


class ArchiveExistsError(FileExistsError):
    """Raised if target historical run directory already exists on disk."""


def _load_json(path: Optional[Path]) -> Optional[dict[str, Any]]:
    if path is None or not path.is_file():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else None
    except Exception:
        return None


def make_run_key(date_utc: str, run_number: int, run_attempt: int = 1) -> str:
    """Build deterministic directory name preserving YYYY-MM-DD_run-N convention."""
    clean_date = date_utc.strip()[:10]
    if run_attempt > 1:
        return f"{clean_date}_run-{int(run_number)}_attempt-{int(run_attempt)}"
    return f"{clean_date}_run-{int(run_number)}"


def _scan_text_blob(
    rel_path: str,
    text: str,
    *,
    runtime_secrets: dict[str, str],
    findings: list[tuple[str, str]],
) -> None:
    if not text:
        return
    variants = (text, html.unescape(text))
    seen_rules: set[str] = set()

    for label, secret_val in runtime_secrets.items():
        if not secret_val or len(secret_val) < 4:
            continue
        case_insensitive = "email" in label.lower()
        needle = secret_val.lower() if case_insensitive else secret_val
        for blob in variants:
            haystack = blob.lower() if case_insensitive else blob
            if needle in haystack:
                rule = f"runtime_secret:{label}"
                if rule not in seen_rules:
                    seen_rules.add(rule)
                    findings.append((rel_path, rule))
                break

    for rule_name, pattern in SECRET_PATTERNS:
        if rule_name in seen_rules:
            continue
        for blob in variants:
            if pattern.search(blob):
                seen_rules.add(rule_name)
                findings.append((rel_path, rule_name))
                break


def _scan_xlsx_file(
    file_path: Path,
    rel_path: str,
    *,
    runtime_secrets: dict[str, str],
    findings: list[tuple[str, str]],
) -> None:
    """Inspect .xlsx cell values, sheet names, workbook properties, and raw ZIP XML members."""
    # 1. Inspect via openpyxl (cell values, sheet names, workbook properties) if installed
    try:
        from openpyxl import load_workbook

        wb = load_workbook(file_path, data_only=False, read_only=True)
        try:
            chunks: list[str] = list(wb.sheetnames)
            props = getattr(wb, "properties", None)
            if props is not None:
                for attr in (
                    "creator",
                    "title",
                    "description",
                    "subject",
                    "keywords",
                    "category",
                    "lastModifiedBy",
                    "identifier",
                ):
                    val = getattr(props, attr, None)
                    if val:
                        chunks.append(str(val))
            for ws in wb.worksheets:
                for row in ws.iter_rows(values_only=True):
                    for cell_val in row:
                        if cell_val is not None:
                            chunks.append(str(cell_val))
            _scan_text_blob(
                rel_path,
                "\n".join(chunks),
                runtime_secrets=runtime_secrets,
                findings=findings,
            )
        finally:
            wb.close()
    except ImportError:
        pass
    except Exception:
        findings.append((rel_path, "corrupt_xlsx"))
        return

    # 2. Always inspect every XML member inside the .xlsx ZIP archive (sharedStrings, sheets, docProps, comments)
    try:
        with zipfile.ZipFile(file_path, "r") as zf:
            for member in zf.namelist():
                if not member.lower().endswith((".xml", ".rels")):
                    continue
                raw_xml = zf.read(member).decode("utf-8", errors="replace")
                xml_label = f"{rel_path}!{member}"
                _scan_text_blob(
                    xml_label,
                    raw_xml,
                    runtime_secrets=runtime_secrets,
                    findings=findings,
                )
                try:
                    root = ET.fromstring(raw_xml)
                    text_nodes = "\n".join(t for t in root.itertext() if t)
                    if text_nodes:
                        _scan_text_blob(
                            xml_label,
                            text_nodes,
                            runtime_secrets=runtime_secrets,
                            findings=findings,
                        )
                except ET.ParseError:
                    pass
    except zipfile.BadZipFile:
        findings.append((rel_path, "corrupt_xlsx_zip"))


def scan_archive_directory(
    target_dir: Path,
    *,
    runtime_secrets: Optional[dict[str, str]] = None,
) -> list[tuple[str, str]]:
    """Scan all files in target_dir for secrets, credentials, and prohibited diagnostic files.

    Returns a list of ``(relative_path, rule_name)`` findings (never secret values).
    """
    secrets_map = dict(runtime_secrets or {})
    findings: list[tuple[str, str]] = []

    for path in sorted(target_dir.rglob("*")):
        rel = path.relative_to(target_dir).as_posix()
        parts_lower = {p.lower() for p in path.relative_to(target_dir).parts}
        if parts_lower & PROHIBITED_DIR_NAMES:
            findings.append((rel, "prohibited_directory"))
            continue
        if path.is_dir():
            continue
        suffix = path.suffix.lower()
        if suffix in PROHIBITED_EXTENSIONS:
            findings.append((rel, f"prohibited_file_type:{suffix}"))
            continue
        if suffix == ".xlsx":
            _scan_xlsx_file(path, rel, runtime_secrets=secrets_map, findings=findings)
        elif suffix in {".md", ".json", ".html", ".htm", ".txt"}:
            text = path.read_text(encoding="utf-8", errors="replace")
            _scan_text_blob(rel, text, runtime_secrets=secrets_map, findings=findings)
        else:
            findings.append((rel, f"unexpected_file_type:{suffix or 'none'}"))

    return findings


def _compute_combined_metrics(
    *,
    no_auth_report: Optional[dict[str, Any]],
    auth_report: Optional[dict[str, Any]],
    run_key: str,
    date_utc: str,
    generated_at_utc: str,
    run_number: int,
    run_id: str,
    run_attempt: int,
    run_url: str,
    commit_sha: str,
    branch: str,
    deployment_url: str,
    no_auth_job_status: str,
    auth_job_status: str,
    expected_total_live_cases: int = 135,
) -> dict[str, Any]:
    no_auth_present = no_auth_report is not None
    auth_present = auth_report is not None

    merged_by_id: dict[str, dict[str, Any]] = {}
    for rep in (no_auth_report, auth_report):
        if not isinstance(rep, dict):
            continue
        for r in rep.get("results") or []:
            cid = str(r.get("case_id") or "").strip()
            if cid and cid not in merged_by_id:
                merged_by_id[cid] = r

    all_cases = [merged_by_id[cid] for cid in sorted(merged_by_id.keys())]

    if not no_auth_present and not auth_present:
        return {
            "schema_version": ARCHIVE_SCHEMA_VERSION,
            "run_key": run_key,
            "date_utc": date_utc,
            "generated_at_utc": generated_at_utc,
            "run_number": int(run_number),
            "run_id": str(run_id),
            "run_attempt": int(run_attempt),
            "run_url": run_url,
            "commit_sha": commit_sha,
            "branch": branch,
            "deployment_url": deployment_url,
            "completeness": "NO_REPORTS_AVAILABLE",
            "suites": {
                "authenticated": {"present": False, "job_status": auth_job_status},
                "unauthenticated": {"present": False, "job_status": no_auth_job_status},
            },
            "metrics": {
                "total_live": expected_total_live_cases,
                "executed": 0,
                "passed": None,
                "passed_full": None,
                "passed_partial": None,
                "flaky": None,
                "failed_app": None,
                "failed_infra": None,
                "skipped": None,
                "blocked": None,
                "overall_pass_pct": None,
                "critical_total": None,
                "critical_nonpass": None,
                "critical_fail_pct": None,
                "flaky_measurement_status": "NOT_MEASURED",
                "flaky_rate_pct": None,
                "gate_verdict": "INCONCLUSIVE / NO_REPORTS_AVAILABLE",
            },
            "flaky_cases": [],
            "failed_cases": [],
        }

    passed = passed_full = passed_partial = flaky = 0
    failed_app = failed_infra = skipped = blocked = 0
    critical_total = critical_nonpass = 0
    total_duration = 0.0
    flaky_cases: list[dict[str, Any]] = []
    failed_cases: list[dict[str, Any]] = []

    for r in all_cases:
        outcome = str(r.get("execution_outcome") or "")
        scope = str(r.get("coverage_scope") or "full")
        sev = str(r.get("severity") or "Unknown")
        total_duration += float(r.get("duration_seconds") or 0.0)

        if sev == "Critical":
            critical_total += 1
            if outcome != "passed":
                critical_nonpass += 1

        if outcome == "passed":
            passed += 1
            if scope == "partial":
                passed_partial += 1
            else:
                passed_full += 1
        elif outcome == "flaky":
            flaky += 1
            flaky_cases.append(
                {
                    "case_id": r.get("case_id"),
                    "module": r.get("tool_or_feature") or r.get("category") or "Unknown",
                    "attempts": int(r.get("attempts") or 2),
                    "initial_outcome": r.get("initial_outcome") or "failed",
                    "initial_failure_reason": (r.get("initial_failure_reason") or "")[:240],
                }
            )
        elif outcome == "failed_app":
            failed_app += 1
            failed_cases.append(
                {
                    "case_id": r.get("case_id"),
                    "module": r.get("tool_or_feature") or r.get("category") or "Unknown",
                    "severity": sev,
                    "outcome": outcome,
                    "attempts": int(r.get("attempts") or 1),
                    "failure_reason": (r.get("failure_reason") or "")[:240],
                }
            )
        elif outcome == "failed_infra":
            failed_infra += 1
            failed_cases.append(
                {
                    "case_id": r.get("case_id"),
                    "module": r.get("tool_or_feature") or r.get("category") or "Unknown",
                    "severity": sev,
                    "outcome": outcome,
                    "attempts": int(r.get("attempts") or 1),
                    "failure_reason": (r.get("failure_reason") or "")[:240],
                }
            )
        elif outcome == "skipped":
            skipped += 1
        else:
            blocked += 1

    executed = len(all_cases)
    total_live = max(expected_total_live_cases, executed)
    completeness = (
        "COMPLETE"
        if (no_auth_present and auth_present and executed >= expected_total_live_cases)
        else "INCOMPLETE"
    )

    loaded_summaries = [
        rep.get("summary") or {}
        for rep in (no_auth_report, auth_report)
        if isinstance(rep, dict)
    ]
    retry_flags = [bool(s.get("retries_enabled")) for s in loaded_summaries]
    if loaded_summaries and all(retry_flags) and total_live > 0:
        flaky_measurement_status = "MEASURED"
        flaky_rate_pct: Optional[float] = round((flaky / total_live) * 100.0, 2)
    elif loaded_summaries and any(retry_flags):
        flaky_measurement_status = "MIXED_RETRY_CONFIG"
        flaky_rate_pct = None
    else:
        flaky_measurement_status = "NOT_MEASURED"
        flaky_rate_pct = None

    overall_pass_pct = round((passed / total_live) * 100.0, 2) if total_live > 0 else 0.0
    critical_fail_pct = (
        round((critical_nonpass / critical_total) * 100.0, 2) if critical_total > 0 else 0.0
    )

    suite_verdicts = [str(s.get("gate_verdict") or "") for s in loaded_summaries]
    if completeness != "COMPLETE":
        gate_verdict = "INCOMPLETE"
    elif "FAIL" in suite_verdicts:
        gate_verdict = "FAIL"
    elif "INCONCLUSIVE / INFRA_FAIL" in suite_verdicts:
        gate_verdict = "INCONCLUSIVE / INFRA_FAIL"
    elif "FLAKY_WARNING_TRIAGE_REQUIRED" in suite_verdicts:
        gate_verdict = "FLAKY_WARNING_TRIAGE_REQUIRED"
    elif suite_verdicts and all(v == "APPROVED" for v in suite_verdicts):
        gate_verdict = "APPROVED"
    else:
        gate_verdict = "UNKNOWN"

    def _suite_info(rep: Optional[dict[str, Any]], job_status: str) -> dict[str, Any]:
        if not isinstance(rep, dict):
            return {"present": False, "job_status": job_status}
        s = rep.get("summary") or {}
        return {
            "present": True,
            "job_status": job_status,
            "scheduled": s.get("n_scheduled"),
            "passed": s.get("passed"),
            "passed_full": s.get("passed_full"),
            "passed_partial": s.get("passed_partial_coverage"),
            "flaky": s.get("flaky"),
            "failed_app": s.get("failed_app"),
            "failed_infra": s.get("failed_infra"),
            "blocked": s.get("blocked"),
            "skipped": s.get("skipped"),
            "retries_enabled": bool(s.get("retries_enabled", False)),
            "flaky_measurement_status": s.get("flaky_measurement_status", "NOT_MEASURED"),
            "flaky_rate_pct": s.get("flaky_rate_pct"),
            "gate_verdict": s.get("gate_verdict"),
        }

    return {
        "schema_version": ARCHIVE_SCHEMA_VERSION,
        "run_key": run_key,
        "date_utc": date_utc,
        "generated_at_utc": generated_at_utc,
        "run_number": int(run_number),
        "run_id": str(run_id),
        "run_attempt": int(run_attempt),
        "run_url": run_url,
        "commit_sha": commit_sha,
        "branch": branch,
        "deployment_url": deployment_url,
        "completeness": completeness,
        "suites": {
            "authenticated": _suite_info(auth_report, auth_job_status),
            "unauthenticated": _suite_info(no_auth_report, no_auth_job_status),
        },
        "metrics": {
            "total_live": total_live,
            "executed": executed,
            "passed": passed,
            "passed_full": passed_full,
            "passed_partial": passed_partial,
            "flaky": flaky,
            "failed_app": failed_app,
            "failed_infra": failed_infra,
            "skipped": skipped,
            "blocked": blocked,
            "overall_pass_pct": overall_pass_pct,
            "critical_total": critical_total,
            "critical_nonpass": critical_nonpass,
            "critical_fail_pct": critical_fail_pct,
            "duration_seconds": round(total_duration, 2),
            "flaky_measurement_status": flaky_measurement_status,
            "flaky_rate_pct": flaky_rate_pct,
            "gate_verdict": gate_verdict,
        },
        "flaky_cases": flaky_cases,
        "failed_cases": failed_cases,
    }


def _render_run_summary_markdown(
    metrics_doc: dict[str, Any],
    *,
    archived_paths: Optional[dict[str, Optional[str]]] = None,
    link_prefix: str = ".",
    is_latest: bool = False,
) -> str:
    m = metrics_doc["metrics"]
    suites = metrics_doc["suites"]
    run_key = metrics_doc["run_key"]
    run_url = metrics_doc["run_url"]
    run_id = metrics_doc["run_id"]
    run_num = metrics_doc["run_number"]
    attempt = metrics_doc["run_attempt"]
    short_sha = metrics_doc["commit_sha"][:7]

    title = (
        "# BioAnalyzer — Latest Live Selenium E2E Summary"
        if is_latest
        else f"# BioAnalyzer — Selenium E2E Run #{run_num} Summary ({metrics_doc['date_utc']})"
    )
    run_ref = f"[`{run_id}`]({run_url})" if run_url.startswith("https://") else f"`{run_id}`"
    flaky_status = m["flaky_measurement_status"]
    if flaky_status == "MEASURED" and m["flaky_rate_pct"] is not None:
        flaky_disp = f"`{m['flaky_rate_pct']}%` (`MEASURED`; {m['flaky']} flaky)"
    elif flaky_status == "MIXED_RETRY_CONFIG":
        flaky_disp = f"`MIXED_RETRY_CONFIG` *(retries enabled in subset of suites; {m['flaky']} flaky)*"
    else:
        flaky_disp = "`NOT_MEASURED`"

    lines = [
        title,
        "",
        f"- **Execution Date (UTC):** `{metrics_doc['date_utc']}` (`{metrics_doc['generated_at_utc']}`)",
        f"- **Workflow:** `bioanalyzer-pages-e2e.yml` — **Run #{run_num}** (attempt `{attempt}`, {run_ref})",
        f"- **Branch:** `{escape_markdown(metrics_doc['branch'])}`",
        f"- **Commit:** `{escape_markdown(metrics_doc['commit_sha'])}` (`{short_sha}`)",
        f"- **Deployment URL:** {escape_markdown(metrics_doc['deployment_url'])}",
        f"- **Report Completeness:** `{metrics_doc['completeness']}`",
        f"- **Gate Verdict:** `{m['gate_verdict']}`",
    ]
    if is_latest:
        lines.append(f"- **Archived Run Summary:** [`history/{run_key}/summary.md`](./history/{run_key}/summary.md)")
        lines.append(f"- **Machine-Readable Metrics:** [`history/{run_key}/metrics.json`](./history/{run_key}/metrics.json)")
    else:
        lines.append(f"- **Machine-Readable Metrics:** [`metrics.json`](./metrics.json)")

    lines.extend(["", "## Combined Execution Metrics", ""])
    if metrics_doc["completeness"] == "NO_REPORTS_AVAILABLE":
        lines.extend(
            [
                "> **Notice:** Neither live Selenium suite produced a `results.json` report for this run.",
                f"> - Unauthenticated job status: `{escape_markdown(suites['unauthenticated']['job_status'])}`",
                f"> - Authenticated job status: `{escape_markdown(suites['authenticated']['job_status'])}`",
                "",
            ]
        )
    else:
        failed_total = int(m["failed_app"] or 0) + int(m["failed_infra"] or 0)
        lines.extend(
            [
                "| Metric | Value |",
                "| :--- | ---: |",
                f"| Total Live Test Cases | {m['total_live']} |",
                f"| Executed | {m['executed']} |",
                f"| Passed (Clean) | {m['passed']} |",
                f"| Full Coverage (`PASS`) | {m['passed_full']} |",
                f"| Partial Coverage (`PARTIAL`) | {m['passed_partial']} |",
                f"| Flaky (Recovered on Retry) | {m['flaky']} |",
                f"| Failed (`failed_app` + `failed_infra`) | {failed_total} ({m['failed_app']} app / {m['failed_infra']} infra) |",
                f"| Skipped | {m['skipped']} |",
                f"| Blocked | {m['blocked']} |",
                f"| Clean Pass Rate (of {m['total_live']}) | {m['overall_pass_pct']}% |",
                f"| Critical Failures | {m['critical_nonpass']} / {m['critical_total']} ({m['critical_fail_pct']}%) |",
                f"| Flaky Rate | {flaky_disp} |",
                "",
            ]
        )

    lines.extend(["## Archived Suite Reports", ""])
    ap = archived_paths or {}
    for suite_key, prefix, label in (
        ("authenticated", "auth", "Authenticated (`requires_qa_auth`)"),
        ("unauthenticated", "no_auth", "Unauthenticated (`no_auth`)"),
    ):
        s = suites[suite_key]
        base = f"{link_prefix}/{suite_key}"
        suite_links: list[str] = []
        if ap.get(f"{prefix}_html"):
            suite_links.append(f"[HTML Report]({base}/report.html)")
        if ap.get(f"{prefix}_automation_xlsx"):
            suite_links.append(f"[Automation Excel]({base}/Automation_Test_Report.xlsx)")
        if ap.get(f"{prefix}_summary_xlsx"):
            suite_links.append(f"[Summary Excel]({base}/Summary_Report.xlsx)")

        if suite_links:
            lines.append(
                f"- **{label}** (`{escape_markdown(s['job_status'])}`): "
                + " · ".join(suite_links)
            )
        elif s.get("present"):
            lines.append(
                f"- **{label}** (`{escape_markdown(s['job_status'])}`): "
                "*Metrics recorded (`results.json` only; no HTML/Excel artifacts present)*"
            )
        else:
            lines.append(
                f"- **{label}** (`{escape_markdown(s['job_status'])}`): *Not available in this run*"
            )

    if metrics_doc["flaky_cases"]:
        lines.extend(
            [
                "",
                "## Flaky Recoveries (Passed on Retry)",
                "",
                "| Test ID | Module | Attempts | Initial Outcome | Initial Failure Reason |",
                "| :--- | :--- | :---: | :---: | :--- |",
            ]
        )
        for fc in metrics_doc["flaky_cases"]:
            lines.append(
                f"| `{escape_markdown(fc['case_id'])}` | {escape_markdown(fc['module'])} | "
                f"{fc['attempts']} | `{escape_markdown(fc['initial_outcome'])}` | "
                f"{escape_markdown(fc['initial_failure_reason'])} |"
            )

    if metrics_doc["failed_cases"]:
        lines.extend(
            [
                "",
                "## Failed Test Cases",
                "",
                "| Test ID | Module | Severity | Outcome | Attempts | Failure Reason |",
                "| :--- | :--- | :---: | :---: | :---: | :--- |",
            ]
        )
        for fc in metrics_doc["failed_cases"]:
            lines.append(
                f"| `{escape_markdown(fc['case_id'])}` | {escape_markdown(fc['module'])} | "
                f"{escape_markdown(fc['severity'])} | `{escape_markdown(fc['outcome'])}` | "
                f"{fc['attempts']} | {escape_markdown(fc['failure_reason'])} |"
            )

    lines.append("")
    return "\n".join(lines)


def _render_readme_from_index(readme_path: Path, index_data: dict[str, Any]) -> Optional[str]:
    if not readme_path.is_file():
        return None
    content = readme_path.read_text(encoding="utf-8")
    runs: list[dict[str, Any]] = index_data.get("runs") or []
    latest_key = index_data.get("latest_run_key") or (runs[0]["run_key"] if runs else "")

    quick_lines = [
        README_QUICK_LINKS_START,
        "- **Latest Verified Summary:** [`latest-summary.md`](./latest-summary.md)",
        "- **Machine-Readable Run Index:** [`index.json`](./index.json)",
    ]
    if latest_key:
        quick_lines.append(
            f"- **Latest Archived Run (`{latest_key}`):** [`history/{latest_key}/summary.md`](./history/{latest_key}/summary.md)"
        )
    quick_lines.append(README_QUICK_LINKS_END)
    quick_block = "\n".join(quick_lines)

    table_lines = [
        README_HISTORY_START,
        "| Date (UTC) | Run | Commit | Completeness | Executed | Passed (Clean) | Flaky | Failed | Flaky Rate | Summary | Reports |",
        "| :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- | :--- |",
    ]
    for entry in runs:
        rk = entry["run_key"]
        run_num = entry["run_number"]
        run_id = entry["run_id"]
        run_url = entry.get("run_url") or ""
        run_cell = f"[#{run_num} (`{run_id}`)]({run_url})" if run_url.startswith("https://") else f"#{run_num} (`{run_id}`)"
        short_sha = str(entry.get("commit_sha") or "")[:7]
        comp = entry.get("completeness", "COMPLETE")
        executed = entry.get("executed", 0)
        passed = entry.get("passed")
        passed_cell = f"{passed} ({entry.get('overall_pass_pct')}%)" if passed is not None else "—"
        flaky_cell = str(entry.get("flaky")) if entry.get("flaky") is not None else "—"
        f_app = entry.get("failed_app")
        f_inf = entry.get("failed_infra")
        failed_cell = str(int(f_app or 0) + int(f_inf or 0)) if (f_app is not None or f_inf is not None) else "—"
        f_stat = entry.get("flaky_measurement_status", "NOT_MEASURED")
        f_pct = entry.get("flaky_rate_pct")
        flaky_rate_cell = f"`{f_pct}%` (`MEASURED`)" if (f_stat == "MEASURED" and f_pct is not None) else f"`{f_stat}`"
        paths = entry.get("paths") or {}
        rep_links: list[str] = []
        if paths.get("auth_html"):
            rep_links.append(f"[Auth HTML](./{paths['auth_html']})")
        if paths.get("no_auth_html"):
            rep_links.append(f"[No-Auth HTML](./{paths['no_auth_html']})")
        if paths.get("metrics_json"):
            rep_links.append(f"[JSON](./{paths['metrics_json']})")
        rep_cell = " · ".join(rep_links) if rep_links else "—"
        table_lines.append(
            f"| {entry['date_utc']} | {run_cell} | `{short_sha}` | `{comp}` | {executed} | "
            f"{passed_cell} | {flaky_cell} | {failed_cell} | {flaky_rate_cell} | "
            f"[`summary.md`](./history/{rk}/summary.md) | {rep_cell} |"
        )
    table_lines.append(README_HISTORY_END)
    table_block = "\n".join(table_lines)

    if README_QUICK_LINKS_START in content and README_QUICK_LINKS_END in content:
        content = re.sub(
            re.escape(README_QUICK_LINKS_START) + r".*?" + re.escape(README_QUICK_LINKS_END),
            quick_block,
            content,
            flags=re.DOTALL,
        )
    if README_HISTORY_START in content and README_HISTORY_END in content:
        content = re.sub(
            re.escape(README_HISTORY_START) + r".*?" + re.escape(README_HISTORY_END),
            table_block,
            content,
            flags=re.DOTALL,
        )
    return content


def archive_selenium_run(
    *,
    archive_root: Path,
    run_number: int,
    run_id: str,
    run_attempt: int = 1,
    run_url: str = "",
    commit_sha: str = "",
    branch: str = "",
    deployment_url: str = "https://harshav-info.github.io/Bio-analyzer-app/",
    no_auth_dir: Optional[Path] = None,
    auth_dir: Optional[Path] = None,
    no_auth_job_status: str = "unknown",
    auth_job_status: str = "unknown",
    generated_at_utc: Optional[str] = None,
    runtime_secrets: Optional[dict[str, str]] = None,
) -> dict[str, Any]:
    """Archive one CI run into ``archive_root`` with atomic secret scanning and deduplication."""
    now_utc = generated_at_utc or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    date_utc = now_utc[:10]
    run_key = make_run_key(date_utc, run_number, run_attempt)

    index_path = archive_root / "index.json"
    index_data = _load_json(index_path) or {
        "schema_version": ARCHIVE_SCHEMA_VERSION,
        "updated_at_utc": now_utc,
        "latest_run_key": None,
        "runs": [],
    }
    existing_runs: list[dict[str, Any]] = list(index_data.get("runs") or [])

    # Deduplicate strictly by (run_id, run_attempt)
    for entry in existing_runs:
        if str(entry.get("run_id")) == str(run_id) and int(entry.get("run_attempt", 1)) == int(run_attempt):
            return {
                "status": "skipped_duplicate",
                "run_key": entry.get("run_key", run_key),
                "archive_dir": str(archive_root / "history" / str(entry.get("run_key", run_key))),
            }

    dest_dir = archive_root / "history" / run_key
    if dest_dir.exists():
        raise ArchiveExistsError(
            f"Historical archive directory already exists and will not be overwritten: {dest_dir}"
        )

    no_auth_report = _load_json(no_auth_dir / "results.json") if no_auth_dir else None
    auth_report = _load_json(auth_dir / "results.json") if auth_dir else None

    metrics_doc = _compute_combined_metrics(
        no_auth_report=no_auth_report,
        auth_report=auth_report,
        run_key=run_key,
        date_utc=date_utc,
        generated_at_utc=now_utc,
        run_number=run_number,
        run_id=run_id,
        run_attempt=run_attempt,
        run_url=run_url,
        commit_sha=commit_sha,
        branch=branch,
        deployment_url=deployment_url,
        no_auth_job_status=no_auth_job_status,
        auth_job_status=auth_job_status,
    )

    # Stage everything in a temporary directory and scan BEFORE writing to archive_root
    with tempfile.TemporaryDirectory() as tmp_str:
        stage_run_dir = Path(tmp_str) / run_key
        stage_run_dir.mkdir(parents=True, exist_ok=True)

        archived_paths: dict[str, Optional[str]] = {
            "summary_md": f"history/{run_key}/summary.md",
            "metrics_json": f"history/{run_key}/metrics.json",
            "auth_html": None,
            "no_auth_html": None,
            "auth_automation_xlsx": None,
            "auth_summary_xlsx": None,
            "no_auth_automation_xlsx": None,
            "no_auth_summary_xlsx": None,
        }

        for suite_key, src_dir, prefix in (
            ("authenticated", auth_dir, "auth"),
            ("unauthenticated", no_auth_dir, "no_auth"),
        ):
            if src_dir is None or not src_dir.is_dir():
                continue
            suite_dest = stage_run_dir / suite_key
            copied_any = False
            for fname in ARCHIVED_SUITE_FILES:
                src_file = src_dir / fname
                if src_file.is_file():
                    suite_dest.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(src_file, suite_dest / fname)
                    copied_any = True
                    rel_file = f"history/{run_key}/{suite_key}/{fname}"
                    if fname == "report.html":
                        archived_paths[f"{prefix}_html"] = rel_file
                    elif fname == "Automation_Test_Report.xlsx":
                        archived_paths[f"{prefix}_automation_xlsx"] = rel_file
                    elif fname == "Summary_Report.xlsx":
                        archived_paths[f"{prefix}_summary_xlsx"] = rel_file
            if copied_any and not metrics_doc["suites"][suite_key]["present"]:
                metrics_doc["suites"][suite_key]["present"] = True

        run_summary_md = _render_run_summary_markdown(
            metrics_doc, archived_paths=archived_paths, link_prefix=".", is_latest=False
        )
        latest_summary_md = _render_run_summary_markdown(
            metrics_doc,
            archived_paths=archived_paths,
            link_prefix=f"./history/{run_key}",
            is_latest=True,
        )
        (stage_run_dir / "summary.md").write_text(run_summary_md, encoding="utf-8")
        (stage_run_dir / "metrics.json").write_text(
            json.dumps(metrics_doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
        )

        m = metrics_doc["metrics"]
        index_entry = {
            "run_key": run_key,
            "date_utc": date_utc,
            "generated_at_utc": now_utc,
            "run_number": int(run_number),
            "run_id": str(run_id),
            "run_attempt": int(run_attempt),
            "run_url": run_url,
            "branch": branch,
            "commit_sha": commit_sha,
            "deployment_url": deployment_url,
            "completeness": metrics_doc["completeness"],
            "total_live": m["total_live"],
            "executed": m["executed"],
            "passed": m["passed"],
            "passed_full": m["passed_full"],
            "passed_partial": m["passed_partial"],
            "flaky": m["flaky"],
            "failed_app": m["failed_app"],
            "failed_infra": m["failed_infra"],
            "skipped": m["skipped"],
            "blocked": m["blocked"],
            "overall_pass_pct": m["overall_pass_pct"],
            "critical_fail_pct": m["critical_fail_pct"],
            "flaky_measurement_status": m["flaky_measurement_status"],
            "flaky_rate_pct": m["flaky_rate_pct"],
            "gate_verdict": m["gate_verdict"],
            "paths": archived_paths,
        }
        updated_index = {
            "schema_version": ARCHIVE_SCHEMA_VERSION,
            "updated_at_utc": now_utc,
            "latest_run_key": run_key,
            "runs": [index_entry] + existing_runs,
        }
        updated_index_text = json.dumps(updated_index, indent=2, ensure_ascii=False) + "\n"
        updated_readme_text = _render_readme_from_index(archive_root / "README.md", updated_index)

        # Mandatory fail-closed pre-commit secret scan on ALL staged archive & root documents
        findings = scan_archive_directory(stage_run_dir, runtime_secrets=runtime_secrets)
        if findings:
            raise SecretScanError(findings)

        stage_root_docs = Path(tmp_str) / "root_docs_check"
        stage_root_docs.mkdir(parents=True, exist_ok=True)
        (stage_root_docs / "latest-summary.md").write_text(latest_summary_md, encoding="utf-8")
        (stage_root_docs / "index.json").write_text(updated_index_text, encoding="utf-8")
        if updated_readme_text is not None:
            (stage_root_docs / "README.md").write_text(updated_readme_text, encoding="utf-8")
        root_findings = scan_archive_directory(stage_root_docs, runtime_secrets=runtime_secrets)
        if root_findings:
            raise SecretScanError(root_findings)

        # Atomic commit to archive_root only after EVERY generated document passes secret scan
        dest_dir.parent.mkdir(parents=True, exist_ok=True)
        shutil.copytree(stage_run_dir, dest_dir)

    index_path.write_text(updated_index_text, encoding="utf-8")
    (archive_root / "latest-summary.md").write_text(latest_summary_md, encoding="utf-8")
    if updated_readme_text is not None:
        (archive_root / "README.md").write_text(updated_readme_text, encoding="utf-8")

    return {
        "status": "archived",
        "run_key": run_key,
        "completeness": metrics_doc["completeness"],
        "archive_dir": str(dest_dir),
    }


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description="Archive BioAnalyzer live Selenium reports into docs/selenium-reports/."
    )
    parser.add_argument("--archive-root", type=Path, default=Path("docs/selenium-reports"))
    parser.add_argument("--no-auth-dir", type=Path, default=None)
    parser.add_argument("--auth-dir", type=Path, default=None)
    parser.add_argument("--run-number", type=int, required=True)
    parser.add_argument("--run-id", required=True)
    parser.add_argument("--run-attempt", type=int, default=1)
    parser.add_argument("--run-url", default="")
    parser.add_argument("--commit-sha", required=True)
    parser.add_argument("--branch", required=True)
    parser.add_argument(
        "--deployment-url", default="https://harshav-info.github.io/Bio-analyzer-app/"
    )
    parser.add_argument("--no-auth-status", default="unknown")
    parser.add_argument("--auth-status", default="unknown")
    parser.add_argument("--generated-at-utc", default=None)
    args = parser.parse_args(argv)

    runtime_secrets = {
        k: (os.environ.get(k) or "").strip()
        for k in ("QA_EMAIL", "QA_PASSWORD", "E2E_TEST_PASSWORD")
        if (os.environ.get(k) or "").strip()
    }

    try:
        result = archive_selenium_run(
            archive_root=args.archive_root,
            run_number=args.run_number,
            run_id=args.run_id,
            run_attempt=args.run_attempt,
            run_url=args.run_url,
            commit_sha=args.commit_sha,
            branch=args.branch,
            deployment_url=args.deployment_url,
            no_auth_dir=args.no_auth_dir,
            auth_dir=args.auth_dir,
            no_auth_job_status=args.no_auth_status,
            auth_job_status=args.auth_status,
            generated_at_utc=args.generated_at_utc,
            runtime_secrets=runtime_secrets,
        )
    except SecretScanError as exc:
        sys.stderr.write(f"ERROR: {exc}\n")
        return 2
    except ArchiveExistsError as exc:
        sys.stderr.write(f"ERROR: {exc}\n")
        return 3

    sys.stdout.write(json.dumps(result) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
