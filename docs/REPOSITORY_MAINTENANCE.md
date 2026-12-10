# Repository Maintenance and Branch Hygiene

This document defines the only supported cleanup policy. The live inventory and current execution state belong in [ROADMAP_AND_STATUS.md](ROADMAP_AND_STATUS.md); do not duplicate them here.

## Documentation ownership

| Category | Canonical document |
|---|---|
| Product roadmap, live status and acceptance | `ROADMAP_AND_STATUS.md` |
| Architecture and subsystem ownership | `ARCHITECTURE.md` |
| Language, binary, VM and runtime contracts | `ENGINE_TECHNICAL_CONTRACTS.md` |
| Features, AI, gameplay, animation and assets | `FEATURES_AND_ASSETS.md` |
| Build, CI, security, testing and performance | `DEVELOPMENT_AND_QUALITY.md` |
| External research and provenance | `RESEARCH_AND_PROVENANCE.md` |
| Cleanup policy and branch retirement | `REPOSITORY_MAINTENANCE.md` |

Historical status snapshots are summarized in `ENGINEERING_HISTORY.md`; Git history retains their original content. Keep machine-readable fixtures, manifests, source, tests, workflows and runtime assets separate from narrative documentation. Similar names or file hashes alone are not deletion evidence.

## Safe branch retirement

A remote branch may be deleted only when every condition holds:

1. Its current head is an ancestor of freshly fetched `main`, or exactly matches the head SHA of a merged PR targeting `main` (including squash merges).
2. No open PR uses it as a head or base.
3. No workflow, release, deployment, scheduled job or recovery procedure references it.
4. Backup refs are excluded unless separately approved for retirement.
5. Main SHA, branch SHA and open-PR references are refreshed immediately before deletion.
6. Deletion is a normal remote ref deletion; never force-push or rewrite history.

Never delete by age, naming similarity, inactivity or assumption. Preserve every open PR head/base branch. A divergent branch may contain unique work and requires review before it can be retired.

## Existing automated cleanup

`scripts/prune-merged-branches.sh` is dry-run by default. It checks ancestry and exact merged-PR head matches, protects open PR head/base refs, refreshes refs immediately before deletion and excludes `backup/*` by default.

The manual workflow is `.github/workflows/prune-merged-branches.yml`:

1. Run **Prune verified merged branches** with `delete_merged=false` and `include_backups=false`.
2. Review the candidate list and investigate any unexpected ref.
3. Only then run with `delete_merged=true`; keep backups excluded unless separately approved.
4. Re-fetch the branch inventory and open-PR list after the run.

At the 10 December 2026 audit, 307 branch refs were observed across four API pages. The workflow/helper exist, but no branch deletion was executed in that audit because the connected GitHub actions did not expose a remote ref-delete or workflow-dispatch operation. This count is a dated observation, not a permanent inventory.

## File and asset retirement

- Preserve active source, tests, manifests, lockfiles, workflows, fixtures and referenced public assets.
- Before retiring code, scan references, serialization boundaries, reflection, generated code and runtime consumers; add migration and regression tests.
- Before retiring assets, record canonical path, content hash, provenance/license, reference scan and regression evidence.
- Consolidate narrative documentation only after unique decisions and technical facts have a canonical destination.
- Keep one maintained status/roadmap. Do not add dated status copies or duplicate subject guides.
- Never delete platform-specific variants merely because their content looks similar; confirm actual consumers and metadata first.

## Cleanup acceptance

- One canonical document per subject category.
- No broken internal documentation links.
- No unverified branch deletion.
- No loss of unique technical decisions, compatibility contracts or provenance.
- Main branch protection and required checks remain untouched by cleanup.
