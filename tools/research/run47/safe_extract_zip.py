#!/usr/bin/env python3
"""Safely extract ZIP files into isolated directories for RUN47 research."""
from __future__ import annotations

import argparse
import json
import os
import re
import stat
import zipfile
from pathlib import Path, PurePosixPath

MAX_FILES = 10_000
MAX_TOTAL_UNCOMPRESSED = 512 * 1024 * 1024
MAX_SINGLE_FILE = 128 * 1024 * 1024
MAX_RATIO = 250


def safe_name(raw: str) -> PurePosixPath:
    name = raw.replace("\\", "/")
    p = PurePosixPath(name)
    if not name or p.is_absolute() or any(part in ("", ".", "..") for part in p.parts):
        raise ValueError("unsafe archive path")
    if re.match(r"^[A-Za-z]:", name) or "\x00" in name:
        raise ValueError("drive/NUL path rejected")
    return p


def extract(archive: Path, destination: Path) -> dict:
    report = {"archive": str(archive), "destination": str(destination), "files": 0,
              "expanded_bytes": 0, "status": "rejected", "errors": []}
    destination.mkdir(parents=True, exist_ok=False)
    try:
        with zipfile.ZipFile(archive) as zf:
            infos = zf.infolist()
            if len(infos) > MAX_FILES:
                raise ValueError("file-count limit exceeded")
            total = sum(i.file_size for i in infos)
            if total > MAX_TOTAL_UNCOMPRESSED:
                raise ValueError("expanded-size limit exceeded")
            for info in infos:
                rel = safe_name(info.filename)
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
                if destination.resolve() not in resolved.parents and resolved != destination.resolve():
                    raise ValueError("path escapes extraction root")
                if info.is_dir():
                    target.mkdir(parents=True, exist_ok=True)
                    continue
                target.parent.mkdir(parents=True, exist_ok=True)
                if target.exists():
                    raise ValueError("duplicate/overwriting archive path")
                with zf.open(info, "r") as src, target.open("xb") as dst:
                    copied = 0
                    while True:
                        chunk = src.read(1024 * 1024)
                        if not chunk:
                            break
                        copied += len(chunk)
                        if copied > MAX_SINGLE_FILE:
                            raise ValueError("streamed file size limit exceeded")
                        dst.write(chunk)
                report["files"] += 1
                report["expanded_bytes"] += copied
        report["status"] = "extracted"
    except Exception as exc:
        report["errors"].append(f"{type(exc).__name__}: {exc}")
    return report


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("archive", type=Path)
    ap.add_argument("output_root", type=Path)
    args = ap.parse_args()
    archive = args.archive.resolve()
    root = args.output_root.resolve()
    root.mkdir(parents=True, exist_ok=True)
    dest = root / (archive.stem + "-extracted")
    if dest.exists():
        print(json.dumps({"archive": str(archive), "status": "skipped",
                          "reason": "destination already exists"}, indent=2))
        return 2
    result = extract(archive, dest)
    print(json.dumps(result, indent=2))
    return 0 if result["status"] == "extracted" else 1


if __name__ == "__main__":
    raise SystemExit(main())
