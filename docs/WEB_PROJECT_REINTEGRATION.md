# Web Project Reintegration and Production Completion

**Owner scope:** Web project continuation  
**Repository:** `bowoheru37-crypto/MungilEngine`  
**Observation date:** 16 December 2026 (Asia/Jakarta)  
**Web source baseline:** `45492fb63acfe915b620d2dff79f5ffe156b50e5`  
**Current Android main baseline:** `0514bf51cd74b6bfbe0905f85302c756776d39ce`  
**Working PR:** [#426](https://github.com/bowoheru37-crypto/MungilEngine/pull/426)  
**Disposition:** RESTORED / VALIDATION IN PROGRESS / RELEASE HOLD

## 1. Scope decision

The Web Studio, browser game runtime, TypeScript engine, Express API and Web assets are not considered intentionally retired. The product owner has explicitly assigned completion of the Web project while preserving the current Android mainline.

Web and Android remain separate platform hosts over versioned shared contracts. Do not replace Android main with the historical Web commit, bulk-merge the stale #330 integration workspace, or restore legacy Android source files as part of Web recovery.

## 2. Recovery evidence

The last Web-containing baseline immediately before the Android-focused mainline transition is `45492fb63acfe915b620d2dff79f5ffe156b50e5`.

The transition commit `b3e1f8aac7ffb6eade9482e267432ba2581ae4c6` removed the Web package/runtime, Express API, Vite configuration, public Web assets and related scripts. The recovery PR is based on current main `0514bf51cd74b6bfbe0905f85302c756776d39ce` and restores 386 missing Web/runtime/API/assets/tooling files from the exact baseline tree.

The recovery deliberately excludes 16 legacy Android source/test files. It preserves current Android Kotlin/Compose sources, Gradle configuration, API/platform contracts and the current mainline history.

## 3. Canonical Web architecture to preserve

- Browser Studio: React + TypeScript + Vite.
- 2D/2.5D/3D preview and browser runtime: Three.js and browser rendering/input adapters.
- Backend/API: Express `server.ts`, Vercel API adapter and Cloud Run container entrypoint.
- AI: provider-neutral registry/router, prompt director, deterministic local fallback, generation QA and optional provider adapters.
- Game creation: GameSpec, production DAG/compiler, canonical asset contracts, playable runtime materialization and automatic touch/keyboard/mouse/Gamepad input.
- Asset pipeline: staged validation, canonical registry, import/export, GLB/OBJ/media processing, bounded resource ownership.
- Offline/PWA: manifest, service worker, offline shell and local persistence.
- Portable targets: C99 and narrow versioned WASM adapter; do not claim parity beyond shared golden fixtures.

One owner remains authoritative for each project, scene, simulation, asset identity, decoded resource lifetime, persistence and permission boundary.

## 4. Exact-head initial validation

Initial recovery commit: `0f2ae9029dedec6267948477cac545231e092f2f`.

Observed on the initial PR head:
- Web CI Node 22, 24 and 26 unit-test, type-check, production-build, security-policy and static-analysis stages succeeded.
- Dependency Review succeeded.
- API token generator tests succeeded.
- Cloud Run container build and local HTTP/frontend smoke succeeded. Actual deployment was skipped; this is not production deployment evidence.
- JavaScript/TypeScript, C/C++, Python and Actions CodeQL jobs succeeded.
- Kotlin CodeQL source build failed because the Google Services Gradle task required an absent `google-services.json`.
- Android JVM and GLES3 instrumentation jobs failed for the same missing Firebase configuration; API 21 job was consequently skipped.

A follow-up change on this branch excludes only `:app:processDebugGoogleServices` from the Kotlin CodeQL compile invocation. It does not invent Firebase configuration or change Android application behavior. The new exact-head CI result must be re-checked before accepting this workflow fix.

## 5. Security and production blockers

### LM Studio / Zod — Issue #183

The Web SDK integration has been removed on `feat/web-ecosystem-reintegration-2026-12` under the repository owner's explicit dependency policy: Zod must not remain in the repository, including transitively. The root Web manifest no longer declares `@lmstudio/sdk`; the Web provider registry/router no longer exposes LM Studio; the SDK adapters and SDK-only tests were deleted; and the Bun lockfile entries for Zod and SDK-only packages were pruned. The Kotlin Android integration was not modified.

Issue #183 remains open until the exact resulting PR head passes frozen-lockfile installation, full Web tests, typecheck, production build, Dependency Review and CodeQL, and the installed dependency tree proves no Zod package remains. Do not reintroduce Zod or a provider SDK that requires it. Other HTTP-based Web AI providers remain available. Local LM Studio is no longer a supported Web provider unless a future separately reviewed dependency-free HTTP/SSE implementation is approved.

### Backend security — Issue #110

Production remains blocked pending real server-only shared quota configuration, multi-instance Redis proof, authenticated user/session and CSRF contract, tenant/project ownership checks, edge WAF/bot/DDoS controls, provider billing caps, TLS/proxy verification and live authenticated/anonymous production smoke tests.

### Other release gates

- PWA offline install/update/cache behavior and stale service-worker recovery.
- Web responsive/accessibility and low-memory/mobile browser performance.
- Asset staging/import/export atomicity, format-specific validation and decoded-resource cleanup.
- Prompt-to-playable acceptance across supported 2D/2.5D/3D templates, reproducible seeds, automatic input and artifact integrity.
- AI provider live integration, cancellation, rate/quota handling and secret isolation.
- Reproducible dependency installation and lockfile/advisory audit.
- Exact-head Web Node 22/24/26, TypeScript, tests, production build, CodeQL and Dependency Review.
- Cloud Run container smoke plus actual production deployment/health evidence where authorized and configured.

## 6. No-repeat continuation order

1. Re-check current main, PR #426 head and exact-head Actions; do not reuse prior run outcomes for a new SHA.
2. Verify the completed removal of the Zod-dependent LM Studio Web SDK; do not restore the provider merely to preserve optional local inference.
3. Reconcile package manifest, lockfile and deterministic installation; prove the installed Web dependency graph contains no Zod package or stale SDK path.
4. Audit backend security and deployment controls against Issue #110; keep unavailable provider credentials as explicit blockers.
5. Run focused Web tests, full Node matrix, type-check, production build, security scans and container smoke.
6. Audit PWA, assets, mobile performance, accessibility and prompt-to-playable end-to-end behavior.
7. Update canonical README, architecture, roadmap, feature matrix and issue acceptance with exact commit/test/deployment evidence.
8. Merge only after required checks, independent review and acceptance evidence pass. Keep release HOLD until live production gates are verified.

## 7. Preservation constraints

- Continue from the latest branch/PR state; do not repeat completed audits or re-create existing modules.
- Preserve the Android API 21 product target and existing Android behavior; current `minSdk = 24` discrepancy remains tracked under #265. Preserve MBIN2 v2, Mungil Host ABI v1, portable C99 and narrow WASM contracts.
- Zod is prohibited repository-wide. Do not reintroduce direct or transitive Zod dependencies, nor any SDK/LLM provider that requires Zod. Remove the dependent integration if no safe dependency-free path exists.
- Do not create parallel parsers, game engines, registries, orchestrators or mutable state owners.
- Do not claim arbitrary AI-produced code is safe or executable.
- A passing CI workflow proves only the exact commands and SHA tested; it is not production certification.

## Latest continuation checkpoint — 16 December 2026

- Current Web continuation branch head at this checkpoint: `9cc0c72da4bcc1730feebda73a66229e4309c96f`.
- Follow-up CI change excludes the private-config-dependent Google Services processing task only from the Kotlin CodeQL compile step; it does not generate or fabricate Firebase credentials.
- First recovery-head Web Node 22/24/26 test, type-check, build, security and static-analysis stages passed. Java/Kotlin CodeQL failed because Gradle required absent `google-services.json`; a narrow workflow correction was pushed and requires exact-head rerun.
- First recovery-head Android JVM and GLES3 instrumentation builds failed because `google-services.json` is absent; API 21 acceptance was skipped. This is a separate Android configuration blocker, not a Web source failure. Do not create a fabricated Android Firebase client configuration.
- First recovery-head Cloud Run image build and HTTP/frontend smoke passed, but deployment was skipped. No production deployment/health claim is made.
- Docs index and root README now describe both platform boundaries and link this Web acceptance record.
- The new head's Actions runs must be checked again before any readiness decision.


## Continuation audit — 17 December 2026 (Asia/Jakarta)

**Audited PR head:** `4aea1ecf96373aa563e3a631cf86d2c9ef7fe710`  
**Base:** `main` at `0514bf51cd74b6bfbe0905f85302c756776d39ce`  
**PR:** #426 — 399 changed files; 139,236 additions; 99 deletions; Draft; GitHub reports mergeable.

### Exact-head CI evidence

- Web Node 22, 24 and 26 jobs all passed on this exact head, including frozen Bun install, repository Zod-removal policy, unit tests, API token tests, TypeScript type-check, Firestore rules lint, production build, multi-platform failover smoke, repository security policy scan and cross-platform static analysis.
- Dependency Review passed.
- JavaScript/TypeScript, Python, Actions and C/C++ CodeQL passed.
- The aggregate Web CI remains failed because Java/Kotlin CodeQL tracing failed while compiling Android source: `app/src/main/java/com/example/ui/MainViewModel.kt:921` has unresolved `importVerifiedS3d1`. This is an Android-source blocker, not a Web test failure; do not modify Android source in this Web-only continuation.
- Android JVM and GLES3 instrumentation jobs failed. The JVM/build failure reports missing `app/google-services.json`; instrumentation also reports ADB/emulator startup errors and the same missing Firebase configuration. API 21 compatibility was skipped. Do not fabricate Firebase credentials or expand this Web workstream into Android implementation.
- Cloud Run backup deployment workflow reported success, but this is not proof of an authorized production deployment or authenticated live service health. Keep production deployment status unverified.

### Dependency-removal result

- On this exact PR head, the Web root manifest no longer declares `@lmstudio/sdk`; the lockfile removes the LM Studio SDK and Zod package records; SDK-bound Web adapter files are absent; and `verify:no-zod` passed in all three Web Node jobs after frozen dependency installation.
- This proves the checked Web dependency policy for this SHA, not the entire production environment or arbitrary future workspaces. Re-run after every dependency change and retain the guard.
- Web LM Studio provider support was removed rather than replaced with a REST/SSE adapter. Do not claim feature parity for model discovery/load/unload, structured output, streaming/cancellation, tools, tokenization, embeddings or image/vision. Issue #183 stays open until the product decision and supported capability matrix are explicit; no Zod override or advisory suppression is allowed.

### Current repository inventory

- Open PRs: #426 (Web recovery, Draft), #423 (continuation documentation, Draft), #330 (divergent ecosystem integration workspace, Draft; not a bulk-merge candidate).
- Open issues: 13, including #425 scope reconciliation, #183 dependency remediation, #110 backend production security, #386 resumable multi-agent generation, #382 prompt-generation quality, #328 asset I/O, #113 canonical contracts and #114 Mungil language/compiler work. Android-only issues remain outside this Web implementation scope but may remain repository-level gates.
- PR #426 is not merge-ready: the Web test matrix is green, but required repository-wide CodeQL/Android checks are not green. Keep Draft and do not bypass required checks.

### Next work — do not repeat completed checks blindly

1. Inspect and correct the Android CI/CodeQL blockers only through their owning Android workstream; do not edit Android implementation in this Web branch. Until then, preserve the merge HOLD.
2. Continue Web security audit for real identity/session, CSRF, tenant/project authorization, shared multi-instance quotas, rate limits, provider spend caps, secrets, proxy/TLS trust and authenticated live smoke tests (#110).
3. Audit Web route-by-route access control and project ownership; green unit tests alone do not prove production isolation.
4. Decide and document the supported LM Studio Web capability contract after removing the SDK; do not advertise removed features as supported.
5. Validate PWA install/update/offline recovery, asset import/export lifecycle, accessibility, low-memory mobile performance and end-to-end prompt-to-playable acceptance.
6. Re-run exact-head Web Node 22/24/26, dependency, CodeQL, build and container checks after every change. Merge only after all repository-required checks and acceptance evidence pass.

**Release disposition: HOLD.** No production deployment, authenticated tenant isolation, full LM Studio parity, end-to-end prompt-to-playable acceptance or complete cross-platform compatibility is certified by this audit.


## Superseded preliminary Origin audit — 17 December 2026

The initial claim that trusted Origin/Referer headers bypassed authentication was incorrect. The exact `server.ts` middleware and integration tests confirm that Origin/Referer/Fetch Metadata are not credentials: access requires a verified OAuth session or the server-only bearer token. The correction and regression evidence are recorded in the later follow-up security verification section. Do not use the superseded preliminary finding as an active defect.

## Continuation audit — 17 December 2026, 01:04 Asia/Jakarta

**Current PR:** #426  
**Audited head:** `af96b2bd2563d7f952a899f9de9338ada8aa287d`  
**Base recorded by GitHub:** `0514bf51cd74b6bfbe0905f85302c756776d39ce`

### Exact-head workflow recheck

- Workflow run `49866471181` (Mungil Web & TypeScript CI) completed with overall failure.
- Web Node 22, 24 and 26 jobs passed.
- Dependency Review passed.
- CodeQL JavaScript/TypeScript, Python, Actions and C/C++ passed.
- CodeQL Java/Kotlin failed while tracing Android source. This Web continuation changes no Android source; do not repair Android code in this Web branch or bypass the required check.
- Android CI run `49866471263` failed. The recorded blockers include missing private Firebase configuration and emulator/ADB startup failure; API 21 compatibility was skipped.
- Cloud Run backup workflow completed successfully, but this is not evidence of an authorized production deployment or live authenticated health.

### Web-specific status

- The latest recorded Web matrix on this head reports 820/824 tests per Node version, zero failures and four skips; the API-token tests passed.
- The no-Zod policy scan and Dependency Review passed. Keep the installed-dependency scan in CI and rerun after dependency changes.
- The earlier Origin/Referer authentication bypass has been removed; protected routes require a verified OAuth session or server bearer token.
- **Production blocker remains:** `McpOAuthAuthorizationServer` defaults to a process-local `globalThis` store containing OAuth states, clients, codes, refresh tokens, sessions, revocations and signing keys. This is not shared or durable across Cloud Run instances/restarts. A global in-process Map is not a production session store.
- Do not attempt a superficial Redis wrapper: the current OAuth server API is synchronous and the signing-key material includes Node crypto KeyObjects. A durable adapter needs an explicit atomic/async storage contract, safe key serialization/rotation, single-use code and refresh-token semantics, replay/revocation handling, TTL/cap enforcement, and concurrency/fault-injection tests.
- Tenant/project authorization, real production secrets, live authenticated deployment verification, PWA lifecycle, asset lifecycle, accessibility/mobile performance and end-to-end prompt-to-playable acceptance remain unproven.

### Other open PR disposition

- #423 is documentation-only but its branch is based on an older main SHA and its appended inventory is superseded by later PR activity. Reconcile it against current main before merge; do not merge the stale checkpoint as-is.
- #330 remains a divergent, non-mergeable integration workspace with overlapping canonical owners and an unresolved glTF staging finding. Do not bulk merge; extract only unique deltas after source-level tests.

**Disposition: #426 remains Draft / not merge-ready. Production release remains HOLD.** Do not claim full completion while required repository checks fail or the shared OAuth/session and tenant-authorization acceptance gates remain open.


## Follow-up security verification — 17 December 2026

- Rechecked PR #426 `server.ts` and `src/engine/serverHttp.integration.test.ts` after the earlier preliminary Origin finding.
- Correction: the reviewed source does **not** authenticate by Origin/Referer. `requireBrowserOrApiToken` accepts a server-verified OAuth session or falls through to `requireApiToken`; the latter validates the configured bearer token. The integration suite explicitly expects 401 for trusted-Origin-only and Referer/Fetch-Metadata-only requests, and verifies bearer access without Origin.
- The prior Issue #110 text alleging an Origin-only bypass was superseded with this correction and exact source/test evidence.
- Remaining security blockers are materially different: OAuth state/session/code/refresh/revocation/signing-key storage is process-local `globalThis` Map; multi-instance durability and atomic single-use semantics are not proven; authenticated user identity is not equivalent to tenant/project ownership; production credentials, CSRF contract, edge controls, vendor spend caps and live authenticated smoke remain unverified.
- Next implementation should be a separately reviewed asynchronous durable OAuth repository contract, not a synchronous Redis shim. It must cover atomic authorization-code and refresh-token consumption, replay/revocation, session lookup/deletion, signing-key persistence/rotation, bounded TTL/capacity, concurrency and outage tests. Route-level tenant ownership remains a separate acceptance track.
- Exact-head workflow run IDs after the preceding documentation commit: Web CI `49867395245`, Android CI `49867395022`, Cloud Run backup `49867394990`. At the last poll, Web Node 22/24/26 and Dependency Review passed; CodeQL/Android/Cloud Run image smoke were still in progress. Re-poll after the latest commit; do not inherit earlier green statuses.


## CI re-poll — 17 December 2026 (run IDs 49867395245 / 49867395022 / 49867394990)

- Web Node 22, 24 and 26: passed.
- Dependency Review: passed.
- CodeQL Actions, C/C++ and Python: passed.
- CodeQL JavaScript/TypeScript and Java/Kotlin: still running at last poll; exact-head gate not yet complete.
- Android JVM job failed before tests because `app/google-services.json` is absent; Android instrumentation was cancelled and API 21 compatibility was skipped. This is a configuration blocker, not a Web code failure. Do not create or commit a fabricated Firebase config, and do not modify Android implementation in this Web-only continuation.
- Cloud Run image build/smoke passed; actual deployment was skipped because production deployment configuration is unavailable. Container smoke is not live production acceptance.
- PR #426 currently has 74 commits ahead of `main`, zero behind, and GitHub reports mergeable metadata. It remains Draft; a mergeable graph does not override failing/incomplete required checks or open acceptance gates.
- PR #423 is now diverged (2 ahead / 3 behind) and contains a documentation checkpoint based on an older main SHA. Reconcile or retire it only after confirming every unique record is preserved in the canonical continuation log.
- PR #330 is divergent (227 ahead / 55 behind) and remains a non-mergeable integration workspace. Do not bulk merge.

## Exact-head verification on Web recovery PR #426 — 17 December 2026

Verified against branch `feat/web-ecosystem-reintegration-2026-12`, commit `611471edff8e4681ae4cbdeacb3048982d5d57aa`:

- Root `package.json` has no `zod`, `@lmstudio/sdk` or `@lmstudio/lms-isomorphic` dependency.
- Canonical `bun.lock` root workspace and package graph contain no prohibited Zod/LM Studio package record or dependency edge. Incidental character matches inside integrity hashes are not package records.
- The previous `src/engine/lmStudioAdapter.ts` and `src/engine/lmStudioSdk.ts` modules are absent from this Web branch. LM Studio SDK functionality is therefore retired here; do not claim model lifecycle, structured output, streaming, tools, tokenization, embeddings or vision parity.
- The `verify:no-zod` guard passed in Node 22, 24 and 26 jobs, each inspecting 665 installed package manifests and finding no prohibited package or import.
- Web Node 22/24/26 test/type-check/build jobs completed successfully; Dependency Review and CodeQL Actions/C++ also passed at the time of this audit. JavaScript/TypeScript, Python and Java/Kotlin CodeQL were still running in the current workflow poll.
- This branch evidence does not remediate the default `main` branch until PR #426 is accepted and merged. Keep Issue #183 open until that dependency removal is on main and required repository checks are green.

The earlier Issue #183 statement that the current PR branch still resolves the LM Studio SDK/Zod 3 path is stale for #426's current tree; the mainline remains the unresolved target until integration.

## Latest CI and review re-poll — 17 December 2026

- Latest exact-head workflow run for this SHA: Web run `49867874724`; Android run `49867874930`; Cloud Run run `49867874720`.
- Web Node 22/24/26 and Dependency Review passed. CodeQL Actions and C/C++ passed. CodeQL JavaScript/TypeScript, Python and Java/Kotlin were in progress at the latest job poll.
- Android JVM and instrumentation jobs were still in progress; no Android source changes are authorized in this Web workstream.
- Cloud Run image build/smoke was still in progress; the missing-deployment-configuration report was skipped. No live production deployment is certified.
- GitHub reports PR #426 mergeable, but it remains Draft. This indicates no current merge conflict only; it is not a release gate.
- Existing CodeQL review threads are resolved and outdated; no unresolved inline review thread was returned in this poll. Independent review and production acceptance remain outstanding.
- PR #423 remains a separate documentation-only Draft; reconcile its checkpoint against this canonical log rather than merging stale history. PR #330 remains divergent and non-mergeable; do not bulk merge it.

Next: finish route-by-route tenant ownership and CSRF review, then design the OAuth durable asynchronous storage boundary. Do not replace the synchronous OAuth Map with a superficial Redis adapter; authorization-code/refresh-token consumption, revocation, key rotation, TTL, concurrency and fault-injection semantics must be covered first.

## Generation-job ownership recheck — 17 December 2026

The preliminary generation-route finding was incorrect and is superseded. The current PR #426 tree stores a user/service `AuthenticatedPrincipal` in `GenerationJobRecord.owner`, compares the requesting OAuth subject in `GET /v1/generations/:id`, returns 404 for cross-user reads, and omits owner metadata from public responses. A two-subject HTTP integration regression test now covers owner creation/read, cross-user denial, and public owner-field omission.

## Privileged diagnostics boundary — 17 December 2026 (fix implemented)

`GET /api/diagnostics/logs` and `DELETE /api/diagnostics/logs` now require the server-only API bearer token after the existing authentication/rate-limit middleware. Ordinary OAuth users may still submit bounded/sanitized client diagnostic events but cannot read or clear the process-global operational log store. Integration tests cover ordinary-user read/clear denial, privileged service read access, and authenticated client-event ingestion. Exact-head CI remains the acceptance gate; this is not yet on `main`.

## Private-resource and CI continuation — 17 December 2026

**Current reviewed PR head:** `2914e3570980fb82f117b45a18c3fcb2f6118c1d` (PR #426, Draft; 93 commits; 399 changed files; 93 ahead / 0 behind `main`). GitHub currently reports the branch graph mergeable, but the PR remains Draft and production release remains HOLD.

### Ownership controls added

- Generation records retain their authenticated principal; cross-user reads fail closed with 404. The two-subject integration regression test passes only when ownership and public-response projection remain correct.
- Procedural image sessions retain their authenticated principal; `POST /api/images/edit` denies cross-user edits with 404. A two-subject integration test verifies owner edit and non-owner denial.
- Video job and file HMAC signatures now include a versioned authenticated owner scope (`user:<OIDC subject>` or the privileged service principal). Download, poll, cancel, and creation/signing call sites use that scope. Helper tests verify that a signature for one user is invalid for another. The versioned namespaces intentionally invalidate old unscoped links; active video jobs may need to restart after deployment.
- Global diagnostic read/clear now requires the server-only API bearer token; ordinary OAuth users can submit bounded client events but cannot inspect or clear global logs.

### Remaining state and durability risks

- `generationStore` and `imageSessions` remain bounded process-local Maps. They are not shared or durable across Cloud Run instances/restarts; a valid owner may receive a missing-resource result if a later request lands on another instance. Define the intended retention contract and move to a shared durable artifact/job store or a stateless signed artifact model before claiming durable multi-instance workflows.
- `McpOAuthAuthorizationServer` still keeps signing keys, clients, authorization codes, refresh tokens, revocations, Google OIDC states and sessions in a process-local `globalThis` Map. A proper asynchronous repository contract is required; do not wrap the current synchronous API with a superficial Redis adapter. Preserve atomic one-time code/refresh consumption, replay/revocation, key rotation, TTL/capacity and concurrency/fault-injection semantics.
- Video signed references are bearer capabilities with owner binding now implemented. Old signatures are intentionally invalidated by the namespace version change; validate the client recovery/restart UX.
- Project/history/score and MCP resource ownership, cookie-mutation CSRF, production identity/secrets, cross-instance quotas, provider spend caps and authenticated live smoke remain unverified.

### Exact-head CI result — 17 December 2026

Reviewed PR head: `1ab72f6412e516a7a858fe86fb7a215959f6b01d`. PR #426 remains Draft; GitHub reports mergeable; compare is 100 commits ahead / 0 behind `main`, with 399 changed files. This is not a merge approval.

- Web workflow run `49871716204`: Node 22/24/26 all passed. Node 22 ran 826 tests (822 passed, 0 failed, 4 skipped); type-check, build, security scan and static analysis passed. Node 24/26 type-check/build/security jobs passed.
- `verify:no-zod` passed and inspected 665 installed package manifests without prohibited Zod/LM Studio packages or imports.
- Dependency Review, CodeQL Actions, C/C++, Python and JavaScript/TypeScript passed.
- CodeQL Java/Kotlin failed because Android compilation fails on unresolved symbols including `LOCAL_MCP_TOOLS`, `MungilServerHub`, and `saveWizardGame`. This is an Android code blocker outside the Web-only workstream; do not modify Android here.
- Android workflow run `49871715912`: Android JVM and instrumentation failed because `app/google-services.json` is absent; API 21 compatibility was skipped. The emulator also briefly reported ADB offline before booting; the build then failed on the missing Firebase config. Do not fabricate configuration.
- Cloud Run backup run `49871715932`: image build/smoke passed; missing-deployment-configuration report and actual deploy were skipped. This is not live production deployment evidence.
- The immediately preceding Web run failed due to an obsolete duplicate video-signature test and a TypeScript narrowing error in the owner-access helper. The duplicate test was consolidated into the owner-scoped proxy test; the redundant impossible branch was removed. The current Web matrix passes on the resulting head.

### Security hardening in current head

- Cookie-authenticated non-read mutations require an exact expected/deployment-allowlisted Origin; absent Origin returns 403. Bearer service requests are not dependent on browser Origin.
- Generation jobs and procedural image-edit sessions retain authenticated owner identity; cross-user access returns 404. HTTP tests cover two OAuth subjects.
- Video job/file HMAC signatures include versioned owner scope; download, poll, cancel and signing paths use the same principal scope. Tests reject forged, expired, wrong-ID and wrong-owner references. Old unscoped signatures are intentionally invalidated.
- Global diagnostic log read/clear requires the server-only API bearer token; ordinary OAuth users can submit bounded/sanitized client events but cannot inspect or clear global logs.

### Remaining production blockers

- OAuth authorization state remains in a process-local `globalThis` Map: signing keys, clients, codes, refresh tokens, revocations, OIDC states and sessions. A real asynchronous durable/shared repository and atomic one-time consume/rotation/revocation tests are required.
- MCP legacy `McpSessionStore` is a process-local Map (cap 256, TTL 30 minutes) created inside `createApp`; a legacy session initialized on one Cloud Run instance can return 404 when the next request reaches another instance. Modern stateless MCP is separate and unaffected. See Issue #121.
- `generationStore` and `imageSessions` are bounded process-local Maps; cross-instance/restart continuity is not guaranteed. Define retention semantics and add a shared durable artifact/job store or explicitly limit the product contract.
- Project/history/score ownership and remaining MCP resource scoping are not fully audited. CSRF regression coverage now verifies missing/untrusted-Origin rejection for cookie-authenticated mutations and server-bearer mutations without Origin.
- Production identity/secrets, cross-instance quota behavior, provider spend caps, and authenticated live deployment smoke remain unverified.
- LM Studio's SDK/Zod path is absent, but the adapter was removed too. Issue #183 remains open: implement a dependency-free REST replacement for model discovery/lifecycle, chat, structured output, streaming, tools, embeddings and vision. The documented REST API has no standalone tokenizer endpoint; mark tokenization unsupported rather than faking parity.
- The prompt pipeline has deterministic offline QA and byte/hash gates, but no full provider-to-artifact end-to-end acceptance for every modality. Prompt token counts are heuristic estimates, not exact tokenizer counts.
- Multi-agent draw-call metric mutation is already corrected by PR #388; remaining Issue #386 work is durable resumability, DAG validation, idempotency, cancellation, retries and artifact-backed QA. Do not redo the completed metric fix.

### Open work inventory

- Open PRs: #426 (active Web recovery, Draft); #423 (documentation-only, 2 ahead / 3 behind, stale checkpoint); #330 (divergent integration workspace, 227 ahead / 55 behind; do not bulk merge).
- Open issues: 13 total. Web-relevant: #110 security/production acceptance, #183 Zod/LM Studio REST replacement, #106 quality governance, #113 canonical contracts, #114 typed Mungil language, #121 MCP compatibility/session durability, #134 safe import, #382 prompt-generator acceptance, #386 resumable multi-agent procedure. Android-specific #265/#328/#353 and cross-platform audit #425 remain outside this Web-only implementation pass.

**Disposition: HOLD.** Do not merge #426 or claim production readiness until all required checks pass, Android/Java-Kotlin CI blocker is resolved in its separate workstream, OAuth/MCP state durability and remaining security acceptance are satisfied, and live deployment smoke evidence exists.


## CSRF and private-resource authorization follow-up — 17 December 2026

- Cookie-authenticated state-changing API requests now require an exact trusted `Origin`; missing or untrusted Origin returns 403. A server-only bearer token remains valid for server-to-server mutations without an Origin header. Origin/Referer/Fetch Metadata are never treated as authentication.
- Integration tests cover missing Origin, an attacker-controlled Origin, a trusted browser Origin, and a bearer-token mutation without Origin.
- Generation records and procedural image-edit sessions are bound to the authenticated OAuth subject. Cross-user reads/edits return 404; internal owner metadata is not returned.
- Video job/file signatures use versioned HMAC namespaces and include the authenticated principal scope; poll, cancel and download verification require the same scope.
- Global diagnostics GET/DELETE require the server-only bearer token. Ordinary authenticated users may submit bounded/sanitized diagnostic events but cannot inspect or clear global logs.
- The Node 22/24/26 matrix at verified code head `1ab72f6` passed 822/826 tests (0 failed, 4 skipped); API-token tests 2/2; dependency policy scanned 665 installed manifests per matrix; failover smoke passed. CodeQL JS/TS passed with two allowlist-related credentialed-CORS findings. Current head follow-up is comment/documentation-only and must still receive a fresh exact-head run.
- **Still not production-ready:** OAuth/MCP state, generation jobs and procedural image sessions remain process-local. Durable shared storage, tenant/project authorization, remaining MCP resource ownership audit, production secrets and live deployment smoke are outstanding.


## Current PR inventory correction — 17 December 2026

The historical references above to PR #423 describe its state at the time of those audits. PR #423 has since been closed as superseded after its unique 16 December checkpoint was consolidated into `docs/CONTINUATION_AUDIT_2026-12-16.md`. Current open PRs are #426 (active Web recovery, Draft) and #330 (divergent mixed Web/Android/legacy integration; do not bulk-merge).
