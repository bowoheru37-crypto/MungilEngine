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


---

## Live continuation audit — 17 December 2026 (Asia/Jakarta)

This addendum supersedes earlier live-status snapshots above. Historical records remain intact for traceability. Evidence was re-read from GitHub at the time of this audit; all CI statements are tied to the exact SHA stated.

### Current mainline and platform scope

- Canonical repository: `bowoheru37-crypto/MungilEngine`; default branch: `main`.
- Main HEAD: `45f43b21d42db05e61ce542c51f5d355740a047f` (documentation-only follow-up after Web reintegration).
- Web source restoration is already present on main through `ff1adf63f774a6879843a2bc1dc6eb17fb2d1cd2` (16 Dec: `restore(web): reintegrate Web Studio core and runtime`). Main contains `package.json`, `bun.lock`, `src/`, `api/`, `server.ts`, `Dockerfile`, `index.html` and Web assets alongside Android sources. The earlier Android-only transition was not reverted; Web and Android remain separate platform workstreams.
- Web CI run 49886096590 on main SHA `45f43b21d42db05e61ce542c51f5d355740a047f` completed successfully. It validates the configured Web/TypeScript pipeline only. Android CI is path-filtered and was not triggered by this documentation-only/Web-only push; do not infer a fresh Android pass from this run.
- PR #426 remains Draft and is now based on stale main `0514bf51cd74b6bfbe0905f85302c756776d39ce`; its branch head `6d53ee59986c4c04fe4079db594d77c0d0f7eb22` is diverged from current main (main is 4 commits ahead and 107 commits beyond the PR head by GitHub compare semantics). Its exact-head checks include Web 22/24/26 and Dependency Review success, but Android JVM, GLES3 instrumentation and Java/Kotlin CodeQL failed; API 21 and deployment jobs were skipped. The mainline restoration commit is the canonical Web recovery path; do not merge the stale 400-file PR wholesale. Reconcile any unique documentation or source delta before deciding whether to close it as superseded.
- PR #330 remains Draft and divergent. Its historical check run on `21c640b520f8dad4110e624678a025805a27dcb8` is stale; Android API 21 was cancelled and deployment skipped. Do not bulk-merge this integration workspace. Extract only unique, non-duplicated, tested deltas from latest main.

### Live open work inventory

Open PRs at audit time: #330 and #426. Open issues returned by the repository query: #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #386 and #425.

- **#110 — production security blocker:** Origin/Referer validation is not identity. Production acceptance still requires signed user/session identity, CSRF protection, tenant/project authorization, live multi-instance Redis proof, edge WAF/bot controls, provider billing caps, production secrets/TLS and authenticated/anonymous/cross-tenant smoke tests. No deployment or secret configuration is inferred from source CI.
- **#183 — dependency/LM Studio parity:** Web main no longer contains the LM Studio SDK adapter or Zod dependency; `verify:no-zod` is part of Web CI and the latest main Web matrix passed. This does not complete the issue: the REST replacement and feature capability matrix (model lifecycle, structured output, streaming/cancellation, tools, embeddings, vision; standalone tokenization explicitly unsupported) still require implementation/tests and live-version verification. Android's separate Kotlin LM Studio provider remains a separate platform concern. Keep open.
- **#265 — Android API contract:** `app/build.gradle.kts` currently sets `minSdk = 24`, while the documented product requirement is Android API 21+. This mismatch is unresolved. Do not lower minSdk until the complete dependency/manifest/API 21 emulator matrix passes.
- **#425 — platform reconciliation:** Web restoration is now present on main; finish capability inventory, docs alignment, platform ownership and exact-head acceptance. The issue remains open until the inventory and tests are complete.
- **#113/#114/#121:** canonical engine contracts, typed Mungil language/IR and MCP protocol conformance remain open; preserve existing subsystem owners and compatibility versions.
- **#328/#134:** cross-platform asset I/O and safe import adapters remain incomplete; do not claim full FBX/KTX2/native/remote transfer parity.
- **#382/#386:** prompt-to-playable end-to-end acceptance and evidence-driven resumable multi-agent generation remain open; provider contracts or deterministic local fallbacks alone do not prove production artifact completion.
- **#106/#353:** quality governance and Android toolchain coordination remain open.

### Verified configuration mismatches and release disposition

