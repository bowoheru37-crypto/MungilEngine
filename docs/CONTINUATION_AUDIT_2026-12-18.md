# Continuation audit — 18 December 2026 (Asia/Jakarta)

## Canonical repository checkpoint

- Repository: `bowoheru37-crypto/MungilEngine`
- Source checkpoint before this documentation-only status refresh: `3655a697e5d00c9be78852d0ab66c20e97ccd6b4`. The updates in this refresh are documentation-only.
- Open PRs: #330 only (Draft, ecosystem/zero-GC extraction workspace; do not bulk-merge).
- Open Generative AI integration PRs #466–#470 are merged. PR #465 Provider Vault Firebase identity/revocation boundary is also merged.
- The 266-file Open Generative AI archive has been inventoried. Five compatible behaviors were adapted into existing MungilEngine owners; standalone app shells, duplicate registries/runtimes, browser BYOK, stale Muapi model catalog, Electron/Wan2GP and unsupported provider-specific workflows remain excluded or gated.
- PR #467 merged retry lifecycle, camera optics prompt controls and first/last video frames. PR #468 merged Gemini Omni reference images. PR #469 merged Nano Banana 3 image references. PR #470 hardened browser image intake with pre-read size validation, sequential image/video reference decoding and early stop at three unique references.
- PRs #467–#470 passed exact-head Web/TypeScript Node 22/24/26, CodeQL, Dependency Review and Cloud Run image build/smoke. Android scope classification passed; native Android/API21/instrumentation jobs were skipped because no Android source files changed. Cloud Run deployment was skipped for missing production configuration.
- PR #465 adds only Firebase user identity/revocation authentication; server-owned encrypted vault CRUD, keyring provisioning, provider credential resolution, legacy migration/read-back/rollback and Firestore rules cutover remain incomplete.
- Open issues: #445, #386, #382, #353, #328, #265, #183, #134, #121, #114, #113, #110 and #106.
- Release disposition: **HOLD**. #110 production security, #328 full asset I/O and #265 Android API 21 compatibility remain open. No production deployment, physical Android API 21 validation or Itel A70 sustained 60 FPS certification is claimed.
- Primary integration records: `docs/OPEN_GENERATIVE_AI_UNIFICATION.md`, `docs/OPEN_GENERATIVE_AI_FILE_INVENTORY.md`, `docs/ROADMAP_AND_STATUS.md`, `docs/MASTER_PRODUCT_ROADMAP.md`.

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

- PR #455 restored the canonical `bun.lock` from the approved manifest and was merged as `64c3d2714ee1c22c687a09d9cd0fa95547458f34`.
- On the resulting main tree, the root workspace and package graph no longer include `@lmstudio/sdk`, `@lmstudio/lms-isomorphic`, `zod` or `zod-to-json-schema`.
- `scripts/verify-no-zod.mjs` remains the guard for manifests, lockfile package records/edges, Vite prebundle configuration and repository-owned source imports.
- `src/engine/lmStudioAdapter.ts` and `src/engine/lmStudioSdk.ts` are absent. The vulnerable SDK path is retired; there is no claim of dependency-free LM Studio REST/SSE feature parity.
- Do not force a Zod 4 override, restore the affected SDK or close #183 as complete provider functionality. Keep #183 OPEN for an explicit dependency-free provider replacement and tests for model discovery/lifecycle, structured output, streaming/cancellation, tool invocation, tokenization, embeddings and vision.
- Exact-head PR #455 checks passed before merge. The workflows triggered by merge SHA `64c3d2714ee1c22c687a09d9cd0fa95547458f34` were still in progress at the time of this audit update; their final result must be recorded separately.

## Exact commit workflow evidence

For PR #455 head `70626806f826321e2fa269e818e030b45c683ccd`:

| Workflow / job | State | Interpretation |
|---|---|---|
| Mungil Web & TypeScript CI | completed / success | Node 22, 24 and 26 jobs passed. |
| Dependency Review | completed / success | Passed on exact PR head. |
| CodeQL C/C++, JavaScript/TypeScript, Actions, Python | completed / success | All listed analyzers passed on exact PR head. |
| MUNGIL Android CI | completed / success | Passed on exact PR head; this does not certify physical API 21 device behavior. |
| Cloud Run Backup Deployment | completed / success | Workflow passed on exact PR head; this is not proof of a live production deployment. |

PR #455 was changed from Draft to Ready and merged by squash after verifying that its only changed file was `bun.lock`, the base matched current main, there were no review threads, and all listed exact-head checks passed.

