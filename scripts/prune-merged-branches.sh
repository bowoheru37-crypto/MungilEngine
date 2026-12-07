#!/usr/bin/env bash
set -euo pipefail

REPO="bowoheru37-crypto/MungilEngine"
REMOTE="origin"
DELETE=0
INCLUDE_BACKUPS=0

for arg in "$@"; do
  case "$arg" in
    --delete) DELETE=1 ;;
    --include-backups) INCLUDE_BACKUPS=1 ;;
    --help|-h)
      echo "Usage: $0 [--delete] [--include-backups]"
      echo "Default is dry-run. Only merged branches with no open PR head/base reference are candidates."
      exit 0
      ;;
    *)
      echo "Unknown argument: $arg" >&2
      exit 2
      ;;
  esac
done

command -v git >/dev/null || { echo "git is required" >&2; exit 127; }
command -v gh >/dev/null || { echo "GitHub CLI (gh) is required" >&2; exit 127; }
gh auth status >/dev/null
git fetch --prune "$REMOTE" '+refs/heads/*:refs/remotes/origin/*'

MAIN_REF="refs/remotes/$REMOTE/main"
git show-ref --verify --quiet "$MAIN_REF" || { echo "Missing $MAIN_REF" >&2; exit 1; }

# Protect both open PR heads and bases. A merged feature branch may still be
# the base of a dependent PR, for example PR #137.
OPEN_PR_REFS="$(gh api --paginate "repos/$REPO/pulls?state=open&per_page=100" --jq '.[] | .head.ref, .base.ref' | sort -u)"
MERGED_MAIN_PR_HEADS="$(gh api --paginate "repos/$REPO/pulls?state=closed&per_page=100" --jq '.[] | select(.merged_at != null and .base.ref == "main" and .head.repo.full_name == "bowoheru37-crypto/MungilEngine") | "\(.head.ref)\t\(.head.sha)"' | sort -u)"

TMP_FILE="$(mktemp)"
trap 'rm -f "$TMP_FILE"' EXIT

while IFS= read -r branch; do
  # origin/HEAD is a symbolic remote-tracking ref, not a GitHub branch.
  [[ -z "$branch" || "$branch" == "HEAD" || "$branch" == "main" ]] && continue

  if [[ "$INCLUDE_BACKUPS" -ne 1 && "$branch" == backup/* ]]; then
    continue
  fi

  if grep -Fxq -- "$branch" <<<"$OPEN_PR_REFS"; then
    continue
  fi

  branch_ref="refs/remotes/$REMOTE/$branch"
  branch_sha="$(git rev-parse "$branch_ref")"
  if git merge-base --is-ancestor "$branch_ref" "$MAIN_REF" ||
    grep -Fxq -- "$(printf '%s\t%s' "$branch" "$branch_sha")" <<<"$MERGED_MAIN_PR_HEADS"; then
    printf '%s\n' "$branch" >> "$TMP_FILE"
  fi
done < <(git for-each-ref --format='%(refname:strip=3)' "refs/remotes/$REMOTE")

COUNT="$(wc -l < "$TMP_FILE" | tr -d ' ')"
printf 'main: %s\n' "$(git rev-parse "$MAIN_REF")"
printf 'merged branch candidates: %s\n' "$COUNT"

while IFS= read -r branch; do
  [[ -z "$branch" ]] && continue
  if [[ "$DELETE" -eq 1 ]]; then
    # Recompute the candidate ref for this iteration, then refresh both refs
    # and the open-PR guard immediately before deletion.
    branch_ref="refs/remotes/$REMOTE/$branch"
    if ! git fetch --quiet "$REMOTE" "+refs/heads/main:$MAIN_REF" \
      "+refs/heads/$branch:$branch_ref"; then
      echo "Could not refresh $branch; skipping." >&2
      continue
    fi
    OPEN_PR_REFS="$(gh api --paginate "repos/$REPO/pulls?state=open&per_page=100" --jq '.[] | .head.ref, .base.ref' | sort -u)"
    if grep -Fxq -- "$branch" <<<"$OPEN_PR_REFS"; then
      echo "Open PR now references $branch; skipping." >&2
      continue
    fi
    MERGED_MAIN_PR_HEADS="$(gh api --paginate "repos/$REPO/pulls?state=closed&per_page=100" --jq '.[] | select(.merged_at != null and .base.ref == "main" and .head.repo.full_name == "bowoheru37-crypto/MungilEngine") | "\(.head.ref)\t\(.head.sha)"' | sort -u)"
    branch_sha="$(git rev-parse "$branch_ref")"
    if ! git merge-base --is-ancestor "$branch_ref" "$MAIN_REF" &&
      ! grep -Fxq -- "$(printf '%s\t%s' "$branch" "$branch_sha")" <<<"$MERGED_MAIN_PR_HEADS"; then
      echo "$branch is not an ancestor of main and has no exact merged-PR head match; skipping." >&2
      continue
    fi
    printf 'DELETE %s\n' "$branch"
    if ! git push "$REMOTE" --delete "$branch"; then
      echo "Could not delete $branch; continuing." >&2
    fi
  else
    printf 'DRY-RUN %s\n' "$branch"
  fi
done < "$TMP_FILE"

if [[ "$DELETE" -ne 1 ]]; then
  echo "Dry-run only. Review the candidate list, then run with --delete."
fi