- README describes Android target API 21+, but Gradle currently builds with minSdk 24. This is a real source-of-truth mismatch, not a verified API 21 release.
- README's platform feature list is a product description, not a substitute for per-feature tests or physical-device acceptance. Itel A70 sustained 60 FPS, heap/GC pause, thermal behavior and long-session stability remain unverified until measured on hardware.
- Canonical Vercel production deployment is not certified by GitHub CI; prior deployment quota and configuration limitations remain distinct from source checks. Cloud Run image build/smoke is not an actual deployment.
- Release disposition remains **HOLD**. No ruleset, branch protection, secret, production environment, or Android minSdk change was made in this audit.

### Next execution order

1. Keep main protected; use focused branches and PRs only.
2. Resolve #110 identity/tenant boundary and production Redis/edge/billing evidence before public production exposure.
3. Complete #183 dependency-free REST parity or explicitly document each unsupported capability with tests; do not restore the vulnerable SDK or force an incompatible Zod override.
4. Reconcile #265 API 21 requirement against Android dependencies and run API 21 emulator tests before changing minSdk.
5. Reconcile PR #426 against the already-restored mainline and retire duplicates; inspect PR #330 file-by-file and extract only genuinely missing owners.
6. Update roadmap, architecture, feature matrix and continuation evidence from exact current SHAs; then proceed with contracts/language/MCP, asset I/O and generator acceptance.
7. Measure physical low-end Android performance and run production-authenticated end-to-end tests before any release claim.


---

## Live continuation audit — 17 December 2026, afternoon (Asia/Jakarta)

**Evidence checkpoint:** canonical `main` = `45f43b21d42db05e61ce542c51f5d355740a047f`. The preceding dated sections are preserved as historical snapshots. This section supersedes their PR counts, mainline scope statements and stale API-21 descriptions where they conflict with the current source.

### 1. Canonical repository and product scope

- The current `main` tree contains both Android and Web surfaces: Android Gradle/app sources and the root Web `package.json`, `src/`, `server.ts`, `api/`, Vite configuration and Web assets are present. The Web continuation is not currently absent from main.
- Current main Web CI run **49886096590** completed successfully on exact SHA `45f43b21d42db05e61ce542c51f5d355740a047f`. This is source CI only; it does not certify live production deployment, Android build/API compatibility, physical devices or end-to-end generation.
- The product scope recorded in issue #425 is Web Project completion/hardening as the active workstream; Android is a separate workstream. Keep the platform hosts separate and share only tested versioned contracts. Do not reset main or bulk-restore a historical tree.
- Correction: the prior live banner's wording that Web restoration was still pending through #426 is stale. Main already contains the Web files. PR #426 is a stale-base recovery proposal whose unique delta must be compared with current main; it is not the canonical proof that Web exists on main.

### 2. Current open pull requests

Exactly **3 open PRs** were returned by the live repository search at this checkpoint:

| PR | State | Exact head | Current evidence and disposition |
|---:|---|---|---|
| #429 — documentation refresh | Ready for review; not merged | `bb162555ef2d4c5b133ba5f0df9b18b162b60409` before this update | Web CI run 49946994526 passed (8 jobs); Gradle Automatic Dependency Submission run 49946984778 passed. This continuation adds further documentation commits; rerun exact-head CI before merge. |
| #330 — ecosystem / zero-GC integration workspace | Draft; not mergeable | `ab0ad313377ebc1fcd6faab2cda858253d92dd6a` | Exact-head Web, Android and Cloud Run image workflows reported success (runs 48792652684, 48792652693, 48792652740). API 21 job passes on the branch, but the branch removes Firebase Android dependencies/source and is not feature-equivalent to main. Keep Draft; do not bulk-merge. |
| #426 — Web Studio recovery | Draft; not mergeable | `6d53ee59986c4c04fe4079db594d77c0d0f7eb22` | Exact-head Web workflow 49875534277 and Android workflow 49875534118 failed; Cloud Run image workflow 49875534242 succeeded. Earlier logs show missing `app/google-services.json` blocks Android JVM/instrumentation, Java/Kotlin CodeQL sees unresolved Android symbols, and API 21 job is skipped. The branch is stale/diverged and duplicates Web files now present on main. Reconcile unique changes; do not merge wholesale. |

PR #429 is the only documentation-focused candidate in this inventory. Its current head before the present commits was not merged; a green result on an earlier SHA must not be reused as evidence for the new head.

### 3. Current open issues

Live search returned **13 open issues**. The list below is the active work inventory, not a claim that each issue has identical priority:

