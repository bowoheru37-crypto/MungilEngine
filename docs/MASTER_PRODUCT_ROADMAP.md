# MungilEngine Master Product & Engineering Roadmap

> **Ownership:** This document owns product direction, durable engineering work packages, priorities and dependency order. It is not a live PR/issue/CI dashboard. For current main SHA, active PRs/issues, exact-head checks, blockers and release disposition, use [Roadmap and Status](ROADMAP_AND_STATUS.md). Dated continuation audits are historical evidence only.
>
> **Change rule:** Keep acceptance criteria and architectural sequencing here; record implementation evidence and changing completion state in the canonical live status file or the corresponding GitHub issue/PR. Do not append another dated live-status snapshot to this roadmap.


> **Current architecture correction — 21 December 2026.** The dated implementation records below are historical planning evidence; use [Roadmap and Status](ROADMAP_AND_STATUS.md) for current repository state. The current Android app declares `minSdk = 21`; API 21 emulator acceptance is recorded, while physical Itel A70 performance/thermal/long-session results remain unverified. MCP OAuth now has an asynchronous `McpOAuthStore` contract, an Upstash Redis adapter, and a fail-closed production factory in `src/engine/mcpOAuthServer.ts`; this supersedes historical process-local-only descriptions. Production acceptance is still HOLD because live secret injection, two-instance Redis/revocation, tenant authorization, CSRF/edge controls, provider billing limits and authenticated production health are not fully verified. The production-run stack has a canonical reducer, an in-process bounded executor and a separate Upstash Redis Stream append/replay adapter; the adapter is **not yet wired into the executor/server run owner**, so distributed durable orchestration is not claimed. Preserve the existing compiler, task graph, journal, provider router and asset owners; do not merge stale branches wholesale.

> **Historical implementation snapshots:** Sections below retain prior planning/status snapshots for provenance. Their branch/PR counts, main SHAs, platform declarations and open/closed states must not be treated as current. The live status file and GitHub issues/PRs are authoritative.

---

## Product direction

MungilEngine should become a mobile-first, AI-assisted game creation and runtime platform. Its differentiators are:

1. Prompt-to-playable workflows with inspectable, reversible AI edits.
2. A deterministic engine core with explicit Web, Android and WASM adapters.
3. A professional but touch-friendly scene, asset and gameplay authoring workflow.
4. Resource-aware operation on entry-level Android devices.
5. An end-to-end build, test and publish pipeline.
6. Open, versioned contracts and a maintainable creator/plugin ecosystem.

Competitive references are capability benchmarks, not implementation mandates: Unity (production/editor ecosystem), Unreal Engine (3D tooling/rendering), Godot (small modular engine), GDevelop (accessible no-code creation), Roblox Studio (creator distribution), and PlayCanvas (browser-first 3D). Prefer small compatible capabilities over imitation or feature-count competition.

### Website application experience

The browser product should present one coherent creator journey, taking inspiration from the discover/create/play/library flow used by AI game-creation platforms such as InstaPlay. This is a product-flow reference only; MungilEngine must retain its own identity, code, assets, engine contracts and implementation.

| Product surface | Canonical implementation owner | Acceptance direction |
|---|---|---|
| Explore | Existing project/game catalog and discovery UI when available | Searchable, filterable game/project discovery backed by real records; never fabricate popularity, creator or play-count data. |
| Create | `src/components/UnifiedMediaStudio.tsx` and existing Prompt Director / GameSpec / production pipeline owners | Open directly on the game-concept prompt workflow; preserve the original brief, expose bounded generation progress and let users inspect or cancel work. |
| Play | `src/components/GameViewport.tsx` and `src/components/SandboxViewport.tsx` | Launch actual supported runtime output with clear compatibility and failure states. |
| Library | `src/components/LibraryDashboardPanel.tsx`, Asset Workshop and existing project/asset persistence owners | Show owner-scoped projects and assets, recoverable saves and honest sync state. |
| Publish | Existing production compiler, archive/build and backend owners | Publish only verified artifacts with authorization, provenance, versioning and rollback evidence. |
| Account | Existing Firebase identity, cloud-save and server authorization owners | Enforce authenticated ownership and tenant isolation; client navigation is never an authorization boundary. |

The first UI alignment step is deliberately narrow: label the existing primary workspaces `Play`, `Create` and `Library`, make `Create Game` the first tab in the existing media studio, and open that studio on its concept-to-playable workflow. This does not claim that a public Explore feed, creator profiles, public sharing, multiplayer, a marketplace or production publishing service already exists. Those surfaces require real data models, identity/authorization, moderation and operational acceptance before they are exposed as working product features.

For first-time browser visits, initialize the primary workspace to `Create` so the prompt-to-playable path is the product landing experience. Preserve explicit game-launch URLs (`?autostart=1`, `?mode=2d`, `?mode=3d`) as Play entry points; do not break existing deep links or embed/game launch behavior. This is a routing/default-state change, not a claim that a public Explore catalog is implemented. The default Create Game view should place the prompt and core game settings before secondary style-preview and provider-account controls; keep those controls available in the same studio without forcing them into the first viewport.

The product should remain mobile-first and progressive: the first screen must explain the creation task, the core prompt-to-playable path must remain usable on touch devices, and optional image/3D/video/provider tooling must not block the initial authoring experience. Keep heavy renderers and provider SDKs lazy-loaded, measure initial route transfer and interaction latency, and preserve the API 21 Android host compatibility boundary.

The Explore workspace may initially surface only verified built-in playable experiences. Each card must launch the corresponding existing runtime path; do not invent community creators, play counts, ratings, or public uploads. Community discovery and user-published games remain gated on a real catalog API, owner/public visibility rules, moderation, abuse controls and verified publication lifecycle. Support a stable `?view=explore` entry URL for direct links to this workspace, while keeping explicit Play launch parameters higher priority. The primary `My Games` navigation entry should open the existing owner-local project collection by default; assets, scene saves and developer tools remain secondary Library sections. Support `?view=my-games` for direct links to the project collection.

The first InstaPlay-style navigation slice is implemented on main: Explore, Create, Play, and My Games are distinct entry points; Explore launches two verified built-in experiences through their existing runtime owners; My Games opens the existing project collection. The private cloud foundation is now on main: PR #646 adds owner-only Firebase rules, PR #647 adds resumable content-addressed archive transport with revision checks, and PR #648 adds My Games backup/restore UI, project schema v7.2 gameplay slot bindings, atomic asset-binding restore, and local project-index persistence. The AssetRegistry remains a user-wide Vault; cloud archives include the full Vault while project documents record the assets bound to existing gameplay slots. Arbitrary scene-node/procedural asset references, conflict-resolution UX, production Firebase rules deployment, real-account cross-device recovery, and public catalog/publication remain acceptance-gated. No community creators, ratings, play counts or public uploads may be fabricated. See [Web Platform Reference Audit](WEB_PLATFORM_REFERENCE_AUDIT.md) and [Asset I/O Production Contract](ASSET_IO_PRODUCTION_CONTRACT.md) for reference, license and security boundaries.
The supported 2D/2.5D prompt-to-playable vertical slice now runs a deterministic 30-fixed-step gameplay smoke test after production compilation and world creation, before launch. It checks simulation progress, finite player/entity state, bounded runtime pools, movement/dash response and source-world immutability. This is simulation evidence only: generated/imported media bytes are explicitly not verified by this smoke test, and the separate 3D sandbox still does not execute arbitrary generated blueprint gameplay rules. The deterministic gameplay smoke-test gate is now merged on main through PR #652 (merge commit aee04dd4b586c34c4dea9cf066b93c70722754f0).
## Historical verified baseline — retained for provenance

