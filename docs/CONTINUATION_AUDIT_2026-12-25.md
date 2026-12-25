# Continuation audit — 25 December 2026

**Repository:** `bowoheru37-crypto/MungilEngine`  
**Canonical branch:** `main`  
**Live main SHA at this continuation:** `e69c1cbaee3ee03897d45d3ff4bde64656ffbea8`  
**Latest merged change:** PR #744, GenQ implementation provenance map.  
**Current open implementation PRs:** #745 and #746. PR #744 is merged.  
**Current open issues:** 13 — #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #445 and #670.

This file records dated audit evidence. The live PR/issue/CI/release inventory belongs to [ROADMAP_AND_STATUS.md](ROADMAP_AND_STATUS.md); older SHA values and inventories below are historical checkpoints, not current state.

## Historical inventory snapshot — pre-PR #741 merge

The following inventory and workflow statements record the earlier audit checkpoint before PR #741 was merged. They are retained as history and are superseded by the live follow-up at the end of this file.


- Open PRs: **1 — #741** (documentation reconciliation; mergeable at last check; exact-head CI running).
- Open issues: **13** — #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #445, #670.
- GitHub branch pagination: **734 branches across eight pages** (seven pages of 100 and a final page of 34).
- No branches were deleted. The inventory contains backups, historical audit branches, old feature branches and potential active work; reachability and unique-diff analysis is required before deletion.
- PR #737 synchronized README, live roadmap/status, Actions history and Wiki checkpoint. Its exact-head Web Node 22/24/26, Dependency Review and individual CodeQL language checks passed. Aggregate CodeQL was neutral because two language configurations were missing from the base branch.
- Post-merge main Web/TypeScript run [51676820990](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51676820990) was in progress when this record was written. Android workflow [51676821055](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51676821055) passed at workflow level, but Android build, instrumentation and API 21 jobs were path-skipped. GitHub Pages run [51676819665](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51676819665) passed.

## Issue reconciliation

### #110 — security / release blocker
Main contains Firebase owner-scoped rules and emulator coverage, resumable archive transport and My Games UI, durable OAuth store adapter, fail-closed production store selection, and simulated concurrency/replay tests. Remaining gates: production Firebase rules/bucket deployment, real-account cross-device restore, two independent application instances against real non-production Upstash, cross-replica revocation/restart/key rotation, production secret injection and authenticated health, tenant-negative tests, CSRF/Origin/CORS, abuse/rate/request budgets and provider spend/quota fail-closed behavior. No production secret or infrastructure was modified in this audit.

### #670 — local AI
PR #717 is merged. Main has one CPU-first JNI llama.cpp backend integrated through the existing LocalLlmBackend/LocalLlmCoordinator. Do not add a second backend, runtime or model registry. Native build/instrumentation/API 21 child jobs were skipped on the audited main run. Real GGUF load/inference, active-decode cancellation, unload/reload, OOM, airplane-mode/no-network, physical low-end device profiling and Studio-to-GameSpec-to-playtest integration remain open.

### #382 — prompt and generation
Merged work includes provider artifact decoding, browser-safe environment handling, explicitly user-approved bounded local learning, eight-direction humanoid atlas prompt contract and subsequent audio/media task routing. Remaining acceptance: complete prompt-to-playable production DAG, credential-backed provider comparisons, artifact verification, cancellation/recovery, spend limits, real image/atlas quality and gameplay rendering, offline fallback and codec-specific decode claims. Prompt contracts are not provider-output acceptance.

### #445 — AI Studio provenance
The latest mainline contains substantial GenQ/AI Studio-related integrations through PR #736. Direct Google AI Studio workspace push/history records were not available in this audit. A complete file-by-file provenance review remains partial. Review static `public/assets/aistudio/` assets for provenance, licensing, runtime references and security. Do not mass-merge branches or remove artifacts without evidence.

## Consolidation and branch policy

Preserve one canonical compiler, Typed IR, MBIN2 VM/runtime, AssetRegistry, provider router and production orchestrator. Integrate unique functionality into existing owners; do not mass-copy GenQ or reference repositories. Branch inventory is not a deletion list. Before pruning a branch, verify merge-base/reachability, unique commits, open/closed PR references, backup intent, file diff and whether its work is already represented on main.

