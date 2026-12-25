# Live repository status — 25 December 2026

**Canonical repository:** `bowoheru37-crypto/MungilEngine`  
**Canonical branch:** `main`  
**Canonical main SHA:** `a344a9fe5a97a1dd03f5d7dcb384ad3b016ca21b`  
**Latest main commit:** `feat(engine): unify human character construction entrypoint (#745 squash merge)`.  
**Authority:** this opening section owns live PR/issue/CI/release state. Dated sections below are historical evidence and must not override this inventory. Product direction and durable work-package acceptance remain in [MASTER_PRODUCT_ROADMAP.md](MASTER_PRODUCT_ROADMAP.md).

## Current GitHub inventory — verified 25 December 2026

- **Open implementation PR: 1.** [#748 — humanoid UI facade consumers](https://github.com/bowoheru37-crypto/MungilEngine/pull/748) is open/draft and targets `main`, based directly on the merged #745 implementation. PR #745 is merged; PR #746 was closed as superseded to avoid retaining a conflicting stacked branch. PR #744 (GenQ commit-level provenance) is merged.
- **Open issues: 13** — [#106](https://github.com/bowoheru37-crypto/MungilEngine/issues/106), [#110](https://github.com/bowoheru37-crypto/MungilEngine/issues/110), [#113](https://github.com/bowoheru37-crypto/MungilEngine/issues/113), [#114](https://github.com/bowoheru37-crypto/MungilEngine/issues/114), [#121](https://github.com/bowoheru37-crypto/MungilEngine/issues/121), [#134](https://github.com/bowoheru37-crypto/MungilEngine/issues/134), [#183](https://github.com/bowoheru37-crypto/MungilEngine/issues/183), [#265](https://github.com/bowoheru37-crypto/MungilEngine/issues/265), [#328](https://github.com/bowoheru37-crypto/MungilEngine/issues/328), [#353](https://github.com/bowoheru37-crypto/MungilEngine/issues/353), [#382](https://github.com/bowoheru37-crypto/MungilEngine/issues/382), [#445](https://github.com/bowoheru37-crypto/MungilEngine/issues/445), and [#670](https://github.com/bowoheru37-crypto/MungilEngine/issues/670).
- PRs #741 (documentation reconciliation), #742 (atomic Firebase revocation watermark), #743 (post-merge security audit record), #744 (GenQ commit-level provenance map) and #745 (human-character facade) are merged. The latest mainline commit is the squash merge result for #744; do not reuse pre-#744 SHA values as current.
- Repository is public, default branch is `main`, and the connected GitHub identity has admin/push permission. This does not imply branch protection is enabled; repository metadata reports it as disabled.
- The active implementation stream includes selective GenQ assimilation, provider-backed generation, creative variation, Loomis constructive drawing, Pixi atlas export, spatial audio, offline model storage/JNI, OBJ/STL export, subtitle/EDL interchange and model-independent local workflow. Presence of code does not complete its issue acceptance.

## Latest exact-SHA CI and PR state — 25 December 2026

- **Current main `e69c1cbaee3ee03897d45d3ff4bde64656ffbea8` (PR #744 squash merge):** Web/TypeScript push run [51697052770](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51697052770) was in progress at this checkpoint. Android workflow [51697052742](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51697052742) completed successfully with `android-scope` passed; native build, instrumentation and API 21 compatibility jobs were skipped by path filters. Vercel commit status is success, but it is not a complete authenticated production health check.
- **PR #744 merged at `e69c1cbaee3ee03897d45d3ff4bde64656ffbea8` (head `a7e284e2b46a3a6af2941e4c671eb8fbc08f1723`):** exact-head Web run [51693907516](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51693907516) and Android workflow [51693907549](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51693907549) completed successfully. Android native/instrumentation/API 21 jobs were skipped by path filters.
- **PR #745 head `82c5d9f2347201d34bfcaa5ff2fa6ce7d1232f18`:** Web [51694695310](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51694695310), Android workflow [51694695316](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51694695316), and Cloud Run image build/smoke [51694695358](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51694695358) completed successfully. Android native/instrumentation/API 21 jobs and the actual Cloud Run deployment were skipped; image smoke is not a production deployment.
- **PR #746:** closed as superseded. Its incremental UI/facade change was recreated directly from the merged mainline in PR #748 to avoid a squash-merge ancestry conflict.
- **PR #748 head `46655ea9e4e651426788aa2a04fc4888c7d4f1a3`:** exact-head Android, Cloud Run and Web workflows [51698275293](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51698275293), [51698275259](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51698275259), [51698275322](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51698275322) were queued at the latest check. No result is claimed yet.
- **PR #747 exact head `c370a84772bc72552890f57dc917c8019d03fe6d`:** Web/TypeScript run [51697312013](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51697312013) completed successfully. Android run [51697312004](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51697312004) remained `pending` at 07:59 WIB on 25 December; its jobs endpoint returned an empty list, so no Android job had started and there was no Gradle/build log to diagnose. The workflow still requires the lightweight `android-scope` runner for docs-only changes because it publishes required check contexts. This is runner scheduling/queue delay, not evidence of an Android build failure. Do not cancel/re-run solely to address queue delay.
- **PR #746 base/trigger boundary:** it targets `feat/unified-human-character-system` (PR #745 head), not `main`. The Android/Web workflows trigger pull requests targeting `main`; therefore no exact-head PR workflow run is expected while #746 remains stacked on that feature branch. Reconcile the base only after #745 merges, then require fresh exact-head CI for #746.
- **Production: HOLD.** Issue #110 remains the security/release blocker. Exact-head CI passes do not replace live authorization, multi-instance Upstash, CSRF/Origin, abuse/spend controls, production secret injection, or authenticated health evidence.

## Current acceptance priorities

- **#110 security:** PR #742 fixes the Firebase revocation-watermark read/modify/write race with an atomic Redis Lua operation and concurrent regression coverage. Real non-production two-instance Upstash continuity, cross-replica revocation/restart/key rotation, deployed secrets, tenant-negative tests, CSRF/Origin and edge/abuse/spend controls remain open.
- **#670 local AI:** retain one CPU-first llama.cpp JNI backend through `LocalLlmBackend`/`LocalLlmCoordinator`. Real GGUF inference, cancellation during decode, repeated unload/reload, OOM recovery, airplane-mode/no-network behavior, physical low-end API 21+ profiling and Studio-to-GameSpec-to-playtest integration remain open.
- **#382 prompt-to-playable:** source presence and prompt contracts do not prove a complete provider → verified artifact → engine import → build → playable game path. Provider quality comparison, target-specific artifact validation, bounded retry/cancel/recovery, cost ceilings and gameplay smoke remain open.
- **#445 GenQ provenance:** the 70-entry owner-provided archive was selectively assimilated into existing canonical owners; the later 61-file archive received design review only. PR #744 adds commit-level traceability. Complete current AI Studio push/file provenance and static-artifact license/security review remain open.
- **Character construction:** PR #745 consolidates public access through a facade while retaining existing implementation owners; it must not create a second drawing or humanoid runtime. PR #746 moves one UI consumer onto that facade and depends on #745.

## Historical mainline CI and package evidence — pre-#739/#740 main SHA `5fdebcd0`

Post-merge Web/TypeScript run [51677370860](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51677370860) completed successfully. The run passed Node 22/24/26, dependency review, unit tests, Firebase Firestore/Storage Emulator rules, type-check, lint, production web build, failover smoke, repository security scan, cross-platform static analysis, and CodeQL JavaScript/TypeScript. GitHub Pages deployment [51677368725](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51677368725) and Gradle dependency submission [51677369209](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51677369209) passed.

Android workflow [51677370958](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51677370958) passed at workflow level, but only `android-scope` ran; native build, API 36 instrumentation and API 21 compatibility child jobs were path-skipped because PR #738 changed documentation only. Do not report those skipped jobs as passing.

| Workflow | Run | Result | Important boundary |
|---|---:|---|---|
| Web & TypeScript | [51677370860](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51677370860) | **PASS** | Node 22/24/26, tests, Firebase Emulator rules, type-check, lint, production build and CodeQL JS/TS passed. |
| Android CI | [51677370958](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51677370958) | Workflow **PASS** | Native build, instrumentation and API 21 child jobs were skipped on this docs-only merge. |
| GitHub Pages | [51677368725](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51677368725) | **PASS** | Pages deployment completed successfully. |
| Gradle dependency submission | [51677369209](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51677369209) | **PASS** | Dependency submission completed successfully. |

Separate code-level evidence: PR #717 exact-head Android run [51664375411](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51664375411) passed native CMake/NDK build, JVM tests, debug/release APK assembly, API 36 GLES3 instrumentation and API 21 debug/release install/launch. This PR-head evidence is distinct from the docs-only post-merge Android workflow above.

## Latest post-merge audit — 25 December 2026

- PR #739 merged as `bfafb080fa0962cc81120e9b4d094f7405fd0318`; it replaces the 1.4 MB duplicate DUNIAKU HTML with a compatibility redirect to the optimized canonical artifact. Exact-head workflows: Web [51678468985](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51678468985), Android [51678468962](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51678468962), Cloud Run [51678468993](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51678468993) — all workflow conclusions success. Scope-specific Android child jobs may be skipped.
- PR #740 merged as `fc9897d5656d7dde9a8c0d0c55b70f5b7db9cbcb`; it refreshes README, roadmap/status, Actions history and offline-first local AI evidence. Exact-head Web [51678830179](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51678830179) and Android [51678830246](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51678830246) workflows completed successfully. Android native/API 21 child jobs were skipped for docs-only scope.
- The latest main commit has no push workflow run returned by the connected workflow lookup at this checkpoint; the Vercel status is pending. Do not transfer PR-head CI conclusions to the merge SHA.
- GenQ integration is **partial and already present**: see `docs/ai/GAME_PROMPT_WORKFLOW_OPERATING_MODEL.md` for the 70-entry owner-provided archive review and selective assimilation into canonical knowledge retrieval and approved local-learning owners. The later 61-file `GenQ-main-next.zip` received design review only; its procedural worker is not evidence of neural inference. Third-party code, dependencies, weights and assets retain separate licensing/provenance requirements.
- Issue #445 received two continuation comments correcting its baseline and GenQ provenance. Its full file-by-file audit remains open.

## Current issue and release disposition

- **#110 — SECURITY / RELEASE BLOCKER.** Production identity and authorization, cross-tenant negative tests, abuse/rate/billing controls, CSRF/edge behavior, multi-instance OAuth/Redis lifecycle, real secret/runtime injection and authenticated production health still require issue-level evidence. A CI pass or Redis PING is not proof of deployed multi-instance security.
- **#670 — LOCAL AI ACCEPTANCE OPEN.** PRs #672/#673 provide model storage/import and resumable download foundations; PR #717 adds the single CPU-first llama.cpp JNI backend behind the existing `LocalLlmBackend`/`LocalLlmCoordinator`. Exact-head Android CI [51664375411](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51664375411) passed native build, JVM tests, debug/release APK assembly, API 36 GLES3 instrumentation and API 21 debug/release install/launch. The smoke test validates JNI library/session lifecycle, not real GGUF model load or generation. Remaining acceptance: real GGUF inference, cancellation during decode, repeated load/unload and resource release, corruption/OOM fallback, airplane-mode/no-network generation, Studio-to-GameSpec/asset/playtest integration, and physical API 21+ low-end device RAM/thermal/token-speed profiling. Do not add another runtime or model registry.
- **#382 — PROMPT/GENERATION ACCEPTANCE OPEN.** Provider-backed task routing, GenQ creative variation and modality work have advanced through subsequent merged PRs. Reconcile the full production DAG, provider artifact verification, real credential-backed model comparisons, cancellation/failure recovery, playable output and visual-quality criteria against current main before marking complete.
- **#445 — AI STUDIO PROVENANCE AUDIT OPEN.** The 25 December continuation comment records that direct Google AI Studio workspace push/history records were not available; file-by-file provenance remains partial. Its previous 20 December/174-commit review is stale. Reconcile all mainline commits since its recorded baseline, including the recent GenQ integrations and exact file ownership/license boundaries. This checkpoint is not a claim that the entire delta received a file-by-file security review.
- **#106, #113, #114, #121, #134, #183, #265, #328 and #353** remain open under their own acceptance criteria. Their descriptions contain older SHAs and historical states; update each only after mapping criteria to current code/tests, not by copying old status text.
- **Branch inventory: 731 across eight pages.** It includes many historical, feature, audit and backup branches. No branch count is treated as a stale-branch count; no branch is safe to delete until reachability, unique commits, PR references, backup intent and diff impact are reviewed.

## Consolidation and documentation ownership

- `main` is the only canonical integration baseline. Do not mass-merge stale branches or copy entire GenQ/reference repositories.
- Preserve one canonical compiler, typed IR, MBIN2 VM, runtime, asset registry, provider router, production DAG and orchestration owner. Extend existing owners and retain compatibility facades only where contracts require them.
- The focused recent refactor series (#677 and subsequent shared-helper/catalog/seed/clamp changes) is merged. This does not establish that every semantic duplicate constructor, variable, document or asset in the repository has been exhaustively identified.
- `ROADMAP_AND_STATUS.md` owns live status; `MASTER_PRODUCT_ROADMAP.md` owns durable product direction; `GITHUB_ACTIONS_HISTORY_AND_POLICY.md` owns workflow history/evidence; `docs/README.md` owns documentation navigation; Wiki pages explain and link but do not redefine status or contracts.
- Keep dated audit reports as historical evidence. Do not append competing live dashboards or copy stale inventories into the Wiki.

## Release disposition

**PRODUCTION: HOLD.** Mainline Web/TypeScript CI, Firebase Emulator rules, CodeQL JS/TS, Pages and Gradle dependency submission passed at the recorded SHA. The post-merge Android child jobs were skipped because the merge was documentation-only; PR #717 has separate exact-head Android/API 21 pass evidence. Live Cloud Run deployment and production identity/security acceptance remain unproven, especially #110. No production-ready claim is supported.

---

# Live repository status — 23 December 2026 (post-PR #651, #663, #666, #669 and #672)

**Canonical repository:** `bowoheru37-crypto/MungilEngine`  
**Canonical main:** `acfc2cff7aca54537d4582b5f8b22603196e6bc5`  
**Authority:** this is the live PR/issue/CI/release dashboard. `MASTER_PRODUCT_ROADMAP.md` owns durable product direction and acceptance sequencing. All sections below this current checkpoint are historical evidence and must not override it.

## Documentation synchronization — 23 December 2026

- Exact-main Web/TypeScript and configured CodeQL passed on `d0ddb2f1917c8e7c0110f0e80d032415aab118c2` (run `51219883826`). Android scope passed; Android build/instrumentation/API21 were skipped because the change was documentation-only (run `51219883823`).
- `docs/GITHUB_ACTIONS_HISTORY_AND_POLICY.md` was then updated in `acfc2cff7aca54537d4582b5f8b22603196e6bc5` with this evidence and the remaining PR blockers.
- Current PR inventory remains #649 and #650. Both have `@dependabot rebase` requests posted; no new head SHA or rerun evidence is available yet.

## Current GitHub inventory

- **Open PRs: 2** — #649, #650. Both are dependency updates and remain open because exact-head Android CI exposed compatibility blockers; neither is approved for merge.
- **Merged in this continuation:** #651 (GitHub Actions dependency updates), #663 (verified provider scenes and 3D environment preview), #666 (OpenAI text provider), #669 (LM Studio model management and playable blueprint launch), #672 (private GGUF model-store / SAF import foundation).
- **Previously merged and retained:** #653, #655, #657.
- **Closed without merge / superseded:** #637 and #658; the provider-scene/environment work is represented by merged PR #663. Do not count #637 or #658 as merged.
- **Open issues: 13** — #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #445, #670.
- No remote branch deletion is recorded in this checkpoint. Branch pruning still requires a fresh full inventory and the safeguards in `REPOSITORY_MAINTENANCE.md`.

## Mainline and merged PR evidence

- **PR #651 — MERGED** as `a82ff2c59abe87a60c530a13c21d0a223a59cc15`: updates GitHub Actions major versions (`setup-java`, `upload-artifact`, `setup-go`, Docker metadata and build/push actions). Exact-head Web Node 22/24/26, Dependency Review, configured CodeQL and portable-core conformance/fuzz/WASM/SDK checks passed. Android source/build/instrumentation/API21 jobs were correctly skipped for workflow-only scope; this is not Android source validation.
- **PR #663 — MERGED** as `08cbe61786f066abdeb3595a3f8e29b9e807283a`: verified provider scenes and dedicated 3D environment preview.
- **PR #666 — MERGED** as `b0e9d82d35fc4e5d4f686a3a0bf9b1d819e4d091`: OpenAI text provider integration.
- **PR #669 — MERGED** as `256fd882c4dea36486f38e5c1202d64c52caf552`: LM Studio native model lifecycle UI and validated planner-to-playable-blueprint path. The PR documents live LM Studio/Ollama and physical-device acceptance as outstanding; the merge itself is not proof of those runtime tests.
- **PR #672 — MERGED** as `30a15c54dae173a1f9aaa2dafaeedee965e4e186`: private GGUF model-store and Storage Access Framework import foundation. This does not establish a completed on-device llama.cpp inference runtime; issue #670 remains open.

## Remaining PR blockers

### PR #649 — Gradle / Android dependency group

**State: OPEN / NOT MERGE-READY.** Exact-head Android CI failed at `:app:checkDebugAarMetadata`: `androidx.navigation:navigation-compose-android:2.10.2` requires compileSdk 37 or later, while the current project compiles against Android 36. Web Node 22/24/26, Dependency Review, CodeQL, Android scope and Gradle dependency submission passed. This is a concrete SDK/toolchain mismatch. Resolve through issue #353's coordinated toolchain plan and rerun the full Android/API 21/instrumentation matrix. Do not raise minSdk to fix it.

### PR #650 — Firebase BOM 35.3.0

**State: OPEN / NOT MERGE-READY.** Exact-head Android CI failed manifest merge because Firebase App Check Debug 20.1.1 declares minSdk 24, while MungilEngine's supported minimum remains API 21. Web and configured security checks passed, but Android build and instrumentation failed. Do not use `tools:overrideLibrary` or raise minSdk; select a Firebase dependency set that preserves API 21 and rerun exact-head Android validation.

Both blockers and their evidence were posted to PR #649, PR #650 and issue #353. Keep these PRs open until a compatible dependency/toolchain update is validated; do not force-merge.

## Latest main CI checkpoint

Canonical main: `d0ddb2f1917c8e7c0110f0e80d032415aab118c2`.

| Workflow | Run | Result / evidence |
|---|---:|---|
| Mungil Web & TypeScript CI | [51219883826](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51219883826) | **PASS** — Node 22/24/26, Dependency Review, CodeQL C/C++, Python, JavaScript/TypeScript and Actions all passed. |
| MUNGIL Android CI | [51219883823](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51219883823) | Android scope passed; Android build, instrumentation and API 21 compatibility jobs were **SKIPPED** because this checkpoint changes documentation only. This is not fresh Android runtime evidence. |

The earlier runs `51219789696` and `51219789760` were cancelled when the subsequent main commit superseded them. The latest exact-main Web/security matrix is green; Android source validation remains unchanged and must be run on an Android-source commit or explicit workflow dispatch. Do not describe skipped Android jobs as passing.

## Open issue and workstream status

- **#110 — RELEASE BLOCKER:** production secrets/runtime injection, authenticated health, multi-instance OAuth lifecycle, cross-tenant negative authorization, CSRF/edge controls, distributed quotas, Firebase production rules/bucket and real-account acceptance remain.
- **#670 — OFFLINE LOCAL AI:** merged #672 supplies private GGUF storage/import foundation; on-device llama.cpp runtime, model lifecycle, low-memory execution, offline generation and physical-device tests remain.
- **#353 — TOOLCHAIN COORDINATION:** #649/#650 blockers are now documented; keep compileSdk/toolchain planning separate from the API 21 minimum runtime contract.
- **#183 — LM STUDIO PARITY:** SDK/Zod retirement is complete; dependency-free capability matrix and live interoperability evidence remain.
- **#328 — ASSET I/O:** project-scoped dependency closure, arbitrary scene-node asset references, durable offline bytes, native filesystem adapters and full scene/map/level round-trip remain.
- **#113/#114/#121/#265:** canonical engine contract/replay parity, typed Mungil language and deterministic IR, MCP Streamable HTTP conformance, and cross-target/API21 proof remain partial.
- **#382:** production-grade prompt generation and end-to-end quality gates remain open; provider-backed runtime evidence and human quality review are not implied by merged provider wiring.
- **#445:** Google AI Studio push/history provenance remains a partial audit; no unverified static artifact or branch is to be deleted.
- **#106/#134:** quality governance and safe cross-engine project/optical-media analysis remain open.
- **#121:** MCP compatibility remains open.
- **#113/#114/#265:** maintain existing canonical subsystem owners; do not introduce duplicate runtime, parser, registry or orchestrator implementations.

## Documentation audit commit and latest CI

- The live status dashboard was reconciled in commit `d60a92f948f8130148495454f4a809146965b7ca`.
- The canonical GitHub Actions history was updated in commit `2087c6fbade4d97ad104720d477a60eca74a080a`.
- These documentation-only commits triggered fresh mainline workflows:
  - [Web & TypeScript CI run 51219789696](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51219789696): in progress at last poll; Dependency Review passed, remaining Node/CodeQL jobs were running or queued.
  - [Android CI run 51219789760](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51219789760): pending at last poll, no jobs assigned yet.
- These runs are not yet green. Recheck their final conclusions after they complete; do not infer success from queued/pending state.

## Release disposition

**PRODUCTION: HOLD.** A clean PR inventory is not the same as completed product acceptance. Remaining blockers include #110 security/production operations, the #649/#650 Android dependency compatibility work, exact-head Android evidence for merged Android changes, live LM Studio/Ollama tests, on-device GGUF/llama.cpp inference and physical API 21+ profiling, cross-device recovery, asset dependency closure, and human/provider-backed generator quality validation. Do not release until each affected acceptance gate has reproducible evidence.


---

# Live repository status — 23 December 2026 (post-PR #655)

**Canonical repository:** `bowoheru37-crypto/MungilEngine`
**Canonical main:** `193cda000ea70bcb4d50075fa8010f56d9c5ea7b` (PR #655 squash merge)
**Status source policy:** this file is the live PR/issue/CI/release dashboard. `MASTER_PRODUCT_ROADMAP.md` owns durable direction and acceptance sequencing; historical sections below are provenance only and must not override this checkpoint.

## Current GitHub inventory at this checkpoint

- **Open PRs: 6** — #637, #649, #650, #651, #654, #656.
- **Open issues: 12** — #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #445.
- Remote branches previously fully enumerated: 650 before the #655 and #656 work branches were created. No branch has been deleted in this continuation; refresh full pagination before performing cleanup. Retain branches tied to open PRs, recovery and historical provenance until classified.

## Merged work and exact mainline

- **PR #653 — MERGED** as `059279c828067846cc1d6b27f28dd4aedb71cf93`: reconciled the InstaPlay-style web roadmap, prompt smoke gate and remaining cloud/security acceptance.
- **PR #655 — MERGED** as `193cda000ea70bcb4d50075fa8010f56d9c5ea7b`: reconciled Bun 1.4.5 lockfile with package overrides; removed stale retired LM Studio/Zod lock records without adding Zod; introduced validated atomic restore for project-scoped gameplay asset bindings from the existing Vault; connected the canonical project importer to the My Games Library UI.
- Exact PR #655 Web CI passed Node 22/24/26, TypeScript, configured CodeQL and Dependency Review. Android scope passed; full Android compile/instrumentation/API21 jobs were skipped because its source changes were web/asset-library scope. Cloud Run image build/smoke passed; deployment was skipped because deploy configuration was unavailable.
- Local PR #655 verification: Bun 1.4.5 frozen install, lint, full suite (1,036 passed / 0 failed / 6 skipped), build and no-Zod verification passed. Firebase emulator tests could not run because Java was unavailable in the isolated workspace; production secrets, Firebase deployment and cross-device restore were not verified.

## Current PR disposition

- **PR #656 — OPEN / RECONCILED CANDIDATE**; head `c942e9d0d2fc1caae864de9effb0820cf1e73f81`, base `193cda000ea70bcb4d50075fa8010f56d9c5ea7b`. This is the new provider/GLB reconciliation branch rebased onto current main; it preserves the original #637 branch without force-pushing. Local exact-tree checks: 47 focused tests passed; full suite 1,048 tests (1,042 passed, 0 failed, 6 skipped); production build passed; no-Zod verification passed (660 package manifests); diff check passed. Exact-head Web, Android and Cloud Run CI were still running at the checkpoint; Dependency Review had passed. Do not merge until all required jobs finish green and the review confirms no conflicts.
- **PR #637 — OPEN / SUPERSEDED CANDIDATE**; original branch was not rewritten. A comment links PR #656. Keep it open until #656 exact-head checks/review are complete, then close #637 as superseded rather than merging duplicate work.
- **PR #654 — OPEN / STALE BASE / NOT MERGEABLE**. It is a prior documentation audit based on `059279c...` and has not been refreshed after PR #655. Do not merge; this checkpoint PR replaces it.
- **PRs #649, #650, #651 — OPEN / STALE BASE / NOT MERGEABLE** against prior base `b5c2a64...`. Rebase and re-run exact-head CI plus dependency/toolchain compatibility review before any merge. In particular, do not merge Android BOM or major GitHub Actions updates solely on Dependabot metadata; issue #353 remains a coordinated Android toolchain gate.

## Current main CI and deployment signals

Post-merge push workflows for main `193cda0...`:
- Web Node 22, Node 24 and Node 26: **passed**.
- Dependency Review: **passed**.
- CodeQL Actions, Python and C/C++: **passed**.
- CodeQL JavaScript/TypeScript: **in progress** at last inspection; do not mark the aggregate complete until the run ends.
- Android CI: **passed**.
- Cloud Run image build/smoke: **passed**; actual deployment **skipped** for missing deployment configuration.
- Vercel status check: **success** for its deployment check. This is not authenticated app health or production security acceptance.

PR #656 exact-head at last inspection:
- Dependency Review: **passed**.
- Web Node 22/24/26 and configured CodeQL analyzers: **in progress**.
- Android scope: **passed**; Android build and instrumentation: **in progress**.
- Cloud Run image build/smoke: **in progress**; actual deployment/configuration remains environment-dependent.
Refresh these run statuses from GitHub before merging or release decisions.

## Website app / project library acceptance

- PRs #642–#648 and #655 are merged: distinct Explore/Create/Play/My Games surfaces; verified built-in Explore experiences; lazy Firebase/account settings; owner-scoped Firestore project metadata and private archive rules; resumable content-addressed archive transport; My Games backup/restore; project schema v7.2 gameplay asset bindings; and validated import/restore via the existing AssetRegistry/Vault.
- **Still open:** production Firebase rules and Storage bucket deployment/verification; real-account cross-device restore; quota/billing/CORS and asset conflict acceptance; durable offline bytes across reload/restart; arbitrary scene-node/procedural-graph assets are not yet project-scoped (AssetRegistry remains a user-wide Vault).
- Explore remains limited to verified built-in games. A public creator catalog, creator profiles, ratings, play counts, moderation and public publishing are not implemented/accepted; do not fabricate records.

## Generator / prompt-to-playable acceptance

- Main contains the deterministic 30-fixed-step smoke gate for supported 2D/2.5D prompt builds. It proves bounded headless simulation progress and finite state, not external media-byte fidelity, rendering quality or arbitrary 3D blueprint gameplay.
- PR #656 reconciles optional online scene image generation, bounded 2–4 candidate comparison, byte/hash verification, pairwise diversity diagnostics and semantic environment GLB export using the canonical scene exporter.
- **Still open:** live provider credentials/model acceptance; human art-direction and visual quality review; multi-view identity/anatomy/clothing/lighting review; textures/photoreal environment acceptance; GLB geometry integration with collision/navigation/grounding/resource interactions/gameplay.
- Physical low-end-device profiling (including Itel A70) is still required. CI instrumentation or API 21 emulator checks do not certify physical performance.

## Security / core engine / asset I/O blockers

- **#110 remains the production release blocker.** Existing async OAuth store, Upstash adapter and fail-closed configuration remain; however production secret/runtime injection, authenticated health, multi-instance OAuth/revocation, tenant authorization negatives, CSRF/edge controls, distributed provider quotas and deployed Firebase policy remain unverified. Do not bypass the Vercel security checkpoint or weaken auth/edge controls.
- **#328 remains OPEN / PARTIAL.** PR #655 adds validated My Games restore/import but does not finish production remote asset transfer, cross-session offline bytes, arbitrary project-scoped asset graph links, format fidelity or native desktop/Android filesystem adapters.
- **#113/#114/#265/#121 remain OPEN / PARTIAL.** Canonical contract/replay parity, typed Mungil source/IR/MBIN2/WASM/C99/Kotlin parity and host-resource proofs, physical API21 performance, and official MCP Streamable HTTP conformance remain unaccepted.
- **#183:** the retired LM Studio SDK/Zod dependency path is removed; remaining dependency-free capability parity is a separate product decision and live integration test.
- **#445:** Google AI Studio synchronization audit remains partial; full file-by-file review and provenance/adoption classification are not complete.

## Release disposition

**PRODUCTION: HOLD.** CI green, a Vercel deployment check, or a Cloud Run image smoke test does not prove authenticated production readiness, real-account cloud recovery, live provider acceptance, full runtime geometry integration or physical-device performance. Keep deployment/release blocked until the respective issue acceptance evidence is attached.

---

# Live repository status — 23 December 2026

## Current verified checkpoint

**Canonical repository:** bowoheru37-crypto/MungilEngine
**Canonical main:** aee04dd4b586c34c4dea9cf066b93c70722754f0

This checkpoint supersedes older point-in-time status statements below where they conflict. Historical entries remain as audit evidence and are not the current PR inventory.

### Merged web and cloud foundation

- **PR #642 — MERGED as 6ba800a25521f39b0c604a6fd6d50542254496f9:** Create/Explore/Play/My Games navigation, verified built-in 2D and 3D Explore experiences, and stable workspace deep links. Explore does not invent creators, ratings or play counts.
- **PR #643 — MERGED as c8de2dcea6937803080130a3fb5a415620c726e2:** defer Firebase bootstrap and lazy-load account/API-key settings on demand.
- **PR #646 — MERGED as 3b716fef90b369923507b001352650123b86a345:** owner-scoped Firestore project metadata and Storage archive/asset rules, verified-account constraints, bounded immutable archive objects and emulator tests.
- **PR #647 — MERGED as b5c2a64d160f930feed4ea0faf83e50e69a244e1:** resumable content-addressed private project archive transport, SHA-256 verification, owner-scoped list/get/download and optimistic revision checks.
- **PR #648 — MERGED as 9a5bedb4db732631e94621588b1789492bbaf624:** My Games private backup/restore UI, project schema v7.2 gameplay asset bindings, atomic runtime binding restore and shared local project-index persistence.

### Current prompt-to-playable work

- **PR #652 — MERGED as aee04dd4b586c34c4dea9cf066b93c70722754f0:** add a deterministic 30-fixed-step gameplay smoke test to the existing 2D/2.5D PromptPlayable factory. It validates runtime boot, fixed-step progress, finite player/entity state, bounded pools, movement/dash response and source-world immutability before launch.
- This is headless simulation evidence only. It does not verify generated/imported media bytes, screenshot/render quality, external asset generation, or arbitrary 3D blueprint gameplay rules.
- Local validation on the current worktree: TypeScript passed; 1,036 tests total, 1,030 passed, 0 failed, 6 skipped; production build passed; git diff check passed.
- Local Node is 25.9.0, outside the supported Node 22/24/26 matrix; GitHub CI on all three supported Node versions passed. CodeQL C/C++, Actions, Python and JavaScript/TypeScript plus Dependency Review passed. Cloud Run image build/smoke passed. Android jobs were skipped because this PR had no Android scope; Cloud Run deployment and the missing-config report were skipped because deployment configuration was not available.
- Existing build warnings remain: WABT browser fs externalization and large worker/vendor chunks. No warning was silently suppressed.

### Remaining release boundaries

- My Games backup/restore code is merged, but production Firebase rules have not been deployed, the production Storage bucket has not been verified, and real-account/cross-device restore, quota/billing/CORS, asset-conflict and offline-recovery acceptance remain outstanding.
- AssetRegistry remains a user-wide Vault. Project documents persist current gameplay slot bindings, but arbitrary scene-node/procedural graph asset references are not yet project-scoped; archives include the full Vault.
- Explore uses only verified built-in games until a real public catalog, creator ownership, moderation and publication lifecycle exist.
- Production disposition remains **HOLD** under issue #110. No Vercel deployment, production Firebase rules deployment or cloud cross-device success is claimed by this checkpoint.

---

# Live repository status — 21 December 2026

## Current verified checkpoint

**Canonical `main`:** PR #568 merged as `42b77f84247a45bbdacb8373dcbb70f6da1dc6a5`, after PR #569 merged as `6d6e3440ee7da1e0418170b9945118d44ef5aa5c`.

This checkpoint supersedes older point-in-time status statements below where they conflict. Historical entries remain as audit evidence and are not the current PR inventory.

- **PR #567 — MERGED as `0110b6f01d8c6ec8b7dca0a3f790f979d03152e4`:** adds the Go/cgo adapter over the existing Native C ABI v1. Python, LuaJIT and Go adapters remain World/Entity ABI bindings; they do not compile `.mg` or execute MBIN2 modules.
- **PR #568 — MERGED as `42b77f84247a45bbdacb8373dcbb70f6da1dc6a5`:** validates the native ABI version and advertised maximum serialized size, stores that bound per Go World, enforces it during serialization and deserialization, and adds regression coverage for invalid metadata and oversized input. Exact-head Portable Core (Go, Python, LuaJIT, GCC, Clang, WASM, fuzz and conformance), Web/TypeScript Node 22/24/26, configured CodeQL, Android build, GLES3 API 36 instrumentation and API 21 compatibility checks passed.
- **PR #569 — MERGED as `6d6e3440ee7da1e0418170b9945118d44ef5aa5c`:** aligns Gradle Wrapper, Android CI and dependency submission at Gradle 9.9.4 with the official distribution checksum pinned. Post-merge main Web/TypeScript, Android and Gradle Dependency Submission workflows passed. Android evidence includes JVM tests, debug and optimized release APK builds, GLES3 API 36 instrumentation, and API 21 APK install/launch compatibility checks.
- **Dependency Review limitation:** the PR #568 exact-head job completed successfully but logged `No snapshots were found for the head SHA`. Treat this as inconclusive, not a clean dependency inventory. The PR changes no dependency manifest or lockfile relative to main.
- **Netty dependency investigation:** the merged-main `netty-dependency-audit` artifact found no `io.netty` dependency path in app `debugRuntimeClasspath`, app `releaseRuntimeClasspath`, root build/plugin classpath or app build/plugin classpath. This does not reconcile GitHub's earlier dependency-snapshot advisories or replace packaged APK/SBOM review. Do not suppress or exclude advisories.
- **Open PR inventory:** none at the time of this checkpoint.
- **Open issue inventory:** #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #386 and #445 (13 total). These remain open because their distinct acceptance criteria are not all met.
- **Issue #110 — OPEN / PARTIAL:** production security and authenticated runtime acceptance remain release blockers. **Release disposition: HOLD.**
- **Issue #114 — OPEN / PARTIAL:** Mungil Language type-system, deterministic semantics, host capability and cross-target parity work remains outstanding; Python/LuaJIT/Go ABI adapters are not module-invocation SDKs.
- **Issue #265 — OPEN / PARTIAL:** API 21 emulator install/launch checks passed in the merged Android workflow; physical low-end-device and ARMv7/ARM64 performance remain unverified.
- **Issue #328 — OPEN / PARTIAL:** authenticated resumable remote transfer, durable cross-session offline bytes, full scene/project round-trips, format fidelity and native Android/desktop file adapters remain outstanding.
- **Android configuration:** `app/build.gradle.kts` declares `minSdk = 21`. Emulator/API 21 compatibility is not physical Itel A70 certification.
- **Vercel readiness remains inconclusive:** a successful Vercel status/deployment build is not authenticated application readiness. Previously observed Vercel Security Checkpoint HTTP 429 responses stopped probes before application handlers; no bypass or protection weakening is authorized.

## Latest verified mainline changes

- **PR #538 — merged:** bounded BMP structural validation in the existing `src/engine/assetIntake.ts` owner. It checks declared size, DIB/pixel offsets, planes, supported bit depths/compression, masks/palette, row alignment and complete pixel-array bounds. Malformed/truncated regression cases were added.
- **PR #540 — merged:** extension-aware GIF intake structure validation for Graphic Control, Plain Text, Application and Comment extensions, including required terminators and reserved-bit checks.
- **PR #541 — merged as `648be448abc3ea0e5f05143fa78706dc7cf5e3e8`:** bounded GIF decoder now requires the trailer, terminated image-data sub-blocks, LZW end-of-information, exact decoded pixel count and valid top-level markers; it enforces the configured 120-frame ceiling and rejects frame 121.
- **PR #543/#544/#545 — merged:** enforce image descriptor dimension/pixel bounds before LZW allocation, strict GCE block size/terminator, aligned intake/decoder limits (4096 max dimension, 4,194,304 logical-screen and cumulative frame pixels, 120 frames), and in-canvas frame rectangles.
- **PR #546 — merged:** exposes per-frame delay/disposal metadata and rejects reserved GCE/descriptor flags and invalid LZW minimum code sizes.
- **PR #547 — merged:** the existing parser now supports bounded lazy frame decoding/compositing, disposal 2/3, reused RGBA canvas, reset/dispose, compressed/sub-block/snapshot ceilings and first-frame compatibility.
- **PR #548 — merged:** Asset Workshop renders GIF via the compositor and provides Play/Pause, Step, Restart, frame/delay/loop metadata, reduced-motion controls and cancellation/resource cleanup.
- **PR #550 — merged as `b22b9ef1bac71eeaf88de57b6f1b6643178e63f6`:** offline Asset Workshop queue entries are acknowledged selectively after successful persistence; unresolved in-memory bytes remain available for same-session retry, with reject-on-collision protection. localStorage queue remains metadata-only.
- **PR #551 — merged as `d0b4caac9c527095e42dd4250b89900592c03f0b`:** project ZIP import validates and commits exact archive asset bytes before applying the project document; read-back verification and rollback protect partial failures; identical re-imports are idempotent.
- **PR #552 — merged as `2021b5becd6d063112c625173840aebf1c906b69`:** default ZIP manifest timestamp derives from stable project revision timestamps; skipped-asset records are sorted before truncation; project validation preserves stored `createdAt`/`updatedAt` values.
- **PR #553 — merged as `75810e35ccf1a78add3bf43caf2d6abad784a46c`:** reconciles README, asset I/O roadmap and development history after PRs #550–#552; documentation-only.
- **PR #554 — merged as `70960069061252d82c74452ea774ba637ac3d5ec`:** adds validated binary WASM measurements (518/814/825 bytes) to the Mungil Language benchmark and reconciles README/roadmap checkpoint.
- **PR #555 — merged as `163a60817c97090854bcbb3c0e59902ba57c2d40`:** extends the existing C99 size-report pipeline to compile and execute host-native corpus binaries; records compiler identity/flags/size and validates optional native measurements in CI.
- **PR #556 — merged as `9e74c7b9515256d98b74bf0d43a2612b837d716b`:** reconciles README, roadmap and Mungil Language benchmark documentation with merged WASM/native C99 evidence and current Vercel checkpoint limitations.
- **PR #557 — merged as `7d93e9b93d4317516c36c0580545b3d05f34504e`:** hardens SVG sanitizer against nested multi-character reconstruction using bounded repeat-until-stable replacement; fails closed on non-convergence and adds a nested-script/event regression test.
- **PR #558 — merged as `5351187385f469e35809bf9f0237da0f57fedf1e`:** reconciles README/roadmap with the SVG sanitizer fix and records canonical Vercel deployment and HTTP Security Checkpoint evidence.
- **PR #559 — merged as `2fb8c2155ad8da7a55a54dd3eaf9ff3cc3f2930c`:** tightens credentialed CORS to emit only the exact origin matched from validated deployment configuration; keeps MCP non-credentialed; requires explicit development origins; adds `Origin: null` regression tests.
- PR #543–#552 exact-head Web Node 22/24/26, type-check/build, configured CodeQL analyzers, Dependency Review and applicable Cloud Run image build/start/health smoke checks passed. Android scope jobs passed, but native Android build/instrumentation/API 21 jobs were skipped because the changes did not touch Android sources. Actual Cloud Run deployment was skipped because deployment configuration was unavailable. No physical-device/API 21 or production deployment acceptance is claimed.

## Latest exact-main verification — 20 December 2026

**Canonical main:** `2fb8c2155ad8da7a55a54dd3eaf9ff3cc3f2930c`.

### Mungil Language, SVG and CORS security

- PR #554: validated WASM v1 baseline — 518/814/825 bytes; all modules passed `WebAssembly.validate`.
- PR #555: host-native C99 benchmark — 14,464 bytes per Linux x64 corpus executable using `cc` 15.2.0 and `-Os`; all three programs ran without traps. The binary includes a minimal runner and host runtime/startup.
- PR #557: bounded repeat-until-stable SVG sanitizer, fail-closed on non-convergence; nested script/event-handler regression. Exact-head JS/TS SARIF: zero findings.
- PR #559: credentialed CORS now emits only the matched trusted configuration origin, never the raw request header. MCP remains non-credentialed; local development origins must be explicitly listed in `BACKEND_ALLOWED_ORIGINS`. Exact-head JS/TS SARIF: zero findings.
- PR #559 exact-head Web Node 22/24/26, CodeQL C/C++, JavaScript/TypeScript, Actions and Python, and Dependency Review passed. Node 22 recorded 958 tests, 952 passed, 0 failed, 6 skipped; API token tests 2 passed.
- Cloud Run container build/start/HTTP health/frontend smoke passed; actual Cloud Run deployment skipped because configuration was unavailable.
- Android scope passed; Android build/API21/instrumentation skipped because no Android source changed.

### Canonical Vercel production

- Canonical project `mungil-engine`, production deployment `dpl_GBcsSi2SmML2UjR4N2qKw4MeHHFT` for main `2fb8c21`: **READY**.
- Vercel build completed; runtime-error aggregation for the selected 24-hour window returned no error clusters.
- Root, `/api/health` and `/api/health/ready` returned HTTP 429 with `x-vercel-mitigated: challenge`; the Security Checkpoint stopped requests before application handlers. No bypass or protection weakening was attempted. Deployment build is READY; application readiness remains **INCONCLUSIVE**.
- Issue #110 remains OPEN / PARTIAL and production release HOLD.

### Verification limits

- Post-merge main push run `50663432191` completed successfully; JavaScript/TypeScript SARIF reported 0 results (0 critical/high/medium/low/unknown), confirming the CORS findings are resolved on main.
- No authenticated production health, live two-instance OAuth/Redis, cross-tenant negative tests, physical Itel A70 profiling, ARMv7/ARM64 APK/AAB measurement or actual Cloud Run production deployment is claimed.
- Branch protection and repository rules were not changed.

## Asset I/O issue #328 — current status: OPEN / PARTIAL

**Remote binary transfer is blocked on missing infrastructure/security evidence, not on a missing client button.** Current repository inspection found the Firebase ID-token verifier and owner-scoped Firestore Rules for cloud saves/Provider Vault, but no checked-in Firebase Storage rules file, bucket/emulator configuration, Storage rules test suite, canonical server-side object-store adapter or resumable asset transfer endpoint. Provider Vault authentication does not grant Storage ownership. This gap is tracked here; no unauthenticated/arbitrary-bucket upload route is being added.

The canonical Asset Registry, intake, staging and preview owners remain authoritative. No second registry, parser, resolver or media runtime is warranted.

### Implemented with regression evidence

- Portable path/name validation, signature-based intake and bounded media dimensions/pixel/frame limits.
- Aggregate direct-file and multi-ZIP input/expanded-byte preflight, including conservative Android WebView limits and atomic staging.
- PNG complete chunk-stream/CRC/order validation and BMP structural/pixel-array bounds.
- GIF container/extension preflight, strict GCE/descriptor/LZW validation, aligned frame/pixel budgets, per-frame delay/disposal metadata, lazy compositing with disposal 2/3, reused canvas, frame stepping/playback and reduced-motion controls in Asset Workshop.
- Package-local glTF companion resolution and OBJ/MTL dependency checks in the existing staging/preview path.
- Offline queue metadata persistence/read-back/error reporting, selective acknowledgement and same-session retry to the canonical IndexedDB AssetRegistry. The `localStorage` fallback remains metadata-only; memory-retained bytes cannot be recovered after browser session termination when IndexedDB is unavailable. This is not cross-session offline byte durability or remote sync.
- Project ZIP import now persists the importer-verified archive asset bytes to the canonical AssetRegistry before applying the imported project document. It rechecks sanitized paths, category/MIME, size and CRC32, rejects conflicting paths, permits byte-identical idempotent re-import, reads bytes back for exact verification and rolls back newly written paths if verification or document persistence fails.
- Project ZIP export now uses a deterministic default manifest timestamp sourced from stable project revision fields, sorts skipped-asset records before the manifest cap and retains fixed ZIP entry timestamps/order. Project validation is read-only with respect to stored creation/revision timestamps.

### Still outstanding — do not mark complete

1. **Remote transfer — security blocker:** no Firebase Storage rules/bucket/emulator configuration, Storage rules tests, canonical server bucket adapter or asset transfer endpoint are checked in. Existing ID-token and owner-scoped Firestore rules do not authorize binary Storage access. Do not add endpoints until an approved bucket/rules/emulator contract and reviewed server adapter exist; then test owner/path isolation, short-lived authorization, quotas, checksums, idempotency, cancellation and resumable range integrity.
2. **Project/scene interchange:** deterministic ZIP defaults and exact-byte archive asset commit/rollback are implemented (#551/#552). Still needed: dependency-complete scene export, stable-ID/reference remapping, complete scene/map/level round trips, explicit fidelity/loss reports and project/runtime invariants.
3. **Offline sync:** same-session in-memory retry and selective queue reconciliation are implemented (#550). Still needed: durable cross-session byte storage when IndexedDB is unavailable, byte-level conflict policy, and authenticated cross-device sync. localStorage queue metadata is not asset durability.
4. **Format fidelity:** verified GLB/glTF extension coverage, OBJ/MTL material/texture preservation and a reviewed bounded FBX parser/preview boundary. Extension recognition is not preview/import support.
5. **Platforms:** native Android API 21/low-memory validation, native GIF preview/lifecycle parity and Windows/macOS/Linux filesystem adapters with atomic writes and lifecycle-aware cancellation.
6. **Acceptance:** physical low-end device profiling, memory/thermal/soak tests, native preview lifecycle, transfer/recovery/security tests and exact-head CI for each focused change.

## Ordered continuation

1. Establish the approved Firebase Storage bucket, least-privilege rules, emulator/rules tests and server-side adapter before implementing remote resumable transfer. Never expose storage credentials to browser or Android clients.
2. Complete scene dependency closure, stable-ID/reference remapping, project/scene round-trip and explicit loss reports; retain #551/#552 deterministic/exact-byte guarantees.
3. Complete durable offline bytes and conflict recovery beyond a single browser session; preserve the current selective acknowledgement and reject-on-conflict behavior.
4. Complete verified format-fidelity boundaries for GLB/glTF extensions, OBJ/MTL materials/textures and FBX.
5. Complete native Android API 21/desktop adapters and real low-memory/device acceptance including GIF preview lifecycle.
5. In parallel, resolve #353 Android toolchain, #110 security/release blocker, #113/#114 cross-target contracts and typed language, #121 MCP conformance, #183 dependency-free LM Studio REST/SSE parity, and #106 quality governance according to their issue acceptance criteria.

## Release and quality status

**Production readiness remains HOLD.** Issue #110 is OPEN / PARTIAL. Live shared Redis/multi-instance behavior, signed identity/session contract, tenant/project authorization negatives, CSRF/edge protection, provider billing controls, secret injection/TLS, Android cleartext policy and authenticated production smoke still require evidence. A container image smoke test is not a deployment; CI is not physical-device certification.

## Guardrails

- Android product minimum remains API 21.
- Preserve MBIN2 v2 and WASM Host ABI v1 unless an independently reviewed migration is approved.
- Extend existing canonical owners; do not create parallel parsers, registries, runtimes, resolvers, compilers or orchestrators.
- Do not claim native Android/desktop GIF parity, FBX, universal asset interchange, cross-target parity, zero-GC, sustained 60 FPS or production readiness without matching implementation, tests and measured evidence.
- Never commit credentials, tokens, private keys or secret values.


# Live repository status — 20 December 2026 (Asia/Jakarta, post-PR #520)

> **Canonical source baseline:** `main` at `b8f775a5e27ddbff11d79b83873a05678b3e3136`. This checkpoint supersedes earlier live-status text below it. Historical entries are retained for provenance and must not override this checkpoint.

## Newly verified mainline change

- **PR #520 — merged** as `b8f775a5e27ddbff11d79b83873a05678b3e3136`. Added deterministic Q8.8 `dot3q` and `dist3sq_q` Mungil Language intrinsics through the existing type checker, Typed IR, evaluator, constant folder, MBIN2 lowering, WAT/WASM backend, C99 backend and MCP capability resource. No new opcode, bytecode version, ABI, dependency or parallel math runtime was introduced.
- Exact-head Web Node 22/24/26, CodeQL JS/TS, Python, C/C++ and Actions, Dependency Review, Android CI scope and Cloud Run image/smoke workflows passed. Android JVM/instrumentation/API 21 jobs were skipped by path filters because no Android/Gradle files changed. Conditional production deployment was skipped; no production deployment or physical-device certification is claimed.
- The change is an incremental 3D fixed-point geometry slice, not completion of general vector/matrix types or full cross-target canonical fixture parity. Continue issue #114 and #113 acceptance work.

## Current open PR focus

- **PR #519 — Draft, aggregate Asset Workshop import budgets**, head `675d0a6dd9154a6b1f5712e3ef618bb1157af61f`, based on main before #520. Its four-file change extends the existing Asset Workshop and staging owners with selection preflight, Android WebView conservative limits, and one aggregate expanded-byte budget across direct files and ZIPs. It preserves atomic staging and existing registry/parser ownership.
- Exact-head Web, Android CI scope and Cloud Run image/smoke checks passed; the Web Dependency Review job failed because the action had no base dependency snapshot (0 base / 1 head) and enumerated the existing Android Gradle plugin dependency graph. The reported path is already present on main: AGP 9.1.1 → builder → `org.bouncycastle:bcprov-jdk18on:1.79`, with two Critical and two High advisories. This is a baseline/toolchain issue, not a dependency introduced by #519.
- **Do not merge #519 or bypass Dependency Review** until the existing Android toolchain dependency baseline is reconciled under #353. Rebase onto the post-#520 main and rerun exact-head checks after that work; preserve the current passing asset tests as evidence, not as a substitute for CI acceptance.

## Next ordered work

1. Resolve the Android Gradle/CodeQL/dependency-review toolchain baseline under #353 without suppressing advisories or weakening CodeQL.
2. Rebase and revalidate #519; merge only after all required exact-head gates pass.
3. Continue #328 from the existing asset owners: resumable authenticated transfer, atomic project round trips, explicit fidelity/loss reports, offline conflict handling, platform adapters, and verified FBX preview/parser strategy. Format recognition is not format support.
4. Continue #113/#114 with seeded golden fixtures and identical success/error semantics across TypeScript, Kotlin, C99 and WASM while preserving MBIN2 v2 and WASM Host ABI v1.
5. Keep production release **HOLD** under #110 until live shared Redis, multi-instance OAuth/Provider Vault durability, tenant/project authorization negatives, CSRF/edge protections, provider billing limits and authenticated production readiness are evidenced.

## Guardrails

- Keep Android API 21 as the product compatibility target; CI skips and dependency-resolution failures are not device certification.
- Do not claim sustained 60 FPS, universal zero-GC, full asset interchange, full four-target parity or production security without direct measurements and acceptance evidence.
- Extend existing canonical owners only. Do not add parallel compiler, VM, parser, registry, asset resolver, runtime or AI orchestrator.
- No production secrets, deployment changes, PR merges or branch cleanup are authorized by this status update.

---

# Live repository status — 20 December 2026 (Asia/Jakarta)

> **Canonical source baseline:** `main` at `65cc214d03b8960c688debf9fdd0da14c26a1e0e` (PRs #515–#517 merged). This refresh records GitHub state and exact-head workflow evidence observed on 20 December 2026; queued, in-progress and skipped jobs are not passes. Post-merge main CI for #517 was still queued/in progress at this checkpoint.

## Current pull requests

- **#330 — Draft, divergent ecosystem/zero-GC integration workspace.** Keep as an extraction/reference workspace. It is not a safe bulk-merge candidate; reconcile unique deltas against current canonical owners and preserve it until the remaining delta is resolved.
- **#509 — Draft, Android MIME-aware export and pending-buffer cleanup.** Exact head `59fd61aaa61a41a2ef2e5b2d806e5cd75fb8c212`: Web CI passed. Android JVM/build and instrumentation both failed before the feature assertions because Gradle could not resolve `com.google.firebase:firebase-appcheck-recaptcha:18.0.0`; API 21 compatibility was skipped. The failure is dependency resolution, not a demonstrated MIME contract regression. Revalidate after #510 is integrated or this branch is rebased.
- **#510 — Draft, Android API 21 Firebase dependency correction.** Exact head `a6decbd7f8a35b488659301a523abedb8d098e64`: Web CI passed; Android scope, JVM/build, instrumentation and API 21 compatibility jobs all passed. This establishes CI evidence for this PR head, not physical-device certification or live Firebase App Check / Gemini provider behavior. Keep Draft until those runtime/provider checks and review are complete.
- **#511 — Ready for review, Ollama SSRF and redirect hardening.** Exact head `7aa291c92f3a8a83f93337fce1e0f6c11988e271`: Web/TypeScript, Android and Cloud Run backup workflows passed. Merge remains gated on security review and deployment-level DNS/egress protections against DNS rebinding and private-address resolution.
- **#513 — Draft, aggregate Asset Workshop memory limits.** Exact head `02504e7c927a51ce5df86459de6ab81109ce7ccf` includes Android WebView preflight, aggregate ZIP expansion accounting and the asset I/O contract update. Web Node 22/24/26, CodeQL language sub-scans, Dependency Review and Cloud Run image smoke all passed. Android build, instrumentation and API 21 compatibility were skipped by path filters; no physical WebView or API 21 device acceptance is claimed.
- **#512 — Draft, MBIN2 terminal-HALT and bounded verifier hardening.** Exact head `b6944694196b0ad5344c95f0be3b0cb1b220eb49`: Web Node 22/24/26, CodeQL language sub-scans, Dependency Review and Cloud Run image smoke passed. Android JVM unit-test and instrumentation jobs both failed before Kotlin/app assertions because Gradle could not resolve `com.google.firebase:firebase-appcheck-recaptcha:18.0.0`; the emulator initially reported offline but booted before Gradle hit the same dependency failure. API 21 compatibility was skipped. Keep Draft; Android parity is not yet verified.
- **#515 — Merged to main** as `11d0ba3be83bfd8b3d8e4400d7d9cf136da98c99`. Exact PR-head Web, Android and Cloud Run workflows passed. The image-provider response lifecycle now clears the original AbortController timeout and external abort listener when the response body is consumed; focused tests pass 21/21.
- **#516 — Merged to main** as `71e050097ff38bc6ad84b79a0e88a65fdfba756b`. Exact PR-head Web, Android and Cloud Run workflows passed. Vite no longer externalizes WABT's Node-only `fs` branch into the browser worker; the browser shim fails closed if reached. Local lint/build passed, focused WAT/WASM, Mungil Language, MBIN2, C99 and procedural-kernel tests passed 51/51, and a Chromium Worker smoke test compiled WAT into a 51-byte WASM module with the expected `answer` export. No bytecode or WASM ABI changed.
- **#517 — Merged to main** as `65cc214d03b8960c688debf9fdd0da14c26a1e0e`. Exact PR-head Web Node 22/24/26, CodeQL JS/TS, C/C++, Python and Actions, Dependency Review, Android CI and Cloud Run image/smoke checks passed. The fix moves the Workbox build path to `glob@14.0.9` via a temporary root override, resolving four moderate development-tooling advisories in the old `workbox-build -> glob -> minimatch` path. Bun 1.4.5 frozen install and full/prod audits passed locally; PWA build and service-worker generation passed; full 112-file Web test inventory: 920 total, 914 passed, 6 skipped, 0 failed. Conditional Cloud Run deployment was skipped because deployment configuration is not present; this PR does not claim production deployment or zero organization-wide vulnerabilities. Web CI now executes `bun audit` after `bun ci`.

## Open issues and current blockers

The priority issues remain open: #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #386 and #445.

- **#110 — P0 production security / release HOLD.** Live shared Redis use, independent-instance OAuth and Provider Vault persistence/revocation, complete user/tenant/project ownership checks, edge protection, provider billing limits, CSRF and authenticated production smoke tests remain to be evidenced.
- **#106 — quality governance and Provider Vault migration/authorization.** Keep open until migration, read-back, authorization and rollout acceptance are evidenced.
- **#113 — canonical contracts.** TypeScript v1/v1.1 schemas and relational checks exist. Full Kotlin/C99/WASM fixture parity, identical invalid-input/error outcomes, atomic round trips and deterministic replay remain incomplete. C99 MNG1 v2 fixtures are not a substitute for the full canonical domain-envelope corpus.
- **#114 — typed Mungil language/compiler.** Preserve MBIN2 v2 and WASM Host ABI v1. PR #512 is a narrow verifier hardening slice, not completion of the typed language or cross-target ABI parity.
- **#183 — dependency-free LM Studio REST/SSE capability parity.** The LM Studio SDK/Zod dependency path was removed from main; this does not complete REST/SSE replacement parity.
- **#265 — Android API 21 and low-end platform acceptance.** Main declares `minSdk = 21`. PR #509's current Android build and instrumentation failures are confirmed as dependency-resolution failures for the unavailable reCAPTCHA artifact. PR #510's exact head passes Android JVM/build, instrumentation and API 21 compatibility CI, but it is not yet merged and live Firebase App Check / Gemini provider behavior is not certified. Physical Itel A70 performance, thermal and long-session measurements remain unverified.
- **#328 — cross-platform asset I/O.** Browser-side intake/preview/export increments exist; remote resumable transfer, atomic project round trips, full format conformance, offline conflict handling, native adapters and low-memory device acceptance remain open.

## Security and deployment disposition

**Release remains HOLD.** Passing source CI, a dependency audit or an image smoke build does not prove production readiness. The local Bun audit is clean for the locked repository graph after #517; GitHub Code Scanning, Secret Scanning, Dependabot and Vercel team vulnerability dashboards remain a separate organization-level audit and must not be inferred as empty from this result. Do not change production secrets, deploy, or claim OAuth/Provider Vault acceptance without owner-approved secret-safe verification, live application readiness, multi-instance tests and authorization-negative tests. For Ollama HTTPS hostnames, URL validation alone cannot prevent DNS rebinding; deployment egress policy must reject private, loopback, link-local and metadata destinations after DNS resolution.

## Compatibility guardrails

- Preserve Android API 21 as the declared minimum; verify the resolved dependency graph and actual emulator/device behavior before claiming support.
- Preserve MBIN2 v2, Mungil Typed IR semantics and WASM Host ABI v1 unless a separately versioned migration is approved.
- Extend existing canonical owners only; do not add parallel compiler, VM, parser, registry, runtime, asset resolver or orchestrator implementations.
- Do not claim sustained 60 FPS, process-wide zero-GC, complete four-target contract parity or full asset interchange without direct measurements and matching acceptance evidence.

This live status block supersedes older inventories below. Historical sections remain for provenance only and must not be read as current status without reconciling against this checkpoint.

---

## Historical snapshot — 18 December 2026 (pre-PR #473 and #474)

> **Latest observed main checkpoint:** `b4f8694dfa104fc84679a302b73edbba5550fe13` — documentation/security-contract reconciliation. The workflow lookup for this documentation commit returned no run records; no CI pass is claimed for this SHA. The preceding source baseline `ebb3c348c9c31bdeceea09a5d7f509932b6518d6` had successful Web/TypeScript, Android-scope and Cloud Run image/smoke evidence recorded in the prior audit; those results do not certify the later commit or production deployment.
>
> **Product scope:** Web Project remains the active workstream; Android remains a separate platform tree. Preserve both and share only tested versioned contracts. Do not reset `main` or bulk-merge recovery branches.
>
> **Open PRs (2):** #450 (Draft, Provider Vault identity/migration contract; documentation only) and #330 (Draft, divergent ecosystem integration workspace; do not bulk-merge). Keep both open pending their own scope-specific acceptance.
>
> **Open issues (13):** #445, #110, #106, #183, #328, #265, #114, #353, #386, #382, #121, #113 and #134. #110 remains a production security blocker; #106 remains the Provider Vault migration/authorization workstream; #183 remains open for dependency-free LM Studio REST/SSE capability parity; #265 remains the Android API 21 compatibility target.
>
> **OAuth durability:** `src/engine/mcpOAuthServer.ts` now contains the asynchronous `McpOAuthStore`, Upstash Redis adapter, fail-closed production selection and durable operations for OAuth clients, authorization codes, refresh-token rotation, sessions, revocation, signing keys and Google OIDC state/JWKS. `server.ts` wires `createProductionMcpOAuthStore()`; `src/game/mcpOAuthDurableStore.test.ts` covers a simulated Upstash-compatible store. This is implemented source plus simulated adapter coverage, **not production acceptance**. Real Upstash, two independent application processes, restart/reconstruction, cross-replica concurrency/revocation/replay and canonical deployment-secret evidence remain pending under #110.
>
> **Provider Vault:** PR #450 is a documentation-only identity/migration contract. Browser Firestore provider-key storage and the legacy migration boundary still require implementation, read-back verification, authorization/security tests and staged rules rollout. Do not tighten Firestore rules before migration is verified.
>
> **Dependency policy:** `package.json`, `bun.lock` and `scripts/verify-no-zod.mjs` exclude the LM Studio SDK/Zod dependency path on main. This is SDK retirement, not replacement capability parity; keep #183 open.
>
> **Release:** **HOLD**. Do not claim production readiness, complete OAuth acceptance, Provider Vault migration, Android API 21 compatibility, sustained Itel A70 60 FPS or zero-GC without exact evidence. Skipped or unavailable workflows are not passes.
>
> **Files inspected in this checkpoint:** `src/engine/mcpOAuthServer.ts`, `server.ts`, `src/game/mcpOAuthDurableStore.test.ts`, `docs/security/OAUTH_DURABLE_STORE_CONTRACT.md`, `package.json`, `bun.lock` and `scripts/verify-no-zod.mjs`.

This is a superseded historical snapshot. Do not use it as current status; consult the canonical live status block at the top of this file.

---

## Historical snapshot — 17 December 2026

> **Current main:** 5219fd3a5f453f164924a00583475f89610bf7d1 (PR #613 merged 22 December 2026). Focused generator/prompt merges: #610 67348acc7557c67c5cbfc864a414804472223c8f (target-slot binding; supersedes closed-unmerged #609), #611 d809f50e8534800e6c200dd1d8b26ff5e9fb88a9 (photorealism/non-pixel acceptance contract), #612 8db2ee911ef31009ac44fdd1a23fde1700ffbfb6 (humanoid PBR sampling/validation), and #613 5219fd3a5f453f164924a00583475f89610bf7d1 (continuous non-pixel prompt defaults).
>
> **Open PRs:** none at this audit. PR #609 is closed without merge; its focused replacement PR #610 is merged. Do not treat the closed #609 branch as current work.
>
> **Open issues:** #106, #110, #113, #114, #121, #134, #183, #265, #328, #353 and #445. Issues #382 and #386 are tracker-closed; their closure does not prove all prompt/provider/artifact or durable-workflow acceptance criteria are complete. Release remains **HOLD** under #110.
>
> **Post-merge checks for main 5219fd3:** Web Node 22/24/26, TypeScript build, Dependency Review, Android scope, Python/Actions CodeQL and Cloud Run image smoke passed at the latest poll; Cloud Run deploy also reported success. C/C++ and JavaScript/TypeScript CodeQL plus Gradle dependency submission were still running. Android build, instrumentation and API 21 compatibility were path-skipped; no physical API 21 / Itel A70 validation is implied.
>
> **Generator capability boundary:** the existing humanoid renderer emits eight directional PNG/WebP views and the default 96-view camera-review matrix; the existing animation/atlas path supports four gameplay actions and eight directions. These are implemented code paths, not proof of artist-grade photorealism. Prompt defaults do not independently validate arbitrary provider output bytes. Keep visual review, provider artifact acceptance, production-DAG binding and physical-device profiling open.
>
> **Compatibility constraints:** preserve Android API 21 as the product target, MBIN2 v2, Mungil Host ABI v1 and canonical engine contracts. Do not claim sustained 60 FPS on Itel A70 without physical-device measurements. Do not treat skipped jobs as passes.
This live status block supersedes the 12 December snapshot below; historical records are retained. Detailed evidence and the ordered continuation plan are in [the 17 December continuation audit](CONTINUATION_AUDIT_2026-12-16.md#live-continuation-audit--17-december-2026-asiajakarta).

---

# Historical roadmap and status ledger

> **Current verified status — 12 December 2026, 12:06 Asia/Jakarta:** Latest merged runtime/code change: PR #380 at `062512b999e1c1b1f3a86836c60accdc4ff4c4ca` (deterministic creative art-direction variation planner). Its exact-head Node 22/24/26, TypeScript/build, CodeQL, Dependency Review, Android JVM/APK, GLES3 instrumentation, API 21 and Cloud Run image smoke checks passed. PR #372 also merged at `f0dbbed65c72cb6546db8878d56347a62edc59ad` (LM Studio embedding validation and IPv6 endpoint hardening); the Zod 3 advisory remains open. Latest continuation audit documentation commit: `54636296a1e993f5d9605ade0b05692d45079afd`. Push CI for that documentation commit is running; an earlier post-merge run on the #380 code commit was superseded/cancelled by the subsequent documentation push, not reported as a code failure.
>
> **Playable game-generation status:** The Game Concept Studio now routes 2D/2.5D Build & Play through an Adaptive Game Plan, GameSpec, Multi-Agent production compile, validated asset graph and the canonical playable Bowo runtime. A deterministic built-in/procedural vertical slice can start immediately. External art/audio/model asset nodes remain planned/pending, arbitrary 3D blueprint event execution is not connected, and native console SDK/devkit support is not certified.
>
> **Prompt-generator quality status:** Existing modality prompt profiles and provider-neutral request/response contracts are present, but their existence does not prove complete provider execution or artifact acceptance. Issue [#382](https://github.com/bowoheru37-crypto/MungilEngine/issues/382) tracks the full inventory, byte-level artifact verification, bounded repair, capability-safe routing, golden evaluation and end-to-end playable acceptance. The normative target is [Production-Grade Prompt Generator Standard](ai/PROMPT_GENERATOR_MATURITY_STANDARD.md); do not promote generator maturity without source, tests and exact-head evidence.
>
> **Release disposition: HOLD.** Source CI and an image smoke test are not proof of an actual production deployment, complete generated assets, physical-device certification, console certification or production security readiness. PR #330 remains Draft and divergent. PR #367 merged at `6f1a97aa524427c01e698ce2f86cd2f38364bb9d`; its post-merge mainline CI passed. PR #369 merged at `638cbc285d6284d58e10b8d977f86391f62167ed`, PR #370 at `467ff9034afedf0973e870e7037abf7ba483930f`, PR #368 at `accc441bb36d2fea442b817543509c08d316db60`, and PR #371 at `d63aaa4d72ab0050d53cd1051e7a5c431f536fb8`; their scopes and exact-head evidence are recorded below. PR #372 is an active focused LM Studio hardening review. PR #359 remains a merged supplemental audit; this canonical file remains the single live status record.

**Audit date:** 12 December 2026, live GitHub audit (Asia/Jakarta)
**Repository:** `bowoheru37-crypto/MungilEngine`
**Latest merged runtime/code baseline:** `d86f396cc685b4eff819a842349849d13ca22731` (PRs #388, #384 and #381); **latest main HEAD:** `20ed3d70ba85286f4a629a62ace2685385b4a121` (PR #383 documentation merged).
**Open issues:** 12 (#106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #386)
**Main branch protection:** unchanged; no ruleset/protection changes were made.

This is the canonical live status record. The supplemental continuation audit preserves detailed PR activity and continuity notes. Code, exact-head CI, repository metadata and deployment status are the evidence sources. Historical RUN reports and stale PR descriptions are provenance only.

## 1. Mainline delivered

| PR | Mainline result |
|---:|---|
| #158 | Unified image-generation provider routing: Stable Diffusion/Forge, ComfyUI, Cloudflare FLUX.2, Stability AI and local-fast-raster. |
| #159 | Studio Lab moved to the existing bounded Android bytecode VM; editor input respects the VM source limit. |
| #161 | 43 procedural humanoid animation profiles, retargeting, playback controls, opt-in root-motion tracks and GLB export. |
| #162 | Corrected MCP legacy protocol negotiation to stop advertising 2026-07-28 on the initialize/session route; refreshed README, roadmap, technical contracts, research and development instructions. |
| #163 | AssetRegistry metadata-only cursor listing, on-demand blob reads, cursor quota accounting, input validation, low-memory ZIP limits and focused IndexedDB tests. |
| #168 | Session-scoped text/image AI provider integration, prompt-director schema/playbook improvements, variation propagation and provider-isolation tests. |
| #169 | Retired six unreferenced Android duplicate files, moved unique palette-mapping regression coverage into the canonical package, fixed branch-pruning ref handling, excluded symbolic origin/HEAD and added a guarded manual cleanup workflow. |
| #171 | Corrected Express client-IP resolution behind the verified Vercel edge hop, added bounded proxy-hop configuration and per-IP rate-limit regressions. Merged at `7517892c8d4e6d471925da848b70e34923ed0dfc`; does not add user authentication or global distributed quotas. |
| #357 | Added Google AI Studio / Gemini integration guidance for the game prompt workflow. Documentation is merged; no live provider credential or hosted Gemini deployment is implied. |
| #358 | Added fixed-capacity SoA ECS storage and passed Web, Android, CodeQL, dependency and Cloud Run image smoke checks. |
| #360 | Aligned the canonical default controller map with standard Gamepad API runtime actions; added face-button, shoulder/trigger and cross-adapter regression tests. |
| #361 | Connected 2D/2.5D Build & Play to the Adaptive Game Plan, GameSpec, Multi-Agent production graph and canonical playable Bowo runtime; added Indonesian prompt and movement/combat tests. |
| #372 | Validated exact embedding cardinality/dimensions/finiteness across LM Studio SDK/HTTP paths and rejected non-global `fe00::/8` IPv6 endpoint addresses. This is defense-in-depth; it does not remediate Zod 3. |
| #380 | Added deterministic prompt-driven creative art-direction variation planning and Unicode-normalized 64-bit content fingerprints, preserving explicit caller constraints; registered regression tests in canonical `npm test`. |

Other established mainline capabilities include ZIP import validation, static GLB preview, MPAK7 assets, MNG1 v2 save codec, MBIN2, typed .mg frontend, C99 portable core, Emscripten adapter, Android GLES3 primitive renderer, bounded audio primitives and MCP tool schema validation.

PRs #154 and #160 were closed as superseded by #161. PR #159 is merged. The original implementation work was ported onto current main before merge; no blanket branch deletion was performed.

## 2. Pull-request status

- **PR #357** merged to `main` at `991fb963fc36505c4fa28c9cde4e0007108bebce`. It contributes Google AI Studio / Gemini workflow documentation; live Gemini credentials and production connectivity are not verified.
- **PR #358** merged to `main` at `5acf0ef8ab434f186787eaa239fa6bb3c35bc449`. Fixed-capacity SoA ECS storage passed its exact-head Web, CodeQL, Dependency Review, Android and Cloud Run image smoke checks.
- **PR #360** merged to `main` at `0aae558037cd8b20b18ecc6b5b1161a5d7042ba1`. Exact-head Node 22/24/26 tests, type-check, production build, all CodeQL analyzers, Dependency Review, Android build/instrumentation/API 21 and Cloud Run image smoke test passed.
- **PR #361** merged to `main` at `632806e0db794ca1e5d063b85463ba28caa73ca2`. Exact-head Node 22/24/26 tests, type-check, production build, all CodeQL analyzers, Dependency Review, Android build/instrumentation/API 21 and Cloud Run image smoke test passed. It was merged after #360; the changes touch separate files and the mergeable PR state was checked immediately before merge.
- **PR #367** merged to `main` by squash at `6f1a97aa524427c01e698ce2f86cd2f38364bb9d`. Exact-head Node 22/24/26, TypeScript type-check/build, Dependency Review, all configured CodeQL language scans and Cloud Run image build/health/HTML smoke passed before merge. Post-merge mainline CI also completed successfully: Web Node 22/24/26, Android build/instrumentation, Android API 21 debug/release install-launch compatibility, CodeQL, Dependency Review, production build, deploy workflow and Cloud Run image smoke. The initial `-2` mismatch was caused by inverted `max` operand selection; MBIN2 now compares `a < b` consistently and selects the correct min/max operand. The dedicated regression covers both argument orders, mixed/all-negative/equal values and optimized/unoptimized execution. This is a verified increment, not release certification for all physical devices or complete Mungil Language support.
- **PR #369** merged to `main` by squash at `638cbc285d6284d58e10b8d977f86391f62167ed` from exact head `eb32bf809f5204b4979ae9b7b3d87784ff212997`. This test-only extraction extends scalar edge coverage across Typed IR, MBIN2, WAT/WASM and C99 for reversed `min`/`max` operands, reversed-bound `clamp` and `abs(INT32_MIN)` wrap behavior. MBIN2 cases run in optimized and unoptimized modes without weakening the 512-instruction verifier limit. Exact-head Node 22/24/26 parity tests, TypeScript/build, configured CodeQL analyzers, Dependency Review, Android build/instrumentation/API 21 and Cloud Run image smoke passed; actual deployment was skipped because deployment configuration was unavailable. No language semantics, binary format or ABI changed.
- **PR #370** merged to `main` by squash at `467ff9034afedf0973e870e7037abf7ba483930f` from exact head `38e32dedfadfe2efb668bfad85989a5305d8a9ea`. This single-file documentation/research extraction records verified archive provenance and Godot architecture/adoption gaps. Exact-head Web/TypeScript, Android/API 21, Dependency Review, configured CodeQL analyzers and Cloud Run image build/smoke passed. Actual deployment was skipped because deployment configuration was unavailable. No Godot source code was copied into the runtime; this research does not claim Godot subsystem parity.
- **PR #368** merged to `main` by squash at `accc441bb36d2fea442b817543509c08d316db60` from exact head `d44bb7066cd66afc4ac7adbf84451510c71a05e7`. This documentation-only handoff adds per-run CI/log/evidence procedures and updates the canonical roadmap. Exact-head checks: 13 success, 1 neutral aggregate CodeQL, 0 failures and 0 pending; the mainline post-merge workflow was also triggered. No runtime source changed.
- **PR #371** merged to `main` by squash at `d63aaa4d72ab0050d53cd1051e7a5c431f536fb8` from exact head `444b6259311d16dcd57daad36281bb04e57d742d`. Hardens the existing Asset Workshop glTF companion resolver: package-relative exact lookup, no basename/suffix guessing, traversal/remote/encoded-separator rejection, declared buffer-length preservation, image MIME/signature agreement and no extension-only KTX2 claim. Regression tests passed on Node 22/24/26; Node 22 suite had 700 tests (699 passed, 0 failed, 1 skipped). Exact-head total: 14 success, 1 neutral aggregate CodeQL, 2 skipped deployment/configuration steps, 0 failures and 0 pending; Android API 21 and instrumentation passed. Cloud Run image/smoke passed; actual deployment remains unavailable.
- **PR #372** merged at `f0dbbed65c72cb6546db8878d56347a62edc59ad`. It validates exact embedding result count, finite values and consistent vector dimensions across SDK/HTTP paths, and rejects non-global `fe00::/8` IPv6 endpoint addresses. Exact-head Node 22/24/26 tests, type-check/build, Dependency Review, CodeQL, Android/API 21/instrumentation and Cloud Run image smoke passed; actual deployment was skipped because configuration was unavailable. Issue #183's Zod 3 dependency advisory remains OPEN; this is adapter defense-in-depth, not dependency remediation.
- **PR #330** remains an open Draft at head `ab0ad313377ebc1fcd6faab2cda858253d92dd6a`; against current `main` (`54636296a1e993f5d9605ade0b05692d45079afd`) it is 227 commits ahead and 31 behind, with 58 changed files and a divergent comparison. Do not force-update or merge wholesale. #371 and #372 extract specific asset and LM Studio improvements; continue only with independently testable units. Remaining acceptance gaps include real sandboxed autonomous playtesting/repair, arbitrary 3D event execution, actual generated external asset bytes and complete import lifecycle, native/platform packaging parity, production identity/tenant authorization, multi-instance quota/spend, physical-device performance/soak evidence and the unresolved LM Studio Zod dependency.
- **PR #380** merged by squash at `062512b999e1c1b1f3a86836c60accdc4ff4c4ca` from exact head `901a6c52a840b9d3f6bdb02028104d9d6235d0f7`. Added deterministic creative variation planning across art style, camera, palette, line, surface, composition, lighting, silhouette and detail density; explicit user choices remain pinned. Prompt normalization uses Unicode NFC and locale-independent lowercase; the 16-hex fingerprint is non-cryptographic and not used for security. Regression suite covers deterministic replay, Unicode equivalence, constraints, variation diversity and invalid inputs. Exact-head Node 22/24/26 tests, type-check/build, CodeQL, Dependency Review, Android JVM/APK, GLES3 instrumentation, API 21 and Cloud Run image smoke passed. Actual Cloud Run deployment was skipped because configuration is unavailable.
- **PR #359** merged at `f653335d88fddbd785bc55f134309bc2e002aa3f` and added a supplemental continuation audit at `docs/CONTINUATION_AUDIT_2026-12-12.md`. This `ROADMAP_AND_STATUS.md` remains the canonical live status record; the audit is the detailed activity/provenance log.
- Main branch protection/rulesets were not changed. Merge decisions used exact PR heads and the repository's existing CI/security gates. Vercel production deployment status for `632806e` has not been independently verified.

## 3. Active issues

| Issue | Current disposition |
|---:|---|
| #106 | Quality governance remains a release workstream. PR #360/#361 add green exact-head CI evidence, but physical low-end devices, thermal/memory/audio soak, performance budgets, console certification and production security remain unverified. |
| #110 | Production security blocker: source-level auth, request bounds and smoke tests do not prove live identity, CSRF, tenant authorization, shared Redis quotas, WAF/bot controls, spend ceilings or deployment-side secrets. |
| #113 | Partial progress: #360 makes the standard controller map agree with the runtime; #361 connects the 2D/2.5D prompt-to-playable path. Canonical TS/Kotlin/C99 domain contracts, arbitrary 3D execution, complete asset lifecycle, save/load conformance and native console adapters remain open. |
| #114 | Typed Mungil source/AST/semantic/IR foundations exist; broader language semantics, code generation and cross-target runtime conformance remain. |
| #121 | MCP Streamable HTTP support is partial. Session lifecycle, SSE GET/resume, Last-Event-ID, cancellation/task semantics and full protocol conformance remain. |
| #134 | ZIP/GLB and selected media import paths exist; ISO9660/cross-engine adapters, secure preview coverage, fidelity/loss reports and deterministic round-trip packaging remain. |
| #183 | LM Studio SDK Zod 3 advisory remains tracked. A forced Zod 4 override broke SDK internals; wait for a compatible upstream version or replace the SDK with REST/WS parity tests. |
| #265 | Android API 21 compatibility workflow passed for #360/#361, but physical API 21/low-end ARMv7/ARM64, memory, thermal, audio, storage, network and long-session testing remain. |
| #328 | #361 produces a validated production asset graph and immediately playable built-in/procedural 2D/2.5D slice; external asset bytes and full secure I/O, resumable transfer, offline queue, format conformance and native file adapters remain. |
| #353 | Compose/API 37.1 and Kotlin toolchain upgrade is blocked by compileSdk/AGP and CodeQL extractor compatibility. Do not bypass AAR metadata or disable CodeQL; coordinate supported versions first. Dependabot Gradle configuration now ignores Kotlin `>= 2.3.0`, Compose BOM `>= 2025.12.00`, and `core-ktx >= 1.17.0` until coordinated upgrade. |
| #382 | Partial progress (Web increment verified): real container inspection (`PNG`/`WAV`/`GLB`/`.mg`), 12-provider SSRF-safe routing + request-scoped BYOK vault, Concept conflict/negotiation diagnostics, Workbench **Prompt & QA** pipeline controls, 10/10 golden corpus verification and 22/22 `local-llm-eval-v1.jsonl` pass are implemented, integrated, tested (`npm test`: 846 pass / 0 fail / 6 env-skipped) and browser-verified (`1440x900` and `390x844`, 0 console errors). Live external provider API quotas/generation and physical Android execution remain unverified. |
| #386 | Partial progress: PR #388 removed false-pass metric clamping; bounded in-process DAG executor (`executeProductionPipeline` + `ProductionRunJournal` + `AbortSignal` cancellation + single-retry/fallback + Verified Canonical v1 asset binding) and Workbench DAG controls are implemented, tested and browser-verified. Multi-instance durable checkpoint/resume, human approval gates and external provider live runs remain open. |

No issue above is closed merely because a related subtask merged. Each issue retains its broader acceptance criteria.

## 4. Security and backend protection

### DONE
- API bearer comparison uses constant-time comparison.
- Production token configuration is checked fail-closed for token-protected requests.
- Request bodies, image output sizes, request concurrency and in-process rate stores are bounded.
- ZIP/GLB parsing has explicit size, path and structural validation.
- Provider credentials are held server-side, not in the browser bundle.

### PARTIAL / P1 BLOCKER
- `requireBrowserOrApiToken` treats an allow-listed Origin or Referer as a path that can bypass the API token. Non-browser clients can forge both headers. CORS is not authentication or server-side access control.
- Draft PR #164 adds a separate MUNGIL_API_TOKEN-gated server-to-server Base44 gateway. This is a distinct route and does not remove the existing Origin/Referer bypass on browser-facing provider routes. The branch fixes mapped-payload validation and caps upstream response bodies, but its Bearer PAT contract is unverified and no credential was supplied for a live test.
- Base44's official SDK documentation states that external clients use appId plus an optional user token, while elevated asServiceRole access is available only inside Base44-hosted backend functions. An external MungilEngine server cannot assume service-role access. References: [Base44 SDK](https://www.npmjs.com/package/@base44/sdk), [Backend Functions](https://doc-sdk.base44.app/FunctionsDocs), [Base44 application security](https://base44.com/guides/application-security).
- Choose and implement real browser session/JWT identity with CSRF protection, or explicitly operate these endpoints as public APIs with edge bot controls, anonymous quotas, provider spend caps and abuse monitoring.
- Current rate-limit stores are process-local; they do not coordinate across Vercel instances.
- Production WAF/DDoS, trusted-proxy behavior, identity, alerting and production smoke tests are not verified.
- PR #168 Vercel preview status contexts passed. Preview status is not an independent production smoke test; production deployment health, provider connectivity and post-deploy smoke tests remain unverified.
- Dependency release blocker: CI observed `glob@11.1.0` via `vite-plugin-pwa@2.0.0` → `workbox-build@7.4.1`; the committed Bun lock also contains a pre-11.0.1 minimatch version. Upstream Workbox issue [#3599](https://github.com/GoogleChrome/workbox/issues/3599) documents the dependency-range incompatibility for the 2026 glob/minimatch advisories and calls for a supported dependency-range/lockfile fix and regression tests. The root `bun.lock` also does not currently match `package.json`, while Web CI uses lockless npm install with audit disabled. Treat deterministic lockfile regeneration and an audit-enabled dependency check as release blockers; do not mask this with an untested global override.

### Governance
- GitHub reports `main.protected=false`. This was left unchanged as explicitly requested.
- Do not claim zero vulnerabilities based only on green CodeQL workflow jobs; the connected interface did not provide a reliable open-alert inventory.

## 5. Canonical contracts, compiler and runtime

### Prompt-to-playable vertical slice (merged 12 December 2026)

- `src/game/promptPlayableFactory.ts` is the single prompt-to-playable entry point for the supported 2D/2.5D path.
- It validates prompt length, seed/salt bounds, Prompt Director payload, adaptive plan and production asset graph; then calls the existing Multi-Agent production pipeline and `createPlayableWorldFromBlueprint`.
- Game Concept Studio passes the already-built `BowoWorldState` directly to the Play viewport. The viewport therefore starts the same world returned by the factory rather than rebuilding from a second blueprint path.
- The deterministic/offline route remains usable when no external Prompt Director credentials/service is configured.
- **Important boundary:** production compiler asset nodes are still tasks/planned assets. The vertical slice starts from existing built-in/procedural runtime assets; it does not claim external image/audio/model bytes have been generated. The 3D path remains a separate interactive procedural sandbox and does not execute arbitrary generated 3D blueprint events. Browser input auto-detection is not native console certification.

### DONE
- TypeScript canonical contract module version 7.1.0 and MNG1 v2 codec.
- MBIN2 v2 register-VM container, verifier and bounded execution.
- Typed .mg frontend with bounded lexer/parser, semantic checks, Typed IR, deterministic optimization and reference evaluator.
- Studio Lab now uses the bounded Kotlin legacy VM; input length is capped.

### PARTIAL
- Canonical TS/C99/Kotlin domain contracts are still distributed. Full Project/GameSpec/Scene/Entity/Transform/Simulation/Asset/Audio/AI/Save conformance fixtures remain.
- .mg currently supports `i32`, `q8`, `bool`, `void`; imports, structs, enums, vector types, richer module semantics and a .mg-to-WASM backend are not complete.
- A second Kotlin Bytecode VM implementation remains for compatibility; the Studio Lab UI no longer calls the unbounded implementation.
- MCP tool schema parity is stronger, but modern 2026 stateless discovery and complete Streamable HTTP behavior are not implemented.
- The portable C99 core is independently built; it is not the Android app runtime.

## 6. Assets, ZIP and memory

- ZIP importer limits: 48 MiB archive, 256 entries, 24 MiB per entry, 64 MiB expanded total and 120:1 compression ratio.
- GLB preflight and static Three.js preview are implemented. Humanoid Generator adds 43 procedural action profiles, retargeting, playback and GLB export.
- Root-motion tracks are opt-in; gameplay runtime root-delta consumption is not claimed.
- The Asset Workshop UI now uses metadata-only IndexedDB cursor listing plus on-demand reads. The legacy `AssetRegistry.listRegisteredAssets()` API remains deprecated and still uses `getAll()`; new UI/runtime code must not call it. Dedicated tests cover metadata listing, byte retrieval, upsert accounting, size correction, deletion and invalid paths.
- Two accessible generic Library archives were extracted and audited: `Compressedfile.zip` (1,868 entries) and `Compressedfile(1).zip` (7,036 entries; Godot 4.8.0-rc). Both passed CRC and path/symlink/encryption/duplicate checks. They are not the Universal Animation Library.
- The available GLTF fixture preview is a flat 4-vertex, 2-triangle plane with a 2×2 texture and zero animation clips. It is not a humanoid or animation asset.
- The exact `Universal Animation Library[Standard].zip` bytes were not available in the current attachments or Library search. No fresh extraction or clip inventory for that specific archive is claimed.

## 7. Testing and performance

### Verified

- PR #360 and #361 exact-head Web CI each passed the Node 22/24/26 matrix, full unit tests, TypeScript type-check, production web build, repository security/static scans, all configured CodeQL analyzers and Dependency Review.
- Post-merge CI on combined main commit `632806e0db794ca1e5d063b85463ba28caa73ca2` completed successfully: Node 22/24/26, type-check, production web build, all configured CodeQL analyzers, Dependency Review, Android build/instrumentation, API 21 compatibility and Cloud Run image smoke test. Actual Cloud Run deployment was skipped because deployment configuration/secrets were unavailable.
- PR #360 and #361 exact-head Android CI passed Android build, instrumentation and API 21 APK install/launch compatibility checks.
- PR #360 and #361 Cloud Run workflows passed container image build and smoke tests. Actual backup deployment was skipped because Cloud Run deployment configuration/secrets were not available; this is not a production deployment verification.
- PR #361 includes tests that generate a complete Indonesian prompt blueprint/GameSpec, validate the production asset graph, start a 2D/2.5D playable world, simulate movement and combat, and reject empty/out-of-range inputs plus the unsupported arbitrary 3D runtime.
- PR #360 includes tests that assert the default controller map and runtime agree for standard face buttons and shoulder/trigger aliases, and that legacy Space bindings now resolve to Jump.

- PR #158 exact-head Web/Android/CodeQL/Dependency Review checks passed before merge.
- PR #159 exact-head Web/Android/CodeQL/Dependency Review checks passed before merge.
- PR #161 exact-head Web Node 22/24, TypeScript/build, Android JVM, debug/release APK, GLES3 API 36 instrumentation, CodeQL and Dependency Review passed before merge. PR #162 exact-head Web Node 22/24 and relevant TypeScript checks passed; Android JVM/debug/release and CodeQL/Dependency Review passed, while its GLES3 instrumentation was still running when merged because the PR changed only TypeScript/MCP and documentation. PR #163 exact-head Web Node 22/24 (308 tests, type-check, production build, repository security scan, cross-platform static analysis), CodeQL C++/JS/Actions and Dependency Review passed; Android JVM/debug/release APK passed. CodeQL Java/Kotlin and GLES3 instrumentation were still running at the time of merge. No post-merge workflow run was exposed for the PR #163 merge commit.
- PR #168 exact-head Web/TypeScript CI (Node 22 and 24), Android CI, GLES3 instrumentation, Dependency Review and CodeQL JavaScript/TypeScript, Java/Kotlin, C++ and Actions all passed. Each of the four CodeQL SARIF summaries reported zero results. Vercel preview status contexts also passed. No live provider keys were supplied; third-party account access and generation are not verified.
- PR #169 exact-head Web Node 22/24 each passed 315 tests (0 failures), type-check, production build, custom security scan (0 errors / 0 warnings), cross-platform static analysis, Android JVM tests, debug and optimized release APK builds, R8 mapping upload, GLES3 API 36 instrumentation, Dependency Review and all four CodeQL analyzers. The four SARIF reports each contained zero results.
- These checks validate the tested code and workflows, not third-party dependency advisories, real provider account connectivity or production security posture.
- Mainline post-merge Web/Android CI completed successfully on the PR #159 merge commit; PR #168 and #169 checks were run on their exact heads before squash merge.

### NEEDS VERIFICATION
- Portable Core workflow is path-filtered to `portable-core/**` and was not triggered by these PRs. The connected GitHub actions interface did not expose workflow dispatch.
- Dedicated tests are still missing for `runtime/collision.ts`, `runtime/lifecycle.ts`, `modules/physics.ts` and the main WebAudio runtime path. AssetRegistry now has IndexedDB metadata, on-demand read, upsert, legacy-size correction, delete and input-validation tests; `artStyleFilter.test.ts` covers all 12 procedural filters and `cloudSaveSync.test.ts` covers checksum verification, monotonic merge, and offline outbox flushing (while live Firebase sign-in/Firestore round-trip with Google account credentials requires interactive auth in browser).
- Android emulator CI is not a physical low-end device benchmark.
- WebGL2/GLES3 parity, context-loss soak, long-session memory, audio underrun, ANR/thermal behavior and p50/p95/p99 frame-time measurements remain.
- PR #168 preview contexts passed, but production deployment and production smoke testing remain unverified.

## 8. Stage checklist

- [x] **DONE** — PR #158 image provider integration merged.
- [x] **DONE** — PR #159 bounded Studio Lab VM path merged.
- [x] **DONE** — PR #161 procedural humanoid animation library merged.
- [x] **DONE** — Two accessible generic ZIP archives extracted, CRC/path checks and SHA-256 comparison completed; GLTF fixture converted to GLB and round-trip checked.
- [x] **DONE** — Active issue tracker annotated with current source-level findings and dependencies.
- [x] **DONE** — PR #162 MCP legacy-version negotiation correction and documentation refresh merged.
- [x] **DONE** — PR #163 AssetRegistry metadata-only listing, on-demand blob retrieval, cursor quota accounting, low-memory ZIP bounds and focused IndexedDB tests merged.
- [x] **DONE** — PR #168 AI text/image provider integration and prompt-director stabilization merged after exact-head CI, instrumentation, Dependency Review and zero-result SARIF summaries.
- [x] **DONE** — PR #169 Android package deduplication and guarded branch-pruning maintenance merged after exact-head Web, Android, GLES3 instrumentation, Dependency Review and zero-result CodeQL checks.
- [ ] **IN PROGRESS / RELEASE BLOCKER** — Regenerate the JavaScript lockfile from the current manifest, move CI to a frozen deterministic install, and resolve/audit the Workbox `glob`/`minimatch` dependency path using a supported upstream-compatible fix.
- [ ] **IN PROGRESS** — PR #164 Base44 gateway review: mapped-payload validation, upstream response caps and bearer/Origin tests have been added; branch synchronization, official auth-contract verification, per-user/project authorization and live CRUD tests remain.
- [ ] **PARTIAL** — Backend security: real identity/public abuse-control decision, distributed quotas, provider budgets and deployment controls remain.
- [ ] **PARTIAL** — Canonical contracts, typed language, MCP schema coverage and cross-target parity.

- [ ] **BLOCKED** — Exact Universal Animation Library archive is unavailable; re-upload the exact source before claiming it has been processed.
- [ ] **BLOCKED** — Base44 admin/service-role access cannot be assumed from an external MungilEngine server. The draft PAT Bearer flow is not verified and no credential was supplied.
- [ ] **NEEDS VERIFICATION** — Production deployment, provider connectivity and production smoke tests; preview contexts are not production evidence.
- [ ] **BLOCKED** — Upstream Workbox dependency-range issue: supported glob/minimatch fix, regenerated lockfile and audit-enabled CI required before dependency security can be declared clean.
- [x] **DONE** — LM Studio TypeScript SDK (`@lmstudio/sdk`) adapter, HTTP/OpenAI fallback, Express routes (`/api/ai/lm-studio/*`), prompt router support, Generator Studio Web UI, unit/HTTP integration tests (338 passing Node assertions against fake SDK & ephemeral local HTTP mocks), and headless browser UI verification completed.
- [ ] **NEEDS VERIFICATION** — Live desktop LM Studio daemon WebSocket RPC test (`LM_STUDIO_LIVE_TEST_URL` skipped in headless container) and Android Gradle JVM/Compose compilation for `LmStudioProvider.kt`, `MainViewModel.kt`, `StudioAgentTab.kt`, and `LmStudioProviderTest.kt` (no Android/Gradle toolchain installed in the Web Node container).
- [x] **DONE** — Mungil Language v0.2.0 upgrade (`mungilLang.ts`, `mungilWatBackend.ts`, zero-GC `bytecode.ts` Register VM reuse, `DeveloperToolsPanel.tsx` `.mg`/`.mgasm` workbench, 343 passing Node tests including 11 `mungilLang.test.ts` differential/negative fuzz checks, and headless Chromium desktop/mobile verification).
- [x] **DONE** — PR #184 Photorealistic Nature World & Mobile-First 3D Renderer: normal-aligned water shader, linear-calibrated PBR terrain strata, procedural SRGB/linear normal+roughness textures, atmospheric sky dome, drifting cloud deck, wind-swayed instanced meadow foliage (`USE_INSTANCING`), ground-aware camera anti-clipping, single-mount `Bowo3DViewport` lifecycle, 5/5 `natureRenderer3d.test.ts` + full Web suite passing (`348 pass, 0 fail`), and zero-error live Chromium WebGL2 desktop + mobile (`390x844`) inspection completed.
- [x] **DONE** — Tier-0 `assetManager` lazy-loading & texture pooling + MungilLang PNG/WEBP/SVG Image-to-Game-Asset Compiler (`src/engine/mungilImageCompiler.ts` supporting `character`, `npc`, `prop`, `hud`, `background`, `tile`, `sprite`, movement-state animation clips, `.mg` bytecode compilation, `sprite_fsm` preset, and `DeveloperToolsPanel.tsx` `Image → Asset` studio) + `GeneratorStudioPanel.tsx` duplicate-key and light-mode header contrast fix.
- [x] **DONE** — Dependency-aware Cloud Run Readiness (`/api/health/ready`, `UpstashQuotaStore.ping()`, `RuntimeReadinessChecks`) + `scripts/validate-cloud-run-deployment.mjs` (validating Bearer/Origin/CORS/413/bundle secret scan, 45-request concurrent load & RSS/Heap delta, 7 Mungil image roles, and config regression against Cloud Run `K_SERVICE` production runtime; external AI Studio preview probe honestly reports `HTTP 302` SSO gate unless an unauthenticated `--url` is passed).
- [ ] **NEEDS VERIFICATION** — Android Gradle JVM test execution for `Gles3ShaderContract` and `Gles3RenderBackendContractTest.kt` plus physical Itel A70 device GLES3 benchmark (`gradle`/`java`/`kotlinc` absent in the Web Node container), and unauthenticated external Cloud Run smoke run against a public Cloud Run URL (`--url`).
- [ ] **NEEDS VERIFICATION** — PR #164 exact-head tests, Base44 authentication and live CRUD; current Portable Core workflow, physical-device benchmarks, long-session memory/audio/physics and production smoke tests.

## 9. Acceptance order

1. Resolve backend identity/public-abuse-control design before exposing paid image-generation routes publicly.
2. Run Portable Core GCC/Clang sanitizers, fuzz targets and WASM build on a current main baseline.
3. Finish MCP modern stateless protocol support only as a distinct transport, with official fixtures.
4. Unify canonical contracts through one schema owner and cross-target golden fixtures.
5. Expand compiler/module semantics and property/fuzz testing without adding a second VM.
6. Add collision/lifecycle/physics/audio memory tests and target-device performance evidence.
7. Re-run deployment and security smoke tests after Vercel quota and backend identity blockers are resolved.

## 10. Non-claims

- Green CI is not proof of production deployment, zero vulnerabilities or physical-device performance.
- CORS/Origin is not authentication.
- A 256 MiB IndexedDB quota is not a safe in-memory budget.
- Typed .mg/MBIN2 is not native machine-code/JIT or a full WASM compiler.
- Procedural animation preview is not proof of root-motion consumption by gameplay runtime.
- The generic Godot source archives are not the missing Universal Animation Library.

## 11. Continuation audit — 7 December 2026, 17:05 WIB

The detailed stage checklist is maintained in [Continuation Audit](CONTINUATION_AUDIT_2026-12-12.md). Current verified blockers: browser-facing API routes accept an allow-listed Origin/Referer without bearer authentication (the HTTP integration suite explicitly codifies this behavior); this is not authenticated user identity. `package.json` and `bun.lock` are materially out of sync and no npm package-lock is present. PR #164 remains draft and its Base44 PAT/authentication and per-user/project authorization are unverified. No local test/build execution or production/device smoke test is claimed in this audit checkpoint. Keep release HOLD and do not change main branch protection.


## 12. Android runtime diagnostics — implementation on PR #170

PR #170 extends the previous documentation checkpoint with an Android-local observability baseline:

- Fixed-size frame histogram and approximate p50/p95 buckets; no per-frame event objects or file IO.
- Background sampling every 30 seconds for process PSS / native / Dalvik PSS, Java heap, CPU time ratio, available RAM/storage, battery, charging, thermal status, power-save mode, coarse network transport, device tier and reported GLES version.
- Lifecycle and memory-trim events in a 128-entry ring; atomic JSON persistence under app-private storage and explicit JSON export from Studio Services.
- Timings and failure counters for level start, blueprint launch, save, load and save import, with a bounded generic API for future subsystem spans.
- Unit tests cover frame aggregation, slow-work budgets, event caps, JSON parseability, operation failure categories and concurrent samples.

The frame values are Android window render-work timings, not actual GPU execution or proof of presented FPS. At the time of this PR #170 snapshot, the app minimum was API 24; PR #307 later changed the configured minimum to API 21 and added emulator install/launch acceptance. Thermal detail remains unavailable before API 29. Exact-head PR #170 commit `bba855da1fe17562f6ef80ebdb62828e63a9abc0` passed Android JVM tests, debug/release APK assembly, R8 mapping, GLES3 instrumentation API 36, Web Node 22/24, all four CodeQL language/action jobs and Dependency Review (Android run `47799675344`; Web run `47799675367`). Vercel preview contexts still fail because of the deployment build-rate limit; that is separate from source CI. No physical Itel A70 benchmark or telemetry-overhead result is claimed. Physical low-end device soak and profiling remain NEEDS VERIFICATION. See [Android Runtime Diagnostics](ANDROID_RUNTIME_DIAGNOSTICS.md).


## Latest repository continuation — 8 December 2026

Baseline for this update: `main` at `4b80ca686a91abc3d32d7b566f3331ea8719b50b`.

### Changes merged since the previous roadmap checkpoint

- **DONE — PR #185:** five local import specifiers in the pixel-sprite dependency graph were corrected for Node 22/24 native TypeScript loading.
- **DONE — PR #187:** shared gateway-token authentication no longer bypasses the server-managed AI spend ceiling. The server-managed usage decision is independent of gateway authentication; local deterministic and caller-owned provider credentials remain distinct.
- **DONE — PR #188:** deterministic adversarial schema tests now enumerate nested MCP schema leaves, inject invalid values and assert rejected calls do not mutate argument data.

### Current open implementation work

- **PR #164 — PARTIAL / BLOCKED:** Base44 cloud project/score gateway is draft. Production token, service-role scope and user/project authorization need real credentials and integration verification.
- **PR #175 — IN PROGRESS:** adaptive workspace UI; exact-head CI, rebase and functional accessibility/mobile review still required.
- **PR #178 — IN PROGRESS:** category-aware constructive drawing generator; exact-head CI and visual asset QA remain required.
- **PR #184 — IN PROGRESS:** procedural 3D nature dressing; do not equate shader-based procedural scenery with a full scanned-asset photorealistic PBR pipeline.
- **PR #189 — IN PROGRESS:** shared Upstash Redis quotas and provider spend ceiling. CI is under correction/re-run; production Redis configuration and multi-instance verification remain blocked on server-only credentials.

PR #186 and #179 are closed as superseded by #187 and #189 respectively. Do not merge their old branches.

### Current open issue and vulnerability inventory

- **#106 — PARTIAL:** quality governance and release gates; branch protection remains intentionally unchanged.
- **#110 — PARTIAL:** gateway spend bypass fixed by #187; distributed quotas pending #189; user identity/tenant authorization, WAF/DDoS controls and live production smoke remain open.
- **#113 — PARTIAL:** canonical contracts and cross-target fixture ownership remain incomplete.
- **#114 — PARTIAL:** typed language/IR/MBIN2/VM foundations exist; language semantics, assembler/lowering, single VM ownership and differential fuzz/property coverage remain incomplete.
- **#121 — OPEN:** legacy MCP initialize/session support exists; modern stateless MCP 2026-07-28 discovery and request metadata/routing are not implemented.
- **#123 — PARTIAL:** runtime schema validation and deterministic dispatch tests exist; #188 adds generated adversarial nested-leaf coverage; broader property/fuzz campaigns remain outstanding.
- **#134 — OPEN:** safe cross-engine project/import analysis adapters remain planned.
- **#183 — SECURITY BLOCKER:** `@lmstudio/sdk@2.1.0` still resolves Zod `3.25.76`, which is within the advisory's affected range. A broad Zod 4 override previously broke LM Studio SDK compatibility; no patched Zod 3 release or compatible LM Studio SDK update was verified.

### Current release and verification blockers

- [x] **DONE** — Import graph regression fixed, exact-head Node 22/24 CI passed and merged in #185.
- [x] **DONE** — Gateway-token provider-spend bypass fixed, complete required source CI matrix passed and merged in #187.
- [x] **DONE** — MCP nested schema adversarial tests passed Node 22/24, CodeQL, Dependency Review, Android/instrumentation and Cloud Run container checks; merged in #188.
- [ ] **IN PROGRESS** — PR #189 shared Redis quota implementation; wait for latest exact-head CI and merge review.
- [ ] **BLOCKED** — Dependency advisory #183 until SDK-compatible remediation or vendor validator migration is tested.
- [ ] **BLOCKED** — Production distributed quota verification until Upstash URL/token are configured as server-only secrets and a two-instance test is run.
- [ ] **BLOCKED** — Authentication/tenant authorization and Base44 service-role validation until the identity provider, server token and permission model are confirmed.
- [ ] **NEEDS VERIFICATION** — Vercel deployment previews; the account's build/deployment quota previously rejected attempts. This is separate from source CI.
- [ ] **NEEDS VERIFICATION** — Device-level performance/soak tests and real 3D visual review on target Android hardware.

This section records repository state and does not claim production readiness or zero vulnerabilities. The main branch protection setting was not changed.


## Security quota merge — 8 December 2026

PR #189 is now merged into `main` at `5c26df4f2c139115c0b4617d8d031da6a557a175`.

### DONE — source implementation

- Shared Upstash Redis store uses atomic sliding-window Lua operations with Redis server time, avoiding per-instance clock drift.
- Server-managed generation, guide, prompt-director/text and hosted image spending consume a global hourly Redis quota independent of shared gateway-token authentication.
- Production server-managed provider spending fails closed if shared Redis is not configured or unavailable; caller-supplied provider credentials are not charged to this server-managed budget.
- Redis response streaming has a 64 KiB cap and strict result validation.
- Exact-head CI passed Node 22/24, CodeQL JavaScript/TypeScript, Java/Kotlin, C++, Actions, Dependency Review, Android JVM/instrumentation, and Cloud Run container smoke test.

### STILL REQUIRED — deployment verification

- [ ] Configure `MUNGIL_REDIS_REST_URL` and `MUNGIL_REDIS_REST_TOKEN` as server-only Vercel/Cloud Run secrets; never expose them as `VITE_*`.
- [ ] Verify the production hourly cap and edge WAF/rate settings.
- [ ] Run a controlled two-instance concurrency test against live Redis and verify exact global request counts, 429/Retry-After behavior, fail-closed outage behavior and expiry.
- [ ] Verify live server-managed provider calls and ensure quota charging is independent of `MUNGIL_API_TOKEN`.
- [ ] Confirm production provider billing alerts/spend caps and deployment topology.

Source code passing CI is not evidence that production secrets are configured or the live Redis service is reachable. Issue #110 remains OPEN until identity/tenant authorization, edge protection and deployed verification also pass.


## Historical continuation audit — 8 December 2026, 11:25 WIB

**This section supersedes older PR/issue counts and status snapshots above.** Main branch protection was not changed.

### Current GitHub inventory

- Default branch: `main`; repository is public and writable by the connected account.
- Open pull requests: #164, #203, #205, #207, #210 and #211.
- Open non-PR issues: #106, #110, #113, #114, #121, #134 and #183.
- Main baseline used by the current compiler/game-production PRs: `5ab312f0fd8ab937490ea023ab28a08f0a7fda04`.
- The repository contains more than 200 branch refs. The branch listing is paginated; no branch deletion is authorized by this audit. Open PR heads and bases, divergent branches, and backup/pre-cleanup refs must be protected from cleanup until ancestry, PR usage and workflow references are verified.

### Compiler and production pipeline

| Work | State | Evidence / next gate |
|---|---|---|
| Existing .mg frontend, Typed IR, MBIN2 v2 assembler/VM, WAT backend | PARTIAL / existing foundation | Preserve current contracts and compatibility fixtures. Do not create a second language, IR, assembler, VM or binary format. |
| PR #210 Typed IR verifier hardening | BLOCKED | Exact head `a10e75a89843894d831cb31dedda76920f71bafb`: Android and Cloud Run pass; CodeQL and Dependency Review pass; Web tests fail on Node 22/24. Failures include all ten .mg generator QA differential fixtures, Typed IR/MBIN2 parity, WAT parity, language literal/loop diagnostics and preset `orbit_q8`. Type-check/build/security steps are skipped after the test failure. Fix semantics; do not weaken conformance assertions. |
| PR #207 MBIN2/property conformance | NEEDS VERIFICATION | Draft; no workflow runs were returned for the current head. Its package.json test-list edit overlaps PR #211 and must be reconciled once, not applied as competing replacements. |
| PR #205 adaptive production and asset acquisition | IN PROGRESS / NEEDS VERIFICATION | Draft; no workflow runs returned. Overlaps PR #211 in prompt director, asset requests/references, LiveAssetBridge and planner orchestration. Choose one canonical planner and make the other an adapter/consumer. External downloads remain disabled until backend SSRF, redirect, archive, MIME/signature and malware controls are proven. |
| PR #211 autonomous production compiler and Executable Asset Graph | PARTIAL / NEEDS VERIFICATION | Exact head `3866dc6647b5b3b8a25390069f44ca4b295210e5`: Web/TypeScript CI, Android CI and Cloud Run smoke completed successfully. PR is currently mergeable=false; no CodeQL or Dependency Review run was present in the fetched run set. Planning graph metadata is not generated media, registered bytes, bound runtime assets, assembled scenes or a playable build. Reconcile with #205 and #207 before merge. |

### Security and backend protection

**DONE (source-level, not production acceptance):**
- Proxy-aware IP derivation and bounded request/concurrency controls are present.
- PR #187/#189 changes are documented as merged in prior roadmap records; shared Redis provider-spend quotas are fail-closed when configured for production.

**PARTIAL / BLOCKED:**
- Issue #110 remains open. Production server-only Upstash secrets, two-instance live quota behavior, authenticated user identity, CSRF/session policy, tenant/project authorization, WAF/DDoS and production smoke evidence remain unverified.
- Issue #183 remains a security blocker: `@lmstudio/sdk@2.1.0` currently resolves Zod 3.25.76 in the affected dependency range. A prior Zod 4.6.6 override broke the SDK. Do not force an incompatible override or close the advisory based on endpoint hardening.
- PR #164 remains draft: Base44 PAT/Bearer compatibility, real credentials, per-user/per-project authorization, route-level tests and live CRUD are not verified.
- Branch protection on `main` remains intentionally unchanged.

### Canonical contracts and runtime

- Issue #113 remains PARTIAL: TypeScript/C99/Kotlin contracts and a conformance fixture exist, but the full canonical Project/GameSpec/Scene/Entity/Transform/Simulation/Asset/Audio/Save/Build contract set and deterministic cross-target lifecycle/event parity are incomplete.
- Issue #114 remains PARTIAL: bounded lexer/parser, typed .mg subset, Typed IR, optimizer, evaluator, MBIN2 lowering/VM and WAT/WASM foundations exist. Imports, structs/enums/vector types, complete module semantics, expanded CFG/stack/fuel guarantees, capability-mediated gameplay integration and cross-target fuzz/property evidence remain.
- Issue #121 remains PARTIAL: modern stateless MCP JSON request handling was merged in PR #200 per issue history, but full Streamable HTTP transport and remaining modern lifecycle/task/resource/prompt/SSE semantics are not complete.
- Existing rendering, physics, animation, audio, storage, atlas, asset registry and live slot systems remain canonical owners. Further work must extend them through adapters and tests rather than creating parallel state owners.

### Documentation and repository cleanup

- `docs/README.md` and `docs/REPOSITORY_MAINTENANCE.md` already define canonical documentation categories and safe branch-retirement rules. Continue consolidating into those existing category files; do not create another competing roadmap or status document.
- PR #203 is titled documentation-only but its actual changed-file inventory includes Android build/test changes, ISO-9660 source/tests, package.json and contract tests in addition to README/roadmap. It must be split or accurately re-scoped before merge.
- Documentation must distinguish merged mainline behavior, open PR work, design-only plans, tested behavior and production/device evidence.

### Current execution checklist

- [x] **DONE** — Refresh live PR/issue inventory from GitHub.
- [x] **DONE** — Inspect exact-head workflow runs for #211, #210 and #203; inspect changed-file inventories for #205/#207/#210/#211/#203.
- [x] **DONE** — Record compiler/game-production overlap and issue-level blockers in the corresponding PR discussions.
- [ ] **IN PROGRESS** — Reconcile #205/#211 into one canonical production planner and unify package.json test registration with #207.
- [ ] **BLOCKED** — Repair #210 semantic regressions; all .mg generator differential fixtures and compiler/VM/WAT/preset tests must pass before type-check/build/security reruns.
- [ ] **PARTIAL** — Finish canonical cross-subsystem contracts and deterministic TypeScript/Kotlin/C99/WASM conformance.
- [ ] **PARTIAL** — Complete runtime gameplay integration for scenes, states, mechanics, UI, loading, animation, audio/BGM/SFX, sprite/atlas, compression and asset lifecycle.
- [ ] **BLOCKED** — Production backend acceptance pending identity, tenant authorization, live Redis and edge protection. The affected Web SDK/Zod dependency path has been removed from the canonical manifest and lockfile; #183 remains open only for the separately scoped, dependency-free LM Studio capability decision and acceptance.
- [ ] **NEEDS VERIFICATION** — Android physical low-end profiling, browser/WebGL2 soak, memory/audio/physics performance and production smoke.
- [ ] **NEEDS VERIFICATION** — Safe branch retirement after a complete paginated branch inventory, current open-PR protection and merged-ancestry checks. Do not delete branches solely by name or age.

**Release disposition: HOLD.** The evidence above is limited to the fetched GitHub metadata and workflow runs at the stated audit time. No local checkout, local test execution, live production credential test, physical-device benchmark or production deployment was performed in this audit pass.


## Authoritative mainline reconciliation — 8 December 2026 (latest)

This section supersedes earlier PR/issue inventories and point-in-time implementation summaries above. Baseline: `main` at `37e2ebbbcf9e4f3c60ed89faa422c000d361ec13`.

### Merged implementation

- **PR #210** — Typed IR verifier structural and semantic hardening: bounded malformed-input checks, capability policy, register types, intrinsic signatures, call arguments/results and return contracts.
- **PR #216** — bounded control-flow definite-assignment verification; reject register reads not initialized on every reachable predecessor path and reject reachable fallthrough without return.
- **PR #218** — seeded Typed IR / assembler / MBIN2 v2 round-trip conformance; execute VM programs after MBIN2 encode/decode for optimized and unoptimized compiler output.
- **PR #220** — unified adaptive game production planner and executable asset graph. A single validated adaptive plan is propagated to GameSpecV2, EngineGenerationRequest, GameBlueprint and Multi-Agent results. Prompt Director and deterministic planner asset requests compile into typed gameplay/asset/animation/VFX/scene/audio tasks. Generator Studio exposes prompt adaptation vs locked settings and compatible built-in asset apply. External network asset acquisition remains disabled pending a trusted SSRF-safe, bounded and malware-scanning backend adapter.
- **PR #220** — cross-engine project importer adapters with explicit conversion-fidelity and omitted-feature reports; issue #134 closed as completed. This is a read-only approximate import subset, not native round-trip conversion.
- **PR #220** — modern stateless MCP JSON request path now covers `server/discover`, tools, resources/list/read and prompts/list/get while preserving the legacy route. Full Streamable HTTP transport acceptance remains open.
- **PR #222** — 192 deterministic malformed Typed IR verifier cases covering adversarial structural/type/capability/register/opcode mutations.

### Current PR inventory

- **#164 — OPEN / DRAFT / BLOCKED.** Base44 gateway production authentication contract, project/user authorization and live CRUD remain unverified. Do not merge based on a global gateway token or Origin/CORS checks.
- No other engineering PR is currently open. Superseded drafts/branches were closed after the corresponding unified changes were merged.

### Active issue disposition

- **#106 — PARTIAL / RELEASE GOVERNANCE HOLD.** `GET /branches/main` reports `protected:false`. The connected GitHub integration cannot manage branch protection/rulesets; repository owner must enable and verify required PR reviews and exact-check rules. Physical low-end Android performance/thermal/memory/audio soak remains unverified.
- **#110 — PARTIAL / PRODUCTION SECURITY HOLD.** PR #187's independent server-managed provider spend ceiling and PR #189's shared Upstash Redis quota implementation are merged. Still unverified: production server-only Redis secret injection; live two-instance atomicity, exhaustion/expiry/429 and fail-closed outage tests; browser identity/session/JWT, CSRF/rotation/revocation; tenant/project ownership; provider billing caps; final deployment topology and authenticated production smoke.
- **#113 — PARTIAL.** Adaptive/GameSpec/request/production graph alignment is merged. Full versioned cross-domain schemas, shared TS/Kotlin/C99/WASM golden fixtures, deterministic fixed-step event phase parity and save/load/rollback conformance remain.
- **#114 — PARTIAL.** Typed .mg frontend/IR/optimizer/assembler/MBIN2/WAT foundations, verifier hardening, control-flow definite assignment and property/conformance tests are merged. Module/import resolution, structs/enums/vectors, expanded semantic rules, cross-target host capability integration, full WASM host ABI and native sanitizer/fuzzer evidence remain.
- **#121 — PARTIAL.** Stateless discovery/tools/resources/prompts methods are merged. MRTR/input_required retries, task lifecycle/cancellation, GET/SSE framing/resumability/Last-Event-ID, client-disconnect cancellation and official full Streamable HTTP interoperability tests remain.
- **#183 — SECURITY BLOCKER.** Current manifest uses `@lmstudio/sdk@^2.1.0`; the lock still resolves affected Zod 3.25.76. A forced Zod 4 override previously broke SDK runtime compatibility. Do not suppress the advisory or force an incompatible major override; resolve through a patched compatible SDK or a separately tested adapter migration.
- **#134 — CLOSED / COMPLETED.** Import adapters and explicit conversion-fidelity/loss reports merged. The report explicitly disclaims round-trip preservation and execution of source scripts/shaders/plugins.
- **#164 — BLOCKED** remains associated with the draft PR above until deployment-owner-provided authentication and authorization evidence exists.

### Exact-head validation and deployment boundary

- PR #216 and PR #218 passed Node 22/24/26, TypeScript/build/security, Android JVM/APK/GLES3, applicable CodeQL, Dependency Review and Cloud Run container smoke before merge.
- PR #220 passed the applicable web, Android, static/security and dependency checks before merge; its post-merge dependency-submission context was separately retried.
- PR #222 passed Node 22/24/26 tests, type-check/build/security, Android JVM/APK/GLES3, CodeQL, Dependency Review, Gradle dependency submission and Cloud Run container smoke before merge.
- Container smoke/build is not a production deployment. No claim of current production rollout, live provider credentials, multi-instance Redis behavior or physical-device performance is made here.
- Release disposition remains **HOLD** until branch governance, production identity/tenant authorization, production quota/secret verification, dependency advisory remediation, and hardware/deployment smoke evidence are complete.

### Continuation pass — Tier-0 lazy-loading, texture pooling & readiness reconciliation (8 December 2026)

- **DONE — `assetManager` (`src/engine/assetManager.ts`)**: Replaced eager upfront `prePoolCoreEngineAssets` allocation with `MungilAssetManager` lazy descriptor registration (`0` binary bytes allocated at startup, materialized transparently via `getBinaryAsset()` / deduplicated concurrency-bounded `loadAsset()`), ref-counted `retainAsset()`/`releaseAsset()`, `unloadUnused()` trimming, and explicit `ASSET_TIER_POLICIES` (`T0 = 48 MiB` binary budget, `8 MiB` texture pool, `256px` max texture edge, `1x` anisotropy cap).
- **DONE — `TexturePool` & 3D PBR wiring (`src/engine/proceduralPbrTextures.ts`, `Bowo3DViewport.tsx`, `SandboxViewport.tsx`, `App.tsx`, `InspectorSavePanel.tsx`)**: Pooled reusable `THREE.DataTexture` + RGBA `Uint8Array` pixel buffers keyed by `(width, height, colorSpace, kind)` with zero-allocation in-place pixel filling across scene dispose/remount, automatic idle trim on `visibilitychange` backgrounding, and `Trim` controls in Inspector.
- **DONE — Server readiness reconciliation (`server.ts`)**: Restored Cloud Run `K_SERVICE` edge proxy hop detection, `APP_URL` allow-listing, `GET /api/health` / `GET /api/health/ready` (`RuntimeHealthContract`, `no-store`, `503` while draining), and `SIGTERM`/`SIGINT` graceful shutdown draining.
- **NEEDS VERIFICATION**: Physical Tier-0 Android (e.g., Itel A70) thermal/memory soak profiling, Android Gradle/GLES3 CI execution outside this Web Node container, live Upstash Redis two-instance quota verification, and resolution of #183 / #110 / #113 / #114 / #121 / #164.

### Continuation pass — Unified Minimal Studio, Media Pipeline & Video Studio (8 December 2026)

- **DONE — PNG/WebP/SVG Browser Decoding, BG Removal, Segmentation & Auto-Animation (`src/engine/browserMediaDecoder.ts`, `src/game/mediaStudioAndSegmentation.test.ts`)**: Added `decodeImageBytesToRgba` (native PNG + WebCodecs `ImageDecoder` + `createImageBitmap`/Canvas2D + SVG rasterizer), pure-TS lossless RGBA `encodeRgbaToPngBytes`, perimeter flood-fill & feather `removeImageBackgroundRgba`, 8-connected foreground `segmentImageObjects`, and multi-state `generateAutoCharacterSpriteSheet` compiling PNG sprite sheets directly into `compileImageToMungilAsset` (`idle`, `walk`, `run`, `jump_start`, `dodge_roll`, `attack_light_1`, `stagger_hit`, `death`).
- **DONE — Full `AssetRegistry` Integration (`src/engine/runtime/assetRegistry.ts`, `src/engine/liveAssetBridge.ts`, `src/engine/unifiedAssetPipeline.ts`, `src/components/AssetWorkshopPanel.tsx`)**: Added `Video` asset classification, IndexedDB mirroring on `importBytesAndBind`, `persistCompiledBundleToAssetRegistry`, and inline `<video>` preview in Assets.- **DONE — Fast Image Create/Edit & Text-to-Video Backend (`server.ts`, `src/engine/serverHttp.integration.test.ts`)**: Added bounded, rate-limited `POST /api/images/gemini` (`gemini-3.1-flash-lite-image` / `gemini-nano-banana-2.1` create/edit/remove_bg) and `POST /api/ai/video` (`gemini-omni-1.2-flash` for prompts, blog posts, scripts, product descriptions, and trailers), preserving fail-closed `503 GEMINI_API_KEY_NOT_CONFIGURED` when server key is unset.
- **DONE — Unified Minimal Workspace & Cache Fix (`src/App.tsx`, `src/components/UnifiedMediaStudio.tsx`, `public/sw.js`, `src/main.tsx`)**: Consolidated the fragmented 6-tab shell into 3 clear workspaces (`Play`, `Studio`, `Vault`) backed by single canonical state, and switched `sw.js` (`v8`) to network-first caching with dev SW cleanup so frontend updates appear immediately.
- **NEEDS VERIFICATION**: Live paid Gemini API calls (`GEMINI_API_KEY`) for `/api/images/gemini` and `/api/ai/video` require valid billing/server credentials; route validation and fail-closed HTTP gates are tested offline.

### Continuation pass — Canonical Contracts (#113), Mungil Language (#114) & MCP Protocol (#121 / #123) (8 December 2026)

- **PARTIAL (Advanced) — Unified Canonical Cross-Domain Contracts (`#113`, `src/engine/canonicalContracts.ts`)**: Added versioned validators for simulation step phases (`CANONICAL_SIMULATION_PHASES`), audio bus sample-rate/voice/buffer limits, scene graph structural/acyclic/draw-call/triangle caps, and Mungil VM budgets (`verifyCrossSubsystemConformance`), plus eliminated top-level circular TDZ access on `MCP_TOOL_CATALOG` while keeping runtime parity (`mcpToolCount === MCP_TOOL_CATALOG.length === 10`). Shared C99/Kotlin/WASM save/rollback golden fixtures remain `PARTIAL`.
- **PARTIAL (Advanced) — Mungil Language, Lowering & WAT Differential Suite (`#114`, `src/engine/mungilLang.ts`, `src/engine/mungilWatBackend.ts`)**: Added `enum` declarations + `Enum.Member` qualification (`MGL019`/`MGL020`/`MGL030`), counted `for ..` / `..=` loops (with `stepLabel` `continue` and constant-bound MBIN2 countdown parity + dynamic Typed IR/WAT execution), pure `sign()` intrinsic lowered identically across Typed IR, WAT/WASM, and 32-bit MBIN2 (`MULQ` arithmetic right-shifts), `MGLW002` unused non-`_` local warnings, 4th preset `enum_for_patrol`, Node 22 strip-types static compatibility, and 64-sample seeded unoptimized-IR / optimized-IR / MBIN2-VM / WASM differential fuzz tests (`src/game/mungilBytecodeProperty.test.ts`). Module imports, structs, vector types, native LLVM codegen, and JIT remain open.
- **PARTIAL (Advanced) — MCP Router & Stateless 2026-07-28 Protocol (`#121` / `#123`, `src/engine/mcpRouter.ts`, `src/engine/mcpModernProtocol.ts`, `server.ts`)**: Expanded `MCP_TOOL_CATALOG` to 10 bounded tools (adding `mungil.verify_canonical_contract` and `mungil.compile_and_run_mungil` with normalized `EMIT` log parity), expanded `resources/list`+`read` to 3 read-only JSON resources and `prompts/list`+`get` to 2 prompts (`game_concept_to_blueprint`, `mungil_script_authoring`), unified shared `isPlainRecord`/`hasOnlyDataProperties`/`isBoundedJsonData` depth checks, stamped `MCP-Protocol-Version: 2026-07-28` on HTTP `200`/`202` replies, and added fail-closed `503`/`401`/`200`/`400`/`DELETE` `/api/mcp` integration tests (`src/engine/serverHttp.integration.test.ts`). Streamable HTTP `GET`/SSE streams, `Last-Event-ID` resumability, MRTR/`input_required`, and task cancellation remain unimplemented.
- **Verified in Web Node container**: `npm run lint` (0 errors), `npm test` (458 total: 457 passed, 0 failed, 1 skipped optional live `LM_STUDIO` check), `npm run build` (`vite build` 1770 modules), and `npm run validate:cloudrun` (`LOCAL_CLOUD_RUN_PRODUCTION_RUNTIME` readiness, security, 45/45 load, `mungilImagePipeline`, and `configRegression` passed).
- **NEEDS VERIFICATION / BLOCKED**: Android Gradle/GLES3 JVM & APK suites, native C99 sanitizers, live Upstash Redis two-instance atomic quota verification, live Gemini endpoints, physical Itel A70 benchmarks, `#106` branch protection, `#110` hosted user/session auth, `#164` Base44 authorization, and `#183` dependency-free LM Studio capability parity remain open. The known Web Zod dependency path is removed; release disposition remains **HOLD**.



### Continuation pass — security gateway and release verification (10 December 2026)

- **DONE — Base44 gateway request parsing fix (PR #277, branch `feat/mungil-api-token-generator`)**: Mounted a route-local `express.json({ limit: '128kb', inflate: false })` and the existing JSON sanitizer after `requireApiToken` and before `handleBase44Gateway`. This corrects middleware ordering so authenticated POST/PUT requests have a parsed body without parsing unauthenticated traffic first.
- **DONE — HTTP regression coverage**: Added a real HTTP integration test that sends authenticated POST and PUT requests through the Express app, stubs only the fixed upstream host, and asserts the exact JSON payloads forwarded to Qolbu Core.
- **DONE — Vercel configuration write requests**: Updated the existing Sensitive `BASE44_API_BASE_URL` and `BASE44_APP_ID` entries for Production, Preview and Development on the canonical `mungil-engine` project. Vercel redacts these values on readback, so their stored contents still require independent verification. The `BASE44_PERSONAL_ACCESS_TOKEN` entries exist but their secret values and validity cannot be verified through the redacted response.
- **PARTIAL — API token generator and Base44 gateway (PR #277)**: The local 384-bit generator and server-only GameProject gateway are implemented with focused tests. At this earlier snapshot, `MUNGIL_API_TOKEN` was not listed in the Vercel project; the later 10 December environment inventory now shows its key name in Production/Preview/Development, but the secret value and validity remain redacted and unverified. No production gateway authentication or live Base44 CRUD is claimed. The upstream route/auth contract must be confirmed against the current Base44 Apps API before production enablement.
- **NEEDS VERIFICATION — exact-head CI**: On source head `640549418a8af5dc1c4bafb0f35906acd6a4d9b6`, token generator tests, Web Node 22/24/26, Cloud Run container build/smoke, Dependency Review and CodeQL Actions/C++ had succeeded at the latest inspection. Android JVM/instrumentation, Java/Kotlin CodeQL and JavaScript/TypeScript CodeQL were still running. The exact-head aggregate is not yet green.
- **BLOCKED — canonical Vercel production**: Latest PR deployment rejection reported `api-deployments-free-per-day` and a 24-hour wait. Production remains on the previous `main` commit; no new production smoke test is possible until the quota window permits a deployment. Do not create a duplicate Vercel project to bypass the limit.
- **NEEDS VERIFICATION — language/platform roadmap**: Preserve the existing compiler, immutable AST, Typed IR, MBIN2 v2, WAT/WASM and scalar C99 boundaries. Continue #113/#114/#265 by shared canonical fixtures and differential tests; At this earlier 10 December audit snapshot, API 21 was still a target; PR #307 subsequently merged as `d7c7e45`, configured `minSdk 21`, and passed the API 21 debug/minified-release emulator install/launch smoke. MGC1 remains opt-in and must not replace existing bytecode formats.
- **Release disposition: HOLD** until exact-head CI is green, Base44 credentials and endpoint are validated, MUNGIL_API_TOKEN is provisioned securely, and canonical Vercel production smoke tests pass. Main branch protection was not changed.


### Audit lanjutan — 10 Desember 2026 (verifikasi repository, Vercel, dan dependency)

**Baseline yang diverifikasi**
- Repository canonical: `bowoheru37-crypto/MungilEngine`; branch `main`; commit `e8b24c5290c0b74f2fb7f20bba0ac8565c12a470`.
- Vercel project canonical `mungil-engine`; deployment Production `dpl_CQuGSSJipx5HEpu8K5PRrDwxukt6` berstatus `READY`, branch `main`, dan menunjuk commit baseline yang sama.
- GitHub Actions push untuk commit baseline: Web & TypeScript CI, Android CI, dan Cloud Run Backup Deployment semuanya berstatus `completed/success`.
- Main branch protection tidak diubah.

**DONE — bukti pengujian sandbox Node 24.23.0**
- `npm install --prefer-offline --no-package-lock --no-audit --no-fund`: berhasil.
- Setelah `bun install --frozen-lockfile --ignore-scripts`, `npm test`: 569 tes; 568 lulus, 0 gagal, 1 dilewati (opsional/live integration). Pengujian awal setelah npm install juga lulus 565/569 dengan 4 skip; run setelah lockfile Bun dipasang menjadi hasil verifikasi akhir.
- `npm run lint`: berhasil (`tsc --noEmit`).
- `npm run build`: berhasil; 1.868 modul ditransformasi. Peringatan chunk JavaScript >500 KB serta eksternalisasi modul `process` dari LM Studio SDK dan `fs` dari WABT tetap perlu ditangani.
- `bash scripts/run-security-scan.sh`: 0 error, 0 warning.
- `bash scripts/run-static-analysis.sh`: 0 error, 0 warning.
- `bun install --frozen-lockfile --ignore-scripts`: berhasil; lockfile Bun konsisten terhadap manifest pada baseline ini.
- `npm run assets:optimize`: 55 paket MPAK7 terverifikasi; 57 file dipindai; 24.169.664 byte sumber menjadi 2.761.214 byte teroptimasi (reduksi footprint 88,6%).
- Portable C99: CMake build dengan AddressSanitizer + UndefinedBehaviorSanitizer dan `ctest` berhasil (1/1).
- MCP stateless discovery lokal: HTTP 200, `MCP-Protocol-Version: 2026-07-28`, kapabilitas tools/resources/prompts terdeteksi.
- Local readiness endpoint merespons 200 dan memverifikasi canonical contracts serta compiler. Lingkungan sandbox tidak memiliki secret produksi sehingga menunjukkan storage `process-local`, API token tidak dikonfigurasi, dan hanya provider lokal tersedia.

**PARTIAL**
- Backend hardening sudah memiliki body/concurrency/timeout/rate bounds, token verification, dan store Redis. Namun Origin/CORS tetap bukan identitas. Uji produksi lokal terisolasi menunjukkan request tanpa Origin/Bearer ditolak 503 ketika token produksi tidak disetel, sedangkan klien non-browser yang mengirim `Origin: https://mungil-engine.vercel.app` lolos pemeriksaan Origin dan menerima HTTP 200 dari route guide. Ini mengonfirmasi risiko yang sudah dicatat di issue #110; jangan menganggap Origin sebagai autentikasi.
- Canonical contracts, Typed IR, MBIN2 v2, verifier/VM, WAT/WASM, dan scalar C99 backend sudah ada. Paritas aggregate/vector/matrix, ABI standard library domain, serta conformance TS/C99/Kotlin/WASM masih bertahap (#113, #114, #265).
- Snapshot historis sebelum PR #307: Android API 21 belum menjadi baseline `main`; PR #279 masih harus membuktikan manifest merge, build, dan emulator API 21. Status terbaru dicatat pada bagian sesudah PR #307.
- Vercel environment inventory memuat 50 nama slot API key untuk seluruh target Production/Preview/Development: `MUNGIL_T2I_01..10_API_KEY`, `MUNGIL_I2V_01..10_API_KEY`, `MUNGIL_T2V_01..10_API_KEY`, `MUNGIL_WEB_01..10_API_KEY`, dan `MUNGIL_APK_01..10_API_KEY`; `MUNGIL_AI_ROTATION_ENABLED` dan `MUNGIL_AI_ROTATION_CATALOG` juga tersedia. Nama variabel ada, tetapi nilai secret/plain env disensor saat readback; karena itu nilai, validitas, primary/fallback ordering, dan aktivasi rotasi belum terbukti.

**IN PROGRESS — rekonsiliasi PR dan urutan dependency**
- Snapshot historis: #279 — Android API 21/canonical namespace: 23 commit ahead, 0 behind; perubahan luas di Android UI/namespace dan workflow. Pada snapshot itu exact-head Android CI serta API 21 emulator gate masih ditunggu.
- #281 — AI Development Center/free-first routing: 15 commit ahead, 0 behind; menyentuh `server.ts`, `package.json`, `aiProviderRegistry.ts`, `aiPromptRouter.ts`, dan `.env.example`.
- #282 — free-provider env/SDK setup: 2 commit ahead, 0 behind; berbagi perubahan `.env.example` dengan #283/#284.
- #283 — free AI provider setup: 2 commit ahead, 0 behind; `.env.example` juga tumpang tindih dengan #282/#284.
- #284 — task-specific provider pools: 2 commit ahead, 0 behind; `.env.example` tumpang tindih dengan #282/#283. Konsolidasikan template/env documentation, jangan merge tiga cabang secara buta.
- #285 — Brave Search adapter: 14 commit ahead, 0 behind; menyentuh file registry/router/server yang juga diubah #281.
- #286 — historical technology adoption roadmap: 2 commit ahead, 0 behind; dokumentasi-only dan relatif independen, tetap wajib exact-head CI.
- #287 — Brave + Pollinations adapters: 31 commit ahead, 0 behind; compare terhadap #285 menunjukkan #287 dibangun di atas #285 (17 commit tambahan, 0 behind) dan membawa ulang file-file Brave yang sama. Urutan aman: validasi/merge #285 terlebih dahulu, lalu rebase/reconcile #287 agar perubahan Brave tidak digandakan. #281 dan #285 harus digabung secara berurutan dengan penyelesaian konflik pada registry/router/server. PR #279 dan #287 juga sama-sama mengubah `app/src/main/java/com/example/ui/screens/MultimediaAiGeneratorPanel.kt`; setelah namespace Android #279 digabung, rebase #287 dan pastikan perubahan UI tidak mengembalikan package lama.
- Status exact-head CI untuk kedelapan PR belum dapat dibuktikan dari snapshot audit ini; jangan merge hanya berdasarkan CI historis atau deskripsi PR. Delapan PR tersebut adalah inventaris sebelum audit; PR #288 (dokumen audit ini) adalah PR kesembilan dan tetap open sampai exact-head checks selesai.

**BLOCKED**
- Dependency audit independen: `bun audit` menemukan 7 advisory (2 High, 4 Moderate, 1 Low); `npm audit` pada dependency tree npm menemukan 6 (2 High, 4 Moderate). Temuan utama adalah `@lmstudio/sdk@2.1.0 → zod@3.25.76` (GHSA-mrhx-c7xc-m3w5; fixed upstream mulai Zod 4.6.6) serta `vite-plugin-pwa → workbox-build → glob/minimatch`. Jangan memaksa override Zod 4 atau major downgrade SDK/PWA tanpa migrasi API dan tes kompatibilitas (#183).
- Production HTTP smoke: custom domain `https://mungil-engine.vercel.app` mengembalikan HTTP 429 HTML dengan header `x-vercel-mitigated: challenge` (edge Bot Protection challenge), sedangkan URL deployment langsung dan branch URL mengembalikan HTTP 302 ke Vercel SSO. Ini membuktikan respons dibatasi oleh lapisan edge/deployment protection, bukan bukti kegagalan aplikasi; production health/API tetap NEEDS VERIFICATION sampai diuji melalui sesi browser yang diizinkan.
- Android Gradle/APK lokal tidak dapat dijalankan di sandbox ini karena JDK/Gradle tidak tersedia. Android CI pada baseline main sukses; pengujian fisik perangkat rendah tetap belum ada.
- Secret Vercel (termasuk MUNGIL_API_TOKEN, MUNGIL_REDIS_REST_URL/TOKEN, OAuth dan provider keys) tidak dibaca/dekripsi. Nilai, validitas, Redis atomicity multi-instance, tenant ACL, dan provider billing/spend cap belum diverifikasi.

**NEEDS VERIFICATION**
- Authenticated browser identity/session, CSRF, user/tenant/project ownership, revocation, dan distributed quota pada deployment produksi (#110).
- Remediasi dependency yang kompatibel serta audit ulang lockfile npm/Bun (#183).
- Exact-head CI, diff/review threads, dan acceptance untuk seluruh PR #279 dan #281–#287.
- Production smoke melalui jalur browser yang diizinkan, MCP, health/readiness, provider fail-closed, dan Redis fail-closed.
- Differential compiler/VM/backend fixtures, standard-library ABI, vector/matrix lowering, API 21 physical/emulator compatibility, serta performance/thermal/memory/audio soak.
- Renderer/browser chunk splitting dan ukuran bundle, serta batas memory/audio/asset streaming pada perangkat kelas rendah.

**Disposition: RELEASE HOLD.** Bukti CI dan deployment READY tidak menghapus blocker autentikasi, dependency, edge smoke, secret validation, Android API 21, dan profiling perangkat fisik. Branch protection `main` tetap tidak disentuh.


## Current execution snapshot — 10 December 2026

This is the newest live snapshot and supersedes the 8 December inventory above. Detailed Vercel testing procedure, environment blockers, canonical ownership, official references and acceptance matrix are in [Vercel Testing and Release Gates](VERCEL_TESTING_AND_RELEASE_GATES.md).

### Repository and Vercel state

- `main` HEAD: `d7c7e452fad5588531ff975c8ca0c04409eac91e`.
- Vercel `mungil-engine`: Node.js 24.x; latest production deployment state `READY`.
- 97 environment-variable entries inspected without decrypting secrets. Critical `MUNGIL_API_TOKEN`, Upstash Redis, Base44, OAuth and provider credentials are empty.
- SSO protection is enabled for protected deployment URLs. Do not weaken it for automation; use an approved protected-access method.

### Open PRs (live inventory at audit time)

| PR | Scope | Dependency / disposition |
|---:|---|---|
| #307 | Android API 21 emulator smoke | Merged as `d7c7e45`; API 21 debug/release smoke passed. Physical device profiling remains under #265. |
| #285 | Brave Search adapter | Canonical web-search adapter foundation. |
| #287 | Brave + Pollinations adapters | Reconcile Brave overlap with #285 before merge; Pollinations should be additive. |
| #284 | Task-specific AI provider pools | Depends on reviewed adapters, genuine credentials, shared quotas and health gates. |
| #283 | Provider setup and Vercel docs | Must describe only actual merged/tested provider behavior. |

### Branch-drift and overlap findings

- Compared against main SHA `d7c7e45`: PR #314 is mergeable and one commit behind current main; #287 is 31 ahead / 23 behind; #285 is 14 ahead / 23 behind; #283 and #284 are each 2 ahead / 23 behind. PR #307 is merged.
- PR #287 includes PR #285's full changed-file set and is a superset; avoid duplicate merge.
- PR #283, #284 and #287 all edit `.env.example`; consolidate entries once and validate names/targets before merge.

### Active issues

- #110 backend identity, tenant authorization, distributed quotas and spend protection.
- #183 LM Studio SDK/Zod dependency security remediation.
- #113 canonical contracts and deterministic subsystem integration.
- #114 typed Mungil language, AST, semantic analysis, Typed IR and backends.
- #121 MCP modern/legacy protocol and transport conformance.
- #134 safe project/asset/import interchange.
- #265 domain standard library and Android API 21 platform target.
- #106 quality governance and maturity evidence.

### DONE

- Vercel Sandbox clone of exact main SHA with clean initial worktree.
- Main baseline: 586 tests passed, 0 failed, 1 skipped; TypeScript check and production build passed.
- Production readiness predicate now includes API bearer configuration and shared quota availability. Production without either reports 503 from `/api/health/ready`; liveness remains separate.
- Regression coverage for fail-closed readiness and draining.
- Follow-up sandbox suite: 586 passed, 0 failed, 1 skipped; lint/type-check passed; build passed.
- Roadmap/runbook created; branch protection untouched.

### PARTIAL

- Source-level rate limiting, bounded concurrency, exact-origin policy, Bearer middleware and Upstash atomic store exist.
- End-user identity and tenant ownership are not proven by Origin/CORS or the gateway token.
- MCP modern stateless JSON path exists, but complete Streamable HTTP behavior is not accepted.
- Compiler, IR, MBIN2, VM, WASM and C99 support remain a per-target conformance matrix, not universal parity.

### IN PROGRESS

- Branch `hardening/production-readiness-gates-20261210`: production readiness correction and roadmap/runbook updates awaiting exact-head CI/review.
- Dependency-aware PR reconciliation and issue execution.

### BLOCKED

- Production token and Upstash credentials are absent from Vercel environments.
- Live provider verification is blocked by absent provider credentials.
- Preview runtime smoke requires authorized access to SSO-protected deployment URLs.
- Bun 1.4.4 `bun install --frozen-lockfile` passes. Bun 1.3.5 is older than the repository's lockfile generator.
- Vercel build event still reports TS2688 for `node` types although sandbox Bun 1.4.4 lint passes; Moving `@types/node` to production dependencies did not fix the Vercel diagnostic and was reverted; keep it development-only while the function type-resolution issue remains open.

### NEEDS VERIFICATION

- GitHub CI on exact patch head; preview deployment and authenticated HTTP smoke.
- Shared Redis ping and multi-instance quota tests after secrets are configured.
- User/tenant auth, cross-tenant denial and provider spend limits.
- Android API 21 emulator install/launch for debug and minified release APKs passes on main after PR #307. Physical low-end hardware, ARMv7/ARM64, thermal, battery and long-run performance still need device evidence.
- Bundle-size optimization: Vite `manualChunks` splits `three-vendor`, `wasm-tools`, `firebase-vendor`, `ui-vendor`, and `react-vendor`, with `Bowo3DViewport` lazy-loaded inside `GameViewport` (reducing initial entry chunk `dist/assets/index-*.js` from `1,369.50 kB` to `~108 kB` raw / `~36 kB` gzip). Live mobile browser / physical low-end device profiling remains `NEEDS VERIFICATION`.

### Local continuation updates (Node.js container)

- **Persistent Log & Debug System (`#106`):** `MungilDiagnostics` (`src/engine/diagnostics/mungilDiagnostics.ts`) now links to `PersistentBrowserLogStore` (IndexedDB with `localStorage` fallback) and confined rotating NDJSON disk storage (`src/engine/diagnostics/serverLogStore.ts` + `/api/diagnostics/logs` GET/POST/DELETE with secret/Bearer/URL redaction), surfaced in `Vault -> Tools -> Logs & Debug` (`LogsDebugPanel.tsx`) with automated conflict/anomaly detection.
- **Audio Telemetry & Combat Cues:** `sfxManager.ts` and `audio.ts` expose `playTelegraph(boss)` warning chimes, sequencer telemetry (`activeStyleId`, `chapter`, `sequencerRunning`), and throttled `onDiagnostic` hooks wired into `GameViewport`, `Bowo3DViewport`, and `SandboxViewport`. `assetManager.ts` reports Tier-0 eviction and budget rejection events to the shared diagnostics sink.
- **Kinetics Math & Procedural World Ecosystem (`#113`):** `mungilStdMath.ts` adds unconditionally stable 2nd-order damped spring-damper integration (`stepSpringDamper1D`, `stepSpringDamperVec2`), analytic swept-circle TOI (`sweptCircleToi`), and momentum-conserving elastic collision resolution (`resolveElasticCollision2D`); `proceduralEcosystem.ts` compiles deterministic seeded biomes, trophic populations, and Tier-0-validated `CanonicalSceneGraphContract` scenes.
- **2D/3D Combat & Pickup Particle Bursts:** `Bowo3DViewport.tsx` mounts a single-draw-call pooled `ThreeParticleRig` (`vfxParticles.ts`, capped at 72 Tier-0 / 120 HD) and triggers bursts on enemy defeat, Light Shard collection, melee hits, and Lantern heals; `bowoSim.ts` + `GameViewport.tsx` emit bounded glowing spark bursts on enemy defeat (`12–16` sparks) and shard collection (`12` golden/cyan sparks). Verified by unit coverage (`engine.test.ts`).
- **Playable Worlds (Offline-First + Genie 4 WebRTC):** `src/engine/playableWorld.ts`, `UnifiedMediaStudio.tsx` (`Worlds` tab), and `POST /api/ai/playable-world/session` (`server.ts`) provide an instant offline interactive perspective world simulator with photo horizon projection, live text steering, `W/A/S/D`/Arrow controls, and synchronized Web Audio wind/footsteps, alongside lazy-chunked `@google/genai` (`genai-vendor`) Genie 4 (`models/genie-4`) WebRTC streaming when server `GEMINI_API_KEY` + Genie 4 access are present (`NEEDS VERIFICATION` for live online Genie 4 billing quota).
- **Mungil Language Size Optimization (`#114`):** `mungilLang.ts` adds straight-line physical-register peephole compaction (`LOADI` duplicate elision, fallthrough `JMP` pruning, and unreferenced label stripping) preserving IR/VM parity (`mungilCompact.test.ts`). Node suite verified (`604 pass, 0 fail, 1 skipped` live LM Studio test).

**Release status: HOLD.** No PR merge or production-readiness claim until required secrets, runtime checks and security acceptance are proven.

## Latest continuation — 12 December 2026, 12:06 Asia/Jakarta

- PR #372 and PR #380 are merged; PR #330 is the only open PR returned by the live open-PR search and remains Draft.
- Current comparison for PR #330 against main documentation baseline `54636296a1e993f5d9605ade0b05692d45079afd`: `diverged`, 227 commits ahead and 31 behind; merge base remains `f583e78d68c3aab04dec0979d3743962a7e8a7e6`. Its 58-file integration diff remains unsuitable for wholesale merge.
- The #380 exact-head CI passed all required source, security, Android and container checks. Cloud Run deployment itself was skipped for missing deployment configuration.
- Post-merge workflows on #380's merge commit were superseded by the subsequent documentation commit. The current documentation commit's Web/TypeScript and Android push workflows are running; poll exact run IDs recorded in the continuation audit before closing this verification loop.
- Release disposition remains **HOLD**: issue #110 production identity/tenant/CSRF/Redis/WAF/spend proof and issue #183 affected Zod 3 dependency remediation remain unresolved. The remaining open issues are #106, #110, #113, #114, #121, #134, #183, #265, #328 and #353.
- Detailed per-run activity, merge SHA, CI run IDs and next actions: [Continuation Audit](CONTINUATION_AUDIT_2026-12-12.md).


## Latest continuation — 12 December 2026, live GitHub audit

### Mainline update

- PR #388 (QA metric-integrity correction) merged by squash to `main` at `bab9cf2dac3055efde87e422bca8ffb2592524e5`. PR #384 (prompt input hardening and bounded Unicode truncation) merged at `6ff6ecc4c9f7d04f6c51a7d308dc3747fca2c3d9`. PR #381 (procedural PBR surface maps) merged at `d86f396cc685b4eff819a842349849d13ca22731`. Exact PR-head Web/TypeScript, Android/API 21, instrumentation, individual CodeQL analyzers and Dependency Review checks passed; Cloud Run image smoke passed where configured, while actual deployment was skipped because deployment configuration is unavailable. Post-merge checks for current main `d86f396cc685b4eff819a842349849d13ca22731` were pending at the latest audit; do not report post-merge CI as green until they complete.
- PR #388 removes draw-call estimate clamping and prevents an over-budget or invalid estimate from being reported as repaired/passing. Touch-target QA now evaluates the supplied size rather than clamping it. Issue #386 records this one acceptance item as complete; its orchestration, retry/resume, approval and evidence-report requirements remain open.
- PR #384 rejects malformed prompt input/profile values and truncates Unicode code points without splitting surrogate pairs. The follow-up also bounds temporary allocation rather than materializing every code point in a huge brief.
- PR #381 adds deterministic CPU-side PBR surface maps with bounded texture dimensions and explicit caller-owned disposal. The continuation corrected the documented peak typed-array storage to approximately 2.25 MiB at 256×256.

### Current open pull requests

| PR | Current head | Status / next gate |
|---:|---|---|
| #381 | `39330887094d1a8840b503241c8cd28454d7e2ce` | Merged at `d86f396cc685b4eff819a842349849d13ca22731`; post-merge current-main checks pending. |
| #383 | `d8b6795e70efb043b4588c41edb5b0eb4d7d64b9` | Draft. Production prompt-generator standard; exact-head checks completed successfully by individual jobs, aggregate CodeQL is neutral. |
| #384 | `e480e09072f7c3fac5844d315418f005e528de7b` | Merged at `6ff6ecc4c9f7d04f6c51a7d308dc3747fca2c3d9`. |
| #385 | `f8d5c06746d5c5d56bb2f40d25a5069d006c92d1` | Draft. GLB JSON-chunk and self-contained SVG signature checks strengthened; exact-head CI newly triggered. |
| #387 | `29199ecbdbd510ce07a741c64f84089fad842f98` | Draft, stacked on #383. Only the Gradle submission check is present at the latest audit; re-target to current `main`, revalidate all links/diffs and obtain full exact-head CI after #383 lands. |
| #330 | `ab0ad313377ebc1fcd6faab2cda858253d92dd6a` | Draft integration workspace; 58 files, 227 commits ahead and 33 behind current main, merge base `f583e78d68c3aab04dec0979d3743962a7e8a7e6`. Do not force-merge; extract only independently validated remaining units. |

PRs #381, #384 and #388 are merged. Remaining open PRs are #330, #383, #385 and #387. #383 remains under exact-head CI; #387 is still stacked on #383's earlier head. No PR is marked merge-ready solely because its branch reports mergeable.

### Current open issues

The live open-issue inventory contains 12 items: #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382 and #386. These are genuine unfinished acceptance tracks, not backlog labels to close administratively.

- #382: prompt profiles and byte-integrity primitives exist, but full provider execution, modality-specific decoding/import validation, bounded repair and prompt-to-playable acceptance remain incomplete.
- #386: QA integrity is corrected in #388; DAG validation, bounded task scheduling/retries, cancellation, persistence/checkpoint resume, human approval and auditable run evidence remain incomplete.
- #183 remains a dependency security blocker: the LM Studio SDK still resolves affected Zod 3; do not force an incompatible Zod 4 override or suppress the advisory.
- #110 remains a production security blocker until actual deployment secrets, identity/tenant authorization, multi-instance quota behavior, edge protection, provider spend caps and production smoke evidence are available.
- #121 remains partial: the bounded stateless JSON POST core exists; full Streamable HTTP/SSE, resumability, task lifecycle and independent conformance are not proven.
- #114/#265 remain partial: the existing typed language, Typed IR, MBIN2, WASM and C99 foundations must be extended without parallel compiler/VM owners; broad type/domain standard-library and device conformance remain unfinished.
- #113/#134/#328/#353 require their own source-backed compatibility and end-to-end acceptance; see each issue for its current verified scope and blockers.
- #106 remains the quality-governance umbrella; branch protection/ruleset changes remain intentionally out of scope and untouched.

### Continuation discipline

Continue in dependency order: inspect all open PRs (including Draft and stacked branches), review exact diffs and commit-specific checks, merge only complete slices, then audit each open issue against source/runtime behavior and close only with acceptance evidence. Preserve MBIN2 v2, Typed IR/WASM Host ABI v1, C99 ABI v1 and Android API 21. Never infer runtime completion from documentation, a successful build, or a provider descriptor. This log is the latest snapshot; refresh it after each merge, issue transition and CI completion rather than treating it as a static completion claim.


### Merge follow-up — 12 December 2026

- PR #384 merge: `6ff6ecc4c9f7d04f6c51a7d308dc3747fca2c3d9`.
- PR #381 merge: `d86f396cc685b4eff819a842349849d13ca22731`.
- Main HEAD is now `d86f396cc685b4eff819a842349849d13ca22731`; poll its exact merge-commit checks before certifying post-merge CI. PR #383's documentation baseline now includes the merged PBR/prompt changes in live main, so its mergeability must be recalculated before merge. PR #387 remains stacked on the earlier #383 branch head and must be reconciled only after #383 lands.


## Latest continuation — 12 December 2026, post-PR #383 merge

**Repository main HEAD at this rebase:** `647b9e14c14470e54f8e767e2ee3de369b5fa664`. PR #385 (artifact byte/signature integrity) merged at `3c1443b3a36634bec389887cb9fa76e19baed12e`; PR #389 (constructive drawing specialist guidance) merged at `647b9e14c14470e54f8e767e2ee3de369b5fa664`. Earlier merges #383, #388, #384 and #381 remain in main.

### Historical pull-request inventory

There are **3 open PRs** at this audit:

| PR | Status | Verified next step |
|---:|---|---|
| #330 | Draft integration workspace | Divergent integration branch. Do not wholesale merge. Extract only useful deltas after canonical-owner comparison. |
| #387 | Draft procedural workflow reference | Directly targets latest main; exact-head CI and final cross-link review are the remaining gates. |
| #390 | Draft humanoid semantic PBR | Directly targets latest main; deterministic region segmentation, map lifecycle and exact-head runtime/Android CI are under validation. |

PRs #381, #383, #384 and #388 are closed/merged. Do not close #330 solely to reduce the open PR count; its unresolved delta must be reconciled or explicitly superseded with evidence.

### Historical open-issue inventory

There are **12 open issues**: #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382 and #386. These are implementation/acceptance workstreams, not administrative backlog.

- #382: prompt generation end-to-end remains partial. #384 prompt hardening is merged; #385 artifact integrity work remains in review. Provider execution, modality decoding/semantic validation, engine import, bounded repair and prompt-to-playable acceptance still need evidence.
- #386: PR #388 fixed the QA false-pass defect. DAG validation, bounded orchestration/retries, cancellation, durable checkpoint/resume, approval and auditable run reports remain open.
- #183/#110: dependency vulnerability and production identity/tenant/CSRF/Redis/WAF/spend controls remain security blockers.
- #114/#265: extend the existing frontend/Typed IR/MBIN2/WASM/C99 foundations without duplicating compiler/VM owners; broader type and domain standard-library parity remain incomplete.
- #121/#113: MCP transport conformance and canonical cross-subsystem deterministic contracts still need implementation/evidence.
- #134/#328: cross-engine importer fidelity, asset I/O, resumability, lifecycle and platform adapters are not fully accepted.
- #353: Compose/Android/Kotlin/CodeQL toolchain compatibility is unresolved; do not bypass AAR metadata or weaken CodeQL.
- #106 remains the governance umbrella and must only close when its full security/reliability/performance acceptance matrix is satisfied.

### Compatibility and release posture

Preserve MBIN2 v2, Typed IR/WASM Host ABI v1, C99 ABI v1 and Android API 21. A source build, schema contract or image smoke does not establish physical device performance, live deployment, vendor credentials, console certification or full playable generation. Release disposition remains **HOLD** while security/runtime acceptance blockers remain.

Refresh this snapshot after each merge/issue transition and use exact current commit SHA for every CI claim. Do not mark issues complete or remove open PRs without test/runtime evidence.


- PR #387 was retargeted directly to `main` after its original stacked dependency #383 merged. The branch now has a single-parent base on current main; its exact PR workflow must be triggered and inspected before merge.


### Post-#385 / #389 merge reconciliation

Current main HEAD: `647b9e14c14470e54f8e767e2ee3de369b5fa664`. PR #385 is merged and its narrow actual-byte descriptor/SHA/signature gate is now in main; GLB JSON chunks must contain glTF asset version 2.0 and malformed descriptors are rejected. PR #389 is merged and the prompt-aware constructive planner now has specialist guides with bounded prompt work and safe-integer seed validation. #387 and #390 are rebased directly onto this mainline; their CI must run against their new head commits. The active issue inventory remains 12; no issue was closed by these merges because byte validation and prompt guidance are only partial portions of their broader end-to-end acceptance.

### Container continuation audit & focused PR partitioning (2026-12-12)

Observed workspace changes verified against source, tests and local Node/GCC/Python/ESLint toolchains (snapshot workspace has no `.git`, `gh`, Gradle/JDK, or live Vercel/GitHub API access; remote CI, Android JVM/APK, physical device, and live Cloud Run/Vercel verification remain `NEEDS VERIFICATION`):

1. **PR Slice A — Security, Diagnostics, Readiness & AI Fail-Fast**:
   - **Implemented & Tested:** `src/engine/decisionJudge.ts` rejects embedded credentials and non-global IPv4/IPv6/local/internal HTTPS hosts; `server.ts` `/api/ai/lm-studio/complete` fails fast with HTTP `400` on empty `messages: []` before SSE headers; `src/engine/diagnostics/serverLogStore.ts` enforces strict monotonic log sequence numbers across server/client writes and disk reloads (repairing duplicate sequence `28` in `logs/mungil-diagnostics.ndjson`); `server.ts` `/api/health/ready` deduplicates identical degraded log records within a 60s cooldown while preserving unconditional `503` readiness status.
2. **PR Slice B — Asset Staging & Cross-Platform I/O (#328, #134)**:
   - **Implemented & Tested:** `src/engine/assetStaging.ts` unifies OBJ `mtllib` and MTL `map_*`/`bump` texture path resolution with strict package-relative path confinement, rejecting traversal, encoded separators, remote URLs, and cross-directory basename guessing, and reporting missing `.mtl` texture dependencies.
3. **PR Slice C — MCP Transport Conformance (#121)**:
   - **Implemented & Tested:** `server.ts` `/api/mcp` and `src/engine/mcpRouter.ts` add `Vary: Accept, MCP-Protocol-Version, Mcp-Session-Id`, validate control chars and session protocol-version consistency, pass the negotiated `protocolVersion` to `readMcpResource`, and reject `2026-07-28` / malformed protocol headers on `DELETE /api/mcp`. SSE GET resume/`Last-Event-ID` and task cancellation remain partial/open.
4. **PR Slice D — Canonical Contracts, Compiler, Language & Math (#113, #114, #265)**:
   - **Implemented & Tested:** `src/game/contractsAndMcpStdio.test.ts` extends `conformance_v1.json` validation to `geometry2d` (`normalizeVec2`, `intersectSegments2`), `math3dVectors` (`normalizeVec3`, `multiplyQuat`, `intersectRayAabb`), and MNG1 v2 CRC parity alongside ASan/UBSan C99 test binaries (`test_mungil.c`, `test_linear_algebra.c`, `test_numerics.c`, `test_number_theory.c`).
5. **PR Slice E — Docs & Android Dependency Guardrails (#353)**:
   - **Implemented (Android Gradle verification `NEEDS VERIFICATION`):** `README.md` (`cloudSaves/{saveId}`), `docs/ROADMAP_AND_STATUS.md` issue inventory parity, and `.github/dependabot.yml` Gradle `ignore` rules holding Kotlin `>= 2.3.0`, Compose BOM `>= 2025.12.00`, and `core-ktx >= 1.17.0` without disabling CodeQL or AAR metadata checks. All 12 issues remain open pending their broader end-to-end and device/deployment acceptance gates.
6. **Follow-Up Hardening & Cross-Platform Alignment (`2026-12-12`)**:
   - **#328 & #134 (Asset I/O & Archive Importer Round-Trip — Implemented & Tested):** Added `.mungil-bundle.zip` archive detection (`sniffEngineArchiveBytes` for ZIP/PK, MNG2/MBIN2, JSON) and bounded multi-entry ZIP round-trip parsing (`importEngineArchiveFile` via `importProjectBundleArchive` + `Stage 1` archive size/entry/UTF-8 guards, zero synthetic script execution) in `src/engine/projectImporters.ts`, wired ZIP + `.json`/`.gd`/`.tscn`/`.unity` file acceptance in `InspectorSavePanel.tsx`, and added round-trip + traversal/cap rejection tests in `src/game/projectArchiveExport.test.ts` and `src/game/referencesAndImporters.test.ts`.
   - **#113, #114 & #265 (Compiler, Math & Contract Parity — Implemented & Tested):** Synchronized `mungilStdMath.ts` with `portable-core` (`conformance_v1.json`, `numerics_conformance_v1.json`, `number_theory_conformance_v1.json`, including `normalizeVec2`, `intersectSegments2`, `pointInPolygon2`, `solveLinearSystem`, `invertMatrix4`, `rk4StepScalar`, `bezierCubic2`, `hermiteScalar`, `isPrime`, `gcd`/`lcm`/`modPow`, and `computeVector3Field`) and expanded cross-target conformance checks across `mungilStdMath.test.ts` and `contractsAndMcpStdio.test.ts`.
   - **#121 (MCP HTTP & Stdio Transport Parity — Implemented & Tested):** Aligned `tools/mcp-server.mjs` and HTTP `src/engine/mcpRouter.ts` / `server.ts` protocol negotiation (`2024-11-05`, `2025-03-26`, `2025-11-25` Streamable HTTP with `Mcp-Session-Id` + `2026-07-28` stateless mode, negotiated `MCP-Protocol-Version` validation/response headers, SSE `Accept` negotiation hints, and shared 10-tool/3-resource/2-prompt/2-skill surface) with tests in `contractsAndMcpStdio.test.ts` and `serverHttp.integration.test.ts`.
   - **#353 (Android API 21–36 & R8 Hardening — Implemented, Android Gradle/APK/Emulator `NEEDS VERIFICATION`):** Isolated `PowerManager.currentThermalStatus` (API 29) and `ConnectivityManager` `activeNetwork`/`getNetworkCapabilities` (API 23) behind out-of-line `@Keep @RequiresApi` `@DoNotInline` helpers in `ai.mungil.engine.AndroidRuntimeMonitor` and `ai.mungil.engine.legacy.DeviceProfiler`, added targeted `@Keep`/`InnerClasses,EnclosingMethod` rules in `app/proguard-rules.pro` without package-wide keeps, and synced stale `"SDK 24-36"` UI/validator labels in `Catalogs.kt`, `ArtStyles.kt`, `legacy/ArtStyles.kt`, and `StudioServicesExportTabs.kt` to `minSdk 21` (`SDK 21-36`). Android Gradle unit tests, debug/release APK builds, API 21/36 instrumentation, and remote GitHub CI remain `NEEDS VERIFICATION` because this container has no JDK/Gradle/Android SDK CLI or `.git`/root Gradle wrapper.

6. **Follow-Up Hardening & Cross-Platform Alignment (`2026-12-12`)**:
   - **#328 & #134 (Asset I/O & Archive Importer Round-Trip — Implemented & Tested):** Added `.mungil-bundle.zip` archive detection (`sniffEngineArchiveBytes` for ZIP/PK, MNG2/MBIN2, JSON) and bounded multi-entry ZIP round-trip parsing (`importEngineArchiveFile` via `importProjectBundleArchive` + `Stage 1` archive size/entry/UTF-8 guards, zero synthetic script execution) in `src/engine/projectImporters.ts`, wired ZIP + `.json`/`.gd`/`.tscn`/`.unity` file acceptance in `InspectorSavePanel.tsx`, and added round-trip + traversal/cap rejection tests in `src/game/projectArchiveExport.test.ts` and `src/game/referencesAndImporters.test.ts`.
   - **#113, #114 & #265 (Compiler, Math & Contract Parity — Implemented & Tested):** Synchronized `mungilStdMath.ts` with `portable-core` (`conformance_v1.json`, `numerics_conformance_v1.json`, `number_theory_conformance_v1.json`, including `normalizeVec2`, `intersectSegments2`, `pointInPolygon2`, `solveLinearSystem`, `invertMatrix4`, `rk4StepScalar`, `bezierCubic2`, `hermiteScalar`, `isPrime`, `gcd`/`lcm`/`modPow`, and `computeVector3Field`) and expanded cross-target conformance checks across `mungilStdMath.test.ts` and `contractsAndMcpStdio.test.ts`.
   - **#121 (MCP HTTP & Stdio Transport Parity — Implemented & Tested):** Aligned `tools/mcp-server.mjs` and HTTP `src/engine/mcpRouter.ts` / `server.ts` protocol negotiation (`2024-11-05`, `2025-03-26`, `2025-11-25` Streamable HTTP with `Mcp-Session-Id` + `2026-07-28` stateless mode, negotiated `MCP-Protocol-Version` validation/response headers, SSE `Accept` negotiation hints, and shared 10-tool/3-resource/2-prompt/2-skill surface) with tests in `contractsAndMcpStdio.test.ts` and `serverHttp.integration.test.ts`.
   - **#353 (Android API 21–36 & R8 Hardening — Implemented, Android Gradle/APK/Emulator `NEEDS VERIFICATION`):** Isolated `PowerManager.currentThermalStatus` (API 29) and `ConnectivityManager` `activeNetwork`/`getNetworkCapabilities` (API 23) behind out-of-line `@Keep @RequiresApi` `@DoNotInline` helpers in `ai.mungil.engine.AndroidRuntimeMonitor` and `ai.mungil.engine.legacy.DeviceProfiler`, added targeted `@Keep`/`InnerClasses,EnclosingMethod` rules in `app/proguard-rules.pro` without package-wide keeps, and synced stale `"SDK 24-36"` UI/validator labels in `Catalogs.kt`, `ArtStyles.kt`, `legacy/ArtStyles.kt`, and `StudioServicesExportTabs.kt` to `minSdk 21` (`SDK 21-36`). Android Gradle unit tests, debug/release APK builds, API 21/36 instrumentation, and remote GitHub CI remain `NEEDS VERIFICATION` because this container has no JDK/Gradle/Android SDK CLI or `.git`/root Gradle wrapper.



## Web project continuation — 17 December 2026

- **Web restoration:** PR #427 merged to `main` as `ff1adf63f774a6879843a2bc1dc6eb17fb2d1cd2`. The post-merge Web CI completed successfully; API token tests and Cloud Run image build/smoke workflow completed successfully. Actual production deployment was not performed because deployment configuration is unavailable. The Android CI run triggered by that merge failed; Android implementation remains outside this Web-only workstream.
- **CI efficiency:** PR #428 merged as `5e7ad4e8338cde28dc8e88104fc2223f8b063453`. Android-specific path filters now apply to both `pull_request` and `push` events, so Web-only changes do not schedule Android CI. Android CI remains enabled for Android/Gradle source changes.
- **Testing policy for the remaining Web roadmap:** use lightweight, task-focused verification by default: run the directly relevant test or smoke path, type-check/build only when affected, and verify the primary user-visible flow. Record a concise pass/fail result and move to the next roadmap item. Avoid repeated full-matrix or exhaustive regression runs for small isolated changes. Retain targeted minimum security checks when a change touches authentication, authorization, tenant/resource isolation, secrets, persistence, file import, or external service boundaries. Do not represent unverified production deployment or unresolved critical security defects as complete.
- **Current known work:** PR #426 remains a draft reconciliation workspace; compare remaining changes against current `main`, extract only genuinely unique Web improvements, and retire duplicates. PR #330 remains a draft ecosystem integration workspace and must not be bulk-merged into the Web scope. Open Web-relevant issues include #110, #113, #114, #121, #134, #183, #328, #382, #386 and #425; triage each against the current runtime and close only when its stated Web acceptance is implemented and simply verified. Android-only issues remain outside this Web workstream.

## Web continuation audit — 17 December 2026 (follow-up)

- **Current main:** `11d31f6c10bfec819659bdf74d647a0991909eb2`. Push workflow run `49885663755` is still in progress at this checkpoint. Node 22/24/26, Dependency Review, CodeQL Actions, C/C++ and Python jobs have passed; JavaScript/TypeScript CodeQL remains in progress. The prior Web CI run for PR #428 merge commit `5e7ad4e8338cde28dc8e88104fc2223f8b063453` was cancelled and is not a passing result. Do not mark the path-filter change as independently verified by that cancelled run; the current main run is the relevant follow-up.
- **Open PR reconciliation:** #426 is still Draft and GitHub reports it non-mergeable; it carries a large, divergent recovery diff and must not be merged wholesale. #330 is also Draft and remains an ecosystem integration workspace, not a Web delivery PR. Compare and extract only isolated Web deltas with clear canonical ownership and focused tests.
- **Dependency policy:** current main `package.json` has no `@lmstudio/sdk` dependency and includes the `verify:no-zod` policy command. The old `src/engine/lmStudioAdapter.ts` path is absent from main. This confirms SDK retirement in the current Web tree, not feature parity; issue #183 remains open until a dependency-free REST/SSE adapter restores the supported capabilities and the exact-main dependency scan is recorded.
- **Durable run journal:** main contains `productionRunJournal.ts` and `upstashProductionRunJournalStore.ts`, including bounded event validation, Redis Streams append/load and sequence checks. This is a reusable persistence slice, not proof that the multi-agent pipeline is durably orchestrated: issue #386 still requires wiring, idempotency, DAG validation, cancellation, partial resume and artifact-backed acceptance.
- **Historical OAuth durability finding — superseded by the current implementation:** the process-local Map-only description in this dated audit is no longer current. `src/engine/mcpOAuthServer.ts` now defines the asynchronous `McpOAuthStore`, `UpstashMcpOAuthStore` and `FailClosedMcpOAuthStore`; production selection is wired through `createProductionMcpOAuthStore()` in `server.ts`. Durable operations cover OAuth clients, authorization-code exchange, refresh-token rotation, sessions, revocation, signing-key persistence and Google OIDC state/JWKS. `src/game/mcpOAuthDurableStore.test.ts` exercises the adapter against a simulated Upstash-compatible store. This is implementation and simulated adapter coverage only: live canonical Redis secret provisioning, two independent application instances, restart/reconstruction, cross-replica concurrency/replay/revocation and production authenticated smoke tests remain unverified under #110. Do not describe OAuth persistence as process-local-only, and do not describe it as production-accepted.
- **Release decision:** HOLD. No production deployment, multi-instance OAuth persistence, live tenant-isolation test or authenticated production smoke has been verified in this checkpoint.


## Historical checkpoint correction — 17 December 2026, 14:51 Asia/Jakarta

- Latest canonical `main`: `a92aad273f32c08f8805a07de344f0ea5aabc60d` (documentation-only reconciliation commit).
- Exact `main` push workflow run **49952556542** (Mungil Web & TypeScript CI): completed successfully. Gradle Automatic Dependency Submission **49952555409** and Pages build/deployment **49952555678** also completed successfully on the same SHA.
- Open PR inventory rechecked through GitHub: #330 and #426; both remain Draft and non-mergeable. Do not bulk-merge either branch.
- Open issue inventory remains 13: #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #386 and #425.
- Correction for #183: current Web `package.json` contains `verify:no-zod`; `scripts/verify-no-zod.mjs` rejects Zod/LM Studio packages and imports. The old Web SDK files are absent on main. This removes that dependency path but does not deliver LM Studio REST/SSE capability parity; keep #183 open.
- Android `app/build.gradle.kts` still has `minSdk = 24`; API 21 remains unmet. Do not lower it until dependency/AAR/API and Firebase capability compatibility is demonstrated.
- #110 remains a production release blocker: OAuth durable transactional storage, live identity/session and tenant authorization, production CSRF/edge controls, shared Redis verification and billing limits are not proven. No secrets or production settings were changed.
- Release remains **HOLD**. This checkpoint is source CI evidence, not a live production deployment or physical-device certification.


---

## Historical continuation update — 17 December 2026, 15:00 Asia/Jakarta

- Documentation source checkpoint: `9ad93fdfa93c848c2cebdb9c765fefecbe5c884d`; exact Web/TypeScript CI run **50004749842** passed all eight jobs (Node 22/24/26, CodeQL Actions/JavaScript-TypeScript/C-C++/Python and Dependency Review).
- PR #426 was closed as **superseded, not merged**. A complete main-vs-branch tree comparison found no unique application/runtime source remaining; residual differences are documentation, workflow/configuration and research artifacts. Its branch was retained, and Android Firebase checks were not bypassed.
- Issue #425 was closed as **completed** after the Web/Android scope decision and canonical source reconciliation. Remaining API21, provider, security and generator acceptance work remains tracked separately.
- PR #431 adds portable path normalization and collision prevention at the canonical Asset Registry write boundary. It changes only `src/engine/runtime/assetRegistry.ts` and `src/game/assetRegistry.test.ts`. At this checkpoint, Dependency Review passed; Web/TypeScript, CodeQL, Cloud Run image smoke and Gradle dependency submission were still running on exact head `85a1a342ec3ccc18cb441878040f0c0c57c3c89d`. Do not merge until all required checks complete.
- Open PRs: #330 (Draft integration workspace; never bulk-merge) and #431 (focused Asset Registry hardening).
- Open issues: #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382 and #386.
- Release remains **HOLD**. #110 remains the production security blocker; #265 remains API 21 compatibility blocker; #183 remains provider capability parity work. Passing Web CI does not prove production security, live deployment, Android API21 or physical device performance.


---

## Post-merge update — 17 December 2026, 15:20 Asia/Jakarta

- Canonical main is 9f59650f006ba788931b19183e1e3430a1483e52.
- PR #432 merged as 0b8dcd7370b5d7055fdbfb2eff5a78b3dd542588. The Android workflow now always publishes the ruleset-required check contexts and uses a fail-safe source-scope classifier. Android/JVM, instrumentation and API 21 jobs continue to run for Android/Gradle/portable-core/canonical-contract changes; they report explicit skipped-success statuses for Web-only/docs-only changes. Ruleset enforcement remains active.
- PR #431 merged as 9f59650f006ba788931b19183e1e3430a1483e52. The Asset Registry now normalizes Unicode paths, rejects non-portable path segments, detects case/Unicode aliases and supports an atomic reject-vs-replace policy. Asset Workshop maps overwrite to replace and skip/keep_both to reject to prevent late-write collisions.
- Exact PR-head validation passed: PR #431 Web/TypeScript Node 22/24/26, CodeQL JS/TS/C-C++/Actions/Python, Dependency Review, Gradle dependency submission and Cloud Run image build/smoke. Actual Cloud Run deployment was skipped because deployment configuration is unavailable. PR #432 Web/TypeScript, CodeQL, Dependency Review, Gradle submission and scope-gate validation passed.
- The new pure path/collision validation tests passed. IndexedDB-dependent persistence tests remain conditionally skipped in Node CI because the Node runtime used by the workflow does not expose IndexedDB; do not state that these checks were executed against a live browser database.
- Main post-merge Web/TypeScript run 50007634199 passed all jobs; Android scope run 50007634145 passed with Android build/instrumentation/API21 jobs explicitly skipped; Gradle dependency submission 50007633211 passed; Cloud Run image build/smoke 50007634212 passed while actual backup deployment was skipped; Pages build/deployment 50007632838 passed.
- Open PRs: #330 only. Open issues: #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382 and #386.
- Release remains **HOLD**. #110 production OAuth/identity/authorization and deployment controls remain unresolved; #265 API 21 remains unmet (minSdk = 24); #183 provider parity remains open; #328 contains additional asset I/O phases beyond this merged slice.



## PR #330 tree reconciliation — 17 December 2026 (latest main comparison)

- Recompared complete, non-truncated Git trees by blob path and object SHA after PR #431/#432 integration.
- Main has 690 tracked blobs; integration branch has 669. There are 311 differing blob paths: 206 modified, 42 branch-only and 63 main-only.
- Branch-only code includes retired LM Studio SDK adapters/tests (must not restore due current no-Zod dependency policy), a second glTF package resolver, a separate zeroGc runtime, an Autonomous Game Factory implementation with overlapping prompt-playable owners, and legacy Android source/test copies.
- Main-only files include newer Firebase/App Check integration, MungilServerHub/current Android UI, SoA/prepared register VM owners, production run journal, archive export, prompt templates and the no-Zod policy guard.
- No additional branch-only code was identified as independently merge-ready in this pass. Keep PR #330 Draft; do not bulk-merge, wholesale-rebase or delete it. Extract only uniquely useful behavior after owner/dependency/API review and exact-head validation on a fresh branch from latest main.

## OAuth durable-storage continuation — 17 December 2026

PR [#443](https://github.com/bowoheru37-crypto/MungilEngine/pull/443) implements the first durable-storage slice in the existing OAuth owner: pending Google OIDC state.

- Asynchronous `McpOAuthStore` boundary and dedicated Upstash Redis REST storage.
- SHA-256 hashed state keys under `mungil:oauth:v1:google-state:`.
- AES-256-GCM encryption for OIDC nonce, PKCE verifier and pending MCP authorization data.
- Redis TTL, `SET NX` creation and Lua compare-and-consume to prevent state replay across instances.
- Existing Google authorization routes now await state persistence; storage outages return generic 503 responses.
- Production Google OIDC requires server-only `MUNGIL_REDIS_REST_URL`, `MUNGIL_REDIS_REST_TOKEN` and `MUNGIL_OAUTH_ENCRYPTION_KEY`.

This is **partial implementation only**. Dynamic clients, authorization codes, refresh tokens, sessions, revocation records, signing keys and Google JWKS cache remain process-local. PR #443 is Draft pending exact-head validation. Issue #110 remains OPEN and release remains HOLD. Real Upstash multi-process/restart validation and production secret/deployment evidence are not yet available.


## Historical PR and dependency-policy reconciliation — 18 December 2026

This section supersedes earlier point-in-time PR inventories and validation snapshots in this document.

### Canonical repository and active PRs

- Canonical repository: `bowoheru37-crypto/MungilEngine`.
- Main checkpoint reconciled: `ce8ed8ac9d1f50d5a345ed7b5443289596dc2be0`.
- Open PRs: #330 and #463.
- #458 and #462 were closed as superseded by latest-mainline implementation PR #463.
- #450 was closed as superseded by documentation PR #461.
- #452, #453 and #454 were closed as superseded by #458. They were not merged.
- #460 (self-contained glTF staging/preview) and #461 (Provider Vault security/migration contract) are merged.
- #330 remains a divergent extraction workspace; do not bulk-merge or wholesale-rebase it.
- #463 is a foundation-only implementation PR.

### PR #458 — Provider Vault foundations

- Exact head at this checkpoint: `93dd1a5235bf68689cff064404c4f156df71b43b`.
- Comparison against main: 12 commits ahead, 1 behind; GitHub reports mergeable. The intervening main commit is documentation-only and has been reconciled into this branch.
- Exact-head Web/TypeScript Node 22/24/26, Dependency Review, CodeQL JavaScript/TypeScript, C/C++, Actions and Python passed.
- Cloud Run image build and HTTP health/frontend smoke passed. Actual deployment was skipped because deployment configuration was unavailable.
- Android scope classification passed; Android build, instrumentation and API 21 compatibility jobs were skipped by path filter. Do not report these as passed.
- No review threads were open at the last inspection.
- The crypto/verifier code is not yet wired into server routes. Firebase revocation/disabled-account policy, server principal middleware, server-owned Firestore adapter, keyring provisioning, vault routes, provider request credential resolution, migration/read-back/rollback, browser secret-header retirement and Firestore rules cutover remain open.

### PR #460 — glTF staging/preview regression

- Clean branch from current main: `fix/gltf-staged-preview-self-contained`.
- Head: `1b39c5872772952ed46313097795f763060d125d`; base is `ce8ed8ac9d1f50d5a345ed7b5443289596dc2be0`.
- Changes only `src/engine/assetStaging.ts` and `src/game/assetStaging.test.ts`.
- The existing resolver's bundled bytes now become the staged model bytes consumed by the registry/preview path. The staged size is updated for quota accounting, and an oversized resolved document is excluded from commit.
- Regression test asserts the staged document contains an embedded buffer data URI and consistent size/quota accounting.
- Exact-head Web/TypeScript, CodeQL, Cloud Run and Android workflows were still running at the last poll; merge remains blocked pending their completion and review.
- This is the narrow resolution path for the unresolved glTF review comment on #330. Keep that review thread unresolved until #460 merges.

### PR #461 — Provider Vault security/migration contract

- Clean mainline-based documentation PR replacing stale-base #450.
- Head: `3ac45219458c53fd55968be45a5b257706057149`; base checkpoint `ce8ed8ac9d1f50d5a345ed7b5443289596dc2be0`.
- Adds `docs/security/PROVIDER_VAULT_SECURITY_AND_MIGRATION_CONTRACT.md`.
- Resolves the legacy `lmStudioApiToken` conflict: preserve it only as inert compatibility data during encrypted migration/read-back; do not restore the retired LM Studio SDK, adapter, endpoint or provider selection.
- Adds a source audit of current main: browser Firestore vault transport and owner rules remain active; server still consumes caller-supplied provider-secret headers; Firebase verifier/server vault routes and server Admin adapter are not implemented; Firestore database ID is non-default and must be selected explicitly.
- Draft pending review and exact-head CI.

### Zod and LM Studio dependency policy

Canonical main's dependency-policy audit confirms that `package.json` and `bun.lock` contain no `zod`, `zod-to-json-schema`, `@lmstudio/sdk`, or `@lmstudio/lms-isomorphic` dependency records/edges. `scripts/verify-no-zod.mjs` enforces manifest, lock graph, source imports and installed package checks in Web CI. Do not reintroduce the SDK or add a Zod override. Issue #183 remains open for dependency-free LM Studio capability parity and live acceptance, not for removal of an installed Zod dependency.

### Release disposition

**HOLD.** No live Cloud Run deployment, production Firestore migration, production key provisioning, Vercel secret validation, physical Itel A70 acceptance, or full Provider Vault production security acceptance is claimed.


## Mainline reconciliation — 18 December 2026 (after PR #487)

This section is the current checkpoint and supersedes older point-in-time status snapshots above where they conflict.

- Canonical main: `f7593fa3b0d773a4a29fbe9411b8b51de698e2b1`.
- PR #484 merged: media/reference-image validation and AI/provider regression-gate fixes.
- PR #487 merged: Firebase Identity Toolkit account-status checks are wired into the existing Provider Vault Firebase token boundary; legacy Firestore migration deletes plaintext source data only after encrypted server-side read-back verification; Google Sign-In redirect fallback is limited to blocked/unsupported popup environments.
- PR #485 closed as superseded by #487; it was not merged. PR #486 is an outdated documentation snapshot and must not be merged.
- PR #330 remains Draft and divergent; do not bulk-merge it. Extract only narrow, roadmap-backed changes after owner and compatibility review.
- Exact-head PR #487 checks passed: Web/TypeScript Node 22/24/26, CodeQL (JS/TS, Actions, C/C++, Python), Dependency Review, Android CI workflow and Cloud Run image build/smoke. Android workflow success does not establish physical-device/API 21 acceptance; inspect scope-skipped jobs before claiming compatibility.
- The Provider Vault implementation is materially advanced, but release remains **HOLD** until Firebase/Redis/keyring production configuration is verified, non-production migration/read-back/rollback evidence is recorded, and production deployment is independently verified. No live production migration or deployment is claimed.
- Issue #110 remains OPEN until the above security and operational gates pass.


## Mainline reconciliation — 19 December 2026 (after PR #504)

This checkpoint supersedes older status snapshots above where they conflict.

- Canonical `main`: `069d7399c053ac89d451e5d014c819b67166a864`; PR #504 merged a one-file `bun.lock` correction after removal of the LM Studio SDK from `package.json`. The stale 17 lock entries were removed; no dependency upgrade or SDK restoration was introduced.
- Local validation with Bun 1.4.5: `bun ci` passed (659 installs across 759 packages, no lockfile changes); `verify:no-zod`, TypeScript/lint and Vite production build passed; full suite reported 919 tests, 913 passed, 0 failed, 6 skipped.
- Exact-head PR #504 checks passed Web Node 22/24/26, CodeQL C/C++, Python, Actions and JavaScript/TypeScript, Dependency Review, and Cloud Run image build/smoke. Post-merge main Node 22/24/26, C/C++, Python, Actions and Dependency Review passed; JavaScript/TypeScript CodeQL was still running at this checkpoint. Android scope check passed; platform compile/instrumentation jobs were skipped because the change was lockfile-only. Cloud Run image build/smoke passed; actual deployment was skipped because deployment configuration is absent.
- Canonical Vercel project `mungil-engine` production deployment `dpl_EsMbfEAHSqF4hexiriFzgFGCizoQ` reached READY. Build logs confirm Bun 1.4.4 frozen install checked 659 installs across 759 packages without changes and Vite build completed. `mungil-engine.vercel.app` is verified as the production domain.
- Vercel production/preview settings were provisioned or updated for `MUNGIL_API_TOKEN`, `MUNGIL_OAUTH_ENCRYPTION_KEY`, `MUNGIL_PROVIDER_VAULT_KEYRING`, `MUNGIL_REDIS_REST_TOKEN`, `FIREBASE_WEB_API_KEY` and `MUNGIL_UPSTREAM_AI_HOURLY_CAP=120`; `MUNGIL_REDIS_REST_URL` was already set. Secret values are not recorded in repository files or logs.
- External `/api/health` and `/api/health/ready` probes received HTTP 429 from Vercel Security Checkpoint (`x-vercel-mitigated: challenge`) before the application handler. Runtime readiness is INCONCLUSIVE; do not disable or bypass the firewall to make a probe pass.

**Release disposition: HOLD.** `GEMINI_API_KEY` remains missing although the strict production environment contract requires it; Google OAuth client secret is not configured; live authenticated readiness, multi-instance Redis behavior, durable OAuth, CSRF, per-user/tenant/project authorization, edge WAF/DDoS controls and provider billing caps remain unverified. Issue #110 stays OPEN. PR #330 remains Draft and must be reconciled selectively; no speculative bulk merge or branch deletion is authorized by this checkpoint.

## Live inventory reconciliation — 19 December 2026 (after PR #505)

This is the latest live GitHub inventory snapshot and supersedes earlier PR-count, divergence-count and main-SHA statements above where they differ.

- Canonical `main`: `db87392dec9e02bc9ca8a2369f65743308b7be80` (`docs: record 19 December production audit and release gates`), parent `069d7399c053ac89d451e5d014c819b67166a864`.
- **Open pull requests: 1.** PR #330 only. It remains OPEN + DRAFT, based on `main`, head branch `integration/unified-engine-ecosystem-2026-12`, head SHA `e4c67b0e2b5265fa0c7c48fffd33bd4507cdae91`.
- **Open issues: 13.** #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #386 and #445. None was closed or reopened during this audit; each retains its own acceptance scope.
- Fresh GitHub compare for PR #330 against current `main`: **230 commits ahead / 184 behind**, merge base `f583e78d68c3aab04dec0979d3743962a7e8a7e6`, 58 changed files, 5,157 additions and 223 deletions. GitHub reports `mergeable=false`. Earlier 175/177-behind values are historical and no longer current.
- PR #330 head validation evidence is incomplete: the current head exposes one completed `submit-gradle` check with success; the commit status endpoint reports `pending` with zero legacy status contexts. No complete exact-head Web, Android, CodeQL, Dependency Review and Cloud Run matrix is currently evidenced. Older PR review/check results refer to older head SHAs and must not be reused as current validation.
- No merge, close, rebase, force-push or branch deletion was performed. PR #330 remains an extraction/reference workspace, not a bulk integration candidate. Compare each remaining candidate with the latest canonical owner on `main`; promote only a proven, roadmap-backed gap through a narrow latest-main PR with exact-head tests.
- Audit comments recording this inventory were added to PR #330, Issue #445 and Issue #106. Issue #110 remains OPEN and release remains **HOLD** under its documented production security gates.

### Current release and quality disposition

Source CI, local test suites and a READY Vercel build do not establish live production acceptance. The latest recorded production probe was intercepted by the Vercel Security Checkpoint (HTTP 429) before the application handler; runtime readiness is inconclusive. Multi-instance Redis/OAuth/Provider Vault behavior, end-user tenant/project authorization, CSRF, edge WAF/DDoS protection, provider billing caps, missing production credentials and authenticated production smoke remain release gates under #110. Android API 21 and physical Itel A70 performance acceptance must not be inferred from Web-only or scope-skipped Android workflows.

Preserve Android API 21 as the product target, MBIN2 v2 and the existing Mungil Host ABI. Do not add duplicate parser/runtime/pipeline/registry/orchestrator owners, and do not delete historical branches merely to reduce branch count.


## PR #330 source-level reconciliation — 19 December 2026

A follow-up audit compared the exact PR #330 head (`e4c67b0e2b5265fa0c7c48fffd33bd4507cdae91`) with current canonical main source, not only filenames.

### Candidate work already integrated through focused PRs

- #460 merged glTF package staging. Main `src/engine/assetStaging.ts` owns `resolveGltfWithCompanions()` and stores the returned `bundledBytes` in staged records with corrected size/quota accounting. This fixes the previously reviewed discarded-resolver-result defect. The separate `src/engine/gltfPackageResolver.ts` from #330 is absent on main and must not be copied over the canonical implementation.
- #490 merged bounded zero-GC ECS and prepared MBIN2 VM. Current main owns `src/engine/runtime/zeroGc.ts`; the #330 version is an older variant.
- #491 merged bounded Autonomous Game Factory. Current main owns `src/engine/autonomousGameFactory.ts`; the issue #386 durable journal/replay/resume work remains open.
- #492 merged secured Pollinations image provider adapter. Current main `aiProviderRegistry.ts` and `imageGenerationProviders.ts` already include the provider.
- #500 merged seeded creative art direction into the existing `generators.ts` owner; issue #382 remains open for full end-to-end generation acceptance.
- #503/#504 removed the retired LM Studio SDK from the manifest and lockfile. Issue #183 is now only a dependency-free capability-parity/product decision, not an active Zod-removal blocker.

### Current-head validation evidence (merge SHA, not older PR-head runs)

- #490 merge SHA `a47eab1cc08d5f7186552c6fb0dc2c1ce07a4861`: Web/TypeScript, Android and Cloud Run workflows succeeded.
- #491 merge SHA `ab79c89a4f93b86737b8d9b54ee60adbfa5f9476`: Web/TypeScript, Android and Cloud Run workflows succeeded.
- #492 merge SHA `a3f2c4acc8b4b782efd17efb62fdd9b073fbb746`: Android and Cloud Run succeeded; Web/TypeScript was cancelled.
- #460 merge SHA `618153bfc81dad0cdb54e047e642659c7b382200`: Cloud Run succeeded; Web/TypeScript and Android were cancelled.
- #391 path-collision PR is closed without merge. Do not count it as landed; verify the newer mainline path/intake implementation directly.

### Corrected open-issue dispositions

- #183: prohibited LM Studio/Zod dependency removal is complete through #503/#504; keep open only for dependency-free capability parity.
- #265: Android API 21 remains a product target but is **not currently supported**. Main declares `minSdk = 24`; Firebase AI Logic 18.x requires API 24. PR #489 only enables manual API 21 workflow dispatch; #495 corrected the documentation. Keep blocked until architecture/dependency migration and actual API 21 acceptance.
- #328: #460 closes the self-contained glTF staging defect; remote resumable transfer, offline conflict handling, atomic project round-trips, bounded animated GIF, FBX/KTX2 decisions, native adapters and physical low-end testing remain open.
- #353: old #339/#340 dependency proposals are closed without merge. Current toolchain is AGP 9.1.1, Kotlin 2.2.21, Compose BOM 2025.05.00, Navigation Compose 2.9.0 and compileSdk 36. API 21 limitation remains tracked by #265.
- #382: seeded creative art direction is merged through #500; full end-to-end workflow acceptance remains open.
- #386: bounded factory orchestration is merged through #491; durable journal/replay/resume, idempotency and partial-result recovery remain open.

Comments recording these corrections were added to #330, #183, #265, #328, #353, #382 and #386. No open issue was closed based on a partial implementation.

### PR #330 final disposition

Current main has newer implementations than #330 in `assetStaging.ts`, `assetIntake.ts`, `runtime/zeroGc.ts`, `autonomousGameFactory.ts`, `aiProviderRegistry.ts`, `imageGenerationProviders.ts` and `mungilLang.ts`. The branch contains stale snapshots and a separate glTF resolver that conflicts with the current owner. Retain #330 as Draft/reference only; extract no code from it unless a newly demonstrated gap remains after a focused source/test/owner review.


## Live GitHub and Vercel recheck — 19 December 2026

This checkpoint re-reads the canonical GitHub repository and canonical Vercel project after the previous status notes. It supersedes older inventory snapshots where they conflict; it does not waive runtime acceptance.

### Canonical source and CI

- Repository: `bowoheru37-crypto/MungilEngine`; default branch `main`; audited head `da1c19500fa265d71da7f4c72e4bf65b886d3d27`.
- The latest exact-head Web & TypeScript workflow passed Node 22/24/26, CodeQL JavaScript/TypeScript, C/C++, Actions and Python, Dependency Review, and the production web build/deploy job.
- The Android workflow concluded successfully but only its `android-scope` job ran. Android JVM build/tests, emulator instrumentation and API 21 compatibility were skipped because this commit's diff was documentation-only. Do not count this as Android platform acceptance.
- Live inventory: one open PR (#330, Draft) and 13 open issues (#106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #386, #445). #330 remains a divergent extraction/reference workspace; no bulk merge or speculative branch deletion is approved.

### Canonical Vercel deployment and environment metadata

- Canonical Vercel project: `mungil-engine` (`prj_PEcAIJYV9Mc8jWNVZY68CPyxgHy6`, team `saung4`). Do not use the duplicate project `mungil-engine-nf8k`.
- Production deployment `dpl_12oiB9qRf2bcuLwUZVDfDmrkJR3Z` reached `READY` from the exact audited `main` commit above. Build logs show Vite completed and Vercel reported “Deployment completed”.
- The project inventory contains 101 environment-variable entries across 82 distinct keys. The count includes multiple target-scoped entries; it is not a count of 101 independent credentials.
- Non-secret values were read and match the canonical runtime contract: `APP_URL`, `PUBLIC_APP_ORIGIN`, `BACKEND_ALLOWED_ORIGINS`, `MCP_ALLOWED_ORIGINS` all point to `https://mungil-engine.vercel.app`; `FIREBASE_PROJECT_ID=ace-catcher-n9brs`; `FIREBASE_FIRESTORE_DATABASE_ID=ai-studio-mungilenginev7bo-ce23576e-b682-4716-a40f-ccb3c29e8bc7`; `MUNGIL_UPSTREAM_AI_HOURLY_CAP=120`. Production and preview `MUNGIL_REDIS_REST_URL` entries match `https://first-guinea-37437.upstash.io`. The development Redis URL entry is blank and remains optional for local development.
- Metadata entries exist for the production/preview Firebase Web API key, Redis token, Mungil gateway token, OAuth encryption key, Provider Vault keyring, Gemini API key, Google OAuth secret and video proxy HMAC secret. The Vercel connector returned these sensitive values with `decrypted=false` and no readable value; their presence, correctness, freshness and runtime consumption therefore remain UNVERIFIED. Never infer “valid” or “empty” from a masked/unavailable secret response.
- `GOOGLE_CLIENT_ID` is a plain variable and its value is empty in all configured targets. Server-side MCP Google OIDC remains disabled by its documented guard. This is separate from Firebase browser Google Sign-In, which uses the Firebase client configuration.
- `QSTASH_TOKEN` and `UPSTASH_REDIS_REST_URL` appear as Vercel-only entries compared with `.env.example`. Repository search found no `QSTASH_TOKEN` consumer; do not rotate or remove a token that may be shared with external workflows until its consumers are inventoried. The legacy Upstash URL alias duplicates the canonical Redis endpoint. `BASE44_API_BASE_URL` and `BASE44_APP_ID` comments describe non-secret identifiers although their Vercel type is marked sensitive; this is metadata hygiene, not a production runtime blocker.
- The latest 45-minute runtime-log query for this deployment returned no warning/error records. No successful authenticated application readiness/health smoke test was established in this checkpoint; a READY static build is not proof of live backend readiness.

### Release disposition and next acceptance gates

- **Release remains HOLD under #110.** Source CI and presence of environment entries do not establish successful secret injection or application use.
- Next evidence must include a controlled secret-safe production verifier, successful `/api/health/ready` response reaching the application handler, shared Redis atomicity/quota/fail-closed behavior across at least two independent instances, OAuth and Provider Vault persistence/restart/revocation, private-resource owner/tenant negative tests, CSRF and edge WAF/bot protections, provider-side billing caps, and owner-approved authenticated production smoke.
- Do not disclose decrypted values in logs, commits, comments or client bundles. Do not fabricate Firebase, OAuth, provider or Redis credentials to fill an empty entry.
- Historical note from the older checkpoint: Android app `minSdk` was then recorded as 24. This statement is superseded by the current verified configuration above (`minSdk = 21`); it must not be read as the present setting. Physical-device performance and thermal/GC measurements remain open.
- Continue to preserve the existing asset registry, scene/runtime contracts, MBIN2 v2 and host ABI. Extend canonical owners only; do not duplicate runtime/parser/registry/orchestrator modules.

## Asset I/O decoder reconciliation — 21 December 2026

- PR [#561](https://github.com/bowoheru37-crypto/MungilEngine/pull/561) merged to canonical `main` as `0eb23d3dee3d8852586854b43e46ab48791d45dc` (squash). It extends the existing BMP preview decoder for 16-bit and 32-bit `BI_BITFIELDS`, validates contiguous/non-overlapping channel masks, scales channel values correctly, supports explicit V3/V4/V5 alpha masks, and treats 32-bit `BI_RGB`'s fourth byte as reserved unless alpha is explicitly declared. Malformed masks fail closed.
- Regression tests cover RGB565, explicit 32-bit alpha, reserved `BI_RGB` alpha and overlapping masks.
- Exact PR-head Web Node 22/24/26, Dependency Review, CodeQL (JavaScript/TypeScript, C/C++, Python and Actions), repository security checks, production build, failover smoke and Cloud Run container build/start/health/frontend smoke passed.
- Android scope classification passed; Android build, instrumentation and API 21 compatibility jobs were skipped for this web-only change. No physical Android/Itel A70 acceptance is claimed.
- Issue #328 remains OPEN/PARTIAL. Authenticated resumable Storage transfer, durable cross-session bytes, complete scene/project round-trip and fidelity reports, FBX adapter conformance, native Android/desktop adapters and physical low-end-device validation remain separate acceptance gates.


## Canonical repository continuation — 21 December 2026 (live verification)

### Mainline and completed work

- Canonical main checkpoint: `6d6e3440ee7da1e0418170b9945118d44ef5aa5c`.
- PR #568 (`fix(go): validate Native ABI metadata and reconcile SDK status`) is merged. Its exact head `255dec1bd37d11de1e9f4d196facfcf9c68d3fbe` has successful MUNGIL Android CI, Portable Core CI and Web/TypeScript CI.
- PR #569 (`chore(android): align Gradle Wrapper and CI at 9.9.4`) is merged as the canonical main checkpoint. Post-merge Web/TypeScript, Android and Gradle Dependency Submission workflows succeeded. Android checks include JVM tests, debug/release APK assembly, API 21 emulator install/launch and GLES3 API 36 instrumentation.
- Gradle Wrapper, Android CI and Gradle dependency submission are aligned at 9.9.4 with the distribution SHA-256 pinned.
- Default-branch Gradle dependency submission run `50700381743` succeeded and its log confirms that repository dependency results were updated. This supersedes the earlier non-default-branch snapshot limitation.
- The Netty diagnostic artifact found no `io.netty` path in app debug/release runtime classpaths or inspected root/app Gradle build environments. This is scoped evidence only; reconcile the refreshed GitHub dependency inventory and packaged APK/SBOM before declaring advisories resolved.
- PR #330 was closed without merge on 20 December 2026. Its historical branch is divergent and superseded; useful changes were extracted into focused PRs or already exist on main. Do not reopen, bulk-merge or repeat its stale implementation.

### Still open — do not mark complete without evidence

- #110 production security and release acceptance: authenticated live readiness, multi-instance Redis/OAuth, tenant/resource authorization negatives, CSRF/edge controls, billing caps, secret/runtime verification and authenticated production smoke. Production remains HOLD; Vercel Security Checkpoint 429 previously prevented application-handler verification.
- #106 quality governance: remaining security, reliability, resource bounds, platform and performance acceptance.
- #113 canonical contracts and deterministic subsystem integration.
- #114 typed Mungil language: aggregate types, deterministic RNG, full common-subset cross-target differential fixtures and broader semantic/resource guarantees. Go/Python/LuaJIT adapters remain Native C ABI v1 World/Entity bindings, not `.mg` compilers or MBIN2 module runners.
- #121 MCP transport and official conformance; current JSON-RPC dispatch is not proof of complete Streamable HTTP support.
- #134 safe cross-engine/optical-media analysis and reversible mapping.
- #183 dependency-free LM Studio capability parity after SDK retirement.
- #265 domain standard library and Android API 21 platform coverage beyond current emulator checks.
- #328 authenticated resumable remote asset transfer, durable cross-session offline bytes, full scene/project round trips, format fidelity, native adapters and physical-device validation.
- #353 Android toolchain/dependency inventory reconciliation; the Gradle alignment is complete, but GitHub dependency/Dependabot/SBOM applicability must be reconciled.
- #382 prompt-to-artifact and prompt-to-playable provider acceptance.
- #386 evidence-driven durable multi-agent execution, cancellation, idempotency and safe resume.
- #445 Google AI Studio push governance against canonical main.

### Execution rule

Do not repeat already merged and tested work (#567, #568, #569 and prior focused merges). Continue with source-level gap analysis and exact acceptance evidence for the remaining issue owners. Preserve MBIN2 v2, Typed IR/WASM Host ABI v1, C99 ABI v1, Android API 21 and the existing canonical parser/compiler/runtime/asset registry/provider router/orchestrator. Optimize incrementally only after the affected functional and security acceptance gates pass; record before/after benchmarks and regression checks. No broad PR #330 merge, speculative branch cleanup, branch-protection mutation or production release approval is authorized by this checkpoint.


### Exact-main CI poll — 21 December 2026

- On `657d565e3816f6edb4fdeb576941125f5b4a1f5a`, Mungil Web & TypeScript CI run `50729011633` completed successfully. Node 22, 24 and 26 jobs passed; Dependency Review passed; CodeQL JavaScript/TypeScript, Python, Actions and C/C++ jobs passed; production build, unit tests, TypeScript, lint, Firestore rules lint, repository security scan and cross-platform static analysis passed.
- MUNGIL Android CI run `50729011628` remains PENDING with no jobs started at the latest poll. Do not mark this exact-main checkpoint fully green until Android completes. Prior Android API 21 evidence belongs to the earlier PR #569 merge SHA and is not a substitute for the latest exact-main run.
- This is a documentation-only commit; no source/runtime behavior changed.


## Repository integration checkpoint — 21 December 2026

### Canonical main and focused cloud-save fix

- Canonical main before this integration was `afc77ab49d0dd47051f31b553a21d57dd641e7a6`.
- PR #574 (`fix/cloud-save-stale-subscription-guard`) was two commits ahead and zero commits behind main. Its exact head `ad91505bcd39f7b63c5c6f58e0e255b80423949b` passed Web/TypeScript CI run [50735932524](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/50735932524), Android CI run [50735932589](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/50735932589), and Cloud Run Backup Deployment run [50735932554](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/50735932554). The focused change invalidates stale remote subscription callbacks across account switches/disposal and adds a queued-callback regression test. It was squash-merged as `f11a5080695561f243af165aa2ad704821fdc96c`. This is a cloud-save lifecycle fix, not live Firebase/Storage or cross-tenant production acceptance.

### Branch inventory

- A complete paginated branch-name inventory returned **569 unique branches**: 64 `backup/*` branches and 505 other branches including `main`. Prefix counts: 158 `feat/*`, 131 `fix/*`, 101 `docs/*`, 64 `backup/*`, 21 `feature/*`, 14 `chore/*`, 11 `maintenance/*`, 11 `security/*`, 9 `test/*`, 7 `audit/*`, 6 `ci/*`, 6 `integration/*`, 6 `refactor/*`, 5 `perf/*`, 5 `research/*`, 3 `codex/*`, 2 `dependabot/*`, 2 `hardening/*`, and single-branch categories `recovery/*`, `restore/*`, `roadmap/*`, `web/*`, plus three unprefixed names.
- This is an inventory, not a claim that all 569 branch diffs have been reviewed or merged. Preserve backup branches as recovery evidence. Do not bulk-merge or delete branches based on naming or age. Each non-backup branch still requires comparison with current main, unique-diff inspection, issue/PR mapping, license/security review where relevant, and exact-head CI before integration.

### Documentation PR disposition

- PR #571 remains open/draft. Its exact head `377d2c2aeddbf76327f5946807709f89634ea5ba` passed Web/TypeScript run [50732730968](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/50732730968) and Android run [50732730974](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/50732730974), but the branch diverged from main (four commits ahead, two behind; merge base `6f7c8d3dfce6364fae7658267d30d206ff951b6c`). Its GHCR evidence is explicitly historical for that SHA, not proof that the later current main SHA has the same image publication or registry ACL state. Reconcile the evidence on a fresh mainline branch; do not merge the stale branch as-is.

### Remaining integration and release gates

- #110 remains OPEN / PARTIAL: two-process non-production Redis/OAuth acceptance, revocation/concurrency, cross-tenant authorization negatives, CSRF/edge protection, billing caps, secret/runtime verification and authenticated Vercel handler health are not all proven. Preserve production HOLD.
- #113, #114, #121, #328, #382 and #386 remain evidence-gated. Continue extending canonical contract/compiler/MCP/asset/generation owners; do not introduce duplicate registries, runtimes, compilers, routers or orchestrators.
- The branch inventory does not authorize speculative deletion, force-push, branch-protection changes, paid infrastructure provisioning or production secret rotation.


## CI job-level interpretation correction — 21 December 2026

A workflow-level `conclusion: success` must not be described as Android build/test success when the Android workflow's jobs were skipped by the scope gate. The following exact-head job results were inspected:

- PR #574 head `ad91505bcd39f7b63c5c6f58e0e255b80423949b`, Android run [50735932589](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/50735932589): `android-scope` PASS; `android`, `android-instrumentation` and `android-api21-compatibility` SKIPPED. Web run [50735932524](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/50735932524) passed Node 22/24/26, all four CodeQL jobs and Dependency Review. Cloud Run Backup Deployment run [50735932554](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/50735932554) passed.
- Post-#574 main SHA `f11a5080695561f243af165aa2ad704821fdc96c`, Android run [50747952794](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/50747952794): `android-scope` PASS; Android build, instrumentation and API 21 compatibility SKIPPED. Web run [50747952742](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/50747952742) passed Node 22/24/26, CodeQL and Dependency Review; Cloud Run Backup run [50747953061](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/50747953061) passed.
- PR #575 documentation head `83938abb459b51e952768dc9891531133f7d6eda`, Android run [50748134689](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/50748134689): scope PASS; Android build, instrumentation and API 21 compatibility SKIPPED. Web run [50748134650](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/50748134650) passed Node 22/24/26, CodeQL and Dependency Review.
- Post-#575 main SHA `e72124015e3d45f405a4689e360974dfba207386`, Android run [50748541117](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/50748541117): scope PASS; Android build, instrumentation and API 21 compatibility SKIPPED. Web run [50748541165](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/50748541165) was still in progress at this checkpoint.

These skips are consistent with documentation/Web-only or cloud-save-only diffs that do not touch Android paths. They are not Android failures, but they are also not Android test passes. Preserve Android/API 21 acceptance as unverified until an Android-scoped change or explicit workflow dispatch runs the actual build, JVM, instrumentation and API 21 jobs. Physical low-end device performance remains a separate gate.


## Post-PR #577 live checkpoint — 21 December 2026

- Canonical `main`: `68794eb8c7065792e702a976af50b5d6a882eb7e` (PR #577 squash merge). PR #577 is closed/merged; the repository currently has no open pull requests at this checkpoint.
- Exact-main Web/TypeScript push run `50759497584`: Node 22/24/26, Dependency Review, CodeQL C/C++, Python and Actions completed successfully; CodeQL JavaScript/TypeScript was still running at the latest poll. Do not mark the whole Web workflow complete until that job and the workflow finish.
- Exact-main Android run `50759497353`: `android-scope` passed; Android build, instrumentation and API 21 compatibility were skipped because this was a documentation-only change. This is not an Android build/test pass.
- Paginated GitHub branch inventory returned 572 branch refs (including `main`) across six pages. This is an inventory only, not a full diff audit. Keep backup branches intact; do not bulk merge or delete stale/diverged refs.
- Focused comparison against current `main`: canonical contract schema and valid fixture on `feat/issue-113-canonical-contracts-v1` are byte-identical to main; the old Mungil bytecode property-test branch is superseded by a more extensive mainline test; the old MCP modern-protocol branch is materially behind current transport/security handling; the historical asset ZIP branch lacks the current CRC/descriptor collision guard; the historical durable-run-journal branch has adapter source and tests byte-identical to main. No source from these branches should be merged wholesale.
- Corrective status comments were added to #110, #114 and #386. #110 remains OPEN/PARTIAL and release HOLD. #114 remains OPEN/PARTIAL after #568/#569 merged. #386 remains open for run-owner integration, worker fencing, safe resume/idempotency and real Redis fault/concurrency acceptance; do not recreate the existing adapter.
- Next integration priority: inspect unique diffs of remaining canonical-contract/Mungil Language, MCP, Asset I/O and zero-GC branches against current main, mapping every candidate to its live issue and exact acceptance tests before creating a focused PR.



## Post-PR #579 live checkpoint — 21 December 2026

- Canonical `main`: `fe19aa7099d1e0726d963b9098f19528b4be56b6` (PR #579 squash merge: bounded read-only cross-engine project analysis). This supersedes earlier checkpoint SHAs above; retain earlier records as historical evidence.
- Open Pull Requests API returned an empty list at this checkpoint. PR #568 and #569 are merged; PR #579 is merged.
- Exact-main Web/TypeScript push run `50800040767`: Node 22/24/26, unit tests, API token tests, TypeScript, Firestore rules lint, production build, failover smoke, repository security policy scan, cross-platform static analysis, Dependency Review and configured CodeQL analyzers passed.
- Exact-main Android push run `50800040731`: `android-scope` passed, while JVM, instrumentation and API 21 compatibility jobs were skipped by path scope. This is not fresh Android/API 21 build or acceptance evidence.
- Exact-main Cloud Run run `50800040773`: production container build/start and HTTP health/frontend smoke passed; actual Cloud Run deployment was skipped because deployment configuration was unavailable.
- PR #579 introduces a bounded, read-only analyzer using the existing ZIP asset contract and path sanitizer. `projectImporters.ts` remains the conversion owner; `iso9660Inspector.ts` remains the ISO-9660 owner. It does not make full cross-engine conversion or UI availability claims.
- Issues #106, #110, #114 and #134 were reconciled with this checkpoint. #106 and #114 remain OPEN/PARTIAL; #110 remains OPEN/PARTIAL and production RELEASE HOLD; #134 remains OPEN/PARTIAL pending UI, browser/WebView, fixtures, ISO workflow, explicit mapping/loss report, reversible import/export, rollback and Android/device acceptance.
- Branch audit: several stale/diverged candidates have unique commit counts but are far behind main. BMP/GIF branches are older snapshots; current main has more extensive intake/decoder tests and must remain authoritative unless a focused diff proves a missing fix. Go SDK source files inspected on the Go ABI branch are byte-identical to main. No branch deletion or bulk merge was performed.
- Next work: reconcile unique branch diffs for Mungil Language/portable ABI, zero-GC, Asset I/O, GIF/BMP and provider-vault security against the exact main tree and live issue acceptance criteria. Keep #330 as a historical integration workspace only; do not merge it wholesale.
- Release disposition remains HOLD until #110 production security evidence, exact API 21/device acceptance, complete asset round-trip and cross-target parity are demonstrated.


## MCP legacy-session audit correction — 21 December 2026

- Canonical main before this documentation update: `9bce6672bff536296c2695fb9d99254005027cc4`; code parent: `fe19aa7099d1e0726d963b9098f19528b4be56b6`.
- Issue #121 source re-audit confirms `src/engine/mcpHttpSecurity.ts` still uses a process-local `Map` for legacy `Mcp-Session-Id` records (default 256 entries, 30-minute idle TTL). `server.ts` creates this store inside `createApp`, then performs synchronous local validation, initialization and deletion. Legacy sessions are not shared across instances and do not survive restarts.
- Modern MCP `2026-07-28` is separately stateless in `src/engine/mcpModernProtocol.ts` and rejects `Mcp-Session-Id`. Do not conflate modern stateless request handling with legacy session continuity.
- Production OAuth already has its own `UpstashMcpOAuthStore` and fail-closed configuration. It is not the legacy protocol session store; do not reuse OAuth keyspace or assume OAuth persistence solves MCP protocol-session persistence.
- Existing `src/game/mcpHttpSecurity.test.ts` covers Origin/version negotiation, not shared sessions. Two-instance/restart/TTL-touch/termination/fail-closed integration acceptance remains outstanding.
- Issue #121 updated with the precise source-level blocker and a bounded implementation plan: async session-store contract; separate versioned Upstash key namespace; opaque random IDs with hashed keys; server TTL; strict schema/size checks; bounded timeout and fail-closed production behavior; deterministic two-instance tests; separate non-production Redis staging verification.
- Exact-main workflows for `9bce667`: Web/TypeScript run `50802562176` passed Node 22/24/26, configured CodeQL and Dependency Review. Android run `50802562072` passed scope validation but skipped Android build, instrumentation and API 21 jobs because the commit was documentation-only. Do not claim new Android acceptance.
- Production release remains HOLD under issue #110. No Redis namespace, secret, production environment or application source was modified in this checkpoint.


## Prompt / generator / photoreal procedural checkpoint — 21 December 2026

- Focus remains Issue #382 (prompt-generator maturity and artifact acceptance) and Issue #386 (procedural orchestration/reference adoption). No new generator, prompt router, renderer, mesh registry or orchestration runtime is introduced.
- PR #581 remains OPEN / DRAFT against canonical `main`. Latest recorded head at this checkpoint: `41f96a0a799bbaf9f626c1476d0f152cb409e695`. It extends the existing Mungil MBIN2/Typed IR procedural kernel with a bounded planar convex control-ring surface, explicit generator-QA evidence boundaries, negative geometry tests and the expanded procedural reference/adoption document.
- `docs/ai/PROCEDURAL_WORKFLOW_REFERENCE_ADOPTION.md` now includes a selective 10-repository reference assessment, license boundaries, classical atelier construction coverage (Loomis, Vilppu, Bridgman, Hogarth, Reilly, Asaro, Notan, Gurney and perspective/material optics), a staged photoreal human/creature pipeline, geometry maturity gates G1–G8, artifact evidence levels and mobile execution boundaries.
- Existing `constructiveDrawing.ts` method names/metrics and prompt guides prove planner coverage only. They do not prove mesh/anatomy generation, rigging, photoreal rendering or accepted media output. Generator QA now explicitly labels its synthetic asset descriptors and reports `mediaArtifactBytesVerified: false`; actual media bytes must be fetched, hashed, decoded, imported and target-rendered before acceptance.
- Procedural surface remains deliberately limited to 3–16 integer points, coplanar XZ ring, bounded coordinates, strictly convex ordered winding and a triangle fan. General concave polygon triangulation, holes, 3D surfaces, UVs, tangents, skinning, terrain and full GLB export remain later gates, not completed features.
- Exact-head workflow runs for `41f96a0a799bbaf9f626c1476d0f152cb409e695` were pending at the latest poll: Android run `50852230340`, Web/TypeScript run `50852230345`, Cloud Run run `50852230453`. Earlier completed head `358886bcdc4f5804d7296fb27aef70e05b249775`: Android workflow succeeded; Web Node 22/24/26 failed at `bun ci` before unit tests because `package.json` override `glob: 14.0.9` was not reconciled into `bun.lock`; Cloud Run image build failed at the same frozen-lockfile check. Dependency Review and configured CodeQL jobs succeeded on that earlier head. Do not treat the later pending runs as passing.
- Required next actions: reconcile the manifest/lockfile through the pinned Bun version and commit the generated lockfile; rerun exact-head Web tests/typecheck/build and Cloud Run image smoke; run Android build/JVM/instrumentation/API 21 jobs on the exact code head; review the planar geometry contract; then continue general polygon triangulation and artifact-byte QA as separate, bounded changes.
- PR #581 must remain Draft until all required exact-head checks and code review pass. Production/release disposition remains HOLD.


## PR #581 exact-head CI update — 21 December 2026

- Latest PR #581 head: `6a32422b31f3e981423b7ca675e248f9b57c94f4`; PR remains OPEN / DRAFT against `main`.
- Web/TypeScript run `50852320983`: Node 22, 24 and 26 all failed at the dependency-install step before application tests, type-check or production build. Dependency Review passed. Configured CodeQL analyzers were still in progress at the latest job poll; do not report the whole workflow as passed.
- Cloud Run run `50852321006`: image build failed at Dockerfile step `RUN bun install --frozen-lockfile` with the same explicit error: `overrides in package.json changed since bun.lock was saved`. Container start and HTTP health checks were skipped.
- Android run `50852320987` was pending at the latest poll; no Android build/API 21 result is claimed yet.
- Therefore the PR has no exact-head application test/typecheck/build evidence. The lockfile must be regenerated using the repository-pinned Bun 1.4.5 toolchain and committed; do not weaken frozen-lockfile enforcement or remove the existing `glob: 14.0.9` override as a shortcut.
- PR #581 remains Draft. The procedural reference and QA evidence-boundary documentation is complete as documentation, but implementation maturity remains limited to the tested scope once CI can execute.


## Eight-direction game-asset coverage increment — 22 December 2026

- PR #581 adds an eight-direction facing contract to the existing `PhotorealismConstructionProfile`: front, front-right, right, back-right, back, back-left, left and front-left at 45-degree increments.
- Camera contract: orbit elevation presets 10°/25°/45°; 50 mm perspective default; perspective and orthographic projection; shared subject bounds and ground contact; fixed scale across directional outputs.
- Subject-facing yaw is explicitly independent of camera orbit. Pose consistency checks cover rig/bind-pose identity, near/far limb visibility, rear-view handedness and left/right landmark identity.
- Planner tests assert all eight azimuths, elevation presets, scale lock and consistency checks.
- This is a typed planner/generator contract only. It does not mean eight rendered views, sprite sheets, turntable renders, or animation clips exist yet. Actual generated image/mesh artifacts and their camera metadata must be verified.
- Gameplay animation coverage (idle, walk, run, attack, hit, jump, death, etc.) is a separate clip dimension; each clip must be evaluated across required facing directions and fixed sampling conventions.
- Latest recorded PR #581 head for this increment: `89264d0c303186110fc93342ad029df6b59c5379`. Keep Draft pending exact-head Web, Android/API 21, CodeQL/Dependency Review and Cloud Run checks. Existing Bun frozen-lockfile mismatch remains an unresolved blocker until verified fixed.


## PR #581 verification repair checkpoint — 22 December 2026

- Rechecked canonical repository `bowoheru37-crypto/MungilEngine`; default branch is `main`, base HEAD observed as `737efc9316145d8441e5a2e6825e7c4d8f19b4a6`. PR #581 remains OPEN / DRAFT against `main`; working branch is `feat/procedural-kernel-surface-fan-mainline-2026-12-21`, starting head `fe0fa5fe661cc71e7d8f9a21e923e7ddbcdd4f0c`.
- Follow-up implementation commit: `9ab5bf5e31d0b34b1ae4056a1abf0c1d2d829401` (lockfile regeneration, planner mapped-type correction, and geometry-test boundary correction).
- Reproduced the frozen-lockfile failure using the repository-pinned Bun 1.4.5 toolchain. Regenerated `bun.lock` with that exact version; `bun install --frozen-lockfile` then passed (653 installs checked, no changes on the second run). The manifest override `glob: 14.0.9` remains intact. The stale lockfile also still listed the removed LM Studio SDK dependency, which the regenerated lockfile correctly removes.
- Exact source type-check exposed a missing `photorealismProfile` exclusion in the `CATEGORY_GUIDES` mapped type. Corrected the type to exclude the field that is constructed by the canonical planner after category guide selection. `bun run lint` and `bun run build` now pass on the working tree.
- Corrected a procedural geometry test that incorrectly routed all 3–16 point surface-builder cases through the C99 code generator. The independent surface builder supports 3–16 points; the C99 backend has a separate 128-slot per-function register-frame ceiling. The geometry test now validates the full surface-builder contract directly, while existing MBIN2/WASM/C99 parity tests continue to exercise the kernel's supported compiled case. Focused suite: 52 passed, 0 failed.
- Updated the camera-contract documentation to distinguish planner presets from materialized camera matrices and rendered output. A downstream adapter must record projection/view matrices and camera metadata, while the canonical task graph bounds selected render combinations. Eight facing directions and camera presets do not prove that rendered asset variants exist.
- These are local exact-working-tree results, not yet GitHub exact-head CI results. PR #581 remains Draft; rerun Web Node 22/24/26, Android/API 21, CodeQL, Dependency Review and Cloud Run on the pushed head. No physical Android device or production deployment verification is claimed. Production/release remains HOLD.


## Directional humanoid camera implementation checkpoint — 22 December 2026

- PR #581 follow-up adds `buildHumanoidDirectionalCameraSet` to the existing humanoid generator. It returns the eight canonical subject-facing yaw quaternions (0–315° in 45° steps) and eight actual Three.js camera objects with updated view/world and projection matrices. Subject yaw and camera orbit are independent transforms.
- Camera options validate finite azimuth/elevation, aspect ratio, focal length, sensor height, FOV and framing bounds. Perspective FOV derives from a 50 mm focal length and 24 mm sensor-height default, unless explicitly overridden; orthographic framing derives from the measured subject bounds. Fixed-orbit mode preserves one camera for sprite-facing poses; per-direction orbit mode creates eight separate azimuths for model turntable review. Returned metadata records actual projection, sensor model, camera orbit mode/azimuth, FOV, orthographic height, aspect ratio, near/far planes, target and world bounds.
- Regression test covers all eight unique yaw quaternions, both projection camera classes, finite matrices, independent camera orbit/elevation and invalid-option rejection. `src/game/humanoidGenerator.test.ts`: 17 passed, 0 failed after the implementation.
- At this checkpoint, this was render-ready camera/pose input, not eight rasterized outputs; the GLB exporter did not yet contain camera nodes. The later directional camera-bearing GLB checkpoint below adds opt-in camera nodes, but still does not create rasterized sprite outputs. Renderer integration, byte retrieval/hash/decode/import, target-scene acceptance, full photoreal anatomy/retopology and physical Android profiling remain open.


## Directional camera-bearing GLB export checkpoint — 22 December 2026

- Extended the existing exportHumanoidGlb API with the opt-in includeDirectionalCameras flag and camera options. The exporter temporarily attaches the eight prevalidated Three.js cameras to the existing humanoid mesh export tree, writes actual glTF camera nodes and per-camera extras, validates the camera count/direction metadata in the GLB JSON, and detaches temporary nodes in finally.
- Added an end-to-end test that exports the humanoid, runs the official glTF validator, loads the produced GLB through GLTFLoader, verifies eight camera nodes, checks all direction/yaw/orbit/elevation/projection metadata and confirms temporary cameras are not left attached to the source asset.
- Default GLB export behavior remains compact and camera-free unless the explicit flag is enabled.
- This produces a reusable camera-bearing GLB, not rendered PNG/WebP views, a sprite atlas, or eight separate skinned characters. Pixel rendering, view-by-view visual QA and final game-scene acceptance are still open.
- Current local validation checkpoint: 18 humanoid tests passed, including the new GLB camera-node round trip; the full repository suite passed 986 tests total / 980 passed / 0 failed / 6 skipped. TypeScript check, no-Zod policy, frozen Bun 1.4.5 install, production build and diff whitespace validation passed. Full exact-head CI is still required after push; physical Android validation remains separate.


## Directional camera orbit coverage refinement — 22 December 2026

- Added explicit camera orbit modes to the existing humanoid camera set. fixed retains one camera position while subject yaw spans eight gameplay facings; per-direction creates eight distinct camera positions/azimuths (base azimuth + 45° increments) for turntable review.
- Camera orbit metadata records each actual azimuth and mode, independently of subject-facing yaw. Regression coverage checks eight unique positions and persisted per-direction orbit metadata in the perspective GLB.
- This remains a camera/view rig, not rasterized game assets or proof of final photorealism. Rendering, image-byte validation, asset graph integration and visual review are still required.


# Latest prompt / procedural generator integration checkpoint — 22 December 2026

## Merged checkpoint
- PR #581 was squash-merged to main as 694aa11b435ab14b3acfa3f54ab5352ea80fd2e6. It adds bounded planar procedural surface construction, explicit eight-direction humanoid pose/camera descriptors, and opt-in camera-bearing GLB export.
- Exact-head Web/TypeScript, CodeQL, Dependency Review and Cloud Run image/smoke checks passed before merge. Android scope passed; Android API 21/device tests were skipped by path filters; no physical device or production deployment is claimed.
- Camera export has fixed and per-direction orbit modes. The actual GLB carries eight glTF camera nodes with view metadata. It is not a rendered sprite atlas.

## Current integration work under development
- Prompt Director and adaptive-planner 3D playable-hero requests now resolve to the same canonical humanoid / 3d_humanoid graph asset slot. The legacy adaptive 3d_hero slot is normalized only at graph compilation.
- The existing production pipeline executor now has a real model + 3d_humanoid branch. It uses the canonical humanoid generator/exporter and returns actual GLB bytes, not a JSON descriptor. Model props, environment meshes and general NPC assets remain unimplemented by this humanoid-specific path.
- The generated humanoid uses a stable content-derived seed. Its GLB is checked by the existing generation-contract validator and SHA-256 byte verifier before a persistence callback is called.
- A default IndexedDB AssetRegistry adapter persists verified bytes (when available), then reads them back and rechecks byte count and SHA-256. Persistence IDs are content-derived and stable on retry. Without browser IndexedDB the pipeline retains an in-memory verified artifact reference and explicitly reports that durable storage was unavailable.
- Unified Media Studio's pipeline preview now uses the selected dimension and art style. After a successful humanoid run it displays the artifact reference, format, byte size, short SHA-256 and generator notes without changing the responsive workspace layout.

## Headless export evidence boundary
- Three.js GLTFExporter cannot encode DataTexture maps without Canvas APIs. On runtimes without document, the exporter temporarily omits generated base-color/normal/roughness/metalness raster maps, emits scalar PBR factors and marks the exported mesh node headlessTextureMapsOmitted: true. Original live model textures are restored after export. A Blob-backed FileReader adapter enables GLB binary output in Node.
- Therefore the headless executor currently produces a structurally validated humanoid GLB with geometry, skin, animation clips and eight camera nodes, but not the generated raster PBR maps. Browser export with Canvas can retain the generated maps. No artist-grade photorealism claim is made from metadata or geometry-only checks.
- The canonical production DAG currently emits the verified humanoid GLB and its directional camera rig; it does not yet emit raster PNG/WebP gameplay sprites or a sprite atlas. The standalone Humanoid Generator panel now exports the eight PNG views separately. Automatic DAG delivery of those images, live 3D gameplay-scene binding, and arbitrary NPC/prop/environment geometry remain roadmap work.

## Required next acceptance gates
1. Finish exact-head automated CI for the follow-up integration branch and resolve any failures before merge.
2. Exercise AssetRegistry save/readback under real browser IndexedDB, including quota, transaction abort, collision and cross-session cases.
3. The bounded renderer-backed eight-direction raster output path was merged to canonical `main` in PR #585 as `83bc6185afc8b8ccabef342031ec4c4e1db30643`. Exact-head Web Node 22/24/26, TypeScript, unit tests, Dependency Review, CodeQL and Cloud Run image/HTTP smoke passed. Android build, instrumentation and API 21 jobs were skipped by path filters; actual deployment and physical device acceptance remain unverified. Remaining work is real-browser pixel review, sprite-atlas/gameplay binding and Android/device acceptance.
4. Complete anatomy/silhouette/landmark/topology/UV/retopology/skin/cloth/hair and deformation quality, supported by rendered artifact review; Loomis/Bridgman/Vilppu/Hogarth/Reilly/Asaro instructions are not evidence of full artist-grade implementation on their own.
5. Bind the verified humanoid GLB into the existing 3D sandbox/gameplay asset slot and validate materials, rig, clip names, bounds, interaction, collision and scene load.
6. Run actual Android API 21 and low-memory device acceptance, including import and rendering performance.

Production/release remains HOLD. PR #382 and #386 are not closed by these changes; their broader byte-integrity, durable storage/recovery and acceptance requirements remain active.

## Materialized directional image export increment — 22 December 2026

- Extended the existing humanoid generator with `renderHumanoidDirectionalViews`, which renders the canonical eight subject-facing transforms through a caller-owned Three.js scene/renderer and returns real PNG/WebP bytes with recomputed SHA-256 and the existing generation-artifact structural verification.
- Rendering is sequential and bounded (64–2048 dimensions, ≤4,194,304 pixels per view, ≤4 MiB per image and ≤24 MiB aggregate image bytes in the default UI export); the function restores subject orientation, temporary camera attachments, renderer size and pixel ratio on success or failure.
- The existing Humanoid Generator panel now offers an `8-direction PNGs` export, reusing its preview WebGL renderer/context rather than allocating a second GPU context on mobile. Its default orthographic/fixed-orbit 512×512 sprite set is packaged with a per-view hash/provenance manifest and a perspective/per-direction camera-bearing GLB in one ZIP archive.
- The default gameplay sprite export is deliberately orthographic/fixed-orbit for scale consistency. The underlying renderer also supports perspective output and per-direction camera orbit for review/turntable workflows.
- Automated evidence currently covers renderer orchestration with a deterministic canvas fixture, PNG byte verification, both projection classes, eight-direction ordering, finite camera matrices, cleanup and restoration. Browser/WebGL visual QA on actual rendered pixels and physical Android API 21 performance are not claimed by the unit fixture; they remain acceptance gates.
- This increment materializes the directional output path but does not upgrade the underlying smooth-metaball humanoid into proven artist-grade photoreal anatomy. Loomis and the other atelier methods remain planning/geometry constraints until real visual output passes independent landmark, silhouette, deformation, material and multi-view review.

## PR #585 merged-mainline reconciliation — 22 December 2026

- PR #585 merged to canonical `main` as `83bc6185afc8b8ccabef342031ec4c4e1db30643`; compare confirms the merge commit is identical to the current mainline at this checkpoint.
- This merge includes the current-main prompt-to-humanoid production DAG plus the bounded eight-direction PNG/WebP renderer, transparent orthographic sprite ZIP export, per-view byte/hash/dimension verification and camera-bearing perspective GLB.
- Exact-head Web Node 22/24/26, TypeScript, unit tests, Dependency Review, CodeQL and Cloud Run container/HTTP smoke passed. Android CI scope passed, but Android compilation, instrumentation and API 21 compatibility jobs were skipped by path filters. Actual Cloud Run deployment was skipped because deploy configuration was unavailable.
- Local complete suite: 991 tests total, 985 passed, 0 failed, 6 skipped; local TypeScript, production build, dependency policy and diff checks passed. Production build reports the existing Three.js vendor bundle warning (746.5 kB minified; 187.6 kB gzip); do not suppress it by raising warning thresholds.
- Issue #382 remains OPEN. Current raster export is a standalone Humanoid Generator panel action, not yet an automatically emitted production DAG artifact or automatically bound live gameplay sprite. The source geometry remains the smooth-metaball humanoid with a 29-bone rig; Loomis/atelier methods are not proof of artist-grade photorealism. Browser pixel review, anatomy/deformation/material acceptance, sprite atlas and animation-state coverage, automatic gameplay scene binding, and actual Android API 21/low-memory device profiling remain open.

## Humanoid prompt contract refinement — 22 December 2026

- The existing prompt compiler now adds humanoid-only Loomis/Bridgman/Vilppu/Hogarth/Reilly/Asaro/Bargue/Gurney construction and anatomy-landmark constraints to `model3d`, `sprite`, and `animation` prompts when the existing constructive planner classifies the brief as humanoid. Non-humanoid model prompts remain unchanged.
- The contract specifies eight subject-facing azimuths, 10/25/45-degree review elevations, orthographic gameplay scale locking, perspective review metadata, and explicit view/anatomy failure conditions. It distinguishes local facial-landmark fitting from real-person identification and does not claim a MediaPipe integration.
- Regression tests verify all three profiles, landmark/camera requirements, privacy boundary, and non-humanoid exclusion. Focused prompt/constructive/humanoid tests: 50 passed. Full suite: 992 total, 986 passed, 0 failed, 6 skipped. TypeScript, production build, dependency policy and diff checks passed.
- This is prompt-contract refinement only. It does not add facial landmark extraction, new anatomical geometry, artist-grade visual evidence, raster sprite DAG delivery, or Android device acceptance. Issue #382 remains OPEN.


## Humanoid directional renderer state isolation — 22 December 2026

- Hardened the existing eight-direction raster renderer so it snapshots and restores the caller's active WebGL render target, viewport, scissor rectangle, scissor-test state, render size and pixel ratio. Capture explicitly uses the canvas/default framebuffer, full output viewport/scissor bounds, and no inherited scissor clipping.
- Added regression assertions for successful and artifact-rejection paths using a non-default editor render target and clipping configuration. Exact-head CI is required before this change is considered integrated.
- Scope is renderer isolation and capture reliability. It does not close the remaining humanoid source-geometry, facial/anatomical fidelity, texture/UV/deformation, sprite-atlas, animation-state matrix, production-DAG raster binding, playable-scene, or physical Android API 21 acceptance gates. Issue #382 remains OPEN.


## Humanoid camera coverage matrix — 22 December 2026

- Added an opt-in bounded camera matrix to the existing humanoid camera/export owner: 8 facing azimuths × 3 elevation presets × 2 projection types × 2 camera-orbit modes = 96 named camera nodes.
- Each camera is tagged with a unique coverage key and explicit subject yaw, camera orbit, elevation, projection and lens/framing metadata. The previous default eight-camera API/export is preserved for compatibility and lightweight use.
- The Humanoid Generator ZIP package now carries the 96-camera GLB rig and describes the coverage matrix in `manifest.json`. The eight transparent 512×512 PNG files remain the actual rendered direction sprites.
- Regression tests cover matrix uniqueness, finite matrices, metadata, input validation and camera extras after GLB serialization; exact-head CI remains required.
- This is camera metadata coverage, not a rendered 96-view dataset or visual photorealism proof. Sprite atlas/state coverage, animation render output, production-DAG asset binding, anatomical/deformation/material review and physical Android API 21 profiling remain open. Issue #382 remains OPEN.


## Humanoid animation × eight-direction raster export — 22 December 2026

- Added bounded animation frame capture to the existing humanoid rendering owner. For each explicitly requested clip, it samples 2–8 timestamps and renders all eight subject-facing directions. A deformation-aware prepass computes one shared world-space framing box across every selected clip/time and all eight yaws so frame bounds do not jitter; rig transforms and prior mesh bounding caches are restored after capture. The helper recomputes byte hashes and validates actual image format/dimensions through the canonical artifact verifier.
- Looping clips sample without duplicating the terminal seam; one-shot clips include the start and end. A regression fixture checks two distinct Walk poses across all eight directions, metadata and rig-pose restoration.
- The existing Humanoid Generator panel now exports the selected clip as a ZIP containing 64 separate 256×256 PNG frames (8 directions × 8 frames) and timing/loop/provenance/hash manifest data. The aggregate encoded-artifact budget is 32 MiB; each frame is capped at 2 MiB.
- This remains a frame sequence package, not a packed sprite atlas or automatic production-DAG/gameplay binding. Photoreal anatomy/deformation, art review, gameplay coverage and physical Android API 21/device profiling remain open. Issue #382 remains OPEN.


## Directional animation atlas and 2D gameplay binding — 22 December 2026

- Added validated 8×8 atlas composition to the existing browser media decoder: frame columns × direction rows, 128×128 cells, exact 64-frame completeness, byte/dimension/order checks and alpha-premultiplied box downsampling. Browser WebP compression is attempted; PNG fallback stays exportable but is not bindable if it exceeds 512 KiB.
- Humanoid Generator ZIP export now includes the packed atlas alongside the 64 original 256×256 PNG frame files and SHA-256 manifest. The final encoded WebP/PNG is decoded back and its MIME/dimensions/RGBA length are checked before it can be bound.
- Added an explicit `Bind atlas to 2D Hero` action using the existing `BoundedLiveAssetBridge` and `2d_hero` slot. Metadata is validated and persisted with the slot binding; bridge rejects unsupported formats, incorrect atlas dimensions/layout or sprite byte budget excess before persistence, and requires a successful vault write before reporting success. Same-ID image replacement invalidates cached images and stale in-flight reads/decode results. Slot replacement requires confirmation.
- Existing 2D `GameViewport` selects frame and direction rectangles from player velocity/facing and elapsed time; directional sprites are not mirrored. Unit coverage tests layout, alpha-safe downsampling, input rejection, all eight movement directions, frame timing, loop and one-shot behavior.
- Scope is one selected animation clip for the existing 2D Hero slot. Full multi-action state routing, enemy/companion bindings, automatic GameSpec/production-DAG raster nodes, artist-grade visual QA and physical Android API 21 profiling remain open. Issue #382 remains OPEN.


## Four-state humanoid directional gameplay atlas — 22 December 2026

- Extended the existing atlas compositor to accept 1–4 named action sets with exact direction×frame completeness, deterministic row offsets and collision detection. Single-action schema v1 remains supported.
- Added a schema-v2 512×2048 atlas with 64×64 cells for four canonical action states: Idle, Walk, Jump, Attack. It contains eight frame columns and 32 rows (eight facing directions per action), with individual action name, rowOffset, duration and loop metadata.
- Added per-clip loop policy to the existing animation renderer so Idle/Walk loop and Jump/Attack include one-shot endpoint sampling in the same export; camera framing remains shared across all actions/times/directions.
- Existing GameViewport maps its 2D hero gameplay state (attack, jump, moving, idle) to the corresponding atlas action key; the existing directional resolver computes eight-way facing plus frame-time crop. The canonical sprite byte ceiling still gates live binding.
- This is one four-action 2D Hero atlas; it does not represent all game genres, enemy/companion slots, other scene runtimes, production-DAG raster delivery or 3D animation systems. Photoreal anatomy review and physical Android API 21/device profiling remain open. Issue #382 remains OPEN.


## Four-state atlas action-clock correction — 22 December 2026

- PR #592 now derives Jump and Attack playback progress from the canonical Bowo fixed-step simulation (jumpVz, slashAnimSec) rather than elapsed wall-clock time since the asset was assigned. This prevents a late action from starting at the terminal one-shot frame.
- The shared simulation exports the jump initial velocity, gravity, attack-animation duration and derived jump-flight duration. The same values drive atlas frame duration; eight-frame one-shot playback leaves a visible interval for the terminal frame instead of only reaching it at the instant the action expires.
- GameViewport enters Jump from the simulation grounded state, so the first action tick is not lost to an arbitrary pixel-height threshold. Idle/Walk remain cyclic and use the existing binding-relative clock.
- Deterministic tests cover attack/jump start, midpoint/end, clamping, fixed-step advancement and action restart. The runtime timing remains Bowo 2D gameplay-specific; other games must provide their own simulation action-progress contract.
- This correction is part of PR #592 and awaits exact-head Web/TypeScript, build, security, dependency and applicable integration checks. Android path-filtered jobs are not device profiling. Issue #382 remains OPEN.

## Prompt, procedural humanoid and media-pipeline status — 22 December 2026

### Merged implementation

- [PR #594](https://github.com/bowoheru37-crypto/MungilEngine/pull/594) merged as `7acb013c248bae787d75863c1ce11ffe5270f222`: introduced bounded Loomis-derived craniofacial construction into the existing smooth-metaball/MarchingCubes humanoid mesh owner, with finite metric validation and geometry-guide metadata.
- [PR #595](https://github.com/bowoheru37-crypto/MungilEngine/pull/595) merged as `96bf23fde75b8d9608c03e984826afdba4a32bd0`: extended the scaffold to 34 named craniofacial landmarks and 25 bounded masses, aligned the humanoid atelier prompt's facial-landmark vocabulary, and tested bilateral symmetry plus the existing eight-azimuth/three-elevation/projection planner contract.
- [PR #596](https://github.com/bowoheru37-crypto/MungilEngine/pull/596) merged as `4115aade42c5c06fdecf03f0818662479effc13c`: applied one deterministic bounded Loomis/Vilppu centerline sampler to the existing mesh-mass placement and the existing 29-bone rig's rest-pose X translations. Animation quaternion tracks, mesh ownership and GLB export contracts were retained.
- [PR #597](https://github.com/bowoheru37-crypto/MungilEngine/pull/597) merged as `b411fbc7be6078b34147b911c93fa60717d72f0e`: added a production-DAG integration test for actual offline PNG/SVG and WAV bytes, recomputed SHA-256, structural inspection, image/audio metadata and verified task records. The test uses a test-memory persistence callback; it does not prove a live external provider or durable cloud write.
- [PR #600](https://github.com/bowoheru37-crypto/MungilEngine/pull/600) merged as `307d7fab59fca42c1d49d77406ee84e83b69ba03`: added an opt-in caller-supplied MediaPipe 468/478-point geometry fitting adapter to the existing craniofacial construction owner. It adjusts 15 named anchors and bounded subsets of the existing 25 face masses; it does not load the detector model or perform identity recognition/matching.
- [PR #601](https://github.com/bowoheru37-crypto/MungilEngine/pull/601) merged as `22adb20214d88cddc3e629a553dc195061896d75`: separated continuous procedural scene fields from style sampling in the existing art-style owner. This is a bounded 768×768 CPU still-image field renderer, not an unrestricted photoreal human generator or a full Bezier/brush-stroke scene engine.
- [PR #602](https://github.com/bowoheru37-crypto/MungilEngine/pull/602) merged as `0c50fc7ec19be4ca7fbfb4801ff62da96e7556cf`: added Euclidean face/eye-span measurements and in-plane roll compensation to the optional MediaPipe geometry adapter, with a rotated-reference regression fixture.
- [PR #603](https://github.com/bowoheru37-crypto/MungilEngine/pull/603) merged as `72918b4ff5688a6aad3b1bfee84ff64c13b70234`: added bounded PBR sclera/iris/pupil/corneal highlight assemblies and static upper/lower eyelid contours to realistic/semi-realistic humanoids; extended the existing humanoid prompt contract and added GLB/disposal regression coverage. This is a detail layer, not full eyelid topology, facial-expression rigging or photoreal reconstruction.

Exact PR-head Web Node 22/24/26, type-check/build, Dependency Review, all applicable CodeQL analyzers and Cloud Run container/HTTP smoke checks passed for these focused increments. The post-merge workflow for #597 had JavaScript/TypeScript CodeQL still running at the time of this addendum; this must be checked before treating the merge SHA's workflow set as fully complete. Android/API 21/instrumentation jobs were skipped by path filters on the TypeScript/test-only increments. No physical low-end Android device acceptance is established by those skipped checks.

### Existing directional game-asset implementation

The canonical humanoid renderer and panel already support eight facing directions, per-clip 2–8 frame sampling, fixed deformation-aware framing, byte/dimension/hash verification, and four-action schema-v2 atlas output (Idle/Walk/Jump/Attack; 8 frame columns × 32 rows; 64×64 cells; 512×2048). The live bridge validates the exact schema and mobile byte ceiling, persists the atlas before claiming a successful binding, and the existing Bowo 2D GameViewport maps idle/walk/jump/attack simulation signals into direction/frame rectangles. This is a proven integration for the current 2D Hero path, not universal support for every game genre, enemy/companion slot, scene runtime or 3D animation state machine. The separate 8×3×2×2 camera-coverage contract describes 96 camera nodes; it is not a rendered 96-view image dataset.

### Remaining acceptance and non-claims

- The humanoid core-body owner remains a smooth-metaball/MarchingCubes construction. The 34 guide landmarks, 25 craniofacial masses, and PR #603 eye-detail layer do not constitute an artist-grade facial mesh, dense eyelid/orbit topology, ear/teeth topology, expression rig, skin/hair reconstruction or photoreal acceptance.
- Loomis/Vilppu-derived metrics now affect bounded head/face construction and a limited rest-pose centerline. Bridgman/Hogarth/Reilly/Asaro/Bargue/Gurney prompt/raster constraints are not equivalent to fully solved anatomical construction/deformation for all body types and poses.
- No facial identity recognition, biometric identity matching or biometric-template persistence is implemented. PR #600 adds only an optional caller-supplied MediaPipe Face Landmarker geometry adapter; PR #602 adds image-plane roll compensation; the current PR #607 adds landmark-derived 3D yaw/pitch/roll canonicalization. The engine does not load a detector model, capture source images or infer identity. Consent, source-image disposal and detector lifecycle remain caller responsibilities; MediaPipe facial transformation matrices, blendshape-driven expression fitting and dense 3D correspondence remain open.
- Offline PNG/SVG/WAV fallback bytes and GLB export evidence do not prove external-provider byte retrieval, live failover, provider licensing, video encoding, animation export for all target modalities, browser rendering of every result, or universal prompt-to-playable scene binding. The golden generator QA corpus remains deliberately descriptor-only.
- Actual mobile acceptance remains open: Android API 21 device install/launch, memory/GPU profiling and sustained frame-rate measurements on a low-end device must be executed rather than inferred from skipped path-filtered jobs.

### Issue-state correction

GitHub currently reports issue #382 as **CLOSED**. The close event was recorded on 21 December 2026 at 21:40 UTC, before the focused merges above; it was not closed by PRs #594–#597. The issue body and several earlier roadmap entries still carry historical “OPEN” wording and acceptance checklists. Treat those checklists as outstanding engineering evidence, not as a claim that closure proves completion; do not reopen or alter the issue state without the repository owner's direction. GitHub currently reports issue #386 as **CLOSED** with state reason `completed`, closed by repository owner `bowoheru37-crypto` at 21 December 2026 21:58:12 UTC (the event references documentation merge commit `9a951d0709b0bab22e31f037ca7b19cee64d4465`). Its body still contains unchecked acceptance criteria for durable run journaling/checkpoints, idempotent bounded retries, cancellation, safe resume, approval, provider fault injection, redacted correlated logs and versioned bilingual prompt evaluation. The closure is recorded as the owner's status decision; it is not technical proof that those unchecked criteria passed. Do not reopen or change the issue state without the owner's direction; track any remaining work through the roadmap/governance process.

## Merged MediaPipe geometry fitting, roll compensation and ocular detail — 22 December 2026

**Merged implementation:** PR #600 (`307d7fab`) added a dependency-free adapter at the existing src/engine/humanoidAnatomy.ts owner. It accepts consented caller-supplied 468/478 normalized 3D landmarks, checks the input and frame bounds, fits 15 semantic anchors into the existing 34-point guide and applies bounded offsets to a subset of the existing 25 MarchingCubes face masses. Raw input landmarks and source images are not copied to generated metadata.

PR #602 (`0c50fc7e`) refined this geometry path by measuring face width and eye span in image-space Euclidean distance and compensating in-plane rotation from the eye axis. PR #607 extends the same adapter with a 3D orthonormal basis from the eye axis, chin vector and nose-facing normal. It uses that basis to canonicalize reference yaw, pitch and roll before applying bounded facial anchors, and records only measured pose angles and source-count provenance. Synthetic regression coverage applies a combined yaw 28°, pitch −17° and roll 21° rigid transform and checks that canonical fitted landmarks remain invariant. This is still sparse landmark fitting and can degrade under occlusion, extreme profiles, strong expression changes or inaccurate depth; it does not consume MediaPipe transformation matrices or blendshapes.

PR #603 (`72918b4f`) added a low-poly procedural ocular layer for realistic/semi-realistic styles: shared sclera, iris rim/iris, pupil, corneal highlight and static upper/lower eyelid contour geometry. It is parented to the existing Head bone, uses canonical craniofacial landmarks and preserves the 29-bone skeleton. The prompt now describes orbital depth, eyelid/canthus layout, iris/pupil, corneal highlight and gaze continuity. The layer is not dense eye-socket or eyelid topology, tear/lacrimal structures, dynamic blink/gaze controls, expression rigging or complete facial reconstruction.

**Exact-head validation:** PR #603 passed Web Node 22/24/26 (each 1,010 tests: 1,004 passed, 0 failed, 6 skipped), applicable CodeQL sub-checks, Dependency Review and Cloud Run image smoke. Android API 21/instrumentation jobs were skipped by TypeScript path filtering; no physical-device or visual artist acceptance is claimed.

**Pose fitting and privacy boundary:** the existing geometry adapter now derives a bounded face-local orthonormal basis from the eyes, chin and nose, allowing sparse 3D landmarks to be canonicalized across reference yaw/pitch/in-plane roll. This is geometry fitting only, not facial identity recognition, matching, authentication or demographic inference. The caller must obtain permission and manage transient source imagery. It remains sensitive to occlusion, extreme profile views, expression changes and unreliable relative depth; it does not consume MediaPipe transformation matrices or blendshape outputs. Full photoreal acceptance still requires dense anatomical topology, UVs, calibrated skin/hair/eye materials, expression handling, artist review across all eight facings and camera elevations, GLB round-trip review and mobile memory/frame-time measurements.

## Merged continuous procedural scene and style rendering — PR #601 — 22 December 2026

- PR #601 merged as `22adb20214d88cddc3e629a553dc195061896d75`; it adds a bounded continuous-color-field scene renderer to the existing `src/engine/artStyleFilter.ts` owner. Scene content (subject, seed, mood and horizon) is separate from the selected style sampler.
- Initial scene subjects: landscape, mountain, forest, beach and abstract. Style profiles: vector-like flat shading, painterly texture variation, watercolor wash/granulation, realistic-nature multi-scale field shading, and the retained pixel palette/grid sampler.
- Non-pixel profiles do not run palette quantization or nearest-neighbor enlargement. The pixel profile deliberately retains coarse 3-pixel sample blocks and palette mapping. The field uses deterministic seeded value noise/fBm, continuous normalized coordinates, bounded dimensions and validated scene parameters.
- This is a first bounded procedural field renderer, not a finished vector Bezier scene graph, physically based heightmap/normal renderer, true brush-stroke renderer, complete scene-template parser, or photorealistic image model. The current vector/painterly/watercolor labels describe raster field treatments; richer path/stroke/layer renderers remain planned. No diffusion-equivalent unrestricted human/animal photorealism is claimed.
- The renderer is a still-image CPU path capped at 768×768 (589,824 pixels) to protect mobile memory/latency. It does not add a continuous animation loop, worker dependency, new native package or second image asset registry. It returns RGBA for downstream canonical asset intake/encoding.
- Regression tests cover deterministic seed behavior, distinct style output, opaque RGBA, invalid dimensions/seed/horizon/style, and non-pixel separation from the pixel path. PR #601 is merged; this still-image CPU path is not a claim of physical Android performance or photorealistic human generation.
## Merged five-digit hand/foot details and accessory-aware animation framing — PR #604 — 22 December 2026

PR #604 merged. It adds five visible digit volumes and nail plates per hand and five toe volumes/nail plates per foot for realistic/semi-realistic styles. Geometry is merged per limb, attached to existing Hand/Toes bones and tier-bounded (mobile 8, hero 10, cinematic 12 radial segments); the 29-bone contract is unchanged. The same change extends the humanoid prompt with phalanx/knuckle/webbing/nail/thumb/toe constraints and updates the multi-frame directional animation prepass to include rigid bone-parented detail meshes in the shared world bounds. GLB validation, resource-disposal, non-realistic no-allocation and camera-bounds regression tests are included. The meshes are currently rigid appendage details, not independently articulated finger joints, grip/IK poses or tendon deformation. The PR is merged after its required exact-head CI completed. Android API 21 physical-device and visual artist review remain separate gates.

## Merged rendered 96-view humanoid camera coverage — PR #606 — 22 December 2026

PR #606 merged as `a89c626b758c926bf9a73dcdcb967edde92c4926`. It adds a byte-verified renderer for the existing camera matrix. The default set is 8 facings × 3 elevations (10/25/45°) × 2 projections (orthographic/perspective) × 2 orbit modes (fixed/per-direction) = 96 actual still-image artifacts. The canonical Humanoid Generator export will contain the existing eight 512×512 gameplay PNGs, 96 bounded 256×256 camera-review PNGs, a GLB with the 96 camera nodes, and a manifest with per-view hashes and camera metadata. The review-image budget is capped at 16 MiB, and the shared ZIP utility enforces the canonical 48 MiB archive / 64 MiB uncompressed limits. Regression tests cover all 96 unique IDs, real renderer calls, camera metadata, restored state and cumulative-budget failure. Exact-head Web/TypeScript CI (Node 22/24/26, tests, type-check, production build), all configured CodeQL analyzers and Dependency Review passed. Android scope validation passed; Android compilation, instrumentation and API 21 jobs were skipped by path scope. Cloud Run container build/start/HTTP smoke passed; actual Cloud Run deployment was skipped because deployment configuration was unavailable. Camera-review images are not playable animation frames and do not substitute for human visual QA or physical Android API 21 profiling.

## Merged MediaPipe landmark yaw/pitch/roll canonicalization — PR #607 — 22 December 2026

PR #607 merged as `a484acd99b89fc7ea20948d5fc8f45b644e0eec1`. It extends the existing dependency-free MediaPipe geometry adapter: normalized x/y/z landmarks are converted into image-space coordinates; 3D face width and eye span are validated; bilateral eye centers define the local right axis; the eye-to-chin vector is orthogonalized as local vertical; and the nose resolves the face-normal sign. All supplied landmarks are projected into that orthonormal face-local basis before the existing bounded 15-anchor/craniofacial-mass fitting. The adapter records yaw/pitch estimates and image-plane roll provenance without retaining raw landmarks or source images. Regression coverage applies a rigid reference pose (yaw 28°, pitch −17°, roll 21°) and verifies canonical landmark invariance, and mirrors the reference horizontally to verify left/right eye, nose, mouth and chin anchors remain canonical. It also preserves 468/478 input coverage and rejects malformed landmark data. This is sparse landmark pose canonicalization, not a dense morphable face model, full 3D reconstruction, biometric identity recognition, or photorealism acceptance.

**Exact-head validation on `197836ccfc137427c7effacad8e3a51bb192202e`:** Web/TypeScript CI Node 22/24/26, tests, type-check and production build passed; configured CodeQL C/C++, JavaScript/TypeScript, Python and Actions checks passed; Dependency Review passed; Cloud Run container build/start/HTTP smoke passed. Android scope validation passed, while Android compilation, instrumentation and API 21 jobs were skipped by path scope. Actual Cloud Run deployment was skipped because deployment configuration was unavailable. Post-merge Web/TypeScript CI on merge SHA `a484acd99b89fc7ea20948d5fc8f45b644e0eec1` was queued at the latest poll; Vercel status was pending. Physical Android API 21 profiling, visual artist acceptance, occlusion/extreme-profile/expression fixtures and dense facial topology/UV/skin/hair work remain open.

## Merged 2D directional NPC and companion asset binding — PR #608 — 22 December 2026

The existing `GameViewport` now consumes the canonical directional sprite metadata for the `2d_enemy` slot in Story mode and Arena mode, and for `2d_companion` in Co-Play. Arena mode also consumes it for `2d_hero`. All three reuse `LiveSlotBinding.directionalSpriteSheet` and `resolveLiveDirectionalSpriteFrame`; no second atlas schema, renderer, animation owner or registry is added. The renderer chooses the eight-way source rectangle from the simulation velocity, falling back to target-relative facing while idle. Bowo Story enemies use the existing attack telegraph interval to select the one-shot Attack row when available; Idle/Walk use the declared loop/timing metadata. Legacy static images and baked one-row sprite sheets remain fallbacks.

The existing arena companion model now exposes its actual fixed-step movement velocity (zero outside Co-Play), allowing the same resolver to calculate its facing without wall-clock position sampling. Regression tests cover finite/nonzero Co-Play velocity and stale-velocity clearing in non-Co-Play mode. This makes the existing enemy/companion directional metadata executable in these current 2D Story/Arena render paths; it does not imply that every GameSpec genre, scene runtime, 3D NPC or arbitrary custom simulation is already wired to this renderer. PR #608 merged as `637611b603cd253450478df3a5ab6e9f1f4d3039` after exact-head Web/TypeScript Node 22/24/26, tests, type-check, production build, configured CodeQL C/C++, JavaScript/TypeScript, Python and Actions, Dependency Review, and Cloud Run container build/start/HTTP smoke passed. Android scope validation passed; Android build, instrumentation and API 21 jobs were skipped by TypeScript path scope. Post-merge main workflows on `637611b603cd253450478df3a5ab6e9f1f4d3039` were queued at this documentation checkpoint; Vercel status was pending. Eight-direction visual artist acceptance and physical Android API 21 profiling remain separate gates.



## Live repository reconciliation — 22 December 2026 (Asia/Jakarta)

This addendum records the GitHub state inspected on 22 December 2026. It supersedes older PR/issue inventories above where they conflict. Older entries remain historical evidence, not current state.

### Pull requests and exact-head checks

- **Open PR inventory: one PR, #609 (DRAFT)** — [feat(studio): bind humanoid directional atlases to enemy and companion slots](https://github.com/bowoheru37-crypto/MungilEngine/pull/609). Head: `7924fdb531228a6061570990c3e20023705bc629`; recorded base snapshot: `f9b40d16011bd62743549faf69c710a94cf4852b`. It adds a destination selector for canonical `2d_hero`, `2d_enemy`, and `2d_companion` slots, reuses `liveAssetBridge.importBytesAndBind`, preserves explicit replacement confirmation and the 512 KiB mobile sprite ceiling, and requires schema-v2 four-state atlases for Enemy/Companion. It does not add a second registry or binding API.
- PR #609 exact-head Web/TypeScript run `51015289010`: Node 22/24/26, Dependency Review, and configured CodeQL C/C++, JavaScript/TypeScript, Python and Actions jobs all **passed**.
- PR #609 exact-head Android run `51015289103`: Android scope **passed**; Android build, instrumentation and API 21 jobs were **skipped** by path scope. This is not physical-device/API 21 validation.
- PR #609 exact-head Cloud Run run `51015288950`: container build/start/HTTP smoke **passed**; actual Cloud Run deployment was **skipped** because deployment configuration is unavailable.
- The checks above establish CI success for the current head, not visual artist acceptance, physical Android acceptance, or universal renderer coverage. PR #609 is still Draft/open and has not been merged. Do not describe it as integrated on main.
- No other open PR was returned by the repository-scoped GitHub search at this checkpoint.

### Mainline changes verified on 22 December

- PR #604 merged: bounded five-digit hand/foot details integrated with the existing humanoid geometry/rig and camera framing. These are rigid appendage detail meshes, not articulated finger joints, grip/IK poses or tendon deformation.
- PR #606 merged as `a89c626b758c926bf9a73dcdcb967edde92c4926`: byte-verified 96-view camera review coverage and bounded manifest/GLB camera metadata. These review views are not playable animation frames and do not replace visual QA.
- PR #607 merged as `a484acd99b89fc7ea20948d5fc8f45b644e0eec1`: MediaPipe landmark yaw/pitch/roll canonicalization with pose-invariance and mirrored-landmark regression coverage. This is sparse landmark pose canonicalization, not dense facial reconstruction or biometric identity recognition.
- PR #608 merged as `637611b603cd253450478df3a5ab6e9f1f4d3039`: current 2D Story/Arena/Co-Play renderer paths consume canonical eight-way directional metadata for enemy, hero and companion. It does not prove all genres, arbitrary scenes, 3D NPCs or every runtime are wired.
- Earlier 22 December merges #588–#607 also include render-state restoration, camera coverage, animation frame export, Hero atlas binding, procedural style separation and bounded humanoid construction refinements. Their capability boundaries remain as recorded in their PRs; do not infer end-to-end prompt-to-playable completion from these individual merges.

### Current open issue inventory — 11

- **#110 — OPEN / RELEASE HOLD:** production security, authenticated readiness, multi-instance Redis/OAuth, tenant/resource authorization, CSRF/edge controls, provider spend caps and authenticated production smoke remain unverified.
- **#106 — OPEN / PARTIAL:** quality governance across security, reliability, resource bounds, platform compatibility and measured performance.
- **#113 — OPEN / PARTIAL:** canonical contracts and deterministic subsystem integration.
- **#114 — OPEN / PARTIAL:** typed language, aggregate semantics, deterministic RNG and common-subset cross-target differential fixtures. Go/Python/LuaJIT remain Native C ABI v1 World/Entity adapters, not .mg compilers or MBIN2 runners.
- **#121 — OPEN / PARTIAL:** MCP modern/legacy protocol support exists, but full Streamable HTTP and official conformance are not established.
- **#328 — OPEN / PARTIAL:** local asset intake, GIF, ZIP import/export and same-session offline handling exist; authenticated resumable remote transfer, durable cross-session bytes, complete scene/project round trips, format fidelity, native adapters and physical-device validation remain outstanding.
- **#134 — OPEN / PLANNING/PARTIAL:** bounded read-only cross-engine and optical-media analysis/mapping; do not claim full importer or arbitrary project round-trip support without implementation evidence.
- **#183 — OPEN / DECISION/PARTIAL:** prohibited Zod/LM Studio SDK dependency path has been removed from main; the remaining issue is a product/capability decision and acceptance for dependency-free LM Studio parity. Do not restore the retired SDK or force a Zod override.
- **#265 — OPEN / PARTIAL:** Android minimum remains API 21; emulator checks do not certify physical Itel A70, ARMv7/ARM64 performance or full cross-platform language interop.
- **#353 — OPEN / PARTIAL:** Gradle alignment work has landed, but dependency inventory, Compose/Kotlin/AGP/CodeQL compatibility and upgrade policy still need explicit reconciliation.
- **#445 — OPEN / PARTIAL:** Google AI Studio pushes still require a full file-by-file and commit-level audit against canonical main; commit-count comparison is not a complete security or behavior review.

GitHub reports Issues **#382 and #386 as CLOSED** at this checkpoint. This records their tracker state only; it must not be interpreted as proof that every broad modality, visual-quality, physical-device, durable workflow or prompt-to-playable capability is complete. Remaining work is still governed by the open issues above and the explicit capability boundaries in merged PRs.

### Cross-workstream status

| Workstream | Status | Remaining evidence / blockers |
|---|---|---|
| Prompt Studio and prompt compilation | PARTIAL | Live provider-to-artifact acceptance, golden prompt quality, capability-based routing, provenance, cancellation and complete target validation |
| Humanoid/character generator | IMPROVED / PARTIAL | Artist review of anatomy, face, hands, feet, materials, deformation, topology/UV, animation quality and real-device performance |
| Procedural multi-style renderer | PARTIAL | Validate style separation across representative scenes and targets; prove visual diversity and stable semantics beyond deterministic offline fixtures |
| Directional sprite/animation | PARTIAL | #609 target-slot PR remains draft; visual acceptance and broader genre/runtime integration remain separate gates |
| Prompt-to-playable pipeline | PARTIAL | Production DAG raster artifact wiring, actual provider artifacts, repair loop, durable task journal and full gameplay smoke |
| Mungil Language / MBIN2 / WASM / C99 | PARTIAL | Typed aggregate semantics, deterministic RNG, full common-subset differential tests, host capability/resource proofs and ARM measurements |
| Unified Asset I/O | PARTIAL | Remote authenticated transfer, durable offline bytes, full round-trip fidelity and native adapters |
| MCP | PARTIAL | Streamable HTTP, transport lifecycle and official conformance |
| Backend security | BLOCKING / HOLD | Authenticated live readiness, tenant isolation, multi-instance state, CSRF/edge, billing caps and secrets/runtime proof |
| Android low-end performance | UNVERIFIED | Physical API 21 device, Itel A70 profiling, memory/thermal/soak and ARMv7/ARM64 measurements |
| Deployment | INCONCLUSIVE | Container smoke is not deployment; Vercel application-handler readiness remains unverified where Security Checkpoint intercepts requests |

### Release decision and execution guardrails

**Production release remains HOLD.** Do not equate passing source CI, container smoke, a READY Vercel build, or a merged PR with authenticated production readiness. No secret values are recorded here. Preserve the canonical parser/compiler/runtime/provider router/asset registry/task graph and extend their existing owners. Do not bulk-merge stale branches, weaken security checks, claim skipped Android jobs as passes, or mark visual/physical acceptance complete without evidence.

Next execution priority: (1) resolve #110 and #106 release/quality gates; (2) complete typed language and canonical contracts (#113/#114); (3) finish Prompt Studio/provider artifact acceptance and the existing generator-to-runtime path; (4) finish #328 asset I/O; (5) complete #121 MCP and #445 AI Studio governance; (6) run physical API 21/low-end device validation. PR #609 remains an isolated, already CI-green draft awaiting its review/merge disposition.


## Follow-up status poll — 22 December 2026 (Asia/Jakarta)

- Re-fetched the sole open PR, #609. It remains **Draft / open / not merged** at head `7924fdb531228a6061570990c3e20023705bc629`. GitHub currently reports `mergeable: false`; treat mergeability as unresolved and inspect the current base/head conflict state before any review-ready or merge claim. Exact-head Web/TypeScript run `51015289010`, Android scope run `51015289103`, and Cloud Run container smoke `51015288950` remain successful. Android build/instrumentation/API 21 jobs are path-skipped; Cloud Run deployment is skipped.
- The previous documentation commit `75e1527fb332ca128e1e1625dc17ef483efa3bd9` has Web CI run `51019274173` **cancelled** and Android CI run `51019274020` still **in progress** (Android scope job cancelled; Android build and instrumentation were still running at the latest job poll). Do not count this documentation commit as fully green.
- The subsequent roadmap commit `a2178a53d4d8462b7fe8616f8639ece27a92530b` has Web CI run `51019287097` **in progress** and Android CI run `51019286919` **pending** at the latest poll. Re-poll these exact runs before claiming post-merge CI completion.
- GitHub confirms #382 closed at `2026-12-21T21:40:46Z` and #386 closed at `2026-12-21T21:58:12Z`. Their bodies still contain older text saying the issues remain open and list incomplete acceptance work. The tracker state is closed, but the closure reason/acceptance evidence is not established by the issue body alone. Do not silently reopen or mark the capabilities complete; record this as a tracker/documentation inconsistency requiring owner review.
- Current repository search still returns 11 open issues: #106, #110, #113, #114, #121, #134, #183, #265, #328, #353 and #445. No additional open PR was returned besides #609.
- Production remains **HOLD**. CI green on a PR or container smoke is not authenticated production acceptance, visual artist acceptance, or physical Android API 21 validation.


## Continuation verification — 22 December 2026 (latest poll)

- Current canonical document was fetched from `main` immediately before this update (blob `780f941802fad5f7a4dec2c2377072c27b9aa267`). The prior exact-main documentation workflow for roadmap commit `a9a2b37954dd8f76b5681f1510a642af260f3132` is **cancelled** in both Web and Android runs (`51019597086`, `51019597029`); do not count it as a green checkpoint.
- The subsequent master-roadmap documentation commit `bb8edc99cbfb9f0f497b2a3f5f207c8fe208f606` has Web run `51019610381` still **in progress** and Android run `51019610378` **pending**. At the latest job poll, Web Node 24, CodeQL Actions, CodeQL Python and Dependency Review passed; Node 22/26 and CodeQL C/C++/JavaScript-TypeScript were still running. Android had no jobs started. Re-poll these exact runs before claiming post-merge CI completion.
- PR [#609](https://github.com/bowoheru37-crypto/MungilEngine/pull/609) remains Draft/open/unmerged at head `7924fdb531228a6061570990c3e20023705bc629`, base SHA `f9b40d16011bd62743549faf69c710a94cf4852b`, with GitHub `mergeable: false`. Its exact-head Web/TypeScript Node 22/24/26, Dependency Review and configured CodeQL jobs passed. Android scope passed; Android build, instrumentation and API 21 jobs were skipped. Cloud Run image build/start/HTTP smoke passed; deployment jobs were skipped. The four-file diff is limited to the existing Humanoid Generator panel, generator conformance tests, and two existing procedural/status documents. The binding path continues to use `liveAssetBridge.importBytesAndBind`; no second registry or binding API is introduced. Do not merge until the base/head conflict state is resolved, the full diff is reviewed, and the applicable exact-head checks are green.
- GitHub still reports one open Draft PR and 11 open issues (#106, #110, #113, #114, #121, #134, #183, #265, #328, #353 and #445). Issues #382 and #386 remain tracker-closed; their stale issue-body acceptance text still requires owner reconciliation, not an automatic reopen or a capability-complete claim.
- Prompt/generator/procedural capability remains **PARTIAL**: PRs #604–#608 add bounded humanoid detail/camera/pose handling and current 2D directional rendering, while #609 adds target-slot selection only on its unmerged branch. Visual artist acceptance, all-genre/runtime coverage, provider-produced prompt-to-playable artifacts, durable execution and physical-device profiling remain separate gates.
- **Production remains HOLD** under #110. No authenticated production readiness, physical API 21/Itel A70 acceptance, or actual Cloud Run deployment is established by the checks above.


## Base/head divergence recheck — 22 December 2026

- Canonical `main` at this poll is `e187aacc832a7b95198a25f4625e129a25cb5804`. The prior PR #609 base SHA `f9b40d16011bd62743549faf69c710a94cf4852b` is no longer current.
- GitHub compare `main...7924fdb531228a6061570990c3e20023705bc629` reports **diverged: PR head is 9 commits ahead and 5 commits behind**; merge base remains `f9b40d16011bd62743549faf69c710a94cf4852b`. This explains why the PR cannot be treated as merge-ready. Do not merge or force-update the branch. Rebase/update the PR against current main only after inspecting the five intervening main commits and reconciling conflicts while preserving the existing canonical asset bridge and tests; then rerun the full exact-head matrix.
- The latest push CI for documentation commit `e187aacc832a7b95198a25f4625e129a25cb5804`: Web run `51019873615` remains **in progress**; Dependency Review passed, while Node 22/24/26 and configured CodeQL jobs were still running at the latest job poll. Android run `51019873628` is **pending** with no jobs started. Do not call this commit fully green yet.
- The current PR #609 exact-head CI remains the previously recorded green Web/TypeScript + Dependency Review + configured CodeQL matrix, Android scope-only (build/instrumentation/API21 skipped), and Cloud Run container smoke-only (deployment skipped). These results do not transfer to a rebased head.


## CI continuation poll — 22 December 2026 (Asia/Jakarta)

- Latest documentation commit 1558ea26dea1fca6a0372d1af271d9d050897c0d has Web run [51020108163](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51020108163) **in progress** at this poll. Node 22/24/26 test/type/build stages are advancing; unit tests and API-token tests passed on the observed Node 22/24 jobs, and Dependency Review passed. Configured CodeQL C/C++ analysis completed successfully; JavaScript/TypeScript and Python analyses were still running. Do not call the Web workflow complete until its final conclusion is recorded.
- Android run [51020108042](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51020108042) completed with **android-scope success**. Android build, instrumentation and API 21 compatibility jobs were skipped because this was a documentation-only change; this is not device validation.
- PR [#609](https://github.com/bowoheru37-crypto/MungilEngine/pull/609) remains Draft/open/unmerged, head 7924fdb531228a6061570990c3e20023705bc629, GitHub mergeable=false. Its exact-head Web/TypeScript, configured CodeQL, Dependency Review and Cloud Run container smoke runs remain the earlier successful evidence; Android build/instrumentation/API21 and actual Cloud Run deployment were skipped. These results must not be transferred to a different head.
- The five commits between PR #609's merge base and the inspected main checkpoint are documentation-only changes; the two PR source files are not modified by those intervening commits. This narrows source-conflict risk but does not resolve Git ancestry divergence. No rebase, force update, merge, or Draft-to-Ready transition was performed. A supported merge/rebase operation and full exact-head revalidation are still required.
- **Disposition unchanged:** generator target-slot binding remains unmerged; all-genre runtime coverage, visual artist acceptance, physical API 21 validation, durable prompt-to-playable execution and production security acceptance remain open. Production stays **HOLD** under Issue #110.

## Prompt / generator / procedural continuation — 22 December 2026 (latest verified checkpoint)

- PR #610 merged the target-slot binding replacement for the closed-unmerged PR #609. The existing Humanoid Generator binds through the canonical liveAssetBridge.importBytesAndBind path; Enemy/Companion require the four-action directional schema. This is not all-genre or all-runtime coverage.
- PR #611 merged the normative non-pixel/photorealism acceptance and evidence vocabulary. Its requirements are not proof of renderer-wide enforcement or visual acceptance.
- PR #612 merged continuous PBR surface sampling refinements in the existing humanoid generator: tiered semantic maps at 128/192/256, linear magnification, trilinear mipmaps, bounded anisotropy request, and validator checks for complete maps/filtering. Focused tests, TypeScript and diff checks passed before merge. Physical GPU/performance review remains open.
- PR #613 merged the default continuous non-pixel prompt contract in the existing prompt builder, engine generation planner, regression tests and prompt-system docs. Exact-head Node 22/24/26, TypeScript/build, Dependency Review, configured language-specific CodeQL and Cloud Run image smoke passed; Android scope passed while Android build/instrumentation/API 21 jobs were path-skipped. This is prompt-intent enforcement, not a guarantee that provider-returned bytes are non-pixel.
- Existing eight-direction camera/render implementation is present in src/engine/humanoidGenerator.ts: eight subject-facing yaw steps, fixed/per-direction camera orbit, three elevation presets, orthographic/perspective projections, eight byte-verified gameplay views and a 96-image camera-coverage export path. The panel also exports directional animation frames/atlases for Idle/Walk/Jump/Attack and supports current Hero/Enemy/Companion binding through the canonical bridge.
- Existing classical construction coverage includes Loomis, Vilppu, Bridgman, Hogarth, Reilly, Asaro, Bargue, Gurney, Notan and perspective/value methods. These methods influence bounded construction metrics, landmarks and prompts; they do not turn the current smooth-metaball/MarchingCubes base body into a fully sculpted artist-grade anatomical mesh.
- Consented MediaPipe Face Landmarker input is used for bounded geometric landmark fitting only. It is not identity recognition, identity matching or biometric template storage.
- Remaining prompt/generator work: provider capability-to-artifact execution, actual media-byte validation across every modality, continuous-style enforcement at every procedural output owner, visual acceptance for face/hands/feet/materials/deformation, automatic raster artifacts in the production DAG, broader gameplay/runtime coverage, and physical Android API 21 profiling. Keep all of these marked partial until source tests and artifact/device evidence exist.
- Main post-merge checks are recorded above as a point-in-time snapshot; re-poll the exact current main SHA before release certification. Production remains HOLD under #110 and quality governance #106.


## PR #615 merged — continuous non-pixel procedural sprite output — 22 December 2026

- PR [#615](https://github.com/bowoheru37-crypto/MungilEngine/pull/615) merged into canonical `main` as `c07d8e5a99f23de305bca5c9a7192107c6f31015`.
- The existing sprite owner now carries explicit `renderingMode` metadata (`continuous` / `pixel-grid`). Non-pixel styles use coverage-aware high-resolution rasterization (256px default), allocation-free premultiplied-alpha bilinear resampling and bounded cache tiers. Explicit pixel/retro/raycast modes retain nearest-neighbour pixel-grid behavior.
- Default GenerationContext changed to semi-realistic PBR and non-dithered painterly surface technique. Explicit user-selected styles remain authoritative; unpinned style variation maps legacy pixel-only selections to continuous alternatives.
- Exact-head local validation: TypeScript lint passed; full suite 1,008 passed, 0 failed, 6 skipped; Vite production build passed; diff check passed.
- Exact-head CI: Node 22/24/26 passed; Dependency Review passed; individual CodeQL C/C++, JavaScript/TypeScript, Python and Actions jobs passed (aggregate CodeQL summary was neutral); Cloud Run container build/smoke passed; Android scope passed. Android build/instrumentation/API 21 jobs were path-skipped, and actual Cloud Run deployment was skipped because deployment configuration was unavailable.
- Acceptance boundary: this removes the coarse pixel-grid default/fallback in the existing 2D sprite owner. It is not artist-grade photorealism, does not replace the 3D humanoid/GLB path, and does not certify eight-facing visual quality, anatomical deformation, physical Android API 21 performance or production deployment. The 2D construction grammar still uses a bounded 32-unit design space rendered at higher output resolution.
- Next gates remain visual artist review of facial features/hands/feet/materials, complete 3D anatomical topology/deformation, eight-facing and animation atlas artifact review, all-genre/runtime binding, physical API 21 profiling and production security acceptance under #110.


## Humanoid appendage surface refinement — 22 December 2026

- [PR #617](https://github.com/bowoheru37-crypto/MungilEngine/pull/617) merged to canonical `main` as `9c94de4dbedc67acf41ad39e9bb1c12d5717f832`.
- Realistic/semi-realistic hand and foot details now encode a two-segment thumb/hallux and three-segment remaining digits, joint-transition volumes, nail plates, and GLB-exported per-digit metadata. Aggregate surface-segment counts: 28 across both hands and 28 across both feet.
- Existing 29-bone skeleton, four-influence skinning, animation library and GLB joint contract remain unchanged. This is surface segmentation, not independent finger/toe articulation or tendon/skin simulation.
- Exact-head local validation: lint passed; humanoid suite 31/31; full suite 1,008 passed, 0 failed, 6 skipped; production build passed; GLB validation and metadata round-trip passed.
- Exact-head CI: Node 22/24/26 passed; CodeQL JS/TS, C/C++, Python and Actions passed; Dependency Review passed; Cloud Run image build/smoke passed; Android scope passed. Android API 21 and instrumentation jobs were path-skipped, and Cloud Run deployment was skipped because deployment configuration was unavailable.
- Remaining acceptance: independent finger/toe rigging and animation, artist-reviewed anatomical proportions/topology, facial expression deformation, skin/hair/cloth quality, all-direction visual review, physical Android API 21 profiling and production deployment/security acceptance. Issue #382 remains OPEN; release remains HOLD.

## Humanoid Generator mobile-first control refinement — 22 December 2026

- Refined the existing `HumanoidGeneratorPanel` without adding a new UI subsystem or changing generator/runtime contracts.
- Kept the two primary actions visible (`Export GLB` and the four-state gameplay atlas); moved GLB auto-rig/retarget, LOD export, eight-direction plus 96-view camera export, and directional animation-frame export into a keyboard-accessible native disclosure section (`Advanced tools`).
- Preserved all existing controls, target-slot selection, explicit overwrite confirmation, byte-budget checks, and the canonical `liveAssetBridge` binding path. The camera export label now states that it includes the eight gameplay facings and the rendered camera review set.
- Validation on branch base `db27614d` using the repository-pinned Bun 1.4.5: `bun run lint` passed; focused humanoid/prompt/Prompt Director tests passed (53/53); Vite production build passed; `git diff --check` passed. Build continues to emit the existing large-chunk advisory (>720 kB); no bundle-splitting change was included in this UI-only increment.
- Full suite baseline: 1,040 passed, 6 skipped, 2 failed in `src/game/projectAnalyzer.test.ts` (Godot aggregate text-scan budget warning and Unity reference-budget warning). Both failures were reproduced after reverting the UI file to the unchanged base version; they are unrelated to this change and remain unmodified here.
- This is a mobile usability refinement only. It does not certify physical Android API 21 performance, photorealistic visual quality, or the broader prompt-to-playable acceptance gates. Exact-head CI and review remain required before merge.

## Prompt artifact-contract truthfulness — 22 December 2026

- Opened a narrow prompt-contract correction against the post-PR #620 mainline. The canonical `PROMPT_PROFILE_CONTRACTS` in `src/engine/promptTemplates.ts` previously described JPEG, MP3 and MP4/WebM outputs although `generationContracts.ts` does not accept those artifact formats.
- Corrected modality wording to distinguish the generic artifact contract from dedicated media routes: provider image accepts PNG/JPEG/WebP with bounded dimension/hash checks; server audio routes accept WAV/OGG structurally and MP3/AAC by signature/size; server video routes accept MP4/WebM by signature/size only. None of these signature/structure gates is a full decoder or perceptual acceptance.
- Tightened GLB wording to bounded glTF preflight and JSON procedural manifests, without implying complete topology, UV, rig, animation or runtime acceptance. Media structure checks are explicitly distinguished from full decode, pixel/audio semantics and perceptual review.
- Bumped the prompt profile version to `2026.12.2` and added offline tests that prevent unsupported format promises from reappearing.
- Scope is truthful contract metadata and tests only; no provider, runtime, decoder or media format support is added by this change.


## Provider image decode evidence — 22 December 2026

- Extended the existing server-side `imageGenerationProviders.ts` owner to decode provider-returned PNG bytes through the canonical bounded headless PNG decoder after signature/container/dimension/hash inspection. PNG output up to 2048×2048 must inflate and decode to the exact inspected dimensions and RGBA byte count; malformed compressed data fails closed with `IMAGE_OUTPUT_DECODE_FAILED`.
- Added `decodeStatus` to provider result metadata: `decoded` for successfully decoded PNG output within the decoder ceiling; `structure-only` for WebP/JPEG and larger PNG output. These formats still receive byte-length, SHA-256, MIME/signature/container and dimension checks, but no pixel-decoding claim is made. `verificationStatus: 'artifact-validated'` remains a byte/container integrity status, not perceptual quality or universal decode proof.
- Reused `browserMediaDecoder.ts`; no new image decoder, provider, registry or dependency was introduced. The decoder has bounded input, PNG dimensions and decompressed output limits. Regression coverage corrupts the IDAT zlib checksum while recomputing the PNG chunk CRC, proving that a structurally valid PNG with invalid compressed pixels is rejected.
- Validation on Node 24.24.0: image-provider and generation-contract tests 22/22 passed; after correcting the false-positive backend syntax guard, the full suite passed 1,012/1,012 with 6 skipped; TypeScript lint and Vite production build passed. Build retains the existing WABT `fs` externalization and >720 kB chunk advisory. Exact-head Node 22/24/26 CI passed on PR #622 head; PR merged to main as `16f7a20da8e1503d12b98d43bb18ddd4c9b00cc6`.
- Remaining: headless JPEG/WebP pixel decoders, perceptual/visual evaluation, all-modality provider-to-engine acceptance, and physical Android API 21 profiling remain open. This increment does not claim photorealism or production readiness.


## CI guard correction discovered during PR #622 — 22 December 2026

- Exact-head Web Node 26 unit tests exposed an existing false positive in `backendConfig.test.ts`: a regular expression classified the `readonly` array type in `UniversalMovementEngine`'s constructor signature as a TypeScript parameter property, even though it is not a parameter modifier and does not require Node's unsupported parameter-property transform.
- Replaced the broad constructor regex with a parameter-list-aware check that recognizes `public`/`private`/`protected`/`readonly` only before a parameter identifier. This keeps the Node 22 native strip-types guard strict while avoiding type-operator false positives such as `items: readonly Foo[]`.
- This is test-harness correctness only; `universalMovementSystem.ts` and runtime behavior are unchanged. The corrected guard and full Node 24 suite pass locally; PR #622 was subsequently merged after exact-head Node 22/24/26 CI passed; merge commit `16f7a20da8e1503d12b98d43bb18ddd4c9b00cc6`.


## PR #622 merge record — 22 December 2026

- PR #622 merged to canonical `main` as `16f7a20da8e1503d12b98d43bb18ddd4c9b00cc6` (squash merge); no open pull requests remained immediately after merge.
- Exact PR-head matrix passed: Web Node 22/24/26; CodeQL C/C++, JavaScript/TypeScript, Python and Actions; Dependency Review; Cloud Run container build/start/health/frontend smoke.
- Merge-commit push validation: Web Node 22/24/26, CodeQL C/C++, Python and Actions, Dependency Review, Cloud Run container smoke and Android scope passed. Android build/instrumentation/API21 were skipped because the change is outside Android. The merge-commit CodeQL JavaScript/TypeScript analysis was still running at this documentation checkpoint.
- Actual Cloud Run deployment was skipped; this work does not certify production deployment, photorealistic quality, headless JPEG/WebP decode, perceptual image QA, full audio/video codec validation, or physical Android API 21 performance.


## Continuous non-pixel procedural image regression — 22 December 2026

- Extended the existing `src/game/mediaStudioAndSegmentation.test.ts` coverage for the canonical `imageForge.ts` owner. A fixed-seed semi-realistic brief must produce `renderingMode: continuous`, a correctly sized RGBA buffer, and a headless SVG representation marked `geometricPrecision`; it must not silently fall into `pixel-grid` / `crispEdges` output.
- The same regression explicitly requests `ArtStyle: pixel_art` and verifies the separate `pixel-grid` / `crispEdges` path remains intentional. This protects both output families without adding a second generator or changing runtime behavior.
- Validation on the repository-pinned Bun 1.4.5: focused media suite 6/6 passed; full test suite 1,013 passed, 0 failed, 6 skipped; TypeScript lint passed; Vite production build passed; `git diff --check` passed. Existing Three.js >720 kB chunk advisory remains.
- Evidence boundary: this proves the local procedural forge can emit a non-pixel continuous raster/SVG representation and preserves explicit pixel-art behavior. It does not prove photographic detail, true high-frequency texture fidelity, artist-grade photorealism, external provider image quality, or eight-view visual consistency. Those require independent render/art review and measured multi-view acceptance.


## Image Studio continuous-preview rendering correction — 22 December 2026

- Corrected the existing `UnifiedMediaStudio` preview so `.pixel-crisp` is applied only to explicit pixel-grid output or selected pixel/retro/raycast styles. Continuous provider-generated and continuous procedural images now use normal browser image sampling instead of being forcibly displayed with pixelated/crisp-edge interpolation.
- Renamed the local option to **Offline Procedural Raster** and its size control to **Preview** so the local deterministic raster fallback is not presented as the only image-generation path or as a photorealistic renderer. Existing online Gemini image adapters remain separate.
- Scope is a frontend preview/display correction; it does not change provider routing, model quality, source artifact bytes, or generation algorithms. It is not evidence of photorealistic output or physical Android visual acceptance.
- Exact-head Web CI/build and visual review remain required before merge; no local/device rendering result is claimed at this checkpoint.


## Procedural image style isolation — 22 December 2026

- Corrected the existing `imageForge.ts` style gate: physical Atelier shading (5-value model, ambient occlusion, subsurface scattering, silhouette cleanup and antialiasing) is now selected only for `semi_realistic_pbr`. `watercolor_hand` no longer inherits skin/PBR shading flags merely because it is a continuous art style.
- Added a regression test for the style-to-shading contract covering semi-realistic PBR, watercolor, anime and pixel art. This is a profile-selection correctness fix; it does not claim watercolor pigment simulation, offline photorealism or artist-grade visual fidelity.
- Validation is pending exact-head CI; no local Bun execution is claimed in this checkpoint.


## Offline image provider isolation — 22 December 2026

- Fixed the existing Unified Media Studio route so selecting `Offline Procedural Raster` cannot fall through to Gemini for Edit or background-removal requests. Non-create provider operations now stop before any network request and display a clear explanation; the AI Edit control is disabled while the offline model is selected.
- Removed the implicit substitution of `local-fast-raster` with `gemini-3.1-flash-lite-image` in the outbound request. Online operations now carry the explicitly selected model, preserving provider transparency and avoiding an undisclosed remote call.
- Local pixel/palette/background/segmentation edit tools remain available; selecting an online image model is an explicit user action. This fixes route integrity only and does not claim the local raster forge can reproduce a remote model's fidelity.
- Exact-head Web/TypeScript, CodeQL, Dependency Review and container smoke are required before merge. Android/API21 physical behavior is not changed by this frontend-only correction.


## Consented MediaPipe facial-geometry reference import — 22 December 2026

- Exposed the existing `faceLandmarkReference` input in `HumanoidGeneratorPanel` through an optional, collapsed advanced section. Users must explicitly confirm permission before importing a single-face landmark JSON file (468 or 478 points; maximum 128 KiB).
- The parser accepts either the Mungil envelope (`landmarks`, `imageWidth`, `imageHeight`, optional `mirrored`) or a single-face MediaPipe Face Landmarker result envelope (`faceLandmarks: [points]` plus dimensions). Multiple faces, unsupported counts, invalid coordinates and invalid dimensions are rejected. Coordinates are copied into fresh frozen records before geometry fitting.
- On Generate, the existing humanoid owner consumes the reference to fit craniofacial geometry. Successful generation clears the raw landmark array from component state; the generated asset retains only the existing non-biometric fit metadata, not source frames or raw landmarks. No face identification, identity comparison or biometric template is performed.
- **Evidence boundary:** this is an opt-in import/geometry-fitting path, not a bundled camera inference pipeline. The app does not yet run MediaPipe Face Landmarker inference itself, package its model weights/WASM, or provide a live camera capture flow. Users must provide an already-computed MediaPipe result. Photorealism and visual match quality still require artist-reviewed rendered outputs.
- Exact-head Web/TypeScript tests, type-check, production build, CodeQL, Dependency Review and Cloud Run smoke are required before merge. Android physical/API 21 validation is not claimed for this web-only import UI.


## Provider image cache metadata verification — 22 December 2026

- Hardened the existing `cacheExternalGeneratedImage` MPAK7 boundary. It now inspects the actual encoded byte signature and header dimensions for PNG, WebP and JPEG, requires a supported image MIME match, requires integer dimensions and rejects provider/payload dimension disagreement before storing.
- Extended the existing `storage.ts` byte inspector to read JPEG SOF dimensions (bounded marker walk) so JPEG cache metadata is derived from the encoded file rather than caller declarations.
- Added regression coverage for valid PNG/JPEG cache keys, dimension mismatches, fractional metadata, truncated PNG, MIME/signature mismatch and invalid JPEG bytes.
- Evidence boundary: this cache check validates format signature and encoded dimensions. It is not a second full image decoder or a measure of perceptual/photorealistic quality; image-provider adapters retain their own bounded container/decode checks before the cache call. Exact-head CI is required.

## Procedural skin chromatic response — 23 December 2026

- Working branch: feat/procedural-skin-chromatic-response-2026-12-23, based on the current canonical main checkout at 627c487c3b7b008c4d800854d7226a64d18cf747.
- Focused change in the existing src/engine/proceduralSurfaceMaterials.ts owner: adds deterministic, low-amplitude profile-specific RGB response to base-color maps while preserving authored vertex-color swatches and all existing PBR map/filter/lifecycle contracts. Skin receives restrained warm channel bias; cloth remains near-neutral; leather, hair, metal and stone use bounded profile-specific modulation.
- Added regression coverage for chromatic skin response, cloth neutrality, opaque channel bounds and seed-stable replay. No new renderer, texture registry, runtime, package or third-party source/assets were introduced. The existing AO texture remains generated and validated as a map resource; binding it to glTF materials is deferred until a UV-channel/exporter implementation passes official GLB validation without regressions.
- Reference refresh documents MPFB2, CharacterCreator, SpriteCast, the 3D-to-2D Sprite Pipeline, SpriteKiln and 3D Gen TU as external study references. No code, models, weights, datasets or assets were copied. Exact source/model/asset licenses must be checked before future reuse.
- Face processing remains consent-gated, geometry-only MediaPipe landmark fitting. It is not facial identity recognition or person identification; raw images/landmarks are not persisted in generated asset metadata.
- Local validation: focused prompt/PBR/humanoid/camera tests 64/64 passed; full repository test suite 1,023 total, 1,017 passed, 0 failed, 6 skipped; TypeScript tsc --noEmit passed; production Vite build passed; git diff --check passed.
- Build emitted existing warnings: the wabt Node fs module is externalized for browser compatibility and some bundles exceed the 720 kB warning threshold. These are recorded for the separate frontend bundle-splitting/ergonomics workstream; no claim of a fully optimized mobile UI is made.
- Not yet merged. Exact-head GitHub Actions, security/dependency checks and Android API 21 compatibility/device profiling remain pending. Do not merge or deploy until the new branch head is pushed, CI is green and the actual PR head is rechecked.
- Remaining high-priority visual gates: artist-grade base topology/retopology, UV and texture baking, face/ear/teeth/eyelid topology and expressions, hair grooming, cloth pattern/drape/collision, pose-aware deformation, visual review across all eight directions and elevations, prompt/provider artifact acceptance, simpler responsive generator UI, and physical low-end Android profiling. Existing eight-direction and 96-camera systems are implemented paths, not proof of visual realism.

## Procedural craniofacial detail continuation — 23 December 2026

- Working branch: `feat/humanoid-craniofacial-details-2026-12-23`, based on canonical `main` after PR #629 merge (`88c2801f6b21cb5a5c2074dd29ce62213d2aae9d`).
- Extended the existing realistic/semi-realistic facial detail owner attached to the canonical `Head` bone. In addition to the existing sclera/iris/pupil/corneal highlight and eyelid contours, it now creates bounded nose bridge/tip/ala, paired ears, upper/lower lip contours and paired brow meshes from the existing craniofacial landmark contract. No second face mesh, rig, runtime or asset registry was added.
- Added GLB export assertions for all ten new facial feature nodes, generated geometry, metadata counts, and deterministic resource disposal. Non-realistic styles continue to allocate none of the PBR facial detail layer.
- Local validation: humanoid generator suite 32/32 passed; full repository suite 1,017 passed, 0 failed, 6 skipped; TypeScript `tsc --noEmit` passed; production Vite build passed; `git diff --check` passed.
- The current GLB test uses the official `gltf-validator` and reports zero errors for the exported realistic humanoid. This verifies structural export only, not artist-approved anatomy or perceptual realism.
- Remaining facial gates: expression/blendshape deformation, dynamic eyelid blink and gaze, dense topology/retopology, UV texture detail, occlusion-aware face fitting, and artist review across frontal/profile/three-quarter views. The new nose/lip/ear/brow meshes are static geometric accents and do not claim to solve these gaps.
- Build still reports the existing large WABT worker and Three.js vendor chunks. Mobile bundle splitting and physical low-end Android profiling remain separate acceptance tasks.
- Not merged. Exact-head Web/TypeScript, CodeQL, Dependency Review, Android scope and Cloud Run container smoke must pass before merge. Android API 21 CI path skips are not physical device acceptance; production remains HOLD.

## Runtime eye-pose controls — 23 December 2026

- Working branch: `feat/humanoid-eye-pose-controls-2026-12-23`, based on canonical `main` after PR #630 merge (`2a9496c37da42ba6247b43130eccc3158a1472af`).
- Added `applyHumanoidEyePose()` to the existing humanoid generator owner. It applies bounded horizontal/vertical gaze rotation (±30°/±20°) and independent left/right blink weights [0,1] to the existing realistic eye assemblies, stores only current pose values in runtime object metadata, and restores the exact neutral quaternion/scale when called with an empty pose.
- Input values are checked for finite numbers and clamped to the supported range. Non-realistic assets do not allocate the PBR eye assembly; explicit pose application to those styles fails with a stable unsupported-style error.
- Regression coverage verifies gaze changes, independent blink controls, clamping, exact neutral reset and non-finite input rejection.
- Local validation: humanoid suite 33/33 passed; full repository suite 1,018 passed, 0 failed, 6 skipped; TypeScript `tsc --noEmit` passed; production Vite build passed; `git diff --check` passed.
- The current blink control scales the eye assembly vertically; it is a bounded runtime pose primitive, not anatomically correct eyelid-surface deformation. No camera inference, face tracking, expression recognition, facial identity recognition or biometric storage is implemented. Blendshape/expression deformation and UI controls remain separate tasks.
- Production remains HOLD pending exact-head CI and broader visual/device acceptance.


## Humanoid eye-pose merge verification — 23 December 2026

- PR #631 merged to canonical main as `0ce934fbce882e4beb2c76e38a720886510adc9c` from exact reviewed head `8730f48ca8304e6ca5becdc4a0d46eb77adbb30d`.
- Exact-head Web Node 22/24/26, Dependency Review, configured CodeQL analyzers, Android scope classification, and Cloud Run container/HTTP smoke passed. Android build, instrumentation and API 21 jobs were skipped by path filters; Cloud Run deployment was skipped because deployment configuration was unavailable. These skips are not device/deployment acceptance.
- Post-merge local verification on canonical main: full suite 1,018 passed, 0 failed, 6 skipped; focused procedural/prompt/humanoid suite 94/94 passed; TypeScript type-check passed; production Vite build passed.
- Build still reports large WABT worker (808.53 kB) and Three.js vendor (758.65 kB) chunks. Mobile code-splitting and physical low-end Android profiling remain open. Production remains HOLD under the existing security/quality gates.


## Procedural image style and form-diversity refinement — 23 December 2026

A focused refinement now makes the local continuous humanoid raster path consume the selected art-style ID during construction instead of applying style only through palette/shading. Anime, PBR-like realistic and clay profiles use distinct head/torso proportions; prompt descriptors for feminine/masculine presentation, petite/tall stature, slender/muscular/heavy build, and dress/robe/armor/coat now affect the constructed silhouette and garment masses. The Image Studio exposes a 256px local detail target and states the offline raster's limits clearly.

Verification on this branch: focused procedural/prompt/humanoid tests 87/87 passed; full repository test command 1,019 passed, 0 failed, 6 skipped; TypeScript type-check passed; production Vite build passed; git diff --check passed.

This is a bounded improvement to the deterministic low-resolution raster path, not a photorealism implementation. It does not add diffusion inference, anatomically complete 2D rendering, true scene composition, or 2D-derived eight-direction views. The 4×8 sprite sheet generated by Auto-Animate remains four animation frames across eight animation states, not eight facing directions. Genuine eight-direction views currently require the 3D Humanoid Generator and its directional camera export. Continue provider-to-artifact integration, dedicated environment-scene composition, facial/hair/garment detail, multi-view 2D/3D consistency, and mobile device profiling as separate acceptance items.


## Environment scene compositor and production-DAG integration — 23 December 2026

PR #633 was merged to canonical main as 187e999961a6a2085424ffc703fa5216e895315e after its exact-head Android, Web/TypeScript, CodeQL and Cloud Run workflow runs completed successfully.

A follow-on branch adds the first executable environment-scene stage to the existing production DAG. sceneCompositor.ts composes the existing continuous procedural landscape field with seeded semantic environment props (architecture, foliage, rocks, lanterns, crystals, waterfalls and gameplay platforms), category-specific Constructive Drawing plans, six declared depth layers, a bounded Tilemap2D collision/decor/hazard layout, a deterministic tile atlas, Camera2D framing, and canonical PBR material-map factories. The result is a complete environment composition and playable layout rather than a single character sprite enlarged to scene size.

The production compiler now emits scene tasks from Prompt Director scene briefs and a primary environment task in deterministic fallback mode. productionPipelineExecutor runs the bounded scene compositor, compiles its RGBA result through the existing browser PNG / headless SVG encoder path, hashes the exact bytes, performs structural artifact inspection, and then hands the verified bytes to the existing persistence/journal pipeline. Online provider outputs continue to use the existing provider adapters and the same executor artifact-verification boundary; this local compositor does not claim to be a diffusion model.

Evidence on the branch: full npm test — 1,025 passed, 0 failed, 6 skipped (1,031 total); focused scene/compiler/pipeline/humanoid/media tests passed; npx tsc --noEmit passed; Vite production build passed; git diff --check passed. The build continues to report the existing WABT browser fs externalization and large Three.js / Firebase / WABT chunk warnings.

Existing eight-direction humanoid camera rendering and animation sampling are reused, not duplicated: the canonical renderer has eight subject-facing yaws, fixed shared framing bounds, and animation clips sampled independently across directions. The directional atlas composer keeps action rows distinct. GLB camera-node export, eight-direction PNG byte verification and multi-action directional atlas tests already pass. The 2D scene compositor does not fabricate unseen character views.

Remaining acceptance work: visual review across all 12 UI art styles and scene genres; provider-backed scene image generation with real model credentials and artifact comparisons; 3D environment mesh/terrain export and scene-to-runtime binding; full scene parallax rendering and authored prop assets; Android physical-device memory/frame-time profiling (including Itel A70); and production CI on the exact follow-on PR head. No photorealism or physical-device performance certification is claimed by this deterministic first scene stage.


## Dependabot exact-head CI result — 23 December 2026 (latest rebase)

- PR #649 exact head: `4bdf7a6fb2ceb42ff2947ee19b36b72bf3618a18`. Web/TypeScript run [51285940705](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51285940705) completed with Node 22/24/26, Dependency Review, and configured CodeQL analyzers passing. Android run [51285940733](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51285940733) failed in both Android build and GLES3 instrumentation at `:app:checkDebugAarMetadata`. Three resolved artifacts require compileSdk 37+: Navigation Compose 2.10.2, Lifecycle ViewModel Compose 2.11.0, and Lifecycle Runtime Compose 2.11.0; app compileSdk remains 36. The API21 compatibility job was skipped because the Android build gate failed. This PR is not mergeable by acceptance policy.
- PR #650 exact head: `3f85146844aeec19cc55e293b506d609ac821f4a`. Earlier exact-head Android run [51179887769](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51179887769) failed manifest merge because Firebase App Check Debug 20.1.1 declares minSdk 24; the product minimum remains API 21. Do not use `tools:overrideLibrary` or raise minSdk.
- Both PRs remain open and unmerged. Their blockers and required compatible alternatives were recorded in PR comments and issue #353. Do not infer merge safety from GitHub's `mergeable=true` field; exact-head required checks failed.
- Mainline documentation checkpoint before this note: `main` file blob was updated separately from runtime code. No app/toolchain change is claimed by this documentation-only reconciliation. Production remains HOLD.


## Dependabot disposition — 23 December 2026 (focused rerun)

- PR #650 is CLOSED WITHOUT MERGE. Exact-head Android CI showed Firebase App Check Debug 20.1.1 declares minSdk 24, which violates the API 21 product floor. A close-without-merge comment records the reason; no manifest override or minSdk increase was made.
- PR #649 was narrowed after the full Dependabot batch failed Android acceptance. The branch now changes only kotlinx-coroutines-android 1.10.2 -> 1.11.0; AGP, Fragment, Navigation Compose and kotlinx-serialization remain at canonical main versions. PR title/body were corrected to match the actual diff.
- New focused PR #649 head: ec7c6dec792690f91eea183351d010be59fa98dd, based on main fd7b6bc80673b83c9b03be3ff51c5fd1b3442170. Dependency Review passed; Android scope classifier passed; Android build/instrumentation and Web/CodeQL jobs were still queued or running at this documentation checkpoint. Do not merge until all exact-head required jobs, including API 21, finish successfully.
- Open PR inventory at this checkpoint: #649 only. #650 is closed unmerged. The previous five-update dependency batch is not accepted; the narrowed coroutine-only change is pending validation.
- Issue #353 remains open for the coordinated Android toolchain and dependency compatibility work. Product minSdk remains 21 and compileSdk remains 36.


## PR disposition correction — 23 December 2026

- Dependabot recreated/split PR #649 into the single-dependency update `kotlinx-coroutines 1.10.2 → 1.11.0`, exact head `ec7c6dec792690f91eea183351d010be59fa98dd`. This removes the API-37-only Navigation/Lifecycle artifacts from the candidate. Web/TypeScript, CodeQL and Android checks for this exact head are still running; no merge is claimed.
- PR #650 (Firebase BoM 35.3.0) is now CLOSED WITHOUT MERGE after its confirmed API 24 App Check Debug conflict. This is a rejected dependency update, not a merged change. Reconsider only through a separately tested Firebase set that preserves API 21.
- Current open PR inventory is now one item: #649. The API21 minimum is unchanged. Production remains HOLD until exact-head CI completes and required acceptance evidence is green.