| Issue | Workstream | Current disposition / next acceptance |
|---:|---|---|
| #106 | Quality governance | Umbrella; maintain evidence-based gates, physical-device scorecards, lifecycle/soak and supported-platform matrix. No absolute zero-defect claims. |
| #110 | Production security | Release blocker. Shared Redis primitives exist, but production secrets/live multi-instance behavior, identity/session + CSRF, tenant/project authorization, edge WAF/bot protection, provider billing caps and authenticated production smoke remain unverified. OAuth state/code/token/session/revocation/key data in `mcpOAuthServer.ts` remains process-local; the run journal is not an OAuth store. |
| #113 | Canonical engine contracts | Partial; one versioned owner per domain and golden TS/Kotlin/C99/WASM fixtures remain required. |
| #114 | Typed Mungil language | Partial; complete type/aggregate semantics, deterministic lowering, cross-backend parity, fuzz/property tests and compatibility fixtures remain. |
| #121 | MCP transport | Modern stateless JSON POST and legacy handshake exist; full Streamable HTTP GET/SSE, resumability, cancellation, task lifecycle and interoperability remain. |
| #134 | Cross-engine import adapters | Read-only bounded metadata/optical-media inspection exists; full mapping, round-trip and loss/capability reporting remain. |
| #183 | LM Studio / Zod security | Web SDK/Zod dependency path is absent from current Web manifest/lock and guarded by `verify:no-zod`; Android Kotlin HTTP provider is separate. This is not Web REST parity. Keep open until Android integration and Web capability decision are accepted. |
| #265 | Mungil standard library + Android API 21 | API 21 is the product target; current main `app/build.gradle.kts` declares `minSdk = 24`. Firebase App Check 20.0.0 raises min SDK to API 24. PR #330's API 21 pass excludes Firebase Android integration and cannot establish current-main parity. Dependency/API audit and an architecture preserving feature behavior are required. |
| #328 | Unified asset I/O | Partial; finish package lifecycle, remote/resumable transfer, offline conflicts, format adapters and native/physical-device validation using existing asset owners. |
| #353 | Android toolchain | Blocked on a supported Compose/API/AGP/Gradle/Kotlin/CodeQL combination; do not bypass AAR metadata or disable CodeQL. |
| #382 | Prompt generator | Partial; modality-specific provider execution, downloaded-byte validation, semantic decoding, bounded repair, golden evaluation and playable end-to-end acceptance remain. |
| #386 | Multi-agent orchestration | Partial; current in-memory stages/order are not durable resumable production orchestration. Add durable checkpoints, cancellation, bounded retries, approvals and replay/fault-injection evidence through canonical owners. |
| #425 | Product scope / mainline reconciliation | Scope decision recorded: Web Project is active; Android separate. Main now contains Web and Android trees. Reconcile old issue text/PR #426 against current main and keep release HOLD pending Web/security/platform acceptance. |

### 4. Android API 21 — corrected evidence

- Current main `45f43b21d42db05e61ce542c51f5d355740a047f` still sets `minSdk = 24`; API 21 remains an unmet product requirement.
- Current main uses Firebase BoM 35.3.0, Firebase AI Logic and App Check Debug/reCAPTCHA. Firebase Android release notes state App Check 20.0.0 raised its minimum SDK to API 24.
- PR #330's `minSdk = 21` and passing API 21 workflow belong to a reduced Android tree without the Firebase Android integration. The result cannot be generalized to main's feature set.
- Do not lower `minSdk`, remove Firebase capabilities or assert API 21 readiness until resolved AAR manifest/dependency requirements, Android API usage and a feature-preserving module/adapter design are validated on API 21.
- Physical Itel A70 60 FPS, thermal, battery, memory and long-session claims remain unverified without device measurements. The numeric targets in proposal text are targets, not test results.

### 5. Security, dependency and repository controls

- #110 remains the release blocker. The code-level Upstash store does not prove production configuration or live cross-instance behavior. OAuth transactional state remains in process memory and must be made durable/atomic or explicitly fail closed.
- #183's previous issue text describing the Web SDK/Zod 3 dependency as still present on main is stale. Current Web package/lock and CI policy remove that path; the Web adapter itself is retired, not replaced with feature parity. Android Kotlin HTTP is a separate implementation.
- The repository ruleset **Mungil** is active for `refs/heads/~DEFAULT_BRANCH`. It requires PR workflow contexts (Web 22/24/26, Android, GLES3 instrumentation, API21, Dependency Review) and code scanning/quality rules. Its pull-request approval count is 0 and strict status-check policy is false. No ruleset settings were changed in this continuation.
- Do not interpret a successful container/image smoke workflow as a live production deployment. Do not add placeholder Firebase credentials or production secrets.

