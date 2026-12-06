#!/usr/bin/env python3
"""Print minimal CodeQL SARIF metadata for CI triage; never print source snippets."""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any
import os


def severity_from(rule: dict[str, Any], result: dict[str, Any]) -> str:
    props = rule.get("properties") or {}
    result_props = result.get("properties") or {}
    default_config = rule.get("defaultConfiguration") or {}
    raw = props.get(
        "security-severity",
        result_props.get("security-severity", default_config.get("security-severity")),
    )
    try:
        score = float(raw)
    except (TypeError, ValueError):
        level = str(result.get("level") or default_config.get("level") or "").lower()
        return {"error": "high", "warning": "medium", "note": "low"}.get(level, "unknown")
    if score >= 9.0:
        return "critical"
    if score >= 7.0:
        return "high"
    if score >= 4.0:
        return "medium"
    if score > 0:
        return "low"
    return "unknown"


def main() -> int:
    output_dir = os.environ.get("CODEQL_ACTION_SARIF_RESULTS_OUTPUT_DIR", "../results")
    candidates = [Path(output_dir), Path("results"), Path("../results")]
    reports = sorted({report.resolve() for directory in candidates if directory.exists() for report in directory.glob("*.sarif")})
    if not reports:
        print("CODEQL_SARIF_SUMMARY: no SARIF report found in configured or workspace results directories", flush=True)
        return 1

    total = 0
    severity_totals = {"critical": 0, "high": 0, "medium": 0, "low": 0, "unknown": 0}
    for report in reports:
        try:
            data = json.loads(report.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            print(f"CODEQL_SARIF_SUMMARY: cannot parse {report.name}: {type(exc).__name__}", flush=True)
            return 1

        report_count = 0
        for run in data.get("runs", []):
            rules = (run.get("tool", {}).get("driver", {}).get("rules", []))
            rules_by_id = {
                rule.get("id"): rule
                for rule in rules
                if isinstance(rule, dict) and isinstance(rule.get("id"), str)
            }
            for item in run.get("results", []):
                report_count += 1
                total += 1
                rule_id = item.get("ruleId") or "unknown"
                rule_index = item.get("ruleIndex")
                rule = rules_by_id.get(rule_id)
                if rule is None and isinstance(rule_index, int) and 0 <= rule_index < len(rules):
                    rule = rules[rule_index]
                if not isinstance(rule, dict):
                    rule = {}
                short = rule.get("shortDescription") or {}
                rule_name = short.get("text") or rule.get("name") or rule_id
                locations = []
                for location in item.get("locations", []):
                    physical = location.get("physicalLocation") or {}
                    artifact = physical.get("artifactLocation") or {}
                    region = physical.get("region") or {}
                    locations.append({
                        "path": artifact.get("uri"),
                        "startLine": region.get("startLine"),
                        "endLine": region.get("endLine"),
                    })
                severity = severity_from(rule, item)
                severity_totals[severity if severity in severity_totals else "unknown"] += 1
                summary = {
                    "report": report.name,
                    "ruleId": rule_id,
                    "ruleName": rule_name,
                    "severity": severity,
                    "locations": locations,
                }
                print("CODEQL_FINDING " + json.dumps(summary, ensure_ascii=True, sort_keys=True), flush=True)
        print(f"CODEQL_SARIF_SUMMARY: {report.name}: {report_count} result(s)", flush=True)

    print("CODEQL_SARIF_SEVERITY_TOTALS: " + json.dumps(severity_totals, sort_keys=True), flush=True)
    print(f"CODEQL_SARIF_SUMMARY: reports={len(reports)} total={total}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