- Repository: `bowoheru37-crypto/MungilEngine`; default branch `main`.
- Current main SHA: `6b62e1017c98c137aaec250b00299d47ae33532e`.
- Open implementation PRs: #164 (draft Base44 gateway), #175 (adaptive workspace), #178 (constructive drawing pipeline), #184 (procedural nature scene), and #190 (this roadmap refresh). PR #185, #187, #188 and #189 have merged. PR #186, #179 and #177 were superseded and closed.
- Active engineering issues: #106, #110, #113, #114, #121, #123, #134 and #183.
- Main protection currently reports `protected=false`; intentionally unchanged.
- Existing foundations include TS contracts v7.1.0, MNG1 v2, MBIN2 v2 verifier/bounded VM, typed `.mg` frontend/Typed IR/reference evaluator, C99 portable core, Emscripten adapter, Android GLES3 primitive renderer, bounded audio primitives, AI provider routing, AssetRegistry metadata cursor/on-demand reads and Android Runtime Diagnostics.
- Portable C99 is independently built and is not the Android app runtime. Android GLES3 is a bounded renderer slice, not full WebGL2/GLB/material parity.
- Server has body bounds, process-local rate/concurrency limits, request timeouts, secret isolation, security headers and proxy-aware client-IP derivation. PR #187 is merged and removes the gateway-token exemption from the server-managed AI spend ceiling. The ceiling is still process-local on main; shared Redis quota/spend controls are under PR #189. These controls do not constitute user identity, tenant authorization, WAF or deployed DDoS protection.
- The browser-facing Origin/Referer path is still not authenticated user identity. Existing HTTP tests explicitly encode this compatibility behavior.
- The canonical Web dependency graph is now reproducible from the committed Bun lockfile: current `package.json` and `bun.lock` are aligned, and the prohibited `@lmstudio/sdk`, `@lmstudio/lms-isomorphic`, `zod` and `zod-to-json-schema` package records/dependency edges are absent on main. `scripts/verify-no-zod.mjs` enforces this policy in Web CI. This removes the affected SDK dependency path; issue #183 remains open for dependency-free LM Studio capability parity and live acceptance, not for an installed Zod dependency.
- Physical low-end device performance, production API/provider smoke tests, multi-replica rate limiting and long-session soak remain unverified.

## Execution dependency graph

```text
P0-A deterministic dependencies + security boundary
  ├── P0-B backend identity / public-abuse policy + distributed quota/spend controls
  ├── P0-C reproducible installs + dependency advisory resolution
  └── P0-D exact-head CI and security/reliability acceptance
          ↓
P1-A canonical schema ownership + golden cross-target fixtures
          ↓
P1-B compiler frontend → typed AST/IR → verifier → assembler/lowering
          ↓
P1-C bytecode compatibility → single bounded VM ownership → runtime adapters
          ↓
P1-D Android/Web/WASM subsystem conformance and profiling
          ↓
P2-A scene/editor/asset authoring and AI agent transaction workflow
          ↓
P2-B deterministic playtest, build pipeline, publishing and creator ecosystem
```

Do not parallelize work across competing owners for the same contract, VM, asset registry or runtime state. Security and lockfile work can proceed independently; canonical schemas must precede new compiler/runtime surfaces; compiler/runtime conformance must precede broader AI-generated code claims.

## Priority work packages and acceptance criteria

### P0 — Security and backend protection

**Issues:** #110; coordinate with PR #164 without assuming its draft authentication contract is valid.

- [ ] Decide and document one supported trust model: authenticated browser session/JWT with CSRF protections, or deliberately public API with explicit anonymous quotas, edge bot/WAF controls, provider budget ceilings and abuse monitoring.
- [ ] Remove any security assumption that Origin/Referer is identity. CORS is a browser policy, not authentication.
- [ ] Apply per-user/project authorization to generation, image, cloud project and score resources.
- [ ] Add shared/distributed rate and concurrency budgets across serverless instances.
- [ ] Enforce per-provider, per-account and global spend ceilings; define fail-closed behavior when budget storage is unavailable.
- [ ] Verify upstream timeouts, cancellation, response-size caps, safe error mapping and resource cleanup for every provider path.
- [ ] Verify deployment TLS, trusted proxy configuration, secrets configuration, backup/cleartext Android policy, gateway access and alerting.
- [ ] Add integration tests for anonymous/authenticated/forged-origin requests, CSRF, cross-user/project access, quota exhaustion, concurrency across replicas, timeout/abort and provider failure.
- [ ] Keep Base44 service-role assumptions out of external server flows; prove the official client/token contract before enabling any gateway route.

**Acceptance:** no expensive provider route is reachable without the chosen explicit trust model; cross-user access tests deny; quotas are shared across instances; spend ceilings and failure modes are tested; secrets never enter client responses/logs. Production remains HOLD until deployment-level checks pass.

### P0 — Dependency reproducibility and supply-chain security

- [ ] Regenerate the package manager lockfile from the current `package.json` using the selected package manager and pinned toolchain.
- [ ] Choose one canonical install path for CI; use frozen/immutable lockfile install.
- [ ] Resolve the documented Workbox `glob` / `minimatch` advisory path with an upstream-compatible version range and committed lockfile; do not hide it with an unverified override.
- [ ] Run audit-enabled dependency checks, Dependency Review, license/provenance checks where supported, and verify transitive dependency resolution.
- [ ] Remove contradictory install instructions and ensure local/CI/Vercel use the same lock contract.

**Acceptance:** clean frozen install from a fresh checkout; manifest/lock consistency; no known unresolved release-blocking advisory in the resolved graph; all test/build/security jobs use the same dependency graph.

### P1 — Canonical contracts and cross-platform conformance

**Issue:** #113.

- [ ] Inventory all existing TS/C99/Kotlin/WASM schemas and identify one owner per domain.
- [ ] Define versioned canonical schemas for Project, GameSpec, Scene, Entity, Transform, Simulation, Asset, Audio, AI task, Save, diagnostics and runtime capabilities.
- [ ] Generate or validate adapters from canonical definitions; do not hand-maintain parallel field sets.
- [ ] Create golden valid/invalid fixtures and round-trip tests for TS ↔ C99 ↔ Kotlin ↔ WASM.
- [ ] Define explicit compatibility/migration rules; keep MNG1 and MBIN2 version handling stable.
- [ ] Add deterministic serialization, numeric range, unknown-field and malformed-input tests.

**Acceptance:** all targets pass the same fixture corpus; schema ownership is documented; backward compatibility and migration fixtures pass; no duplicate canonical state owner remains.

### P1 — Compiler, typed language, IR, assembler, bytecode and VM

**Issue:** #114.

Existing foundations (typed frontend, Typed IR, deterministic optimization, reference evaluator, MBIN2 v2 verifier and bounded VM) must be extended rather than duplicated.