### 6. Dependency-ordered execution plan

1. **P0 security:** resolve OAuth durable transactional storage design and production identity/tenant/CSRF contract; separately verify configured shared Redis, edge controls and spend limits.
2. **P0 docs/reconciliation:** merge this documentation update only after exact-head CI/review; correct stale PR/issue descriptions without deleting historical evidence.
3. **P1 Web Project:** compare PR #426 against current main; retain only genuinely missing, narrowly testable changes. Run Web Node 22/24/26, typecheck, build, security, dependency and browser/runtime acceptance on exact SHA.
4. **P1 Android API 21:** dependency/AAR manifest and API-call audit; design optional capability separation or supported adapter; test the complete feature set on API 21 before changing minSdk.
5. **P2 language/contracts/math:** continue #113/#114/#265 through existing canonical Typed IR, verifier, MBIN2, WASM and C99 owners. Preserve MBIN2 v2 and existing ABI fixtures.
6. **P2 assets/MCP:** complete #121/#134/#328 with bounded parsers, explicit capability/loss reporting, atomic staging and official transport fixtures.
7. **P3 generation/orchestration:** complete #382/#386 with real provider artifacts, semantic validation, deterministic replay, cancellation and durable checkpoints; no parallel planner, registry, compiler or runtime owner.
8. **P4 quality/release:** physical low-end device profiling, accessibility/layout overlap tests, lifecycle/soak, backup/restore, deployment smoke and release evidence. Release remains **HOLD**.

### 7. Documentation and audit ownership

- `docs/ROADMAP_AND_STATUS.md`: canonical live status, PR/issue inventory and release disposition.
- `docs/MASTER_PRODUCT_ROADMAP.md`: product direction, architecture constraints and dependency-ordered roadmap; dated sections are historical unless explicitly marked live.
- This continuation audit: dated evidence, exact SHAs/runs, corrections and decisions.
- `docs/CONTINUATION_LEDGER_2026-12-16.md`: concise no-repeat checkpoint referenced by issue #425.
- `docs/ai/LM_STUDIO_INTEGRATION.md`: exact Web/Android LM Studio capability boundary.
- Runtime diagnostics NDJSON is operational telemetry, not a development history ledger.

### 8. Audit integrity and explicit non-actions

No source/runtime code was changed by this documentation continuation. No PR was merged or closed; no issue was closed; no branch was deleted; no secret, deployment, production setting, minSdk or ruleset was changed. All workflow claims are scoped to the recorded exact SHA/run. Re-query the updated PR #429 head before readiness or merge decisions.


---

## Post-merge correction — 17 December 2026, 08:22 Asia/Jakarta

This section supersedes earlier live-status statements in this file that describe PR #429 as open or identify the pre-merge main SHA as current. Earlier dated audit text is retained as historical evidence.

- Canonical `main` now points to `ed5765e8b39ce8bc905081f1a363b6dcde8f12f3`, the verified squash-merge commit for PR #429.
- PR #429 is **merged**: https://github.com/bowoheru37-crypto/MungilEngine/pull/429
- Merged PR head: `7e4444944b3accce23e162ca5ec7c3394a17e273`.
- Exact-head workflow run [49949162700](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/49949162700) completed successfully. Web Node 22/24/26, unit/token tests, type-check, Firestore rules lint, production Web build, failover smoke, repository policy scan, static analysis, CodeQL (JavaScript/TypeScript, C/C++, Actions, Python) and Dependency Review passed.
- GitHub did not return a separate push-triggered workflow run for the squash-merge SHA at this checkpoint. Do not describe this as an independent post-merge CI run; the PR checks ran against the exact merged content SHA.
- Current open PRs are #330 and #426 (both Draft/non-mergeable). PR #330 remains a divergent integration workspace; PR #426 remains stale-base and must not be bulk-merged.
- The 13 open issues remain #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #386 and #425.
- #110 remains a production release blocker. `mcpOAuthServer.ts` uses a process-local global Map store for OAuth state, clients, authorization codes, refresh tokens, sessions, revocations and signing keys. The existing Redis Streams run journal is not a substitute for transactional OAuth state storage.
- Main still has Android `minSdk = 24`; API 21 remains an unmet product requirement while preserving Firebase capabilities.
- No source/runtime code, secrets, production configuration, deployment, ruleset, minSdk or branch cleanup changed in the PR #429 merge.


