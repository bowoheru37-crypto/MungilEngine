# MUNGIL Engine — Architecture Audit & Hardening Plan (Run34)

Date: 2026-11-30
Baseline: `main` at `9376d36f57b019b38dfae73653b42fe1ee805b70`
Working branch: `fix/run34-foundation-hardening`

## 1. Scope and audit method

This is a source-level audit of the current GitHub repository, not a claim that every subsystem has been executed or benchmarked. The repository currently combines a native Android/Kotlin + Jetpack Compose application, a game simulation and rendering layer, a custom bytecode VM, procedural audio and asset generators, deterministic local AI, optional local LLM adapters, and an optional remote multimedia gateway.

The audit is deliberately incremental: preserve existing public constructors, data contracts, screens, saves, and offline functionality. Do not remove historical ZIPs/assets or merge branches based only on filenames. Every migration requires provenance, dependency, license, compatibility, and regression checks.

## 2. Verified baseline facts

- Android application module: namespace `com.example`; application id `com.aistudio.mungilengine.kxqmzv`.
- Build configuration: compile/target SDK 36, min SDK 24, Java 17, AGP 9.1.1, Kotlin 2.2.21, Compose BOM 2025.05.00.
- CI currently runs JVM unit tests and assembles/uploads a debug APK. It does not run instrumentation tests or physical-device performance tests.
- README describes a native Kotlin/Compose studio, game simulation, scene/physics tools, procedural audio, generators, local AI/MCP, save/import, and bytecode VM.
- README records 7 of 16 MCP actions as having local handlers; planned actions are disabled rather than reported as successful.
- Local AI architecture is tiered: deterministic/offline rules and retrieval first; optional local inference; optional cloud only by explicit opt-in.
- Local LLM documentation explicitly states that the Android app currently talks to an external loopback llama.cpp-compatible server. It does not yet package, start, or supervise the native inference runtime or model weights.
- Multimedia generation has a provider-neutral contract and gateway adapter. The gateway, provider implementations, secure credential storage, media-byte download, gallery persistence, and asset-manager handoff remain incomplete.
- The documented Android minimum is API 24 (Android 7.0), not Android 5.0/API 21. Lowering it is not safe without a dependency/API compatibility audit.

## 3. Immediate defect fixed in this branch

### Multimedia gateway transport hardening

The original HTTP adapter:
- accepted any string beginning with `https://`, rather than validating the parsed origin;
- allowed arbitrary base paths and could construct unexpected endpoint URLs;
- followed redirects by default, which could forward Authorization headers to a redirect destination;
- read the full response into memory before truncating it, so the nominal response cap did not cap memory consumption;
- did not cap prompt, reference-count, or request-body size at the adapter boundary;
- accepted arbitrary completed-output URL schemes.

The Run34 patch:
- parses and validates the gateway origin, rejects userinfo/query/fragment/path, and requires HTTPS remotely;
- limits cleartext HTTP to exact loopback/emulator-development hosts;
- disables redirects;
- bounds request and response bytes while reading;
- validates job identifiers, prompt sizes, and reference counts;
- accepts completed output URLs only over HTTPS or the explicit local-development hosts;
- retains the existing provider interface and generation-state contract.

This is source-level hardening. The CI run must pass before it is considered verified; gateway integration tests and Android device tests are still required.

## 4. Architecture target

Use a layered, capability-driven architecture. The diagram is logical: it does not require an immediate physical module split.

```text
Studio UI (Compose) / Game UI
          |
Presentation state + navigation + accessibility
          |
Application services / workflows / job coordinator
          |
Stable domain contracts (scene, assets, audio, AI, export)
          |
Engine runtime
  |-- lifecycle + deterministic fixed-step simulation
  |-- scene graph + transforms + collision/physics
  |-- render abstraction (Canvas2D first; optional GPU backends)
  |-- audio scheduler + bounded PCM/native backend
  |-- asset registry + streaming + cache budgets
  |-- bytecode format + verifier + sandboxed VM
  |-- deterministic AI planner + retrieval + provider adapters
          |
Platform adapters
  |-- Android APIs / SAF / lifecycle / WorkManager
  |-- network transport / local loopback inference
  |-- optional remote generation gateway
          |
Build, CI, tests, profiling, provenance and release controls
```

### Required invariants

