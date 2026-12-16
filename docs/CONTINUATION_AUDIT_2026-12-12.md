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


---

## Continuation update — 16 December 2026, Asia/Jakarta

This entry supersedes the earlier 12 December open-PR and issue snapshots. The canonical status summary is maintained in `docs/ROADMAP_AND_STATUS.md`; this file preserves the dated execution trail.

### Live repository snapshot

- Repository: `bowoheru37-crypto/MungilEngine`; default branch `main`.
- Main base SHA used for this audit: `15e84d79d1980bd57302047d2c86bd912b674715`.
- Live open PR inventory: #330, #391, #392, #393, #394, #395, #397, #398, #399, #400.
- Live open issue inventory: #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #386.
- Release remains HOLD. No code PR was merged and no issue closed during this audit.

### Newer narrow candidates

**PR #399 — SpatialHashGrid bounds guard**
- Head: `98478679ebc3dca59f809f8a926cc19c6733450c`.
- Adds a bounded-span rejection to the existing Android SpatialHashGrid owner, using Long arithmetic to avoid Int overflow and prevent partial indexing of pathological AABBs.
- The exact-head Web run `49785652939` fails the engineFusion test suite; the Android run `49785652863` was still in progress at the last poll.
- This addresses the Android regression also seen on #397/#400, but is not ready to merge until its own Android JVM/instrumentation/API 21 and full Web/security checks pass.

**PR #400 — importer test contract**
- Head: `cda57f199237d7c10dd3ddec6bab342a5984fbba`.
- Re-aligns engine import assertions to the canonical `projectImporters.ts` owner; it does not create another importer registry.
- Web run `49785796847`: Node 22/24/26 tests report 797 passed, 0 failed and 5 skipped, but type-check fails at `server.ts:1409`: the supplied provider union is broader than `TextAiProviderId` accepted by `TextAiProviderOverride`.
- Android run `49785796801`: JVM tests report 322 completed, 2 failed — SpatialHashGrid bounds/deduplication and MBIN2 VM memory-trim accounting. Instrumentation was in progress and API 21 compatibility was skipped at last poll.
- Cloud Run image workflow succeeded; this does not make the PR green.
- Keep Draft until type ownership and the two Android failures are reconciled on the exact head.

### Existing focused PR status

- **#397** head `f621e30edfb2ca8a9a511422b5fd78445ce1df0f`: VM trim change is present, but exact-head Web and Android workflows fail. Android has the SpatialHashGrid regression; Web Node 22/24/26 tests fail. Reconcile with #399 and inspect the complete Web assertion before merge.
- **#391** head `c2c0983393e6198b867ac019bdb5126938ec7a72`: asset staging collision guards; recorded Web and Android workflows fail. Cloud Run image workflow succeeds, but that is not a substitute for the failing checks.
- **#392** head `0f32a286d2eb7303704e598f76557fe8bbefba8a`: exact orient2D predicate; recorded Web and Android workflows fail; Cloud Run image workflow succeeds.
- **#394** head `3fe1a57729ac72d78febddd166bdb45c3cd38a2b`: production DAG ordering; recorded Web and Android workflows fail; GitHub reports mergeable=false; Cloud Run image workflow succeeds.
- **#395** head `20ad576537d5f083822ca1ada35d8f0e6a6bc624`: production run journal contract; recorded Web and Android workflows fail; Cloud Run image workflow succeeds.
- **#393** head `551fb5395f93b3f57b4aa7e54cf0dfbf222be43d`: dated audit is now stale and GitHub reports mergeable=false. This 16 December continuation entry supersedes its inventory.
- **#398** head `d682af593fef9622a527ad6166c9e0385e9b182e`: selective external-project adoption audit; documentation-only Draft. Its rejection of wholesale Next/Electron/MuAPI import remains consistent with canonical architecture.
- **#330** head `ab0ad313377ebc1fcd6faab2cda858253d92dd6a`: keep Draft and divergent; extract small validated work only.

### Blocker re-confirmation

