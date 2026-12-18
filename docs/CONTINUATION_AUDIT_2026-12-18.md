# Continuation audit — 18 December 2026 (Asia/Jakarta)

## Canonical repository checkpoint

- Repository: `bowoheru37-crypto/MungilEngine`
- Latest commit observed and verified in the `main` file tree: `02d144d41af96622e49838c5d95fd62cce3f7988`
- Commit: `feat: integrate LM Studio SDK and add pixel sprite rasterizer`
- Release disposition: **HOLD**. This audit records source and workflow evidence; it is not production deployment acceptance.
- Previous status snapshots in this repository are historical. This document and the live header in `ROADMAP_AND_STATUS.md` supersede earlier inventory statements where they conflict.

## Commit change inventory

The commit changes the dependency lock, diagnostics log, package test script and Web Studio/runtime source. The main feature groups visible in the commit diff are:

1. **Procedural pixel sprite rasterizer** — `src/engine/pixelSpriteEngine.ts`, sprite-sheet rendering, procedural generation integration, tests and memory-cache eviction integration.
2. **Media intake and decoding** — `src/engine/mediaFormatDecoders.ts`, browser decoder integration, and tests for GIF/BMP/SVG/video-container/STL/PLY parsing.
3. **Level editor and project persistence** — `src/engine/runtime/levelEditor.ts`, tilemap binding, bounded undo/redo and project-document optional tilemap support.
4. **Typed Mungil serialization** — `src/engine/mungilTypedSerialization.ts` and round-trip / tamper rejection tests.
5. **AI production pipeline** — `src/engine/productionPipelineExecutor.ts` with DAG execution, bounded retries, cancellation and event-journal replay tests. This extends the existing compiler/journal owners; verify there is no duplicate orchestration owner.
6. **Low-end mobile benchmark** — `src/engine/mobileStressBenchmark.ts` and automated itel A70-class 30 FPS eco benchmark. This is a deterministic automated benchmark, not a physical-device 60 FPS certification.
7. **Studio/UI integration** — changes to `src/App.tsx`, `src/components/AssetWorkshopPanel.tsx`, `DeveloperToolsPanel.tsx`, `GameViewport.tsx`, `InspectorSavePanel.tsx`, and `UnifiedMediaStudio.tsx`.
8. **PBR materials and cache lifecycle** — AO texture addition and sprite-cache cleanup integration in the existing asset manager.
9. **Repository hygiene** — test script registration, lockfile changes and additions to `logs/mungil-diagnostics.ndjson`.

The commit also adds a Google AI Studio pasted source artifact under `public/assets/aistudio/`. Review whether this file is intentionally shipped as a public static asset; if it is only source provenance, move it to an appropriate non-public documentation/fixture location in a narrow follow-up rather than exposing it as a public asset.

## Dependency/security finding — issue #183

- `package.json` does **not** declare `@lmstudio/sdk`.
- The current `bun.lock` root workspace dependency map **does** declare `@lmstudio/sdk@^2.1.0`.
- `scripts/verify-no-zod.mjs` explicitly prohibits `@lmstudio/sdk`, its related package and Zod dependency paths, and scans the lockfile.
- This creates a manifest/lockfile policy inconsistency. The dependency-policy check is expected to fail until the lockfile is regenerated from the approved manifest and the prohibited SDK package records are removed.
- Do not force a Zod 4 override. Do not restore the affected SDK as a runtime dependency. Keep issue #183 open until the lockfile and source dependency graph are clean and the dependency-free REST/SSE adapter capability matrix is tested.
- Verify the actual import graph and package resolution with a clean frozen install; a passing source build alone is insufficient.

## Exact commit workflow evidence

For `02d144d41af96622e49838c5d95fd62cce3f7988` (push event, observed 18 December 2026):

| Workflow | State | Interpretation |
|---|---|---|
| MUNGIL Android CI | completed / success | Android CI passed for this SHA; API 21 compatibility and physical-device claims still require their own explicit evidence. |
| Mungil Web & TypeScript CI | in progress at audit time | Not a pass yet. |
| Cloud Run Backup Deployment | completed / failure | Failed; inspect failed job/log before retry or claiming deployment readiness. |

Do not transfer the earlier green workflow results from PR #452 or #454 to this newer main SHA. Those PR heads are not this commit and are now based on older main.

## Current PR inventory

All are open and Draft at the observed inventory time:

| PR | Scope | Current disposition |
|---:|---|---|
| #330 | Ecosystem integration / zero-GC workspace | Keep Draft; divergent 58-file integration workspace. Extract only independently verified, roadmap-aligned changes. |
| #450 | Provider Vault identity/migration contract | Documentation contract only; rebase/revalidate against current main before promotion. |
| #452 | Bounded AES-256-GCM Provider Vault envelope | Crypto primitive/tests only; base SHA predates current main. Rebase and rerun exact-head checks before integration. |
| #453 | Provider Vault continuation status docs | Documentation-only; reconcile against this audit/current roadmap before promotion. |
| #454 | Firebase ID-token verifier | Verifier foundation/tests only; not wired to server middleware or vault API; base SHA predates current main. Rebase and rerun exact-head checks. |

No PR is approved for merge solely on the basis of prior green runs against older base/head SHAs.

## Open issue inventory and updated sequencing

The observed open issue set includes #445, #110, #106, #183, #328, #265, #114, #353, #386, #382, #121, #113 and #134.

Priority order:

