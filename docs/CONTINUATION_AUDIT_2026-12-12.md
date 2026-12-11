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
- #344 was ported to clean current-main documentation candidate #352.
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

PRs #350, #351, #354, #357, #358, #360 and #361 have been merged. No narrow code candidate remains open from this audit; only this continuation-audit PR remains alongside Draft integration workspace #330. do not merge based on results from superseded PR heads. Re-check exact head SHA and current mergeability immediately before each merge.

### PR #357 — merged
- Google AI Studio integration guide and documentation index merged after Web/TypeScript Node 22/24/26, all CodeQL, Dependency Review, Android build, instrumentation and API 21 compatibility passed.
- Merge commit: `991fb963fc36505c4fa28c9cde4e0007108bebce`.

### PR #358 — merged
- Fixed-capacity SoA ECS storage, generation-checked handles, dense compaction, Float32 overflow protection and regression tests merged after Web/TypeScript Node 22/24/26, all CodeQL, Dependency Review, Android build, GLES3 instrumentation, API 21 compatibility and Cloud Run container smoke test passed.
- Merge commit: `5acf0ef8ab434f186787eaa239fa6bb3c35bc449`.
- Cloud Run deployment itself was skipped because deployment configuration is not present; the container build/smoke test passed.

### PR #360 — current input-map candidate
- Aligns W3C standard gamepad face buttons and shoulder/trigger aliases with `readStandardGamepadInput`.
- Uses Space and Gamepad south/A for jump, KeyC as an alternate, J and Gamepad west/X for attack, B for dash, and Y for heal.
- Initial CI exposed two tests still asserting the former Space=attack behavior. The tests were updated to assert the intended Space=jump contract and the latest branch head `99dab88aed4eb60148357d3d7147acb039b172f0` is under fresh CI; do not merge until all exact-head checks pass.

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