- [ ] Audit source → tokens → AST → semantic analysis → typed IR → optimization → lowering/assembler → MBIN2 → verifier → VM execution.
- [ ] Specify language grammar, type rules, diagnostics and stable source spans.
- [ ] Add modules/imports, structs/enums and vector/engine types only after canonical contracts are stable.
- [ ] Define a versioned assembler/instruction specification and deterministic register allocation/lowering.
- [ ] Preserve MBIN2 v2 compatibility; introduce any format change only with explicit version bump and migration fixtures.
- [ ] Consolidate Kotlin execution behind one bounded VM implementation; retain compatibility adapters only where needed.
- [ ] Add property-based, differential, mutation and fuzz tests for lexer/parser/type checker/IR/verifier/assembler/VM.
- [ ] Add deterministic execution limits, instruction budgets, memory bounds, cancellation and safe host-call boundaries.
- [ ] Treat WASM backend as a separate target after IR and runtime ABI contracts are stable; do not claim native/JIT compilation without implementation.

**Acceptance:** deterministic source-to-bytecode builds; verifier rejects malformed/adversarial binaries; old fixtures still execute or migrate by documented policy; cross-implementation differential tests agree; fuzz/property suites have reproducible seeds and no unresolved crash.

### P1 — Runtime, Android, browser and subsystem performance

**Issues:** #106 and relevant parts of #113/#134.

- [ ] Add missing lifecycle, collision, physics and WebAudio regression coverage before optimization.
- [ ] Establish reproducible benchmark scenes and baselines for CPU, GPU/frame time, allocations, memory, audio underruns, load times and thermal behavior.
- [ ] Profile WebGL2 and Android GLES3 independently; document capability gaps rather than implying parity.
- [ ] Add context-loss/recreation and long-session soak tests.
- [ ] Integrate C99 core into Android only through the existing narrow ABI after ownership, build and lifecycle contracts are verified.
- [ ] Keep simulation fixed-step and independent from render cadence, network and model inference.
- [ ] Apply measured mobile optimizations: asset streaming, bounded caches, LOD, culling, texture budgets, draw-call budgets, adaptive resolution and thermal-aware quality.
- [ ] Reuse Android Runtime Diagnostics; measure its overhead and avoid duplicate telemetry systems.
- [ ] Validate audio lifecycle, resource disposal and underrun behavior on physical devices.

**Acceptance:** repeatable benchmark reports with device/build metadata; no regression against agreed baseline; memory and queue bounds hold during soak; physical entry-level Android testing is complete. Emulator CI is not a substitute.

### P1/P2 — AI game creation and professional studio

- [ ] Build Prompt-to-Playable over existing canonical GameSpec/Scene/Asset/Compiler APIs.
- [ ] AI agent operations must be transactional, previewable, reviewable and reversible; never silently overwrite user work.
- [ ] Add task planning, bounded tool permissions, provenance, deterministic replay where possible and per-task cost budgets.
- [ ] Add automated playtest scenarios and report build/runtime/test evidence with each generation.
- [ ] Improve scene editor, inspector, transform tools, undo/redo, prefab/component workflow, visual scripting and animation timeline using existing state owners.
- [ ] Evaluate a benchmark corpus of at least 100 prompts; measure valid-project rate, playable rate, repair rate, latency, cost and user edits.
- [ ] Keep provider keys server-side; use existing provider registry and routing instead of parallel provider frameworks.

**Acceptance:** generated project opens, builds, runs and passes deterministic acceptance tests; user can inspect/revert AI edits; prompt benchmark is repeatable and cost-bounded.

### P2 — Publishing and ecosystem

- [ ] Stabilize web/PWA build and Android APK/AAB packaging first.
- [ ] Add reproducible build profiles, artifact manifests, signing boundaries, deployment history and rollback.
- [ ] Add desktop export only when a maintained target exists; treat iOS/console as later platform programs.
- [ ] Add cloud saves, multiplayer, marketplace and collaboration only after identity, authorization, data ownership and moderation/security contracts exist.

**Acceptance:** each published artifact is reproducible, signed where required, installable/playable, versioned and traceable to source commit and build inputs.

## Live pull requests and issue disposition

| Item | Status | Required action |
|---|---|---|
| PR #176 LM Studio SDK | OPEN | Preserve browser-direct local inference boundary; verify endpoint policy, cancellation, model capability handling, tests and exact-head CI. Do not route localhost inference through Vercel. |
| PR #175 adaptive workspace | OPEN | Preserve; Web/TypeScript and Android CI currently pass on its exact head; verify remaining CodeQL checks and Vercel availability before merge. Do not duplicate its navigation/theme/lazy-loading work. |
| PR #164 Base44 gateway | DRAFT | Preserve; rebase after security decision; verify official Base44 auth/token model and per-user/project ACL; require live CRUD tests before enabling. |
| #110 backend security | OPEN / P0 | Resolve trust model, identity or public abuse controls, distributed quotas and spend ceilings. |
| #106 quality governance | OPEN | Add missing physics/lifecycle/audio coverage, benchmark/soak and physical-device evidence. |
| #113 canonical contracts | OPEN | Establish schema ownership and cross-target golden fixtures. |
| #114 typed language/compiler | OPEN | Extend existing pipeline; consolidate VM; preserve MBIN2 compatibility. |
| #121 MCP modern protocol | OPEN | Add modern stateless transport as a distinct compatible transport with official protocol fixtures; do not relabel legacy session route. |
| #123 MCP schema validation | OPEN | Expand nested schema, numeric boundary, property and fuzz coverage. |
| #134 import/asset adapters | OPEN | Extend existing AssetRegistry/ZIP/GLB pipeline; do not duplicate registry; validate source provenance and bounded conversion. |

Issue numbers above are the active tracker snapshot from the audit. Re-fetch GitHub state before each subsequent execution batch; do not close issues merely because documentation was updated.

## Execution status checklist — 7 December 2026

### DONE
- [x] Inspected current main SHA, repository metadata, active PRs/issues, README, live roadmap, package manifest, lockfile, backend server and HTTP integration tests.
- [x] Confirmed PR #171 is merged and its proxy-aware IP throttling is not authentication/distributed quota.
- [x] Confirmed PR #175 and #164 are open; preserve both and avoid duplicate UI/Base44 implementation.
- [x] Confirmed typed frontend/Typed IR/MBIN2 bounded VM, AssetRegistry metadata cursor and Android Runtime Diagnostics foundations already exist.
- [x] Created this dependency-ordered master roadmap on a separate working branch.

### PARTIAL
- [ ] Backend hardening: request/body limits, process-local throttles, bounded concurrency and timeout foundations exist; real identity/public-abuse model, distributed limits and spend caps do not.
- [ ] Contracts: versioned TS contract and target-specific adapters exist; shared schema ownership and full conformance corpus do not.
- [ ] Compiler/runtime: frontend, Typed IR, MBIN2 verifier and bounded VM exist; richer language, single VM ownership, fuzzing and WASM backend remain.
- [ ] Mobile/browser optimization: diagnostics and bounded renderer/audio foundations exist; physical benchmarks and parity/soak evidence remain.
- [ ] AI generation: provider routing and prompt-director foundations exist; fully automated transactional prompt-to-playable acceptance is not proven.

