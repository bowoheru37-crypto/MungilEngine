#!/usr/bin/env bash
# RUN47 controlled source acquisition. Run from a trusted workstation/container.
set -Eeuo pipefail

ROOT="${1:-$PWD/.run47-research-cache}"
MANIFEST="${2:-tools/research/run47/repositories.tsv}"
EXTRACTOR="${3:-tools/research/run47/safe_extract_zip.py}"

command -v git >/dev/null || { echo "git is required" >&2; exit 127; }
command -v python3 >/dev/null || { echo "python3 is required" >&2; exit 127; }
[[ -f "$MANIFEST" ]] || { echo "Manifest not found: $MANIFEST" >&2; exit 2; }
[[ -f "$EXTRACTOR" ]] || { echo "Extractor not found: $EXTRACTOR" >&2; exit 2; }

mkdir -p "$ROOT"
ROOT="$(cd "$ROOT" && pwd)"
LOG="$ROOT/run47-acquisition.log"
printf 'RUN47 acquisition started: %s\n' "$(date -u +%FT%TZ)" | tee -a "$LOG"

while IFS='|' read -r category repo ref role; do
  [[ -z "${category:-}" || "$category" == #* ]] && continue
  [[ -n "${repo:-}" ]] || { echo "Invalid manifest row: $category" | tee -a "$LOG"; continue; }
  [[ "$category" =~ ^[a-z0-9_-]+$ ]] || { echo "Rejected category: $category" | tee -a "$LOG"; continue; }
  [[ "${ref:-}" == "-" ]] && ref=""
  [[ "$repo" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || {
    echo "Rejected non-canonical repository identifier: $repo" | tee -a "$LOG"; continue;
  }

  category_dir="$ROOT/$category"
  mkdir -p "$category_dir"
  name="${repo#*/}"
  dest="$ROOT/sources/$repo"
  mkdir -p "$(dirname "$dest")"

  if [[ -e "$dest/.git" ]]; then
    origin="$(git -C "$dest" remote get-url origin 2>/dev/null || true)"
    if [[ "$origin" != "https://github.com/$repo.git" ]]; then
      echo "Origin mismatch; refusing to reuse $dest ($origin)" | tee -a "$LOG"
      continue
    fi
    echo "Already cloned: $repo" | tee -a "$LOG"
  elif [[ -e "$dest" ]]; then
    echo "Destination exists but is not a git clone; refusing: $dest" | tee -a "$LOG"
    continue
  else
    echo "Cloning $repo ($ref)" | tee -a "$LOG"
    if [[ -n "${ref:-}" ]]; then
      git clone --filter=blob:none --no-tags --depth 1 --branch "$ref" \
        "https://github.com/$repo.git" "$dest" 2>&1 | tee -a "$LOG"
    else
      git clone --filter=blob:none --no-tags --depth 1 \
        "https://github.com/$repo.git" "$dest" 2>&1 | tee -a "$LOG"
    fi
  fi

  git -C "$dest" rev-parse HEAD >> "$LOG"
  git -C "$dest" remote get-url origin >> "$LOG"

  # Extract repository-contained ZIPs outside their source directories, namespaced by category.
  while IFS= read -r -d '' zipfile; do
    rel="${zipfile#"$dest"/}"
    safe_id="$(printf '%s' "$rel" | tr '/ ' '__' | tr -cd 'A-Za-z0-9._-')"
    safe_id="${safe_id%.zip}"
    out="$ROOT/extracted/$category/$name/${safe_id}-extracted"
    mkdir -p "$(dirname "$out")"
    if [[ -e "$out" ]]; then
      echo "Extraction destination exists; skip: $out" | tee -a "$LOG"
      continue
    fi
    python3 "$EXTRACTOR" "$zipfile" "$(dirname "$out")" 2>&1 | tee -a "$LOG"
  done < <(find "$dest" -type f -iname '*.zip' -not -path '*/.git/*' -print0)

done < "$MANIFEST"

printf 'RUN47 acquisition finished: %s\n' "$(date -u +%FT%TZ)" | tee -a "$LOG"
echo "Review $LOG and the per-archive JSON reports before using any extracted content."