1. Game simulation and rendering never wait for network or model inference.
2. Deterministic Tier 0 AI remains functional offline and with no model installed.
3. Model output, imported saves, bytecode, assets, and gateway responses are untrusted input.
4. No remote API secret is embedded in APK, source, logs, or generated artifacts.
5. Optional backends are capability-probed and explicitly enabled; no false READY state or silent provider fallback.
6. Every expensive operation has time, memory, byte, queue, and cancellation bounds.
7. Renderer and audio backends degrade gracefully according to device capabilities.
8. File format/API changes require versioning, migration tests, and backward compatibility.
9. All third-party code, model weights, datasets, fonts, sounds, and 2D/3D assets require a recorded license and provenance.
10. Performance claims require release-build measurements on physical target devices.

## 5. Work packages and acceptance gates

### WP0 — Repository, dependency and supply-chain baseline
- Inventory every source set, build plugin, dependency, binary asset, archive, workflow and branch.
- Add dependency locking/verification and an SBOM workflow only after generating and reviewing real dependency metadata.
- Add secret scanning, license/provenance checks, reproducible build metadata, artifact hashes, and release signing separation.
- Keep ZIP/asset cleanup on hold until duplicate hashes, embedded source uniqueness, and references are checked.

Gate: clean CI, dependency inventory, license report, SBOM, secret scan, archive provenance manifest.

### WP1 — Binary, bytecode and data foundation
- Specify byte order, integer widths, opcode encoding, operand validation, version/magic, checksums, maximum program size, maximum steps, and deterministic overflow semantics.
- Add a verifier before execution; reject unknown opcodes, truncated instructions, invalid operands, malformed containers and excessive resource requests.
- Keep the existing VM API as a compatibility facade while introducing versioned internal format contracts.
- Harden RLE unpacking against odd/truncated pairs, zero runs, oversized expansion, and malformed UTF-8.
- Fuzz parser/decoder boundaries and use golden byte fixtures for compatibility.

Gate: unit/property/fuzz tests, deterministic replay fixtures, malformed-input rejection, bounded memory/time.

### WP2 — Runtime, scheduling and physics
- Define a single lifecycle owner and fixed simulation timestep; render interpolation must not mutate simulation state.
- Bound catch-up steps after stalls; pause/resume cleanly on Android lifecycle transitions.
- Validate coordinate spaces, transform propagation, collision broadphase/narrowphase, stable ordering and deterministic seeds.
- Profile allocation hot spots before adding pools; pools are not assumed to be faster.
- Add replay tests for identical input/seed and regression fixtures for collision/physics.

Gate: deterministic simulation tests, frame-pacing traces, lifecycle stress, no unbounded queues.

### WP3 — Rendering, 2D/2.5D/3D and graphics assets
- Keep Canvas2D/Compose path as the reliable low-capability baseline.
- Treat OpenGL ES/WebGL/WebGPU/WASM/GPU compute as optional capability tiers, never as mandatory startup dependencies.
- Use device capability probes and tested fallbacks; avoid selecting a renderer from model/device labels alone.
- Define a common material/mesh/texture/animation import contract; validate glTF/GLB structure, bounds, texture dimensions and decompression budgets.
- Add render tests for clipping, camera, batching, culling, alpha, resize and device loss.

Gate: screenshots/golden tests plus physical-device frame-time, memory and thermal benchmarks for each backend.

### WP4 — Audio and multimedia
- Keep procedural audio available offline.
- Move audio generation off UI/game-frame paths; use a bounded producer/consumer buffer and a single owned playback lifecycle.
- Verify AudioTrack initialization/state/error handling, underruns, focus, interruption, pause/resume, TTS lifecycle and resource release.
- Implement multimedia gateway upload/download with content-type/size validation, resumable transfers, SAF, checksums and explicit user consent.
- Persist job metadata and provenance, not provider secrets. Keep provider-specific capabilities explicit.

Gate: long-session audio tests, lifecycle interruption tests, no thread/resource leaks, media import/export integrity.

### WP5 — AI and automation
- Preserve deterministic parser/planner and BM25 retrieval as Tier 0.
- Keep local LLM inference isolated from the game loop and main thread; model files remain opt-in, external to APK, hash-verified and license-tracked.
- Add model/provider readiness only after probe + warm-up + benchmark; enforce cancellation, context/output ceilings and memory-pressure release.
- Validate all model-produced JSON against strict schemas; AI suggestions must not directly execute code, shell commands, MCP actions, or file mutations.
- Add evaluation sets with separate train/validation/test provenance, Indonesian and English tasks, citation accuracy and hallucination checks.

Gate: fixed evaluation suite, offline fallback, bounded latency/memory, cancellation tests, explicit action approval.

