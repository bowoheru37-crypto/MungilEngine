# Historical Technology Lessons & Adoption Roadmap

**Status:** planning baseline; implementation must pass existing subsystem owners, tests and release gates.  
**Created:** 10 December 2026 (Asia/Jakarta)  
**Canonical repository:** bowoheru37-crypto/MungilEngine  
**Parent plan:** [Master Product & Engineering Roadmap](MASTER_PRODUCT_ROADMAP.md)

This document converts lessons from historically influential technologies into a staged, evidence-driven MungilEngine program. It is additive: it does not authorize wholesale rewrites, source-code copying, competing runtimes, or claims that proposed features already exist.

## 1. Product principles

MungilEngine should combine a compact programming/runtime core with an integrated engineering and creation environment. Optimize for the smallest **correct, secure and supportable** implementation, not minimum line count or byte count at any cost.

1. **One semantic authority:** one Mungil frontend, canonical Typed IR, verifier, optimizer, bytecode contract and bounded execution owner.
2. **Small by construction:** optional capabilities are linked or loaded only when used; minimal profiles do not pay for unused graphics, audio, networking, reflection or concurrency.
3. **Explicit boundaries:** platform, hardware, network, AI and storage access go through versioned, capability-gated adapters.
4. **Compatibility before novelty:** preserve MBIN2 v2 and legacy 16-bit readers; any new format requires versioning, golden fixtures, migration and rollback.
5. **Measured optimization:** establish reproducible baselines before tuning; publish workload, device, toolchain, flags and raw results.
6. **Incremental adoption:** reuse canonical modules and contracts; no duplicate parser, IR, VM, asset registry, scheduler or provider framework.
7. **Accessible engineering:** concise syntax, discoverable IDE workflows, clear diagnostics, touch/keyboard ergonomics and progressive disclosure.
8. **Safe defaults:** bounded inputs, execution fuel, memory, concurrency, cancellation, permissions and secret handling.
9. **Low-end support as a design constraint:** Android 5.0/API 21 is the configured product floor (`minSdk 21`); emulator install/launch is covered by CI, while physical ARMv7/ARM64, thermal, battery and soak acceptance remain.
10. **Open ecosystem:** stable documented APIs, reproducible packages, provenance, license compliance and migration paths.

## 2. Historical references and lessons

| Reference | Historically useful idea | Adopt in MungilEngine | Do not copy |
|---|---|---|---|
| Oberon / Project Oberon | Small, understandable language, compiler, OS and tooling designed as one coherent system | Clear subsystem ownership, compact module interfaces, integrated compiler/tooling, transparent end-to-end builds | A new OS or wholesale language/runtime rewrite |
| Forth | Tiny kernels, interactive development, extensible execution, hardware-near control | Minimal runtime profile, compact instruction experiments, REPL and embedded/cross-compile workflows | Postfix-only modern syntax or weakened safety |
| Smalltalk | Live objects, integrated debugger, inspectable environment | Runtime inspection, live preview, hot reload and reversible IDE sessions | Unbounded live mutation or a second object/runtime model |
| Plan 9 | Uniform resource model, namespaces, network-transparent services, 9P | Resource adapters and consistent local/remote resource API; MCP remains a separate adapter | Replacing OS filesystems, HTTP or MCP with a universal protocol |
| BeOS | Concurrency and multimedia designed around responsive pipelines | Bounded task scheduling, cancellation, streaming media and latency/underrun instrumentation | Assuming real-time guarantees on unsupported hosts |
| AmigaOS | Hardware-aware graphics/audio acceleration and efficient DMA-oriented pipelines | Capability-probed GPU/DSP/SIMD paths with portable scalar fallback | Direct hardware coupling in the language core |
| Lisp Machines | Language, runtime, tools and AI-oriented workflows designed together | Structured AST/IR tooling, inspectable execution, AI tools constrained by typed APIs and reversible changes | Dedicated hardware assumptions or unrestricted code execution |

These are design references, not a ranking of historical products. Their market outcomes had multiple causes; do not reduce them to a single claim that “better technology lost”.

## 3. Existing MungilEngine ownership map

Extend canonical components; verify current paths and interfaces before implementation.

