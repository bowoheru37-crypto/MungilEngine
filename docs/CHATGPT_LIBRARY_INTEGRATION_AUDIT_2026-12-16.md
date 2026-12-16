# ChatGPT Library integration audit — 16 December 2026

## Decision

Use `bowoheru37-crypto/MungilEngine` as the sole canonical development repository. The Library merge archive is an input/source collection, not a second product repository. Integrate useful deltas into existing canonical owners through narrow, independently tested changes. Do not bulk-copy the archive, create a parallel runtime, or replace current repository files with snapshot versions.

This document records the first repository-side reconciliation. It does **not** claim that the Library source packages have already been imported or that production readiness has been achieved.

## Audited source artifact

- Source checkpoint: `Mungil-Ecosystem-Library-Merged-Updated-Dependency-Build-Checkpoint.zip`
- Archive SHA-256: `538f53a3688a854c9e77b65e4faa9e9454e434ea4707b79a078488c32f95706d`
- Archive integrity: ZIP central-directory test passed; 8,845 entries.
- Merged workspace: 26 canonical entry points, 8,433 Godot source files, 51 indexed source paths, 11 bundled plugin skills and 5 reference images.
- Local test evidence before this audit: 148 passed, 0 failed, 3 skipped (151 total); workspace integrity check passed.
- Dependency/build evidence: 52 required dependency entries unavailable, 10 lockfile issues; 4 controlled build targets were blocked before compilation. No successful package installation or production build is claimed.

## Repository baseline

- Repository: `bowoheru37-crypto/MungilEngine`
- Default branch: `main`
- Audited main SHA: `7b237cf37c8dde319d85aeffe0910835556adf06`
- Existing repository architecture: Vite/React/TypeScript web app, Express backend, Kotlin/Compose Android host, C99 portable core, WASM adapter, canonical Mungil compiler/runtime and existing AI/asset pipelines.
- Existing canonical agent skills: `.agents/skills/mungilengine/SKILL.md` and `.agents/skills/mungilengine-game-prompts/SKILL.md`. These already provide broader and more current repository-specific guidance than the 11 skills bundled in the Library archive. Do not duplicate them.

## Package-by-package disposition

| Library package | Initial disposition | Reason / integration boundary |
|---|---|---|
| `packages/qengine` | **Do not bulk-import** | Its compiler, runtime, AI planning, asset handling and orchestration overlap existing `src/engine`, `src/game`, `portable-core/` and current PR work. Compare individual algorithms/contracts against the current canonical owner and port only a demonstrable, tested delta. |
| `packages/qengine/engine/godot` | **Reference-only; not a build dependency** | 8,433-file Godot 4.8.0-rc source tree is explicitly partial and lacks required third-party source/dependency material and a complete third-party license inventory. Keep it out of app bundles and do not claim it is independently buildable. |
| `packages/shared-kernel` | **Hold for owner comparison** | Event bus, job state and job orchestration could create a second mutable-state owner. Compare with `gameProductionCompiler.ts`, `multiAgentStudio.ts` and the production-run journal work before any adoption. |
| `packages/creative-studio` | **Selective extraction only** | Provider/model registries and UI components may contain useful deltas, but the package has 12 unavailable required dependencies and host-provided peer contracts (`design-agent`, `workflow-builder`). Keep provider credentials server-side and extend the existing provider registry/router. |
| `packages/open-generative-web` | **Selective extraction only** | This is a Next.js application slice, while the canonical repository uses Vite/Express. It has 4 unavailable required dependencies and no package lockfile. Locale logic may be evaluated independently; do not introduce a second web host or API router. |
| `packages/desktop-runtime` | **Hold for platform/security audit** | Electron main/preload and local inference adapters need comparison with current desktop/mobile boundaries, sandbox/navigation policy, lifecycle and dependency graph. No independent production build has been demonstrated. |
| `packages/legacy-vanilla-client` | **Reference-only unless a unique behavior is proven** | Legacy DOM client overlaps the canonical React/TypeScript Studio and risks preserving duplicate UI/provider state. |
| `packages/shared-components` | **Inspect utilities individually** | Small UI/API-key components may be reusable, but must use canonical design, validation and secret-handling owners. |
| `tooling/mungil-engine` | **Do not duplicate wholesale** | Its 11 skills overlap the existing `.agents/skills/mungilengine` and `mungilengine-game-prompts`. Extract only a genuinely missing operational instruction after comparison. |
| `tests/` | **Port tests with their implementation** | Tests must target canonical owners, be registered in the root `package.json` test command and run on exact PR head. Do not add isolated tests that CI never executes. |

