#!/usr/bin/env python3
"""Safely extract ZIP files into isolated, bounded directories."""
from __future__ import annotations

import argparse
import json
import re
import shutil
import stat
import zipfile
from pathlib import Path, PurePosixPath

MAX_FILES = 10_000
MAX_TOTAL_UNCOMPRESSED = 512 * 1024 * 1024
MAX_SINGLE_FILE = 128 * 1024 * 1024
MAX_RATIO = 250


def safe_name(raw: str) -> PurePosixPath:
    name = raw.replace("\\", "/")
    path = PurePosixPath(name)
    if (not name or path.is_absolute()
            or any(part in ("", ".", "..") for part in path.parts)):
        raise ValueError("unsafe archive path")
    if re.match(r"^[A-Za-z]:", name) or "\x00" in name:
        raise ValueError("drive/NUL path rejected")
    return path


def extract(archive: Path, destination: Path) -> dict:
    report = {
        "archive": str(archive), "destination": str(destination),
        "files": 0, "expanded_bytes": 0, "status": "rejected", "errors": []
    }
    created = False
    try:
        destination.mkdir(parents=True, exist_ok=False)
        created = True
        root = destination.resolve()
        with zipfile.ZipFile(archive) as zf:
            infos = zf.infolist()
            if len(infos) > MAX_FILES:
                raise ValueError("file-count limit exceeded")
            declared_total = sum(info.file_size for info in infos)
            if declared_total > MAX_TOTAL_UNCOMPRESSED:
                raise ValueError("expanded-size limit exceeded")

            seen: set[str] = set()
            actual_total = 0
            for info in infos:
                rel = safe_name(info.filename)
                key = rel.as_posix().casefold()
                if key in seen:
                    raise ValueError("duplicate archive path")
                seen.add(key)

                mode = info.external_attr >> 16
                if stat.S_ISLNK(mode):
                    raise ValueError("symlink entry rejected")
                if info.flag_bits & 0x1:
                    raise ValueError("encrypted entry rejected")
                if info.file_size > MAX_SINGLE_FILE:
                    raise ValueError("single-file size limit exceeded")
                if info.file_size and info.compress_size == 0:
                    raise ValueError("invalid compression metadata")
                if info.compress_size and info.file_size / info.compress_size > MAX_RATIO:
                    raise ValueError("compression-ratio limit exceeded")

                target = destination.joinpath(*rel.parts)
                resolved = target.resolve()
                if root not in resolved.parents and resolved != root:
                    raise ValueError("path escapes extraction root")

                if info.is_dir():
                    target.mkdir(parents=True, exist_ok=True)
                    continue

                target.parent.mkdir(parents=True, exist_ok=True)
                if target.exists():
                    raise ValueError("duplicate/overwriting archive path")
                copied = 0
                with zf.open(info, "r") as source, target.open("xb") as output:
                    while True:
                        chunk = source.read(1024 * 1024)
                        if not chunk:
                            break
                        copied += len(chunk)
                        actual_total += len(chunk)
                        if copied > MAX_SINGLE_FILE:
                            raise ValueError("streamed file size limit exceeded")
                        if actual_total > MAX_TOTAL_UNCOMPRESSED:
                            raise ValueError("streamed archive size limit exceeded")
                        output.write(chunk)
                if copied != info.file_size:
                    raise ValueError("actual file size differs from ZIP metadata")
                report["files"] += 1
                report["expanded_bytes"] = actual_total

        report["status"] = "extracted"
    except Exception as exc:
        report["errors"].append(f"{type(exc).__name__}: {exc}")
        if created:
            shutil.rmtree(destination, ignore_errors=True)
            report["rollback"] = "partial destination removed"
    return report


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("archive", type=Path)
    parser.add_argument("output_root", type=Path)
    parser.add_argument("--name", help="exact destination directory name")
    args = parser.parse_args()

    archive = args.archive.resolve()
    root = args.output_root.resolve()
    root.mkdir(parents=True, exist_ok=True)
    name = args.name or (archive.stem + "-extracted")
    if (not name or name in (".", "..") or "/" in name or "\\" in name):
        parser.error("--name must be a single safe directory name")
    destination = root / name
    if destination.exists():
        print(json.dumps({
            "archive": str(archive), "destination": str(destination),
            "status": "skipped", "reason": "destination already exists"
        }, indent=2))
        return 2

    result = extract(archive, destination)
    print(json.dumps(result, indent=2))
    return 0 if result["status"] == "extracted" else 1


if __name__ == "__main__":
    raise SystemExit(main())