### IN PROGRESS
- [x] Master roadmap created and linked from README, documentation index and live roadmap.
- [ ] Review open PR #175 and #176 plus draft #164 against current main and current acceptance gates.

### BLOCKED
- [ ] Production security acceptance until the browser API trust model, user/project authorization, shared quotas and provider spend caps are implemented and tested.
- [ ] Dependency release gate until a consistent frozen lockfile and supported Workbox/glob/minimatch resolution are committed.
- [ ] Base44 production enablement until the official authentication contract and live authorized CRUD are verified.
- [ ] Physical low-end device acceptance until an actual target device and repeatable benchmark run are available.

### NEEDS VERIFICATION
- [ ] Exact-head CI and all required checks for PR #175 after latest head; GLES3 instrumentation and CodeQL completion.
- [ ] Production Vercel deployment and post-deploy API/provider smoke tests (preview is not production evidence).
- [ ] Distributed multi-instance quota behavior, WAF/DDoS and spend-budget enforcement.
- [ ] Portable-core sanitizer/fuzz/WASM workflow on current main.
- [ ] Cross-target golden fixture parity and compiler fuzz/differential tests.
- [ ] Physical low-end Android frame-time, memory, thermal, audio and long-session soak measurements.
- [ ] MCP modern protocol and nested-schema conformance.

## Change control and reporting

For every execution batch:
1. Re-fetch main, open PRs/issues and changed paths.
2. Create a branch from the current main SHA; never overwrite user branches or changes.
3. Identify canonical owner and dependencies before editing.
4. Add regression tests with implementation changes.
5. Run relevant local tests when a local checkout/toolchain is available, then rely on exact-head GitHub CI as independent evidence.
6. Update this checklist and the live roadmap with observed results only.
7. Open a focused PR; do not merge until acceptance criteria and required checks pass.
8. Keep `main` branch protection unchanged unless the user explicitly changes that instruction.

**Current disposition: RELEASE HOLD.** This roadmap does not mark production readiness, and this documentation-only planning change does not close any engineering issue or replace code-level acceptance.

## Continuation audit delta — 8 December 2026, 08:03 WIB

**Verified base:** main at 78797f49432d6961406d1f8c4141fcd6bf3905b9. This addendum supersedes only the stale PR/issue/head snapshot above; earlier technical findings remain subject to source re-verification.

### Current GitHub inventory

- Open PRs: #202 (bounded read-only ISO-9660 inspector), #201 (shared TypeScript/Android conformance fixture), and #164 (draft Base44 gateway).
- Active non-PR issues: #183 (LM Studio SDK/Zod advisory), #134 (cross-engine import), #121 (MCP protocol compatibility), #114 (typed language/compiler), #113 (canonical contracts), #110 (backend security), and #106 (quality governance).
- Repository reports 10 open items total; the 3 PRs plus 7 non-PR issues account for that count.
- Main protection was not changed. No branch-protection endpoint was modified.

### Exact-head workflow evidence

- PR #201 head 98b460d9fc2a3a217c1b5c2b0d329606d42cf849: Mungil Web & TypeScript CI, MUNGIL Android CI and Cloud Run container smoke all completed successfully in the observed run set. This is CI evidence for that head only.
- PR #202 head 5525a9889fe48866f282af23dd2aea970eccca0a: Android CI, CodeQL analyzers, Dependency Review and Cloud Run container smoke succeeded. The Web & TypeScript workflow failed in its unit-test step; type-check, production build and repository security scan were skipped as dependent steps. Available job metadata did not expose the failing assertion/log, so root cause is NEEDS VERIFICATION.
- Vercel status contexts for PR #202 explicitly report the connected account's daily deployment limit. This is an external deployment quota blocker, not evidence of a source-code test failure or successful production deployment.
- PR #164 remains draft and explicitly states that its external Base44 PAT flow, per-user/project authorization and live CRUD behavior are not validated. Do not enable or merge it on the basis of source-level token checks alone.

### Verified dependency and security blockers

- Issue #183 remains OPEN / SECURITY BLOCKER. Its recorded dependency path resolves @lmstudio/sdk@2.1.0 to affected Zod 3.25.76; the previously attempted Zod 4 override broke SDK runtime behavior. Do not force an incompatible override or mark this advisory remediated without an upstream-compatible SDK/dependency tree and capability regression tests.
- Issue #110 remains OPEN / production acceptance BLOCKED. The issue records merged shared Upstash quota/spend-control implementation from PR #189, with fail-closed behavior for server-managed production credentials when Redis is configured but unavailable. Production acceptance still requires actual server-only Redis secrets, multi-instance live verification, explicit browser identity/CSRF, per-user/project authorization, edge WAF/bot/DDoS controls, vendor billing caps and production smoke evidence.
- Origin/Referer and CORS remain browser-origin/CSRF signals, not authenticated identity. The backend URL validator enforces HTTPS for remote hosts and rejects unsafe route/base URL segments; this does not establish caller identity.
- GitHub public code-scanning and Dependabot alert endpoints were not accessible through the connected read-only repository fetch path during this audit. Their alert counts are NEEDS VERIFICATION, not zero.

### Source inventory confirmed

- The repository already contains .mg language tests, TypeScript bytecode module, MBIN2 register VM tests, Kotlin BytecodeVm.kt, a legacy Kotlin VM adapter, C99 portable core, WebAssembly adapter, Android GLES3 renderer/tests, physics/collision tests, audio safety tests, runtime diagnostics and canonical-contract test suites.
- Shared fixture PR #201 consumes portable-core/tests/conformance_v1.json directly from TypeScript and Android rather than introducing a copied fixture. Preserve this single fixture source.
- ISO-9660 PR #202 adds a separate bounded metadata-only inspector. It does not extract files or execute image contents; do not duplicate existing ZIP/GLB/project importers.
- No source-level security, compiler or runtime implementation change is claimed in this documentation-only continuation batch.

### Updated execution checklist

#### DONE
- [x] Re-fetched repository metadata, default branch, current main SHA, open PRs, open issues, branch inventory, recent Actions runs and recursive source tree.
- [x] Inspected PR #201/#202/#164 metadata and the #202 patch/test source.
- [x] Confirmed #202 Web CI failure and isolated the failing job step; exact failing assertion remains unavailable.
- [x] Inspected current backend URL validation, MCP origin/session policy and the #110/#183 security issue records.
- [x] Created a separate audit branch from the observed main SHA; did not write to main or change branch protection.

#### PARTIAL
- [ ] Security hardening: code-level bounds, proxy-aware IP derivation and shared quota/spend implementation exist; production identity, tenant authorization, edge controls and live multi-instance proof remain incomplete.
- [ ] Canonical contracts: shared fixture parity is proposed in PR #201 and has successful observed checks; full domain schema ownership and all-target round trips remain incomplete.
- [ ] Compiler/VM: typed frontend, IR, bytecode verifier and bounded VM foundations exist; full language specification, single Kotlin VM ownership, assembler/lowering parity, fuzzing and differential acceptance remain incomplete.
- [ ] Android/browser/rendering/physics/AI/audio/memory: many bounded subsystems and tests exist; physical-device profiling, renderer parity, live provider tests and long-session soak remain incomplete.
- [ ] Documentation: this audit delta corrects the active inventory and observed evidence; README/roadmap still require a full consistency pass after PR dispositions change.

