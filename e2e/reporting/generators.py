"""Report generators: canonical JSON -> HTML, Excel (.xlsx), and Markdown summary."""

from __future__ import annotations

import html
import json
from pathlib import Path
from typing import Any, Iterable

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill

from e2e.framework.logging_utils import redact_secrets

_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def sanitize_excel_cell(value: Any, secrets: Iterable[str] = ()) -> Any:
    """Redact secrets and neutralize Excel formula injection on string cells."""
    if value is None or isinstance(value, (int, float, bool)):
        return value
    text = redact_secrets(str(value), secrets)
    if text and text[0] in _FORMULA_PREFIXES:
        return "'" + text
    return text


def write_json_report(
    report_data: dict[str, Any],
    output_path: Path,
    secrets: Iterable[str] = (),
) -> Path:
    """Write canonical machine-readable results.json with secret redaction."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    serialized = json.dumps(report_data, indent=2, ensure_ascii=False)
    output_path.write_text(redact_secrets(serialized, secrets), encoding="utf-8")
    return output_path


def _esc(value: Any, secrets: Iterable[str] = ()) -> str:
    if value is None:
        return ""
    return html.escape(redact_secrets(str(value), secrets), quote=True)


def _status_badge_class(display_status: str) -> str:
    mapping = {
        "PASS": "badge-pass",
        "PARTIAL": "badge-partial",
        "FAILED_APP": "badge-fail",
        "FAILED_INFRA": "badge-infra",
        "BLOCKED": "badge-blocked",
        "BLOCKED_UNCOLLECTED": "badge-blocked",
        "SKIPPED": "badge-skip",
        "FLAKY": "badge-partial",
    }
    return mapping.get(display_status, "badge-skip")


def write_html_report(
    report_data: dict[str, Any],
    output_path: Path,
    secrets: Iterable[str] = (),
) -> Path:
    """Render a self-contained, XSS-safe HTML report directly from canonical JSON."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    meta = report_data["run_metadata"]
    summary = report_data["summary"]
    recon = report_data["reconciliation"]
    results = report_data["results"]
    limitations = report_data.get("documented_limitations", [])

    flaky_display = (
        f"{summary['flaky_rate_pct']}%"
        if summary["flaky_rate_pct"] is not None
        else summary["flaky_measurement_status"]
    )

    notes_html = "".join(
        f"<li>{_esc(n, secrets)}</li>" for n in summary.get("gate_notes", [])
    )
    zt_html = "".join(
        f"<li><strong>{_esc(v['case_id'], secrets)}</strong> ({_esc(v['rule'], secrets)}): "
        f"{_esc(v['detail'], secrets)}</li>"
        for v in summary.get("zero_tolerance_violations", [])
    )

    rows_html: list[str] = []
    for r in results:
        art = r.get("artifacts") or {}
        links: list[str] = []
        if art.get("screenshot"):
            p = _esc(art["screenshot"], secrets)
            links.append(f'<a href="{p}">Screenshot</a>')
        if art.get("console_log"):
            p = _esc(art["console_log"], secrets)
            links.append(f'<a href="{p}">Console Log</a>')
        art_cell = " · ".join(links) if links else "—"
        badge_cls = _status_badge_class(r["display_status"])
        attempts_val = r.get("attempts") or 1
        init_fail = r.get("initial_failure_reason") or "—"
        rows_html.append(
            "<tr>"
            f"<td><code>{_esc(r['case_id'], secrets)}</code></td>"
            f"<td>{_esc(r['severity'], secrets)}</td>"
            f"<td>{_esc(r['tool_or_feature'], secrets)}</td>"
            f'<td><span class="badge {badge_cls}">{_esc(r["display_status"], secrets)}</span></td>'
            f"<td>{_esc(r['execution_outcome'], secrets)}</td>"
            f"<td>{_esc(r['coverage_scope'], secrets)}</td>"
            f"<td>{_esc(attempts_val, secrets)}</td>"
            f"<td>{_esc(r['duration_seconds'], secrets)}s</td>"
            f"<td>{_esc(init_fail, secrets)}</td>"
            f"<td>{_esc(r.get('failure_reason') or '—', secrets)}</td>"
            f"<td>{_esc(r.get('documented_limitation') or '—', secrets)}</td>"
            f"<td>{art_cell}</td>"
            "</tr>"
        )

    lim_rows = "".join(
        "<tr>"
        f"<td><code>{_esc(item['case_id'], secrets)}</code></td>"
        f"<td>{_esc(item['severity'], secrets)}</td>"
        f"<td>{_esc(item['tool_or_feature'], secrets)}</td>"
        f"<td>{_esc(item['limitation'], secrets)}</td>"
        "</tr>"
        for item in limitations
    )

    doc = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>BioAnalyzer Selenium E2E Report</title>
