# Web Recovery Checkpoint — 17 December 2026

**Repository:** `bowoheru37-crypto/MungilEngine`  
**PR:** [#426 — Restore Web Studio and runtime alongside Android host](https://github.com/bowoheru37-crypto/MungilEngine/pull/426)  
**Branch:** `feat/web-ecosystem-reintegration-2026-12`  
**Audited PR head before this checkpoint:** `818f8a29c23be35876cd8c7b6b542b3e9dc2e27e`  
**Base:** `main` at `0514bf51cd74b6bfbe0905f85302c756776d39ce`  
**Disposition:** Web restoration present; integration validation and production acceptance remain in progress; do not merge yet.

## 1. Recovery status

- The PR restores the Web Studio, TypeScript/browser runtime, Express API, Vite configuration, public Web assets, scripts and related tooling from the last recorded Web baseline `45492fb63acfe915b620d2dff79f5ffe156b50e5`.
- The PR metadata currently reports 399 changed files, 139,941 additions and 99 deletions; its branch is 106 commits ahead of the recorded main base and 0 behind.
- The PR remains open, Draft, and GitHub reports it mergeable. Mergeability is not acceptance evidence.
- Do not reset main to the historical Web baseline, bulk-merge PR #330, or modify Android implementation as part of this Web-only recovery.

## 2. Latest observed CI run associated with PR #426

Workflow run IDs observed: Web/TypeScript `49872968010`, Android `49872968006`, API token generator `49872968180`, Cloud Run backup `49872967872`.

### Passing
- Web Node 22, 24 and 26: dependency installation from committed Bun lockfile, repository Zod-removal guard, unit tests, API token tests, TypeScript check, Firestore rules lint, production Web build, multi-platform failover smoke, repository security scan and static analysis all passed in the observed run.
- Dependency Review passed.
- CodeQL Actions, C/C++, Python and JavaScript/TypeScript passed.
- API token generator workflow passed.
- Cloud Run backup workflow reported success. This is not proof of an authorized production deployment or live authenticated service health.

### Failing / blocking
- CodeQL Java/Kotlin failed while tracing/building Android sources. The Android JVM job and GLES3 instrumentation job failed at `:app:processDebugGoogleServices` because `app/google-services.json` is absent. The API 21 compatibility job was skipped.
- These are Android-owned build/configuration blockers, not Web source failures. Keep them visible; do not fabricate Firebase credentials, suppress required checks, or change Android source in this Web-only workstream.
- The aggregate Web CI workflow is therefore not green. Do not merge or bypass branch protection.

## 3. Web-specific audit findings

- The root Web package manifest no longer declares `@lmstudio/sdk`; the lockfile and provider integration were pruned. The `verify:no-zod` guard passed in all three observed Web Node jobs. Keep the guard and do not reintroduce Zod directly, transitively, or through an SDK.
- Removing the SDK does not establish LM Studio feature parity. Do not advertise Web LM Studio support for discovery/load/unload, structured output, streaming/cancellation, tools, tokenization, embeddings or vision. Issue #183 remains open until the supported capability decision and evidence are explicit.
- The OAuth implementation in `src/engine/mcpOAuthServer.ts` still uses a process-local `globalThis` Map for signing keys, clients, authorization codes, refresh tokens, revocations, OIDC state and sessions. This does not survive process restart and is not shared across Cloud Run instances. A real asynchronous durable store with atomic single-use/rotation/revocation semantics is required before production OAuth claims.
- Generation and procedural image session state also remain process-local according to the independent review. Their cross-instance/restart persistence and retention semantics remain unproven.
- Tenant/project ownership across project/history/score and all MCP resource paths is not yet exhaustively demonstrated.
- Production identity/secrets, shared quota behavior, provider spend caps, WAF/bot controls and live authenticated deployment smoke remain unverified.

## 4. Next steps — ordered, no-repeat

1. Re-fetch the current PR head and run results before changing code; do not reuse results from a previous SHA.
2. Continue Web-only route/authorization review: project, history, score, generation, image sessions, video job/file capabilities, diagnostics and MCP resource ownership. Add focused regression tests for each confirmed gap.
3. Design and implement the durable OAuth/MCP state repository through an asynchronous contract. Require atomic consume/rotate/revoke behavior and multi-instance/restart/fault-injection tests; do not wrap a synchronous Map API around Redis.
4. Define persistence/retention semantics for generation and image-session state, then prove cross-instance ownership and restart behavior.
5. Reconcile LM Studio documentation and Issue #183 with the actual dependency-free Web capability set; do not claim SDK parity.
6. Validate PWA install/update/offline recovery, mobile memory/performance, accessibility, asset import/export lifecycle and prompt-to-playable end-to-end acceptance.
7. Re-run exact-current-head Node 22/24/26, dependency, security, CodeQL, build and container checks after each change. Keep Android failures assigned to the Android workstream; do not bypass required checks.
8. Update the canonical roadmap/issues with exact commit, test and deployment evidence. Merge only after required checks, independent review and scoped acceptance pass.

## 5. Release disposition

**HOLD.** Web unit/type/build checks passing is necessary but insufficient. No production deployment, durable multi-instance OAuth/MCP state, complete tenant isolation, full LM Studio parity, or end-to-end prompt-to-playable acceptance is certified by this checkpoint.
