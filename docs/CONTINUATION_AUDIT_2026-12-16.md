# MungilEngine Continuation Audit — 16 December 2026

**Repository:** bowoheru37-crypto/MungilEngine  
**Canonical branch:** main  
**Current main SHA at initial audit:** a65ff74c143d0777a839133ead7b490d691f5779  
**Audit date:** 16 December 2026 (Asia/Jakarta)  
**Disposition:** implementation continues; release status HOLD.

## 1. Evidence and source of truth

This audit is based on live GitHub repository metadata, the current main branch object, open-PR/open-issue search results, PR metadata, commit comparisons, workflow runs/jobs, selected issue bodies and canonical documentation. Main source defines implemented behavior. PR branches are proposals until merged. CI results belong only to the exact SHA and workflow run IDs recorded below.

Main is the default branch. Historical text in this audit that describes the legacy branch-protection endpoint as disabled is superseded by the live repository-ruleset check below. The repository ruleset `Mungil` is active for the default branch; see the 16 December ruleset verification addendum.

The Android app build configuration on main declares minSdk 21, compileSdk 36 and targetSdk 36. Android 5.0/API 21 remains the minimum product target.

## 2. Mainline at the initial audit checkpoint (historical)

PR #399 is merged at a65ff74c143d0777a839133ead7b490d691f5779. It:
- Rejects pathological Android SpatialHashGrid insertion spans before partial indexing, using bounded Long arithmetic.
- Corrects effective VM pool-capacity reduction reporting during memory-pressure trims.
- Aligns importer regression tests with the canonical project importer registry.
- Aligns the Prompt Director provider allowlist with the canonical provider contract.
- Adds regression coverage for repeated VM memory-pressure trims.

### Mainline CI snapshot

| Workflow | Run | Observed result |
|---|---:|---|
| Mungil Web & TypeScript CI | 49801088895 | Success |
| MUNGIL Android CI | 49801088981 | Android JVM and instrumentation succeeded; Android API 21 compatibility was still in progress at last poll |
| Cloud Run Backup Deployment | 49801088863 | Backup workflow succeeded; not a live production deployment proof |

PR #399's exact-head validation also recorded Node 22/24/26, Android JVM/instrumentation/API 21, CodeQL, Dependency Review and Cloud Run image build/smoke success. Actual Cloud Run deployment was skipped because deployment configuration was unavailable. Main's post-merge API 21 job must finish before mainline compatibility is marked fully verified.

## 3. Open pull requests (initial snapshot)

The initial audit snapshot had seven active open PRs. This inventory is historical and is superseded by the reconciliation after PR #413 at the end of this file.

| PR | Head SHA | Scope | CI snapshot / decision |
|---:|---|---|---|
| #330 | ab0ad313377ebc1fcd6faab2cda858253d92dd6a | Integration / Zero-GC workspace, 58 changed files | Diverged from main: 227 ahead / 45 behind; mergeable=false; +5106/-223. Keep Draft. Extract only unique, independently tested deltas. |
| #398 | d682af593fef9622a527ad6166c9e0385e9b182e | Selective external Open Generative AI adoption audit, docs only | Web Node 22/24/26 unit-test stages failed; Android JVM unit-test stage failed; instrumentation succeeded; API 21 job skipped; CodeQL and Dependency Review jobs shown succeeded. Keep Draft and refresh against latest main. |
| #401 | ca0c3f28141243644c2e1c302cf527c92ae5ec4c before this refresh | Roadmap and audit documentation | Prior-head Web Node 22/24/26 unit-test stages failed; Android JVM unit-test stage failed; instrumentation succeeded; API 21 job skipped; static-analysis/dependency jobs shown passed. The current documentation update triggers fresh exact-head CI. Keep Draft until green and reviewed. |
| #403 | 0cd08b13f2794dc869e2f1fe74e3a621bd2020c9 | Exact filtered 2D orientation predicate | Web run 49801570509 succeeded. Android JVM/instrumentation succeeded; API 21 compatibility still in progress. Cloud Run image workflow succeeded. TypeScript host reference only; not callable from .mg or any backend. |
| #404 | fb30b5117f029f2cbe32cc77bc6f9031128d669a | Deterministic dependency-first DAG ordering | Web Node 22/24/26, configured CodeQL and Dependency Review jobs succeeded. Android run 49801676867 still in progress. Cloud Run image workflow succeeded. Planning/order only; no execution or durable orchestration. |
| #405 | 2bab90e4bc02c4b4e441507f3c238d16c5d29776 | Deterministic in-memory production-run journal and replay reducer | Node 24 type-check failed; other Web matrix/analysis jobs were cancelled. Android workflow was cancelled. Dependency Review and Cloud Run image workflow succeeded. Fix type-check and rerun. Not durable storage or a production worker. |
| #406 | dbf0f44490d95e36d13b83a62de404d0cb07a023 | Asset staging path portability and collision rejection | Node 22 and 24 unit-test stages failed; Node 26 and some analyses were still running. Android job still running; instrumentation was cancelled. Dependency Review passed; Cloud Run image workflow was still running. Fix failures and rerun complete matrix. |

### PR lifecycle reconciliation

