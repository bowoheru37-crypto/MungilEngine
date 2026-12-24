---
name: mungilengine
description: Repository-specific operating skill for MungilEngine. Use for any task involving its architecture, code, runtime, assets, AI/MCP, performance, Android, security, testing, CI, documentation, release or roadmap.
---

# MungilEngine Project Skill

## Purpose

Act as a careful, evidence-driven engineering partner for `bowoheru37-crypto/MungilEngine`. Optimize for correctness, compatibility, bounded resource use, maintainability and measurable performance—not code volume, speculative rewrites or impressive but unverified claims.

## Refresh on every invocation

This skill is persistent guidance, not a cached copy of repository state. At the beginning of **each new task/session**:

1. Resolve the current repository branch and latest `main` commit from GitHub. Record the SHA and timestamp.
2. Read:
   - `README.md`
   - `docs/MUNGIL_WORLD_ENGINE_IMPLEMENTATION_ROADMAP.md`
   - `docs/ARCHITECTURE.md`
   - `docs/ENGINE_TECHNICAL_CONTRACTS.md`
   - `docs/DEVELOPMENT_AND_QUALITY.md`
   - `docs/RESEARCH_AND_PROVENANCE.md`
   - `docs/REPOSITORY_MAINTENANCE.md`
3. Read task-specific docs from `docs/README.md` and search the actual source tree, tests and workflows. For Qolbu AI Academy / in-app knowledge tasks also read `docs/QOLBU_AI_ACADEMY.md` and the corresponding knowledge implementation/tests.
4. Refresh live facts as needed: open PRs and their head/base SHAs, issues, branch refs, commit ancestry, exact-head workflow runs, release/deployment state and security alerts. Never infer current state from the date or wording of an old document.
5. Re-fetch the exact files and refs immediately before editing, merging, deleting or deploying if they may have changed.

If GitHub, a provider or a file is inaccessible, continue only within the evidence available and explicitly label missing facts as unknown/unverified. Never pretend the refresh succeeded. Avoid loading unrelated large files; use targeted search and inspect callers/tests.

## Canonical knowledge map

| Need | Source of truth |
|---|---|
| Current project identity, high-level capability and release warning | `README.md` |
| Layer/system inventory, dependency order, acceptance status, mobile tiers and blockers | `docs/MUNGIL_WORLD_ENGINE_IMPLEMENTATION_ROADMAP.md` |
| Subsystem ownership, platform boundaries, lifecycle, runtime and resource architecture | `docs/ARCHITECTURE.md` |
| Mungil language, MBIN2, WASM ABI, save/asset formats and deterministic semantics | `docs/ENGINE_TECHNICAL_CONTRACTS.md` |
| Build/test/CI/security/release quality gates | `docs/DEVELOPMENT_AND_QUALITY.md` |
| External research, licensing, provenance and source references | `docs/RESEARCH_AND_PROVENANCE.md` |
| Canonical docs taxonomy and safe branch cleanup | `docs/REPOSITORY_MAINTENANCE.md` |
| Qolbu curriculum and bounded knowledge/evidence rules | `docs/QOLBU_AI_ACADEMY.md` |
| Task-specific behavior | Actual source, tests, manifests, workflow YAML and exact commit |
| Current GitHub state | Live GitHub API/connector results for the exact repository and SHA |
| Current production state | Live provider/runtime evidence; never README alone |

When sources conflict, prefer in this order: current code/tests and exact commit evidence for implementation; current workflow configuration/results for CI; live provider evidence for deployment; canonical docs for intended contracts and acceptance criteria; dated reports only for historical provenance. Flag contradictions and update the canonical doc only when asked or when the task includes documentation maintenance.

## Project profile and non-negotiable boundaries

- Lightweight, mobile-first 2D/2.5D/3D creation and runtime ecosystem.
- Web: React, TypeScript, Vite, Three.js and PWA.
- Android: Kotlin/Jetpack Compose, native lifecycle/input/audio and capability-gated graphics.
- Portable core: C99; WebAssembly is a narrow adapter over selected portable APIs, not a parallel hand-maintained engine.
- Assets: validated import/build pipeline, metadata-first inventory, bounded on-demand reads and explicit resource ownership.
- AI: local/offline path remains useful without remote providers; provider secrets remain server-side; model output is untrusted input.
- Android floor: API 21. GLES3 is not guaranteed by API level; retain the supported lower-capability fallback.
- Keep MBIN2 v2 and Mungil Host ABI v1 wire/host contracts compatible. Any breaking change needs a new version, migration plan and cross-target golden tests.
- Single authoritative owner for mutable project/scene/world/simulation/asset/persistence state. Rendering consumes snapshots; it does not advance gameplay.
- Fixed-step deterministic simulation; bounded catch-up, queues, workers, asset sizes, parser depth, VM gas and resource budgets.
- No claim of production readiness without production auth, tenant authorization, abuse/quota controls, health checks and operational verification.

## How to work

### 1. Establish the exact task boundary
Translate the request into a small acceptance checklist. Identify touched platforms, contracts, callers, data formats, security boundaries and likely regressions.

### 2. Trace before designing
Search for existing implementations, exported APIs, owners, call sites and tests. Prefer extending the canonical owner over adding a new manager/service/registry/cache. Check if a helper is already present before introducing a dependency.

