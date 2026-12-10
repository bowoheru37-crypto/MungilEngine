# Documentation

This folder contains maintained engineering documentation. Historical RUN reports and overlapping design drafts have been consolidated into the category documents below. Git history retains the previous source documents.

## Canonical documents

| Document | Contents |
|---|---|
| [Architecture](ARCHITECTURE.md) | Platform boundaries, subsystem ownership, data flow, lifecycle and cross-platform integration rules |
| [Features and assets](FEATURES_AND_ASSETS.md) | Studio workflow, prompt/AI, gameplay, NPCs, humanoids, asset formats and Asset Workshop |
| [Technical contracts](ENGINE_TECHNICAL_CONTRACTS.md) | Mungil language/VM, save/container formats, C99 core, math, scene graph, renderer and WASM ABI |
| [Mungil domain standard library](MUNGILLANG_DOMAIN_STANDARD_LIBRARY.md) | Versioned mathematics, geometry, calculus, graphics, audio, CAD/EDA, IO, IDE/SDK and cross-platform expansion roadmap |
| [Mungil language compactness and portability](MUNGIL_LANGUAGE_PORTABILITY_AND_SIZE.md) | MGC1/MBIN2 size accounting, modular runtime, capability ABI, backend conformance and reproducible size benchmarks |
| [Historical technology adoption roadmap](HISTORICAL_TECHNOLOGY_ADOPTION_ROADMAP.md) | Lessons from Oberon, Forth, Smalltalk, Plan 9, BeOS, AmigaOS and Lisp Machines, mapped to dependency-ordered MungilEngine phases |
| [Mungil math ABI v2 plan](MUNGILLANG_MATH_ABI_V2_PLAN.md) | Proposed numeric profiles, typed-value families, backend conformance gates and dependency-ordered mathematics roadmap |
| [Mungil math reference](MUNGILLANG_MATH_V1.md) | Finite-safe vector/matrix/quaternion, geometry, trigonometry and bounded numerical calculus reference API |
| [Mungil number theory source library v1](MUNGILLANG_MATH_STDLIB_V1.md) | Optional Mungil i32 number-theory library: GCD, integer square root, modular arithmetic, factorial and binomial with Typed IR/WAT/C99 generation |
| [Development and quality](DEVELOPMENT_AND_QUALITY.md) | Build commands, CI, Android toolchain, security controls, testing and performance evidence |
| [Android runtime diagnostics](ANDROID_RUNTIME_DIAGNOSTICS.md) | Local bounded frame, memory, CPU, thermal, battery, network and operation telemetry with export and evidence limits |
| [Roadmap and status](ROADMAP_AND_STATUS.md) | Single live baseline, implementation layers, open PRs, blockers, dependency order and acceptance criteria |
| [Engineering history](ENGINEERING_HISTORY.md) | Consolidated dated milestones and verified repository decisions without duplicate audit snapshots |
| [Engine consolidation decisions](ENGINE_CONSOLIDATION_DECISIONS.md) | Canonical repository choice, subsystem ownership, donor policy, asset identity/residency boundaries and cross-platform parity gaps |
| [Repository maintenance](REPOSITORY_MAINTENANCE.md) | Source-document migration map, cleanup rules and safe merged-branch retirement |
| [Backend and Vercel operations](BACKEND_AND_VERCEL.md) | Server architecture, credentials, shared quotas, token provisioning, deployment policy and Vercel/Cloud Run failover |
| [Cloud Run disaster recovery](CLOUD_RUN_DISASTER_RECOVERY.md) | Backup-host provisioning, Workload Identity Federation, image build, deployment and recovery operations |
| [Vercel testing and release gates](VERCEL_TESTING_AND_RELEASE_GATES.md) | Isolated sandbox, exact-head CI, preview/production smoke strategy and release acceptance |
| [Research and provenance](RESEARCH_AND_PROVENANCE.md) | Engine comparisons, external references, archive/Godot reviews and historical engineering decisions |
| [Repository maintenance](REPOSITORY_MAINTENANCE.md) | Source-document migration map, cleanup rules and safe merged-branch retirement |

## Component-specific references

- [Mungil AI Development Center](ai/MUNGIL_AI_DEVELOPMENT_CENTER.md) — unified provider registry, free-first model routing, credentials, privacy, failover and validation boundaries.

- [LM Studio TypeScript SDK and local provider integration](ai/LM_STUDIO_INTEGRATION.md)
- [AI evaluation fixtures](ai/eval/README.md) describes the JSONL prompt corpus and its use in regression tests.
- [Portable-core WASM adapter](../portable-core/README-WASM.md) describes the CMake/Emscripten build and narrow browser ABI.
- [Backend and Vercel operations](BACKEND_AND_VERCEL.md) describes the serverless Express adapter, public backend URL switching and production deployment controls.
- [Vercel testing and release gates](VERCEL_TESTING_AND_RELEASE_GATES.md) defines the isolated sandbox, exact-head CI, preview and production smoke strategy.
- [Cloud Run disaster recovery](CLOUD_RUN_DISASTER_RECOVERY.md) defines backup-host provisioning, Workload Identity Federation, image build, deployment and recovery operations.
- [Qolbu AI Academy](QOLBU_AI_ACADEMY.md) documents the education-oriented product surface.
- [Meta Muse Prompt Director](ai/META_PROMPT_DIRECTOR.md) describes the optional Meta Model API provider, bounded prompt package, MCP route, server-only credentials and validation.

## Source of truth

Implementation is defined by code, tests, CI and current GitHub PR/issue state. Documentation explains those contracts and must not override executable evidence. A historical audit is not a current status report. A PR head is not a merged feature. Performance targets are not measurements.

Updated 10 December 2026 (Asia/Jakarta).

## Procedural drawing and art construction

- [Constructive Drawing Reference Library](./ai/CONSTRUCTIVE_DRAWING_REFERENCE.md) — gesture, proportion, mass construction, perspective, anatomy, structure, materials and category-aware procedural drawing for figures, animals, creatures, plants, buildings, furniture, vehicles and objects.

- [Mungil portable linear algebra v1](MUNGILLANG_LINEAR_ALGEBRA_V1.md) — fixed-size Mat4 determinant, scaled-pivot inverse and homogeneous point transform.

- [Mungil portable numerics v1](MUNGILLANG_NUMERICS_V1.md) — bounded allocation-free C99 quadrature and root finding, numerical semantics, limits and research references.
- [Mungil portable number theory v1](MUNGILLANG_NUMBER_THEORY_V1.md) — compact unsigned 64-bit arithmetic, overflow behavior, modular operations and deterministic primality testing.