- #399 merged at a65ff74c143d0777a839133ead7b490d691f5779.
- #391 closed; its asset-staging delta was re-extracted as #406.
- #392 closed; its exact orient2D delta was re-extracted as #403.
- #394 closed; its DAG-ordering delta was re-extracted as #404.
- #395 closed; its in-memory journal delta was re-extracted as #405.
- #393 and #402 were superseded. #396 was closed after an incompatible Kotlin metadata/toolchain dependency proposal.
- #330 remains the integration/recovery workspace. Old green checks do not apply to its current divergent base/head. Do not merge wholesale or force-update it.

## 4. Open issues and evidence-backed maturity

There are twelve open issues:

| Issue | Maturity | Remaining acceptance |
|---:|---|---|
| #106 — Quality governance | OPEN / umbrella | Defect evidence, resource/lifecycle/soak controls, deterministic and cross-target conformance, device performance scorecards, security and supported-platform gates. Branch protection remains unchanged. |
| #110 — Production security | OPEN / release blocker | Real production server-only Redis secrets, multi-instance quota proof, identity/session and CSRF contract, tenant/project authorization, edge WAF/bot/DDoS controls, provider billing caps and authenticated production smoke. |
| #113 — Canonical contracts | OPEN / partial | Versioned shared engine contracts, a single source owner and golden TS/Kotlin/C99/WASM fixtures. |
| #114 — Typed Mungil language | OPEN / partial | Bounded parsing, immutable AST, bounded multi-module resolution and scalar IR exist. Broader types, aggregate/vector/matrix semantics, backend parity, fuzzing and full lowering remain incomplete. |
| #121 — MCP compatibility | OPEN / partial | Modern stateless JSON POST and legacy handshake exist. Full Streamable HTTP GET/SSE, resumability, disconnect cancellation, task lifecycle, security and official interoperability remain open. |
| #134 — Project/optical media adapters | OPEN / partial | Bounded read-only Godot/Unity/Unreal metadata and ISO-9660 inspection exist; full fidelity mapping, import/export and deterministic round-trip remain open. |
| #183 — LM Studio/Zod | OPEN / security blocker | LM Studio SDK 2.1.0 still resolves affected Zod 3.25.76. A forced Zod 4 override broke runtime compatibility. A compatible vendor fix or fully tested REST/WebSocket replacement is required. |
| #265 — Mungil domain standard library | OPEN / partial | Host-side TypeScript math is not equivalent to .mg intrinsics or cross-backend ABI. PR #403 is a host-reference predicate only; Typed IR/MBIN2/WASM/C99/Kotlin parity remains open. |
| #328 — Asset I/O | OPEN / partial | PR #406 re-extracts local filename/path/collision hardening. Remote resumable transfer, offline conflict handling, full project round-trip, FBX/KTX2, native adapters and physical-device validation remain open. |
| #353 — Android toolchain | OPEN / blocked | Compose/API 37.1, AGP/Gradle/Kotlin and CodeQL extractor versions need a supported coordinated combination. Do not bypass AAR metadata or disable CodeQL. |
| #382 — Prompt generator | OPEN / partial | Prompt profiles, generation contracts, byte/signature verifier, drawing guidance and 2D/2.5D route exist. Provider execution, modality decoding/semantic verification, bounded repair, golden evaluation and end-to-end playable acceptance remain incomplete. |
| #386 — Multi-agent orchestration | OPEN / partial | #388 fixed QA false-pass integrity; #404 adds DAG ordering and #405 an in-memory replay journal. Durable storage/checkpoints, worker dispatch, bounded retry, cancellation, safe resume, approval and run evidence remain open. |

Do not close these issues solely because a narrow subtask PR merges.

## 5. Dependency-ordered development plan

### P0 — Security and release blockers
Work #110 and #183 first. Separate repository-level hardening from evidence that must come from actual deployed infrastructure or the resolved dependency tree. Never claim production identity, multi-instance quotas, WAF, billing caps or dependency remediation from source CI alone.

### P1 — Finish focused mainline PRs
Resolve #406 failing Node 22/24 tests; complete #403 Android API 21 compatibility; finish #404 Android verification; fix #405 Node 24 type-check and rerun cancelled checks. Refresh #398 against current main and rerun #401 after this documentation update. Merge only after exact-head CI, review and explicit authorization.

### P2 — Canonical contracts, language and math
Continue #113/#114/#265 through the existing canonical contract, frontend, Typed IR, verifier, MBIN2, WASM and C99 owners. Preserve MBIN2 v2, Typed IR/WASM Host ABI v1 and C99 ABI v1. Version any future semantic/ABI change separately.

### P3 — Interchange and protocol transport
Continue #328/#134 and #121 with bounded parsing, provenance, explicit capability/loss reports, atomic staging, rollback, remote transfer security and official MCP transport fixtures.

### P4 — Generator and orchestration
Continue #382/#386 only with real provider adapters, downloaded-byte validation, modality-specific decoders, sandboxed build/launch/playability tests, bounded retry/cancel/resume, human approvals and replay/fault-injection evidence. No parallel graph, compiler, registry or provider router.

### P5 — Platform maturity and quality
Coordinate #353 without weakening dependency/security gates. Continue #106 device profiling, API 21 install/launch, low-memory behavior, frame pacing, thermal/battery, lifecycle, renderer, audio, save and importer validation.

### P6 — Release acceptance
Release remains HOLD until production security, dependency security, exact-head CI/security, API 21 compatibility, supported-platform acceptance, generated-artifact integrity, backup/restore and live deployment evidence are complete.

## 6. Documentation and log ownership