#### IN PROGRESS
- [ ] Diagnose PR #202 unit-test failure from exact runner output; rerun Node 22/24, type-check, build and security scan after the fix.
- [ ] Review PR #201 against the latest main SHA and verify required checks remain green before merge.
- [ ] Resolve issue #183 through a compatible upstream SDK or tested SDK replacement; retain all LM Studio capability tests.
- [ ] Continue issue #110 production identity/authorization and deployment acceptance in dependency order.

#### BLOCKED
- [ ] PR #202 Vercel previews: connected account daily deployment quota reached; do not claim deployment verification.
- [ ] Production backend security acceptance: requires deployment secret/config access, identity-provider contract, edge protection and multi-instance evidence.
- [ ] LM Studio advisory closure: affected SDK dependency remains; incompatible override is not an acceptable fix.
- [ ] Base44 production gateway: external authentication and per-user/project authorization remain unproven.

#### NEEDS VERIFICATION
- [ ] Root cause and exact failing assertion for PR #202 Web unit tests.
- [ ] Latest-head exact CI for all open PRs after any branch movement/rebase.
- [ ] GitHub code-scanning and Dependabot alert inventory; fetch endpoints were unavailable through this connection.
- [ ] Lockfile/manifest reproducibility and audit-enabled clean install.
- [ ] Physical low-end Android performance, thermal, memory, audio and long-session soak.
- [ ] Live production TLS, identity/CSRF, Redis distributed quotas, provider billing caps and WAF/DDoS.
- [ ] Complete cross-target fixture coverage and compiler/VM differential/fuzz suites.

**Disposition: RELEASE HOLD.** This continuation is an evidence/documentation checkpoint only. It does not close issues, merge PRs, certify production security, or claim full acceptance.

## Execution delta — 8 December 2026, 08:15 WIB

