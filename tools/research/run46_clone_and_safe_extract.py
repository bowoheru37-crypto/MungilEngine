#!/usr/bin/env python3
"""RUN46: shallow-clone research repos into an external cache and safely extract ZIPs.

Does not execute upstream code and does not vendor sources into MungilEngine.
Run from a network-enabled machine with git and Python 3.10+.
"""
from __future__ import annotations
import argparse, csv, hashlib, json, os, re, shutil, stat, subprocess, zipfile
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[2]
MANIFEST = ROOT / "docs/research/RUN46-repository-manifest.tsv"
MAX_ENTRIES = 20000
MAX_MEMBER = 1024**3
MAX_TOTAL = 4 * 1024**3
MAX_RATIO = 200

def cmd(args, cwd=None):
    p = subprocess.run(args, cwd=cwd, text=True, stdout=subprocess.PIPE,
                       stderr=subprocess.PIPE, check=False)
    if p.returncode:
        raise RuntimeError(f"{' '.join(args)}: {p.stderr[-1600:]}")
    return p.stdout.strip()

def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1024*1024), b""):
            h.update(block)
    return h.hexdigest()

def safe_path(name):
    name = name.replace("\\", "/")
    p = PurePosixPath(name)
    if not name or name.startswith("/") or re.match(r"^[A-Za-z]:", name):
        raise ValueError("absolute or empty ZIP path")
    if any(x in ("", ".", "..") for x in p.parts) or "\0" in name:
        raise ValueError("ambiguous or traversing ZIP path")
    return p

def extract_checked(archive, target):
    result = {"archive": str(archive), "sha256": digest(archive), "status": "rejected"}
    try:
        with zipfile.ZipFile(archive) as z:
            infos = z.infolist()
            if len(infos) > MAX_ENTRIES: raise ValueError("too many entries")
            seen, total, plan = set(), 0, []
            for info in infos:
                rel = safe_path(info.filename)
                key = rel.as_posix().casefold()
                if key in seen: raise ValueError("duplicate normalized path")
                seen.add(key)
                mode = (info.external_attr >> 16) & 0xffff
                if stat.S_ISLNK(mode): raise ValueError("symlink entry")
                if info.flag_bits & 1: raise ValueError("encrypted entry")
                if info.file_size > MAX_MEMBER: raise ValueError("member too large")
                total += info.file_size
                if total > MAX_TOTAL: raise ValueError("expanded archive too large")
                if info.file_size and not info.compress_size: raise ValueError("invalid compressed size")
                if info.compress_size and info.file_size / info.compress_size > MAX_RATIO:
                    raise ValueError("suspicious compression ratio")
                plan.append((info, rel))
            bad = z.testzip()
            if bad: raise ValueError(f"CRC failure: {bad}")
            if target.exists():
                result.update(status="skipped-existing", reason="existing extraction not overwritten or assumed valid")
                return result
            target.mkdir(parents=True)
            try:
                root = target.resolve()
                for info, rel in plan:
                    out = target.joinpath(*rel.parts)
                    if os.path.commonpath((str(root), str(out.resolve()))) != str(root):
                        raise ValueError("destination escaped extraction root")
                    if info.is_dir():
                        out.mkdir(parents=True, exist_ok=True)
                    else:
                        out.parent.mkdir(parents=True, exist_ok=True)
                        with z.open(info) as src, out.open("xb") as dst:
                            shutil.copyfileobj(src, dst, 1024*1024)
            except Exception:
                shutil.rmtree(target, ignore_errors=True)
                raise
            result.update(status="extracted", entries=len(plan), expanded_bytes=total, reason="CRC verified")
    except Exception as e:
        result["reason"] = str(e)
    return result

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--clone", action="store_true")
    ap.add_argument("--extract-zips", action="store_true")
    ap.add_argument("--workspace", type=Path, default=ROOT.parent / "MungilEngine-RUN46-research-cache")
    a = ap.parse_args()
    if not (a.clone or a.extract_zips): ap.error("choose --clone and/or --extract-zips")
    with MANIFEST.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f, delimiter="\t"))
    repos = {}
    for row in rows: repos.setdefault(row["repository"].lower(), row)
    workspace = a.workspace.expanduser().resolve()
    workspace.mkdir(parents=True, exist_ok=True)
    logpath = workspace / "RUN46-audit.jsonl"
    summary = []
    for row in repos.values():
        owner, name = row["repository"].split("/", 1)
        dest = workspace / "repositories" / f"{owner}__{name}"
        item = {"repository": row["repository"], "url": row["url"], "path": str(dest),
                "categories": sorted({r["category"] for r in rows if r["repository"].lower()==row["repository"].lower()}),
                "status": "not-cloned", "commit": "", "licenses": [], "zips": []}
        if a.clone:
            try:
                dest.parent.mkdir(parents=True, exist_ok=True)
                existed = dest.exists()
                if not existed:
                    cmd(["git", "clone", "--depth", "1", "--filter=blob:none", "--no-tags", row["url"], str(dest)])
                item["commit"] = cmd(["git", "rev-parse", "HEAD"], dest)
                item["status"] = "present" if existed else "cloned"
                item["licenses"] = [p.name for p in dest.iterdir() if p.is_file() and
                                    p.name.upper().startswith(("LICENSE","LICENCE","COPYING","NOTICE"))]
            except Exception as e:
                item["status"], item["error"] = "clone-error", str(e)
        if a.extract_zips and dest.exists():
            for z in dest.rglob("*.zip"):
                if ".git" in z.parts or "archives-extracted" in z.parts: continue
                out = dest / "archives-extracted" / (str(z.relative_to(dest)).replace(os.sep,"__") + ".extracted")
                item["zips"].append(extract_checked(z, out))
        summary.append(item)
        with logpath.open("a", encoding="utf-8") as f: f.write(json.dumps(item, ensure_ascii=False)+"\n")
    with (workspace / "RUN46-summary.json").open("w", encoding="utf-8") as f:
        json.dump({"manifest_rows":len(rows),"unique_repositories":len(repos),"results":summary},f,indent=2)
    counts={}
    for x in summary: counts[x["status"]]=counts.get(x["status"],0)+1
    print(json.dumps({"manifest_rows":len(rows),"unique_repositories":len(repos),"status_counts":counts,
                      "audit":str(logpath),"summary":str(workspace/"RUN46-summary.json")},indent=2))
if __name__ == "__main__": main()