| Concern | Existing owner / evidence | Direction |
|---|---|---|
| Language frontend and Typed IR | src/engine/mungilLang.ts and language tests | Keep as the sole semantic frontend; add features only with typed-IR and backend fixtures |
| Bytecode, verifier and bounded VM | src/engine/bytecode.ts, MBIN2 v2 contracts | Preserve semantics and bounds; measure before changing encoding |
| Compact artifact accounting | src/engine/mungilCompact.ts, measureMgc1Size() and multi-target size helpers | Extend existing measurement path; do not create another size-report API |
| WASM and C99 | Existing WAT/WASM backend, host ABI and portable-core | Keep targets distinct and publish exact feature conformance |
| Android | Kotlin/Compose app and Android adapters | `minSdk 21` configured; retain guarded API fallbacks and verify physical low-end devices |
| Engine runtime and diagnostics | Existing lifecycle, rendering, audio and Android Runtime Diagnostics | Reuse telemetry and lifecycle owners; add scheduler only where gaps are demonstrated |
| AI and MCP | Existing provider registry, server routes and MCP router | Keep secrets server-side; AI actions remain permission-bounded, transactional and auditable |
| Assets and resources | Existing AssetRegistry/importer/storage contracts | Extend adapters; do not create a parallel registry or storage owner |

The current compact-size helper compares MGC1 and MBIN2 container sizes after bytecode verification. It does not establish compiler, runtime, RAM, startup or cross-target performance superiority.

## 4. Dependency-ordered implementation phases

### Phase 0 — Repository and evidence audit (first)

- Re-read current main, open PRs/issues, architecture, technical contracts and exact-head CI before each batch.
- Inventory canonical owners and existing partial implementations for compiler, VM, debugger/IDE, scheduler, media, resource access and AI.
- Mark each candidate EXISTS, PARTIAL, MISSING, BLOCKED or NEEDS DEVICE/PRODUCTION EVIDENCE.
- Capture baseline artifact sizes, startup, throughput, allocations, peak/steady memory, frame-time percentiles, audio underruns and build times where applicable.
- Record target hardware, OS/API, toolchain, flags, workload, warm/cold state and raw output.
- Do not make speculative parity claims or duplicate existing functionality.

**Exit gate:** ownership map, baseline corpus and blocker inventory reviewed; no implementation starts against an ambiguous or competing contract.

### Phase 1 — Compact, deterministic execution core

Inspired by Oberon and Forth.

- Audit source → AST → semantic checks → Typed IR → verify/optimize/verify → lowering → MBIN2 → verifier → bounded VM.
- Add tiny/portable/balanced/debug profiles only after each has explicit semantics and tests.
- Reuse reachability and existing module graph for safe dead-code elimination; preserve observable behavior and verifier metadata.
- Measure code, data, linked helpers, metadata, package bytes, peak compile memory, startup and execution separately.
- Evaluate compact encoding or threaded-execution experiments behind opt-in prototypes; retain MBIN2 v2 as compatibility baseline.
- Keep heap, reflection, dynamic loading, threads and ambient OS access opt-in and capability-gated.
- Add deterministic build manifests with compiler version, semantics version, target, feature set and source/module hashes.

**Exit gate:** reproducible benchmark improvement on a representative corpus with unchanged golden behavior, bounded resources and no legacy format regression.

### Phase 2 — Live development environment

Inspired by Smalltalk and Oberon.

- Audit current editor, debugger, diagnostics and runtime lifecycle before adding features.
- Design one inspectable runtime-session model with bounded object/scene inspection.
- Add hot reload only for explicitly reloadable state; define state migration and rollback on failure.
- Provide live preview, source-to-runtime navigation, breakpoints/step/trace where the current VM supports them.
- Keep inspection metadata optional in release artifacts and prevent inspector access from bypassing runtime capabilities.
- Make touch and keyboard interactions consistent, undoable and accessible.

**Exit gate:** repeatable edit → preview → inspect → rollback flow; no leaked handles, stale state or cross-session data access.

### Phase 3 — Unified resource access and interoperability

Inspired by Plan 9.

- Define a narrow, versioned resource interface over existing filesystem, AssetRegistry, HTTP, storage, MCP and provider adapters.
- Use explicit schemes/capabilities, per-operation permissions, cancellation, deadlines, size limits and provenance.
- Keep local and remote resources distinguishable in diagnostics and policy.
- Reuse MCP for agent/tool interoperability; do not create MRP as a replacement for MCP, HTTP or OS filesystem APIs.
- Add deterministic mocks and offline behavior for tests.

**Exit gate:** approved local or remote adapters work without bypassing authorization, quota or provenance controls.

### Phase 4 — Adaptive concurrency and multimedia

Inspired by BeOS and AmigaOS.