For resulting main merge SHA `64c3d2714ee1c22c687a09d9cd0fa95547458f34`, these workflows were observed in progress:

| Workflow | State at audit |
|---|---|
| Mungil Web & TypeScript CI | in progress |
| MUNGIL Android CI | in progress |
| Cloud Run Backup Deployment | in progress |

Do not transfer PR-head success to the merge SHA. Poll the merge-SHA workflows and record their final conclusions independently.

## Current PR inventory

The open PR set after merging #455 is:

| PR | Scope | Current disposition |
|---:|---|---|
| #330 | Ecosystem integration / zero-GC workspace | Keep Draft; divergent integration workspace. Extract only independently verified, roadmap-aligned changes. |
| #450 | Provider Vault identity/migration contract | Draft documentation contract; reconcile/rebase against current main before promotion. |
| #452 | Bounded AES-256-GCM Provider Vault envelope | Draft crypto primitive/tests; base predates current main. Reconcile and rerun exact-head checks. |
| #453 | Provider Vault continuation status docs | Draft documentation-only; update to reflect #455 merge and current Provider Vault state. |
| #454 | Firebase ID-token verifier | Draft verifier foundation/tests; not yet wired into server middleware or vault API; base predates current main. Reconcile and rerun exact-head checks. |
| #455 | Canonical Bun lockfile / prohibited SDK dependency cleanup | **MERGED** as `64c3d2714ee1c22c687a09d9cd0fa95547458f34`; only `bun.lock` changed; exact-head CI passed. |

Do not merge #450/#452/#453/#454 solely on historical green runs against older base/head SHAs. Keep #330 open and do not bulk-merge its divergent tree.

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

- Poll Web/TypeScript, Android and Cloud Run workflows for merge SHA `64c3d2714ee1c22c687a09d9cd0fa95547458f34`; record exact conclusions and failed job logs.
- Reconcile PR #450/#452/#453/#454 against current main; update stale base assumptions, inspect conflicts and rerun exact-head checks before promotion.
- Complete Provider Vault server transport and Firebase ID-token middleware integration before migrating browser Firestore writes or tightening rules; require legacy encrypted read-back and owner-isolation evidence.
- Continue issue #110 production identity, tenant authorization, durable multi-instance OAuth/Redis, edge protection, spend caps and live deployment acceptance.
- Keep #183 open for a reviewed dependency-free LM Studio REST/SSE replacement decision; do not restore the retired SDK or claim capability parity.
- Continue the registered full test suite, TypeScript/build, adversarial asset corpus, cross-target ABI fixtures and physical Android API 21/device acceptance under their existing issues.
- Audit Google AI Studio pushes under #445 by exact SHA, changed-file inventory, roadmap alignment and exact-head workflows.
- Keep release HOLD until security, dependency, deployment, data migration and platform acceptance are evidenced.

## Operational logging rule

`logs/mungil-diagnostics.ndjson` is runtime telemetry, not a development activity ledger. Do not fabricate runtime diagnostic events to record GitHub work. Use this audit, the canonical roadmap and GitHub issue/PR comments for development history. Preserve existing diagnostic records.



## Follow-up poll — 18 December 2026

- Latest documentation commit: `2235ad1d4b736ba24455987f5c6eb66ad6468edb`.
- Main Android CI for source merge SHA `64c3d2714ee1c22c687a09d9cd0fa95547458f34`: completed / success.
- Main Web/TypeScript run `50232032862`: Node 22/24/26, Dependency Review, CodeQL Python, C/C++ and Actions completed / success; CodeQL JavaScript/TypeScript remained in progress at the latest poll. No full-workflow green claim.
- PR #454 head advanced to `9e27a24a26757d7b7eeead10ee2325547ec79be0`. Its exact-head Web/TypeScript, Android and Cloud Run workflows completed / success. Comparison to current main `114a5164ba1a4d1cb0eb23561e3dbd77a2febacc` is diverged: 5 commits ahead, 9 behind, merge-base `e086011cf3d68c195f0ab83398ed5ccb52f17000`. Keep Draft until reconciled and exact-head checks rerun.
- PR #454 remains a standalone Firebase verifier; it is not wired to server middleware or Provider Vault routes. No production security acceptance is claimed.
- A detailed stale-base/CI note was posted to PR #454. Remaining PRs #450/#452/#453 also require current-main reconciliation; #330 remains an extraction workspace.


## Provider Vault mainline extraction — 18 December 2026

