#!/usr/bin/env python3
"""Recursively extract tracked and nested ZIPs safely; delete only fully verified sources.

Archive paths are normalized to absolute paths before validation to support Git-index and filesystem results.
"""
from __future__ import annotations
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import stat
import tempfile
import zipfile

ROOT = Path.cwd()
DEST = ROOT / "archive-import"
MAX_TOTAL = 2 * 1024 * 1024 * 1024
MAX_FILE = 90 * 1024 * 1024
MAX_FILES = 100_000
MAX_RATIO = 2_000

def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()

def safe_name(raw: str) -> PurePosixPath:
    name = raw.replace("\\", "/")
    p = PurePosixPath(name)
    if not name or p.is_absolute() or any(part in ("", ".", "..") for part in p.parts):
        raise ValueError(f"Unsafe archive path: {raw!r}")
    if p.parts and (":" in p.parts[0] or p.parts[0].startswith("/")):
        raise ValueError(f"Unsafe absolute/drive path: {raw!r}")
    return p

def tracked_zips() -> set[Path]:
    import subprocess
    result = subprocess.run(["git", "ls-files", "-z", "*.zip"], check=True, capture_output=True)
    return {Path(p.decode("utf-8")) for p in result.stdout.split(b"\0") if p}

def account_file_entry(info: zipfile.ZipInfo, total: int, count: int) -> tuple[int, int]:
    """Count regular extracted files only; ZIP directory records are metadata."""
    if info.is_dir():
        return total, count
    return total + info.file_size, count + 1


def main() -> None:
    DEST.mkdir(exist_ok=True)
    manifest_path = DEST / "MANIFEST.json"
    if manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    else:
        manifest = {"format": 1, "archives": [], "limits": {"total_uncompressed_bytes": MAX_TOTAL, "file_bytes": MAX_FILE, "files": MAX_FILES}}
    processed = {item.get("archive") for item in manifest.get("archives", [])}
    total = int(manifest.get("total_uncompressed_bytes", 0))
    count = int(manifest.get("total_files", 0))
    processed_count = 0

    while True:
        candidates = {p.resolve() for p in (tracked_zips() | set(DEST.rglob("*.zip")))}
        candidates = {p for p in candidates if p.is_file() and str(p.relative_to(ROOT)) not in processed}
        if not candidates:
            break
        stage = Path(tempfile.mkdtemp(prefix=".run41-extract-", dir=ROOT))
        batch = []
        try:
            for index, archive in enumerate(sorted(candidates, key=lambda p: str(p))):
                if not archive.is_file():
                    raise FileNotFoundError(archive)
                archive_hash = sha256(archive)
                if DEST in archive.parents:
                    target = archive.parent / archive.stem
                else:
                    target = DEST / archive.stem
                if target.exists():
                    raise FileExistsError(f"Extraction target already exists: {target}")
                staged_target = stage / f"item-{index}"
                staged_target.mkdir()
                entries = []
                seen = set()
                with zipfile.ZipFile(archive) as zf:
                    bad = zf.testzip()
                    if bad:
                        raise zipfile.BadZipFile(f"{archive}: CRC failure in {bad}")
                    for info in zf.infolist():
                        rel = safe_name(info.filename)
                        key = str(rel).casefold()
                        if key in seen:
                            raise ValueError(f"{archive}: duplicate/case-colliding path {info.filename}")
                        seen.add(key)
                        mode = info.external_attr >> 16
                        if stat.S_ISLNK(mode):
                            raise ValueError(f"{archive}: symbolic link rejected: {info.filename}")
                        if info.flag_bits & 0x1:
                            raise ValueError(f"{archive}: encrypted member unsupported: {info.filename}")
                        if info.file_size > MAX_FILE:
                            raise ValueError(f"{archive}: member exceeds 90 MiB Git-safe limit: {info.filename}")
                        if info.file_size and info.compress_size == 0:
                            raise ValueError(f"{archive}: invalid compressed size: {info.filename}")
                        if info.compress_size and info.file_size / info.compress_size > MAX_RATIO:
                            raise ValueError(f"{archive}: suspicious compression ratio: {info.filename}")
                        total, count = account_file_entry(info, total, count)
                        if info.is_dir():
                            out = staged_target.joinpath(*rel.parts)
                            out.mkdir(parents=True, exist_ok=True)
                            continue
                        # Directory records are excluded by account_file_entry().
                        if total > MAX_TOTAL or count > MAX_FILES:
                            raise ValueError("Archive set exceeds extraction safety budget")
                        out.parent.mkdir(parents=True, exist_ok=True)
                        with zf.open(info, "r") as src, out.open("xb") as dst:
                            shutil.copyfileobj(src, dst, 1024 * 1024)
                        if mode & 0o111:
                            out.chmod(0o755)
                        entries.append({"path": str(rel), "size": info.file_size, "sha256": sha256(out)})
                archive_rel = str(archive.relative_to(ROOT))
                target_rel = str(target.relative_to(ROOT))
                batch.append({
                    "archive": archive_rel,
                    "archive_sha256": archive_hash,
                    "output_dir": target_rel,
                    "files": len(entries),
                    "uncompressed_bytes": sum(e["size"] for e in entries),
                    "entries": entries
                })
            # Only publish a batch after every candidate passes CRC and path/size validation.
            for index, item in enumerate(batch):
                target = ROOT / item["output_dir"]
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.move(str(stage / f"item-{index}"), str(target))
            for item in batch:
                (ROOT / item["archive"]).unlink()
                processed.add(item["archive"])
            manifest.setdefault("archives", []).extend(batch)
            manifest["total_files"] = count
            manifest["total_uncompressed_bytes"] = total
            manifest["limits"] = {"total_uncompressed_bytes": MAX_TOTAL, "file_bytes": MAX_FILE, "files": MAX_FILES}
            manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
            processed_count += len(batch)
            print(f"Verified and extracted batch of {len(batch)} ZIP archives.")
        finally:
            shutil.rmtree(stage, ignore_errors=True)

    remaining = sorted(str(p.relative_to(ROOT)) for p in DEST.rglob("*.zip") if p.is_file())
    if remaining:
        raise RuntimeError("Unprocessed nested ZIP archives remain: " + ", ".join(remaining))
    print(f"Complete: {len(manifest.get('archives', []))} ZIP archives extracted, {count} entries, {total} uncompressed bytes. No ZIP files remain under archive-import.")
    if processed_count == 0:
        print("No new ZIP archives required extraction.")

if __name__ == "__main__":
    main()