<style>
  body {{ font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background:#020b12; color:#e2f1f8; margin:0; padding:24px; }}
  h1, h2 {{ color:#00e5ff; margin-top:24px; }}
  .meta {{ color:#89a7b8; font-size:13px; margin-bottom:16px; }}
  .cards {{ display:grid; grid-template-columns:repeat(auto-fit, minmax(170px, 1fr)); gap:12px; margin:16px 0; }}
  .card {{ background:#061826; border:1px solid #123247; border-radius:10px; padding:14px; }}
  .card .label {{ font-size:11px; color:#89a7b8; text-transform:uppercase; letter-spacing:1px; }}
  .card .value {{ font-size:22px; font-weight:700; margin-top:6px; }}
  table {{ width:100%; border-collapse:collapse; margin-top:12px; font-size:13px; }}
  th, td {{ border:1px solid #123247; padding:8px 10px; text-align:left; vertical-align:top; }}
  th {{ background:#082032; color:#00e5ff; position:sticky; top:0; }}
  tr:nth-child(even) {{ background:#04131f; }}
  a {{ color:#4fd1ff; }}
  .badge {{ display:inline-block; padding:2px 8px; border-radius:999px; font-weight:700; font-size:11px; }}
  .badge-pass {{ background:#0d3b2e; color:#4ade80; border:1px solid #22c55e; }}
  .badge-partial {{ background:#3b2e0d; color:#facc15; border:1px solid #eab308; }}
  .badge-fail {{ background:#3f1018; color:#f87171; border:1px solid #ef4444; }}
  .badge-infra {{ background:#3b1f0d; color:#fb923c; border:1px solid #f97316; }}
  .badge-blocked {{ background:#2e163b; color:#c084fc; border:1px solid #a855f7; }}
  .badge-skip {{ background:#1e293b; color:#94a3b8; border:1px solid #64748b; }}
  .notice {{ background:#082032; border-left:4px solid #facc15; padding:10px 14px; margin:12px 0; }}
  .zt {{ background:#3f1018; border-left:4px solid #ef4444; padding:10px 14px; margin:12px 0; }}
</style>
</head>
<body>
  <h1>BioAnalyzer — Selenium E2E Test Report</h1>
  <div class="meta">
    Generated: {_esc(meta['generated_at_utc'], secrets)} · Mode: {_esc(meta['execution_mode'], secrets)} ·
    Host: {_esc(meta['target_host'], secrets)} · Python {_esc(meta['python_version'], secrets)} ·
    Selenium {_esc(meta['selenium_version'], secrets)} · Pytest {_esc(meta['pytest_version'], secrets)}
  </div>

  <div class="cards">
    <div class="card"><div class="label">Gate Verdict</div><div class="value">{_esc(summary['gate_verdict'], secrets)}</div></div>
    <div class="card"><div class="label">Scheduled (N)</div><div class="value">{_esc(summary['n_scheduled'], secrets)}</div></div>
    <div class="card"><div class="label">Overall Pass%</div><div class="value">{_esc(summary['overall_pass_pct'], secrets)}%</div></div>
    <div class="card"><div class="label">Passed (Full / Partial)</div><div class="value">{_esc(summary['passed_full'], secrets)} / {_esc(summary['passed_partial_coverage'], secrets)}</div></div>
    <div class="card"><div class="label">Critical Fail%</div><div class="value">{_esc(summary['critical_fail_pct'], secrets)}% ({_esc(summary['critical_nonpass'], secrets)}/{_esc(summary['critical_total'], secrets)})</div></div>
    <div class="card"><div class="label">Flaky (Retry)</div><div class="value">{_esc(summary.get('flaky', 0), secrets)}</div></div>
    <div class="card"><div class="label">Retries Enabled</div><div class="value">{_esc('Yes' if summary.get('retries_enabled', False) else 'No', secrets)}</div></div>
    <div class="card"><div class="label">Flaky Rate</div><div class="value">{_esc(flaky_display, secrets)}</div></div>
  </div>

  {f'<div class="zt"><strong>Zero-Tolerance Violations</strong><ul>{zt_html}</ul></div>' if zt_html else ''}
  {f'<div class="notice"><strong>Gate Notes</strong><ul>{notes_html}</ul></div>' if notes_html else ''}

  <h2>Inventory Reconciliation</h2>
  <p class="meta">
    Inventory Target: {_esc(recon['inventory_target_total'], secrets)} ·
    Scheduled: {_esc(recon['scheduled'], secrets)} ·
    Collected: {_esc(recon['collected'], secrets)} ·
    Executed: {_esc(recon['executed'], secrets)} ·
    Deselected: {_esc(recon['deselected'], secrets)} ·
    Missing/Uncollected: {_esc(len(recon['missing_or_uncollected']), secrets)}
  </p>

  <h2>Test Case Results</h2>
  <table>
    <thead>
      <tr>
        <th>Case ID</th><th>Severity</th><th>Tool / Feature</th><th>Display Status</th>
        <th>Outcome</th><th>Coverage</th><th>Attempts</th><th>Duration</th><th>Initial Failure</th><th>Failure Reason</th>
        <th>Documented Limitation</th><th>Evidence</th>
      </tr>
    </thead>
    <tbody>
      {''.join(rows_html)}
    </tbody>
  </table>

  <h2>Documented Partial-Coverage Limitations</h2>
  <table>
    <thead><tr><th>Case ID</th><th>Severity</th><th>Tool / Feature</th><th>Limitation</th></tr></thead>
    <tbody>{lim_rows}</tbody>
  </table>
</body>
</html>
"""
    output_path.write_text(doc, encoding="utf-8")
    return output_path


def write_excel_report(
    report_data: dict[str, Any],
    output_path: Path,
    secrets: Iterable[str] = (),
) -> Path:
    """Generate 4-sheet Excel (.xlsx) workbook from canonical JSON with formula sanitization."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    wb = Workbook()

    header_fill = PatternFill(start_color="082032", end_color="082032", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True)
    status_fills = {
        "PASS": PatternFill(start_color="D1FAE5", end_color="D1FAE5", fill_type="solid"),
        "PARTIAL": PatternFill(start_color="FEF3C7", end_color="FEF3C7", fill_type="solid"),
        "FAILED_APP": PatternFill(start_color="FEE2E2", end_color="FEE2E2", fill_type="solid"),
        "FAILED_INFRA": PatternFill(start_color="FFEDD5", end_color="FFEDD5", fill_type="solid"),
        "BLOCKED": PatternFill(start_color="F3E8FF", end_color="F3E8FF", fill_type="solid"),
        "BLOCKED_UNCOLLECTED": PatternFill(start_color="F3E8FF", end_color="F3E8FF", fill_type="solid"),
        "SKIPPED": PatternFill(start_color="E2E8F0", end_color="E2E8F0", fill_type="solid"),
        "FLAKY": PatternFill(start_color="FEF3C7", end_color="FEF3C7", fill_type="solid"),
    }

    def _style_header(ws, cols: list[str]) -> None:
        ws.append([sanitize_excel_cell(c, secrets) for c in cols])
        for cell in ws[1]:
            cell.fill = header_fill
            cell.font = header_font
            cell.alignment = Alignment(vertical="center", wrap_text=True)
        ws.freeze_panes = "A2"

    # Sheet 1: Executive Summary
    ws_sum = wb.active
    ws_sum.title = "Executive Summary"
    _style_header(ws_sum, ["Metric", "Value"])
    meta = report_data["run_metadata"]
    summary = report_data["summary"]
    recon = report_data["reconciliation"]
    flaky_val = (
        f"{summary['flaky_rate_pct']}%"
        if summary["flaky_rate_pct"] is not None
        else summary["flaky_measurement_status"]
    )
    summary_rows = [
        ("Gate Verdict", summary["gate_verdict"]),
        ("Generated At (UTC)", meta["generated_at_utc"]),
        ("Execution Mode", meta["execution_mode"]),
        ("Target Host", meta["target_host"]),
        ("Inventory Target Total", recon["inventory_target_total"]),
        ("Scheduled (N_scheduled)", summary["n_scheduled"]),
        ("Collected", recon["collected"]),
        ("Executed", recon["executed"]),
        ("Deselected", recon["deselected"]),
        ("Missing / Uncollected", len(recon["missing_or_uncollected"])),
        ("Passed (Total)", summary["passed"]),
        ("Passed (Full Coverage)", summary["passed_full"]),
        ("Passed (Partial Coverage)", summary["passed_partial_coverage"]),
        ("Failed (App)", summary["failed_app"]),
        ("Failed (Infra)", summary["failed_infra"]),
        ("Blocked", summary["blocked"]),
        ("Skipped", summary["skipped"]),
        ("Flaky (Observed)", summary["flaky"]),
        ("Overall Pass %", f"{summary['overall_pass_pct']}%"),
        ("Critical Total (C_total)", summary["critical_total"]),
        ("Critical Non-Pass (C_nonpass)", summary["critical_nonpass"]),
        ("Critical Fail %", f"{summary['critical_fail_pct']}%"),
        ("Retries Enabled", str(summary.get("retries_enabled", False))),
        ("Flaky Measurement Status", summary.get("flaky_measurement_status", "NOT_MEASURED")),
        ("Flaky Rate", flaky_val),
        ("Flaky Gate Status", summary.get("flaky_gate_status", "NOT_EVALUATED")),
        ("Zero-Tolerance Violations", len(summary["zero_tolerance_violations"])),
        ("Gate Notes", " | ".join(summary.get("gate_notes", [])) or "None"),
    ]
    for k, v in summary_rows:
        ws_sum.append([sanitize_excel_cell(k, secrets), sanitize_excel_cell(v, secrets)])
    ws_sum.column_dimensions["A"].width = 30
    ws_sum.column_dimensions["B"].width = 64

    # Sheet 2: Test Results
    ws_res = wb.create_sheet("Test Results")
    res_cols = [
        "Case ID",
        "Category",
        "Tool / Feature",
        "Severity",
        "Test Name",
        "Description",
        "Display Status",
        "Execution Outcome",
        "Coverage Scope",
        "Duration (s)",
        "Attempts",
        "Initial Outcome",
        "Initial Failure Reason",
        "Timestamp (UTC)",
        "Failure Reason",
        "Documented Limitation",
        "Screenshot Path",
        "Console Log Path",
    ]
    _style_header(ws_res, res_cols)
    for r in report_data["results"]:
        art = r.get("artifacts") or {}
        row = [
            r["case_id"],
            r["category"],
            r["tool_or_feature"],
            r["severity"],
            r["test_name"],
            r["description"],
            r["display_status"],
            r["execution_outcome"],
            r["coverage_scope"],
            r["duration_seconds"],
            int(r.get("attempts") or 1),
            r.get("initial_outcome") or r["execution_outcome"],
            r.get("initial_failure_reason") or "",
            r["timestamp_utc"],
            r.get("failure_reason") or "",
            r.get("documented_limitation") or "",
            art.get("screenshot") or "",
            art.get("console_log") or "",
        ]
        ws_res.append([sanitize_excel_cell(val, secrets) for val in row])
        fill = status_fills.get(r["display_status"])
        if fill:
            ws_res.cell(row=ws_res.max_row, column=7).fill = fill
    ws_res.auto_filter.ref = ws_res.dimensions

    # Sheet 3: Documented Limitations
    ws_lim = wb.create_sheet("Documented Limitations")
    _style_header(ws_lim, ["Case ID", "Severity", "Tool / Feature", "Documented Limitation"])
    for item in report_data.get("documented_limitations", []):
        ws_lim.append(
            [
                sanitize_excel_cell(item["case_id"], secrets),
                sanitize_excel_cell(item["severity"], secrets),
                sanitize_excel_cell(item["tool_or_feature"], secrets),
                sanitize_excel_cell(item["limitation"], secrets),
            ]
        )
    ws_lim.column_dimensions["A"].width = 16
    ws_lim.column_dimensions["B"].width = 12
    ws_lim.column_dimensions["C"].width = 24
    ws_lim.column_dimensions["D"].width = 90

    # Sheet 4: Evidence Index
    ws_ev = wb.create_sheet("Evidence Index")
    _style_header(ws_ev, ["Case ID", "Artifact Type", "Relative Path"])
    for r in report_data["results"]:
        art = r.get("artifacts") or {}
        if art.get("screenshot"):
            ws_ev.append(
                [
                    sanitize_excel_cell(r["case_id"], secrets),
                    "screenshot",
                    sanitize_excel_cell(art["screenshot"], secrets),
                ]
            )
        if art.get("console_log"):
            ws_ev.append(
                [
                    sanitize_excel_cell(r["case_id"], secrets),
                    "console_log",
                    sanitize_excel_cell(art["console_log"], secrets),
                ]
            )
    ws_ev.column_dimensions["A"].width = 18
    ws_ev.column_dimensions["B"].width = 18
    ws_ev.column_dimensions["C"].width = 64

    wb.save(output_path)
    return output_path


def write_markdown_summary(
    report_data: dict[str, Any],
    output_path: Path,
    secrets: Iterable[str] = (),
) -> Path:
    """Write a concise consolidated Markdown summary suitable for CI job summaries."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    meta = report_data["run_metadata"]
    summary = report_data["summary"]
    recon = report_data["reconciliation"]
    flaky_str = (
        f"{summary['flaky_rate_pct']}%"
        if summary.get("flaky_rate_pct") is not None
        else f"{summary.get('flaky_measurement_status', 'NOT_MEASURED')} ({summary.get('flaky_gate_status', 'NOT_EVALUATED')})"
    )

    lines = [
        "# BioAnalyzer Selenium E2E Summary",
        "",
        f"- **Gate Verdict:** `{summary['gate_verdict']}`",
        f"- **Generated (UTC):** `{meta['generated_at_utc']}`",
        f"- **Target Host:** `{meta['target_host']}`",
        f"- **Scheduled (`N_scheduled`):** `{summary['n_scheduled']}` "
        f"(Inventory: `{recon['inventory_target_total']}`, Collected: `{recon['collected']}`, "
        f"Executed: `{recon['executed']}`, Deselected: `{recon['deselected']}`, "
        f"Missing: `{len(recon['missing_or_uncollected'])}`)",
        f"- **Overall Pass%:** `{summary['overall_pass_pct']}%` "
        f"(`passed={summary['passed']}`: `{summary['passed_full']}` full, "
        f"`{summary['passed_partial_coverage']}` partial)",
        f"- **Critical Fail%:** `{summary['critical_fail_pct']}%` "
        f"(`{summary['critical_nonpass']}/{summary['critical_total']}`)",
        f"- **Outcomes:** `failed_app={summary['failed_app']}`, `failed_infra={summary['failed_infra']}`, "
        f"`blocked={summary['blocked']}`, `skipped={summary['skipped']}`, `flaky={summary['flaky']}`",
        f"- **Flaky Rate:** `{flaky_str}`",
    ]
    if summary.get("gate_notes"):
        lines.append("")
        lines.append("## Gate Notes")
        for note in summary["gate_notes"]:
            lines.append(f"- {redact_secrets(note, secrets)}")
    if summary.get("zero_tolerance_violations"):
        lines.append("")
        lines.append("## Zero-Tolerance Violations")
        for v in summary["zero_tolerance_violations"]:
            lines.append(
                f"- **{v['case_id']}** ({v['rule']}): {redact_secrets(v['detail'], secrets)}"
            )

    output_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return output_path


def _result_module(r: dict[str, Any]) -> str:
    return str(r.get("tool_or_feature") or r.get("category") or "Unknown")


def _result_expected(r: dict[str, Any]) -> str:
    val = r.get("expected_result")
    if val is not None and str(val).strip():
        return str(val).strip()
    desc = r.get("description")
    return str(desc).strip() if desc is not None and str(desc).strip() else ""


def _result_actual(r: dict[str, Any]) -> str:
    val = r.get("actual_result")
    if val is not None and str(val).strip():
        return str(val).strip()
    outcome = str(r.get("execution_outcome") or "")
    if outcome == "passed":
        scope = str(r.get("coverage_scope") or "full")
        return "Passed (partial coverage)" if scope == "partial" else "Passed (full coverage)"
    if outcome == "flaky":
        return f"Flaky (passed on retry; attempts={int(r.get('attempts') or 2)})"
    reason = r.get("failure_reason")
    if reason is not None and str(reason).strip():
        return str(reason).strip()
    return str(r.get("display_status") or outcome or "")


def _is_failed_outcome(r: dict[str, Any]) -> bool:
    return str(r.get("execution_outcome") or "") in {"failed_app", "failed_infra"}


def _total_duration_seconds(results: list[dict[str, Any]]) -> float:
    return round(sum(float(r.get("duration_seconds") or 0.0) for r in results), 3)


def _compute_module_stats(results: list[dict[str, Any]]) -> list[dict[str, Any]]:
    by_mod: dict[str, dict[str, Any]] = {}
    for r in results:
        mod = _result_module(r)
        entry = by_mod.setdefault(
            mod,
            {
                "module": mod,
                "total": 0,
                "passed": 0,
                "flaky": 0,
                "failed": 0,
                "skipped": 0,
                "blocked": 0,
                "duration_seconds": 0.0,
            },
        )
        entry["total"] += 1
        outcome = str(r.get("execution_outcome") or "")
        if outcome == "passed":
            entry["passed"] += 1
        elif outcome == "flaky":
            entry["flaky"] += 1
        elif outcome in {"failed_app", "failed_infra"}:
            entry["failed"] += 1
        elif outcome == "skipped":
            entry["skipped"] += 1
        elif outcome == "blocked":
            entry["blocked"] += 1
        entry["duration_seconds"] = round(
            entry["duration_seconds"] + float(r.get("duration_seconds") or 0.0), 3
        )
    rows: list[dict[str, Any]] = []
    for mod in sorted(by_mod.keys()):
        e = by_mod[mod]
        denom = e["total"]
        e["pass_pct"] = round((e["passed"] / denom) * 100.0, 2) if denom > 0 else 0.0
        rows.append(e)
    return rows


def _create_styled_workbook():
    wb = Workbook()
    header_fill = PatternFill(start_color="082032", end_color="082032", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True)
    status_fills = {
        "PASS": PatternFill(start_color="D1FAE5", end_color="D1FAE5", fill_type="solid"),
        "PARTIAL": PatternFill(start_color="FEF3C7", end_color="FEF3C7", fill_type="solid"),
        "FAILED_APP": PatternFill(start_color="FEE2E2", end_color="FEE2E2", fill_type="solid"),
        "FAILED_INFRA": PatternFill(start_color="FFEDD5", end_color="FFEDD5", fill_type="solid"),
        "BLOCKED": PatternFill(start_color="F3E8FF", end_color="F3E8FF", fill_type="solid"),
        "BLOCKED_UNCOLLECTED": PatternFill(start_color="F3E8FF", end_color="F3E8FF", fill_type="solid"),
        "SKIPPED": PatternFill(start_color="E2E8F0", end_color="E2E8F0", fill_type="solid"),
        "FLAKY": PatternFill(start_color="FEF3C7", end_color="FEF3C7", fill_type="solid"),
    }
    return wb, header_fill, header_font, status_fills


def _apply_header_and_widths(ws, cols: list[str], widths: list[int], header_fill, header_font, secrets: Iterable[str]) -> None:
    ws.append([sanitize_excel_cell(c, secrets) for c in cols])
    for cell in ws[1]:
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(vertical="center", wrap_text=True)
    ws.freeze_panes = "A2"
    for idx, width in enumerate(widths, start=1):
        col_letter = ws.cell(row=1, column=idx).column_letter
        ws.column_dimensions[col_letter].width = width


def write_automation_test_report_xlsx(
    report_data: dict[str, Any],
    output_path: Path,
    secrets: Iterable[str] = (),
) -> Path:
    """Generate Automation_Test_Report.xlsx with the exact 6 required worksheets."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    wb, header_fill, header_font, status_fills = _create_styled_workbook()

    results: list[dict[str, Any]] = list(report_data.get("results") or [])
    meta = report_data.get("run_metadata") or {}
    summary = report_data.get("summary") or {}
    recon = report_data.get("reconciliation") or {}

    case_cols = [
        "Test ID",
        "Module",
        "Test Name",
        "Status",
        "Execution Time",
        "Priority",
        "Expected Result",
        "Actual Result",
        "Failure Reason",
        "Coverage Scope",
        "Attempts",
        "Initial Outcome",
        "Initial Failure Reason",
    ]
    case_widths = [15, 24, 42, 16, 15, 12, 48, 40, 48, 15, 10, 16, 48]

    def _append_case_rows(ws, subset: list[dict[str, Any]]) -> None:
        for r in subset:
            status_str = str(r.get("display_status") or r.get("execution_outcome") or "")
            row = [
                r.get("case_id") or "",
                _result_module(r),
                r.get("test_name") or "",
                status_str,
                round(float(r.get("duration_seconds") or 0.0), 3),
                r.get("severity") or "Unknown",
                _result_expected(r),
                _result_actual(r),
                r.get("failure_reason") or "",
                r.get("coverage_scope") or "",
                int(r.get("attempts") or 1),
                r.get("initial_outcome") or r.get("execution_outcome") or "",
                r.get("initial_failure_reason") or "",
            ]
            ws.append([sanitize_excel_cell(v, secrets) for v in row])
            fill = status_fills.get(status_str)
            if fill:
                ws.cell(row=ws.max_row, column=4).fill = fill
        if ws.max_row >= 1:
            ws.auto_filter.ref = ws.dimensions

    # 1. Executed Test Cases
    ws_exec = wb.active
    ws_exec.title = "Executed Test Cases"
    _apply_header_and_widths(ws_exec, case_cols, case_widths, header_fill, header_font, secrets)
    _append_case_rows(ws_exec, results)

    # 2. Passed Tests
    ws_pass = wb.create_sheet("Passed Tests")
    _apply_header_and_widths(ws_pass, case_cols, case_widths, header_fill, header_font, secrets)
    _append_case_rows(ws_pass, [r for r in results if str(r.get("execution_outcome") or "") == "passed"])

    # 3. Failed Tests
    ws_fail = wb.create_sheet("Failed Tests")
    _apply_header_and_widths(ws_fail, case_cols, case_widths, header_fill, header_font, secrets)
    _append_case_rows(ws_fail, [r for r in results if _is_failed_outcome(r)])

    # 4. Skipped Tests
    ws_skip = wb.create_sheet("Skipped Tests")
    _apply_header_and_widths(ws_skip, case_cols, case_widths, header_fill, header_font, secrets)
    _append_case_rows(ws_skip, [r for r in results if str(r.get("execution_outcome") or "") == "skipped"])

    # 5. Execution Metrics
    ws_met = wb.create_sheet("Execution Metrics")
    _apply_header_and_widths(ws_met, ["Metric", "Value"], [32, 60], header_fill, header_font, secrets)
    flaky_val = (
        f"{summary['flaky_rate_pct']}%"
        if summary.get("flaky_rate_pct") is not None
        else summary.get("flaky_measurement_status", "NOT_MEASURED")
    )
    failed_total = int(summary.get("failed_app", 0)) + int(summary.get("failed_infra", 0))
    metric_rows = [
        ("Gate Verdict", summary.get("gate_verdict", "")),
        ("Generated At (UTC)", meta.get("generated_at_utc", "")),
        ("Execution Mode", meta.get("execution_mode", "")),
        ("Target Host", meta.get("target_host", "")),
        ("Scheduled (N_scheduled)", summary.get("n_scheduled", len(results))),
        ("Executed", recon.get("executed", len(results))),
        ("Passed (Total)", summary.get("passed", 0)),
        ("Passed (Full Coverage)", summary.get("passed_full", 0)),
        ("Passed (Partial Coverage)", summary.get("passed_partial_coverage", 0)),
        ("Failed (Total)", failed_total),
        ("Failed (App)", summary.get("failed_app", 0)),
        ("Failed (Infra)", summary.get("failed_infra", 0)),
        ("Blocked", summary.get("blocked", 0)),
        ("Skipped", summary.get("skipped", 0)),
        ("Flaky (Recovered on Retry)", summary.get("flaky", 0)),
        ("Overall Pass %", f"{summary.get('overall_pass_pct', 0.0)}%"),
        ("Total Execution Duration (s)", _total_duration_seconds(results)),
        ("Critical Total", summary.get("critical_total", 0)),
        ("Critical Non-Pass", summary.get("critical_nonpass", 0)),
        ("Critical Fail %", f"{summary.get('critical_fail_pct', 0.0)}%"),
        ("Flaky Measurement Status", summary.get("flaky_measurement_status", "NOT_MEASURED")),
        ("Flaky Rate", flaky_val),
        ("Flaky Gate Status", summary.get("flaky_gate_status", "NOT_EVALUATED")),
        ("Zero-Tolerance Violations", len(summary.get("zero_tolerance_violations") or [])),
    ]
    for k, v in metric_rows:
        ws_met.append([sanitize_excel_cell(k, secrets), sanitize_excel_cell(v, secrets)])

    # 6. Defect Summary
    ws_def = wb.create_sheet("Defect Summary")
    def_cols = [
        "Test ID",
        "Module",
        "Priority",
        "Status",
        "Attempts",
        "Initial Failure Reason",
        "Failure Reason",
        "Screenshot Path",
        "Console Log Path",
    ]
    _apply_header_and_widths(ws_def, def_cols, [15, 24, 12, 18, 10, 48, 52, 38, 38], header_fill, header_font, secrets)
    defects = [
        r
        for r in results
        if str(r.get("execution_outcome") or "") in {"failed_app", "failed_infra", "blocked", "flaky"}
    ]
    for r in defects:
        art = r.get("artifacts") or {}
        row = [
            r.get("case_id") or "",
            _result_module(r),
            r.get("severity") or "Unknown",
            r.get("display_status") or r.get("execution_outcome") or "",
            int(r.get("attempts") or 1),
            r.get("initial_failure_reason") or "",
            r.get("failure_reason") or "",
            art.get("screenshot") or "",
            art.get("console_log") or "",
        ]
        ws_def.append([sanitize_excel_cell(v, secrets) for v in row])
    if ws_def.max_row >= 1:
        ws_def.auto_filter.ref = ws_def.dimensions

    wb.save(output_path)
    return output_path


def write_failed_cases_xlsx(
    report_data: dict[str, Any],
    output_path: Path,
    secrets: Iterable[str] = (),
) -> Path:
    """Generate Failed_Test_Cases.xlsx containing all failed cases."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    wb, header_fill, header_font, _ = _create_styled_workbook()
    ws = wb.active
    ws.title = "Failed Tests"
    cols = [
        "Test ID",
        "Module",
        "Test Name",
        "Priority",
        "Execution Time",
        "Expected Result",
        "Actual Result",
        "Failure Reason",
        "Attempts",
        "Initial Failure Reason",
    ]
    _apply_header_and_widths(ws, cols, [15, 24, 42, 12, 15, 48, 40, 52, 10, 48], header_fill, header_font, secrets)
    results = [r for r in (report_data.get("results") or []) if _is_failed_outcome(r)]
    for r in results:
        row = [
            r.get("case_id") or "",
            _result_module(r),
            r.get("test_name") or "",
            r.get("severity") or "Unknown",
            round(float(r.get("duration_seconds") or 0.0), 3),
            _result_expected(r),
            _result_actual(r),
            r.get("failure_reason") or "",
            int(r.get("attempts") or 1),
            r.get("initial_failure_reason") or "",
        ]
        ws.append([sanitize_excel_cell(v, secrets) for v in row])
    ws.auto_filter.ref = ws.dimensions
    wb.save(output_path)
    return output_path


def write_passed_cases_xlsx(
    report_data: dict[str, Any],
    output_path: Path,
    secrets: Iterable[str] = (),
) -> Path:
    """Generate Passed_Test_Cases.xlsx containing all passed cases and execution details."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    wb, header_fill, header_font, status_fills = _create_styled_workbook()
    ws = wb.active
    ws.title = "Passed Tests"
    cols = [
        "Test ID",
        "Module",
        "Test Name",
        "Status",
        "Priority",
        "Execution Time",
        "Expected Result",
        "Actual Result",
        "Coverage Scope",
    ]
    _apply_header_and_widths(ws, cols, [15, 24, 42, 14, 12, 15, 48, 36, 15], header_fill, header_font, secrets)
    results = [r for r in (report_data.get("results") or []) if str(r.get("execution_outcome") or "") == "passed"]
    for r in results:
        status_str = str(r.get("display_status") or "PASS")
        row = [
            r.get("case_id") or "",
            _result_module(r),
            r.get("test_name") or "",
            status_str,
            r.get("severity") or "Unknown",
            round(float(r.get("duration_seconds") or 0.0), 3),
            _result_expected(r),
            _result_actual(r),
            r.get("coverage_scope") or "",
        ]
        ws.append([sanitize_excel_cell(v, secrets) for v in row])
        fill = status_fills.get(status_str)
        if fill:
            ws.cell(row=ws.max_row, column=4).fill = fill
    ws.auto_filter.ref = ws.dimensions
    wb.save(output_path)
    return output_path


def write_summary_report_xlsx(
    report_data: dict[str, Any],
    output_path: Path,
    secrets: Iterable[str] = (),
) -> Path:
    """Generate Summary_Report.xlsx with overall execution metrics and module-level statistics."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    wb, header_fill, header_font, _ = _create_styled_workbook()
    results: list[dict[str, Any]] = list(report_data.get("results") or [])
    summary = report_data.get("summary") or {}
    meta = report_data.get("run_metadata") or {}

    ws_sum = wb.active
    ws_sum.title = "Execution Summary"
    _apply_header_and_widths(ws_sum, ["Metric", "Value"], [32, 54], header_fill, header_font, secrets)
    failed_total = int(summary.get("failed_app", 0)) + int(summary.get("failed_infra", 0))
    flaky_val = (
        f"{summary['flaky_rate_pct']}%"
        if summary.get("flaky_rate_pct") is not None
        else summary.get("flaky_measurement_status", "NOT_MEASURED")
    )
    overall_rows = [
        ("Gate Verdict", summary.get("gate_verdict", "")),
        ("Generated At (UTC)", meta.get("generated_at_utc", "")),
        ("Target Host", meta.get("target_host", "")),
        ("Total Scheduled", summary.get("n_scheduled", len(results))),
        ("Passed (Total)", summary.get("passed", 0)),
        ("Passed (Full Coverage)", summary.get("passed_full", 0)),
        ("Passed (Partial Coverage)", summary.get("passed_partial_coverage", 0)),
        ("Flaky (Recovered on Retry)", summary.get("flaky", 0)),
        ("Failed (Total)", failed_total),
        ("Skipped", summary.get("skipped", 0)),
        ("Blocked", summary.get("blocked", 0)),
        ("Pass Percentage", f"{summary.get('overall_pass_pct', 0.0)}%"),
        ("Critical Fail Percentage", f"{summary.get('critical_fail_pct', 0.0)}%"),
        ("Execution Duration (s)", _total_duration_seconds(results)),
        ("Flaky Measurement Status", summary.get("flaky_measurement_status", "NOT_MEASURED")),
        ("Flaky Rate", flaky_val),
    ]
    for k, v in overall_rows:
        ws_sum.append([sanitize_excel_cell(k, secrets), sanitize_excel_cell(v, secrets)])

    ws_mod = wb.create_sheet("Module Statistics")
    mod_cols = ["Module", "Total", "Passed", "Flaky", "Failed", "Skipped", "Blocked", "Pass %", "Duration (s)"]
    _apply_header_and_widths(ws_mod, mod_cols, [28, 10, 10, 10, 10, 10, 10, 12, 14], header_fill, header_font, secrets)
    for m in _compute_module_stats(results):
        row = [
            m["module"],
            m["total"],
            m["passed"],
            m["flaky"],
            m["failed"],
            m["skipped"],
            m["blocked"],
            f"{m['pass_pct']}%",
            m["duration_seconds"],
        ]
        ws_mod.append([sanitize_excel_cell(v, secrets) for v in row])
    ws_mod.auto_filter.ref = ws_mod.dimensions

    wb.save(output_path)
    return output_path


def generate_all_reports(
    report_data: dict[str, Any],
    reports_dir: Path,
    secrets: Iterable[str] = (),
) -> dict[str, Path]:
    """Generate canonical results.json plus HTML, Excel workbooks, and Markdown summary."""
    reports_dir.mkdir(parents=True, exist_ok=True)
    return {
        "json": write_json_report(report_data, reports_dir / "results.json", secrets=secrets),
        "html": write_html_report(report_data, reports_dir / "report.html", secrets=secrets),
        "xlsx": write_excel_report(report_data, reports_dir / "report.xlsx", secrets=secrets),
        "automation_report_xlsx": write_automation_test_report_xlsx(
            report_data, reports_dir / "Automation_Test_Report.xlsx", secrets=secrets
        ),
        "failed_xlsx": write_failed_cases_xlsx(
            report_data, reports_dir / "Failed_Test_Cases.xlsx", secrets=secrets
        ),
        "passed_xlsx": write_passed_cases_xlsx(
            report_data, reports_dir / "Passed_Test_Cases.xlsx", secrets=secrets
        ),
        "summary_xlsx": write_summary_report_xlsx(
            report_data, reports_dir / "Summary_Report.xlsx", secrets=secrets
        ),
        "markdown": write_markdown_summary(report_data, reports_dir / "summary.md", secrets=secrets),
    }
