# MungilEngine

MungilEngine is a compact, mobile-first 2D/2.5D/3D game creation and runtime project. It prioritizes deterministic behavior, bounded resource use, offline-capable authoring, validated assets and explicit platform adapters.

**Canonical source:** [bowoheru37-crypto/MungilEngine](https://github.com/bowoheru37-crypto/MungilEngine), branch `main`.  
**Product target:** Android 5.0/API 21+, browser/PWA and portable C99/WASM. API 21 remains under acceptance testing; current main declares Android `minSdk 21`.  
**Release status:** HOLD. PR #315's bounded i32 number-theory additions and PR #319's Cloud Run Node 24 runtime alignment are now merged to main. Hosted Vercel/Cloud Run readiness now fails closed when server authentication or shared quotas are missing. Production remains blocked because the three Vercel token/Redis values are empty and direct health requests hit the Vercel Security Checkpoint. See the [live roadmap and acceptance checklist](docs/ROADMAP_AND_STATUS.md).

## Qolbu AI Academy

Qolbu AI Academy is the education-oriented product surface built on MungilEngine. See [Qolbu AI Academy](docs/QOLBU_AI_ACADEMY.md) for its dedicated scope and status.

## Architecture

- **Language and execution:** bounded Mungil lexer/parser, typed scalar IR, verifier/optimizer, legacy bytecode compatibility, MBIN2 v2 VM and separate WebAssembly backend.
- **Game runtime:** scene/gameplay, movement, AI, physics, animation, audio and rendering foundations with bounded queues and explicit lifecycle ownership.
- **Content pipeline:** validated image/3D/audio/media import, asset registry, archive safety and deterministic project packaging.
- **AI and integrations:** optional local/cloud provider adapters, server-side credentials and capability-gated integrations.
- **Platforms:** browser/PWA, Android and portable C99/WASM through platform-specific adapters.

Capabilities are implemented in tested subsets. The roadmap documents incomplete integrations and does not imply that every listed high-end game feature is already implemented.

## Development quick start

Requirements: Node.js 24.x and Bun compatible with the committed lockfile.

```sh
bun install --frozen-lockfile
bun run dev
```

Validation:

```sh
bun run test
bun run lint
bun run build
bun run validate:cloudrun
```

Use the Android Gradle project and its CI workflows for Android-specific unit, build, R8 and emulator validation. API 21 support is not accepted until both debug and minified release APKs install and launch on the API 21 emulator.

## Documentation

Start with the [documentation index](docs/README.md).

| Topic | Canonical reference |
|---|---|
| Roadmap, current status and release gates | [ROADMAP_AND_STATUS.md](docs/ROADMAP_AND_STATUS.md) |
| Architecture and subsystem ownership | [ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Language, bytecode, VM and runtime contracts | [ENGINE_TECHNICAL_CONTRACTS.md](docs/ENGINE_TECHNICAL_CONTRACTS.md) |
| AI, gameplay, animation and assets | [FEATURES_AND_ASSETS.md](docs/FEATURES_AND_ASSETS.md) |
| Build, security, CI and quality | [DEVELOPMENT_AND_QUALITY.md](docs/DEVELOPMENT_AND_QUALITY.md) |
| Research and provenance | [RESEARCH_AND_PROVENANCE.md](docs/RESEARCH_AND_PROVENANCE.md) |
| Repository and branch maintenance | [REPOSITORY_MAINTENANCE.md](docs/REPOSITORY_MAINTENANCE.md) |

## Operating principles

1. Inspect canonical code and call sites before changing an implementation.
2. Reuse subsystem owners and versioned contracts; do not create parallel runtimes.
3. Preserve user changes, legacy formats and platform compatibility.
4. Bound untrusted input, memory, concurrency, execution time, archives and generated output.
5. Keep secrets server-side; Origin/CORS checks are not user authentication.
6. Validate exact PR heads and post-merge main separately.
7. Report source CI, deployment, provider and physical-device evidence separately.
8. Prefer measured low-end-device improvements over feature or benchmark claims without evidence.

## Current release blockers

- Backend identity/tenant authorization and live multi-instance shared quota verification; Vercel `MUNGIL_API_TOKEN`, `MUNGIL_REDIS_REST_URL` and `MUNGIL_REDIS_REST_TOKEN` are empty.
- LM Studio SDK/Zod dependency advisory remediation without an incompatible override.
- API 21 minified release emulator acceptance and physical low-end device profiling.
- Compiler/backend semantic parity and complete subsystem contract fixtures.
- Authenticated production smoke on the canonical Vercel project and Cloud Run failover configuration.

See the [live status and ordered work packages](docs/ROADMAP_AND_STATUS.md) for exact PR/issue disposition and DONE/PARTIAL/IN PROGRESS/BLOCKED/NEEDS VERIFICATION.
