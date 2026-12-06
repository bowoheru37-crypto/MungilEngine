#!/usr/bin/env python3
"""Print minimal CodeQL SARIF metadata for CI triage; never print source snippets."""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any


def severity_from(rule: dict[str, Any], result: dict[str, Any]) -> str:
    props = rule.get("properties") or {}
    result_props = result.get("properties") or {}
    raw = props.get("security-severity", result_props.get("security-severity"))
    try:
        score = float(raw)
    except (TypeError, ValueError):
        level = str(result.get("level", "")).lower()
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
    reports = sorted(Path("results").glob("*.sarif"))
    if not reports:
        print("CODEQL_SARIF_SUMMARY: no results/*.sarif file found after analysis", flush=True)
        return 0

    total = 0
    for report in reports:
        try:
            data = json.loads(report.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            print(f"CODEQL_SARIF_SUMMARY: cannot parse {report.name}: {type(exc).__name__}", flush=True)
            return 1

        report_count = 0
        for run in data.get("runs", []):
            rules = (run.get("tool", {}).get("driver", {}).get("rules", []))
            for item in run.get("results", []):
                report_count += 1
                total += 1
                rule_id = item.get("ruleId") or "unknown"
                rule_index = item.get("ruleIndex")
                rule = rules[rule_index] if isinstance(rule_index, int) and 0 <= rule_index < len(rules) else {}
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
                summary = {
                    "report": report.name,
                    "ruleId": rule_id,
                    "ruleName": rule_name,
                    "severity": severity_from(rule, item),
                    "locations": locations,
                }
                print("CODEQL_FINDING " + json.dumps(summary, ensure_ascii=True, sort_keys=True), flush=True)
        print(f"CODEQL_SARIF_SUMMARY: {report.name}: {report_count} result(s)", flush=True)

    print(f"CODEQL_SARIF_SUMMARY: total={total}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
