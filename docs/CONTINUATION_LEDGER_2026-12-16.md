# MungilEngine Continuation Ledger — 16 December 2026

**Repository:** `bowoheru37-crypto/MungilEngine`  
**Working branch:** `chore/remove-orphaned-zod-lock-and-continuation-ledger-2026-12-16`  
**Base:** `main` at `b3e1f8aac7ffb6eade9482e267432ba2581ae4c6`  
**Purpose:** Durable handoff for dependency removal, repository continuity, and non-repeating development.

## 1. User's standing execution rule

Treat this ledger and the canonical roadmap as the first read on every continuation. Continue from the latest verified checkpoint; do not repeat completed audits, recreate existing implementations, or restart tasks from scratch. Before coding, inspect only changes since the recorded base/head and the exact unresolved acceptance items. Preserve valid existing work. Update this ledger, issue progress and roadmap state after each meaningful work unit, recording branch, commit, changed paths, exact test/check results, blockers and next actions.

A task is **DONE** only when its acceptance evidence is recorded. A green check on an older SHA does not validate a newer SHA. Do not claim tests were run unless an exact workflow/run or local result proves it.

## 2. Current repository state — verified

- Current `main` at audit time: `b3e1f8aac7ffb6eade9482e267432ba2581ae4c6`.
- The immediately preceding web/ecosystem baseline is `45492fb63acfe915b620d2dff79f5ffe156b50e5`; `main` is one commit ahead.
- Commit `b3e1f8aac7ffb6eade9482e267432ba2581ae4c6` replaces a substantial part of the previous web/TypeScript ecosystem with an Android-focused project. The comparison against `45492fb` reports removal of `package.json`, `server.ts`, `src/`, `api/`, `Dockerfile`, web scripts and other web assets; it adds the Android sandbox and Firebase integration.
- The current main tree has no `package.json`. The root `bun.lock` remained, although it still described the retired JS workspace and included `@lmstudio/sdk@2.1.0`, `zod@3.25.76` and `zod-to-json-schema@3.25.2`. It was therefore an orphaned, stale lockfile rather than a valid lock for the current Android project.
- Current Android Gradle dependency catalog `gradle/libs.versions.toml` contains no Zod dependency.
- Current Android LM Studio adapter `app/src/main/java/ai/mungil/engine/LmStudioProvider.kt` uses Kotlin serialization and the OpenAI-compatible HTTP API; it has no Zod import or runtime dependency. The inspected implementation includes model listing, embeddings and structured chat entry points. Full feature parity with the retired TypeScript SDK path is **not yet proven**.
- Current `app/build.gradle.kts` sets `minSdk = 24`, while README and the standing project compatibility contract still describe API 21+. Treat this as a separate compatibility discrepancy; do not silently rewrite the contract or lower the SDK without build/device evidence.

## 3. Zod removal progress

### Completed in this branch
- [x] Re-audited live main and the Zod issue before changing dependencies.
- [x] Confirmed the previous Zod 4 override must not be repeated: it broke `@lmstudio/sdk@2.1.0` at runtime (`llmLoadModelConfigSchema.innerType is not a function`).
- [x] Confirmed the current Android Gradle version catalog has no Zod dependency.
- [x] Removed the orphaned root `bun.lock` from this branch. The lock had no matching `package.json` and retained the retired SDK → Zod 3 dependency path.

### Not yet accepted
- [ ] Run repository-wide tracked-file search on the resulting PR head for `zod`, `zod-to-json-schema`, `@lmstudio/sdk` and imports/references.
- [ ] Verify the resolved Android Gradle runtime dependency graph contains no Zod-equivalent or accidental transitive package.
- [ ] Run Android JVM unit tests, assemble debug/release, instrumentation and the supported API-level matrix on the exact PR head.
- [ ] Audit LM Studio Android feature coverage and document explicit supported/unsupported capabilities: model discovery, load/unload, structured output, streaming, cancellation, tools, tokenization, embeddings and image/vision input.
- [ ] Run live LM Studio integration against a documented server version/model where available.
- [ ] Update Issue #183 only when all remaining acceptance criteria have evidence. Do not close it merely because the orphan lock was deleted.

**Important boundary:** Zod is absent from the current Android Gradle manifest/catalog, but this branch's lockfile deletion alone is not proof of a clean full dependency graph or feature parity.

## 4. Issues and repository continuity