## Release disposition

**PRODUCTION: HOLD.** Mainline source and PR-head CI have advanced, but skipped Android native/API 21 checks, unfinished live security acceptance, real device/local AI acceptance and incomplete AI Studio provenance prevent a production-ready claim.


---

## Post-merge continuation — 25 December 2026 (after PR #739/#740)

- Latest canonical `main`: `fc9897d5656d7dde9a8c0d0c55b70f5b7db9cbcb`, squash merge of PR #740.
- PR #739 merged as `bfafb080fa0962cc81120e9b4d094f7405fd0318`; PR #740 merged as `fc9897d5656d7dde9a8c0d0c55b70f5b7db9cbcb`. At that historical snapshot, before PR #741 was opened, GitHub REST `GET /pulls?state=open` showed **0 open PRs**.
- Open issues remain **13**: #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #445, #670.
- PR #739 exact-head Web/Android/Cloud Run workflows passed. PR #740 exact-head Web/Android workflows passed. Android child build/instrumentation/API 21 jobs were skipped for the static/docs-only scope.
- The latest merge SHA has post-merge push evidence recorded below. Vercel production deployment/authenticated health remains unverified. Production remains HOLD.
- GenQ integration is partially implemented. The 70-entry owner-provided archive was selectively assimilated into existing canonical knowledge retrieval and approved local-learning behavior; the later 61-file archive was design-reviewed only. No parallel generator, scene engine, audio engine, inference runtime or storage system should be added. See `docs/ai/GAME_PROMPT_WORKFLOW_OPERATING_MODEL.md`.
- Issue #445 received a live-state update and a GenQ provenance correction. Full file-by-file provenance/security review remains incomplete.

### Next evidence-gated work

1. Complete the mainline file-by-file audit for high-risk `server.ts`, Android/JNI, Provider Vault, portable-core interfaces and static AI Studio assets.
2. Reconcile all 13 open issues to current source and exact acceptance evidence; preserve #110 and #328 until their real integration gates pass.
3. Obtain post-merge CI and deployment evidence for the current main SHA; do not reuse PR-head evidence.
4. Continue deduplication only when source/history proves equivalent behavior and compatibility requirements are preserved.
5. Keep local AI acceptance open until real GGUF inference, offline/no-network, cancellation/OOM, and physical API 21+ device tests pass.


## Live follow-up — 25 December 2026 (post-merge push recheck)

- Rechecked canonical main `fc9897d5656d7dde9a8c0d0c55b70f5b7db9cbcb` with GitHub Actions event=`push`.
- Web/TypeScript run [51689155918](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51689155918) completed successfully: Node 22/24/26, CodeQL JavaScript/TypeScript, C/C++, Python and Actions, plus Dependency Review all passed.
- Android workflow [51689155997](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51689155997) completed successfully at workflow level. Its `android-scope` job passed; native Android build, instrumentation and API 21 compatibility jobs were skipped by path filters. This is not fresh device acceptance.
- This corrects the earlier statement that no post-merge push workflow had been returned. It does not establish Vercel production deployment or authenticated application readiness.
- Issue #110 was re-read: still OPEN. The simulated multi-instance OAuth tests are present, but real non-production Upstash/two-process execution, deployed secret injection, tenant-negative tests, CSRF/edge controls, provider billing caps and authenticated production health remain unverified.
- Release disposition remains **PRODUCTION: HOLD**. No secrets, production configuration, or infrastructure were changed.



## Focused source reconciliation — #328 and #445 — 25 December 2026

### #328 — unified Asset I/O

A focused read of canonical main `fc9897d5656d7dde9a8c0d0c55b70f5b7db9cbcb` confirms the existing ownership chain:
- `src/engine/assetIntake.ts` owns bounded intake classification, path normalization and byte-level validation.
- `src/engine/assetStaging.ts` owns staged batches, dependency diagnostics, project archive staging and commit/rollback behavior.
- The staging module imports the canonical registry types from `src/engine/runtime/assetRegistry.ts`. No separate `src/engine/assetRegistry.ts` file exists at this SHA; do not add one or duplicate the registry.
- `docs/ASSET_IO_PRODUCTION_CONTRACT.md` remains the acceptance authority. Local intake/staging/ZIP paths are not evidence of secure remote Storage transfer.

