# Project Overview

## Purpose

MungilEngine aims to connect game authoring, gameplay/runtime foundations, AI-assisted creation and asset workflows in one inspectable repository. Its differentiating engineering direction is a typed Mungil Language pipeline with portable execution targets, rather than a claim to replace every mature game engine today.

## Platform composition

| Area | Technology / responsibility |
|---|---|
| Web Studio | React, TypeScript, Vite, browser runtime and Three.js preview |
| Android host | Kotlin, Jetpack Compose, Android lifecycle/input/audio and capability-gated graphics |
| Backend | Express API with Vercel and Cloud Run entrypoints |
| Portable core | C99 implementation for selected bounded, portable operations |
| WebAssembly | Narrow adapter/host ABI for selected portable functionality |
| AI integration | Optional provider adapters, prompt planning and deterministic local fallback |

These are separate platform hosts. Shared contracts and fixtures define only the behavior actually tested across targets.

## Main capability areas

- 2D, 2.5D and 3D scene/runtime foundations.
- Scene, tilemap and pixel-sprite authoring foundations.
- Movement, gameplay, collision, physics, NPC and enemy-AI systems.
- Mungil Language frontend, typed IR, MBIN2 v2 and selected C99/WASM execution paths.
- Prompt planning, procedural content generation and optional external AI providers.
- Asset intake, validation, preview, staging, registry and project archive workflows.
- Android and browser runtime integrations.

## What the project does not claim

The presence of a subsystem does not mean every workflow is complete on every platform. Full editor parity, all-format lossless conversion, universal provider availability, production security acceptance, physical low-end device performance and parity across all execution targets require their own evidence.

## Repository map

- `src/`: Web Studio, browser runtime and TypeScript engine modules.
- `app/`: Android host and engine implementation.
- `api/`, `server.ts`: backend routes and server entrypoint.
- `contracts/`: canonical cross-platform contracts and fixtures.
- `portable-core/`: C99 core, native tests and WASM adapter.
- `bindings/`: language interoperability adapters/SDKs.
- `stdlib/`: Mungil Language standard-library modules.
- `docs/`: maintained architecture, contracts, operations and roadmap documents.

See [Architecture](Architecture.md) for subsystem ownership and [Live status](../ROADMAP_AND_STATUS.md) for verified current work.