- **#110 production security:** still open. The issue explicitly requires live server-only Upstash secrets, multi-instance quota proof, authenticated identity/session, CSRF, tenant/project authorization, edge protection, provider spend caps and production smoke. Source CI is not deployment evidence.
- **#183 dependency security:** still open. The issue records LM Studio SDK 2.1.0 resolving Zod 3.25.76 in an affected range. A forced Zod 4.6.6 override broke SDK runtime internals; do not reintroduce it.
- **#353 toolchain:** still open. Compose/API 37.1, AGP and Kotlin/CodeQL compatibility must be coordinated without disabling CodeQL or bypassing AAR metadata.
- **#386 generation workflow:** PR #388's QA false-pass fix is merged, but durable resume, bounded retry, cancellation, approval, task provenance and run-report acceptance remain open.
- The remaining open issues are listed in the canonical roadmap; do not close a parent issue because one subtask PR merges.

### Branch/history and next run protocol

The branch search returned a large paginated inventory with historical backups and feature/documentation branches. No branch was deleted. Cleanup requires complete pagination and explicit mapping of every candidate branch to its PR, unique commits and recovery value.

Next execution must:
1. Fix type-level provider narrowing at the canonical provider boundary; do not widen the type with unsafe casts or remove validation.
2. Reconcile SpatialHashGrid and VM trim fixes as separate source-level regressions, then re-run Android tests.
3. Fix importer tests to assert the existing registry contract without inventing unsupported conversion behavior.
4. Rebase or port only verified changes onto the latest main; re-check exact head SHA.
5. Require exact-head green Node 22/24/26, type-check/build, Android JVM/instrumentation/API 21, CodeQL and Dependency Review before merge.
6. Record merge SHA and post-merge mainline CI before marking any task complete.
7. Keep #110 and #183 as blockers until the external production and dependency evidence is supplied.

No runtime source, secrets, deployment settings, branch deletion or issue state was changed in this documentation update.

---

## Verified continuation update — 16 December 2026, after PR #399

This section supersedes the earlier open-PR snapshots above. Current canonical main is a65ff74c143d0777a839133ead7b490d691f5779.

### Verified PR disposition

- **#399 merged** at a65ff74c143d0777a839133ead7b490d691f5779. Exact-head Node 22/24/26 Web CI, Android JVM, instrumentation, Android API 21 compatibility, CodeQL and Dependency Review passed. Cloud Run image build/smoke passed; actual Cloud Run deployment was skipped because deployment configuration was unavailable.
- **#402 closed as superseded** by #399, which contains the stronger canonical importer-registry test correction.
- **#396 closed as incompatible**: the Gradle dependency batch produced Kotlin metadata 2.4.0 while the project compiler is Kotlin 2.2.0 and failed Android AAR metadata/JVM compilation. Do not retry these bumps independently; coordinate Kotlin Gradle plugin, Compose compiler, AGP and compileSdk first.
- **#393 closed as superseded** by this newer audit.
- **#391, #392, #394 and #395 closed as stale stacked branches** after their intended narrow deltas were re-extracted onto current main as #406 (asset staging path collisions), #403 (exact filtered orient2D), #404 (deterministic production DAG ordering) and #405 (production-run journal contract). The replacement PRs contain only the scoped changes and are awaiting exact-head CI.
- **#330 remains Draft** as the integration/recovery workspace. It is 227 commits ahead and 45 behind current main, with 58 changed files. Do not merge it wholesale; compare and extract only independently validated deltas. Preserve it until every remaining unique change has an explicit disposition.
- **#398 and #401 remain documentation-only Draft PRs** and require fresh exact-head checks.
- **#403–#406 remain Draft**. Their Node, Android and Cloud Run checks are pending/in progress at this audit point; none is merge-ready until all required checks pass on its exact head.

### Active open PR inventory at this update

#330, #398, #401, #403, #404, #405 and #406. This is a point-in-time inventory; re-query GitHub before any merge or branch cleanup.

### Execution policy

