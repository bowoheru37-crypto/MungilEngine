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
| [Mungil math, numerics and number theory](MUNGILLANG_MATH_AND_NUMERICS.md) | One reference for the TypeScript math API, Mungil i32 source library, portable C99 linear algebra/numerics/uint64 number theory and the proposed math ABI v2 boundary |
| [Development and quality](DEVELOPMENT_AND_QUALITY.md) | Build commands, CI, Android toolchain, security controls, testing and performance evidence |
| [Diagnostics and observability](DIAGNOSTICS_AND_OBSERVABILITY.md) | Unified bounded event contract, cross-platform adapters and Android runtime telemetry with API 21 support and evidence limits |
| [Roadmap and status](ROADMAP_AND_STATUS.md) | Single live baseline, implementation layers, open PRs, blockers, dependency order and acceptance criteria |
| [Engineering history](ENGINEERING_HISTORY.md) | Consolidated dated milestones and verified repository decisions without duplicate audit snapshots |
| [Engine consolidation decisions](ENGINE_CONSOLIDATION_DECISIONS.md) | Canonical repository choice, subsystem ownership, donor policy, asset identity/residency boundaries and cross-platform parity gaps |
| [Backend and Vercel operations](BACKEND_AND_VERCEL.md) | Server architecture, credentials, shared quotas, token provisioning, deployment policy and Vercel/Cloud Run failover |
| [AI provider setup and rotation](AI_PROVIDER_SETUP_AND_ROTATION.md) | Current adapter truth, free-tier/paid classification, reserved task pools, environment status and prerequisites before enabling rotation |
| [Cloud Run disaster recovery](CLOUD_RUN_DISASTER_RECOVERY.md) | Backup-host provisioning, Workload Identity Federation, image build, deployment and recovery operations |
| [Vercel testing and release gates](VERCEL_TESTING_AND_RELEASE_GATES.md) | Isolated sandbox, exact-head CI, preview/production smoke strategy and release acceptance |
| [Research and provenance](RESEARCH_AND_PROVENANCE.md) | Engine comparisons, external references, archive/Godot reviews and historical engineering decisions |
| [Repository maintenance](REPOSITORY_MAINTENANCE.md) | Source-document migration map, cleanup rules and safe merged-branch retirement |

## Component-specific references

- [Mungil AI Development Center](ai/MUNGIL_AI_DEVELOPMENT_CENTER.md) — unified provider registry, free-first model routing, credentials, privacy, failover and validation boundaries.

- [LM Studio TypeScript SDK and local provider integration](ai/LM_STUDIO_INTEGRATION.md)
- [AI evaluation fixtures](ai/eval/README.md) describes the JSONL prompt corpus and its use in regression tests.
- [Portable-core WASM adapter](../portable-core/README-WASM.md) describes the CMake/Emscripten build and narrow browser ABI.
- [Qolbu AI Academy](QOLBU_AI_ACADEMY.md) documents the education-oriented product surface.
- [Meta Muse Prompt Director](ai/META_PROMPT_DIRECTOR.md) describes the optional Meta Model API provider, bounded prompt package, MCP route, server-only credentials and validation.

## Source of truth

Implementation is defined by code, tests, CI and current GitHub PR/issue state. Documentation explains those contracts and must not override executable evidence. A historical audit is not a current status report. A PR head is not a merged feature. Performance targets are not measurements.

Updated 10 December 2026 (Asia/Jakarta).

## Procedural drawing and art construction

- [Features and assets](FEATURES_AND_ASSETS.md) is the canonical repository reference for the implemented asset pipeline and the staged procedural-detail roadmap. A separate constructive-drawing reference file is not currently present in the repository.
