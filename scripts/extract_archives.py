#!/usr/bin/env python3
"""Safely extract every tracked ZIP archive; delete originals only after full verification."""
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

def main() -> None:
    archives = sorted(Path(p) for p in os.popen("git ls-files -z '*.zip'").read().split("\0") if p)
    if not archives:
        print("No tracked ZIP archives; nothing to extract.")
        return
    DEST.mkdir(exist_ok=True)
    stage = Path(tempfile.mkdtemp(prefix=".run41-extract-", dir=ROOT))
    manifest = {"format": 1, "archives": [], "limits": {"total_uncompressed_bytes": MAX_TOTAL, "file_bytes": MAX_FILE, "files": MAX_FILES}}
    total = 0
    count = 0
    completed = []
    try:
        for archive in archives:
            if not archive.is_file():
                raise FileNotFoundError(archive)
            archive_hash = sha256(archive)
            target_name = archive.stem.strip().replace("/", "_")
            if not target_name or (DEST / target_name).exists():
                raise FileExistsError(f"Extraction target already exists: {DEST / target_name}")
            target = stage / target_name
            target.mkdir()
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
                    total += info.file_size
                    count += 1
                    if total > MAX_TOTAL or count > MAX_FILES:
                        raise ValueError("Archive set exceeds extraction safety budget")
                    out = target.joinpath(*rel.parts)
                    if info.is_dir():
                        out.mkdir(parents=True, exist_ok=True)
                        continue
                    out.parent.mkdir(parents=True, exist_ok=True)
                    with zf.open(info, "r") as src, out.open("xb") as dst:
                        shutil.copyfileobj(src, dst, 1024 * 1024)
                    if mode & 0o111:
                        out.chmod(0o755)
                    entries.append({"path": str(rel), "size": info.file_size, "sha256": sha256(out)})
            completed.append({"archive": str(archive), "archive_sha256": archive_hash, "output_dir": f"archive-import/{target_name}", "files": len(entries), "uncompressed_bytes": sum(e["size"] for e in entries), "entries": entries})
        manifest["archives"] = completed
        manifest["total_files"] = count
        manifest["total_uncompressed_bytes"] = total
        (stage / "MANIFEST.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
        # Commit staged outputs only after every archive passed CRC and safety validation.
        for item in completed:
            name = Path(item["output_dir"]).name
            shutil.move(str(stage / name), str(DEST / name))
        shutil.copy2(stage / "MANIFEST.json", DEST / "MANIFEST.json")
        for archive in archives:
            archive.unlink()
        print(f"Extracted and verified {len(archives)} ZIP archives, {count} entries, {total} bytes; removed source ZIPs.")
    finally:
        shutil.rmtree(stage, ignore_errors=True)

if __name__ == "__main__":
    main()