- Created branch `feat/provider-vault-foundations-mainline` from main `9fc25b8e3be894899af33d283601ab8e8603cf71` and opened Draft PR #456: https://github.com/bowoheru37-crypto/MungilEngine/pull/456.
- Added `src/engine/providerVaultCrypto.ts` and tests: bounded AES-256-GCM envelope, random 96-bit IV, strict allowlisted provider secret fields, canonical base64/keyring validation, AAD binding to owner/document/key ID, key rotation support and tamper/identity tests.
- Added `src/engine/firebaseIdToken.ts` and tests: RS256 Firebase Secure Token verification, project issuer/audience checks, bounded JWKS fetch/cache, time-claim and auth_time ordering checks, signature and malformed-token tests.
- Registered both test files in `package.json` test script. No new dependency was added; no stale branch history was merged.
- Initial Actions lookup for PR #456 head `c910ea8a6709e7caa1f6021ddad745ae7c2da4ab` returned no workflow runs/status checks. CI remains **pending / unverified**, not green.
- PR #456 is deliberately not wired into Express middleware or Provider Vault endpoints. No Firebase revocation lookup, server-side Firestore data plane, key provisioning, migration/read-back, browser transport removal or Firestore rules cutover is implemented yet. Existing browser plaintext storage remains active and is a release blocker.
- Updated issue #106, #110 and #445 with this exact scope and remaining acceptance gates. Updated live roadmap in commit `3028d7c81fa4023579a726f4a35900a6c9fc185a`.


## PR #456 CI update — 18 December 2026

For head `c910ea8a6709e7caa1f6021ddad745ae7c2da4ab`:

| Check | Latest state |
|---|---|
| Android CI | success |
| Web Node 22 / 24 / 26 | success |
| Dependency Review | success |
| CodeQL Actions / Python | success |
| CodeQL C-C++ | success |
| CodeQL JavaScript/TypeScript | in progress |
| Cloud Run image build + smoke test | success |
| Cloud Run deployment | skipped — deployment configuration/credentials unavailable in workflow context |

PR #456 remains Draft; exact-head CodeQL is not complete and Cloud Run deployment is not evidenced. Latest live roadmap update: `553557ecb45b6aa0279e2ccaab29d885cc710f9b`.


## PR #458 current-main refresh — 18 December 2026

- PR #456 and #457 were closed as stale-base duplicates after documentation commits moved main; the five-file extraction was recreated from the latest main without stale history.
- Created PR #458: https://github.com/bowoheru37-crypto/MungilEngine/pull/457 from `b0d0a39d9720e0cfdfd29efdd92c7383a829c3c6`, with five files: `package.json`, `src/engine/providerVaultCrypto.ts`, `src/engine/providerVaultCrypto.test.ts`, `src/engine/firebaseIdToken.ts`, `src/engine/firebaseIdToken.test.ts`.
- Commit `c9649f95a2cb8d7a44b36f39c18f79de618fe6b3`; compare against main: ahead 5 / behind 0. Exact-head Android, Web/TypeScript and Cloud Run workflows were queued at first poll; CI pending/unverified.
- PR #458 remains Draft. No route integration, revocation/session validation, server Firestore transport, key provisioning, migration/read-back, browser transport removal or Firestore rules cutover.


## PR #458 queued validation snapshot

- PR #458 head `c9649f95a2cb8d7a44b36f39c18f79de618fe6b3` is exactly 5 commits ahead and 0 behind current main `b0d0a39d9720e0cfdfd29efdd92c7383a829c3c6` at branch creation.
- Android CI, Web & TypeScript CI, and Cloud Run backup workflow were queued. No test result is claimed at this snapshot.
- PR #456 and #457 are closed as stale-base duplicates; PR #458 is the only active clean-mainline security foundation candidate.


## Authoritative PR continuation — 18 December 2026 (latest live GitHub check)

This section supersedes earlier queued/stale PR inventory and validation snapshots above.

### Current open PR inventory

- #458 — consolidated Provider Vault AES-256-GCM and Firebase RS256 verifier foundation; Draft, open.
- #450 — Provider Vault identity/migration contract; Draft, open; stale base and requires reconciliation with the latest migration-gate document.
- #330 — ecosystem integration / zero-GC extraction workspace; Draft, open; GitHub reports non-mergeable and one unresolved glTF staging review thread.
- #452, #453 and #454 — closed as superseded by #458. They were not merged.

### PR #458 exact-head evidence