## Existing PR reconciliation

The open PR inventory was checked against current `main`:

| PR | Current status | Integration decision |
|---|---|---|
| #330 — ecosystem integration workspace | Draft; 227 commits ahead, 48 behind; GitHub reports non-mergeable | Keep draft. Its own history documents that it is an extraction workspace with superseded copies and known acceptance gaps. Never bulk-merge it. |
| #401 — live roadmap audit | Draft; 5 files; branch has diverged from current main | Reconcile against the latest canonical status before any promotion. |
| #405 — production run journal | Draft; 4 files; branch has diverged from current main | Preserve as a focused canonical-owner candidate; rebase/revalidate before merge. |
| #406 — asset staging portable collisions | Draft; 4 files; branch has diverged from current main | Preserve as a focused asset-pipeline candidate; rebase/revalidate and rerun exact-head tests. |
| #407 — deterministic production DAG ordering | Open, non-draft; 2 files; 2 commits ahead and 0 behind current main | Exact-head Web, Android and Cloud Run workflows reported success. No independent review submission was present at audit time; do not merge until independent review and required checks are confirmed. |

The integration archive must not be used to bypass or overwrite these focused PRs. Where a Library file overlaps a PR or a current mainline owner, compare behavior and tests first.

## Controlled integration sequence

1. For each candidate source file, identify its current mainline owner, callers, public contracts, tests, license and provenance.
2. Record whether the candidate is identical, superseded, partially useful or genuinely new. Preserve the source archive unchanged as provenance.
3. Port one cohesive delta at a time onto the latest `main`; do not copy an entire package merely to make its imports resolve.
4. Keep one canonical owner for each provider router, job graph, event bus, asset registry, compiler, runtime and mutable state.
5. Add only required dependencies. Resolve peer dependencies through the intended host contract. Regenerate the repository's canonical lockfile using the pinned toolchain; never fabricate lockfile entries or force incompatible peer versions.
6. Add regression, negative, boundary, security and compatibility tests. Register every new test in the root test command.
7. Preserve MBIN2 v2, Typed IR/WASM Host ABI v1, C99 ABI v1 and Android API 21 unless a separately versioned migration is reviewed and accepted.
8. Require exact-head web/typecheck/build, Android/API 21, portable-core/WASM, security, dependency/license and relevant integration checks. Record skipped/unavailable gates as blockers, not passes.
9. Obtain independent review. Merge only after the branch is current with main, all required checks pass and acceptance criteria are evidenced.
10. Verify mainline CI after merge and update the canonical roadmap/status and work log. Production readiness additionally requires provider, authentication/authorization, deployment, operational and physical-device evidence.

## Current release disposition

**HOLD — integration and production certification are incomplete.**

The source workspace's 148 passing tests and integrity check are useful evidence for that workspace only. They do not establish that the source packages build inside MungilEngine. The 4 blocked build targets, missing dependencies/lockfiles, provider credentials, deployment services, Godot source incompleteness and physical low-end-device measurements remain explicit gates.

Do not report the Library project as merged, all builds as passing, or the ecosystem as production-ready until the corresponding source changes have actually landed and the canonical repository's release gates pass.
