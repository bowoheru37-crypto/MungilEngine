# Current audit checkpoint — 25 December 2026

**Canonical main:** `a344a9fe5a97a1dd03f5d7dcb384ad3b016ca21b` (PR #745 squash merge).

## Current push and pull-request workflow reconciliation — 25 December 2026

- Main push Web/TypeScript [51697052770](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51697052770) was in progress for exact SHA `e69c1cbaee3ee03897d45d3ff4bde64656ffbea8` at this checkpoint. Android workflow [51697052742](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51697052742) completed successfully with Android scope passed; native build, instrumentation and API 21 jobs were skipped by path filters. Vercel status is success but is not an authenticated production health check.
- PR #744 merged at `e69c1cbaee3ee03897d45d3ff4bde64656ffbea8`; its exact-head Web [51693907516](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51693907516) and Android workflow [51693907549](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51693907549) passed. Android native/instrumentation/API 21 jobs were skipped.
- PR #745 exact head `82c5d9f2347201d34bfcaa5ff2fa6ce7d1232f18`: Web [51694695310](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51694695310), Android workflow [51694695316](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51694695316), and Cloud Run image build/smoke [51694695358](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51694695358) passed. Android native/API 21 jobs and actual Cloud Run deployment were skipped.
- PR #746 targets PR #745's feature branch rather than `main`. Since Web/Android workflows trigger only for PRs targeting `main`, no PR workflow run is expected for #746 in its current stacked configuration. After #745 merges, reconcile #746's base and require fresh exact-head CI.
- PR #747 exact head `c370a84772bc72552890f57dc917c8019d03fe6d`: Web/TypeScript [51697312013](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51697312013) passed. Android [51697312004](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51697312004) was still `pending` at 07:59 WIB; the jobs endpoint returned no jobs, confirming no runner had started the workflow. The Android workflow's lightweight `android-scope` job must still be scheduled for docs-only PRs to publish the ruleset-required check contexts. This is a runner-queue/scheduling delay, not a Gradle failure. Do not cancel or re-run merely to clear the queue.
- PR #746 targets PR #745's feature branch rather than `main`. Since Web/Android workflows trigger only for PRs targeting `main`, no PR workflow run is expected for #746 in its current stacked configuration. After #745 merges, reconcile #746's base and require fresh exact-head CI.
- Vercel commit status for main is success, but this does not prove authenticated production health. Cloud Run image smoke likewise does not prove deployment.
- PR #745 merged at `a344a9fe5a97a1dd03f5d7dcb384ad3b016ca21b`. PR #746 was closed as superseded; its consumer-only delta was recreated directly from main as PR #748. Current open implementation PR: #748. Open issue count remains 13. Production remains HOLD under #110.

## Historical PR-head and post-merge reconciliation — pre-PR #741 merge (25 December 2026)

- PR #739 merged at `bfafb080fa0962cc81120e9b4d094f7405fd0318`. Exact-head Web run [51678468985](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51678468985), Android workflow [51678468962](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51678468962), and Cloud Run workflow [51678468993](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51678468993) completed successfully.
- PR #740 merged at `fc9897d5656d7dde9a8c0d0c55b70f5b7db9cbcb`. Exact-head Web run [51678830179](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51678830179) and Android workflow [51678830246](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51678830246) completed successfully.
- Android build/instrumentation/API 21 child jobs were path-skipped for these static/docs-only changes. Workflow success must not be represented as device acceptance.
- No post-merge push workflow runs were returned for `fc9897d5656d7dde9a8c0d0c55b70f5b7db9cbcb` at this checkpoint; Vercel status is pending. PR-head runs are not merge-SHA evidence.
- At the historical snapshot immediately after PR #740 and before PR #741 opened, GitHub REST showed 0 open PRs and 13 open issues. Production remained HOLD under #110.

| Workflow | Run | Result |
|---|---:|---|
| Web & TypeScript | [51677370860](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51677370860) | PASS — Node 22/24/26, unit tests, Firebase Emulator rules, type-check, lint, production build, failover smoke, repository security scan and CodeQL JS/TS. |
| Android CI | [51677370958](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51677370958) | Workflow PASS; Android scope passed; native build, API 36 instrumentation and API 21 child jobs skipped because PR #738 was docs-only. |
| GitHub Pages | [51677368725](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51677368725) | PASS — Pages deployment completed. |
| Gradle dependency submission | [51677369209](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51677369209) | PASS — dependency submission completed. |

## Merged Android local-AI evidence

- PR #717 ([merged](https://github.com/bowoheru37-crypto/MungilEngine/pull/717)) exact-head Android run [51664375411](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51664375411) passed native CMake/NDK build, JVM tests, debug/release APK assembly, API 36 GLES3 instrumentation, and API 21 debug/release install/launch.
- The smoke test checks JNI library loading/version and one-resident-session lifecycle. It does **not** prove real GGUF model loading/inference, offline generation, cancellation under decode, OOM recovery or physical low-end-device performance.
- Keep issue #670 open until those runtime/device acceptance gates pass.

## Repository inventory and release

- Open PRs: **0**. Open issues: **13** — #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #445, #670.
- Branch inventory: **734** across eight API pages (seven pages of 100 and a final page of 34); no branch deletion is approved by this inventory alone.
- Production: **HOLD**. Issue #110 remains the security/release blocker.
- A workflow-level PASS does not mean every child job ran. Skipped Android jobs and unavailable live deployments must never be reported as passing.
- GitHub Actions run pages remain the source of truth for job logs, timestamps and artifacts.

---

# GitHub Actions Development History and Canonical Workflow Policy

**Repository:** `bowoheru37-crypto/MungilEngine`  
**Baseline reviewed:** `main` at `d0ddb2f1917c8e7c0110f0e80d032415aab118c2`  
**Review date:** 23 December 2026  
**Purpose:** Preserve workflow decisions and verification evidence while removing duplicate execution. This file is the canonical narrative record; GitHub Actions run records remain the source of truth for individual run IDs, timestamps, logs and artifacts.

## 1. Development history

| Period / PR | Workflow evolution and result | Retained engineering lesson |
|---|---|---|
| PR #90 (5 Dec) | Modernized CI toolchains and actions: Java/Gradle/Android, Node 22/24, GCC/Clang, WASM and fuzzing. A historical exact-head run reported all nine checks passing. | Pin toolchains, use least-privilege permissions, and validate native/WASM paths independently. This PR was not merged at that checkpoint; do not treat its run as current-main evidence. |
| PR #139 (6 Dec) | Fixed portable-core test failures caused by an invalid WASM fixture length and a WAT test that asserted syntax rather than semantics. | Fixtures must be structurally valid; test observable semantics rather than incidental formatting. |
| PR #180 (7 Dec) | Added Cloud Run backup deployment flow: container build/smoke, GitHub OIDC Workload Identity Federation, immutable SHA image tags, Secret Manager, deployment and post-deploy health checks. | Keep backup deployment separate from source CI; a skipped deploy caused by missing GCP configuration is not a successful live deployment. |
| PR #267 (9 Dec) | Merged after required checks passed; the CI set covered Web/TypeScript, Dependency Review, Cloud Run build/smoke, Android JVM/APK/instrumentation and CodeQL languages. | Merge only after required checks pass on the exact PR head. Android API 21 compatibility needs its own explicit evidence. |
| PR #318 (10 Dec) | Added GitHub Environment bootstrap and operating documentation for Production, Preview and Development. | Environment creation is a manual/controlled setup operation, not a per-commit build job. Production deployment access must remain restricted to main. |
| PR #320 (10 Dec) | Latest reported check review: Web, Dependency Review, CodeQL C++, JavaScript/TypeScript and Actions mostly passed; failures remained in Android JVM tests, GLES3 instrumentation and CodeQL Java/Kotlin build tracing. | These are real failures to diagnose, not obsolete workflows to delete or suppress. Fix the source/toolchain/tracing issue and rerun failed jobs before merge. |

Earlier workflow-specific fixes and successful runs are historical evidence only. Always use the latest exact-head run and its job logs to determine current status.

## 2. Current workflow inventory

The reviewed `.github/workflows/` set contains eight active workflow files:

| Workflow file | Responsibility | Decision |
|---|---|---|
| `web-ci.yml` | Web/TypeScript tests, type-check/build, asset importer, repository security/static scans, CodeQL C++/Java-Kotlin/JS-TS/Actions, Dependency Review. | Keep as core source/security CI. |
| `android-ci.yml` | Android JVM tests, debug/release APK, R8 mapping, GLES3 API 36 instrumentation and API 21 compatibility smoke. | Keep; failures must be fixed, not hidden. |
| `gradle-dependency-submission.yml` | Resolves the Android Gradle graph on main and submits a GitHub Dependency Graph snapshot for Dependabot and Dependency Review. | Keep; main push on Gradle inputs, weekly refresh and manual dispatch with least-privilege `contents: write`. |
| `portable-core-ci.yml` | GCC/Clang C99 build, sanitizers, conformance fixtures, benchmark smoke, Emscripten WASM and bounded fuzz targets. | Keep; it protects a distinct native/WASM product surface. |
| `cloud-run-backup.yml` | Cloud Run container smoke and optional GCP OIDC deployment, immutable image and health verification. | Keep as operational deployment workflow. Its container smoke job is the canonical container smoke. |
| `bootstrap-github-environments.yml` | Explicit setup/verification of Production, Preview and Development GitHub Environments. | Keep manual/controlled; not part of routine CI. |
| `mungil-api-token.yml` | Focused Node 24 tests and output-format check for the API token generator. | Keep until its tests are deliberately moved into another equally scoped check. It is not redundant merely because it is small. |
| `prune-merged-branches.yml` | Manual, dry-run-by-default branch pruning with merged-commit and open-PR safeguards. | Keep as a guarded maintenance operation; never run destructive mode as routine CI. |

## 2A. Gradle dependency graph baseline — 20 December 2026

The Android Gradle dependency graph was not available as a base snapshot for Dependency Review. The new `.github/workflows/gradle-dependency-submission.yml` resolves the full Gradle graph on main after Gradle input changes, weekly, and through manual dispatch. It uses JDK 17, Gradle 9.9.3 (the Android CI distribution), `gradle/actions/dependency-submission@v6`, the open-source basic cache provider, and only `contents: write`.

The submitted snapshot makes the existing Android toolchain dependencies visible to GitHub Dependency Graph and Dependabot. The workflow uses `dependency-graph: generate-and-submit` so it does not retain an additional graph-report artifact. It does **not** remediate the existing AGP/Bouncy Castle advisory tracked under issue #353; that finding must remain visible until a compatible toolchain fix is verified. The action runs on main, not on untrusted pull-request code, so its write permission is not granted to PR workflows.

The repository has a checked-in Gradle Wrapper pinned at 9.3.1 while CI and graph submission explicitly use 9.9.3. Keep this discrepancy visible until a separate wrapper update includes a verified distribution checksum and passes the complete API 21/Android CI matrix.

## 3. Consolidation applied in this change

- Removed the duplicate Cloud Run container build/smoke job from `web-ci.yml`. The same responsibility remains in `cloud-run-backup.yml`, which owns the Cloud Run release path.
- Kept Web/TypeScript, Android, Portable Core/WASM, CodeQL, Dependency Review, environment bootstrap, API-token validation and guarded branch maintenance coverage.
- No test suite, security scan, deployment, environment setup or branch-safety function is intentionally removed.
- No historical GitHub Actions run or artifact is deleted by removing a workflow YAML file. GitHub's run history is separate from workflow source files and follows repository retention settings.

## 4. Faster and more reliable CI policy

1. Use path filters so a documentation-only change does not run Android emulator, native fuzz or full web build jobs. Workflow-definition changes must still trigger the relevant validation.
2. Keep separate platform workflows where they protect distinct code paths; avoid one monolithic workflow that runs every expensive job for every change.
3. Use concurrency groups per PR/ref and cancel superseded runs, except deployment and environment operations that must not be interrupted.
4. Use dependency/setup caching only when cache keys include lockfiles, toolchain versions and relevant build configuration. Caches are accelerators, never test evidence.
5. Use a fast required PR gate for deterministic tests, type-check/build and high-signal security/dependency checks. Run scheduled deep scans, extended fuzzing and non-blocking benchmarks separately, without weakening release-required checks.
6. For a failed run, inspect and rerun only failed jobs after the underlying issue is corrected. Do not rerun successful jobs or start a full matrix unnecessarily.
7. Require exact-head evidence before merge and a separate post-merge mainline verification.
8. Keep action permissions minimal, pin action/toolchain versions, set job timeouts, and avoid exposing secrets in logs or artifacts.


## 4A. Trigger and required-check safety

- Web CI already uses path filters for source, build, dependency and workflow changes; documentation-only edits therefore avoid its Node matrix and CodeQL jobs.
- Portable Core CI is scoped to `portable-core/**` and its own workflow. Cloud Run validation is scoped to container/runtime inputs.
- Android CI intentionally remains enabled for every main-targeted PR until branch-protection required-check rules can be inspected and safely migrated. GitHub may leave a required check pending when its workflow is skipped by path filters; the GitHub App connection cannot read this repository's branch-protection endpoint. Do not add workflow-level Android path filters until a stable always-running gate preserves the required status context.
- Workflow-definition changes intentionally trigger relevant CI so changes to the validation system are themselves tested.
- A future fast gate may be introduced only if it preserves required check names and does not let skipped or failed platform validation appear successful.

## 5. Known caveats and release gates

- PR #320's Android JVM, GLES3 instrumentation and CodeQL Java/Kotlin tracing failures remain actionable until a fresh exact-head run proves otherwise.
- API 21 compatibility is exercised by the Android workflow's dedicated smoke job; emulator success does not prove physical low-memory device stability.
- Physical low-end Android performance, thermal and long-duration lifecycle measurements require device evidence.
- Cloud Run deployment is conditional on GCP configuration. A skipped deployment is not evidence of a live backup.
- Vercel quota failures are external deployment blockers, not source CI passes.
- Do not report “zero bugs” or claim a platform is verified beyond the tests actually executed.

## 6. Retirement rules

A workflow file may be deleted only after confirming that its complete responsibility is either obsolete or covered by a named, tested replacement; no branch, PR, release, environment or recovery procedure references it; and required-check names/branch protection are updated safely. Preserve the history in this file before retirement.

Do not delete workflows just because they are old, infrequently triggered, slow, or failing. Fix failures, narrow triggers, split expensive scheduled checks, or remove only proven duplicate jobs. Never remove Android, security, dependency, native/WASM, or deployment protection to make the Actions page look greener.


## 2B. Gradle 9.9.4 alignment and Netty graph investigation — 21 December 2026

- PR #568's Dependency Review reported `io.netty:netty-handler` 4.1.110.Final and 4.1.93.Final with one critical and multiple high advisories. Its log explicitly said the base dependency snapshot count was zero and the head count was one; do not attribute the whole Gradle graph to the PR diff without a comparable main snapshot.
- PR #569 aligns the Gradle Wrapper, Android CI and dependency graph submission workflow at Gradle 9.9.4, pins the official distribution SHA-256, and updates the toolchain documentation. The official Gradle 9.9.4 checksum is pinned in `gradle-wrapper.properties`.
- PR #569 also adds a bounded-retention Android CI artifact that captures `dependencyInsight` reports for app debug/release runtime configurations plus root/app build environments. Use it to identify dependency paths; do not apply broad exclusions, forced versions or advisory suppressions before ownership and runtime applicability are established.
- A Dependency Review success with no head snapshot is not proof of a clean graph. The main Gradle dependency-submission workflow must first publish a comparable canonical main snapshot; then rerun the PR Dependency Review against that baseline.
- The first PR #569 Web Dependency Review invocation completed with `No snapshots were found for the head SHA` and zero detected advisories. It is explicitly recorded as **inconclusive**, not a vulnerability-free result.
- Require exact-head Android JVM tests, debug/release APK builds, API 21 compatibility, instrumentation, Web/TypeScript and CodeQL results before changing the PR from draft. Require a successful post-merge main dependency submission and fresh dependency inventory before closing issue #353 or #110.


## 2026-12-23 continuation audit — PR and mainline CI reconciliation

**Audited main before this documentation update:** `a82ff2c59abe87a60c530a13c21d0a223a59cc15`.

- PR #651 merged as `a82ff2c59abe87a60c530a13c21d0a223a59cc15`. Its exact-head Web Node 22/24/26, Dependency Review, configured CodeQL and portable-core checks passed. Android source/build/instrumentation/API21 jobs were skipped because this PR changed GitHub Actions workflow files only.
- PR #663 merged as `08cbe61786f066abdeb3595a3f8e29b9e807283a`; PR #666 merged as `b0e9d82d35fc4e5d4f686a3a0bf9b1d819e4d091`; PR #669 merged as `256fd882c4dea36486f38e5c1202d64c52caf552`; PR #672 merged as `30a15c54dae173a1f9aaa2dafaeedee965e4e186`.
- PR #649 remains open: Android job failed `:app:checkDebugAarMetadata` because Navigation Compose 2.10.2 requires compileSdk 37+, while the app compiles against 36. This is tracked under issue #353.
- PR #650 remains open: Android manifest merge failed because Firebase App Check Debug 20.1.1 requires minSdk 24, conflicting with the supported API 21 floor. Do not force the manifest merger or raise minSdk; choose compatible Firebase artifacts.
- The findings were posted as comments to PR #649, PR #650 and issue #353. No failed dependency PR was merged.

### Mainline workflow evidence

| Workflow | Run ID | Result at audit |
|---|---:|---|
| Mungil Web & TypeScript CI | 51219460996 | In progress; Node 22/26, Dependency Review, CodeQL Actions/Python passed; Node 24 and CodeQL C/C++ and JavaScript/TypeScript were still running. |
| MUNGIL Android CI | 51219460954 | Completed; Android scope passed, while Android build, instrumentation and API21 jobs were skipped for workflow-only changes. |
| Portable Core CI | 51219460986 | Passed: GCC, Clang, WASM, JSON fixtures, Go, LuaJIT, Python and fuzz. |

The earlier mainline runs after PR #669 (51219042135 and 51219042105) were cancelled when PR #651 advanced main. Cancellation is not a test failure and is not a passing result. The workflow-scope skip on run 51219460954 is not Android source validation. A fresh run is required after the status-documentation commit, and any exact-head Android acceptance must still be recorded separately.

**Policy reaffirmed:** workflow-only changes do not prove Android runtime compatibility; compileSdk upgrades must remain separate from minSdk 21; do not merge a dependency PR with failed Android build/instrumentation checks; a passing CI run does not establish live provider, production identity, cross-device recovery or physical-device acceptance.


## 2026-12-23 exact-main CI reconciliation

Canonical main checkpoint: `d0ddb2f1917c8e7c0110f0e80d032415aab118c2`.

- Web & TypeScript CI run [51219883826](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51219883826) passed Node 22/24/26, Dependency Review, and CodeQL C/C++, Python, JavaScript/TypeScript and Actions.
- Android CI run [51219883823](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51219883823) passed Android scope validation. Android JVM/build, instrumentation and API 21 jobs were skipped because the commit was documentation-only. Skips are not runtime acceptance.
- Previous runs [51219789696](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51219789696) and [51219789760](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51219789760) were cancelled by newer-main concurrency. They are superseded, not failures and not passes.
- Open PR inventory remains #649 and #650. #649 is blocked by Navigation Compose 2.10.2 requiring compileSdk 37+ while the app uses 36. #650 is blocked by Firebase App Check Debug 20.1.1 requiring minSdk 24 while the product contract is API 21. Both require compatible dependency/toolchain changes and exact-head full Android validation; do not bypass AAR/manifest checks or raise minSdk.
- PR #649 also upgrades kotlinx.serialization runtime to 1.13.0, whose published release notes identify Kotlin 2.4.10 as its compiler baseline, while the current Kotlin Gradle plugins remain 2.2.21. Treat this as an additional compatibility item to verify in the coordinated #353 toolchain matrix, not as an independently proven failure.



## 2026-12-23 Dependabot exact-head failure evidence (rebased #649)

- PR #649 head `4bdf7a6fb2ceb42ff2947ee19b36b72bf3618a18`: Web/TypeScript workflow [51285940705](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51285940705) completed successfully for Node 22/24/26, Dependency Review and configured CodeQL analyzers.
- Android workflow [51285940733](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51285940733) failed in both `android` and `android-instrumentation` at `:app:checkDebugAarMetadata`. The exact log lists three artifacts requiring compileSdk 37 or later: `androidx.navigation:navigation-compose-android:2.10.2`, `androidx.lifecycle:lifecycle-viewmodel-compose-android:2.11.0`, and `androidx.lifecycle:lifecycle-runtime-compose-android:2.11.0`; current app compileSdk is 36. API 21 compatibility was skipped after the build gate failed. This is an explicit Android blocker, not a transient emulator failure.
- PR #650 head `3f85146844aeec19cc55e293b506d609ac821f4a`: Android run [51179887769](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51179887769) failed manifest merge because Firebase App Check Debug 20.1.1 requires minSdk 24 against the app's API 21 floor. Keep minSdk 21; do not apply `tools:overrideLibrary`.
- Both PRs remain open/unmerged. Their findings were posted to the PRs and issue #353. A green Dependency Review or Web/CodeQL matrix does not compensate for failed Android build/instrumentation. `mergeable=true` is GitHub's merge-conflict assessment, not acceptance evidence.
- No dependency PR was merged and no Android toolchain/runtime behavior was changed as part of this audit. Keep issue #353 open until a coordinated, compatible toolchain/dependency change passes the complete exact-head matrix.


## 2026-12-23 PR disposition correction

- Dependabot split/recreated PR #649 as a single update, `kotlinx-coroutines 1.10.2 → 1.11.0`, at exact head `ec7c6dec792690f91eea183351d010be59fa98dd`. The prior API 37 Navigation/Lifecycle changes are no longer in this PR. Exact-head Web/TypeScript, CodeQL, Android build and instrumentation workflows are in progress; do not merge until all required jobs complete successfully.
- PR #650 (Firebase BoM 35.3.0) is CLOSED WITHOUT MERGE after confirmed Firebase App Check Debug 20.1.1 minSdk 24 conflict. This is a rejected update, not a successful merge. Keep API 21; revisit only via a separately validated compatible dependency set.
- Current open PR inventory: #649 only. Production remains HOLD pending exact-head CI and platform acceptance.


## 2026-12-23 Dependabot focused rerun and disposition

- Original PR #649 exact head 4bdf7a6fb2ceb42ff2947ee19b36b72bf3618a18 failed Android build and GLES3 instrumentation because Navigation Compose 2.10.2 and transitive Lifecycle Compose 2.11.0 artifacts require compileSdk 37+, while app compileSdk is 36. The exact logs are from Android workflow [51285940733](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51285940733). Its Web/TypeScript and configured CodeQL checks passed.
- The broader PR #649 group also included kotlinx-serialization 1.13.0, whose published release notes identify Kotlin 2.4.10 as its compiler baseline; current Kotlin plugins remain 2.2.21. These broad upgrades were excluded rather than forcing an unverified toolchain migration.
- PR #649 was narrowed to a single dependency change: kotlinx-coroutines-android 1.10.2 -> 1.11.0. New exact head ec7c6dec792690f91eea183351d010be59fa98dd; new runs: Android [51286986279](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51286986279) and Web/TypeScript [51286986406](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51286986406). At this note, Dependency Review and Android scope classification passed; Android build/instrumentation and several Node/CodeQL jobs were queued or running. This head is NOT accepted or merged until every required job passes, including API21 compatibility.
- PR #650 was CLOSED WITHOUT MERGE after exact-head Android run [51179887769](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51179887769) failed manifest merge: Firebase App Check Debug 20.1.1 declares minSdk 24, conflicting with the API21 product floor. No tools:overrideLibrary workaround or minSdk increase was used.
- Current PR inventory after this disposition: #649 open pending exact-head CI; #650 closed unmerged. A closed PR is not a merged change. The coordinated toolchain/dependency issue #353 remains open.


## 2026-12-25 post-merge push verification — canonical main `fc9897d`

- Web/TypeScript run [51689155918](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51689155918) completed successfully. Node 22/24/26, CodeQL JavaScript/TypeScript, C/C++, Python and Actions, and Dependency Review passed.
- Android workflow [51689155997](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51689155997) completed successfully at workflow level; `android-scope` passed. Native Android build, instrumentation and API 21 jobs were skipped by path filters, so this is not fresh Android acceptance.
- This replaces the earlier checkpoint statement that no post-merge push run had been returned. Do not infer Vercel deployment or authenticated application readiness from these CI results.


## Live PR inventory refresh — 25 December 2026

- Current canonical `main`: `fc9897d5656d7dde9a8c0d0c55b70f5b7db9cbcb`.
- Current open PR inventory: **1 — #741** (`docs: reconcile post-merge repository audit after PRs 739 and 740`), based on the canonical main SHA above. The exact current head must be read from GitHub rather than copied from a prior checkpoint.
- Latest observed PR-head Web/TypeScript workflow completed successfully; the Android workflow was still pending at the last poll. Do not merge until the Android workflow reaches a terminal successful conclusion and all required exact-head checks are reviewed. Android jobs skipped by path filters are not device acceptance.
- The PR's continuation audit and Actions history were corrected to distinguish the earlier zero-open-PR snapshot from the current one-open-PR inventory. Production remains **HOLD** under #110.


## Live follow-up — after PR #745 merge and PR #748 creation (25 December 2026, 08:00 WIB)

- PR #745 was marked ready after exact-head validation and squash-merged to canonical main as `a344a9fe5a97a1dd03f5d7dcb384ad3b016ca21b`. Its facade re-exports the existing Loomis/constructive drawing, craniofacial anatomy and humanoid generation owners; it does not combine their implementation bodies into one oversized file or create a second runtime.
- PR #745 exact-head Web/TypeScript run [51694695310](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51694695310) passed all listed Node 22/24/26, CodeQL and Dependency Review jobs. Android workflow [51694695316](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51694695316) passed `android-scope`; native build, instrumentation and API 21 jobs were skipped because no Android files changed. Cloud Run image smoke [51694695358](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51694695358) passed; deployment job was skipped.
- PR #746 was closed as superseded. Its stacked feature branch was divergent after #745 squash merge and GitHub reported it not mergeable. The exact incremental three-file change was reconstructed on the new mainline in PR #748; compare confirms three files only: facade export additions, panel import switch, and regression assertions.
- PR #748 exact head `46655ea9e4e651426788aa2a04fc4888c7d4f1a3` is open/draft and directly based on main `a344a9fe5a97a1dd03f5d7dcb384ad3b016ca21b`. Web, Android and Cloud Run workflows [51698275322](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51698275322), [51698275293](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51698275293), and [51698275259](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51698275259) were queued at the audit observation; no pass is claimed.
- PR #747's latest documentation head `6815e5f6379a54bd9ac8bb11012017fbd9425b9c` still had Android pending with no jobs assigned; Web CI was in progress. This is runner scheduling before job execution. The docs-only Android scope gate remains necessary to publish required check contexts.


## Live follow-up — after PR #748 merge (25 December 2026)

- Canonical `main`: `a43c7b002fe832bfeb368c8db1938dcc37cb56e9` (PR #748 squash merge).
- PR #747 exact head `5825887380a47d6dd4e34fb1552306b0f5eaceea`: Web/TypeScript run [51698356650](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51698356650) and Android workflow [51698356662](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51698356662) both completed successfully.
- The Android result is a workflow-level success for a documentation-only diff. Do not infer native CMake/NDK, instrumentation, API 21 or physical-device acceptance; those path-scoped jobs were not the validation performed by this docs-only run.
- PR #745 and #748 are merged; #746 is closed as superseded. PR #747 remains open/draft until its documentation branch is reconciled with current main and exact-head checks are refreshed.
- Cloud Run image smoke is not deployment evidence. Vercel commit status is not authenticated production health.
