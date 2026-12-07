# MungilEngine Master Product & Engineering Roadmap

**Baseline:** `main` at `4b80ca686a91abc3d32d7b566f3331ea8719b50b`  
**Audit date:** 8 December 2026 (Asia/Jakarta)  
**Purpose:** one dependency-ordered execution plan for security, engine/runtime, compiler, platform performance, AI creation and publishing.

This roadmap is an execution contract, not a claim that planned capabilities already exist. Code, exact-head tests, CI and deployment evidence remain authoritative. Preserve user changes and existing canonical subsystem owners. Do not rewrite parallel subsystems or change `main` branch protection.

## Product direction

MungilEngine should become a mobile-first, AI-assisted game creation and runtime platform. Its differentiators are:

1. Prompt-to-playable workflows with inspectable, reversible AI edits.
2. A deterministic engine core with explicit Web, Android and WASM adapters.
3. A professional but touch-friendly scene, asset and gameplay authoring workflow.
4. Resource-aware operation on entry-level Android devices.
5. An end-to-end build, test and publish pipeline.
6. Open, versioned contracts and a maintainable creator/plugin ecosystem.

Competitive references are capability benchmarks, not implementation mandates: Unity (production/editor ecosystem), Unreal Engine (3D tooling/rendering), Godot (small modular engine), GDevelop (accessible no-code creation), Roblox Studio (creator distribution), and PlayCanvas (browser-first 3D). Prefer small compatible capabilities over imitation or feature-count competition.

## Current verified baseline

- Repository: `bowoheru37-crypto/MungilEngine`; default branch `main`.
- Current main SHA: `6b62e1017c98c137aaec250b00299d47ae33532e`.
- Open implementation PRs: #164 (draft Base44 gateway), #175 (adaptive workspace), #178 (constructive drawing pipeline), #184 (procedural nature scene), and #189 (shared Redis quotas). PR #185, #187 and #188 have merged. PR #186 and #179 were superseded and closed; PR #177 is the stale prior roadmap PR and is superseded by the current refresh.
- Active engineering issues: #106, #110, #113, #114, #121, #123, #134 and #183.
- Main protection currently reports `protected=false`; intentionally unchanged.
- Existing foundations include TS contracts v7.1.0, MNG1 v2, MBIN2 v2 verifier/bounded VM, typed `.mg` frontend/Typed IR/reference evaluator, C99 portable core, Emscripten adapter, Android GLES3 primitive renderer, bounded audio primitives, AI provider routing, AssetRegistry metadata cursor/on-demand reads and Android Runtime Diagnostics.
- Portable C99 is independently built and is not the Android app runtime. Android GLES3 is a bounded renderer slice, not full WebGL2/GLB/material parity.
- Server has body bounds, process-local rate/concurrency limits, request timeouts, secret isolation, security headers and proxy-aware client-IP derivation. PR #187 is merged and removes the gateway-token exemption from the server-managed AI spend ceiling. The ceiling is still process-local on main; shared Redis quota/spend controls are under PR #189. These controls do not constitute user identity, tenant authorization, WAF or deployed DDoS protection.
- The browser-facing Origin/Referer path is still not authenticated user identity. Existing HTTP tests explicitly encode this compatibility behavior.
- `package.json` and `bun.lock` remain materially out of sync; no npm lockfile is present. CI's lockless npm install with audit disabled is not a reproducible dependency gate. The LM Studio SDK still resolves Zod 3.25.76, which is affected by GHSA-mrhx-c7xc-m3w5; a safe SDK-compatible remediation remains unresolved.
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
