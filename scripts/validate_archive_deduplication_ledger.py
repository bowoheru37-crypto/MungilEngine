#!/usr/bin/env python3
"""Validate the RUN64 duplicate-retirement ledger against the current checkout."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[1]
LEDGER_RELATIVE = Path("docs/REPOSITORY_DEDUPLICATION_RUN64.json")
HEX_SHA256 = re.compile(r"^[a-f0-9]{64}$")
HEX_GIT_SHA1 = re.compile(r"^[a-f0-9]{40}$")


def _safe_repo_path(root: Path, raw: object, label: str, errors: list[str]) -> Path | None:
    if not isinstance(raw, str) or not raw or "\\" in raw:
        errors.append(f"{label}: path is empty, non-string, or uses backslashes.")
        return None
    raw_parts = raw.split("/")
    if any(part in ("", ".", "..") for part in raw_parts):
        errors.append(f"{label}: path contains an empty, dot, or parent segment: {raw}")
        return None
    relative = PurePosixPath(raw)
    if relative.is_absolute() or len(relative.parts) < 2 or relative.parts[0] != "archive-import":
        errors.append(f"{label}: path must be repository-relative below archive-import/: {raw}")
        return None
    candidate = root
    for part in relative.parts:
        candidate = candidate / part
        if candidate.is_symlink():
            errors.append(f"{label}: symlink path component is not allowed: {raw}")
            return None
    return candidate


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _git_blob_sha1(data: bytes) -> str:
    header = f"blob {len(data)}\\0".encode("ascii")
    return hashlib.sha1(header + data).hexdigest()


def audit(root: Path = ROOT, ledger_path: Path | None = None) -> dict:
    root = root.resolve()
    ledger_path = ledger_path or (root / LEDGER_RELATIVE)
    errors: list[str] = []
    try:
        ledger = json.loads(ledger_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        return {"ledger": str(ledger_path), "errors": [f"Cannot read ledger: {error}"]}

    entries = ledger.get("entries")
    pending = ledger.get("pending_review", [])
    if not isinstance(entries, list):
        return {"ledger": str(ledger_path), "errors": ["Ledger entries must be a list."]}
    if not isinstance(pending, list):
        errors.append("pending_review must be a list.")
        pending = []

    seen: set[str] = set()
    verified = 0
    total_bytes = 0
    for index, entry in enumerate(entries):
        if not isinstance(entry, dict):
            errors.append(f"entries[{index}] must be an object.")
            continue
        deleted_raw = entry.get("path")
        retained_raw = entry.get("retained_path")
        deleted = _safe_repo_path(root, deleted_raw, f"entries[{index}].path", errors)
        retained = _safe_repo_path(root, retained_raw, f"entries[{index}].retained_path", errors)
        if not isinstance(deleted_raw, str) or not isinstance(retained_raw, str):
            continue
        if deleted_raw in seen:
            errors.append(f"Duplicate deleted path in ledger: {deleted_raw}")
        seen.add(deleted_raw)
        if deleted is not None and (deleted.exists() or deleted.is_symlink()):
            errors.append(f"Deleted duplicate still exists: {deleted_raw}")
        if retained is None or not retained.is_file() or retained.is_symlink():
            errors.append(f"Canonical retained file is missing or unsafe: {retained_raw}")
            continue

        expected_size = entry.get("size")
        expected_sha256 = entry.get("sha256")
        expected_blob_sha = entry.get("git_blob_sha")
        if not isinstance(expected_size, int) or expected_size < 0:
            errors.append(f"Invalid size for canonical path: {retained_raw}")
            continue
        if not isinstance(expected_sha256, str) or not HEX_SHA256.fullmatch(expected_sha256):
            errors.append(f"Invalid SHA-256 for canonical path: {retained_raw}")
            continue
        if not isinstance(expected_blob_sha, str) or not HEX_GIT_SHA1.fullmatch(expected_blob_sha):
            errors.append(f"Invalid Git blob SHA-1 for canonical path: {retained_raw}")
            continue

        data = retained.read_bytes()
        total_bytes += expected_size
        if len(data) != expected_size:
            errors.append(f"Canonical size mismatch: {retained_raw}")
        if _sha256(data) != expected_sha256:
            errors.append(f"Canonical SHA-256 mismatch: {retained_raw}")
        if _git_blob_sha1(data) != expected_blob_sha:
            errors.append(f"Canonical Git blob SHA-1 mismatch: {retained_raw}")
        if len(data) == expected_size and _sha256(data) == expected_sha256 and _git_blob_sha1(data) == expected_blob_sha:
            verified += 1

    if ledger.get("deleted_count") != len(entries):
        errors.append("deleted_count does not match the number of ledger entries.")
    if ledger.get("deleted_bytes") != total_bytes:
        errors.append("deleted_bytes does not match the sum of ledger entry sizes.")

    pending_verified = 0
    for index, item in enumerate(pending):
        if not isinstance(item, dict):
            errors.append(f"pending_review[{index}] must be an object.")
            continue
        source = _safe_repo_path(root, item.get("path"), f"pending_review[{index}].path", errors)
        retained = _safe_repo_path(root, item.get("retained_path"), f"pending_review[{index}].retained_path", errors)
        expected_size = item.get("size")
        if source is None or retained is None:
            continue
        if not source.is_file() or source.is_symlink():
            errors.append(f"Pending binary source must remain present: {item.get('path')}")
            continue
        if not retained.is_file() or retained.is_symlink():
            errors.append(f"Pending canonical binary must remain present: {item.get('retained_path')}")
            continue
        if not isinstance(expected_size, int) or source.stat().st_size != expected_size or retained.stat().st_size != expected_size:
            errors.append(f"Pending binary size mismatch: {item.get('path')}")
            continue
        if item.get("verification_status") != "retained_pending_independent_binary_revalidation":
            errors.append(f"Pending binary status is not explicit: {item.get('path')}")
            continue
        pending_verified += 1

    return {
        "ledger": str(ledger_path.relative_to(root)) if ledger_path.is_relative_to(root) else str(ledger_path),
        "deleted_count": len(entries),
        "verified_canonical_files": verified,
        "deleted_bytes": total_bytes,
        "pending_binary_review": pending_verified,
        "errors": errors,
    }


def has_errors(report: dict) -> bool:
    return bool(report.get("errors"))


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--ledger", type=Path, default=None)
    parser.add_argument("--strict", action="store_true")
    args = parser.parse_args()
    report = audit(args.root, args.ledger)
    print(json.dumps(report, indent=2, sort_keys=True))
    return 1 if args.strict and has_errors(report) else 0


if __name__ == "__main__":
    raise SystemExit(main())