**Current main:** `d2889d25f0bd9cf96e12c082ac74abd0890866db` (PR #201 merged).

### Updated PR dispositions
- PR #201 is MERGED as `d2889d25f0bd9cf96e12c082ac74abd0890866db`. Exact-head Web/TypeScript, Android and Cloud Run checks were green before merge. Shared fixture remains canonical at `portable-core/tests/conformance_v1.json`.
- PR #202 remains OPEN. The Actions log exposed a malformed-PVD expected-error mismatch; the first test correction revealed a second fixture defect: replacing the terminator with a zero-filled descriptor tests an invalid descriptor, not a descriptor sequence that ends without a terminator. The fixture now truncates the image immediately after its PVD. Fix commits: `a66ffc8e7607af5b6bc50c969b48c5395a8795d2` and `52616eea23ec21b72af0a996c5f2e5ddbec190b8`. Exact-head Web/Android/Cloud Run workflows for the latest commit are pending; an earlier retry on `a66ffc8` still failed the combined test and must not be counted as fixed.
- PR #203 remains OPEN and documentation-only. It must be refreshed against current main and pass applicable exact-head checks before merge.
- PR #164 remains DRAFT / BLOCKED pending Base44 authentication and authorized live CRUD proof.

### Merged work and CI
- PR #201 has been merged after its three exact-head workflows passed. New main CI was triggered for merge commit `d2889d25f0bd9cf96e12c082ac74abd0890866db`; Web and Android were still running at this snapshot, while Cloud Run container smoke succeeded.
- The main branch protection was not modified.

### Zod advisory verification
- Current `package.json` declares `@lmstudio/sdk: ^2.1.0`; `bun.lock` resolves SDK 2.1.0 and Zod 3.25.76. SDK metadata declares Zod `^3.22.4`.
- Official npm package listing identifies SDK 2.1.0 as the latest published release checked on 8 Dec 2026. GitHub Advisory Database fixes GHSA-mrhx-c7xc-m3w5 at Zod 4.6.6; the existing Zod 4 override breaks SDK runtime compatibility.
- No dependency or lockfile mutation was made. Issue #183 remains an actual dependency blocker pending upstream compatible release or a complete replacement adapter with parity tests.

### Latest checklist
#### DONE
- [x] Merge PR #201 after exact-head Web, Android and Cloud Run checks passed.
- [x] Retrieve exact GitHub Actions logs for the PR #202 failing unit-test job and identify the incorrect malformed-PVD expectation.
- [x] Correct malformed PVD expectation and then correct the missing-terminator fixture to model a truncated descriptor sequence.
- [x] Re-verify the current LM Studio SDK and Zod lock resolution against the official package listing and GitHub advisory.
- [x] Preserve main branch protection unchanged.

#### PARTIAL
- [ ] PR #202 ISO-9660 inspector: code and tests exist; final exact-head CI still pending.
- [ ] Security: shared quotas/spend control are merged, but Origin allow-listing is not authentication; production session/identity, tenant ACL, WAF/DDoS and multi-instance proof remain outstanding.
- [ ] Canonical contracts: shared TypeScript/Android fixture PR merged; broader domain contracts and all-target parity remain incomplete.
- [ ] Compiler/runtime: existing typed frontend, IR, bytecode, verifier, VM and WASM parity foundations; full spec, Kotlin ownership consolidation and extended fuzz/differential acceptance remain incomplete.
- [ ] Android/browser/rendering/physics/AI/audio/memory: source tests exist; physical device profiling and production provider/long-session verification remain incomplete.

#### IN PROGRESS
- [ ] Wait for exact-head CI on PR #202 commit `52616eea23ec21b72af0a996c5f2e5ddbec190b8`; inspect failures and repair before merge.
- [ ] Refresh PR #203 against current main and update README/roadmap inventory to reflect PR #201 merge.
- [ ] Continue security issue #110 only where code changes can be made without inventing a production identity contract or deployment topology.

#### BLOCKED
- [ ] Issue #183 Zod dependency remediation: no compatible upstream SDK release verified; incompatible major override rejected.
- [ ] Production backend security acceptance: requires deployment owner-provided identity, secret, edge and multi-instance evidence.
- [ ] Base44 PR #164: external PAT/session and per-user/project authorization/live CRUD unverified.
- [ ] Vercel live deployment verification: daily deployment quota was reported on prior attempts; no production deployment success claimed.

#### NEEDS VERIFICATION
- [ ] Latest exact-head PR #202 Node 22/24 tests, type-check, build, security/static scan, CodeQL, Android and Cloud Run.
- [ ] PR #203 exact-head CI and mergeability after current-main refresh.
- [ ] Main merge commit `d2889d25f0bd9cf96e12c082ac74abd0890866db` full CI completion.
- [ ] Code-scanning/Dependabot alert inventory; alert endpoints remain unavailable through the current integration.
- [ ] Production session/CSRF, cross-tenant ACL, distributed Redis multi-instance, provider spend caps, WAF/DDoS, TLS and live deployment.
- [ ] Physical low-end Android performance, thermal, memory, audio and long-session soak.

**Disposition remains RELEASE HOLD.** PR #201 is the only engineering PR merged in this batch. No production security acceptance or full-engine acceptance is claimed.

## Production edge and CI evidence — 8 December 2026, 08:18 WIB

### Vercel live configuration (read-only inspection, then bounded WAF changes)
- Both linked projects (`mungil-engine` and `mungil-engine-nf8k`) have READY production deployments for main commit `d2889d25f0bd9cf96e12c082ac74abd0890866db` in `sin1`. Runtime selections differ: Node 24.x and Node 26.x respectively. This proves both deployments target the same source commit, not runtime equivalence or live API correctness.
- Project-specific environment inventory: `mungil-engine` has no listed project environment variables; `mungil-engine-nf8k` lists sensitive `mungil_production_meta` for production/preview/development and `mungil_3ngine_game_gen_01` for development. Values were not decrypted. Neither project lists `MUNGIL_REDIS_REST_URL`, `MUNGIL_REDIS_REST_TOKEN` or `MUNGIL_API_TOKEN`. The connection cannot enumerate team-shared environment variables, so absence from project-scoped lists is not proof that no shared variable is attached.
- Both projects initially had no custom firewall configuration. Applied and read back the following on both: Firewall enabled; Bot Protection managed ruleset active with `challenge`; one active custom edge rule matching `/api` OR `/v1`, fixed-window 300 requests per 60 seconds per IP, deny on excess. The rule is `valid:true`; application route quotas remain stricter.
- Built-in CRS groups `gen`, `rce`, `sqli`, and `xss` remain active in `log` mode; no broad deny rules were enabled to avoid unreviewed false positives. Team plan is Hobby; official Vercel documentation states OWASP Core Ruleset requires Enterprise or Pro with Priority project. References: https://vercel.com/docs/vercel-firewall/vercel-waf/managed-rulesets and https://vercel.com/docs/cli/firewall.
- SSO protection is enabled except on custom domains; trusted-IP protection is disabled. Direct health URL fetch was not accessible through the web fetch path; no temporary share/bypass link was created. Live post-WAF browser/API smoke remains NEEDS VERIFICATION.
- Vercel Security Review findings endpoint returned HTTP 404 for this team/repository; this is not evidence of zero findings.

### Updated exact-head workflow evidence
- PR #202 latest head `52616eea23ec21b72af0a996c5f2e5ddbec190b8`: Node 22/24 tests, type-check, production build, repository security scan, cross-platform static analysis, CodeQL C++, CodeQL JavaScript/TypeScript, CodeQL Actions, Dependency Review, Cloud Run container build/smoke, Android JVM tests and Android GLES3 instrumentation all passed. CodeQL Java/Kotlin was still in progress at this snapshot; do not merge until it passes.
- Main merge commit `d2889d25f0bd9cf96e12c082ac74abd0890866db`: Web Node 22/24, TypeScript/build/security/static analysis, CodeQL analyzers, Android JVM and GLES3 instrumentation, Dependency Review, and Cloud Run container smoke all completed successfully in the observed run set.
- PR #203 exact head `a84ed5201fcf588ec3f1d42ddf1ce4571c588583`: Android JVM and dependency submission passed; Android GLES3 instrumentation was still running. This PR is documentation-only.

### Revised checklist
#### DONE
- [x] Merge PR #201 after exact-head Web, Android and Cloud Run checks passed.
- [x] Diagnose and correct both PR #202 ISO-9660 regression fixture issues; latest Node 22/24 and Android JVM/GLES3 checks passed.
- [x] Verify main merge commit CI across Web, Android, CodeQL, Dependency Review and Cloud Run.
- [x] Inspect both Vercel project deployment heads and environment-variable metadata without decrypting secrets.
- [x] Enable and verify Vercel Firewall + Bot Protection challenge and aggregate `/api`/`/v1` edge rate guard on both linked projects.

#### PARTIAL
- [ ] PR #202: CodeQL Java/Kotlin still pending at snapshot; merge only after green exact-head result.
- [ ] Security: Vercel edge bot challenge and 300/min/IP aggregate guard are active. Production identity, tenant ACL, server-only Redis/API secrets, live multi-instance quotas, provider billing caps and post-WAF live smoke remain incomplete.
- [ ] Vercel parity: both production deployments serve the same main SHA, but Node 24 vs Node 26 must be normalized or explicitly tested as a supported matrix.
- [ ] Canonical contracts: shared TS/Android fixture is merged; broader schema ownership and cross-target round trips remain incomplete.

#### IN PROGRESS
- [ ] Complete CodeQL Java/Kotlin for PR #202, then merge if the PR remains conflict-free and every exact-head check is green.
- [ ] Complete Android GLES3 instrumentation for PR #203, then merge the documentation refresh.
- [ ] Continue identity/tenant and shared quota configuration work only with a confirmed deployment-owner contract and secret provisioning.

#### BLOCKED
- [ ] LM Studio SDK Zod advisory: official npm listing still reports SDK 2.1.0; lock resolves Zod 3.25.76. Zod fixed boundary is 4.6.6; no compatible SDK release or safe replacement adapter has been verified.
- [ ] Production identity/tenant authorization and server-only Redis/API secret provisioning: project-specific environment inventory does not show required keys; team-shared env attachment is not inspectable here.
- [ ] OWASP managed ruleset: Vercel team is Hobby; official docs require Enterprise or Pro with Priority project for OWASP Core Ruleset.
- [ ] Base44 PR #164: external authentication, project ACL and live authorized CRUD remain unverified.

#### NEEDS VERIFICATION
- [ ] PR #202 CodeQL Java/Kotlin exact-head completion.
- [ ] PR #203 Android GLES3 instrumentation exact-head completion.
- [ ] Live health/API/browser smoke after the new Vercel edge challenge/rate-limit rules; direct web fetch was inaccessible and no SSO bypass link was created.
- [ ] Vercel team-shared env variable attachment, live Redis multi-instance quota behavior, user identity/CSRF and cross-tenant ACL.
- [ ] Code-scanning/Dependabot alert inventory; GitHub alert endpoints were inaccessible via repository connector and Vercel Security Review endpoint returned 404.
- [ ] Physical low-end Android performance, thermal, memory, audio and long-session soak.

**Disposition: RELEASE HOLD.** The edge firewall changes are active and verified, but production security and all-project acceptance remain incomplete.

## Merge and deployment update — 8 December 2026, 08:22 WIB

### PR #202 merged
- PR #202 merged successfully by squash as `17accfb534084e4babc9d89b274514caeecb43e1`.
- Exact-head CI on `52616eea23ec21b72af0a996c5f2e5ddbec190b8` passed: Web Node 22/24 unit tests, type-check, production build, security policy scan, static analysis; CodeQL Actions, C++, JavaScript/TypeScript and Java/Kotlin; Dependency Review; Android JVM and GLES3 instrumentation; Cloud Run container build/smoke.
- The two test-fixture corrections are in the merged commit. No file extraction or content execution was added; the ISO-9660 inspector remains bounded metadata-only.

### Current main and production deployment mismatch
- Current main is `17accfb534084e4babc9d89b274514caeecb43e1`.
- Main merge-commit CI was triggered; its exact-head workflows are queued/in progress at this snapshot.
- Both Vercel production status contexts failed with `Deployment rate limited — retry in 24 hours`. Latest READY production deployments in both projects still point to previous main `d2889d25f0bd9cf96e12c082ac74abd0890866db`; no production deployment for `17accfb` is present.
- PR #202's preview is READY, but it was not promoted. Do not claim the newly merged main is live in production.

### PR #203 branch synchronization
- Documentation branch was merged with current main using a two-parent merge commit `dc83d18fe4cb0a211a24d252400cbb64d2f4fab7`; compare now reports 0 commits behind and only README/roadmap files changed relative to main.
- PR #203 is documentation-only and remains open pending exact-head Android instrumentation CI after the latest audit additions.

### Updated checklist
#### DONE
- [x] PR #201 canonical TS/Android fixture merged.
- [x] PR #202 bounded read-only ISO-9660 inspector merged after all exact-head checks passed.
- [x] Main `17accfb` received successful exact-head PR CI before merge; main post-merge workflows have been started.
- [x] Vercel Firewall, Bot Protection challenge and aggregate 300 requests/minute/IP `/api` + `/v1` edge rule are active and read-back verified on both projects.
- [x] Production Vercel deployment quota blocker was rechecked for current main and recorded in issue #110.

#### PARTIAL
- [ ] PR #203 documentation refresh: branch is synchronized with current main; exact-head Android instrumentation still pending.
- [ ] Backend security: edge WAF mitigations active; identity/session, tenant ACL, shared Redis/API secrets, live multi-instance tests and provider billing caps remain incomplete.
- [ ] Vercel runtime parity: production projects currently use Node 24.x and Node 26.x; same main SHA was deployed before latest merge, but runtime parity is not yet normalized/tested.

#### IN PROGRESS
- [ ] Verify all post-merge workflows for main commit `17accfb534084e4babc9d89b274514caeecb43e1`.
- [ ] Finish PR #203 exact-head Android instrumentation; merge documentation only after its checks pass.
- [ ] Reconcile production deployment after Vercel quota resets; verify health and API behavior before claiming live.

#### BLOCKED
- [ ] Vercel production rollout of current main: both projects report deployment rate limit and still serve previous production SHA `d2889d25f0bd9cf96e12c082ac74abd0890866db`.
- [ ] Issue #183: affected Zod 3.25.76 remains under @lmstudio/sdk 2.1.0; no compatible upstream SDK release verified.
- [ ] Production backend identity/tenant authorization and Redis/API secret provisioning: no required project-specific variables are listed; shared env attachment remains uninspectable.
- [ ] Base44 PR #164 remains draft pending external auth and live CRUD evidence.

#### NEEDS VERIFICATION
- [ ] Main post-merge Node 22/24, Android JVM/GLES3, CodeQL, Dependency Review and Cloud Run completion.
- [ ] PR #203 latest Android GLES3 instrumentation result.
- [ ] Current-main production deployment after Vercel quota reset and post-deploy `/api/health`/authenticated API smoke.
- [ ] Vercel shared env attachment, live Redis quotas, identity/CSRF, cross-tenant ACL and provider spend caps.
- [ ] GitHub Code Scanning/Dependabot and Vercel Security Review alert inventories; endpoints were unavailable in this connection.
- [ ] Physical low-end Android performance, thermal, memory, audio and long-session soak.

**Disposition remains RELEASE HOLD.** PR #202 is merged, but current main is not yet deployed to production due the Vercel quota gate; remaining P0 security and full-engine acceptance items remain open.


## Live reconciliation addendum — 8 December 2026 (Asia/Jakarta)

This addendum is authoritative for current PR/issue disposition and supersedes earlier status snapshots and inventories in this document. The earlier roadmap sections remain the technical plan; their dated status observations are historical unless reverified below.

### Verified mainline baseline

- `main`: `e7eb9caca390daf73edcc071f414da3e2227f3f2`.
- Merged since the earlier snapshot: PR #201 (shared conformance fixture), #202 (bounded read-only ISO-9660 inspector), #204 (Node.js 26 CI/runtime compatibility), and #206 (Canvas2D sprite/camera/animation/tilemap path).
- PR #203 is the present README/roadmap reconciliation and remains open pending current-head validation; it must not be described as merged until GitHub confirms it.

### Live open pull-request inventory

| PR | Scope | Disposition / merge gate |
|---:|---|---|
| #164 | Base44 server-to-server gateway | DRAFT; authentication contract, per-user/project authorization and live CRUD remain unverified. |
| #203 | README and master roadmap reconciliation | This PR; documentation-only relative to current main. Exact-head Web/Android/security checks required. |
| #205 | Adaptive game production and asset acquisition planning | Open draft; reconcile planner ownership with #211 and preserve trusted asset-ingestion boundaries. |
| #207 | Mungil compiler and MBIN2 conformance | Open draft; exact-head Node 22/24/26, type-check, build and Android/security checks required. |
| #210 | Typed IR verifier hardening | Open; verify malformed-input rejection and compiler-generated IR compatibility on exact head. |
| #211 | Autonomous game production compiler and executable asset graph | Open draft; reconcile adaptive planning with #205 and reuse canonical asset/storage/runtime owners. |
| #213 | Live repository status documentation | Open draft; separate status-document scope. Keep its inventory synchronized with this audit. |

### Active engineering issues

- #106 — quality governance and runtime/performance acceptance.
- #110 — backend identity, tenant authorization, distributed quotas, spend controls and production abuse protection.
- #113 — canonical contract ownership and cross-target conformance.
- #114 — typed language, compiler, IR, assembler, bytecode and VM completeness.
- #121 — MCP protocol compatibility.
- #134 — import interoperability and asset pipeline coverage.
- #183 — LM Studio SDK / Zod dependency advisory compatibility.

### Acceptance and release controls

1. Treat the exact PR head as the validation target; historical green checks do not validate a moved branch.
2. Require applicable Web Node 22/24/26 tests, TypeScript checks, production build, Android JVM/GLES3 checks, CodeQL and Dependency Review before merging implementation changes.
3. Treat Vercel daily deployment quota failures as deployment-environment blockers, not source-test failures; do not claim a production deployment from a preview.
4. Do not treat Origin/Referer or CORS as caller identity. Production acceptance still requires a documented identity/abuse model, tenant authorization, distributed quotas and provider spend ceilings.
5. Resolve dependency/lockfile reproducibility and the affected LM Studio SDK dependency through a compatible, tested path; do not force an incompatible Zod override.
6. Keep compiler, VM, renderer, asset registry, storage and planner contracts under their existing canonical owners. Merge additive work only after overlap and regression tests are resolved.
7. Keep the release on HOLD until production smoke tests, real provider credentials, multi-instance controls and low-end physical-device profiling are verified.

**Current disposition: RELEASE HOLD.** This roadmap records verified work and remaining gates; it does not certify production readiness. Main branch protection remains unchanged.


## Live execution update — 10 December 2026

The authoritative operational test and release gate is now documented in [Vercel Testing and Release Gates](VERCEL_TESTING_AND_RELEASE_GATES.md). This update supersedes earlier dated status observations; it does not replace the technical work packages above.

### Current verified baseline

- Canonical `main`: `d7c7e452fad5588531ff975c8ca0c04409eac91e`.
- Vercel project `mungil-engine`, team `Saung`, Node.js 24.x, latest production deployment state `READY`.
- 97 Vercel environment-variable entries were inspected without decrypting secrets. Critical machine API token, Upstash Redis credentials, Base44 credentials, OAuth credentials, and provider credentials are empty.
- Isolated Vercel Sandbox clone matched the exact main SHA and began with a clean worktree.
- Main baseline tests: 586 passed, 0 failed, 1 skipped; TypeScript check and Vite production build passed.

### DONE

- Corrected production readiness semantics: production now requires a configured strong `MUNGIL_API_TOKEN` and a reachable shared Upstash quota store; process-local quota fallback is no longer reported as production-ready.
- Added regression coverage for missing auth/quota and draining behavior.
- Exact sandbox test result after the change: 586 passed, 0 failed, 1 skipped; TypeScript check passed; production build passed.
- Added the Vercel testing/release-gate runbook and canonical ownership/anti-duplication policy.
- Branch protection was not changed.

### PARTIAL

- Existing exact-origin CORS, Bearer token verification, bounded body parsing, concurrency guards, rate limits and Upstash atomic quota adapter are present.
- End-user identity, per-user/project tenant authorization, production distributed quota operation and spend caps remain unverified.
- Modern MCP stateless JSON handling exists; full Streamable HTTP conformance remains incomplete.
- Mungil compiler/IR/VM and domain library are substantial but not fully cross-target conformant.

### IN PROGRESS

- Production readiness patch and documentation are staged on `hardening/production-readiness-gates-20261210` for exact-head CI and review.
- Dependency-aware reconciliation of open PRs #314, #287, #285, #284 and #283; PR #307 merged to main. PR #287 contains PR #285's full changed-file set and is 17 commits ahead; #285 is a subset. PR #283 and #284 both edit `.env.example`. Provider branches are 23 commits behind current main and must be reconciled before merge; PR #314 is mergeable and one commit behind current main.

### BLOCKED

- Real `MUNGIL_API_TOKEN` is required to validate machine-to-machine API routes.
- Upstash REST URL/token are required to validate distributed production quotas.
- End-user identity provider and tenant authorization policy must be explicitly confirmed; Origin/CORS is not authentication.
- Real provider credentials are required for live provider verification.
- Bun 1.4.4 `bun install --frozen-lockfile` passes. Bun 1.3.5 is older than the lockfile generator and must not be used.
- Vercel function build logs still show TS2688 for `node` type definitions; Moving `@types/node` to production dependencies did not remove the Vercel diagnostic and was reverted to avoid unnecessary runtime dependency weight; the Vercel type-resolution issue remains.

### NEEDS VERIFICATION

- Exact-head GitHub Actions checks and review for the staged branch.
- Vercel function packaging must be rechecked until TS2688 is absent. Local Bun 1.4.4 lint/build pass.
- Authenticated Vercel preview deployment and runtime smoke.
- Production readiness transition after real token and Upstash configuration.
- Multi-instance quota, tenant isolation, spend ceilings and provider live tests.
- Android API 21 emulator acceptance is merged via PR #307 (`d7c7e45`); debug and minified release APKs pass API 21 install/launch smoke. The API 24 frame-metrics listener is isolated in a non-inlined adapter. Physical low-end device, ARMv7/ARM64, thermal, battery and long-run profiling remain.
- Bundle split and performance work; current build still reports a >500 kB chunk warning.

**Release decision: HOLD.** A Vercel deployment marked `READY` is not sufficient evidence of production backend readiness. See the operational runbook for the full acceptance matrix and official references.


## Execution checkpoint — 19 December 2026

### Completed
- PR #504 merged to canonical `main` as `069d7399c053ac89d451e5d014c819b67166a864`; stale Bun lock entries were removed after LM Studio SDK retirement.
- Local verification: 919 tests (913 passed, 0 failed, 6 skipped), frozen install, no-Zod check, TypeScript/lint and Vite production build passed.
- Exact PR checks passed Web Node 22/24/26, CodeQL analyzers, Dependency Review and Cloud Run image build/smoke. Post-merge Android workflow passed its scope check; Android compilation/instrumentation were correctly skipped for this lockfile-only diff.
- Canonical Vercel production deployment reached READY and the production domain is verified. Server-only OAuth, Provider Vault, Upstash and Firebase settings were provisioned/updated without committing secret values.

### Blocked / needs live evidence
- Production readiness endpoint is not yet verified: external requests receive Vercel Security Checkpoint HTTP 429 before the application handler.
- `GEMINI_API_KEY` and Google OAuth client secret remain absent and must come from their official provider consoles.
- Multi-instance Redis atomicity/fail-closed behavior, durable OAuth continuity, CSRF, per-user/tenant/project authorization, edge WAF/DDoS controls, vendor spend caps and authenticated production smoke tests remain open under Issue #110.
- Cloud Run image build/smoke is green, but actual Cloud Run deployment remains skipped due missing deployment configuration.
- PR #330 remains Draft and divergent. Extract only independently verified roadmap-backed changes; do not bulk-merge or delete branches without reachability/ownership review.

**Release decision: HOLD.** Do not interpret source CI or a Vercel deployment marked READY as proof of production backend readiness. Preserve the existing roadmap and architecture owners; no new feature scope is added by this checkpoint.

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


## Verified execution checkpoint — 22 December 2026

See [ROADMAP_AND_STATUS.md](ROADMAP_AND_STATUS.md) for the full repository-scoped PR/issue inventory, exact-head CI run IDs, workstream maturity matrix and release decision.

This checkpoint confirms PR #604, #606, #607 and #608 merged; PR #609 remains Draft/open with Web Node 22/24/26, Dependency Review, configured CodeQL and Cloud Run container smoke passing. Its Android scope check passed, while Android build/instrumentation/API 21 jobs were skipped by path scope. The PR exposes the existing directional-atlas binding flow to canonical 2D Hero/Enemy/Companion slots and does not establish universal gameplay or physical-device acceptance.

Issues #382 and #386 are now reported CLOSED by GitHub, but their closure is tracker state, not a claim that all generation modalities, visual-quality gates, durable orchestration, physical-device checks or prompt-to-playable acceptance are complete. The current open issue inventory is recorded in the live status document. Production remains HOLD under #110; preserve all existing canonical owners and do not infer readiness from CI or container smoke alone.


## Follow-up evidence and governance reconciliation — 22 December 2026

The latest poll is recorded in [ROADMAP_AND_STATUS.md](ROADMAP_AND_STATUS.md). PR #609 remains Draft/open, unmerged, and GitHub currently reports mergeability unresolved (`mergeable: false`); its exact-head Web/TypeScript, Android scope and Cloud Run container smoke checks passed, while Android build/instrumentation/API 21 and actual deployment are not established by those runs.

The documentation update CI is not yet fully green: the earlier status commit's Web run was cancelled and Android was still in progress; the subsequent roadmap commit's Web run was in progress and Android pending at the latest poll. Re-poll exact commit runs before claiming success.

Issues #382 and #386 are closed in GitHub, but their issue bodies retain stale statements that they remain open and list unfinished acceptance items. Tracker closure is not capability acceptance. Owner review is required to reconcile closure rationale and evidence without inventing completion or reopening issues automatically.

The repository still has 11 open issues and one open Draft PR. Production remains HOLD until #110 security/release gates and all applicable acceptance evidence are satisfied.
