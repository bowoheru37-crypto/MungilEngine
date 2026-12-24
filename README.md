# MungilEngine

<p align="center">
  <strong>A source-first game creation platform built around one portable runtime direction.</strong>
</p>

<p align="center">
  <a href="https://github.com/bowoheru37-crypto/MungilEngine">Repository</a> ·
  <a href="https://mungil-engine.vercel.app/">Web Studio</a> ·
  <a href="docs/ROADMAP_AND_STATUS.md">Roadmap & repository status</a> ·
  <a href="docs/MASTER_PRODUCT_ROADMAP.md">Product roadmap</a>
</p>

**MungilEngine brings game authoring, AI-assisted creation, asset workflows, and a portable execution stack into one evolving project.** It combines a React/TypeScript Web Studio and browser runtime, a Kotlin/Jetpack Compose Android host, an Express API, and a portable C99/WebAssembly core. Its distinctive technical direction is **Mungil Language → typed compilation pipeline → MBIN2 bytecode → C99/WASM execution adapters**, with shared behavior governed by versioned contracts rather than duplicated platform engines.

The goal is practical: make it easier to move from a game idea to a structured project, inspectable assets, and an executable experience—while keeping the underlying systems understandable, testable, and adaptable.

> **Repository checkpoint — 24 December 2026.** Canonical `main`: `7d07c3e4cac1f72b4c8a4de10e2f14c19db3924b`. Latest mainline evidence: Web/TypeScript CI [51534441868](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51534441868) fails during Bun 1.4.5 frozen install for Node 22/24/26; Cloud Run image build [51534441895](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51534441895) fails at the same lockfile step. `bun.lock` still lists `@lmstudio/sdk`, absent from the current manifest; `package.json` declares `glob: 14.0.9`. Do not restore the retired SDK or weaken frozen-lockfile enforcement. Android workflow [51534441916](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51534441916) completed, but Android build, instrumentation and API 21 jobs were skipped by path classification; this is not a fresh Android/API 21 pass. GitHub Pages [51534439979](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51534439979) and Gradle dependency submission [51534439724](https://github.com/bowoheru37-crypto/MungilEngine/actions/runs/51534439724) passed. Three PRs are open: #677 (Draft; 132 commits ahead, 3 behind, 21 overlapping paths unresolved), #679 (Draft; rebased onto current main, exact-head Web/Cloud Run checks blocked by the lockfile), and #680 (Draft; documentation branch rebased onto current main). Thirteen issues remain open. Production remains **HOLD**. See [Audit checkpoint 24 December 2026](docs/AUDIT_CHECKPOINT_2026-12-24.md) for evidence.

---

## Why MungilEngine?

Most game-development workflows involve several separate concerns: a visual editor, runtime code, asset conversion, build tooling, platform integration, and sometimes AI-assisted content creation. MungilEngine is being developed around the connections between those concerns.

Its value proposition is not that it already replaces every mature engine. It is that it explores a focused combination of capabilities in a single, inspectable codebase:

- **A language and execution path designed for the project.** Mungil Language, typed compiler infrastructure, MBIN2 v2, C99, and WebAssembly provide a coherent route from source-level game logic toward portable execution.
- **Web and Android development in one repository.** The Web Studio/browser runtime and Kotlin Android host share a contract-oriented architecture while retaining platform-specific implementations.
- **AI-assisted creation with explicit boundaries.** Prompt planning, provider routing, procedural generation foundations, and artifact validation are designed to work with existing engine contracts—not to bypass them.
- **Asset workflows treated as an engineering problem.** File intake is bounded and validated; previews are isolated; imports are staged; project archives are deterministic where implemented.
- **A codebase intended to be extended carefully.** Existing parsers, registries, runtimes, and pipelines remain the canonical owners. New work should extend those owners instead of introducing competing copies.

If you want a mature, production-proven engine with a large ecosystem today, compare the alternatives below carefully. If you want to explore or contribute to an integrated AI-assisted workflow and a portable language/runtime stack, MungilEngine is worth evaluating.

## What is in the project?

### 1. Game engine and authoring foundations

- 2D, 2.5D, and 3D scene/runtime foundations.
- Scene authoring, tilemap and pixel-sprite workflows.
- Input, transforms, colliders, physics/gameplay systems, camera and rendering foundations.
- Existing genre templates and art-style presets.
- Procedural character, mesh, terrain, audio, and content-generation foundations.
- Browser gameplay runtime and Three.js-based 3D preview.
- Android application host built with Kotlin and Jetpack Compose.

These are evolving engine systems, not a claim that every editor tool, genre, rendering feature, or runtime behavior is complete or equivalent on every host.

### 2. Mungil Language and portable execution

MungilEngine is not simply a game editor with a custom scripting label. Its language/runtime work is a central architectural investment.

- Typed Mungil Language compiler pipeline and existing typed intermediate representation.
- **MBIN2 v2** bytecode and the existing verifier/assembler/VM execution path.
- **C99 portable core** for compact, host-oriented native components.
- **WebAssembly backend/adapter with WASM Host ABI v1**.
- Deterministic Q8.8 3D geometry intrinsics, including `dot3q` and `dist3sq_q`, integrated through existing compiler/evaluator/backend owners.
- Reproducible host-native C99 corpus measurement and binary WASM size reporting in the existing benchmark workflow.

The project preserves bytecode and host ABI versions unless a separately reviewed migration is approved. Cross-target parity is measured through contracts and fixtures; it is not inferred from the presence of multiple backends.

### 3. AI-assisted and procedural creation

- Prompt planning and concept-to-project/game-spec foundations.
- Provider-neutral AI request routing with capability-bounded adapters.
- Deterministic local fallback and artifact validation foundations.
- Procedural image, sprite, character, mesh, terrain, music, and game-content workflows.
- Existing autonomous generation orchestration and production-run foundations.

AI output is treated as generated input that must be validated. Provider availability, model quality, rate limits, credentials, cost, and supported capabilities vary. The project does not promise that every prompt can already produce a complete, shippable game without human review.

### 4. Asset Workshop and project I/O

The existing Asset Registry, intake, staging, and project archive owners provide a foundation for safer asset handling.

**Implemented and covered by focused tests on the current development line:**

- ZIP intake with path normalization, traversal/collision checks, per-file and aggregate budgets, and atomic staging behavior.
- PNG chunk-stream validation, including CRC, ordering, palette, IDAT, and IEND checks.
- Bounded BMP structure and pixel-array validation; PR #561 adds 16-bit/32-bit `BI_BITFIELDS` preview decoding with validated channel masks and explicit alpha handling.
- Bounded animated GIF parsing and lazy multi-frame RGBA compositing, including disposal modes 2/3, frame delay/loop metadata, canvas reuse, and decoder lifecycle controls.
- Asset Workshop GIF timeline controls: Play/Pause, Step, Restart, and reduced-motion behavior.
- SVG sanitization that repeatedly removes dangerous nested constructs and fails closed if sanitization does not converge.
- Package-relative GLB/glTF companion resolution and OBJ/MTL reference checks; external resource escapes are rejected rather than fetched implicitly.
- Project ZIP import that verifies exact asset bytes and coordinates asset persistence with project-document commit/rollback.
- Deterministic project archive defaults and stable archive ordering for the covered export path.
- Offline queue reconciliation and same-session local retry without silently overwriting conflicting asset bytes.

**Important boundaries:** secure resumable remote upload/download, durable cross-session asset bytes when IndexedDB is unavailable, complete scene/dependency round trips, full FBX fidelity, native Android/desktop parity, and physical low-memory device acceptance remain open work. A recognized file format is not automatically editable, losslessly convertible, or fully supported.

See the [Asset I/O Production Contract](docs/ASSET_IO_PRODUCTION_CONTRACT.md) for detailed limits, security policy, and acceptance gates.

### 5. Backend and integration foundations

- Express-based API and deployment entrypoints for Vercel and Cloud Run.
- Firebase-backed identity/cloud-save integration foundations.
- Upstash-backed quota and provider/identity storage components.
- MCP routing and protocol foundations.
- GitHub Actions workflows for Web/TypeScript, Android scope/build/instrumentation, CodeQL, dependency review, and container smoke testing.

Source code and CI coverage do not prove that production secrets, external services, multi-instance persistence, authorization policies, or authenticated deployment paths are correctly configured. See the release gates in the [live roadmap](docs/ROADMAP_AND_STATUS.md).

---

## How MungilEngine compares

The following is a **positioning comparison**, not a benchmark or a claim of feature parity. It compares each project's publicly documented strengths with the role MungilEngine is currently pursuing. Competitor features evolve; consult their official documentation for current details.

| Project | Established strength | MungilEngine's different emphasis | Where the alternative is ahead today |
|---|---|---|---|
| [Godot](https://godotengine.org/features/) | Mature integrated 2D/3D editor, scene workflow, scripting, broad export targets, open development | Mungil Language/MBIN2 with C99 and WASM adapters, plus an AI-assisted creation pipeline in the same repository | Editor maturity, documentation, community, platform export breadth, and proven production usage |
| [Unity](https://unity.com/products/unity-engine) | Broad commercial ecosystem, extensive tooling/services, large platform reach, established production workflows | A source-focused, project-specific language/runtime stack and integrated web/Android development foundations | Asset Store and partner ecosystem, mature production tooling, platform reach, and large talent pool |
| [Unreal Engine](https://www.unrealengine.com/unreal-engine-5) | High-end real-time 3D rendering, Nanite/Lumen, Blueprint visual scripting, advanced animation and world tools | A lighter, inspectable portable-language/runtime direction and browser-oriented creation workflows | High-end rendering, AAA production features, cinematic tools, and mature large-world workflows |
| [Defold](https://defold.com/) | Lightweight all-in-one editor/runtime, Lua workflow, fast builds, broad deployment targets | A typed custom language and MBIN2/C99/WASM execution direction, with AI-assisted authoring foundations | Mature integrated editor, streamlined build/deployment, established platform support, and production track record |
| [Bevy](https://bevy.org/) | Rust-first data-driven ECS, parallel scheduling, extensible 2D/3D renderer | A game-focused language/runtime pipeline that targets C99 and WASM while maintaining separate platform hosts | Rust ecosystem, ECS maturity, parallel scheduling, and a strong systems-programming community |
| [PlayCanvas](https://playcanvas.com/products/engine) | Browser-native 3D engine, WebGL/WebGPU, visual editor, collaborative web workflow | A broader repository scope combining web authoring, Android host foundations, Mungil Language, MBIN2, and C99/WASM | WebGPU rendering maturity, web 3D tooling, editor collaboration, and browser graphics specialization |

### The practical distinction

MungilEngine should be evaluated on the combination it is building—not on a claim that it wins every category:

1. **Language/runtime ownership:** the project is developing its own typed language and bytecode path rather than relying solely on a general-purpose scripting layer.
2. **Portable implementation strategy:** C99 and WebAssembly are explicit targets, with versioned host contracts and conformance work.
3. **Creation-to-runtime integration:** prompt planning, procedural content, asset staging, and runtime foundations are developed within the same repository.
4. **Asset safety and reproducibility:** bounded parsing, explicit package resolution, byte verification, rollback, and deterministic archive behavior receive dedicated engineering attention.
5. **Inspectable architecture:** contributors can trace the implementation and its acceptance tests instead of relying only on marketing-level feature labels.

These are architectural differentiators and development priorities. They are not proof that MungilEngine currently outperforms competitors in frame rate, rendering quality, export coverage, stability, or production scale.

---

## Who should evaluate MungilEngine?

- **Game creators and technical artists** interested in a combined authoring, procedural-generation, and asset workflow.
- **Engine and language developers** interested in typed compilation, bytecode execution, C99 portability, and WebAssembly integration.
- **Web developers** exploring browser-based game creation and runtime systems.
- **Android developers** interested in a Kotlin host and shared engine contracts.
- **AI tooling developers** exploring validated prompt-to-artifact workflows and provider-independent integration.
- **Open-source evaluators and contributors** who want to inspect the implementation, tests, roadmap, and unresolved engineering work before adopting it.

For a project that must ship immediately on a platform or requires a mature specialist feature, benchmark MungilEngine against established alternatives before committing production scope.

## Architecture at a glance

```text
                 CREATION & AUTHORING
       Web Studio · Scene Tools · Prompt Planning
             Asset Workshop · Generators
                         |
                         v
              CANONICAL PROJECT CONTRACTS
        Project/GameSpec · Scene/Entity · Assets
           Simulation · Runtime · Build Manifest
                         |
                         v
                  MUNGIL LANGUAGE
             Typed Compiler / Existing IR
                         |
                         v
                    MBIN2 v2
              Existing Verifier / VM
                         |
               +---------+---------+
               |                   |
               v                   v
          C99 Portable Core     WebAssembly
                               Host ABI v1
               |                   |
               +---------+---------+
                         |
                         v
               PLATFORM INTEGRATIONS
          Android Host · Browser Runtime
               API / Deployment Hosts
```

This diagram is a conceptual view of the intended integration boundaries. It does not imply that every subsystem is complete or that all hosts currently have identical feature coverage. The canonical contracts and implementations in the repository remain authoritative.

### Repository map

| Path | Responsibility |
|---|---|
| `app/src/main/java/ai/mungil/engine/` | Android engine/domain implementation |
| `app/src/main/java/com/example/` | Android application, Compose screens, and host integration |
| `app/src/test/java/` | JVM and contract tests |
| `src/`, `index.html`, `vite.config.ts` | Web Studio, browser runtime, and TypeScript adapters |
| `server.ts`, `api/`, `Dockerfile`, `vercel.json` | API and deployment entrypoints |
| `public/`, `scripts/`, `stdlib/` | Static assets, build/import tooling, and language modules |
| `contracts/`, `portable-core/` | Shared contracts, portable implementation, and tests |
| `docs/` | Architecture, production contracts, roadmap, and quality policy |

---

## Getting started

### Requirements

- Node.js **24.x** for the JavaScript/TypeScript toolchain.
- [Bun](https://bun.sh/) for the repository's frozen dependency install and scripts.
- JDK/Android SDK versions compatible with the checked-in Gradle wrapper for Android work.
- A C99-capable compiler and CMake for portable-core work where required by the relevant target.

### Web Studio and API

```sh
git clone https://github.com/bowoheru37-crypto/MungilEngine.git
cd MungilEngine

bun install --frozen-lockfile
bun run dev
```

Run the repository checks:

```sh
bun run lint
bun run test
bun run build
bun run verify:no-zod
bun run verify:env
```

The environment verifier requires the variables specified by the repository's runtime contract. Do not put production secrets in source control, README examples, screenshots, or issue comments. Use the safe variable names and setup guidance in [`.env.example`](.env.example) and the deployment documentation.

### Android

```sh
./gradlew :app:assembleDebug
./gradlew :app:testDebugUnitTest
```

**Android compatibility status:** the current Android app configuration declares `minSdk 21`. The repository records API 21 emulator install/launch/smoke acceptance for debug and minified release APKs (PR #307). Physical low-end device performance, ARMv7/ARM64 coverage, long-run lifecycle, memory/thermal/battery profiling, and broader API 21–23 validation remain open. Emulator acceptance is not a guarantee of stable performance on every API 21 device. See [issue #265](https://github.com/bowoheru37-crypto/MungilEngine/issues/265).

### Portable core and language

Use the existing build definitions, test fixtures, and CI workflows in `portable-core/`, `contracts/`, and `scripts/`. Do not create a parallel compiler, VM, asset registry, or host ABI to experiment with a new backend. Any change to MBIN2 or WASM Host ABI requires an explicit compatibility review and conformance evidence.

---

## Quality, security, and release discipline

MungilEngine treats correctness and trust boundaries as product features:

- Validate file content and structure, not just file extensions or MIME labels.
- Bound file sizes, dimensions, frame counts, archive expansion, and parser allocations before expensive work.
- Keep imported content isolated; do not execute untrusted scripts or fetch arbitrary package references during preview.
- Stage imports before committing them to the canonical registry or project document.
- Verify bytes and roll back failed project/asset transactions where the implemented workflow supports it.
- Keep secrets server-side and apply authorization at the resource boundary; CORS is not authorization.
- Preserve versioned contracts, bytecode compatibility, and regression fixtures.
- Distinguish a passed check from a skipped check. CI is not a production deployment or physical-device certification.

### Known limitations and active work

The project is actively developed. The following items must not be represented as finished:

- **Production security and release acceptance — #110:** live authenticated readiness, durable OAuth/session behavior, multi-instance Redis, user/tenant/project authorization, CSRF/edge protections, provider billing limits, and production secret/runtime verification remain release gates.
- **Canonical contracts and typed language — #113/#114:** cross-target golden fixtures, deterministic semantics, serialization, and replay parity continue to evolve.
- **Asset I/O — #328:** approved Firebase Storage bucket/rules/emulator tests and a reviewed server adapter are prerequisites for secure resumable remote transfer. Full scene/dependency round trips, durable cross-session bytes, format-fidelity reports, FBX strategy, native adapters, and physical-device acceptance remain open.
- **Android compatibility — #265/#353:** `minSdk` is 21 and API 21 emulator smoke acceptance is recorded; physical low-end device performance, ABI coverage, lifecycle/resource profiling, and remaining toolchain/device evidence are still open.
- **MCP conformance — #121:** transport-level interoperability, streaming/resumption/cancellation, and security acceptance remain in progress.
- **AI provider and generation acceptance — #183/#382/#386:** capability parity, end-to-end generation quality, durable run journal/replay/resume, and provider-specific operational limits require further validation.

The production release disposition is **HOLD** until the security and runtime acceptance gates are independently verified. See the [Roadmap and Repository Status](docs/ROADMAP_AND_STATUS.md) for the latest evidence and issue-by-issue status.

---

## Contributing

Contributions are most useful when they close a specific, reproducible gap.

1. Read the [Development and Quality Policy](docs/DEVELOPMENT_AND_QUALITY.md), [Master Product Roadmap](docs/MASTER_PRODUCT_ROADMAP.md), and relevant architecture/production contract.
2. Check existing issues, pull requests, and canonical owners before proposing a new subsystem.
3. Describe the defect or capability gap, expected behavior, compatibility impact, and acceptance tests.
4. Keep changes focused. Extend the existing parser, registry, runtime, compiler, adapter, or orchestrator owner; do not add a duplicate implementation.
5. Run relevant tests and report exact commands/results. Identify skipped platform jobs explicitly.
6. Do not include secrets, generated binaries, unrelated formatting churn, or unverified performance claims.

For substantial work, open or update an issue before implementing a broad architectural change.

## Project status and references

- [Roadmap and Repository Status](docs/ROADMAP_AND_STATUS.md)
- [Master Product Roadmap](docs/MASTER_PRODUCT_ROADMAP.md)
- [Asset I/O Production Contract](docs/ASSET_IO_PRODUCTION_CONTRACT.md)
- [Development and Quality Policy](docs/DEVELOPMENT_AND_QUALITY.md)
- [Continuation Audit](docs/CONTINUATION_AUDIT_2026-12-16.md)
- [Issue #110 — Security and release acceptance](https://github.com/bowoheru37-crypto/MungilEngine/issues/110)
- [Issue #265 — Android API 21 compatibility](https://github.com/bowoheru37-crypto/MungilEngine/issues/265)
- [Issue #328 — Unified Asset I/O](https://github.com/bowoheru37-crypto/MungilEngine/issues/328)

---

## Official competitor references

- [Godot — Features](https://godotengine.org/features/)
- [Unity — Engine](https://unity.com/products/unity-engine)
- [Unreal Engine 5 — Overview](https://www.unrealengine.com/unreal-engine-5)
- [Unreal Engine — Licensing](https://www.unrealengine.com/license)
- [Defold — Product overview](https://defold.com/product/)
- [Bevy Engine](https://bevy.org/)
- [PlayCanvas — Engine](https://playcanvas.com/products/engine)

*Competitor descriptions are summarized from official product/documentation pages. They are included to help readers choose the right tool, not to imply endorsement or identical feature sets.*