Keep MBIN2 v2, Typed IR/WASM Host ABI v1, C99 ABI v1 and Android API 21 unchanged. No PR is merged merely to reduce the open count. #110 production security and #183 dependency security remain release blockers; successful CI does not replace production identity, tenant authorization, CSRF, shared quota, billing-cap, or compatible LM Studio dependency evidence. Issue #386 remains open: #405 is only a pure in-memory journal contract, not durable storage, provider execution, retry scheduling or crash recovery.

## Verified continuation update — after PR #404 merge, 16 December 2026

- **#403 merged** at 9fd8f58dfa2f85fa5134a21066247dae35d2e8ee. The exact PR checks passed across Web/TypeScript, Android JVM, instrumentation, API 21, CodeQL, Dependency Review and Cloud Run image smoke.
- **#404 merged** at 1e373865d7d542f1e925ed9d2001878cd01cdf5e. The exact PR checks passed across Web/TypeScript, Android JVM, instrumentation, API 21, CodeQL, Dependency Review and Cloud Run image smoke.
- The #403 mainline post-merge workflows were superseded/cancelled when #404 merged; inspect the newest mainline run for 1e373865d7d542f1e925ed9d2001878cd01cdf5e before declaring the combined main state green.
- **#405** remains Draft. A TypeScript failure on its earlier head was fixed; the latest head is 2521fb7144b6a51c932a71bdf9518f5dfee93bd3 and fresh Web/Android/Cloud Run checks are running. Do not merge until every required job succeeds.
- **#406** remains Draft. An earlier run failed because the existing Unicode conflict test expected the decomposed input path; the test now expects the NFC canonical path. Latest head is 67ffd3b6ae109a1a8d1ae3f36f8a49e2dd461296; fresh checks are running/pending.
- **#398** and **#401** remain documentation-only Draft PRs. #398 has passed Web, Android and API 21; its Java/Kotlin CodeQL job is still running. #401 has a newer documentation commit and its complete fresh CI matrix is pending/running.
- **#330** remains the only broad integration/recovery workspace. Keep it Draft and do not merge the divergent 58-file change set wholesale.

### Current active open PR inventory

#330, #398, #401, #405 and #406. Re-query GitHub before any merge or branch cleanup; this inventory is time-sensitive.

## Verified continuation update — after PR #398 merge, 16 December 2026

- PR #398 merged at 7b237cf37c8dde319d85aeffe0910835556adf06. It is an advisory research document only; no external runtime or dependency was imported.
- The last confirmed merged code changes remain #403 (9fd8f58dfa2f85fa5134a21066247dae35d2e8ee) and #404 (1e373865d7d542f1e925ed9d2001878cd01cdf5e). Latest main after the documentation merge is 7b237cf37c8dde319d85aeffe0910835556adf06; its post-merge workflows are still running.
- #405 latest head 2521fb7144b6a51c932a71bdf9518f5dfee93bd3: Node 22/24/26 Web tests and TypeScript pass, Dependency Review and non-Java CodeQL checks pass; Java/Kotlin CodeQL, Android instrumentation and API 21 compatibility remain in progress. Cloud Run image smoke passes; deployment is skipped due unavailable configuration.
- #406 latest head 67ffd3b6ae109a1a8d1ae3f36f8a49e2dd461296: Android JVM/instrumentation passed; API 21 compatibility is in progress. Web CI has not yet produced job results for this head; Cloud Run image smoke passes. Do not merge until Web/TypeScript and all remaining checks pass.
- #401 is this documentation-only audit refresh; its latest full CI matrix is pending/running. #330 remains Draft as the broad integration/recovery workspace and is not merge-ready.

### Current active open PR inventory

#330, #401, #405 and #406. Re-query before any merge or cleanup.


## Mainline checkpoint — 16 December 2026

This checkpoint supersedes earlier live inventories above while retaining them as history. PR #407 is on main at `24069957421885ae9836cf92e44fc8f246a4decf`; PR #409 is on main at `ece2b4556c98486ae9153f1c1eadb6f655dc339a`; the local asset-staging hardening patch is on main at `1ab37286adba3940eedc89725a67ade4b4f71e43`. The exact-main-head checks for the asset patch were still in progress when this entry was authored. Do not call them passed until every required context completes.