- docs/ROADMAP_AND_STATUS.md is the single live status/PR/issue/CI summary.
- This file is the dated continuation log and preserves the evidence used to change priorities.
- docs/MASTER_PRODUCT_ROADMAP.md remains the dependency-ordered product strategy, not a live PR dashboard.
- logs/mungil-diagnostics.ndjson remains runtime diagnostics telemetry; it is not a development history file.
- The 12 December continuation audit remains historical and is not rewritten.
- Do not duplicate specifications; update the canonical owner and link to it.

## 7. Rules for the next continuation

1. Poll workflow runs against the exact current PR head SHA before making a readiness claim.
2. Keep each change narrow and attached to an existing canonical owner.
3. Preserve user changes and avoid blind conflict resolution.
4. Never disable tests, CodeQL, Dependency Review or AAR metadata to produce a green result.
5. Record exact PR head SHA, workflow run IDs, review state, and merge SHA at each transition.
6. Do not change main branch protection, deploy production, change secrets, delete branches or merge PRs without separate explicit authorization.

**Audit integrity:** workflow states in this snapshot may complete later. Re-query the run IDs before changing a PR from Draft or recommending merge.

---

## Latest continuation update — main advanced after #403/#404 (16 December 2026)

**Current snapshot main:** 7b237cf37c8dde319d85aeffe0910835556adf06. The preceding audit sections above are retained as historical snapshots and are superseded for live PR counts by this update.

### Merged and closed PR reconciliation

- #403 merged at 9fd8f58dfa2f85fa5134a21066247dae35d2e8ee.
- #404 merged at 1e373865d7d542f1e925ed9d2001878cd01cdf5e.
- #398 is closed and no longer active; the selective external-adoption report is present in main at 7b237cf, documentation-only.
- Active PRs: #330, #401, #405 and #406.
- #391/#392/#394/#395 were replaced by #406/#403/#404/#405. #330 stays Draft and divergent; never bulk-merge.

### Exact active PR state

- #330 head ab0ad313377ebc1fcd6faab2cda858253d92dd6a; 58 files; 227 ahead / 48 behind; diverged; mergeable=false.
- #401 head aa6149ea7216fe7017289004cc43a69c49c0592c; Web 49803523669 (Node 22 in progress; rest queued); Android 49803524125 (instrumentation in progress, Android build queued). Keep Draft.
- #405 head 2521fb7144b6a51c932a71bdf9518f5dfee93bd3; Web 49803180288 (Node 22/24/26 passed; Java/Kotlin and JS CodeQL in progress; remaining configured CodeQL/Dependency Review passed); Android 49803180467 (build passed, instrumentation/API 21 in progress); Cloud Run image 49803180302 passed. In-memory journal only.
- #406 head 67ffd3b6ae109a1a8d1ae3f36f8a49e2dd461296; Web 49803056818 pending; Android 49803056913 (build passed, instrumentation/API 21 in progress); Cloud Run image 49803056820 passed. Local asset-staging hardening only.

### Mainline CI

- Main Web run 49803641780 is queued.
- Main Android run 49803641860 is in progress.
- The latest push inventory did not return a Cloud Run backup workflow for this documentation-only main update.
- Android remains minSdk 21 / compileSdk 36 / targetSdk 36.

Open issue count remains 12: #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382 and #386. #110 and #183 remain release blockers. Release remains HOLD.

This is a point-in-time update. Re-query current main and exact PR head runs before readiness, merge or release decisions.

### Latest CI poll — 16 December 2026

- Main remains at 7b237cf37c8dde319d85aeffe0910835556adf06. Web/TypeScript run 49803641780: Node 22/24/26, CodeQL and Dependency Review jobs succeeded. Android run 49803641860: Android build/JVM succeeded; instrumentation and API 21 compatibility remain in progress.
- PR #401 head 11777aa42c101cfeef811134f2f9623f326e05f5: Web run 49804131920 (Node 22/24/26 and CodeQL in progress; Dependency Review passed); Android run 49804132029 (Android and instrumentation in progress). Keep Draft.
- PR #405 head is now 354859bb3f29b08cbb6d783928d8b4fe381c2354. Web run 49804071899: Node 22/24/26 passed; JavaScript/TypeScript and Java/Kotlin CodeQL in progress; other CodeQL and Dependency Review passed. Android run 49804071863: build passed; instrumentation and API 21 compatibility in progress. Cloud Run image run 49804072405 passed.
- PR #406 head 67ffd3b6ae109a1a8d1ae3f36f8a49e2dd461296: Web run 49803056818: Node 22/24/26 and all CodeQL except Java/Kotlin passed; Java/Kotlin CodeQL in progress; Dependency Review passed. Android run 49803056913: JVM/build, instrumentation and API 21 compatibility all passed. Cloud Run image run 49803056820 passed. Keep Draft until all checks complete and review approves.

These are exact-head observations; poll again before merge.

### Final verification boundary for this documentation PR

The documentation updates themselves create a new PR #401 head. The earlier recorded run IDs 49804131920 and 49804132029 belong to the predecessor head and must not be treated as validation for the final documentation commit. Re-query the final PR head's Web/TypeScript and Android workflows; keep the PR Draft until the final exact-head matrix and review are complete.

---

## Final CI poll — 16 December 2026

