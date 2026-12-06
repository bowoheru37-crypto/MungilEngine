#!/usr/bin/env python3
"""Safely import KayKit Character Animations 1.1 GLB assets into MungilEngine."""
from __future__ import annotations
import argparse, hashlib, json, struct, sys, zipfile
from pathlib import Path, PurePosixPath

MAX_ARCHIVE_BYTES = 64 * 1024 * 1024
MAX_ENTRIES = 128
MAX_FILE_BYTES = 32 * 1024 * 1024
MAX_TOTAL_BYTES = 64 * 1024 * 1024
ANIM_PREFIX = "KayKit_Character_Animations_1.1/Animations/gltf/"
CHAR_PREFIX = "KayKit_Character_Animations_1.1/Mannequin Character/characters/"
LICENSE_PATH = "KayKit_Character_Animations_1.1/License.txt"

def safe_name(name: str) -> PurePosixPath:
    if "\\\\" in name or "\\x00" in name:
        raise ValueError(f"Unsafe archive path: {name!r}")
    p = PurePosixPath(name)
    if p.is_absolute() or any(x in ("", ".", "..") for x in p.parts):
        raise ValueError(f"Unsafe archive path: {name!r}")
    return p

def inspect_glb(data: bytes) -> dict:
    if len(data) < 20 or len(data) > MAX_FILE_BYTES:
        raise ValueError("GLB size outside 20-byte..32-MiB bounds")
    magic, version, declared = struct.unpack_from("<4sII", data)
    if magic != b"glTF" or version != 2 or declared != len(data):
        raise ValueError("Invalid GLB 2.0 header or length")
    offset, json_chunk, count = 12, None, 0
    while offset < len(data):
        if offset + 8 > len(data) or count >= 32:
            raise ValueError("Malformed GLB chunk table")
        size, kind = struct.unpack_from("<II", data, offset)
        offset += 8
        if size % 4 or size > len(data) - offset:
            raise ValueError("Malformed GLB chunk length")
        chunk = data[offset:offset + size]
        if count == 0 and kind != 0x4E4F534A:
            raise ValueError("First GLB chunk must be JSON")
        if kind == 0x4E4F534A:
            if json_chunk is not None:
                raise ValueError("Multiple GLB JSON chunks")
            json_chunk = chunk
        offset += size
        count += 1
    if offset != len(data) or json_chunk is None:
        raise ValueError("Incomplete GLB chunks")
    try:
        doc = json.loads(json_chunk.decode("utf-8").rstrip(" \x00"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ValueError("Invalid GLB JSON") from exc
    if not isinstance(doc, dict) or doc.get("asset", {}).get("version") != "2.0":
        raise ValueError("Only glTF 2.0 documents are accepted")
    for item in doc.get("buffers", []):
        if not isinstance(item, dict) or "uri" in item:
            raise ValueError("Runtime GLBs must use embedded binary buffers")
    for item in doc.get("images", []):
        if not isinstance(item, dict) or "uri" in item:
            raise ValueError("Runtime GLBs must use embedded image data")
    animations = doc.get("animations", [])
    return {
        "glbVersion": 2,
        "animations": [a.get("name", f"Animation_{i}") for i, a in enumerate(animations)],
        "animationCount": len(animations),
        "meshCount": len(doc.get("meshes", [])),
        "nodeCount": len(doc.get("nodes", [])),
        "skinCount": len(doc.get("skins", [])),
    }

def import_pack(archive: Path, output: Path, force: bool = False) -> dict:
    if not archive.is_file() or archive.stat().st_size > MAX_ARCHIVE_BYTES:
        raise ValueError("Archive missing or exceeds 64-MiB limit")
    output = output.resolve()
    if output.exists() and any(output.iterdir()) and not force:
        raise ValueError(f"Output directory is not empty: {output} (use --force)")
    selected, license_text, total, seen = [], None, 0, set()
    with zipfile.ZipFile(archive) as zf:
        infos = zf.infolist()
        if len(infos) > MAX_ENTRIES:
            raise ValueError("Archive entry count exceeds limit")
        for info in infos:
            if info.is_dir():
                continue
            safe_name(info.filename)
            if info.filename in seen:
                raise ValueError(f"Duplicate archive member: {info.filename}")
            seen.add(info.filename)
            mode = (info.external_attr >> 16) & 0o170000
            if mode == 0o120000 or info.flag_bits & 1:
                raise ValueError(f"Symlink/encrypted member rejected: {info.filename}")
            if info.file_size > MAX_FILE_BYTES:
                raise ValueError(f"Member exceeds 32-MiB limit: {info.filename}")
            total += info.file_size
            if total > MAX_TOTAL_BYTES:
                raise ValueError("Uncompressed archive exceeds 64-MiB limit")
            if info.filename == LICENSE_PATH:
                license_text = zf.read(info)
            elif info.filename.startswith((ANIM_PREFIX, CHAR_PREFIX)) and info.filename.lower().endswith(".glb"):
                selected.append((info.filename, zf.read(info)))
    if not license_text or b"Creative Commons Zero" not in license_text or b"CC0" not in license_text:
        raise ValueError("Expected CC0 license text is missing")
    if len(selected) != 16:
        raise ValueError(f"Expected 16 GLBs (14 animation sets + 2 mannequins), found {len(selected)}")
    files = []
    for source_name, data in sorted(selected):
        source = safe_name(source_name)
        if source_name.startswith(ANIM_PREFIX):
            prefix_parts = PurePosixPath(ANIM_PREFIX).parts
            relative = Path("animations") / Path(*source.parts[len(prefix_parts):])
            rig, kind = relative.parts[1], "animation-set"
        else:
            relative = Path("characters") / source.name
            rig, kind = ("large" if "Large" in source.name else "medium"), "mannequin"
        meta = inspect_glb(data)
        if meta["skinCount"] < 1 or (kind == "animation-set" and meta["animationCount"] < 1):
            raise ValueError(f"Missing skin or animation clips: {source_name}")
        target = output / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        if target.exists() and not force:
            raise ValueError(f"Refusing to overwrite: {target}")
        target.write_bytes(data)
        files.append({
            "path": relative.as_posix(), "sourcePath": source_name, "kind": kind,
            "rig": rig, "byteLength": len(data), "sha256": hashlib.sha256(data).hexdigest(), **meta
        })
    (output / "LICENSE.txt").write_bytes(license_text)
    manifest = {
        "schemaVersion": "1.0.0", "package": "KayKit Character Animations", "packageVersion": "1.1",
        "creator": "Kay Lousberg", "license": "CC0-1.0", "licenseFile": "LICENSE.txt",
        "sourceArchive": archive.name, "runtimeFormat": "glTF 2.0 GLB", "fbxImported": False,
        "fileCount": len(files), "animationSetCount": sum(f["kind"] == "animation-set" for f in files),
        "characterCount": sum(f["kind"] == "mannequin" for f in files),
        "totalBytes": sum(f["byteLength"] for f in files), "files": files
    }
    (output / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--out", type=Path, default=Path("public/assets/characters/kaykit-animations-1.1"))
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()
    try:
        result = import_pack(args.archive, args.out, args.force)
    except (OSError, zipfile.BadZipFile, ValueError) as exc:
        print(f"Import failed: {exc}", file=sys.stderr)
        return 1
    print(json.dumps({k: result[k] for k in ("fileCount", "animationSetCount", "characterCount", "totalBytes", "license")}, indent=2))
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