- Head: `1fa20a3252b6be6757096914fbadd389fa6a29d2` on `feat/provider-vault-foundations-mainline-final`.
- Base snapshot: `b0d0a39d9720e0cfdfd29efdd92c7383a829c3c6`; current main at comparison: `ce8ed8ac9d1f50d5a345ed7b5443289596dc2be0`.
- Comparison: 12 commits ahead, 1 behind; GitHub reports mergeable. The only intervening main commit changes `docs/MASTER_PRODUCT_ROADMAP.md` and `docs/ROADMAP_AND_STATUS.md`; reconcile it before final merge.
- Workflow run `50249879328` — Web/TypeScript CI completed successfully for Node 22, 24 and 26; unit tests, API token tests, type-check, Firestore rules lint, production build, multi-platform failover smoke, repository security policy scan and cross-platform static analysis passed. Dependency Review passed. CodeQL JavaScript/TypeScript, C/C++, Actions and Python passed. The repository Zod-removal policy check passed.
- Workflow run `50249879418` — Android scope classification passed; Android build, instrumentation and API 21 compatibility jobs were skipped because the changed paths did not require Android execution. Do not describe these skipped jobs as passed.
- Workflow run `50249879305` — Cloud Run image build and HTTP health/frontend smoke passed; actual Cloud Run deployment was skipped because deployment configuration was unavailable. Do not claim a live deployment.
- No inline review threads or submitted reviews on #458 at the time of this check.

### Reconciliation action and remaining gates

- PR #458 documentation was corrected in this branch to replace the stale six-PR inventory, stale PR #457 references and queued-CI claims with the current live inventory and exact-head evidence. The documentation update creates a new commit and therefore requires exact-head CI to rerun.
- #452/#453/#454 were closed as superseded, not merged. #450 and #330 remain open and require independent completion; do not bulk-merge #330.
- The crypto and token verifier are foundation components only. Firebase token revocation/disabled-account policy, dedicated server middleware, server-owned Firestore adapter, server-only key provisioning, vault API routes, provider request credential resolution, idempotent legacy migration/read-back/rollback, browser secret-header retirement and staged Firestore rules cutover remain unimplemented or unaccepted.
- Preserve legacy `lmStudioApiToken` during encrypted migration. Do not restore the removed LM Studio SDK or any Zod dependency. The PR CI guard confirms the current branch still satisfies the repository no-Zod policy.
- Release remains **HOLD**. No production deployment, live Firestore migration, physical Android API 21 acceptance, or complete production security acceptance is claimed.


## Final PR inventory correction — 18 December 2026

This section supersedes all earlier PR inventory and point-in-time references above.

### Current live open PRs

- #330 — divergent integration / Zero-GC extraction workspace; remains Draft and non-mergeable. Its glTF staging review issue was fixed by merged PR #460; do not bulk-merge.
- #463 — latest-mainline Provider Vault crypto and Firebase verifier foundation; Draft, exact-head CI running. It replaces stale-base #458 and intermediate #462.

#458 and #462 are closed as superseded by #463. #450 is closed as superseded by merged #461. #460 and #461 are merged. PRs #452/#453/#454 were closed as superseded by #458. None of these superseded PRs were merged.

### Current mainline dependency policy

Canonical main checkpoint `ce8ed8ac9d1f50d5a345ed7b5443289596dc2be0` confirms the Web dependency graph no longer contains `zod`, `zod-to-json-schema`, `@lmstudio/sdk`, or `@lmstudio/lms-isomorphic`. The repository guard `scripts/verify-no-zod.mjs` checks the manifest, Bun lock graph, source imports and installed package manifests. Issue #183 remains open for dependency-free LM Studio capability parity and acceptance, not for an installed Zod dependency. Do not restore the SDK or introduce Zod.

### Provider Vault remaining security gates

Current main still has browser Firestore reads/writes for `userProviderKeys/{uid}`, owner-based Firestore rules, and client-generated provider-secret headers consumed by `server.ts`. The Provider Vault crypto/verifier in #463 is not yet integrated into routes. Required gates remain: Firebase revocation-aware principal verification, dedicated Firebase-only vault middleware, exact non-default Firestore database selection, server-only keyring provisioning, metadata-only GET, encrypted write/delete, scoped provider resolution, route-family migration, idempotent encrypted migration/read-back/rollback, browser header retirement, and staged Firestore rules lock-down.

### Release disposition

**HOLD.** Workflow success for code or image smoke is not a production deployment, Firestore migration, credential provisioning, Android device acceptance, or complete security acceptance.



