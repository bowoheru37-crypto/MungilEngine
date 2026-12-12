# MungilEngine Continuation Audit — 12 December 2026

**Repository:** `bowoheru37-crypto/MungilEngine`  
**Main baseline at audit:** `632806e0db794ca1e5d063b85463ba28caa73ca2`  
**Operating rule:** Continue from the verified mainline and exact PR heads. Do not rebuild from zero, duplicate existing owners, bypass CI or merge stale branches.

## 1. Completed in this audit

### PR #338 — merged
- Corrected the API token generator workflow to call the actual Node test file and CLI directly instead of undefined npm scripts.
- Added a non-secret CLI output-format assertion.
- Exact-head Web/TypeScript (Node 22/24/26), Android build, Android instrumentation, API 21 compatibility, CodeQL and Dependency Review all passed.
- Merge commit: `83e5ff72e10d7c9535d023b5d8ccf042cd6f5874`.

### Dependency PRs #339 and #340 — closed, deferred
- #339's Navigation Compose 2.10.2 fails AAR metadata against compileSdk 36; Kotlin 2.5.0 fails the current CodeQL Java/Kotlin extractor.
- #340's Compose BOM 2026.12.00 resolves artifacts requiring API 37.1, beyond the API 37 maximum documented for the current AGP 9.5 line.
- No security checks were disabled and no AAR metadata checks were bypassed.
- Coordinated upgrade plan: issue [#353](https://github.com/bowoheru37-crypto/MungilEngine/issues/353).

### Stale branches superseded
- #333 and #335 were ported to clean current-main candidates #354 and #355.
- #341 and #342 were ported to clean documentation candidates #350 and #351.
- #344 was ported to clean documentation candidate #352.
- Earlier rebased candidates #348 and #349 were replaced by #354 and #355 after main advanced.
- The superseded PRs were closed with links/reasons in their conversations; their source branches remain available for provenance. PR #352 was superseded by #357 after the Game Prompt-to-Playable documentation merged.

### PR #350 — merged
- Persistent project skill, repository `AGENTS.md` and AI operating model merged after Web/TypeScript Node 22/24/26, all CodeQL, Dependency Review, Android build, instrumentation and API 21 compatibility checks passed.
- Merge commit: `25dc964d9e14eb3140a50184bce451a45d2118d5`.

### PR #351 — merged
- Game Prompt-to-Playable skill, operating model, documentation index and playbook integration merged after Web/TypeScript Node 22/24/26, all CodeQL, Dependency Review, Android build, instrumentation and API 21 compatibility checks passed.
- Merge commit: `1b2bb1f523771ebd414edde222135a37c74f898b`.

### PR #354 — merged
- Asset Workshop intake hardening and its canonical regression-test registration merged after Web/TypeScript Node 22/24/26, CodeQL, Dependency Review, Android build, GLES3 instrumentation, API 21 compatibility and Cloud Run container smoke test passed.
- Merge commit: `df8908fae2e2703d9286e23783a84529484baa6b`.

## 2. Active exact-head candidates

| PR | Scope | Last observed CI state | Merge gate |
|---:|---|---|---|

PRs #350, #351, #354, #357, #358, #360 and #361 have been merged. No narrow code candidate remains open from this audit; only this continuation-audit PR remains alongside Draft integration workspace #330. Do not merge based on results from superseded PR heads. Re-check exact head SHA and current mergeability immediately before each merge.

### PR #357 — merged
- Google AI Studio integration guide and documentation index merged after Web/TypeScript Node 22/24/26, all CodeQL, Dependency Review, Android build, instrumentation and API 21 compatibility passed.
- Merge commit: `991fb963fc36505c4fa28c9cde4e0007108bebce`.

### PR #358 — merged
- Fixed-capacity SoA ECS storage, generation-checked handles, dense compaction, Float32 overflow protection and regression tests merged after Web/TypeScript Node 22/24/26, all CodeQL, Dependency Review, Android build, GLES3 instrumentation, API 21 compatibility and Cloud Run container smoke test passed.
- Merge commit: `5acf0ef8ab434f186787eaa239fa6bb3c35bc449`.
- Cloud Run deployment itself was skipped because deployment configuration is not present; the container build/smoke test passed.

### PR #360 — merged
- Aligns the standard Gamepad API face buttons and shoulder/trigger aliases with the runtime input reader.
- Canonical mapping: Space/Gamepad south=A jump, KeyC alternate jump, J/Gamepad west=X attack, Gamepad east=B dash, north=Y heal; trigger aliases remain explicit.
- Updated stale Space=attack assertions to the new Space=jump contract and narrowed Gamepad mapping type in tests.
- Exact-head Web/TypeScript Node 22/24/26, type-check, production build, failover smoke, static analysis, all CodeQL, Dependency Review, Android build, GLES3 instrumentation, API 21 compatibility and Cloud Run container smoke passed.
- Merge commit: `0aae558037cd8b20b18ecc6b5b1161a5d7042ba1`.
- Cloud Run deployment itself was skipped because deployment configuration is absent; container smoke passed.

### PR #361 — merged
- Connects prompt generation to the playable 2D/2.5D runtime through Adaptive Game Plan, Multi-Agent production planning, GameSpec and executable asset graph validation.
- Materializes the generated blueprint into the fixed-step runtime and passes the world into the app without rebuilding it.
- Documents the 3D sandbox limitation and pending asset-generation state instead of claiming unsupported behavior.
- Exact-head Web/TypeScript Node 22/24/26, CodeQL, Dependency Review, Android build, GLES3 instrumentation, API 21 compatibility and Cloud Run container smoke all passed.
- Merge commit: `632806e0db794ca1e5d063b85463ba28caa73ca2`.

## 3. Held integration work

### PR #330 — keep Draft
- Large integration workspace (58 changed files in the recorded snapshot).
- Current comparison observed 227 commits ahead and 6 behind main, with divergence.
- Earlier green CI belongs to an older head and is not merge evidence for the current base.
- Keep as an integration/reference workspace; extract independently verified changes into narrow PRs. Do not merge wholesale until its scope, overlap and exact-head tests are reconciled.

### PRs #345 and #346
- Closed without merge. Do not reopen automatically; inspect current main and replacement PRs first to avoid duplicating device-input or prompt-to-playable work.

## 4. Known toolchain blockers and references

- Android project currently uses compileSdk 36 and AGP 9.5.3.
- Compose libraries from the latest 2026.12 BOM require API 37.1; AGP 9.5 documents maximum API 37.
- Kotlin 2.5.0 is not accepted by the repository's current CodeQL Java/Kotlin extractor. The Kotlin Gradle compatibility table must be checked together with AGP and Gradle before a new version set is selected.
- Track coordinated changes in issue #353. Never fix this by disabling CodeQL or bypassing dependency metadata validation.

Official references:
- [Android Compose setup and compileSdk compatibility](https://developer.android.com/develop/ui/compose/setup-compose-dependencies-and-compiler)
- [Android Gradle Plugin API-level support](https://developer.android.com/build/releases/about-agp)
- [Kotlin Gradle/AGP compatibility](https://kotlinlang.org/docs/gradle-configure-project.html)

## 5. Required next actions

1. Poll exact-head CI for #350, #351, #352, #354 and #355.
2. Fix any failing test at its source; do not weaken tests or security analysis.
3. Merge only when the PR is open, non-draft, based on current main, mergeable, and all required checks are green at its exact head.
4. After each merge, record merge SHA and re-check main before starting the next merge.
5. Close superseded branches only after their replacement is merged.
6. Re-audit #330 and every remaining open PR; preserve the existing architecture and avoid duplicate generators, schemas, provider routers or runtime owners.

## 6. Continuity protocol

Before every subsequent task:
- Read this audit and the repository agent skills.
- Refresh main SHA, open PRs, branch heads, CI runs and issues from GitHub.
- Reuse existing implementations/tests and record exact changed files and commits.
- Update this audit when status changes; never treat this dated snapshot as live after a later merge.


## 7. Latest continuation update — 12 December 2026, 12:06 Asia/Jakarta

This section supersedes earlier PR inventory and next-action snapshots above. Live GitHub was re-queried before work.

### PR #380 — merged
- Added `src/engine/creativeVariation.ts`: deterministic prompt-driven art-direction planner covering style, camera, palette, line language, surface technique, composition, art-director voice, lighting, silhouette and detail density.
- Added `src/engine/creativeVariation.test.ts`: deterministic replay, Unicode NFC/case normalization, variation diversity, preservation of explicit constraints, fingerprint behavior and invalid-input rejection.
- Updated `package.json` so the new suite runs in canonical `npm test`; existing suites were retained.
- Exact PR head: `901a6c52a840b9d3f6bdb02028104d9d6235d0f7`.
- Exact-head Web/TypeScript Node 22/24/26 tests, type-check, production build, failover smoke, security policy scan and static analysis passed.
- CodeQL JavaScript/TypeScript, Python, Java/Kotlin, C/C++ and Actions passed; Dependency Review passed.
- Android JVM tests, debug/release APK builds, API 36 GLES3 instrumentation and API 21 install/launch compatibility passed.
- Cloud Run container build and HTTP/frontend smoke passed. Actual Cloud Run deployment was skipped because deployment configuration was unavailable.
- No PR review threads or review submissions were present at merge.
- Squash merge commit: `062512b999e1c1b1f3a86836c60accdc4ff4c4ca`.
- Post-merge push CI was triggered for the merge commit: Android run `48934492161` (in progress at audit), Web/TypeScript run `48934492204` (queued), Cloud Run run `48934492254` (queued). These are distinct from the already-passed exact PR-head checks; poll them before treating mainline post-merge CI as complete.

### Current live PR disposition
- PR #380 is merged and closed.
- PR #330 remains open Draft integration workspace; its recorded head is `ab0ad313377ebc1fcd6faab2cda858253d92dd6a`. Its branch is divergent from current main and must not be merged wholesale. Extract narrow, independently tested changes only.
- No other open PR was returned by the current open-PR search.

### Highest-priority unresolved work
- Issue #110 remains a production security blocker: production Redis secrets, multi-instance atomic quota proof, authenticated browser identity/session, CSRF, tenant/project authorization, edge WAF/bot controls, vendor spend caps and authenticated production smoke are still unverified.
- Issue #183 remains a dependency security blocker: LM Studio SDK still resolves affected Zod 3.25.76. Do not force Zod 4 into the incompatible SDK.
- Other open issues remain #106, #113, #114, #121, #134, #265, #328 and #353. Their acceptance criteria must be re-read from live issue bodies before implementation; related merged subtasks do not close the parent issues.

### Next execution sequence
1. Poll post-merge Web, Android and Cloud Run runs for `062512b999e1c1b1f3a86836c60accdc4ff4c4ca`; inspect failed job logs if any.
2. Re-fetch current `main`, open PRs and all 10 open issues. Do not rely on the prior 12 December morning snapshot.
3. Prioritize #110 and #183 through evidence-backed, narrowly scoped work. Production secrets, vendor credentials and live identity acceptance cannot be fabricated or declared complete from source-only CI.
4. Continue issue #113/#114/#121/#134/#265/#328 with one canonical owner per domain, preserving MBIN2 v2, Typed IR/WASM Host ABI v1 and Android API 21.
5. Keep #330 Draft; review its current diff against latest main and extract only non-duplicative, independently testable units.
6. Update this audit and the canonical `docs/ROADMAP_AND_STATUS.md` after each meaningful merge or blocker transition.


## 8. Live continuation update — 12 December 2026, 14:12 Asia/Jakarta

This section supersedes the 12:06 snapshot above. Live GitHub was queried again against the repository's current default branch.

- Main HEAD at observation: `3fa7385c922a908dce7ff40385754a59cd7f8b48`.
- Open PRs: 4 — #330, #390, #391, #392.
- Open Issues: 12 — #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #386.
- The earlier open PRs #381, #383, #384, #385, #387 and #388 no longer appear in the open-PR search. Their final disposition must be cross-checked against merged/closed PR records and mainline commit history before counting each as delivered.
- No repository source changes or merges were made during this audit pass.

### PR exact-head audit

| PR | Head | Observed state | Exact-head checks | Disposition |
|---:|---|---|---|---|
| #391 | `31e5f080ffd0523e0b83a1bcb6328c7b4de8bece` | Draft, mergeable metadata true | Node 22/24/26, Android, instrumentation, API 21, Dependency Review, Cloud Run image smoke and individual CodeQL analyzers successful; aggregate CodeQL neutral; deployment skipped | Hold Draft pending independent diff review and required-review confirmation |
| #390 | `089501331df6455d040be6e5e7deb32b1231dc9c` | Draft, mergeable metadata true | Same check disposition as #391 | Hold Draft pending mesh/material ownership, lifecycle and cleanup review |
| #392 | `689e2bbec6e78a3894585ad7346c005aa14bcb33` | Draft, mergeable metadata true | Same check disposition as #391 | Hold Draft pending numerical proof review and language/backend boundary review |
| #330 | `ab0ad313377ebc1fcd6faab2cda858253d92dd6a` | Draft, GitHub reports non-mergeable | Existing recorded checks are from an older integration snapshot | Do not merge wholesale; branch base is stale/divergent and must be reconciled or decomposed |

No review submissions were present for #390, #391 or #392 at this observation. Passing individual CI jobs is not a substitute for review or branch-protection required checks. Cloud Run deployment is not verified merely because container build/smoke passes.

### Live issue risk triage

| Issue | Current interpretation | Required next proof |
|---:|---|---|
| #110 | Production security blocker | Production Redis secret configuration, multi-instance quota/fail-closed proof, authenticated identity/session + CSRF, tenant/project authorization, edge protections, vendor spend limits and live authenticated/anonymous smoke |
| #183 | Dependency security blocker | Remove affected Zod 3 runtime from LM Studio SDK path through compatible vendor release or fully tested adapter migration; do not force incompatible Zod 4 override |
| #353 | Coordinated Android toolchain blocker | Select supported AGP/Gradle/Kotlin/compileSdk set and pass CodeQL plus Android/API 21 gates without bypasses |
| #114 | Typed language/compiler workstream | Re-read staged L0–L9 checklist; distinguish completed frontend/IR slices from remaining verifier/backend and cross-target work |
| #121 | MCP compatibility partial | Pin official protocol fixtures and complete Streamable HTTP transport/conformance before claiming full modern transport support |
| #328 | Asset I/O partial | #391 only covers local staging path hardening; remote resumable transfer, atomic project round-trip, adapters and physical-device validation remain |
| #382 | Prompt workflow partial | Verify each modality through provider execution and actual artifact byte/hash/import acceptance; prompt templates alone are not end-to-end completion |
| #386 | Multi-agent procedure partial | Durable journal/replay, cancellation, idempotency, bounded retry, approval gates and post-repair measured QA are still acceptance requirements |
| #265 | Mungil domain standard-library roadmap | Versioned APIs and platform target must be implemented incrementally; do not claim all domains or Android API 21 complete from a host reference library |
| #113 | Canonical subsystem contracts | Evidence-based inventory, single-owner contracts, deterministic replay and cross-target conformance |
| #134 | Cross-engine/optical-media analysis | Read-only bounded parsers, golden fixtures, provenance, no protected-content circumvention |
| #106 | Quality governance | Exact release gates, security/reliability evidence, benchmark and maturity matrix; branch protection remains unchanged per repository instruction |

### Mandatory execution loop

1. Refresh `main`, open PRs, open Issues, branch heads, reviews, exact-head checks and relevant logs before every work batch.
2. Inspect PR diff and owning implementation/tests. Resolve stacked dependencies first; do not merge Draft PRs or stale integration branches.
3. Implement one coherent slice on a focused branch, add regression/property/fuzz tests as appropriate, and update the existing canonical contract and roadmap rather than creating duplicate documents.
4. Run narrow tests, full relevant Node 22/24/26 checks, TypeScript/build, CodeQL, Dependency Review, Android JVM/instrumentation and API 21 checks as applicable.
5. Re-fetch the exact head immediately before merge. Merge only non-Draft, review-approved, current-base PRs with all required checks passing. Re-fetch main and rerun post-merge checks after each merge.
6. Re-audit every open Issue against source, tests and runtime. Close only when every acceptance criterion is verified; otherwise keep open with precise completed/remaining evidence and blocker ownership.
7. Repeat until no open PRs and no open Issues remain. External prerequisites (production credentials, physical devices, provider accounts, WAF configuration) must be surfaced as explicit blockers; never fabricate evidence or close the tracking issue to manufacture a zero count.

### Current execution boundary

This audit pass only refreshed GitHub state and recorded the next work queue. It did not merge PRs, close Issues, modify production settings, or claim runtime acceptance. The next coding batch should start with a source-level audit of #391, #390 and #392 and the current #110/#183 blockers, then create narrowly scoped PRs from current main.


## 9. Live continuation correction — 12 December 2026, 19:36 Asia/Jakarta

This correction supersedes the 14:12 inventory above. It includes this documentation PR (#393), which was absent from the earlier count because that snapshot preceded its creation.

- Main base remains `3fa7385c922a908dce7ff40385754a59cd7f8b48`; PR #393 head before this documentation refresh: `cf4a9a027f6f178b712b861dc0d82f58d18b5d26`.
- Open PRs: 5 — #330, #390, #391, #392 and #393.
- Open Issues: 12 — #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382 and #386.
- #390 exact head `089501331df6455d040be6e5e7deb32b1231dc9c`: Web, Android and Cloud Run workflow runs report success. Aggregate CodeQL was previously reported neutral; deployment is skipped without deployment configuration. No submitted review or inline review thread. Hold Draft pending failure-injection cleanup coverage and explicit non-realistic single-material/no-map regression.
- #391 exact head `31e5f080ffd0523e0b83a1bcb6328c7b4de8bece`: Web, Android and Cloud Run workflow runs report success. No submitted review or inline review thread. Hold Draft: current NFC + JavaScript lowercase portable key is not full Unicode case folding. Add explicit behavior/tests for sigma variants and multi-code-point folds, or narrow the contract to a precisely documented filesystem equivalence model.
- #392 exact head `689e2bbec6e78a3894585ad7346c005aa14bcb33`: Web, Android and Cloud Run workflow runs report success. No submitted review or inline review thread. Hold Draft pending seeded property/differential tests against an independent exact BigInt oracle, including signed zero, subnormals, exponent extremes, translation/scaling and permutations.
- #393 exact head before this refresh `cf4a9a027f6f178b712b861dc0d82f58d18b5d26`: Web CI succeeded. Android JVM and GLES3 instrumentation succeeded, but the API 21 compatibility job was cancelled during install/launch; therefore Android/API 21 acceptance is incomplete for this PR and must be rerun/verified at the new exact head.
- #330 remains Draft and non-mergeable; 227 commits, 58 changed files, stale base and integration divergence. Continue narrow extraction only; no wholesale merge.
- No PR review submissions or inline review threads were present on #390/#391/#392 at this observation. Existing conversation comments identify the concrete acceptance gaps above.
- Security issues #110 and #183 remain release blockers. #110 requires live production secrets, multi-instance Redis, authenticated identity/CSRF, tenant authorization, edge controls and vendor spend limits. #183 still resolves affected Zod 3 through the LM Studio SDK; do not force an incompatible Zod 4 override.
- #382 and #386 are now explicit open workstreams; the 14:12 issue triage remains applicable. The previously merged #381/#383/#384/#385/#387/#388 have individually verified merge SHAs recorded in the PR #393 conversation correction.

### Next execution batch

1. Resolve #391 Unicode equivalence semantics and add the missing edge-case regression tests.
2. Add #390 partial-allocation failure injection and non-realistic style-path tests.
3. Add #392 exact-oracle property/differential tests with deterministic seeds.
4. Rerun #393's API 21 compatibility job at its updated exact head.
5. Re-fetch all heads, reviews, required checks and main before any merge. Do not mark aggregate CodeQL neutral or skipped deployment as a pass for a required gate.
6. Continue #110/#183 only with verifiable production/dependency evidence; continue #382/#386 against actual provider/artifact/runtime behavior.
7. Update this audit and roadmap after every material state change. Keep external credential, deployment, provider and physical-device prerequisites explicit; do not fabricate evidence or close issues to force a zero count.


## 10. Follow-up execution — 12 December 2026

- PR #391 received a follow-up test correction after reviewing the regression test against the existing staging API implementation. Collision-only batches with zero committable records report `ok: false` and `NO_SUPPORTED_ASSETS_STAGED`, while listing rejected entries in `unsupportedFiles`; the test now asserts this established behavior.
- PR #391 commits: `6ed8e06bc40a9191c1e78446185817ebb368af05` (Unicode fold profile), `41455976333f045f3171a645dc2bf13e0f023e51` (regression tests), `7ca5e91c7e4334996f656c0f39c79be5fa4fbb50` (contract documentation), `592c379873cac3980680a489ff1844f37fa4da04` (align collision result assertion).
- Exact head `592c379873cac3980680a489ff1844f37fa4da04` had no workflow runs returned at the time of inspection. Do not infer success or failure; await GitHub Actions and inspect all jobs at this exact SHA.
- PR #391 remains Draft. The added folding is explicitly a limited profile (sharp-s, capital sharp-s, long-s and Greek final sigma), not full Unicode Default Case Folding. A complete Unicode table/version and conformance suite remains future acceptance work if the project requires the broader contract.
- PR #390 and #392 diffs were re-inspected. #390 adds semantic palette-based PBR assignment for the generated humanoid path and strengthens group validation; its documentation correctly distinguishes estimated typed-array storage from actual GPU/heap use. #392 adds exact dyadic BigInt fallback for robust 2D orientation and documents its host-only status. Neither PR is approved for merge by this inspection alone.


## 11. Procedural PBR allocation hardening — 12 December 2026

- PR #390 (feat/humanoid-semantic-pbr-regions-2026-12) now constructs its four PBR DataTexture resources transactionally in src/engine/proceduralSurfaceMaterials.ts: if a later texture constructor throws, every earlier successfully-created texture is disposed before rethrowing.
- The PBR contract in docs/PROCEDURAL_PBR_SURFACES.md now records this partial-allocation guarantee and retains caller ownership/idempotent disposal for successfully returned map sets.
- Commits: 120f257dc2474330f68557b06b47b73f8572bbcf (transactional cleanup), 8002d8741c2d41f30c209b4f374f3d7d8b118aa6 (contract documentation).
- PR #390 remains Draft. Exact head 8002d8741c2d41f30c209b4f374f3d7d8b118aa6 had no workflow runs returned during inspection and GitHub reported mergeable=false; no test/CI success is claimed. No review threads were returned in the preceding inspection.
- The cleanup implementation has been reviewed statically, but deterministic fault-injection coverage for a failure on the Nth DataTexture construction is still desirable. The current change must not be described as test-verified until that coverage and exact-head CI are available.


## 12. Exact orientation differential regression expansion — 12 December 2026

- PR #392 adds 512 deterministic integer-coordinate triples checked against a separate BigInt determinant oracle. Each case also checks B/C reversal, cyclic permutation, translation invariance and positive uniform scaling invariance.
- The test coordinates remain exactly representable as binary64 integers, making the oracle independent of the implementation's dyadic decoding path. Existing focused cases still cover near-collinear, exactly collinear, subnormal and overflowing determinants.
- PR #392 commits: 4e959c0f36ebd078583231963891342aa4bc179a (seeded differential/property test), c2908ca0fb52db26ab9815f46e82acbc90cb2130 (math contract documentation).
- Exact head c2908ca0fb52db26ab9815f46e82acbc90cb2130 returned no workflow runs during inspection; PR remains Draft and GitHub reported mergeable=false. Do not claim tests or CI passed until exact-head workflows complete.


## 13. PBR allocation fault-injection coverage — 12 December 2026

- PR #390 now factors transactional cleanup through the internal createProceduralTextureResources factory. The production map builder uses this same helper for all four DataTexture allocations.
- The existing humanoid test suite now injects a failure in the third factory and asserts that the first two resources are disposed, the fourth factory is never invoked, and successful allocations remain caller-owned until explicit disposal.
- Commits: 87658a92bb5e2193527a4faffb99161c13925525 (internal transactional factory), 6bdc661899e3e7c86bbb62f561da0c6939229f48 (fault-injection regression test), 7b4d5a35189b8c95cba38af5bee517fc5eba6a8d (contract documentation).
- PR #390 exact head is 7b4d5a35189b8c95cba38af5bee517fc5eba6a8d. GitHub returned no pull_request or push workflow runs and no submitted reviews/review threads during the latest check. The PR remains Draft and merge readiness is not established. The test is authored but not executed/verified in this session.
- Security blockers #110 and #183 remain open: production secrets/Redis/identity/tenant authorization/edge controls/live deployment are not evidenced for #110; affected Zod 3.25.76 remains in the LM Studio SDK dependency path for #183. Do not claim either is remediated by source-only work.
- Prompt generation and multi-agent execution issues #382 and #386 remain open. #382 requires end-to-end provider execution plus verified modality artifact bytes and target-specific import/playability acceptance. #386 requires validated DAG execution, bounded retry/cancellation, durable checkpoints/resume and run evidence; the merged #388 fix only prevents QA metric fabrication.


## 14. Follow-up regression correction and CI evidence — 12 December 2026

- PR #391 Web/TypeScript run on the prior head `592c379873cac3980680a489ff1844f37fa4da04` failed one test: `staging rejects multi-code-point Unicode case-fold aliases as one collision group`. The failure was in the test expectation, not the path-fold implementation: the established `stageWorkshopAssetBatch` contract returns `ok: false` and `NO_SUPPORTED_ASSETS_STAGED` when every entry is rejected and there are no committable records. Per-file diagnostics remain in `unsupportedFiles`.
- Corrected the regression assertion and clarified `docs/ASSET_IO_PRODUCTION_CONTRACT.md`. Commits: `321a15b1adcac27707cd263869af8ad1db65f5e4` (test correction); follow-up documentation commit recorded on PR #391 after this audit update.
- PR #391 previous SHA `592c379873cac3980680a489ff1844f37fa4da04` Web CI had 748 passing tests, one failing test, and one skipped test; Android and Cloud Run workflows succeeded. New exact head requires fresh CI; do not transfer prior workflow results to it.
- PR #390 had all three workflows succeed at prior SHA `7b4d5a35189b8c95cba38af5bee517fc5eba6a8d` (Web/TypeScript, Android, Cloud Run). Subsequent rollback-hardening commits `ccb7ec4001ffd23b0783d77af8d04458ebd3a02e` (continue cleanup after disposer errors while preserving allocation failure), `be504049d19ebf5a6fb72fa140fcb2f5b7c5d42f` (fault-injection regression), and `cafe67e381f8c36a371d887c29e281c31c7620fe` (contract) advance the head; no workflow run was returned for this new exact head at inspection time.
- PR #390 currently reports mergeable=true after refresh, remains Draft, and has no submitted reviews/review threads in the last inspected state. Keep it unmerged until CI for the new exact head and required review/compatibility gates are verified.


## 15. Latest exact-head TypeScript feedback — 12 December 2026

- PR #390 CI on head `cafe67e381f8c36a371d887c29e281c31c7620fe` exposed a TypeScript control-flow narrowing error in the new disposal-failure regression: `assert.deepEqual(disposed, [])` narrowed the tracker such that later `push(7)` / `push(8)` calls were typed as `never`. Replaced that empty-array deep equality assertion with a length assertion; no production behavior changed.
- Fix commit: `705fa6f5ba9eb43b0034ff87e45ca6c68e1826b5`. A fresh exact-head CI run is required; the previous #390 web jobs failed at type-check and are not accepted as validation.
- PR #391 test correction commit `321a15b1adcac27707cd263869af8ad1db65f5e4` and contract clarification `29ae02a1e14091088613adc2a6e1dcc70cb41663` are now on its head. Fresh CI was queued/pending at inspection; prior failed Web test run was on the previous SHA and must not be carried forward.

## 16. Full PR/issue re-audit and green exact-head CI — 12 December 2026

### Exact-head workflow results
- PR #390 head `705fa6f5ba9eb43b0034ff87e45ca6c68e1826b5`: Web/TypeScript, Android (including `android-api21-compatibility`), and Cloud Run workflows completed successfully. Web matrix jobs (Node 22/24/26), CodeQL analyzers, and Dependency Review all succeeded. The previous TypeScript failure in the disposal-failure test was fixed in this head.
- PR #391 head `29ae02a1e14091088613adc2a6e1dcc70cb41663`: Web/TypeScript (Node 22/24/26), CodeQL analyzers, Dependency Review, Android (including API 21 compatibility), and Cloud Run workflows completed successfully. This supersedes the earlier one-test failure on the previous head.
- PR #392 head `c2908ca0fb52db26ab9815f46e82acbc90cb2130`: Web/TypeScript, Android, and Cloud Run succeeded at the inspected head.
- PR #393 head `ca8e340e1c6cafb81332c1a42aad8f41c6fce6d0`: Web/TypeScript matrix, CodeQL analyzers, Dependency Review, Android JVM/instrumentation, and explicit `android-api21-compatibility` all succeeded. Cloud Run workflow was not returned for this head; do not claim it succeeded.
- PRs #390, #391, #392 and #393 remain Draft. No submitted reviews or review threads were returned for these four PRs. Green CI alone is not approval; retain Draft until independent review and compatibility/security checks are complete.

### Integration PR #330 dependency collision
- PR #330 remains Draft and GitHub reports `mergeable=false`. It changes 58 files and overlaps focused PR #390 in `src/engine/humanoidGenerator.ts`, `src/engine/proceduralSurfaceMaterials.ts`, `src/game/humanoidGenerator.test.ts`; it overlaps #391 in `docs/ASSET_IO_PRODUCTION_CONTRACT.md`, `src/engine/assetIntake.ts`, `src/engine/assetStaging.ts`, `src/game/assetStaging.test.ts`.
- PR #330's last inspected CI (SHA `ab0ad313377ebc1fcd6faab2cda858253d92dd6a`) succeeded, but this does not validate the later focused changes. Its existing review explicitly says it remains draft and records outstanding asset I/O, PBR export, live provider credential integration, #110 production security, and #183 dependency advisory gaps.
- Treat #330 as an extraction/integration workspace, not a merge candidate. Rebase/reconcile it only after focused PRs are reviewed and their ownership is resolved; do not merge overlapping implementations in parallel.

### Open issue disposition
- #110 remains a production security blocker: actual production server-only Redis secrets, live multi-instance quota/fail-closed evidence, browser identity/CSRF, tenant/project authorization, edge WAF/bot/DDoS controls, vendor billing caps and live deployment verification are outstanding.
- #183 remains a dependency security blocker: LM Studio SDK still resolves affected Zod 3.25.76; do not force incompatible Zod 4 override.
- #328: #391 now has exact-head green CI for local path/collision hardening, but is still Draft/unmerged. Remote resumable transfer, atomic project round-trip, FBX/KTX2, native platform adapters and physical-device acceptance remain open.
- #265: #392 adds a host-side exact orient2d predicate and differential oracle coverage, but does not make it a Mungil-language intrinsic or cross-backend ABI. Broader language/math/platform acceptance remains partial.
- #382: prompt profiles/contracts exist, but provider execution, verified artifact bytes/hashes, modality/target-specific import/playability and end-to-end quality gates remain open.
- #386: the prior QA metric fabrication fix is not durable DAG execution. Persistent journal, idempotency, retry/cancellation, partial resume and human approval gates remain open.
- #106, #113, #114, #121, #134 and #353 remain open; their acceptance includes cross-subsystem conformance, typed language stages, complete MCP transport, read-only import adapters and coordinated Android/Kotlin/Compose toolchain evidence. Do not infer completion from adjacent PR CI.

No PR was merged and no issue was closed during this audit. Preserve MBIN2 v2, Typed IR/WASM Host ABI v1, C99 ABI v1 and current Android minimum/API 21 compatibility gates.
## 17. Production DAG ordering foundation — 12 December 2026

- Opened Draft PR #394: `https://github.com/bowoheru37-crypto/MungilEngine/pull/394` on branch `feat/production-dag-topological-order-2026-12`.
- Exact current head at creation: `afa284d98bcaca05f5c22b48992ab50210817b33`; commits include `5260859901afa9148971982875502a97e00113b0` (compiler primitive), `8a96294893939e33e860ce2669a127f4006ce570` (tests), and `afa284d98bcaca05f5c22b48992ab50210817b33` (workflow documentation).
- Adds `orderExecutableAssetGraph()` to the existing `gameProductionCompiler` owner. It validates before ordering, honors dependent-to-prerequisite `requires` edges, emits prerequisites first, uses lexical ready-node tie-breaking, and rejects malformed/cyclic graphs. It does not add a parallel orchestrator.
- Regression tests cover prerequisite ordering, stable repeatability and cycle rejection. Exact-head CI had not yet returned at the time of this audit; no test pass is claimed until Actions completes.
- Issue #386 received an execution update comment. This is only a deterministic DAG ordering primitive; durable run journal, task idempotency, bounded retries, cancellation propagation, resume, human approval checkpoints and actual artifact QA remain unimplemented/unverified.
- Issue #382 remains separate: prompt profiles/contracts are not proof of provider execution or artifact bytes/hash/import/playability acceptance.

PR #394 remains Draft and unmerged. No issue was closed.

## 18. DAG exact-head verification and persistence-owner audit — 12 December 2026

### PR #394 workflow completion at prior head
- PR #394 head `afa284d98bcaca05f5c22b48992ab50210817b33` completed all three workflow runs successfully: Web & TypeScript CI `48977780386`, Android CI `48977780371`, and Cloud Run Backup Deployment workflow `48977780376`.
- Web job matrix Node 22/24/26, TypeScript checks, production build, multi-platform failover smoke, repository security policy scan, cross-platform static analysis, Dependency Review and all five CodeQL analyzers completed successfully.
- Android JVM tests, APK debug/release assembly, GLES3 instrumentation API 36, and explicit API 21 debug/release install/launch compatibility job completed successfully.
- Cloud Run workflow's container build/start/HTTP health/frontend smoke job succeeded. Its actual Google Cloud Run deploy job was skipped because deployment configuration was missing; this is not a deployed-service acceptance claim.
- No reviews or review threads existed for #394 at this audit.

### Additional regression coverage and current exact head
- Added tests for lexical ordering of independent nodes, ignoring `bound_to`/`plays_in` presentation edges during execution ordering, and rejecting a dangling dependency without returning a partial order.
- Test commit: `58306f7d1b69e5aff2b4cefdf167163555515b88`.
- Current #394 head is now `58306f7d1b69e5aff2b4cefdf167163555515b88`. Fresh Web, Android and Cloud Run workflow runs `48978378738`, `48978378743`, and `48978378815` were in progress at the latest poll. The prior SHA's green results do not validate this new head; wait for exact-head completion.
- #394 remains Draft, unmerged, and has no independent review. Do not mark ready or merge based only on prior-head CI.

### #386 execution persistence owner audit
- `multiAgentStudio.ts` is still a sequential in-process coordinator over an in-memory event bus. Its result/event traces are not a durable run journal.
- `PersistentBrowserLogStore` in `src/engine/diagnostics/logStorage.ts` supports IndexedDB/localStorage/memory, but it is a bounded diagnostic log with retention/clear behavior and sanitized diagnostic fields. It must not be reused as an authoritative append-only workflow journal or artifact checkpoint store.
- `assetRegistry.ts` is the asset metadata/bytes IndexedDB owner; `runtime/projectDocument.ts` and `cloudSaveSync.ts` own project/save persistence. Neither is a production-run/task journal.
- The procedural adoption standard already calls for P2 bounded scheduler and P3 append-only events/checkpoints using appropriate existing persistence owners. No durable workflow persistence adapter was found in the inspected canonical owners. Next implementation must define explicit journal semantics and storage ownership before claiming restart/replay/resume.
- Preserve provider uncertainty: stable local task identity does not prove exactly-once provider side effects unless the provider supports idempotency keys and confirms the operation.

No PR was merged and no issue was closed in this continuation. Preserve MBIN2 v2, Typed IR/WASM Host ABI v1, C99 ABI v1 and Android API 21.


## 19. Exact DAG CI completion and run-journal contract PR — 12 December 2026

### PR #394 final exact-head CI
- Exact head `58306f7d1b69e5aff2b4cefdf167163555515b88` completed successfully:
  - Web & TypeScript CI `48978378738`: Node 22/24/26, TypeScript/build/test, Dependency Review and all CodeQL jobs passed.
  - Android CI `48978378743`: JVM, instrumentation and explicit API 21 compatibility jobs passed.
  - Cloud Run workflow `48978378815`: container build/start and HTTP health/frontend smoke passed. Actual Google Cloud Run deployment job was skipped because deployment configuration was absent.
- This is exact-head CI evidence, not a production deployment claim. #394 remains Draft and awaits independent review.

### PR #395 — provider-neutral run journal contract
- Opened Draft PR #395: `https://github.com/bowoheru37-crypto/MungilEngine/pull/395`.
- Current head at this audit: `8b8733feb34cf067cda3a8f30abfa27065b8c390`.
- Adds `src/engine/productionRunJournal.ts`: versioned event union, immutable deterministic replay, contiguous sequence/time validation, unique event IDs, bounded task attempts, per-attempt idempotency-key uniqueness, artifact-reference requirement, and cancellation lifecycle.
- Adds `src/game/productionRunJournal.test.ts` with eight lifecycle/replay/fault-path tests; registers it in the canonical `npm test` script. Updates the workflow operating model to distinguish a pure event journal contract from durable persistence.
- Exact-head Web, Android and Cloud Run workflows were created and were pending/queued at the latest poll. No CI pass is claimed for #395 yet.
- This is intentionally **not** a durable store, provider executor, scheduler, exactly-once guarantee, artifact verifier or crash-resume implementation. The next storage adapter must provide atomic append-if-next-sequence, durable commit acknowledgement, run-scoped authorization and deployment-topology-aware concurrency. Diagnostic stores are not reused.
- #386 received an update comment. It remains open.

No PR was merged and no issue was closed in this continuation.


### PR #395 CI correction note
- Initial test run for head `8b8733feb34cf067cda3a8f30abfa27065b8c390` found one failing incremental replay assertion (751 passed, 1 failed, 1 skipped in the Web test run). Root cause: the reducer dispatched `run_created` before checking whether its event ID was already present in the prior snapshot.
- Corrected validation order in `1b3053316a5b7a854ee9439b9b131ef9022e4e18`; duplicate event identity is now checked before event-type dispatch. Fresh exact-head Web/Android/Cloud Run workflows are queued/pending; no pass is claimed until completion.


### PR #395 follow-up CI correction
- After fixing the duplicate-event validation order, the next exact-head Web run found a TypeScript test-helper issue: generic `Omit` retained the discriminant `type`, so test payloads lacked a required property.
- Updated the test helper to omit the discriminant explicitly in commit `4a661810f7d61558407ae78e89d0235120dba398`. No production type checks were weakened.
- Fresh Web, Android and Cloud Run workflows for this SHA were pending/queued at the latest poll. Continue to wait for exact-head completion and inspect any further failures.


### PR #395 follow-up TypeScript correction
- At head `4a661810f7d61558407ae78e89d0235120dba398`, all 752 executed tests passed (one skipped), but `tsc --noEmit` found the final `UNKNOWN_EVENT_TYPE` fallback unreachable after exhaustive discriminated-union handling.
- Removed only the unreachable branch in commit `afb4b87e79a4f0e1003b6587e4954a0671a841ba`; no checks were disabled and no production type assertions were weakened.
- Fresh exact-head workflows are pending/not yet returned. PR #395 remains Draft until the new head passes all required checks.