Issue #328 remains OPEN/PARTIAL. Correction from a deeper current-main source read: resumable authenticated Firebase archive transport is already implemented in `firebaseProjectArchive.ts`; `storage.rules` and `firebaseRules.test.ts` provide owner-scoped Storage policy and emulator coverage. The transport uses verified UID scoping, content-addressed paths, resumable upload, cancellation/progress, SHA-256 checks, bounded ZIP size, Firestore revision transactions and verified download. Do not report remote transfer as wholly absent. Remaining acceptance is production bucket/rules deployment verification, real-account cross-device backup/restore, quota/billing/CORS and offline/conflict recovery, durable cross-session offline bytes, project-scoped arbitrary scene/procedural dependency closure, full scene/map/level round trips and fidelity/loss reports, verified format/FBX strategy, native Android API 21/desktop adapters, and physical low-memory device/resource tests. Emulator success is not production acceptance.

### #445 — AI Studio / GenQ provenance boundary

The owner's supplied GenQ archive and the separately inspected public reference repository are distinct provenance sources. The user's explicit ownership/permission for their supplied GenQ project supports integration of that archive into existing Mungil owners; it does not grant a reuse license for unrelated third-party repositories, assets, weights or dependencies. Conversely, the public reference repository's missing root license must not be used to imply that the user's own supplied GenQ source is unlicensed.

The 70-entry owner-provided archive remains recorded as selectively assimilated into canonical owners; the later 61-file archive was design-reviewed only. A complete file-by-file mapping of the current AI Studio workspace/push history to the current mainline remains outstanding. Preserve source provenance and review static artifacts, runtime references, licenses and secrets before claiming the audit complete. Issue #445 remains OPEN/PARTIAL.

## Historical follow-up — after PR #743 merge, before PR #744 merge (25 December 2026)

- Canonical `main`: `10e492aaf03c4e36626497a28efc844349c934a0`, commit `docs: record post-merge PR 742 security audit (#743)`.
- PR #741, #742 and #743 are merged. #742 atomically advances Firebase revocation watermarks using Redis Lua to avoid concurrent read/modify/write regression. Its tests are adapter-backed; real two-process Upstash acceptance remains open.
- Current open PR inventory: #744 (GenQ commit provenance, ready for review), #745 (human-character facade, draft), and #746 (facade consumer migration, draft and stacked on #745). #746 must not merge before #745.
- Main push Web/TypeScript [51693772562](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51693772562) and Android workflow [51693772765](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51693772765) completed successfully. Android native build, instrumentation and API 21 jobs were skipped; the workflow-level result is not physical-device acceptance.
- PR #744 exact-head Web/Android runs [51693907516](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51693907516) and [51693907549](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51693907549) completed successfully; Android native/API 21 jobs were skipped.
- PR #745 exact-head Web, Android workflow and Cloud Run container smoke runs [51694695310](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51694695310), [51694695316](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51694695316), and [51694695358](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51694695358) completed successfully. Android native/API 21 jobs and actual Cloud Run deployment were skipped.
- PR #746 current head `05bf27a12e29072ae97c03ac3b14aa005a1ca835` had no pull-request workflow run returned at this audit point. Recheck exact-head CI before readiness or merge.
- Issue #110 remains OPEN/PARTIAL and production remains HOLD. Issue #670 remains open until real GGUF inference, decode cancellation, OOM/unload recovery, airplane-mode operation and physical low-end API 21+ profiling pass. Issue #382 remains open until target-specific artifact verification and a playable prompt-to-game path are demonstrated.

## Live follow-up — after PR #744 merge (25 December 2026)