- Audit existing frame loop, audio lifecycle, worker use, cancellation and resource disposal.
- Define a bounded scheduler contract: queue capacity, priority, fairness, cancellation, deadlines, back-pressure and deterministic single-thread fallback.
- Keep simulation fixed-step and independent from rendering, network and AI latency.
- Use streaming and zero-copy only where ownership/lifetime are explicit and measurements show benefit.
- Add capability-probed GPU/DSP/SIMD paths with scalar fallback; never assume optional device features exist.
- Reuse Android Runtime Diagnostics and measure telemetry overhead.

**Exit gate:** no unbounded queues; cancellation and shutdown are reliable; frame/audio latency and memory improve or stay within measured baseline; fallback tests pass.

### Phase 5 — AI-native engineering workflow

Inspired by Lisp Machines.

- Expose typed AST/IR, project graph, diagnostics and test actions through permission-scoped tools rather than arbitrary shell/code execution.
- Require plan → preview/diff → approval for destructive actions → execute → verify → rollback.
- Record provenance, tool inputs, model/provider, generated changes and test evidence without logging secrets.
- Keep inference outside deterministic simulation and compiler semantics.
- Reuse provider registry, MCP and quotas; no parallel agent framework unless an ownership gap is proven.

**Exit gate:** AI changes are inspectable, policy-bounded, reversible and validated by project tests.

### Phase 6 — Engineering SDK and ecosystem

- Stabilize versioned APIs for geometry, math, CAD/EDA, graphics, audio, video, IO, packages and platform capabilities.
- Prefer pure algorithms in portable core; host/device integration stays behind adapters.
- Require package hashes, licenses, capability declarations, dependency limits and reproducible builds.
- Provide concise docs, examples, migration guides and conformance fixtures.
- Expand only after core/runtime and cross-target parity gates pass.

**Exit gate:** an external developer can create, build, test and distribute a sample project using documented interfaces without private implementation knowledge.

## 5. Cross-cutting quality and efficiency rules

- One owner per canonical contract; no parallel implementations without a written migration plan.
- Small focused PRs; parallel work only when ownership and dependencies do not overlap.
- Add regression tests with behavior changes; use property, differential, fuzz and golden tests at parser/IR/bytecode/ABI boundaries.
- Use deterministic fixtures and fixed seeds; report flaky tests rather than silently retrying until green.
- Prefer data-oriented layouts and allocation reuse only after profiling; avoid premature pooling and unsafe micro-optimizations.
- Enforce input, memory, stack, instruction, queue, output and time budgets.
- Preserve source maps and diagnostics in development; strip only optional metadata from release artifacts.
- Keep Android API 21 as the configured minimum; exact emulator install/launch is a CI gate, while dependency/runtime audit and physical-device proof remain required.
- Keep security, license, supply-chain, accessibility and migration review in every release gate.
- A green documentation-only check does not imply implementation readiness or deployment.

## 6. First execution batch and current disposition

**Started in this change:**
- Add this historical-technology adoption plan as a maintained companion to the master roadmap.
- Link it from the canonical documentation index.
- Preserve current main, existing PRs, bytecode formats and subsystem owners.

**Next implementation batch (after Phase 0 audit):**
1. Reconcile compiler/runtime status against source and tests.
2. Extend the existing canonical size/benchmark corpus rather than introducing a duplicate harness.
3. Select one small, measurable runtime/compiler improvement with a golden regression test.
4. Open a focused implementation PR and require exact-head CI.

**Not claimed:** live Smalltalk-style IDE, new MRP protocol, real-time scheduler, new JIT/native backend, full API 21 support, or universal performance superiority.

## 7. Primary reference material

- Project Oberon, ETH Zürich: https://www.projectoberon.com/
- Project Oberon book and source materials: https://people.inf.ethz.ch/wirth/ProjectOberon/
- Forth standards and documentation: https://forth-standard.org/
- The Early History of Smalltalk, ACM: https://dl.acm.org/doi/10.1145/234286.1057828
- Plan 9 from Bell Labs, papers and manuals: https://9p.io/sys/doc/
- Be Book / BeOS API reference archive: https://www.haiku-os.org/legacy-docs/bebook/
- Amiga Hardware Reference Manual archive: https://archive.org/details/Amiga_Hardware_Reference_Manual_3rd_Edition
- Lisp Machine historical material: https://bitsavers.org/pdf/mit/cadr/

Historical source code must not be copied without independent provenance, license compatibility, security review and a documented reason to port it. Prefer implementing the underlying idea against MungilEngine's own contracts.
