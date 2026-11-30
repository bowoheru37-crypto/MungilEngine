#!/usr/bin/env python3
"""Shallow-clone RUN47 research repos and safely extract their ZIP archives.

No upstream code is executed. Cache is outside the MUNGIL repository by default.
Python 3.10+, Git 2.25+.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import zipfile
import unicodedata
from pathlib import Path, PurePosixPath

REPO_ROOT = Path(__file__).resolve().parents[2]
MANIFEST = REPO_ROOT / "docs" / "research" / "RUN47-repository-manifest.tsv"
DEFAULT_CACHE = REPO_ROOT.parent / "MungilEngine-RUN47-research-cache"
LICENSE_NAMES = ("LICENSE", "LICENCE", "COPYING", "NOTICE", "COPYRIGHT")
DRIVE_PREFIX = re.compile(r"^[A-Za-z]:")


def run(cmd: list[str], cwd: Path | None = None) -> subprocess.CompletedProcess[str]:
    return subprocess.run(cmd, cwd=cwd, text=True, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, check=False)


def load_manifest(path: Path) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f, delimiter="\t"))
    seen: set[str] = set()
    unique = []
    for row in rows:
        repo = row["repository"].strip()
        if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repo):
            raise ValueError(f"Invalid repository identifier: {repo!r}")
        if repo.lower() not in seen:
            seen.add(repo.lower())
            unique.append(row)
    return unique


def repo_dir(cache: Path, full_name: str) -> Path:
    owner, name = full_name.split("/", 1)
    return cache / "repositories" / owner / name


def clone_one(row: dict[str, str], cache: Path) -> dict[str, object]:
    full_name = row["repository"]
    dest = repo_dir(cache, full_name)
    expected = f"https://github.com/{full_name}.git"
    dest.parent.mkdir(parents=True, exist_ok=True)
    if (dest / ".git").is_dir():
        origin = run(["git", "-C", str(dest), "remote", "get-url", "origin"])
        if origin.returncode != 0 or origin.stdout.strip().rstrip("/") != expected.rstrip("/"):
            return {"repository": full_name, "status": "origin-mismatch",
                    "detail": origin.stderr.strip() or origin.stdout.strip()}
        head = run(["git", "-C", str(dest), "rev-parse", "HEAD"])
        if head.returncode != 0:
            return {"repository": full_name, "status": "invalid-checkout", "detail": head.stderr.strip()}
        return {"repository": full_name, "status": "already-present",
                "commit": head.stdout.strip(), "path": str(dest)}
    if dest.exists():
        return {"repository": full_name, "status": "destination-not-git",
                "detail": "Destination exists but is not a Git checkout; inspect manually."}
    proc = run(["git", "clone", "--depth", "1", "--filter=blob:none", "--no-tags",
                expected, str(dest)])
    if proc.returncode != 0:
        shutil.rmtree(dest, ignore_errors=True)
        return {"repository": full_name, "status": "clone-failed",
                "detail": (proc.stderr or proc.stdout).strip()[-2000:]}
    head = run(["git", "-C", str(dest), "rev-parse", "HEAD"])
    if head.returncode != 0:
        return {"repository": full_name, "status": "head-unavailable"}
    return {"repository": full_name, "status": "cloned",
            "commit": head.stdout.strip(), "path": str(dest)}


def license_inventory(root: Path) -> list[str]:
    found: list[str] = []
    for base, dirs, files in os.walk(root, followlinks=False):
        dirs[:] = [d for d in dirs if d != ".git" and not (Path(base) / d).is_symlink()]
        for name in files:
            upper = name.upper()
            if upper.startswith(LICENSE_NAMES):
                p = Path(base) / name
                try:
                    if p.is_file() and not p.is_symlink():
                        found.append(str(p.relative_to(root)))
                except OSError:
                    pass
    return sorted(found)[:200]


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def safe_member(name: str) -> PurePosixPath:
    if "\x00" in name or "\\" in name:
        raise ValueError("NUL or backslash in archive path")
    if name.startswith("/") or DRIVE_PREFIX.match(name):
        raise ValueError("absolute or drive-qualified path")
    p = PurePosixPath(name)
    if any(part in ("", ".", "..") for part in p.parts):
        raise ValueError("dot or traversal path component")
    if not p.parts:
        raise ValueError("empty archive path")
    return p


def extract_zip(zip_path: Path, output_root: Path, args: argparse.Namespace) -> dict[str, object]:
    try:
        with zipfile.ZipFile(zip_path) as zf:
            infos = zf.infolist()
            if len(infos) > args.max_entries:
                raise ValueError(f"entry count exceeds {args.max_entries}")
            names: set[str] = set()
            total = 0
            validated = []
            for info in infos:
                rel = safe_member(info.filename.rstrip("/")) if info.filename.rstrip("/") else None
                if rel is None:
                    continue
                key = unicodedata.normalize("NFC", str(rel)).casefold()
                if key in names:
                    raise ValueError(f"duplicate/case-colliding path: {rel}")
                names.add(key)
                mode = (info.external_attr >> 16) & 0xFFFF
                file_type = mode & 0o170000
                if file_type == 0o120000:
                    raise ValueError(f"symlink entry rejected: {rel}")
                if file_type not in (0, 0o100000, 0o040000):
                    raise ValueError(f"special file entry rejected: {rel}")
                if info.flag_bits & 0x1:
                    raise ValueError(f"encrypted entry rejected: {rel}")
                if info.file_size > args.max_file_mib * 1024 * 1024:
                    raise ValueError(f"file exceeds size cap: {rel}")
                total += info.file_size
                if total > args.max_archive_mib * 1024 * 1024:
                    raise ValueError("archive expanded size exceeds cap")
                if info.file_size and info.compress_size == 0:
                    raise ValueError(f"invalid zero compressed size: {rel}")
                if info.compress_size and info.file_size / info.compress_size > args.max_ratio:
                    raise ValueError(f"compression ratio exceeds cap: {rel}")
                validated.append((info, rel))
            archive_hash = sha256_file(zip_path)
            digest = hashlib.sha256(str(zip_path.relative_to(output_root.parent)).encode()).hexdigest()[:10]
            target = output_root / f"{zip_path.stem}-{digest}"
            marker = target / ".run47-complete.json"
            if target.exists():
                if marker.is_file():
                    try:
                        previous = json.loads(marker.read_text(encoding="utf-8"))
                        if previous.get("archive_sha256") == archive_hash:
                            return {"archive": str(zip_path), "status": "already-extracted", "output": str(target)}
                    except (OSError, ValueError, TypeError):
                        pass
                return {"archive": str(zip_path), "status": "incomplete-target-exists",
                        "detail": "Existing extraction has no matching completion marker; inspect manually."}
            target.mkdir(parents=True, exist_ok=False)
            try:
                for info, rel in validated:
                    out = target.joinpath(*rel.parts)
                    resolved = out.resolve()
                    if not resolved.is_relative_to(target.resolve()):
                        raise ValueError(f"resolved path escapes extraction root: {rel}")
                    if info.is_dir():
                        out.mkdir(parents=True, exist_ok=True)
                    else:
                        out.parent.mkdir(parents=True, exist_ok=True)
                        with zf.open(info, "r") as src, out.open("xb") as dst:
                            shutil.copyfileobj(src, dst, length=1024 * 1024)
                bad = zf.testzip()
                if bad is not None:
                    raise ValueError(f"CRC failure in member: {bad}")
                marker.write_text(json.dumps({"archive_sha256": archive_hash,
                    "entries": len(validated), "expanded_bytes": total}, indent=2) + "\\n", encoding="utf-8")
            except Exception:
                shutil.rmtree(target, ignore_errors=True)
                raise
            return {"archive": str(zip_path), "status": "extracted",
                    "entries": len(validated), "expanded_bytes": total, "output": str(target)}
    except (zipfile.BadZipFile, OSError, ValueError, RuntimeError) as exc:
        return {"archive": str(zip_path), "status": "rejected-or-failed", "detail": str(exc)}


def scan_and_extract(row: dict[str, str], cache: Path, args: argparse.Namespace) -> list[dict[str, object]]:
    root = repo_dir(cache, row["repository"])
    if not (root / ".git").is_dir():
        return [{"repository": row["repository"], "status": "not-cloned"}]
    licenses = license_inventory(root)
    output_root = root / "archives-extracted"
    output_root.mkdir(exist_ok=True)
    results: list[dict[str, object]] = []
    count = 0
    expanded_bytes = 0
    for base, dirs, files in os.walk(root, followlinks=False):
        dirs[:] = [d for d in dirs if d != ".git" and d != "archives-extracted"
                   and not (Path(base) / d).is_symlink()]
        for name in files:
            p = Path(base) / name
            if p.is_symlink() or p.suffix.lower() != ".zip":
                continue
            count += 1
            if count > args.max_zips_per_repo:
                results.append({"repository": row["repository"], "status": "zip-count-cap",
                                "limit": args.max_zips_per_repo})
                break
            remaining_mib = (args.max_total_repo_mib * 1024 * 1024 - expanded_bytes) // (1024 * 1024)
            if remaining_mib <= 0:
                results.append({"repository": row["repository"], "status": "repo-expansion-cap",
                                "limit_mib": args.max_total_repo_mib})
                return results
            archive_args = argparse.Namespace(**vars(args))
            archive_args.max_archive_mib = min(args.max_archive_mib, remaining_mib)
            result = extract_zip(p, output_root, archive_args)
            results.append(result)
            expanded_bytes += int(result.get("expanded_bytes", 0))
    results.append({"repository": row["repository"], "status": "license-inventory",
                    "license_files": licenses})
    return results


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--clone", action="store_true", help="shallow-clone all unique manifest repositories")
    ap.add_argument("--extract-zips", action="store_true", help="extract safe ZIPs in existing research checkouts")
    ap.add_argument("--cache", type=Path, default=DEFAULT_CACHE)
    ap.add_argument("--max-entries", type=int, default=20000)
    ap.add_argument("--max-file-mib", type=int, default=512)
    ap.add_argument("--max-archive-mib", type=int, default=2048)
    ap.add_argument("--max-ratio", type=float, default=200.0)
    ap.add_argument("--max-zips-per-repo", type=int, default=100)
    ap.add_argument("--max-total-repo-mib", type=int, default=4096,
                    help="maximum combined expanded ZIP bytes per repository")
    args = ap.parse_args()
    if not args.clone and not args.extract_zips:
        ap.error("choose --clone and/or --extract-zips")
    if shutil.which("git") is None and args.clone:
        ap.error("Git executable not found")
    rows = load_manifest(MANIFEST)
    cache = args.cache.expanduser().resolve()
    cache.mkdir(parents=True, exist_ok=True)
    report: dict[str, object] = {"manifest_entries": 75, "unique_repositories": len(rows),
                                "cache": str(cache), "clone_results": [], "archive_results": []}
    if args.clone:
        for row in rows:
            report["clone_results"].append(clone_one(row, cache))
    if args.extract_zips:
        for row in rows:
            report["archive_results"].extend(scan_and_extract(row, cache, args))
    report_path = cache / "RUN47-acquisition-report.json"
    report_path.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({"report": str(report_path),
                      "clone_statuses": _counts(report["clone_results"]),
                      "archive_statuses": _counts(report["archive_results"])}, indent=2))
    return 0


def _counts(items: list[dict[str, object]]) -> dict[str, int]:
    out: dict[str, int] = {}
    for item in items:
        key = str(item.get("status", "unknown"))
        out[key] = out.get(key, 0) + 1
    return out


if __name__ == "__main__":
    raise SystemExit(main())