## Evening live reconciliation — 18 December 2026, 19:32 Asia/Jakarta

This checkpoint supersedes the earlier PR/issue inventories above; it does not supersede the detailed acceptance gaps unless explicitly stated.

### Canonical repository state

- Canonical `main` HEAD: `3a832f8ee560e78c912d1e2980f5f012f209b874` — `docs(integration): record merged Gemini reference images`.
- Open PRs: #469 and #330.
- Open issues: #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #386 and #445.
- #330 remains Draft, non-mergeable and stale/divergent: 230 commits ahead, 118 behind, 58 changed files. It is an extraction workspace only; do not bulk-merge, force-update or close it merely to reduce the PR count.
- #469 is a focused Nano Banana 3 visual-reference adaptation from branch `integration/open-generative-ai-image-references`, head `c6347d99066ac16deaba1b19fc15e97c0ca61a5a`, based on the then-current main SHA `3a832f8ee560e78c912d1e2980f5f012f209b874`. Changed files: `docs/OPEN_GENERATIVE_AI_FILE_INVENTORY.md`, `docs/OPEN_GENERATIVE_AI_UNIFICATION.md`, `server.ts`, `src/components/UnifiedMediaStudio.tsx`, `src/engine/serverHttp.integration.test.ts`.

### PR #469 exact-head validation

At the latest poll, Web/TypeScript Node 22, 24 and 26; Dependency Review; CodeQL Actions, C/C++, Python and JavaScript/TypeScript; and Cloud Run image build/smoke all completed successfully. The aggregate CodeQL check is neutral because the workflow aggregates analyzer results; individual analyzers listed above succeeded.

Android JVM, instrumentation and API 21 jobs were skipped by the Android path-scope classifier. Actual Cloud Run deployment was skipped because deployment configuration/credentials were unavailable. These skipped jobs are not passes and do not establish Android or production deployment acceptance. Review the complete diff and ensure all required exact-head checks remain green before merge; mergeability metadata alone is insufficient.

### Dependency policy correction

The live main `package.json` and repository search confirm the Web workspace does not declare the retired LM Studio SDK or Zod packages. `scripts/verify-no-zod.mjs` is wired into `.github/workflows/web-ci.yml` and checks manifests, Bun lock records/edges, source imports and installed packages. Issue #183 remains open for dependency-free LM Studio capability parity; do not reintroduce `@lmstudio/sdk`, `zod`, `zod-to-json-schema` or an incompatible override.

### Android minimum-SDK discrepancy — confirmed blocker

Direct inspection of current `main:app/build.gradle.kts` reports `minSdk = 24`, while the product requirement remains Android API 21. This contradicts older Issue #265 text that records a previous API 21 merge/acceptance. Do not claim API 21 compatibility from that historical note or from the skipped Android jobs on #469. Resolve the current dependency/API constraint (including Firebase App Check) through a tested, feature-preserving compatibility plan; do not lower minSdk blindly or silently change the product target.

### Release and next actions

- Release remains **HOLD** while #110's durable identity/session, CSRF, tenant/project authorization, shared multi-instance quota, edge protection, server-only secrets and production smoke evidence remain incomplete.
- Preserve MBIN2 v2, Typed IR/WASM Host ABI v1 and C99 ABI v1. Keep architecture ownership canonical; no duplicate parser, VM, registry, resolver, provider router, pipeline or OAuth owner.
- Next: complete PR #469 code/diff review and post-merge decision only after applicable gates; reconcile Issue #265 against actual Gradle dependency constraints; continue the highest-priority narrow #110 security slice with exact tests and production evidence.

## Post-merge image-reference hardening — 18 December 2026

- PR #469 merged Nano Banana 3 image references into canonical main. Post-merge review found that the reference handlers decoded all selected files concurrently before applying the three-image cap, and that the decoder's 12 MiB limit was checked only after `File.arrayBuffer()`.
- The follow-up extends existing `src/engine/browserMediaDecoder.ts` and `src/components/UnifiedMediaStudio.tsx`: validate file size before reading, process image/video reference batches sequentially, reject batches over three before decoding, and stop after three unique references. The existing 768px decode and 2.4 MB combined request limits remain.
- Regression coverage verifies oversized metadata rejects before `arrayBuffer()` is called and accepts the exact configured boundary. PR #470 merged this fix to main as `9815cbbdcf8b9d85f6fd2d61af868593356050bf`; exact-head Web Node 22/24/26, CodeQL, Dependency Review and Cloud Run image build/smoke all passed.
