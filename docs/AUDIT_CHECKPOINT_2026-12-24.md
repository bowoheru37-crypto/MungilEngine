# MungilEngine repository audit — 24 December 2026

## Scope

Canonical repository: https://github.com/bowoheru37-crypto/MungilEngine  
Canonical branch: `main`  
Current main SHA: `1ae55f27c35845600f2c24ede68416104b40bb69`

This checkpoint records GitHub branch/commit comparisons, PR metadata, workflow jobs and selected source inspection. It does not claim physical-device testing or a fresh full repository-wide jscpd/AST duplicate scan.

## Merged changes

| PR | Change | Merge commit |
|---|---|---|
| #681 | Bun 1.4.5 lockfile synchronization; remove stale LM Studio SDK lock entry; pin audited `@grpc/grpc-js@1.14.7` | `efffab09a99a2274bb1f8ab1a92e37c1eab9aafa` |
| #679 | ComfyUI accepted-job cancellation and regression coverage | `cdeb59a63763436c77ae23e6d1d1ca9e50ea25d5` |
| #677 | Runtime/shared-helper consolidation; zero-GC compatibility facade; canonical byte/Base64 helpers and shared Upstash REST contract | `1ae55f27c35845600f2c24ede68416104b40bb69` |

PR #681's exact-head Web Node 22/24/26, unit tests, type-check, lint, production build, failover smoke, security scans, CodeQL, Dependency Review and Cloud Run image/HTTP smoke passed. The stale `@lmstudio/sdk` was not restored. PR #679's exact-head Web matrix, Cloud Run image/smoke, CodeQL, Dependency Review and Android scope passed; Android build/instrumentation/API21 were skipped because no Android paths changed.

## Current repository inventory

- Open PRs: **1** — #680 documentation status synchronization.
- Open issues: **13** — #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #445, #670.
- No duplicate lockfile or ComfyUI PR remains open.

## Mainline checks — SHA `1ae55f27c35845600f2c24ede68416104b40bb69`

| Workflow | Run | State at checkpoint |
|---|---:|---|
| Cloud Run image + HTTP smoke | [51543223959](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51543223959) | PASS |
| Android CI | [51543223966](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51543223966) | Workflow PASS; inspect scope-based Android subjob skips |
| Web & TypeScript CI | [51543224015](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51543224015) | In progress at checkpoint |

## Consolidation merged in PR #677

- `runtime/core.ts` owns the single strict Base64 decoder, shared ASCII/U16/U32 readers, UTF-8 Base64 encoder, abort and escape helpers.
- Asset intake/manager/staging, ISO9660 inspection, storage and UI consumers reuse shared owners.
- The redundant MIDI forwarding wrapper and duplicate UI imports were removed.
- Provider vault, production run journal and quota stores share the `upstashRest.ts` connection/request contract. These are repository adapters only; no Upstash service was used for this task.
- Prompt header construction is consolidated while mainline creative variation behavior remains intact.
- `zeroGc.ts` is a compatibility re-export facade to the canonical SoA world and prepared register VM; tests assert object identity of re-exports.
- The package test script contains 128 unique paths, including the two added focused suites.
- Exact-head Web run on final PR head completed 1,139 tests: 1,133 passed, 0 failed, 6 skipped; Node 22/24/26, type-check, lint, production build, failover smoke, static analysis, CodeQL and Dependency Review passed. Cloud Run image/HTTP smoke passed. Android scope passed; Android build/instrumentation/API21 jobs were skipped because no Android source paths changed.

## PR #680 — documentation synchronization

Branch: `docs/audit-sync-2026-12-24`  
The branch has been synchronized to current main after the three code/dependency PR merges. It consolidates README, audit checkpoint, GitHub Actions history, roadmap live status and Wiki navigation. Exact-head Web, Android scope, CodeQL and Dependency Review checks are being verified before merge.

## Open issue/release gates

- **#110** remains the security/release gate; backend identity, tenant authorization, abuse controls, multi-instance behavior, CSRF/edge and deployment acceptance must meet the issue's live criteria.
- **#670** retains device-level llama.cpp inference and physical-device acceptance.
- #106/#134 governance/import; #113/#114 typed contracts/language; #121 MCP; #183 provider parity; #265 portability; #328 asset I/O; #353 Android toolchain; #382 prompt-generator quality; #445 AI Studio provenance remain open.

## Release disposition

**PRODUCTION: HOLD.** All three code PRs are merged. Do not claim release readiness until issue #110 and the remaining platform/product acceptance gates are closed with evidence.

## Post-checkpoint verification — 24 December 2026

This addendum supersedes the earlier live-status snapshot above where repository state has changed.

- Canonical `main` is now `a99187a3772d8228f454ce17629c3a0c713e92be`.
- PR #694, `refactor: reuse canonical clamp in humanoid generator`, was merged by squash as `a99187a3772d8228f454ce17629c3a0c713e92be`. The private `clamp01` helper is removed; `humanoidGenerator.ts` now reuses `runtime/core.ts` `clamp`, preserving `Math.max/Math.min` NaN behavior. Web Node 22/24/26, Cloud Run image/smoke and Android scope checks passed. Android build, instrumentation and API 21 jobs were skipped because the change did not touch Android paths. CodeQL reported neutral because two language configurations were not found; the individual JS/TS, C/C++ and Python scans and Dependency Review passed.
- PR #696 is the only open PR at this addendum: documentation-only GenQ reference/license audit. Its checks were still queued/in progress when this addendum was prepared; do not merge it until required checks complete successfully.
- Open issues were rechecked: 13 remain (#106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #445, #670). Production remains **HOLD**, especially pending #110 and the asset/platform acceptance gates.
- The requested PR #330 integration branch `integration/unified-engine-ecosystem-2026-12` still exists. The first branches API page returned 100 entries, so the total branch inventory is not established here. No bulk branch deletion was performed: every non-main branch must be checked for unique commits/open work and backup value before removal.
- GenQ `main` was inspected at tree `573b9361a3102909ca788c5ad855ec6ba31c3b56`. No root `LICENSE` or `COPYING` was present; no GenQ source code or dependencies were copied. The detailed capability-to-owner mapping and licensing boundary are recorded in `docs/ai/EXTERNAL_GENERATION_REPOSITORY_AUDIT.md` in PR #696.

