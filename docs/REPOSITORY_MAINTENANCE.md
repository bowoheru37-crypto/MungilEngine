# Repository Maintenance and Branch Hygiene

This document defines the only supported cleanup policy. The live inventory and current execution state belong in [ROADMAP_AND_STATUS.md](ROADMAP_AND_STATUS.md); do not duplicate them here.

## Documentation ownership

| Category | Canonical document |
|---|---|
| Product roadmap, live status and acceptance | `ROADMAP_AND_STATUS.md` |
| Architecture and subsystem ownership | `ARCHITECTURE.md` |
| Repository fusion, canonical ownership and donor decisions | `ENGINE_CONSOLIDATION_DECISIONS.md` |
| Language, binary, VM and runtime contracts | `ENGINE_TECHNICAL_CONTRACTS.md` |
| Math, numerics, number theory and ABI proposal | `MUNGILLANG_MATH_AND_NUMERICS.md` |
| Features, AI, gameplay, animation and assets | `FEATURES_AND_ASSETS.md` |
| Build, CI, security, testing and performance | `DEVELOPMENT_AND_QUALITY.md` |
| External research and provenance | `RESEARCH_AND_PROVENANCE.md` |
| Backend, Vercel credentials, quotas and failover | `BACKEND_AND_VERCEL.md` |
| AI provider setup, cost classes and rotation policy | `AI_PROVIDER_SETUP_AND_ROTATION.md` |
| Cloud Run backup infrastructure | `CLOUD_RUN_DISASTER_RECOVERY.md` |
| Vercel test and release methodology | `VERCEL_TESTING_AND_RELEASE_GATES.md` |
| Cross-platform diagnostics and Android runtime telemetry | `DIAGNOSTICS_AND_OBSERVABILITY.md` |
| Cleanup policy and branch retirement | `REPOSITORY_MAINTENANCE.md` |

Historical status snapshots are summarized in `ENGINEERING_HISTORY.md`; Git history retains their original content.

## Consolidation migration map

- `MASTER_PRODUCT_ROADMAP.md` plus the three dated continuation audits were consolidated into `ROADMAP_AND_STATUS.md` and `ENGINEERING_HISTORY.md`.
- `BACKEND_PROVIDER_VERCEL.md`, `VERCEL_DEPLOYMENT_POLICY.md`, `MUNGIL_API_TOKEN.md` and `MULTI_PLATFORM_FAILOVER_DR.md` were merged into `BACKEND_AND_VERCEL.md`; Cloud Run infrastructure remains in `CLOUD_RUN_DISASTER_RECOVERY.md`, and Vercel test methodology remains in `VERCEL_TESTING_AND_RELEASE_GATES.md`.
- `ENGINE_CONSOLIDATION_AUDIT_2026-12-09.md` was renamed and normalized as `ENGINE_CONSOLIDATION_DECISIONS.md`.
- `MUNGILLANG_MATH_V1.md`, `MUNGILLANG_MATH_ABI_V2_PLAN.md`, `MUNGILLANG_LINEAR_ALGEBRA_V1.md`, `MUNGILLANG_NUMERICS_V1.md`, `MUNGILLANG_NUMBER_THEORY_V1.md` and `MUNGILLANG_MATH_STDLIB_V1.md` were merged into `MUNGILLANG_MATH_AND_NUMERICS.md`, preserving implementation slices and the proposed ABI as separate sections.
- `MUNGIL_DIAGNOSTICS_OBSERVABILITY.md` and `ANDROID_RUNTIME_DIAGNOSTICS.md` were merged into `DIAGNOSTICS_AND_OBSERVABILITY.md`, keeping the portable event contract and Android implementation in distinct sections.
- `FREE_AI_PROVIDER_SETUP.md` and `AI_PROVIDER_ROTATION_CATALOG.md` are consolidated into `AI_PROVIDER_SETUP_AND_ROTATION.md`; their duplicated `.env.example` placeholder changes were not merged.
- `REPOSITORY_DEDUPLICATION_RUN64.json` remains as machine-readable cleanup evidence, not narrative documentation. Keep machine-readable fixtures, manifests, source, tests, workflows and runtime assets separate from narrative documentation. Similar names or file hashes alone are not deletion evidence.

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

At the 10 December 2026 audit, 312 branch refs were observed across four API pages. PR #307, #314, #315 and #319 have merged; their source branches are candidates for the verified cleanup workflow after fresh ancestry/open-PR/workflow-reference checks. PR #283, #284 and #285 are closed unmerged; their useful content is preserved in the canonical provider guide or PR #287, so their source branches are manual cleanup candidates after checking for workflow/tag references. PR #316 is closed and superseded by open PR #317; preserve its branch until #317 merges and content parity is verified. PR #287 remains open but security-blocked; PR #317 remains open and must be preserved. No branch deletion was executed because the connected GitHub actions expose no remote ref-delete or workflow-dispatch operation. The merged-branch workflow can prune verified merged refs; closed-unmerged refs require manual review. This count is a dated observation, not a permanent inventory.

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