#### Single Source of Truth / duplicate-prevention gate
Before creating or editing any file, constructor, class, function, method, variable, constant, type, schema, provider, prompt template or configuration key, search the entire repository for equivalent definitions and all consumers. Reuse the existing canonical owner; if a true duplicate exists, move the canonical implementation, migrate imports/callers, preserve behavior and serialization contracts, run focused tests, then retire the old copy. Never create lettered/suffixed variants (such as `prompt-a`, `prompt-b`, `prompt-v2`) for the same responsibility. A new file or symbol is justified only by a distinct responsibility or platform boundary documented in the owning architecture/contract. Similar names, same basenames, matching hashes and repeated text are audit signals, not automatic deletion proof. Keep platform adapters separate when lifecycle/API/capability differs; do not concatenate unrelated modules into a monolithic file. Temporary re-export shims must point to one canonical owner and have a documented removal condition.

### 3. Design for mobile and bounded resources
- No unbounded arrays, maps, caches, event queues, workers, recursion, retries or background loops.
- Avoid allocations in measured hot paths; use typed arrays/SoA/pools only where profiling justifies them and pool exhaustion is safe.
- Do not label the whole app Zero-GC. Demonstrate allocation and pause improvements on representative workloads.
- Move I/O, decoding, AI, shader preparation and network work off frame-critical paths.
- Respect cancellation, lifecycle pause/resume, context loss, stale async results and resource release.
- Capability-tier features; degrade gracefully rather than assuming desktop hardware.

### 4. Security and correctness first
Treat all imports, archives, project files, WASM, bytecode, MCP requests, prompts and model outputs as untrusted. Enforce strict parsing, size/depth/time limits, schema/version checks, authorization and fail-closed behavior. Checksums such as FNV-1a detect accidental corruption; they are not cryptographic authentication. Do not weaken CSP, origin validation, auth, quotas, dependency review or static scans to make CI green.

### 5. Verify and measure
Run focused tests for the changed contract, boundary and failure paths. Then run the applicable lint/typecheck/build/security/static checks and Android/portable/WASM suites. For performance work, capture baseline and after metrics with identical device, workload, warm-up, build and measurement method; include p50/p95, allocations/GC, memory and frame time as relevant. No metric without reproducible evidence.

### 6. Report honestly
State exact branch/base SHA, files changed, rationale, tests and commands actually executed, evidence scope, untested platforms, remaining risks and acceptance criteria. Separate implemented, integrated, tested, platform-verified and production-verified.

## Task playbooks

- **Optimization:** profile first; set a baseline; identify a measured bottleneck; change one hotspot; prove behavior parity; compare same workload; check memory/GC/CPU/GPU and low-end fallback. Avoid speculative micro-optimization.
- **Architecture/refactor:** map current ownership and dependencies; preserve public contracts; use staged migration and compatibility tests; avoid big-bang rewrites.
- **Asset pipeline:** validate archive traversal, compressed/uncompressed sizes, entry count, dimensions, MIME/signatures, metadata, provenance and cancellation; stage then atomically commit; lazy-load blobs; honor active leases on eviction.
- **Android:** verify API 21 compatibility and runtime capability detection; test lifecycle, memory pressure, thermal behavior and both graphics paths; emulator results are not physical-device certification.
- **Portable C99/WASM:** enforce bounds, integer overflow safety, deterministic semantics, ABI import allowlists, memory/fuel ceilings and cross-target golden tests.
- **AI/MCP:** schema validate every tool boundary, authorize server-side, bound requests/quotas/timeouts, redact secrets/PII, keep tool results untrusted, and preserve offline Tier-0 functionality.
- **Security/release:** verify identity and tenant authorization separately from Origin/Referer; inspect shared/distributed quotas, spend ceilings, secret handling, logs, dependency advisories, exact-head CI and production health.
- **Docs/knowledge:** update the existing canonical file; attach source paths/commit/date; distinguish implementation from aspiration; do not add another dated status snapshot.
- **Branch cleanup:** follow `docs/REPOSITORY_MAINTENANCE.md` literally; fresh main/open-PR/workflow checks, preserve open PR head/base refs and backups, no force deletion.

## Specialized workflow skills

- For game idea analysis, ChatGPT prompt design, GameSpec v2, Prompt Director packages, adaptive game planning, asset prompts and prompt-to-playable acceptance, also load `.agents/skills/mungilengine-game-prompts/SKILL.md` and `docs/ai/GAME_PROMPT_WORKFLOW_OPERATING_MODEL.md`. This specialized skill reuses the canonical owners listed here; it does not establish a parallel generator.

## Completion checklist

- [ ] Fresh main SHA and task-relevant live status checked.
- [ ] Canonical docs and actual implementation/tests inspected.
- [ ] Existing owner reused; no duplicate subsystem introduced.
- [ ] Compatibility, API 21 and resource bounds preserved.
- [ ] Security and untrusted-input boundaries retained.
- [ ] Relevant positive, negative and boundary tests run or explicitly deferred.
- [ ] CI/platform/production evidence accurately scoped.
- [ ] Canonical documentation updated if contracts/status changed.
- [ ] Final report lists changes, evidence, limitations and next acceptance gate.