- Canonical `main`: `e69c1cbaee3ee03897d45d3ff4bde64656ffbea8`, squash merge of PR #744, `docs(ai): trace GenQ assimilation to canonical commits`.
- PR #744 is merged. Its commit map records GenQ BM25 knowledge ranking, Loomis constructive math, Pixi atlas adapter/creative variation, spatial WAV/SFX and approved local-generator memory against canonical owners and regression tests. It explicitly does not claim artist-grade quality, cross-host audio parity, complete AI Studio push-history or neural inference.
- Current open implementation PRs: #745 (human-character construction facade) and #746 (consumer migration stacked on #745). PR #746 remains blocked behind #745 and must be rechecked after its base is reconciled.
- Main push Web/TypeScript run [51697052770](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51697052770) was still in progress at this checkpoint. Android workflow [51697052742](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51697052742) completed successfully with Android scope passed; native build/instrumentation/API 21 jobs were skipped on the docs-only path.
- Vercel reports a successful commit status; no authenticated production health is inferred from that status.
- Issue #110 remains OPEN/PARTIAL and production remains HOLD. Issue #670's native GGUF foundations are implemented, but the Compose/ViewModel on-device model management consumer, real GGUF inference, cancellation/OOM recovery, airplane-mode behavior and low-memory API 21+ device profiling remain unaccepted.


## Live continuation — PR #747 queue and stacked-PR diagnosis (25 December 2026, 07:59 WIB)

- Rechecked PR #747 exact head `c370a84772bc72552890f57dc917c8019d03fe6d`. Web/TypeScript run [51697312013](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51697312013) completed successfully. Android run [51697312004](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51697312004) remained `pending`; the jobs endpoint returned an empty list. No Android job had started, so there was no Gradle, SDK, NDK or test output to diagnose. At the observation time, the run had been pending for about six minutes.
- The workflow configuration explains why docs-only PRs still queue: `android-scope` must run on `ubuntu-latest` to publish the required Android check contexts, then classify changed paths and skip the heavyweight Android build/instrumentation/API 21 jobs. Do not remove that gate without first changing the repository ruleset/check contract. The observed delay is before job execution and is consistent with runner scheduling/queue delay.
- PR #746 targets `feat/unified-human-character-system` (PR #745's head), while Web/Android workflows only declare `pull_request.branches: [main]`. No PR workflow run is expected for #746 until its base is reconciled after #745 merges. Keep the dependency ordering; do not merge #746 ahead of #745.
- Main push Web/TypeScript [51697052770](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51697052770) and Android [51697052742](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51697052742) have both completed successfully. Android native build, instrumentation and API 21 child jobs were skipped on the docs-only change.
- PR #745 exact-head Web, Android-scope and Cloud Run image smoke workflows passed; Android native/API 21 jobs and actual Cloud Run deployment were skipped. Its CI success is not physical-device acceptance or deployment evidence.
- Next gate: wait for #747 Android scope result; keep #747 draft until docs accuracy and all exact-head checks are final. Once #745 is accepted and merged, rebase/reconcile #746 onto current `main`, verify the resulting diff contains only the consumer migration, and require Web/Android CI before readiness or merge.


## Live continuation correction — after PR #748 merge (25 December 2026)

- Canonical `main` is now `a43c7b002fe832bfeb368c8db1938dcc37cb56e9`, the squash merge of PR #748. Earlier live-status paragraphs in this dated audit that name `e69c1cba...`, describe PR #748 as open, or say PR #747 Android is pending are historical snapshots and are superseded by this section.
- PR #745 and #748 are merged; PR #746 is closed as superseded. PR #747 remains the open documentation PR and remains draft.
- PR #747 exact head `5825887380a47d6dd4e34fb1552306b0f5eaceea`: Web/TypeScript run #51698356650 and Android workflow #51698356662 both completed successfully. Android workflow success is scope-level for this documentation-only change; native build, instrumentation and API 21 child jobs are not evidence from this run.
- Mainline GenQ provenance, human-character facade and consumer migration are merged. The facade is a single public entrypoint, not a second drawing or humanoid runtime.
- Issue #670 remains open: Studio on-device GGUF management, real GGUF inference, offline/no-network proof, cancellation/OOM/lifecycle recovery and low-end API 21+ profiling are still unaccepted.
- Issue #110 remains OPEN / PARTIAL; production remains HOLD. No deployment, secret, physical-device or real-model inference claim is made.