### WP6 — Network, storage and security
- Centralize transport policy, TLS requirements, redirect policy, timeouts, request/response byte ceilings, retries with backoff, and cancellation.
- Prevent SSRF and path traversal in configurable gateway/provider URLs; never forward secrets across redirects.
- Validate imported JSON/ZIP/GLB/MPAK data before allocation or extraction; enforce entry count, path, expansion, nesting and byte limits.
- Use Android SAF for user-selected documents; persist only scoped grants and app-owned metadata.
- Add threat model, dependency vulnerability scan, static analysis and security regression tests.

Gate: adversarial URL/file fixtures, redirect/token tests, ZIP bomb/path traversal tests, no secrets in logs/artifacts.

### WP7 — Android compatibility, CI and performance
- Current `minSdk=24` means Android 7+, so Android 5+ remains unmet. Do not lower it until Compose/AndroidX/library and API usage compatibility is proven.
- Add API-level compatibility matrix, emulator smoke tests, release variant checks, instrumentation tests and device benchmark automation.
- Use Perfetto, Android Studio Profilers, Macrobenchmark and release builds for meaningful measurements.
- Track startup, P50/P95 frame time, jank, memory/PSS, audio underruns, thermal state, battery, APK size and crash/ANR rate.
- Set ECO defaults from measured target-device results, not guessed hardware tiers.

Gate: CI green; API compatibility matrix; reproducible release build; physical low-end Android benchmark report.

## 6. Technology adoption policy

Do not add technologies because they are fashionable. Evaluate each candidate against:
- API 24 / low-end ARM compatibility;
- binary/APK and RAM overhead;
- cold start and steady-state performance;
- fallback quality and offline behavior;
- maintenance activity and security posture;
- license and redistribution terms;
- integration cost and testability.

Candidate reference areas:
- WebAssembly: portable virtual ISA and sandbox boundary; evaluate only for portable user scripts or plugins after defining a host ABI. It is not a replacement for the existing Android VM without measured justification.
- Android performance: Perfetto, Macrobenchmark, Baseline Profiles, memory profiling and release-build measurement.
- 3D assets: Khronos glTF 2.0 and KTX2/Basis Universal with strict decode budgets.
- Audio: Android AudioTrack/AudioFocus lifecycle and bounded PCM processing; keep procedural synthesis as a fallback.
- AI: llama.cpp/GGUF and LiteRT-LM as competing optional inference backends, with no model included by default.
- Security: OWASP MASVS/MSTG, Android network security guidance, dependency scanning and SBOM.

## 7. Current blockers / items not yet verified

- No physical itel A70 benchmark or thermal/battery run has been performed in this audit.
- CI has not yet validated this branch's transport patch.
- Multimedia gateway has no automated redirect/oversized-response/SSRF regression tests yet.
- Local LLM runtime lifecycle and native llama.cpp packaging are not implemented by the current Kotlin HTTP adapter.
- The current README's 7/16 MCP handler coverage needs a per-action integration and permission audit.
- The source inventory is not yet a complete archive/asset/license manifest.
- No claim is made that Android 5/API 21 compatibility, full 3D hardware rendering, cloud multimedia providers, or production release signing is complete.

## 8. References

- WebAssembly Core Specification: https://www.w3.org/TR/wasm-core/
- WebAssembly specification layers: https://webassembly.github.io/spec/
- Android performance overview: https://developer.android.com/topic/performance/improving-overview
- Android performance measurement: https://developer.android.com/topic/performance/measuring-performance
- Android memory management: https://developer.android.com/topic/performance/memory/manage-app-memory
- Android Baseline Profiles: https://developer.android.com/topic/performance/baselineprofiles/overview
- Android background work: https://developer.android.com/develop/background-work/background-tasks/persistent
- Android security best practices: https://developer.android.com/privacy-and-security/security-best-practices
- OWASP MASVS: https://mas.owasp.org/MASVS/
- OWASP MASTG: https://mas.owasp.org/MASTG/
- Khronos glTF 2.0: https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html
- Khronos Vulkan: https://www.khronos.org/vulkan/
- Android AudioTrack: https://developer.android.com/reference/android/media/AudioTrack
- llama.cpp Android guide: https://github.com/ggml-org/llama.cpp/blob/master/docs/android.md
- Google LiteRT-LM: https://developers.google.com/edge/litert-lm

---
This document is a living engineering plan. Each work package must be completed in small reviewable pull requests with CI evidence. A design/reference entry is not evidence that a technology is integrated or working.
