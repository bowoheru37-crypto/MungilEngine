# Documentation

This directory contains maintained product, architecture, implementation-contract, operations and research documentation. Use this index to find the canonical owner for each subject; do not copy a specification into a second document.

## Canonical product and engineering documents

| Subject | Canonical owner | Boundary |
|---|---|---|
| Repository entry point and quick start | [Root README](../README.md) | Product overview and getting started; detailed contracts live in their subject documents. |
| Documentation map and ownership | This document | Navigation and source-of-truth rules only. |
| Platform architecture and subsystem ownership | [Architecture](ARCHITECTURE.md) | System boundaries, lifecycle, data flow and integration ownership. |
| Frozen engine and wire contracts | [Engine Technical Contracts](ENGINE_TECHNICAL_CONTRACTS.md) | Existing language/VM, MBIN2 v2, WASM Host ABI v1, C99 ABI v1, scene, renderer, asset and provider contracts. |
| Mungil language and domain-library architecture | [Domain Standard Library](MUNGILLANG_DOMAIN_STANDARD_LIBRARY.md) | Language/type-system evolution, optional module model, capability boundaries and platform strategy; not the math API inventory. |
| Math ABI design and mathematics roadmap | [Math ABI v2 Plan](MUNGILLANG_MATH_ABI_V2_PLAN.md) | Proposed numeric profiles, typed values, full discipline-to-workload map, delivery classes, priority and conformance gates. |
| Current math implementation evidence and gaps | [Math M0 API Inventory](MUNGILLANG_MATH_M0_API_INVENTORY.md) | Evidence-backed status by implementation surface and remaining work; no duplicate function catalogue. |
| TypeScript math reference behavior | [Math Reference v1](MUNGILLANG_MATH_V1.md) | Host-side TypeScript API, semantics and explicit non-claims. |
| C99 numerical integration and root finding | [Portable Numerics v1](MUNGILLANG_NUMERICS_V1.md) | C99 API, algorithms, budgets, failure behavior and tests. |
| C99 fixed-size linear algebra | [Portable Linear Algebra v1](MUNGILLANG_LINEAR_ALGEBRA_V1.md) | Mat4 determinant/inverse/transform implementation and numerical limits. |
| C99 number theory | [Portable Number Theory v1](MUNGILLANG_NUMBER_THEORY_V1.md) | uint64 arithmetic and primality implementation; explicitly not cryptography. |
| Mungil source number-theory module | [Mungil Number Theory Source v1](MUNGILLANG_MATH_STDLIB_V1.md) | std.math.number_theory source module and current Typed IR/WAT/C99/MBIN2 boundaries. |
| Mungil C99 backend | [C99 Backend v1](MUNGILLANG_C99_BACKEND_V1.md) | Compiler/backend pipeline and supported lowering semantics. |
| Compact language/container format | [MGC1 format](MUNGILLANG_COMPACT_FORMAT_MGC1.md) | MGC1 wire format only; does not redefine MBIN2 v2. |
| Language portability and artifact size | [Language Portability and Size](MUNGIL_LANGUAGE_PORTABILITY_AND_SIZE.md) | Runtime profiles, portability and reproducible size accounting. |
| Features and asset formats | [Features and Assets](FEATURES_AND_ASSETS.md) | Product capabilities, asset workflows and format support. |
| Development, verification and quality | [Development and Quality](DEVELOPMENT_AND_QUALITY.md) | Toolchains, CI, test classes, security and release acceptance. |
| Current execution status | [Roadmap and Status](ROADMAP_AND_STATUS.md) | Current baseline, active PRs/issues, blockers and acceptance order. |
| Latest continuation log | [Continuation Audit — 16 December 2026](CONTINUATION_AUDIT_2026-12-16.md) | Dated evidence snapshot for main, PR/issue state, exact-head CI and dependency-ordered development stages. |
| Product and engineering priorities | [Master Product Roadmap](MASTER_PRODUCT_ROADMAP.md) | Product direction, priority packages and dependency order. |
| Research and provenance | [Research and Provenance](RESEARCH_AND_PROVENANCE.md) | External references, comparisons and historical design rationale. |
| Repository maintenance | [Repository Maintenance](REPOSITORY_MAINTENANCE.md) | Documentation migration, cleanup and branch-retirement policy. |
| World Engine implementation plan | [World Engine Implementation Roadmap](MUNGIL_WORLD_ENGINE_IMPLEMENTATION_ROADMAP.md) | Canonical world-system inventory, implementation evidence, integration contracts and staged delivery. |

| Qolbu AI Academy | [Qolbu AI Academy](QOLBU_AI_ACADEMY.md) | Evidence-based in-app teaching, curriculum, research and source-provenance rules. |
| Historical technology lessons | [Historical Technology Adoption Roadmap](HISTORICAL_TECHNOLOGY_ADOPTION_ROADMAP.md) | Historical design lessons mapped to current subsystem owners and staged adoption. |
| Legacy World Engine roadmap | [World Engine Roadmap redirect](MUNGIL_WORLD_ENGINE_ROADMAP.md) | Compatibility pointer to the canonical implementation roadmap; do not extend in parallel. |