---

## Live continuation audit — 17 December 2026, 14:51 Asia/Jakarta

### Repository and CI checkpoint

- Canonical repository: `bowoheru37-crypto/MungilEngine`; default branch: `main`.
- Latest main SHA: `a92aad273f32c08f8805a07de344f0ea5aabc60d`.
- Main Web & TypeScript CI run [49952556542](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/49952556542): **success** on the exact SHA.
- Gradle Automatic Dependency Submission run [49952555409](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/49952555409): **success** on the exact SHA.
- Pages build/deployment run [49952555678](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/49952555678): **success** on the exact SHA. This is Pages workflow evidence, not proof that the application backend or production secrets are correctly deployed.

### Current PR and issue inventory

- Open PRs: #330 (`integration/unified-engine-ecosystem-2026-12`) and #426 (`feat/web-ecosystem-reintegration-2026-12`). Both remain Draft/non-mergeable. #330 is a divergent integration workspace; #426 is a stale-base recovery proposal. Do not merge either wholesale.
- Open issues: #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #386 and #425 (13 total).

### Verified corrections and blockers

- **#183 correction:** current main `package.json` includes `verify:no-zod`; `scripts/verify-no-zod.mjs` explicitly rejects `zod`, `zod-to-json-schema`, `@lmstudio/sdk`, `@lmstudio/lms-isomorphic`, and corresponding imports. The prior Web LM Studio adapter files are absent from main. The former Web SDK/Zod dependency path is therefore removed and guarded; this does not mean REST/SSE feature parity exists. Keep #183 open until the capability decision, implementation/tests, and separate Android provider acceptance are complete.
- **#265:** direct inspection of `app/build.gradle.kts` confirms `minSdk = 24`, `compileSdk = 36`. API 21 remains a product requirement but is not currently met. Do not lower minSdk or remove Firebase/App Check behavior without a feature-preserving dependency and device/emulator validation.
- **#110:** retain production HOLD. OAuth state, client, authorization-code, refresh-token, session, revocation and signing-key persistence is documented as process-local. Production identity, tenant/project authorization, cookie CSRF, durable shared OAuth storage, multi-instance Redis, edge protections, provider billing caps and authenticated production smoke remain unverified. Do not treat the run journal as OAuth storage.
- **Scope:** Web Project remains the active workstream; Android remains separate. Both source trees stay on main; share only versioned contracts with cross-target tests.

### Work performed in this checkpoint

- Rechecked repository metadata, current main commit, open PRs, open issues, recent main workflow runs, package dependency policy, Android Gradle target and continuation documents.
- Updated `docs/ROADMAP_AND_STATUS.md`, `docs/CONTINUATION_LEDGER_2026-12-16.md` and this audit with the exact current SHA, run IDs, PR/issue inventory and corrected #183 dependency status.
- No runtime source code, secrets, deployment configuration, Vercel settings, minSdk, branch protection/rulesets, branch deletion, PR merge/closure, or issue closure was changed.

### Next execution order

1. P0: implement/review durable transactional OAuth storage with atomic one-time code/refresh consumption, revocation and key rotation; audit all private resource ownership and cookie CSRF, then add multi-instance/fault-injection tests.
2. Reconcile #426 against current main and extract only genuinely missing, independently tested Web changes; keep #330 as integration-only and extract only unique deltas.
3. Resolve #265 API 21 compatibility without silently removing Firebase/App Check capabilities.
4. Complete #183 provider capability decision and REST/SSE parity tests; do not restore the vulnerable SDK.
5. Continue contracts/language/MCP, cross-platform asset I/O, Android toolchain coordination and prompt-to-playable acceptance in dependency order.

**Release disposition: HOLD.** Passing source CI does not establish production deployment, durable OAuth, Android API 21, physical-device performance, or full generator acceptance.


---

## Continuation closeout and focused asset hardening — 17 December 2026, 15:00 Asia/Jakarta

### Verified repository state

- Source checkpoint before this documentation-only refresh: `9ad93fdfa93c848c2cebdb9c765fefecbe5c884d`.
- Web & TypeScript CI run [50004749842](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/50004749842) passed all eight jobs: Node 22/24/26, CodeQL Actions, JavaScript/TypeScript, C/C++, Python, and Dependency Review.
- Open PRs are #330 and #431. Open issues are #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382 and #386.

### Reconciliation decisions