- **#183 — Zod / LM Studio security:** remains OPEN until the dependency-path and LM Studio capability acceptance checks above pass. A progress comment must record this branch and commit.
- **Repository architecture reconciliation:** the mainline commit `b3e1f8aac7ffb6eade9482e267432ba2581ae4c6` removes the previous TypeScript/web backend, browser Studio and related runtime sources. Audit this change against the user's intended unified MungilEngine ecosystem and open a separate issue if the removal was not an intentional product-scope decision. Do not restore or delete large subsystems blindly.
- **#265 / Android compatibility:** current Gradle `minSdk=24` conflicts with the documented API 21 target. Confirm whether the product minimum changed intentionally; then align implementation, docs, tests and issue acceptance together.
- Existing open PRs/issues must be re-queried at the next continuation; the old 3-PR/12-issue snapshot is not assumed current.

## 5. Roadmap — dependency-ordered next work

1. **Finish Zod removal verification:** repository search, Gradle dependency graph, Android tests/build and LM Studio capability audit.
2. **Resolve mainline architecture continuity:** compare the Android-only mainline against the prior integrated ecosystem baseline; classify each removed subsystem as intentionally retired, migrated, or regression. Preserve source history and avoid duplicate owners.
3. **Resolve platform contract:** reconcile minSdk 24 with the API 21 requirement using explicit product decision and CI/device evidence.
4. **Reconcile canonical documentation:** update the single live roadmap, architecture map, supported feature matrix and release disposition to reflect the actual Android tree; archive stale web-specific docs rather than presenting them as active behavior.
5. **Resume remaining open issues and PRs:** audit exact current heads, dependencies and acceptance evidence; do not repeat already completed subtasks.
6. **Production acceptance:** only after security, dependency, build, device, lifecycle, performance, backup and deployment evidence passes.

## 6. Work history

| Date | Branch / base | Change | Validation | Status |
|---|---|---|---|---|
| 2026-12-16 | `chore/remove-orphaned-zod-lock-and-continuation-ledger-2026-12-16` from `b3e1f8aac7ffb6eade9482e267432ba2581ae4c6` | Deleted orphan `bun.lock`, which retained `@lmstudio/sdk@2.1.0` → Zod 3.25.76 after root `package.json` and web source were removed from main. Added this continuation ledger. | GitHub file/commit inspection only; no Gradle or application tests run in this session. | IN PROGRESS — requires PR and exact-head CI |

## 7. Non-repetition protocol for future sessions

1. Read this ledger first, then the canonical `docs/ROADMAP_AND_STATUS.md`, relevant issue bodies/comments and open PR inventory.
2. Verify the current `main` SHA. Compare it with the last recorded SHA; inspect only intervening commits and changed paths.
3. Read the latest section of this ledger. Do not repeat completed checks unless code, dependency graph, toolchain, or target environment changed.
4. Before editing, identify the canonical file/module owner and search for an existing implementation.
5. Work in a narrow branch/PR. Preserve MBIN2 v2 and any other active compatibility contracts unless an explicit versioned migration is approved.
6. After each work unit, append a concise evidence record here and update the relevant issue/roadmap. Include exact SHA and run IDs.
7. Never merge or close an issue without current exact-head CI, independent review where required, compatibility/security review and acceptance evidence.

**Release status:** HOLD. This ledger records a dependency cleanup step, not a production-ready certification.


## 8. Mainline CI failure inventory — 16 December 2026

Exact main SHA `b3e1f8aac7ffb6eade9482e267432ba2581ae4c6` has failing push workflows; these are baseline failures from the Android-only mainline transition, not introduced by PR #424:
- Web/TypeScript run `49844469285`: Node 22/24/26 tests fail because `scripts/test_import_kaykit_animations.py` is absent. CodeQL summarization also fails because `scripts/summarize-codeql-sarif.py` is absent. Dependency Review passed.
- Android run `49844469238`: asset manifest verification fails because `public/assets/optimized/pipeline-report.json` is absent; instrumentation then cannot complete. API 21 compatibility is skipped.
- Token generator run `49844469471`: `scripts/mungil-api-token.test.mjs` is absent.
- Cloud Run run `49844469067`: image build fails because root `Dockerfile` is absent; deploy was skipped.
- Java/Kotlin CodeQL tracing also fails when `processDebugGoogleServices` cannot find `google-services.json`; CodeQL summarizer script is also absent.

PR #424 exact head `c869fe8d494a7d74a5cb9a0d0dd06fc2a358f2e1` triggered Web run `49847996574` and Android run `49847996720`; both were still in progress at the latest poll. Re-poll these exact run IDs before updating readiness. Do not merge while required checks are failing or pending.

Issue #425 tracks the mainline scope/CI reconciliation. Issue #265 records the API 21 vs minSdk 24 discrepancy.