1. **P0 security and dependency correctness:** #110, #183, plus Provider Vault work tracked in #106 / PRs #450–#454. Resolve the lockfile mismatch first; preserve server-only secrets and fail-closed identity/authorization boundaries.
2. **P1 AI Studio push governance:** #445. Audit every subsequent main push by exact SHA, full changed-file list, scope mapping and exact-head workflow evidence. Never assume a push is accepted merely because it landed on main.
3. **P1 prompt generation and resumable pipeline:** #382 and #386. The commit adds a production pipeline executor and tests; verify all new tests are registered, run the exact full suite, validate DAG invariants, journal replay, retry classification, cancellation, idempotency and actual artifact verification. Durable distributed persistence and human approval remain unproven unless backed by source and tests.
4. **P1 canonical contracts and language:** #113 and #114. Typed bundle serialization is a progress increment, not proof of complete cross-target ABI/golden-fixture parity. Preserve MBIN2 v2 and Host ABI v1.
5. **P1 asset import/editor:** #328. New bounded decoders and level editor require adversarial corpus, malformed/truncated/oversized input tests, browser memory profiling and integration acceptance.
6. **P2 protocol and cross-engine import:** #121 and #134. Preserve existing MCP and importer owners; test protocol/version and format boundary conformance.
7. **P2 platform/toolchain:** #265. Preserve Android API 21 as the product target; the automated benchmark does not replace minSdk/dependency/emulator/device validation.
8. **P2 quality/performance:** #106. Automated itel A70-class benchmark is source evidence only; physical-device frame pacing, memory/thermal/audio soak and regression thresholds remain pending.
9. **P2 integration extraction:** #330. No speculative merge or branch deletion.

## Development roadmap stage assessment

| Workstream / stage | Current assessment | Evidence and remaining gate |
|---|---|---|
| Prompt Studio / prompt compilation | PARTIAL | Existing prompt profiles, GameSpec, Prompt Director and compiler remain canonical. This commit adds executor integration, but modality-wide provider execution, byte-verified artifacts and golden eval acceptance remain open (#382). |
| AI production pipeline | PARTIAL — source increment | `productionPipelineExecutor.ts` and tests cover bounded attempts, cancellation and journal replay. Distributed durable resume, full idempotency/fault-injection, approval checkpoints and real artifact verification remain unproven (#386). |
| Mungil Workbench / Asset Workshop | PARTIAL — source increment | Level editor, decoder integration and Studio UI changes landed. Full import lifecycle, adversarial format corpus, project migration, undo/redo integration and browser memory profiling remain. |
| Typed functions / serialization | PARTIAL — source increment | Versioned typed bundle serialization and round-trip/tamper tests added. Cross-target TypeScript/Kotlin/C99/WASM golden-fixture parity and frozen ABI acceptance remain (#113/#114). |
| Firebase / OAuth / Provider Vault | BLOCKED / PARTIAL | OAuth async Redis adapter is source-implemented but not production-accepted. Firebase ID verifier and AES-GCM envelope exist on Draft PRs #454/#452, not wired into server-owned vault routes. Legacy encrypted read-back and Firestore rules rollout remain (#110/#106). |
| Cloud save / private collection / session | PARTIAL / NOT ACCEPTED | Existing Firebase/cloud-save owners remain. User-owned vault migration, authorization isolation, live multi-instance persistence and deployment validation remain. |
| Asset migration and media decoders | PARTIAL — source increment | GIF/BMP/SVG and video-container / STL / PLY bounded parsers added. Container inspection is not full video decode; full media preview/round-trip/import/export acceptance remains (#328). |
| Scene / Map / Level editor | PARTIAL — source increment | Tilemap editor, bounded history and runtime binding added. Validate project document compatibility, editor interaction, runtime parity and adversarial map inputs. |
| Mobile / low-memory recovery | PARTIAL — automated benchmark | itel A70-class 30 FPS eco benchmark test added. API 21 dependency/emulator evidence and physical-device frame pacing, thermal/memory/audio soak remain (#265/#106). |
| Release / production operations | HOLD | Source CI, failed Cloud Run backup workflow and pending documentation-head workflows are not deployment acceptance. Production security, real secrets, live smoke, backup/recovery and data migration evidence remain. |

## Immediate next actions

- Regenerate `bun.lock` from the approved `package.json` with the prohibited SDK excluded; verify `bun install --frozen-lockfile` and `bun run verify:no-zod`.
- Inspect the failed Cloud Run workflow job and logs; classify whether configuration, build or smoke failure; do not retry blindly.
- Wait for exact Web CI completion and record all jobs as pass/fail/skipped/cancelled/not-run.
- Run the full registered test suite and typecheck/build on the exact main SHA; specifically verify the new test files in `package.json`.
- Audit the public AI Studio paste artifact and new UI integration for accidental exposure, duplicate ownership, accessibility, resource bounds and regressions.
- Reconcile `ROADMAP_AND_STATUS.md`, this audit, issue #106/#110/#183/#328/#382/#386/#445 and PR #330/#450–#454.
- Keep release HOLD until security, dependency, deployment, data migration and platform acceptance are evidenced.

## Operational logging rule

`logs/mungil-diagnostics.ndjson` is runtime telemetry, not a development activity ledger. Do not fabricate runtime diagnostic events to record GitHub work. Use this audit, the canonical roadmap and GitHub issue/PR comments for development history. Preserve existing diagnostic records.

