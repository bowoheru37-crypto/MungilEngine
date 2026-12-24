# Documentation

This directory contains maintained product, architecture, implementation-contract, operations and research documentation. Use this index to find the canonical owner for each subject; do not copy a specification into a second document.

## Canonical product and engineering documents

- Project Wiki / onboarding guide | [Wiki source pages](wiki/Home.md) | Explanatory navigation only; canonical contracts and live status remain in their existing documents. |

| Subject | Canonical owner | Boundary |
|---|---|---|
| Repository entry point and quick start | [Root README](../README.md) | Product overview and getting started; detailed contracts live in their subject documents. |
| Documentation map and ownership | This document | Navigation and source-of-truth rules only. |
| Platform architecture and subsystem ownership | [Architecture](ARCHITECTURE.md) | System boundaries, lifecycle, data flow and integration ownership. |
| Frozen engine and wire contracts | [Engine Technical Contracts](ENGINE_TECHNICAL_CONTRACTS.md) | Existing language/VM, MBIN2 v2, WASM Host ABI v1, C99 ABI v1, scene, renderer, asset and provider contracts. |
| Mungil language and domain-library architecture | [Domain Standard Library](MUNGILLANG_DOMAIN_STANDARD_LIBRARY.md) | Language/type-system evolution, optional module model, capability boundaries and platform strategy; not the math API inventory. |
| Deterministic Mungil semantics and seeded RNG | [Determinism and RNG v1](MUNGILLANG_DETERMINISM_AND_RNG_V1.md) | Fixed xorshift32 contract, cross-target golden vectors, and explicit MBIN2/aggregate-type boundaries. |
| Polyglot interoperability and language SDKs | [Polyglot Interoperability v1](MUNGIL_POLYGLOT_INTEROPERABILITY_V1.md) and [Python SDK](../bindings/python/README.md) | Canonical WASM/C ABI integration strategy, Python ctypes reference adapter, per-language wrapper rules, ownership, security and conformance; distinguishes experimental SDKs from released runtimes. |
| Native portable-core C ABI | [Native C ABI v1](MUNGIL_NATIVE_C_ABI_V1.md) | Implemented opaque-handle C ABI for portable world/entity operations, bounded serialization and native integration smoke tests. |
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
| Current execution status (single live status owner) | [Roadmap and Status](ROADMAP_AND_STATUS.md) | The only canonical live PR/issue/CI/release status record. Dated continuation audits are historical evidence, not parallel status dashboards. |
| Latest audit evidence | [Audit checkpoint — 24 December 2026](AUDIT_CHECKPOINT_2026-12-24.md) | Evidence and corrective actions for the latest mainline CI failures and open PR/issue inventory; does not replace the live status owner. |
| Product and engineering priorities | [Master Product Roadmap](MASTER_PRODUCT_ROADMAP.md) | Product direction, stable work-package definitions and dependency order; links to live status instead of duplicating it. |
| Research and provenance | [Research and Provenance](RESEARCH_AND_PROVENANCE.md) | External references, comparisons and historical design rationale. |
| Repository maintenance | [Repository Maintenance](REPOSITORY_MAINTENANCE.md) | Documentation migration, cleanup and branch-retirement policy. |
| World Engine implementation plan | [World Engine Implementation Roadmap](MUNGIL_WORLD_ENGINE_IMPLEMENTATION_ROADMAP.md) | Canonical world-system inventory, implementation evidence, integration contracts and staged delivery. |
| Qolbu AI Academy | [Qolbu AI Academy](QOLBU_AI_ACADEMY.md) | Evidence-based in-app teaching, curriculum, research and source-provenance rules. |
| Historical technology lessons | [Historical Technology Adoption Roadmap](HISTORICAL_TECHNOLOGY_ADOPTION_ROADMAP.md) | Historical design lessons mapped to current subsystem owners and staged adoption. |
| Legacy World Engine roadmap | [World Engine Roadmap redirect](MUNGIL_WORLD_ENGINE_ROADMAP.md) | Compatibility pointer to the canonical implementation roadmap; do not extend in parallel. |

## AI, creative and workflow references

- [Mungil AI Development Center](ai/MUNGIL_AI_DEVELOPMENT_CENTER.md) — provider registry, model routing, credentials, privacy, failover and validation boundaries.
- [Procedural PBR Surface Maps](PROCEDURAL_PBR_SURFACES.md) — deterministic CPU-side base-color, normal, roughness and metalness DataTextures.
- [Production-Grade Prompt Generator Standard](ai/PROMPT_GENERATOR_MATURITY_STANDARD.md) — normative generator lifecycle, artifact quality, evaluation and release acceptance; owns maturity definitions.
- [Game Prompt Workflow Operating Model](ai/GAME_PROMPT_WORKFLOW_OPERATING_MODEL.md) — canonical prompt-to-playable stages, stage ownership, validation and evidence flow.
- [Unified Game Production Pipeline](ai/UNIFIED_GAME_PRODUCTION_PIPELINE.md) — concise cross-subsystem data-flow/integration contract; does not redefine prompt quality or stage acceptance.
- [Game Prompt Generation Playbook](ai/GAME_PROMPT_GENERATION_PLAYBOOK.md) — advisory prompt composition and creative direction; not a competing runtime or acceptance specification.
- [Prompt Template System](ai/PROMPT_TEMPLATE_SYSTEM.md) — modality-specific reusable prompt templates and request shapes.
- [Image Generation Providers](ai/IMAGE_GENERATION_PROVIDERS.md) — implemented image-generation route and provider-specific runtime contract.
- [Google AI Studio integration](ai/GOOGLE_AI_STUDIO_GAME_PROMPT_INTEGRATION.md) — GitHub Sync operating guidance and Gemini credential/runtime boundaries.
- [Constructive Drawing Reference](ai/CONSTRUCTIVE_DRAWING_REFERENCE.md) — procedural drawing and visual construction techniques.
- [AI evaluation corpus](ai/eval/README.md) — machine-readable prompt fixtures and regression evaluation.
- [LM Studio integration](ai/LM_STUDIO_INTEGRATION.md) — dependency-free local-model HTTP/SSE integration status; not a reason to restore retired SDK/Zod dependencies.
- [Meta Prompt Director](ai/META_PROMPT_DIRECTOR.md) — implementation-specific bounded prompt planning/provider endpoint, subordinate to the canonical pipeline.

## Security and identity contracts

- [Provider Vault Security and Migration Contract](security/PROVIDER_VAULT_SECURITY_AND_MIGRATION_CONTRACT.md) — normative target design for Firebase-owned personal provider credentials, encrypted storage, route migration, key rotation and acceptance.
- [Provider Vault Migration Gates](PROVIDER_VAULT_MIGRATION_GATES.md) — current source audit and ordered migration/rollback gates; records what is still missing, without replacing the target contract.
- [Provider Vault Firebase Identity Boundary](PROVIDER_VAULT_FIREBASE_AUTH.md) — implemented identity endpoint, token/session checks and its narrow scope; not vault CRUD or provider-secret storage.
- [Durable MCP OAuth Storage Contract](security/OAUTH_DURABLE_STORE_CONTRACT.md) — independent persistence/atomicity contract for MCP OAuth sessions and tokens; not the Firebase Provider Vault.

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

Updated 20 December 2026 (Asia/Jakarta).

### AI generation procedures

- [Procedural Workflow Reference and Adoption Standard](ai/PROCEDURAL_WORKFLOW_REFERENCE_ADOPTION.md) — audited source-code references, canonical owners, DAG execution, retries/idempotency, checkpoints, approval, QA integrity and staged adoption.

