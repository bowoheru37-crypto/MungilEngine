# MungilEngine repository audit — 24 December 2026

## Scope

Canonical repository: https://github.com/bowoheru37-crypto/MungilEngine  
Canonical branch: `main`  
Current main SHA: `cdeb59a63763436c77ae23e6d1d1ca9e50ea25d5`

This checkpoint records GitHub branch/commit comparisons, PR metadata, workflow jobs and selected source-file inspection. It does not claim physical-device testing or a fresh full repository-wide jscpd/AST duplicate scan.

## Merged changes

- **PR #681** — lockfile and dependency-security correction, squash merge `efffab09a99a2274bb1f8ab1a92e37c1eab9aafa`. Bun 1.4.5 regenerated `bun.lock`; frozen install and `bun audit` passed. Stale `@lmstudio/sdk` was not reintroduced. `@grpc/grpc-js` is pinned at `1.14.7`; Web Node 22/24/26, tests, type-check, lint, production build, static analysis, CodeQL, Dependency Review, and Cloud Run image/HTTP smoke passed on its exact head.
- **PR #679** — ComfyUI accepted-job cancellation, squash merge `cdeb59a63763436c77ae23e6d1d1ca9e50ea25d5`. Exact-head Web/TypeScript matrix, Cloud Run image/smoke, CodeQL, Dependency Review and Android scope passed. Android build/instrumentation/API 21 jobs were skipped because no Android paths changed.

## Current repository inventory

- Open PRs: **2** — #677 consolidation and #680 documentation synchronization.
- Open issues: **13** — #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #445, #670.
- No open duplicate PR for the lockfile or ComfyUI change remains.

## Mainline checks — SHA `cdeb59a63763436c77ae23e6d1d1ca9e50ea25d5`

| Workflow | Run | State at checkpoint |
|---|---:|---|
| Cloud Run image + HTTP smoke | [51542170241](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51542170241) | PASS |
| Android CI | [51542170409](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51542170409) | PASS at workflow level; path-based Android subjob skips are recorded separately |
| Web & TypeScript CI | [51542170302](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51542170302) | In progress at checkpoint |

## PR #677 — runtime / shared-helper consolidation

Branch: `refactor/zero-gc-single-owner`  
Latest head: `f3441ef250a205df934f9a07fe16719b39fcc3be` at the time of audit composition; a subsequent exact-head correction is recorded in the PR branch.  
Comparison before latest code correction: 137 ahead / 0 behind, 67 changed files. GitHub reports mergeable; keep Draft until validation is green.

### Consolidation performed

- `runtime/core.ts` owns one Base64 decoder, shared byte readers (ASCII, U16/U32 endian), UTF-8 Base64 encoder, abort and escape helpers.
- `iso9660Inspector.ts`, `storage.ts`, `assetIntake.ts`, `assetManager.ts` and UI callers use shared helpers instead of keeping duplicate implementations.
- `assetIntake.ts` no longer keeps a trivial `isMidi` wrapper; it calls `isMidiBytes` directly.
- `providerVaultStore.ts`, `upstashProductionRunJournalStore.ts`, and `upstashQuotaStore.ts` use one REST connection/request contract from `upstashRest.ts`. These are repository adapters only; no Upstash service was used for this work.
- `promptTemplates.ts` retains mainline creative variation and consolidates prompt header ownership.
- `zeroGc.ts` is a compatibility export facade to the canonical SoA world and prepared register VM owners; tests assert re-export identity.
- The test script contains 128 unique test paths, including two PR-added suites.

### Exact-head validation history

- Head `74cea5590f7dcdb38483d4de3a7da4a85d0a34b8`: Web unit tests reported 1,133 pass, 0 fail and 6 skipped; TypeScript identified a stale FLAC `ascii(0, 4)` reference. Cloud Run found duplicated imports in `GeneratedAssetsInspector.tsx`.
- Both defects were fixed: duplicate imports removed, and FLAC signature validation now calls `readAscii(bytes, 0, 4)` from the canonical helper.
- The branch has since been advanced onto the latest main containing #679. Exact-head checks for the corrected/synced head are running; do not use previous run results as final.

## PR #680 — documentation status synchronization

Branch: `docs/audit-sync-2026-12-24`  
Synced to main after #679 and #681. The docs content in this PR is being refreshed to reflect the current two-PR inventory and validation evidence. Its last pre-refresh Web and Android workflow checks passed; the refresh must pass its own exact-head checks before merge.

## Open issue/release gates

- **#110** remains the security/release gate; identity, tenant authorization, abuse limits, multi-instance behavior, CSRF/edge and deployment acceptance remain open.
- **#670** still requires device-level llama.cpp inference and physical-device acceptance.
- #106/#134 governance/import; #113/#114 typed contracts/language; #121 MCP; #183 provider parity; #265 portability; #328 asset I/O; #353 Android toolchain; #382 prompt-generator quality; #445 AI Studio provenance remain open.

## Release disposition

**PRODUCTION: HOLD.** #677 exact-head CI and #110 security acceptance remain open.
