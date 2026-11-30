#!/usr/bin/env python3
"""Safely extract repository ZIPs into isolated, auditable directories.

A source ZIP is removed only after every member has been validated, extracted,
size-checked and CRC-checked successfully. Failed archives remain untouched.
"""
from __future__ import annotations

import hashlib
import json
import os
import shutil
import stat
import sys
import tempfile
import zipfile
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[2]
DEST_ROOT = ROOT / "archive-import"
MAX_ENTRY = 95 * 1024 * 1024  # Stay below GitHub's 100 MiB single-file limit.
MAX_ARCHIVE_TOTAL = 1024 * 1024 * 1024
MAX_ALL_TOTAL = 2 * 1024 * 1024 * 1024
MAX_RATIO = 1000
CHUNK = 1024 * 1024


def safe_member(info: zipfile.ZipInfo) -> PurePosixPath:
    raw = info.filename
    if not raw or "\x00" in raw or "\\" in raw:
        raise ValueError(f"unsafe member name: {raw!r}")
    path = PurePosixPath(raw)
    if path.is_absolute() or any(part in ("", ".", "..") for part in path.parts):
        raise ValueError(f"path traversal/absolute path rejected: {raw!r}")
    if path.parts and ":" in path.parts[0]:
        raise ValueError(f"drive-qualified path rejected: {raw!r}")
    mode = (info.external_attr >> 16) & 0xFFFF
    if stat.S_ISLNK(mode):
        raise ValueError(f"symlink entry rejected: {raw!r}")
    if info.flag_bits & 0x1:
        raise ValueError(f"encrypted entry unsupported: {raw!r}")
    if info.file_size > MAX_ENTRY:
        raise ValueError(f"entry exceeds 95 MiB GitHub file limit: {raw!r}")
    if info.file_size and info.compress_size == 0:
        raise ValueError(f"invalid compressed size: {raw!r}")
    if info.compress_size and info.file_size / info.compress_size > MAX_RATIO:
        raise ValueError(f"suspicious compression ratio: {raw!r}")
    return path


def extract_one(archive: Path, dest: Path) -> dict:
    if dest.exists():
        raise FileExistsError(f"destination already exists; refusing overwrite: {dest}")
    with zipfile.ZipFile(archive, "r") as zf:
        infos = zf.infolist()
        seen: dict[str, str] = {}
        total = 0
        validated = []
        for info in infos:
            path = safe_member(info)
            normalized = path.as_posix().casefold()
            if normalized in seen:
                raise ValueError(f"duplicate/case-colliding paths: {seen[normalized]!r}, {info.filename!r}")
            seen[normalized] = info.filename
            total += info.file_size
            if total > MAX_ARCHIVE_TOTAL:
                raise ValueError("archive exceeds 1 GiB expanded-size safety budget")
            validated.append((info, path))
        # Detect file/directory prefix collisions before writing anything.
        file_paths = {p.as_posix().casefold() for i, p in validated if not i.is_dir()}
        for key in file_paths:
            parts = key.split("/")
            if any("/".join(parts[:n]) in file_paths for n in range(1, len(parts))):
                raise ValueError(f"file/directory path collision: {key}")
        bad = zf.testzip()
        if bad is not None:
            raise ValueError(f"CRC validation failed for member: {bad}")

        DEST_ROOT.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix=".extract-", dir=DEST_ROOT) as tmp:
            staging = Path(tmp) / "payload"
            staging.mkdir()
            manifest = []
            for info, rel in validated:
                target = staging.joinpath(*rel.parts)
                resolved = target.resolve()
                if staging.resolve() not in resolved.parents and resolved != staging.resolve():
                    raise ValueError(f"member escapes extraction root: {info.filename!r}")
                if info.is_dir():
                    target.mkdir(parents=True, exist_ok=True)
                    continue
                target.parent.mkdir(parents=True, exist_ok=True)
                digest = hashlib.sha256()
                written = 0
                with zf.open(info, "r") as src, target.open("xb") as out:
                    while True:
                        block = src.read(CHUNK)
                        if not block:
                            break
                        written += len(block)
                        if written > info.file_size or written > MAX_ENTRY:
                            raise ValueError(f"expanded size exceeded declared/bounded size: {info.filename!r}")
                        digest.update(block)
                        out.write(block)
                if written != info.file_size:
                    raise ValueError(f"size mismatch for {info.filename!r}: expected {info.file_size}, got {written}")
                manifest.append({
                    "path": rel.as_posix(),
                    "size": written,
                    "sha256": digest.hexdigest(),
                })
            if sum(x["size"] for x in manifest) != total:
                raise ValueError("aggregate extracted-size mismatch")
            dest.parent.mkdir(parents=True, exist_ok=True)
            staging.rename(dest)
    return {"archive": archive.name, "destination": dest.relative_to(ROOT).as_posix(),
            "entries": len(manifest), "expanded_bytes": total, "files": manifest}


def main() -> int:
    def discover_archives() -> list[Path]:
        return sorted(p for p in ROOT.rglob("*.zip")
                      if ".git" not in p.parts and p.is_file())

    archives = discover_archives()
    if not archives:
        print("No ZIP archives found; preserving existing extraction report.")
        return 0
    results = []
    errors = []
    aggregate = 0
    processed: set[str] = set()
    while True:
        pending = [p for p in discover_archives() if p.as_posix() not in processed]
        if not pending:
            break
        archive = pending[0]
        processed.add(archive.as_posix())
        try:
            stem = archive.name[:-4]
            safe_stem = "".join(c if c.isalnum() or c in "-_." else "_" for c in stem).strip("._")
            if DEST_ROOT in archive.parents:
                dest = archive.with_suffix("")
            else:
                dest = DEST_ROOT / safe_stem
            result = extract_one(archive, dest)
            if aggregate + result["expanded_bytes"] > MAX_ALL_TOTAL:
                shutil.rmtree(dest)
                raise ValueError("all-archives expanded-size budget (2 GiB) exceeded; source retained")
            aggregate += result["expanded_bytes"]
            archive.unlink()
            results.append(result)
            print(f"EXTRACTED {archive.relative_to(ROOT)} -> {result['destination']} ({result['entries']} entries)")
        except Exception as exc:
            errors.append({"archive": archive.relative_to(ROOT).as_posix(), "error": str(exc)})
            print(f"RETAINED {archive.relative_to(ROOT)}: {exc}", file=sys.stderr)

    DEST_ROOT.mkdir(parents=True, exist_ok=True)
    (DEST_ROOT / "manifest.json").write_text(
        json.dumps({"extracted": results, "failed": errors, "expanded_bytes": aggregate},
                   indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    lines = [
        "# ZIP extraction report", "",
        f"- Successfully extracted and removed source ZIPs: **{len(results)}**",
        f"- Failed ZIPs retained in place: **{len(errors)}**",
        f"- Total expanded file bytes: **{aggregate:,}**", "",
        "Each archive has its own directory to prevent filename collisions. Files are SHA-256 recorded.",
        "Archives are removed only after complete validation and extraction. Failed archives remain untouched.",
        "No cross-archive deduplication is performed until content/license review.", "",
    ]
    for item in results:
        lines.append(f"- `{item['archive']}` → `{item['destination']}` ({item['entries']} entries, {item['expanded_bytes']:,} bytes)")
    if errors:
        lines += ["", "## Retained archives requiring manual review", ""]
        lines += [f"- `{e['archive']}`: {e['error']}" for e in errors]
    (DEST_ROOT / "EXTRACTION_REPORT.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"SUMMARY: extracted={len(results)} failed={len(errors)} bytes={aggregate}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
