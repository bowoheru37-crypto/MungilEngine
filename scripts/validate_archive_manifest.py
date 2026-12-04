#!/usr/bin/env python3
"""Audit archive-import/MANIFEST.json against files present in the Git checkout.

Default mode is diagnostic: it reports gaps without modifying the archive.
Use --strict to return non-zero when the manifest and checkout differ.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import sys


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def audit(root: Path, manifest_relative: str = "archive-import/MANIFEST.json") -> dict:
    manifest_path = root / manifest_relative
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    expected: dict[str, dict] = {}
    duplicate_paths: list[str] = []
    invalid_paths: list[str] = []
    invalid_hashes: list[str] = []
    size_mismatches: list[dict] = []
    hash_mismatches: list[str] = []
    missing: list[dict] = []
    intentional_omissions: list[dict] = []
    symlink_paths: list[str] = []
    archive_file_count_mismatches: list[dict] = []

    for archive in manifest.get("archives", []):
        archive_entries = archive.get("entries", [])
        declared_archive_files = archive.get("files")
        if isinstance(declared_archive_files, int) and declared_archive_files != len(archive_entries):
            archive_file_count_mismatches.append({
                "archive": archive.get("archive"),
                "declared": declared_archive_files,
                "entry_count": len(archive_entries),
            })
        output_dir = PurePosixPath(str(archive.get("output_dir", "")))
        if output_dir.is_absolute() or ".." in output_dir.parts or not output_dir.parts or output_dir.parts[0] != "archive-import" or ":" in output_dir.parts[0]:
            invalid_paths.append(str(output_dir))
            continue
        for entry in archive.get("entries", []):
            raw = str(entry.get("path", ""))
            relative = PurePosixPath(raw.replace(chr(92), "/"))
            if not raw or not relative.parts or relative.is_absolute() or ".." in relative.parts or ":" in relative.parts[0]:
                invalid_paths.append(f"{output_dir}/{raw}")
                continue
            full = (output_dir / relative).as_posix()
            if full in expected:
                duplicate_paths.append(full)
            expected[full] = entry
            digest = str(entry.get("sha256", ""))
            if not re.fullmatch(r"[0-9a-fA-F]{64}", digest):
                invalid_hashes.append(full)

    actual_root = root / "archive-import"
    if actual_root.exists():
        symlink_paths = sorted(
            path.relative_to(root).as_posix()
            for path in actual_root.rglob("*")
            if path.is_symlink()
        )
    actual = {
        path.relative_to(root).as_posix(): path
        for path in actual_root.rglob("*")
        if path.is_file() and not path.is_symlink() and path != manifest_path
    } if actual_root.exists() else {}

    for relative, entry in expected.items():
        path = root / relative
        if not path.is_file() or path.is_symlink():
            # Nested ZIP members are intentionally removed after their own child
            # archive record has been extracted and verified. Require exact path
            # and SHA-256 linkage before accepting the absent parent member.
            if not path.is_symlink() and entry.get("kind") == "nested_archive":
                child = next((a for a in manifest.get("archives", [])
                              if a.get("archive") == relative), None)
                child_output = PurePosixPath(str(child.get("output_dir", ""))) if child else PurePosixPath(".")
                child_output_is_safe = (
                    bool(child_output.parts)
                    and not child_output.is_absolute()
                    and ".." not in child_output.parts
                    and child_output.parts[0] == "archive-import"
                    and ":" not in child_output.parts[0]
                )
                if (child and child_output_is_safe
                        and str(child.get("archive_sha256", "")).lower() == str(entry.get("sha256", "")).lower()):
                    intentional_omissions.append({"path": relative, "kind": "nested_archive", "child_archive": child.get("archive")})
                    continue
            # Only absent .log files covered by the explicit repository ignore
            # rule may be retained as provenance-only artifacts. Never allow
            # this exception to hide arbitrary missing source files or symlinks.
            if (not path.is_symlink()
                    and entry.get("kind") == "ignored_artifact"
                    and PurePosixPath(relative).suffix.lower() == ".log"
                    and entry.get("omission_reason") == "repository .gitignore (*.log)"):
                intentional_omissions.append({"path": relative, "kind": "ignored_artifact", "reason": entry.get("omission_reason")})
                continue
            missing.append({"path": relative, "size": entry.get("size"), "archive": next(
                (a.get("archive") for a in manifest.get("archives", [])
                 if any((PurePosixPath(str(a.get("output_dir", ""))) /
                         PurePosixPath(str(e.get("path", "")).replace(chr(92), "/"))).as_posix() == relative
                        for e in a.get("entries", []))), None)})
            continue
        expected_size = entry.get("size")
        actual_size = path.stat().st_size
        if isinstance(expected_size, int) and actual_size != expected_size:
            size_mismatches.append({"path": relative, "expected": expected_size, "actual": actual_size})
        expected_hash = str(entry.get("sha256", "")).lower()
        if re.fullmatch(r"[0-9a-f]{64}", expected_hash) and sha256_file(path) != expected_hash:
            hash_mismatches.append(relative)

    extras = sorted(set(actual) - set(expected))
    expected_bytes = sum(int(e.get("size", 0)) for e in expected.values()
                         if isinstance(e.get("size", 0), int))
    manifest_bytes = sum(int(a.get("uncompressed_bytes", 0)) for a in manifest.get("archives", []))
    manifest_files = sum(int(a.get("files", 0)) for a in manifest.get("archives", []))
    return {
        "manifest": manifest_relative,
        "archive_records": len(manifest.get("archives", [])),
        "declared_total_files": manifest.get("total_files"),
        "sum_archive_file_counts": manifest_files,
        "manifest_entry_count": sum(len(a.get("entries", [])) for a in manifest.get("archives", [])),
        "unique_expected_paths": len(expected),
        "declared_total_bytes": manifest.get("total_uncompressed_bytes"),
        "sum_archive_bytes": manifest_bytes,
        "sum_entry_bytes": expected_bytes,
        "checkout_file_count": len(actual),
        "checkout_bytes": sum(p.stat().st_size for p in actual.values()),
        "missing": missing,
        "intentional_omissions": intentional_omissions,
        "extra_paths": extras,
        "symlink_paths": symlink_paths,
        "archive_file_count_mismatches": archive_file_count_mismatches,
        "duplicate_manifest_paths": sorted(set(duplicate_paths)),
        "invalid_paths": sorted(set(invalid_paths)),
        "invalid_hashes": sorted(set(invalid_hashes)),
        "size_mismatches": size_mismatches,
        "hash_mismatches": hash_mismatches,
    }


def has_errors(report: dict) -> bool:
    return any(report[key] for key in (
        "missing", "extra_paths", "symlink_paths", "archive_file_count_mismatches",
        "duplicate_manifest_paths", "invalid_paths", "invalid_hashes",
        "size_mismatches", "hash_mismatches"
    )) or report["sum_archive_file_counts"] != report["manifest_entry_count"] or report["declared_total_files"] != report["manifest_entry_count"] or report["sum_archive_bytes"] != report["sum_entry_bytes"] or report["declared_total_bytes"] != report["sum_entry_bytes"]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path.cwd())
    parser.add_argument("--manifest", default="archive-import/MANIFEST.json")
    parser.add_argument("--strict", action="store_true",
                        help="exit 1 when any manifest/checkout discrepancy is found")
    args = parser.parse_args()
    report = audit(args.root.resolve(), args.manifest)
    print(json.dumps(report, indent=2, sort_keys=True))
    return 1 if args.strict and has_errors(report) else 0


if __name__ == "__main__":
    sys.exit(main())