## AI, creative and workflow references

- [Mungil AI Development Center](ai/MUNGIL_AI_DEVELOPMENT_CENTER.md) — provider registry, model routing, credentials, privacy, failover and validation boundaries.
- [Procedural PBR Surface Maps](PROCEDURAL_PBR_SURFACES.md) — deterministic CPU-side base-color, normal, roughness and metalness DataTextures.
- [Production-Grade Prompt Generator Standard](ai/PROMPT_GENERATOR_MATURITY_STANDARD.md) — normative lifecycle, artifact acceptance, evaluation gates, maturity vocabulary and OSS reference assessment.
- [Prompt Template System](ai/PROMPT_TEMPLATE_SYSTEM.md) — modality-specific reusable prompt contracts.
- [Game Prompt Generation Playbook](ai/GAME_PROMPT_GENERATION_PLAYBOOK.md) — prompt composition and production guidance.
- [Game Prompt Workflow Operating Model](ai/GAME_PROMPT_WORKFLOW_OPERATING_MODEL.md) — canonical prompt-to-playable stages, validation and evidence gates.
- [Unified Game Production Pipeline](ai/UNIFIED_GAME_PRODUCTION_PIPELINE.md) — production-stage integration.
- [Google AI Studio integration](ai/GOOGLE_AI_STUDIO_GAME_PROMPT_INTEGRATION.md) — provider integration and credential boundaries.
- [Constructive Drawing Reference](ai/CONSTRUCTIVE_DRAWING_REFERENCE.md) — procedural drawing and visual construction guidance.
- [AI evaluation corpus](ai/eval/README.md) — prompt fixtures and regression evaluation.
- [LM Studio integration](ai/LM_STUDIO_INTEGRATION.md) — local model provider integration.
- [Meta Prompt Director](ai/META_PROMPT_DIRECTOR.md) — bounded prompt planning and provider orchestration.

## Platform, deployment and operations

- [Android Runtime Diagnostics](ANDROID_RUNTIME_DIAGNOSTICS.md) — local device telemetry, privacy and performance evidence.
- [Backend Provider: Vercel](BACKEND_PROVIDER_VERCEL.md) — serverless backend adapter and deployment controls.
- [Vercel Testing and Release Gates](VERCEL_TESTING_AND_RELEASE_GATES.md) — preview, production and release verification.
- [Cloud Run Disaster Recovery](CLOUD_RUN_DISASTER_RECOVERY.md) and [Multi-platform Failover DR](MULTI_PLATFORM_FAILOVER_DR.md) — recovery architecture and operational procedures.
- [GitHub Actions History and Policy](GITHUB_ACTIONS_HISTORY_AND_POLICY.md) — CI workflow policy and audit trail.
- [Operations: GitHub Environments](operations/GITHUB_ENVIRONMENTS.md) — environment protection and deployment approvals.
- [Portable-core WASM adapter](../portable-core/README-WASM.md) — CMake/Emscripten build and narrow browser ABI.

## Source-of-truth and maintenance rules

1. **Code and tests define implemented behavior.** A design document, roadmap, issue or PR does not prove an implementation exists.
2. **One canonical owner per contract.** Other documents link to that owner and state only the local integration consequence.
3. **Separate status from specification.** The Math M0 inventory records evidence and gaps; the Math ABI plan defines proposed future behavior; implementation references describe only existing code.
4. **Separate frozen contracts from proposals.** MBIN2 v2, WASM Host ABI v1, C99 ABI v1 and existing language semantics must not be silently redefined by roadmap documents.
5. **No duplicated live status snapshots.** Current PR/issue/CI status belongs in the live roadmap or GitHub. Dated continuation audits remain historical evidence and must be labeled as such.
6. **Targets are not measurements.** Performance, size, compatibility and device support claims require reproducible evidence.
7. **Retire by redirect, not by silent deletion.** When two documents overlap, choose the canonical owner, move unique material there, replace the secondary content with a short scope/redirect notice, and preserve history.
8. **Update this index when ownership changes.** Every maintained subject document should be discoverable here.

Implementation is defined by source, tests, CI and current GitHub PR/issue state. Historical audits do not override current repository evidence.

Updated 16 December 2026 (Asia/Jakarta).

### AI generation procedures

- [Procedural Workflow Reference and Adoption Standard](ai/PROCEDURAL_WORKFLOW_REFERENCE_ADOPTION.md) — audited source-code references, canonical owners, DAG execution, retries/idempotency, checkpoints, approval, QA integrity and staged adoption.



### ChatGPT Library integration

See [ChatGPT Library Integration Audit](CHATGPT_LIBRARY_INTEGRATION_AUDIT_2026-12-16.md) for package-by-package adoption boundaries and the current dependency/build blockers.
