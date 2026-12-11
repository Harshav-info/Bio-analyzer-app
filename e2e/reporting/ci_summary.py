"""Combined GitHub Actions step-summary generator for live BioAnalyzer Selenium runs.

Uses Python standard library only so CI summary jobs require zero extra pip packages.
Merges `no-auth` and `authenticated` canonical results.json files without double-counting,
handles missing/skipped suites honestly, redacts secrets, and escapes untrusted Markdown.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Optional

from e2e.framework.logging_utils import redact_secrets

_MD_SPECIAL_RE = re.compile(r"([\\`*_\[\]()<>|])")


def escape_markdown(text: Any, secrets: Iterable[str] = ()) -> str:
    """Redact secrets and escape untrusted Markdown/table characters safely."""
    if text is None:
        return ""
    cleaned = redact_secrets(str(text), secrets)
    cleaned = cleaned.replace("\r\n", " ").replace("\n", " ").replace("\r", " ").strip()
    return _MD_SPECIAL_RE.sub(r"\\\1", cleaned)


def _load_results_json(path: Optional[Path]) -> Optional[dict[str, Any]]:
    if path is None or not path.is_file():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else None
    except Exception:
        return None


def build_combined_ci_summary(
    *,
    no_auth_report: Optional[dict[str, Any]],
    auth_report: Optional[dict[str, Any]],
    deployment_url: str,
    build_status: str,
    deploy_status: str,
    no_auth_job_status: str = "unknown",
    auth_job_status: str = "unknown",
    run_url: Optional[str] = None,
    no_auth_artifact_name: str = "bioanalyzer-e2e-reports-no-auth",
    auth_artifact_name: str = "bioanalyzer-e2e-reports-authenticated",
    artifact_retention_days: int = 30,
    expected_total_live_cases: int = 109,
    generated_at_utc: Optional[str] = None,
    secrets: Iterable[str] = (),
) -> str:
    """Merge live no-auth and authenticated JSON reports into a safe GitHub Actions summary."""
    timestamp = generated_at_utc or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    # Deduplicate strictly by case_id (live Selenium cases only; never double-count)
    merged_by_id: dict[str, dict[str, Any]] = {}
    suite_notes: list[str] = []

    no_auth_present = no_auth_report is not None
    auth_present = auth_report is not None

    if no_auth_present:
        for r in no_auth_report.get("results") or []:
            cid = str(r.get("case_id") or "").strip()
            if cid and cid not in merged_by_id:
                merged_by_id[cid] = r
    else:
        suite_notes.append(
            f"Unauthenticated report (`{no_auth_artifact_name}/results.json`) was not available "
            f"(job status: `{escape_markdown(no_auth_job_status, secrets)}`)."
        )

    if auth_present:
        for r in auth_report.get("results") or []:
            cid = str(r.get("case_id") or "").strip()
            if cid and cid not in merged_by_id:
                merged_by_id[cid] = r
    else:
        suite_notes.append(
            f"Authenticated report (`{auth_artifact_name}/results.json`) was not available "
            f"(job status: `{escape_markdown(auth_job_status, secrets)}`; may have been skipped if QA secrets are unconfigured)."
        )

    all_cases = [merged_by_id[cid] for cid in sorted(merged_by_id.keys())]

    passed = 0
    passed_full = 0
    passed_partial = 0
    flaky = 0
    failed_app = 0
    failed_infra = 0
    skipped = 0
    blocked = 0
    total_duration = 0.0

    mod_stats: dict[str, dict[str, int]] = {}
    failed_rows: list[dict[str, Any]] = []
    flaky_rows: list[dict[str, Any]] = []

    for r in all_cases:
        outcome = str(r.get("execution_outcome") or "")
        scope = str(r.get("coverage_scope") or "full")
        mod = str(r.get("tool_or_feature") or r.get("category") or "Unknown")
        dur = float(r.get("duration_seconds") or 0.0)
        total_duration += dur

        ms = mod_stats.setdefault(mod, {"passed": 0, "flaky": 0, "failed": 0, "other": 0, "total": 0})
        ms["total"] += 1

        if outcome == "passed":
            passed += 1
            ms["passed"] += 1
            if scope == "partial":
                passed_partial += 1
            else:
                passed_full += 1
        elif outcome == "flaky":
            flaky += 1
            ms["flaky"] += 1
            flaky_rows.append(r)
        elif outcome == "failed_app":
            failed_app += 1
            ms["failed"] += 1
            failed_rows.append(r)
        elif outcome == "failed_infra":
            failed_infra += 1
            ms["failed"] += 1
            failed_rows.append(r)
        elif outcome == "skipped":
            skipped += 1
            ms["other"] += 1
        else:
            blocked += 1
            ms["other"] += 1

    failed_total = failed_app + failed_infra
    executed = len(all_cases)
    total_live = max(expected_total_live_cases, executed)
    incomplete = (not no_auth_present) or (not auth_present) or (executed < expected_total_live_cases)

    # Determine whether retries were enabled consistently across all loaded suite summaries
    loaded_summaries = [
        rep.get("summary") or {}
        for rep in (no_auth_report, auth_report)
        if isinstance(rep, dict)
    ]
    retry_flags = [bool(s.get("retries_enabled")) for s in loaded_summaries]
    if loaded_summaries and all(retry_flags) and total_live > 0:
        flaky_pct = round((flaky / total_live) * 100.0, 2)
        flaky_rate_display = f"`{flaky_pct}%` (`MEASURED`; {flaky} flaky)"
    elif loaded_summaries and any(retry_flags):
        flaky_rate_display = (
            f"`MIXED_RETRY_CONFIG` *(retries enabled in subset of suites only; {flaky} flaky observed)*"
        )
    else:
        flaky_rate_display = "`NOT_MEASURED` *(retries disabled)*"

    # Never claim 100% success when reports are incomplete: compute pass% against full live denominator
    pass_pct = round((passed / total_live) * 100.0, 2) if total_live > 0 else 0.0
    executed_pass_pct = round((passed / executed) * 100.0, 2) if executed > 0 else 0.0
    total_duration_r = round(total_duration, 2)

    top_failing = sorted(
        [(m, s) for m, s in mod_stats.items() if s["failed"] > 0],
        key=lambda item: (-item[1]["failed"], item[0]),
    )[:5]
    top_passing = sorted(
        [(m, s) for m, s in mod_stats.items() if s["passed"] > 0],
        key=lambda item: (-item[1]["passed"], item[0]),
    )[:5]

    overall_completeness = (
        "INCOMPLETE (missing suite report)"
        if incomplete
        else f"COMPLETE ({executed}/{total_live} live cases accounted)"
    )

    lines: list[str] = [
        "## BioAnalyzer — Live Selenium E2E Combined Summary",
        "",
        "| Field | Value |",
        "| :--- | :--- |",
        f"| **Deployment URL** | {escape_markdown(deployment_url, secrets)} |",
        f"| **Execution Timestamp (UTC)** | `{escape_markdown(timestamp, secrets)}` |",
        f"| **Build Status** | `{escape_markdown(build_status, secrets)}` |",
        f"| **Deployment Status** | `{escape_markdown(deploy_status, secrets)}` |",
        f"| **No-Auth E2E Job** | `{escape_markdown(no_auth_job_status, secrets)}` |",
        f"| **Authenticated E2E Job** | `{escape_markdown(auth_job_status, secrets)}` |",
        f"| **Report Completeness** | `{overall_completeness}` |",
        "",
        "### Live Selenium Execution Metrics",
        "",
        "| Metric | Value |",
        "| :--- | ---: |",
        f"| Total Live Test Cases | {total_live} |",
        f"| Executed | {executed} |",
        f"| Passed (Clean) | {passed} |",
        f"| Full Coverage (`PASS`) | {passed_full} |",
        f"| Partial Coverage (`PARTIAL`) | {passed_partial} |",
        f"| Flaky (Recovered on Retry) | {flaky} |",
        f"| Failed (`failed_app` + `failed_infra`) | {failed_total} ({failed_app} app / {failed_infra} infra) |",
        f"| Skipped | {skipped} |",
        f"| Blocked | {blocked} |",
        f"| Pass Percentage (of {total_live} total live cases) | {pass_pct}% |",
        f"| Pass Percentage (of {executed} executed cases) | {executed_pass_pct}% |",
        f"| Execution Duration | {total_duration_r}s |",
        f"| Flaky Rate | {flaky_rate_display} |",
        "",
    ]

    if suite_notes:
        lines.append("### Completeness Notes")
        lines.append("")
        for note in suite_notes:
            lines.append(f"- {note}")
        lines.append("")

    lines.append("### Top Failing Modules")
    lines.append("")
    if top_failing:
        lines.append("| Module | Failed | Total |")
        lines.append("| :--- | ---: | ---: |")
        for mod, st in top_failing:
            lines.append(f"| {escape_markdown(mod, secrets)} | {st['failed']} | {st['total']} |")
    else:
        lines.append("- None (0 failed modules in available reports).")
    lines.append("")

    lines.append("### Top Passing Modules")
    lines.append("")
    if top_passing:
        lines.append("| Module | Passed | Total |")
        lines.append("| :--- | ---: | ---: |")
        for mod, st in top_passing:
            lines.append(f"| {escape_markdown(mod, secrets)} | {st['passed']} | {st['total']} |")
    else:
        lines.append("- None (no passing cases in available reports).")
    lines.append("")

    lines.append("### Flaky Recoveries (Passed on Retry)")
    lines.append("")
    if flaky_rows:
        lines.append("| Test ID | Module | Attempts | Initial Outcome | Initial Failure Reason |")
        lines.append("| :--- | :--- | :---: | :---: | :--- |")
        for r in flaky_rows:
            cid = escape_markdown(r.get("case_id") or "", secrets)
            mod = escape_markdown(r.get("tool_or_feature") or r.get("category") or "Unknown", secrets)
            att = int(r.get("attempts") or 2)
            init_out = escape_markdown(r.get("initial_outcome") or "failed", secrets)
            init_reason = escape_markdown(
                (r.get("initial_failure_reason") or r.get("failure_reason") or "Unknown")[:240], secrets
            )
            lines.append(f"| `{cid}` | {mod} | {att} | `{init_out}` | {init_reason} |")
    else:
        lines.append("- None (0 flaky recoveries in available reports).")
    lines.append("")

    lines.append("### Failed Test Cases")
    lines.append("")
    if failed_rows:
        lines.append("| Test ID | Module | Priority | Attempts | Failure Reason |")
        lines.append("| :--- | :--- | :---: | :---: | :--- |")
        for r in failed_rows:
            cid = escape_markdown(r.get("case_id") or "", secrets)
            mod = escape_markdown(r.get("tool_or_feature") or r.get("category") or "Unknown", secrets)
            sev = escape_markdown(r.get("severity") or "Unknown", secrets)
            att = int(r.get("attempts") or 1)
            reason = escape_markdown((r.get("failure_reason") or "Unknown failure")[:240], secrets)
            lines.append(f"| `{cid}` | {mod} | {sev} | {att} | {reason} |")
    else:
        lines.append("- None (0 failed live test cases in available reports).")
    lines.append("")

    lines.append("### Artifacts")
    lines.append("")
    run_link = f" ([View Workflow Run]({run_url}))" if run_url and run_url.startswith("https://") else ""
    lines.append(
        f"- `{no_auth_artifact_name}`: **{'Available' if no_auth_present else 'Not available'}** "
        f"({artifact_retention_days}-day retention){run_link}"
    )
    lines.append(
        f"- `{auth_artifact_name}`: **{'Available' if auth_present else 'Not available'}** "
        f"({artifact_retention_days}-day retention){run_link}"
    )
    lines.append("")

    return "\n".join(lines)


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Generate combined GitHub Actions Selenium E2E summary.")
    parser.add_argument("--no-auth-json", type=Path, default=None)
    parser.add_argument("--auth-json", type=Path, default=None)
    parser.add_argument("--deployment-url", required=True)
    parser.add_argument("--build-status", default="unknown")
    parser.add_argument("--deploy-status", default="unknown")
    parser.add_argument("--no-auth-status", default="unknown")
    parser.add_argument("--auth-status", default="unknown")
    parser.add_argument("--run-url", default="")
    parser.add_argument("--output", type=Path, default=None)
    args = parser.parse_args(argv)

    secrets = tuple(
        v for v in (os.environ.get("QA_PASSWORD") or "", os.environ.get("E2E_TEST_PASSWORD") or "") if v
    )

    md = build_combined_ci_summary(
        no_auth_report=_load_results_json(args.no_auth_json),
        auth_report=_load_results_json(args.auth_json),
        deployment_url=args.deployment_url,
        build_status=args.build_status,
        deploy_status=args.deploy_status,
        no_auth_job_status=args.no_auth_status,
        auth_job_status=args.auth_status,
        run_url=args.run_url or None,
        secrets=secrets,
    )

    out_path = args.output
    if out_path is None:
        env_summary = (os.environ.get("GITHUB_STEP_SUMMARY") or "").strip()
        if env_summary:
            out_path = Path(env_summary)

    if out_path is not None:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        with out_path.open("a", encoding="utf-8") as fh:
            fh.write(md)
    else:
        sys.stdout.write(md)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