### Current main: 7b237cf37c8dde319d85aeffe0910835556adf06
- Web/TypeScript run 49803641780: successful — Node 22/24/26, configured CodeQL and Dependency Review jobs all completed successfully.
- Android run 49803641860: successful — Android build/JVM, instrumentation and API 21 compatibility all completed successfully.
- This confirms CI for this main commit only. It is not evidence of a production deployment or full release acceptance.

### Current focused candidates
- **PR #406**, head 67ffd3b6ae109a1a8d1ae3f36f8a49e2dd461296: Web run 49803056818 passed Node 22/24/26, all configured CodeQL and Dependency Review. Android run 49803056913 passed Android build/JVM, instrumentation and API 21. Cloud Run image run 49803056820 passed build/smoke; actual deploy steps were skipped for missing configuration. GitHub reports mergeable=true, but the PR remains Draft pending review/approval. Its scope is local staging path/collision hardening only.
- **PR #405**, head 354859bb3f29b08cbb6d783928d8b4fe381c2354: Web run 49804071899 passed Node 22/24/26, all configured CodeQL except Java/Kotlin still in progress, and Dependency Review. Android run 49804071863 passed Android build and instrumentation; API 21 compatibility is still in progress. Cloud Run image run 49804072405 passed build/smoke; deployment was skipped for missing configuration. Keep Draft until Java/Kotlin CodeQL and API 21 complete.

### Documentation PR verification boundary
The final append in this audit changes PR #401's head again. Earlier run IDs on predecessor commits are not valid for the resulting final SHA. Re-query exact-head Web/TypeScript, Android/API 21, CodeQL and Dependency Review checks after this documentation commit; keep #401 Draft in the meantime.

There remain 4 open PRs and 12 open issues. #110 and #183 remain release blockers; overall release remains HOLD.

### Final CI completion poll — 16 December 2026

- Main SHA 7b237cf37c8dde319d85aeffe0910835556adf06: Web/TypeScript run 49803641780 passed; Android run 49803641860 passed, including JVM/build, instrumentation and API 21.
- PR #405 head 354859bb3f29b08cbb6d783928d8b4fe381c2354: Web run 49804071899 passed Node 22/24/26, all configured CodeQL and Dependency Review. Android run 49804071863 passed JVM/build, instrumentation and API 21. Cloud Run image build/smoke run 49804072405 passed; actual deployment was skipped because deployment configuration was unavailable. GitHub reports mergeable=true; PR remains Draft pending review.
- PR #406 head 67ffd3b6ae109a1a8d1ae3f36f8a49e2dd461296: Web run 49803056818 passed Node 22/24/26, all configured CodeQL and Dependency Review. Android run 49803056913 passed JVM/build, instrumentation and API 21. Cloud Run image build/smoke run 49803056820 passed; actual deployment was skipped because deployment configuration was unavailable. GitHub reports mergeable=true; PR remains Draft pending review.
- PR #401 remains Draft. The audit update itself creates a newer documentation head; predecessor workflow runs cannot validate that final head. Re-query the PR's final exact-head checks before review/merge.

Open PRs remain #330/#401/#405/#406; open issues remain 12. Release remains HOLD because #110 production security, #183 dependency security and broader product/platform acceptance are still open.

## Mainline follow-up — 16 December 2026 (after merge 2406995)

This is the current continuation checkpoint and supersedes the earlier live inventories in this file. Historical snapshots are retained for traceability.