- PR #426 was closed as **superseded, not merged**. Complete Git tree comparison found no unique Web application/runtime source on its branch that was absent from canonical main. The residual differences are docs, workflow/configuration changes and research artifacts. The branch remains available; no branch deletion or force update occurred.
- The PR's CodeQL change that excludes `:app:processDebugGoogleServices` was deliberately not adopted as a way to bypass missing Firebase configuration.
- Issue #425 was closed as **completed** because the Web-active/Android-separate scope decision is documented, both platform trees are present on main, and Web source CI is green. Distinct API21, security, provider and generator work remains open in #110, #183, #265, #382 and #386.

### New focused implementation — PR #431

PR [#431](https://github.com/bowoheru37-crypto/MungilEngine/pull/431) ports the remaining canonical Asset Registry path-hardening gap as a small, separately testable change:
- NFC path normalization and case-insensitive collision keys at the IndexedDB write boundary.
- Cross-platform filename restrictions for C0/C1 controls, reserved Windows device names, whitespace-padded segments and trailing dot/space.
- Duplicate detection within save batches and collision detection against existing stored paths.
- An optional atomic `collisionPolicy: 'reject'` mode; default `replace` preserves existing upsert behavior.
- Regression tests cover normalized duplicate inputs, portable path constraints, atomic reject behavior and existing Unicode/case aliases.

Only `src/engine/runtime/assetRegistry.ts` and `src/game/assetRegistry.test.ts` are changed. This extends the existing registry owner and does not introduce a parallel registry or staging pipeline.

Exact-head commit: `85a1a342ec3ccc18cb441878040f0c0c57c3c89d`.
At the latest inspection:
- Dependency Review: **success**.
- Web/TypeScript CI, CodeQL languages, Cloud Run image build/smoke and Gradle dependency submission: **in progress**.
- IndexedDB integration tests are conditionally skipped when the environment does not provide IndexedDB; pure path normalization and input-validation tests are not skipped.

Do not merge #431 until all required exact-head checks finish successfully and the changed-file review remains limited to the intended registry/test scope.

### Remaining priority order

1. #110 production security/OAuth durability and tenant authorization (release blocker).
2. #265 Android API21 compatibility and #353 Android/Kotlin toolchain (separate platform workstream).
3. #183 provider capability decision and tested replacement/retirement boundaries.
4. #328 remaining full asset I/O acceptance beyond this focused registry slice.
5. #113/#114/#121 canonical contracts, Mungil Language and MCP protocol acceptance.
6. #382/#386 prompt-to-playable generation reliability; #106 quality governance.

**Release disposition remains HOLD.** No production secrets, Vercel configuration, minSdk, branch-protection rules or deployment settings were changed.


---

## PR #431/#432 merge closeout — 17 December 2026, 15:20 Asia/Jakarta

### PR #432 — required Android status contexts

PR #432 merged as 0b8dcd7370b5d7055fdbfb2eff5a78b3dd542588.

- Removed top-level Android workflow path filters so the ruleset-required android, android-instrumentation and android-api21-compatibility contexts are always reported.
- Added a path-scope job that compares exact base/head commits and runs the existing full Android checks when app, Gradle, buildSrc, portable-core, canonical contracts or Android scripts change.
- The classifier fails safe: if it cannot compare base/head, it runs Android checks.
- The classifier validated Android/Gradle/shared-contract fixture paths as true and Web/docs/workflow-only paths as false.
- Exact PR-head CI run 50006732278 passed Web/Node 22/24/26, CodeQL Actions/JS-TS/C-C++/Python and Dependency Review. Android workflow run 50006732318 passed, with the three Android jobs explicitly skipped. Gradle submission 50006701354 passed.
- No branch rules, required check names, Android commands, Firebase requirements, SDK levels or API 21 commands were weakened.

### PR #431 — Asset Registry path and import conflict hardening

PR #431 merged as 9f59650f006ba788931b19183e1e3430a1483e52; exact PR head was 00938604f2832ee865e6855ea84d2c5beb2d3b77.

Three existing owners were extended:
- src/engine/runtime/assetRegistry.ts: Unicode NFC path normalization, C0/C1 control rejection, Windows reserved device-name and trailing-dot/space rejection, case/Unicode collision keys, batch duplicate checks and existing-record collision checks.
- src/game/assetRegistry.test.ts: pure regression coverage for path/collision validation and conditional IndexedDB integration cases.
- src/components/AssetWorkshopPanel.tsx: overwrite maps to registry replace; skip/keep_both map to reject, preventing a late collision between staging preflight and persistence from silently replacing another tab's asset.

Exact PR-head checks:
- Web/TypeScript CI run 50007225515: Node 22/24/26, unit tests, token tests, type-check, Firestore rules lint, production build, failover smoke, repository security policy scan, static analysis, CodeQL JS/TS/C-C++/Actions/Python and Dependency Review passed.
- Android scope run 50007225465: scope classifier passed and all three Android jobs were explicitly skipped because this PR changed only Web/Asset code.
- Gradle dependency submission 50007214039 passed.
- Cloud Run image build/smoke run 50007225458 passed. Actual backup deployment was skipped because production deployment configuration was unavailable; do not claim a live deploy.

**Test limitation:** Node CI does not expose IndexedDB, so IndexedDB persistence-specific tests (including transactional rollback) are marked skipped. Pure path normalization, Unicode/case collision and invalid-path tests passed. A browser-backed persistence test remains a follow-up validation item; it is not claimed as passed.

### Current repository checkpoint

- Canonical main: 9f59650f006ba788931b19183e1e3430a1483e52.
- Open PRs: #330 only; keep it as a divergent integration workspace, never bulk-merge.
- Open issues: #106, #110, #113, #114, #121, #134, #183, #265, #328, #353, #382, #386.
- Main post-merge workflow results on code checkpoint 9f59650f006ba788931b19183e1e3430a1483e52: Web 50007634199 passed all jobs; Android scope 50007634145 passed with Android-specific jobs explicitly skipped; Gradle submission 50007633211 passed; Cloud Run image smoke 50007634212 passed while actual backup deployment was skipped due missing production configuration; Pages deployment 50007632838 passed.
- Release remains HOLD due #110 production OAuth/identity/authorization and #265 API 21 incompatibility, among the other documented acceptance gaps.


---


## PR #330 tree reconciliation — 17 December 2026 (latest main comparison)

- Recompared complete, non-truncated Git trees by blob path and object SHA after PR #431/#432 integration.
- Main has 690 tracked blobs; integration branch has 669. There are 311 differing blob paths: 206 modified, 42 branch-only and 63 main-only.
- Branch-only code includes retired LM Studio SDK adapters/tests (must not restore due current no-Zod dependency policy), a second glTF package resolver, a separate zeroGc runtime, an Autonomous Game Factory implementation with overlapping prompt-playable owners, and legacy Android source/test copies.
- Main-only files include newer Firebase/App Check integration, MungilServerHub/current Android UI, SoA/prepared register VM owners, production run journal, archive export, prompt templates and the no-Zod policy guard.
- No additional branch-only code was identified as independently merge-ready in this pass. Keep PR #330 Draft; do not bulk-merge, wholesale-rebase or delete it. Extract only uniquely useful behavior after owner/dependency/API review and exact-head validation on a fresh branch from latest main.


---

# Development history update — 20 December 2026 (post-PR #524)

This checkpoint supplements the earlier audit history; it does not rewrite or reinterpret the historical CI records above.

## Merged milestones

- **PR #520:** deterministic Q8.8 3D geometry intrinsics (dot3q and dist3sq_q) were integrated through the existing Mungil Language type-checking, Typed IR, evaluator, constant-folding, MBIN2 lowering, WAT/WASM backend, C99 backend and MCP capability resource. No new opcode, bytecode version, ABI, dependency or parallel math runtime was introduced.
- **PR #521:** refreshed the live roadmap after #520 and documented the exact-head validation boundary.
- **PR #523:** added aggregate direct-file and ZIP intake budgets, preflighted file counts and expanded bytes before allocation/inflation, and applied conservative Android WebView limits. Existing Asset Registry, ZIP parser, glTF sidecar handling and atomic staging remain the owning implementation.
- **PR #524:** upgraded PNG intake from signature/header recognition to complete bounded chunk-stream validation, including IHDR, CRC-32, IDAT, PLTE, IEND, critical-chunk and trailing-data constraints. It reused the existing CRC implementation and added malformed-stream regression coverage.

## Open implementation work at this checkpoint

- **#522:** Android Firebase App Check/API 21 dependency correction remains Draft; fresh exact-head CI and live Firebase/App Check validation are still required.
- **#525:** Gradle dependency graph submission remains Draft; verify the resulting main-branch snapshot after its workflow executes.
- **#526:** offline Asset Workshop queue failure reporting remains Draft. It makes persistence failure visible and prevents silent eviction, but the queue is metadata-only and is not resumable asset-byte transfer.
- **#328:** cross-platform Asset I/O remains partial. Intake safety has advanced; authenticated resumable transfer, atomic project round trips, fidelity/loss reporting, offline conflict handling, native adapters, format-specific preview acceptance and device testing remain.
- **#353:** Android toolchain and CodeQL compatibility remains a prerequisite for a fully green Android validation matrix.
- **#113/#114/#121/#183:** canonical cross-target contracts, typed-language acceptance, complete MCP transport conformance and dependency-free LM Studio capability parity remain separate workstreams.

## Evidence and release policy

Exact-head workflow results apply only to the tested commit. Path-filtered Android skips are not Android passes; image build/smoke is not a live deployment; source CI is not physical-device or production certification. The GitHub issue #110 is currently closed, but the latest recorded execution notes still contain unresolved runtime acceptance items and inconclusive readiness probes. Keep production release classified as HOLD until a fresh authenticated, secret-safe runtime audit verifies identity, shared Redis/OAuth/Provider Vault durability, tenant/project authorization, CSRF/edge protections, billing controls and application readiness.

## Architectural constraints preserved

- Android product minimum remains API 21.
- MBIN2 remains v2 and WASM Host ABI remains v1.
- Existing registry, parser, runtime, compiler, VM and staging owners remain authoritative.
- No bulk merge of divergent #330 and no speculative new subsystem.
- No claims of complete asset interchange, full cross-target parity, sustained 60 FPS, universal zero-GC or production readiness without direct acceptance evidence.


## Merge update — PR #525 — 20 December 2026

PR #525 merged into main as `aa1d0b2fd3aa1c08a3fd0f436c9368ee7f53b3c2`.

- Added `.github/workflows/gradle-dependency-submission.yml` to resolve and submit the Android Gradle dependency graph on relevant main pushes, weekly and manual dispatch.
- Uses JDK 17, Gradle 9.9.3, `gradle/actions/dependency-submission@v6`, the basic cache provider and the narrowly scoped `contents: write` permission.
- Corrected the quality docs to reflect that Gradle Wrapper scripts/JAR are checked in and wrapper properties currently pin Gradle 9.3.1, while CI explicitly uses Gradle 9.9.3.
- The workflow's first main-push run was queued at this checkpoint. Do not claim the graph submission succeeded until that run completes successfully.
- This workflow exposes the current graph; it does not remediate the AGP/Bouncy Castle toolchain advisory under #353.



### PR #525 workflow verification — 20 December 2026

The first main-push Gradle Dependency Submission run, `50579334400`, completed successfully on merge commit `aa1d0b2fd3aa1c08a3fd0f436c9368ee7f53b3c2`. The dependency graph submission path is operational. This improves dependency visibility but does not remediate the AGP/Bouncy Castle advisory or the Gradle Wrapper 9.3.1 versus CI Gradle 9.9.3 version drift; issue #353 remains open.


## Pull-request reconciliation — 20 December 2026

- PR #513 was closed as superseded because its aggregate intake-budget implementation and tests are already included in merged PR #523. It must not be merged a second time.
- PR #525 merged as `aa1d0b2fd3aa1c08a3fd0f436c9368ee7f53b3c2`; first main-push Gradle dependency submission run `50579334400` succeeded.
- PR #526 was returned to Draft after exact-head Dependency Review failed on existing high-severity Bouncy Castle 1.79 advisories. Web Node 22/24 and Cloud Run image smoke passed; Android app jobs were path-skipped. Do not suppress advisories or merge until #353 remediation and fresh Dependency Review pass.
- PR #522 exact head `75c047eb8931aa608242dc69be70a4dca22ae70c`: Web CI passed; Android JVM/build and API 21 compatibility passed; GLES3 instrumentation remains in progress at this audit. Keep Draft pending instrumentation completion and the documented Play Integrity Google Play services policy / Firebase AI ThinkingLevel behavior review.
- PR #511 remains ready for review but not merge-approved: URL validation and redirect blocking do not prevent DNS rebinding to private IPs without deployment-level egress enforcement.
- PR #512 remains Draft because Android/Kotlin tests have not passed on the current dependency baseline. Re-run after #522 is accepted and merged.
- PR #509 remains Draft until its MIME-aware Android export changes are rebased onto the accepted Firebase dependency baseline and exact-head Android instrumentation/API 21 checks pass.
