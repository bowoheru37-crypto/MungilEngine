#!/usr/bin/env python3
"""Clone RUN45 research repositories shallowly and safely inspect/extract ZIPs.

Nothing is copied into the MungilEngine runtime tree. The workspace is external
to the checkout by default. No upstream build/install scripts are executed.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import zipfile
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[2]
MANIFEST = ROOT / "docs/research/RUN45-repository-manifest.tsv"
LICENSE_NAMES = ("LICENSE", "LICENCE", "COPYING", "NOTICE", "LICENSE.md", "LICENSE.txt")
MAX_ENTRIES = 20_000
MAX_FILE_BYTES = 1 * 1024**3
MAX_TOTAL_BYTES = 4 * 1024**3
MAX_RATIO = 200


def run(args: list[str], cwd: Path | None = None) -> str:
    p = subprocess.run(args, cwd=cwd, text=True, stdout=subprocess.PIPE,
                       stderr=subprocess.PIPE, check=False)
    if p.returncode:
        raise RuntimeError(f"command failed ({p.returncode}): {' '.join(args)}\n{p.stderr[-2000:]}")
    return p.stdout.strip()


def safe_member(name: str) -> PurePosixPath:
    name = name.replace("\\", "/")
    p = PurePosixPath(name)
    if not name or name.startswith("/") or re.match(r"^[A-Za-z]:", name):
        raise ValueError("absolute/empty path")
    if any(part in ("", ".", "..") for part in p.parts):
        raise ValueError("path traversal or ambiguous path")
    if "\x00" in name:
        raise ValueError("NUL in path")
    return p


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()


def extract_zip(archive: Path, destination: Path) -> dict:
    result = {"archive": str(archive), "status": "rejected", "entries": 0,
              "uncompressed_bytes": 0, "sha256": sha256_file(archive), "reason": ""}
    try:
        with zipfile.ZipFile(archive) as zf:
            infos = zf.infolist()
            if len(infos) > MAX_ENTRIES:
                raise ValueError(f"entry count exceeds {MAX_ENTRIES}")
            total = 0
            seen: set[str] = set()
            normalized = []
            for info in infos:
                p = safe_member(info.filename)
                key = p.as_posix().casefold()
                if key in seen:
                    raise ValueError(f"duplicate normalized path: {info.filename}")
                seen.add(key)
                mode = (info.external_attr >> 16) & 0xFFFF
                if stat.S_ISLNK(mode):
                    raise ValueError(f"symlink entry: {info.filename}")
                if info.flag_bits & 0x1:
                    raise ValueError(f"encrypted entry: {info.filename}")
                if info.file_size > MAX_FILE_BYTES:
                    raise ValueError(f"file too large: {info.filename}")
                total += info.file_size
                if total > MAX_TOTAL_BYTES:
                    raise ValueError(f"archive expands beyond {MAX_TOTAL_BYTES} bytes")
                if info.file_size and info.compress_size == 0:
                    raise ValueError(f"invalid zero compressed size: {info.filename}")
                if info.compress_size and info.file_size / info.compress_size > MAX_RATIO:
                    raise ValueError(f"suspicious compression ratio: {info.filename}")
                normalized.append((info, p))
            bad = zf.testzip()
            if bad:
                raise ValueError(f"CRC failure: {bad}")
            if destination.exists():
                result.update(status="skipped-destination-exists", entries=len(infos),
                              uncompressed_bytes=total, reason="destination exists; prior extraction not verified and not overwritten")
                return result
            destination.mkdir(parents=True, exist_ok=False)
            try:
                for info, rel in normalized:
                    target = destination.joinpath(*rel.parts)
                    resolved = target.resolve()
                    if os.path.commonpath([str(destination.resolve()), str(resolved)]) != str(destination.resolve()):
                        raise ValueError(f"destination escape: {info.filename}")
                    if info.is_dir():
                        target.mkdir(parents=True, exist_ok=True)
                    else:
                        target.parent.mkdir(parents=True, exist_ok=True)
                        with zf.open(info, "r") as src, target.open("xb") as dst:
                            shutil.copyfileobj(src, dst, 1024 * 1024)
                result.update(status="extracted", entries=len(infos),
                              uncompressed_bytes=total, reason="CRC verified")
            except Exception:
                shutil.rmtree(destination, ignore_errors=True)
                raise
    except Exception as exc:
        result["reason"] = str(exc)
    return result


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--clone", action="store_true", help="perform shallow clones")
    ap.add_argument("--extract-zips", action="store_true", help="CRC-check and safely extract discovered ZIPs")
    ap.add_argument("--workspace", type=Path,
                    default=ROOT.parent / "MungilEngine-RUN45-research-cache")
    args = ap.parse_args()
    if not args.clone and not args.extract_zips:
        ap.error("choose --clone and/or --extract-zips")
    workspace = args.workspace.expanduser().resolve()
    workspace.mkdir(parents=True, exist_ok=True)
    with MANIFEST.open(newline="", encoding="utf-8") as f:
        records = list(csv.DictReader(f, delimiter="\t"))
    unique: dict[str, dict] = {}
    for row in records:
        unique.setdefault(row["repository"].lower(), row)

    audit_path = workspace / "RUN45-audit.jsonl"
    rows = []
    for key, row in unique.items():
        owner, name = row["repository"].split("/", 1)
        dest = workspace / "repositories" / f"{owner}__{name}"
        item = {"repository": row["repository"], "url": row["url"],
                "categories": sorted({r["category"] for r in records if r["repository"].lower() == key}),
                "path": str(dest), "status": "not-cloned", "commit": "", "license_files": [],
                "zip_results": []}
        if args.clone:
            try:
                dest.parent.mkdir(parents=True, exist_ok=True)
                already_present = dest.exists()
                if not already_present:
                    run(["git", "clone", "--depth", "1", "--filter=blob:none",
                         "--no-tags", row["url"], str(dest)])
                item["commit"] = run(["git", "rev-parse", "HEAD"], dest)
                item["status"] = "present" if already_present else "cloned"
                item["license_files"] = [str(p.relative_to(dest)) for p in dest.iterdir()
                                         if p.is_file() and any(p.name.upper().startswith(n) for n in LICENSE_NAMES)]
            except Exception as exc:
                item["status"] = "clone-error"
                item["error"] = str(exc)
        if args.extract_zips and dest.exists():
            for archive in dest.rglob("*.zip"):
                if ".git" in archive.parts or "archives-extracted" in archive.parts:
                    continue
                rel = archive.relative_to(dest)
                out = dest / "archives-extracted" / (str(rel).replace(os.sep, "__") + ".extracted")
                item["zip_results"].append(extract_zip(archive, out))
        rows.append(item)
        with audit_path.open("a", encoding="utf-8") as log:
            log.write(json.dumps(item, ensure_ascii=False) + "\n")

    summary = workspace / "RUN45-summary.csv"
    with summary.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["repository", "categories", "status", "commit", "path"])
        w.writeheader()
        for item in rows:
            w.writerow({k: ";".join(item[k]) if isinstance(item[k], list) else item.get(k, "")
                        for k in w.fieldnames})
    counts = {}
    for item in rows:
        counts[item["status"]] = counts.get(item["status"], 0) + 1
    print(json.dumps({"unique_repositories": len(unique), "status_counts": counts,
                      "audit": str(audit_path), "summary": str(summary)}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