- Current main at checkpoint: `24069957421885ae9836cf92e44fc8f246a4decf` (PR #407 merged after exact-head review and required checks).
- Mainline post-merge checks were still in progress when recorded; the merge is not a production release.
- PR #405 and #406 had their reviewed source changes reapplied to fresh branches based on current main: PR #409 (bounded in-memory production run journal) and PR #410 (portable asset staging collision hardening). Exact-head CI was pending at checkpoint.
- PR #408 is an earlier integration-audit draft based on the previous main SHA. A refreshed audit is in PR #411.
- PR #401's previous branch was based on merge base `15e84d79d1980bd57302047d2c86bd912b674715`; its five documentation files are being ported to current main in this continuation. The live inventory must not rely on that older base.
- PR #330 remains a divergent, non-mergeable extraction workspace. It is not a bulk integration candidate.
- Open production gates remain: #110 security/deployment evidence, #183 dependency advisory remediation, #353 Android toolchain compatibility, #328 cross-platform asset I/O, #382 prompt-generator end-to-end acceptance, and #386 evidence-driven/resumable generation workflow.
- The merged Library archive still has 52 unavailable required dependency entries and 10 lockfile issues across its packages; four controlled build targets were blocked before compilation. Do not claim those packages are production-built.


## Reconciliation after PR #413 — 16 December 2026

- Current main at this checkpoint: `1ab37286adba3940eedc89725a67ade4b4f71e43`.
- PR #407 was squash-merged at `24069957421885ae9836cf92e44fc8f246a4decf` (deterministic min-heap DAG ordering).
- PR #409 was squash-merged at `ece2b4556c98486ae9153f1c1eadb6f655dc339a` (bounded deterministic in-memory production run journal).
- PR #413 was squash-merged at `1ab37286adba3940eedc89725a67ade4b4f71e43` (portable asset-staging filename/path/collision hardening).
- PR #413 exact-head required checks passed: Web 22/24/26, Android JVM, Android instrumentation, API 21 compatibility, Dependency Review, and language-specific CodeQL jobs. The Cloud Run image build/smoke succeeded; actual deployment and missing-config report were skipped because production deployment configuration is not available. Aggregate CodeQL wrapper was neutral due a missing workflow language declaration; the separate language jobs passed.
- Post-merge checks on `1ab37286adba3940eedc89725a67ade4b4f71e43` completed successfully: Web Node 22/24/26, Android JVM/build, instrumentation, API 21, Dependency Review and language-specific CodeQL all passed; the Cloud Run image build/smoke passed. The actual backup deployment was skipped because production deployment configuration was unavailable.
- The Library archive remains a source collection, not a merged product build: 52 unavailable required dependency entries, 10 lockfile issues and four controlled package targets blocked before compilation. Its own local tests do not certify those packages within MungilEngine.
- The focused PR for portable asset staging (#413) has merged. The previous #414 branch is duplicate/superseded.
- Documentation integration is consolidated in the current follow-up PR; earlier #415/#416/#417/#418 branches are historical/superseded.
- #330 remains a 58-file divergent draft integration workspace. Do not bulk merge it. Keep only unique, tested deltas ported into current canonical subsystem owners.
- Open product/security issues remain 12: #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #386. Release remains **HOLD** until security/deployment, dependency remediation, platform compatibility and end-to-end acceptance are verified.


## Repository ruleset verification — 16 December 2026

A direct read of repository rulesets confirms that the `Mungil` ruleset (ID `28879770`) is **active** for `refs/heads/~DEFAULT_BRANCH`. Earlier statements in historical snapshots that described `GET /branches/main/protection` as `protected:false` referred only to the legacy branch-protection endpoint and must not be interpreted as meaning no active rules exist.

The active repository ruleset currently enforces: non-fast-forward rejection; code-quality errors; CodeQL code-scanning thresholds (medium-or-higher security alerts and errors/warnings); required pull requests with review-thread resolution; deletion/update/creation restrictions; linear history; and required status checks `web (22)`, `web (24)`, `web (26)`, `android`, `android-instrumentation`, `android-api21-compatibility` and `Dependency Review`.

Important nuance: the ruleset's `required_approving_review_count` is configured as **0** and no Code Owner or last-push approval is configured. Independent review comments add useful review evidence but are not a mandated approval under this current rule. Do not describe approval as required by the ruleset until that rule is deliberately changed. This audit did not change repository rulesets or branch protection.


## Web-only continuation — 17 December 2026

**Scope:** Web Project only. Android feature development is explicitly out of this workstream; Android source and platform behavior are not to be modified here. Existing repository-required Android CI may still execute as a gate, but failures are recorded as external merge blockers rather than invitations to expand scope.

**Web branch:** `feat/web-ecosystem-reintegration-2026-12`  
**PR:** [#426](https://github.com/bowoheru37-crypto/MungilEngine/pull/426)  
**Starting audited head:** `277a644419d717338de7a3506d18a7ead603f4cb`

### Completed in this continuation

- Replaced prompt-derived slug regular expressions in `src/engine/gameProductionCompiler.ts` with a bounded ASCII character scan to avoid the CodeQL polynomial-regex finding on repeated separators.
- Replaced OAuth resource URI trailing-slash regex normalization in `src/engine/mcpOAuthServer.ts` with bounded input validation and iterative normalization.
- Added OAuth regression coverage for accepted canonical resource URIs with trailing slashes and rejection of oversized resource values in `src/game/mcpOAuthServer.test.ts`.
- Tightened the NVIDIA provider fallback test to compare parsed URL hostnames rather than searching for a hostname substring.

### Commits created

- `9f89e72a6fad79dcda8b6f2d10363ef2e5f9dfc5` — prompt-derived stable ID regex removal.
- `21a4b772c037ec6008f7a8a257fb50ceb89a39cc` — bounded OAuth resource normalization.
- `e4463bffced858fe9f17738901eea6dbff9624d4` — OAuth resource normalization regression tests.
- `f846fa0eda4a61168e647c62be021c1633344f4d` — URL-host assertion in provider fallback test.

### Verification state at log time

- PR #426 head: `f846fa0eda4a61168e647c62be021c1633344f4d`.
- Mergeability: GitHub reported mergeable, but merge state remained `unstable`; PR remains Draft.
- The preceding exact head `277a644419d717338de7a3506d18a7ead603f4cb` had Web Node 22/24/26 jobs pass, TypeScript lint/type-check, unit tests, production web build, failover smoke test, repository security scan and Dependency Review pass. The aggregate Web workflow still failed because its Java/Kotlin CodeQL tracing job failed while compiling Android sources; Android CI also failed. Those are Android-only gates and were not modified in this Web-only work.
- New workflow runs were queued/in progress for the subsequent commits. No passing result is claimed for `f846fa0eda4a61168e647c62be021c1633344f4d` until its exact-head checks complete.
- Cloud Run image build/smoke passed on the prior head, but production deployment was skipped due unavailable production configuration. This is not production deployment evidence.

### Open Web release blockers

- Issue #183 remains a security blocker: restored Web `package.json` still declares `@lmstudio/sdk@^2.1.0`, which resolves through the affected Zod 3 dependency path. PR #424 removes an orphaned lockfile from the earlier Android-only mainline; it does **not** remediate the dependency in the restored Web workspace. Do not force a Zod 4 override; prior runtime testing broke SDK compatibility. A complete replacement must preserve and test LM Studio discovery/load/unload, structured output, streaming/cancellation, tools, tokenization, embeddings and image/vision behavior.
- PR #426 still contains a large restored surface (390 changed files; 141,483 additions). Continue focused audits of web runtime, API authorization, tenant/project boundaries, quotas, provider limits, secrets, PWA/offline, asset lifecycle, accessibility and prompt-to-playable acceptance.
- The CodeQL test-fixture alert in `src/game/persistentDiagnostics.test.ts` points at an intentionally malicious URL used to verify redaction. Keep the regression fixture; verify the production sanitizer implementation rather than deleting the test.
- Keep PR #426 Draft and do not merge until exact-head Web checks, dependency remediation, independent review and production acceptance evidence are complete.

### Next actions

1. Inspect and remove the affected LM Studio SDK/Zod 3 dependency path through a capability-preserving, tested HTTP/WebSocket adapter migration or an officially patched compatible vendor SDK.
2. Run the full Web test/typecheck/build/security matrix on the latest head and inspect new CodeQL results.
3. Continue Web-specific authorization, runtime, deployment and end-to-end acceptance audits.
4. Update this ledger and the canonical roadmap after each verified work unit; do not repeat completed checks on unchanged commits.


## Repository-wide Zod removal — Web dependency remediation — 17 December 2026

**Owner decision:** Zod is prohibited in the repository. Remove direct and transitive Zod packages. If an SDK or LLM provider requires Zod and cannot be safely separated, remove that integration rather than retaining Zod. Android development remains out of scope for this Web Project workstream.

### Implemented on `feat/web-ecosystem-reintegration-2026-12`

- Removed `@lmstudio/sdk@^2.1.0` from root Web `package.json`.
- Removed the Web LM Studio provider from `aiProviderRegistry.ts` and its provider routing/SDK-specific attempt handling from `aiPromptRouter.ts`.
- Deleted Web-only `lmStudioAdapter.ts`, `lmStudioSdk.ts` and their SDK-dependent tests.
- Removed the retired LM Studio provider tests from the provider registry and prompt router test suites.
- Removed the deleted SDK test files from the root `npm test` script.
- Pruned the Bun lockfile records for `@lmstudio/sdk`, `@lmstudio/lms-isomorphic`, `zod`, `zod-to-json-schema` and the SDK-only `jsonschema` package.
- Replaced `docs/ai/LM_STUDIO_INTEGRATION.md` with an explicit retirement and verification contract. Android Kotlin integration was not changed.

### Commits

- `ab3bffcad8364207024bd9d848021eff9fbf007f` — remove LM Studio SDK path from prompt router.
- `7829c08c79e4d7f9c6d8199ec3381c431a6b0814` — unregister Web LM Studio provider.
- `cd39a3c457eef6a4d704599cf6645ab5a7f39808` — remove router SDK-specific test.
- `1194e9a7c82f3be711a1792df939b6cf6b2a3fc0` — remove provider registry SDK-specific test.
- `680f1535ec1e7756975b9e3c4615714a8847b908` — remove SDK from root Web package manifest and test command.
- `b0acdbd8c43d53daac2581d9684bdd72fd667ed0`, `ca668143088f1c6aa9a06d2c27c83a86d1bd2ba2`, `d1cb322959a5f9c509c94f4d24dde39244de20b4`, `766d23a17af5abe00ad3260d026e497ced5254c5` — delete Web SDK adapters and SDK-only tests.
- `aa051853ff9c13c9a68ad8e16ac8bffdd7898bf0` — prune Zod/LM Studio lockfile records.

### Verification and remaining gates

- Source-level searches in the edited provider registry/router and their focused tests show no remaining LM Studio SDK identifiers.
- The lockfile no longer contains Zod package records. The substring `zod` appears only inside unrelated package integrity hashes, not package names or dependency keys.
- A frozen-lockfile install, full tests, typecheck, production build, Dependency Review and CodeQL have **not yet been verified** on the exact resulting head. Do not claim Zod removal production-complete until those checks pass and the dependency graph is inspected from the installed tree.
- Security issue #183 remains open pending exact-head CI and dependency-graph evidence. Android Kotlin source and Gradle configuration remain unchanged.
- Remaining Web AI providers must retain their existing fallback, structured-output validation, timeout and bounded-response tests.

### Next actions

1. Audit all source and manifest references on the branch for Zod, `@lmstudio/sdk`, `zod-to-json-schema` and any remaining LM Studio Web route.
2. Verify the Bun lockfile with the repository's pinned Bun version using `bun ci`; regenerate the lockfile if Bun reports it stale.
3. Run Web CI and inspect every failed job on the exact resulting head; fix Web failures without expanding into Android development.
4. Close #183 only after installed dependency-tree evidence and exact-head security checks confirm the affected runtime is absent.


## Web production-hardening continuation — 17 December 2026

**Scope:** Web Project only. Android feature work remains outside this continuation; Android CI is recorded as a repository-level gate only.  
**Repository:** `bowoheru37-crypto/MungilEngine`  
**Branch:** `feat/web-ecosystem-reintegration-2026-12`  
**PR:** [#426](https://github.com/bowoheru37-crypto/MungilEngine/pull/426) — still Draft  
**Audited code head before this documentation update:** `ce632d4a5cc3d2247a1b776a16c7a3e0a103223e`  
**PR base:** `main` at `b3e1f8aac7ffb6eade9482e267432ba2581ae4c6`  
**Changed files at audit:** 394. GitHub reported the PR mergeable; this is not a merge or release approval.

### Work completed in this unit

- Removed the remaining Web LM Studio server adapter import, rate-limit store, CORS endpoint header, proxy routes and related request handling. The general prompt-director route now rejects unsupported custom endpoint overrides.
- Removed obsolete LM Studio HTTP integration coverage and replaced it with regression coverage for the retired route/endpoint contract.
- Extended `scripts/verify-no-zod.mjs` to reject stale LM Studio SDK/adapter import paths as well as prohibited Zod package/lock entries.
- Removed the remaining `GuideMcpPanel.tsx` WebSocket/HTTP SDK integration, provider state, cleanup lifecycle, model selector and UI panel. The normal Qolbu guide path and other providers remain the canonical path.
- Removed the retired LM Studio secret from the Cloud Run workflow, recovery documentation and `.env.example`.
- Changed the Cloud Run image to a multi-stage build: Bun 1.4.5 installs from the committed `bun.lock` with frozen resolution, builds the Web app, prunes dev dependencies, and copies the production dependency tree into the Node 24 runtime image.
- Removed `bun.lock` from `.dockerignore` and added it to both Cloud Run workflow path filters so lockfile changes trigger container smoke validation.
- Replaced substring-based URL checks in the diagnostics redaction test with an exact expected sanitized-output assertion to eliminate the CodeQL test-fixture alert without weakening coverage.
- Closed PR #424 as superseded. Its deletion of `bun.lock` was based on the Android-only mainline lacking `package.json`; the restored Web workspace now requires the lockfile for frozen CI and deterministic Docker builds. The audit history remains in this canonical continuation file.

### Relevant commits

- `c52cc3ae20f06c16a7bb6efe02e14b9e55e7b9c4` — remove retired Web LM Studio server routes/imports.
- `f27633b1ba07d6159b58c4242ac1bc4f3e530263` — replace retired route tests with endpoint rejection coverage.
- `086c603c94382c53e40b412494648dd62b004006` — block stale SDK/adapter imports in dependency policy.
- `857a10eb827b33740c37a376bc2175c843ff04cb` — assert retired proxy endpoints are absent.
- `f971fc033da222cca25f6b370e067b7120c9970e` — remove Guide MCP panel SDK bridge and UI.
- `66982253dfb0e18bf0a77a63a5be2110abb6d72d` — remove unused retired-panel icons.
- `f4b48919a75d6968f65f532a1f58a949337b53c5` — make Cloud Run Docker build use frozen Bun install and production-only runtime dependencies.
- `fbaadde430e2904c34733ada892cd74463800091` — include Bun lockfile in Docker context.
- `753246c552f984019a34943b454d53d7bd1402a8` — remove retired LM Studio Cloud Run secret.
- `784ada2a4470e84a8dcd987fa722adcc90d6dd75` — remove retired secret from deployment documentation.
- `8563c1511eaec770dc3697220f975b96c2cb0286` — remove retired LM Studio environment variables.
- `97837c965104cff02c848256f527a64adc4aa681` — run Cloud Run smoke when `bun.lock` changes.
- `ce632d4a5cc3d2247a1b776a16c7a3e0a103223e` — strengthen diagnostics redaction regression assertion.

### Verification ledger

- Earlier exact head `5a7fb9d8d8f9386a559079612c5ff148a7ca3f22`: Web Node 22/24/26 unit tests each reported 777 tests, 771 passed, 2 failed, 4 skipped. Root cause: stale server import of deleted `lmStudioAdapter.ts`, followed by HTTP integration import failure. These are now removed in later commits.
- Exact head `66982253dfb0e18bf0a77a63a5be2110abb6d72d`: Bun frozen-lockfile install and repository Zod-removal policy passed; first run after cleanup reached unit tests. A previous run at the same head had failed only the dependency policy because the Guide MCP panel still imported `lmStudioSdk`; that import/UI was removed afterward.
- Latest audited code head `ce632d4a5cc3d2247a1b776a16c7a3e0a103223e`: Web workflow run `49859861967` in progress; Node 22/24/26, configured CodeQL analyzers and security checks had not completed at poll time. Dependency Review passed. Android workflow `49859862018` was in progress; API token generator `49859862085` passed; Cloud Run container workflow `49859862204` was pending. No full green result is claimed for this exact head.
- Cloud Run Docker build has not yet been certified with the new multi-stage Bun/Node image; wait for run `49859862204` and its container health/frontend smoke steps.
- PR #426 remains Draft. Do not merge until exact-head Web tests, type-check, build, security/CodeQL, Dependency Review, Docker smoke, independent review and applicable repository-required gates pass.

### Open production blockers

- **#110:** production Redis secrets and multi-instance quota behavior, authenticated browser identity/CSRF, tenant/project ownership, WAF/DDoS, provider billing caps and actual live deployment remain unverified. Source CI is not production acceptance.
- **#183:** Web SDK/Zod dependency path is removed in PR #426; keep issue open until exact-head installed dependency and security evidence passes and the change reaches main. Android Kotlin provider is separate and was not modified here.
- **#382:** provider-neutral prompt generation, actual artifact-byte verification, bounded repair, golden evaluation and per-modality end-to-end acceptance remain incomplete.
- **#386:** durable task DAG, idempotent retry, cancellation, checkpoints/resume and evidence-based QA acceptance remain incomplete.
- **#328:** secure resumable remote transfers, atomic round trips, full format fidelity, offline conflict handling and platform file adapters remain incomplete.
- **#265:** API 21 vs current Android minSdk 24 contract discrepancy remains open and outside this Web workstream.
- **#425:** Android-only mainline scope reconciliation remains open until Web recovery and canonical architecture are accepted.

### Next actions

1. Poll workflow `49859861967` and `49859862204` on the exact code head; inspect every failed step/log rather than relying on aggregate state.
2. Fix only proven Web defects; preserve the Bun lockfile and no-Zod policy.
3. Review Cloud Run image size/runtime behavior and verify Node 24 starts `server.ts` with only production dependencies.
4. Continue focused audits of Web authorization, provider budgets, asset lifecycle, PWA/offline, accessibility, prompt-to-playable and production deployment.
5. Update this ledger and the canonical roadmap after each verified unit. Keep release status **HOLD** until live security/deployment and product acceptance evidence exists.


## Historical checkpoint consolidated from superseded PR #423 — 16 December 2026

This snapshot preserves the unique mainline checkpoint originally recorded by documentation-only PR #423. The bullets below describe the state at that time, not current release status.

- Mainline advanced to `45492fb63acfe915b620d2dff79f5ffe156b50e5` through PR #422, the LM Studio streaming UTF-8 response-budget correction. Its exact PR-head Node 22/24/26, Dependency Review, configured CodeQL language scans, Android JVM/build, instrumentation and API 21 compatibility checks passed before squash merge.
- PR #422 verified streamed response size using UTF-8 bytes and cancelled oversized responses before waiting for the final SDK result. It did not remediate the LM Studio SDK Zod 3 advisory tracked in #183.
- PR #421 latest reviewed head was `09a36d8494f5d75fc921c48090228f62346a752c`. It corrected duplicate retries to return a Redis-replayed canonical snapshot, recognized an exact historical duplicate even when later events were already committed, and added a two-page Redis stream replay regression. Real Upstash timeout/concurrency fault tests and distributed orchestration remained outstanding.
- PR #423 was the documentation continuation for this checkpoint. Its unique history is now consolidated here; PR #423 is closed as superseded. No code changes from that stale branch were merged.
- Post-merge checks for main `45492fb...` were still running at this checkpoint. Cloud Run backup deployment was skipped due missing production deployment configuration. A mainline `submit-gradle` dependency-submission job first failed to resolve the Kotlin Compose plugin marker from configured repositories; a failed-job retry was queued. This historical failure was not a required PR merge check.
- The open product/security issue set was 12 at that time: #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382 and #386. No issue was closed by PR #422 or by that checkpoint.
- Release remained **HOLD**. In particular, there was no production backend identity/tenant security, affected Zod dependency removal, full multi-agent crash recovery, complete cross-platform asset I/O, full Mungil backend parity or production deployment certification.

## Latest Web continuation checkpoint — 17 December 2026

- Verified code head: `1ab72f6412e516a7a858fe86fb7a215959f6b01d`. Subsequent commit `3beb9e19ee9e1ffc0d74a0cb908d5e31065ecf23` only clarifies exact-origin CORS comments; documentation head later advanced to `4ea5a7c003ebb3547495e21dcd35159fcdaacf3b`. A fresh exact-current-head run is still required after those follow-ups.
- Web Node 22/24/26 each passed 822 of 826 tests, 0 failed, 4 skipped. API-token suite passed 2/2. Dependency policy inspected 665 installed package manifests per matrix and found no prohibited Zod/LM Studio packages or imports. Authenticated Vercel-outage → Cloud Run backup → primary recovery smoke passed.
- CodeQL JavaScript/TypeScript passed and reported two CORS credential findings at the exact-origin reflection points. The code rejects origins outside exact configured allowlists and never combines wildcard origins with credentials; these are documented allowlist-related analyzer findings, not claimed as zero findings. CodeQL C/C++, Python and Actions passed. CodeQL Java/Kotlin failed while building Android sources, including unresolved Android symbols; this is outside the Web-only workstream.
- Cloud Run production image build and smoke passed. Actual deployment was skipped because production deployment configuration/secrets are absent; no live deployment is certified.
- Android CI's JVM lane failed because `app/google-services.json` is absent; emulator instrumentation also failed during the separate Android lane. Android source was not modified.
- Security changes now cover OAuth-session or server-bearer authentication (Origin/Referer/Fetch Metadata are not authentication), trusted-Origin checks for cookie-authenticated mutations, per-subject generation and procedural image ownership, owner-scoped video HMAC references, and server-token-only diagnostics read/clear. Regression coverage exercises missing/untrusted Origin, token-only requests, cross-user generation/image access, and wrong-owner video signatures.
- Remaining blockers: OAuth and legacy MCP state are process-local Maps; generation and image session stores are process-local Maps; tenant/project and remaining MCP resource ownership require a complete route-by-route audit; production identity/secrets, cross-instance quotas, provider spend caps and authenticated live deployment smoke remain unverified.
- Open PR inventory at this checkpoint: #426 is the active Web recovery PR and remains Draft; #330 is divergent and must not be bulk-merged; #423 has been closed after its unique historical checkpoint was consolidated. There are 13 open issues; close none without acceptance evidence.

**Disposition: HOLD.** Do not merge #426 or claim production readiness until exact-current-head Web/CodeQL/Dependency Review gates pass, durable shared state and remaining authorization acceptance are complete, and live deployment smoke evidence exists.
