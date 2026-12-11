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
| [Mungil number theory source library v1](MUNGILLANG_MATH_STDLIB_V1.md) | Optional Mungil i32 GCD and integer square-root module with Typed IR, WAT and C99 conformance |
| [Mungil World Engine implementation roadmap](MUNGIL_WORLD_ENGINE_IMPLEMENTATION_ROADMAP.md) | Canonical 11-layer/51-system inventory, evidence-based status, mobile tiers, integration contracts, security, validation and dependency-ordered execution |
| [Development and quality](DEVELOPMENT_AND_QUALITY.md) | Build commands, CI, Android toolchain, security controls, testing and performance evidence |
| [Android runtime diagnostics](ANDROID_RUNTIME_DIAGNOSTICS.md) | Local bounded frame, memory, CPU, thermal, battery, network and operation telemetry with export and evidence limits |
| [Roadmap and status](ROADMAP_AND_STATUS.md) | Current baseline, open PRs, blockers, ordered work packages and acceptance criteria |
| [Research and provenance](RESEARCH_AND_PROVENANCE.md) | Engine comparisons, external references, archive/Godot reviews and historical engineering decisions |
| [Repository maintenance](REPOSITORY_MAINTENANCE.md) | Source-document migration map, cleanup rules and safe merged-branch retirement |

## Component-specific references

- [Mungil AI Development Center](ai/MUNGIL_AI_DEVELOPMENT_CENTER.md) — unified provider registry, free-first model routing, credentials, privacy, failover and validation boundaries.

- [LM Studio TypeScript SDK and local provider integration](ai/LM_STUDIO_INTEGRATION.md)
- [AI evaluation fixtures](ai/eval/README.md) describes the JSONL prompt corpus and its use in regression tests.
- [Portable-core WASM adapter](../portable-core/README-WASM.md) describes the CMake/Emscripten build and narrow browser ABI.
- [Vercel backend deployment](BACKEND_PROVIDER_VERCEL.md) describes the serverless Express adapter, public backend URL switching and production deployment controls.
- [Vercel testing and release gates](VERCEL_TESTING_AND_RELEASE_GATES.md) records the canonical Vercel project, protected-preview testing strategy, environment blockers, release checks and active dependency order.
- [Android Runtime Diagnostics](ANDROID_RUNTIME_DIAGNOSTICS.md) defines the mobile telemetry schema, local retention, privacy boundary and low-end-device acceptance plan.
- [Meta Muse Prompt Director](ai/META_PROMPT_DIRECTOR.md) describes the optional Meta Model API provider, bounded prompt package, MCP route, server-only credentials and validation.

## Source of truth

Implementation is defined by code, tests, CI and current GitHub PR/issue state. Documentation explains those contracts and must not override executable evidence. A historical audit is not a current status report. A PR head is not a merged feature. Performance targets are not measurements.

Updated 10 December 2026 (Asia/Jakarta).

## Procedural drawing and art construction

- [Constructive Drawing Reference Library](./ai/CONSTRUCTIVE_DRAWING_REFERENCE.md) — gesture, proportion, mass construction, perspective, anatomy, structure, materials and category-aware procedural drawing for figures, animals, creatures, plants, buildings, furniture, vehicles and objects.

- [Mungil portable linear algebra v1](MUNGILLANG_LINEAR_ALGEBRA_V1.md) — fixed-size Mat4 determinant, scaled-pivot inverse and homogeneous point transform.

- [Mungil portable numerics v1](MUNGILLANG_NUMERICS_V1.md) — bounded allocation-free C99 quadrature and root finding, numerical semantics, limits and research references.
- [Mungil portable number theory v1](MUNGILLANG_NUMBER_THEORY_V1.md) — compact unsigned 64-bit arithmetic, overflow behavior, modular operations and deterministic primality testing.

- [MungilEngine Prompt Template System](ai/PROMPT_TEMPLATE_SYSTEM.md) defines reusable modality-specific prompt contracts.

## Game prompt workflow

- [Game Prompt-to-Playable Operating Model](ai/GAME_PROMPT_WORKFLOW_OPERATING_MODEL.md) — staged workflow, canonical code owners, validation, efficiency and evidence gates.
- [MungilEngine Game Prompt Workflow Skill](../.agents/skills/mungilengine-game-prompts/SKILL.md) — reusable instructions and prompt templates for ChatGPT-assisted game generation.

- [Google AI Studio game prompt integration](ai/GOOGLE_AI_STUDIO_GAME_PROMPT_INTEGRATION.md) — GitHub Sync, Gemini runtime credentials, secure secrets and workflow acceptance.
