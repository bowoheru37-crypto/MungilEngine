# MUNGIL Engine — RUN36 Performance and Capability Roadmap

Date: 2026-11-30
Base: RUN35 merged to main
Branch: fix/run36-ci-and-runtime-optimization

## Objective

Increase capability, stability and responsiveness while keeping the base APK lean and preserving reliable operation on low-memory Android devices. Prefer algorithmic improvements, platform APIs already present, bounded data and optional external assets over bundled frameworks, models or asset packs.

## Run36 correctness fixes

- Correct Kotlin character escapes in gateway bearer-token validation.
- Correct the storyboard export newline literal.
- Correct the Unicode-aware tokenization regex in LocalAiCore. The regex must be represented as Kotlin string escapes for Unicode letter and number classes, not double-escaped again.
- No runtime dependency, model, native binary or asset was added.

## Evidence-led optimization priorities

### P0 — Build correctness and release safety

- Keep JVM tests, debug assembly and minified release assembly as required CI gates.
- Add tests for malformed input, resource limits, save/load compatibility and R8 release behavior.
- Preserve mapping files for release crash retracing; do not add broad keep rules as a workaround.
- Track the exact APK/AAB artifact and build variant for every size comparison.

### P1 — Measure before changing hot paths

Record a baseline on the same physical devices, OS builds and workload:
- APK/AAB compressed size and DEX/resource breakdown.
- Cold and warm startup.
- P50/P95 frame time and janky-frame ratio for representative editor and game scenes.
- Java heap, native heap, bitmap bytes/count, PSS and peak memory.
- GC frequency/pause time, CPU/GPU load, battery and thermal state.
- Audio underrun count, start latency and stop/release correctness.
- AI prompt parse and retrieval latency, result validity and peak allocation.

Use repeatable scenes, fixed seeds, identical settings and multiple runs. CI/emulator results are correctness signals, not physical-device performance claims.

### P2 — Graphics and runtime

- Profile allocations per frame before adding pools. Reuse only objects proven hot by allocation traces.
- Keep simulation on a fixed timestep and interpolate presentation; cap catch-up steps to avoid a spiral of death.
- Cull off-screen entities before expensive transforms and draw calls.
- Batch compatible primitives and state changes where the existing renderer allows it.
- Cache immutable geometry and parsed assets with explicit memory ceilings and lifecycle eviction.
- Keep Canvas/software rendering as a reliable fallback; do not bundle a new renderer unless measured gains justify its APK and maintenance cost.
- Use frame-time feedback with hysteresis for quality scaling; avoid oscillating resolution/LOD every frame.

### P3 — Images, textures and asset streaming

- Decode to the actual display bounds; never decode full-resolution images for thumbnails.
- Bound concurrent image decodes and cache size; cancel requests when their owner leaves the lifecycle.
- Use vectors for simple icons and shapes; avoid bitmap allocation for solid fills and placeholders.
- Stream large assets and decode on demand; validate dimensions, byte length, MIME and decompression limits before allocation.
- Evaluate KTX2/Basis only for 3D textures after measuring device support, transcode time and memory; do not bundle texture packs in the base APK.
- For large zoomable images, decode visible regions rather than full images.

### P4 — Audio

- First reuse the current procedural synthesis and presets; do not add audio libraries or sample packs by default.
- Prototype one owned streaming AudioTrack backend with a bounded command/PCM queue instead of creating a track for each short note.
- Handle audio focus, interruptions, lifecycle release, concurrent play requests and cancellation.
- Read the device's preferred output sample rate and frames-per-buffer. Tune buffers against underrun telemetry; smallest buffer is not automatically best.
- Gate low-latency mode by API level and actual device support; retain a robust normal-latency fallback.
- Require deterministic tests for mixing, stop, repeated start, resource release and underrun recovery before replacing the existing backend.

### P5 — Local AI and knowledge retrieval

- Keep deterministic LocalAiCore as the offline baseline and preserve the existing API.
- Keep BM25 document statistics cached and the index bounded; add multilingual and Indonesian/English regression fixtures.
- Add a small curated evaluation set for intent accuracy, contradiction handling, output schema validity and retrieval relevance.
- Cache only compact derived metadata; avoid embedding vectors or model weights unless an evaluation proves a meaningful quality gain per MB and per MiB of RAM.
- Keep optional LLM runtimes and user-selected model files outside the base APK, with explicit size/hash/license checks and memory-aware loading.
- Do not silently send private project data to a remote provider.

### P6 — Storage, network and security

- Stream large imports/exports instead of copying whole payloads repeatedly.
- Bound request/response sizes, decompression, retry counts and concurrent transfers.
- Use atomic writes and checksums for durable asset/model publication.
- Keep HTTPS validation, redirect restrictions and credential redaction.
- Run security checks against OWASP MASVS/MASTG guidance without adding a runtime security framework solely for checklist compliance.

## Acceptance policy

A change is eligible for merge only when:
1. Existing APIs, save formats and valid project behavior remain compatible.
2. Unit and regression tests pass.
3. Debug and minified release builds pass.
4. No unneeded runtime dependency or bundled asset is added.
5. Memory, CPU, battery and thermal behavior have explicit bounds.
6. Performance claims are backed by before/after measurements on physical hardware.

Do not claim an APK reduction or frame-rate improvement from code inspection alone.

## References

### Android app size, R8 and resource shrinking
- https://developer.android.com/topic/performance/app-optimization/enable-app-optimization
- https://developer.android.com/topic/performance/reduce-apk-size
- https://developer.android.com/topic/performance/memory/manage-app-memory
- https://developer.android.com/topic/performance/app-optimization/r8-configuration-analyzer
- https://android-developers.googleblog.com/2025/09/improve-app-performance-with-optimized-resource-shrinking.html

### Profiling, benchmarks and startup
- https://developer.android.com/topic/performance/overview
- https://developer.android.com/topic/performance/measuring-performance
- https://developer.android.com/topic/performance/benchmarking/macrobenchmark-overview
- https://developer.android.com/topic/performance/benchmarking/microbenchmark-overview
- https://developer.android.com/topic/performance/baselineprofiles/overview
- https://developer.android.com/topic/performance/tracing
- https://perfetto.dev/docs/

### Graphics and memory
- https://developer.android.com/games/optimize
- https://developer.android.com/games/sdk/frame-pacing
- https://developer.android.com/topic/performance/memory/bitmaps
- https://developer.android.com/topic/performance/graphics/load-bitmap
- https://developer.android.com/topic/performance/issues/bitmap-memory-usage

### Audio
- https://developer.android.com/reference/android/media/AudioTrack
- https://developer.android.com/ndk/guides/audio/audio-latency
- https://developer.android.com/ndk/guides/audio

### Kotlin and security
- https://developer.android.com/kotlin/coroutines/coroutines-best-practices
- https://kotlinlang.org/docs/coroutines-guide.html
- https://mas.owasp.org/MASVS/
- https://mas.owasp.org/MASTG/

### Asset formats
- https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html
- https://registry.khronos.org/KTX/specs/2.0/ktxspec.v2.html
- https://github.com/KhronosGroup/3D-Formats-Guidelines/blob/main/KTXArtistGuide.md

A reference is a research lead, not evidence that a feature has been implemented. Measure each proposed optimization on target hardware before adopting it.
