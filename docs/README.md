# Documentation

This directory contains the maintained engineering documentation. Each subject has one canonical home; implementation truth remains in source code, tests, CI and current GitHub state. Historical snapshots are summarized in [Engineering history](ENGINEERING_HISTORY.md) and retained in Git history rather than copied into new status reports.

## Canonical documents

| Subject | Canonical document | Scope |
|---|---|---|
| Product roadmap and live status | [Roadmap and status](ROADMAP_AND_STATUS.md) | Product direction, dependency order, active PR/issues, release gates and execution checklist |
| Architecture | [Architecture](ARCHITECTURE.md) | Platform boundaries, subsystem ownership, data flow, lifecycle and integration rules |
| Engine contracts | [Technical contracts](ENGINE_TECHNICAL_CONTRACTS.md) | Mungil language, AST/IR, bytecode, VM, save/container formats, C99, math, scene and WASM ABI |
| Features and assets | [Features and assets](FEATURES_AND_ASSETS.md) | Game creation, AI, gameplay, NPCs, animation, media and asset pipeline |
| Development and quality | [Development and quality](DEVELOPMENT_AND_QUALITY.md) | Toolchains, CI, security, testing, performance and release acceptance |
| Research and provenance | [Research and provenance](RESEARCH_AND_PROVENANCE.md) | External references, engine comparisons, archive reviews and engineering decisions |
| Repository maintenance | [Repository maintenance](REPOSITORY_MAINTENANCE.md) | Documentation migration, safe cleanup and merged-branch retirement |

## Specialized technical references

- [Android runtime diagnostics](ANDROID_RUNTIME_DIAGNOSTICS.md) — bounded device/frame/memory/thermal diagnostics and physical-device evidence requirements.
- [Mungil domain standard library](MUNGILLANG_DOMAIN_STANDARD_LIBRARY.md) — versioned mathematics, geometry, simulation, media, engineering and IO API roadmap.
- [Mungil language portability and size](MUNGIL_LANGUAGE_PORTABILITY_AND_SIZE.md) — MGC1/MBIN2 size accounting and backend conformance.
- [Mungil math ABI v2 plan](MUNGILLANG_MATH_ABI_V2_PLAN.md), [math reference](MUNGILLANG_MATH_V1.md), [portable numerics](MUNGILLANG_NUMERICS_V1.md), [linear algebra](MUNGILLANG_LINEAR_ALGEBRA_V1.md) and [number theory](MUNGILLANG_NUMBER_THEORY_V1.md).
- [Historical technology adoption](HISTORICAL_TECHNOLOGY_ADOPTION_ROADMAP.md) — lessons from Oberon, Forth, Smalltalk, Plan 9, BeOS, AmigaOS and Lisp Machines.
- [Backend and Vercel](BACKEND_PROVIDER_VERCEL.md), [Vercel deployment policy](VERCEL_DEPLOYMENT_POLICY.md), [Cloud Run disaster recovery](CLOUD_RUN_DISASTER_RECOVERY.md) and [multi-platform failover](MULTI_PLATFORM_FAILOVER_DR.md).
- [Free provider setup](FREE_PROVIDER_SETUP.md) and the specialist guides under `ai/` and `integrations/`.

## Source-of-truth policy

- Code and executable tests define implemented behavior.
- Versioned contracts define compatibility; roadmap documents do not override them.
- A PR head is not a merged feature. A passing source workflow is not production deployment evidence.
- Empty environment variables are placeholders, not working integrations.
- Performance targets are not measurements. Record device, workload, quality tier, thermal state and test duration.
- Do not create another dated status snapshot or a second document for a subject already owned above.

Updated 10 December 2026 (Asia/Jakarta).
