# MUNGIL Engine — RUN35 Lightweight Optimization

Date: 2026-11-30
Base: Run34 merged to `main` (merge commit `1c08cefdf75b103f6c9082989f454ebc003e3a67`)
Branch: `feature/run35-lightweight-optimization`

## Objective

Increase engine capability, stability and responsiveness without increasing the installed package footprint through unnecessary dependencies, bundled models, duplicated frameworks or large asset packs.

### Non-negotiable constraints

- No new runtime dependencies in Run35.
- No UI redesign or unrelated UI changes.
- Preserve existing public APIs, save formats, bytecode valid-program behavior and offline-first operation.
- Keep Android minSdk at 24 until a separate dependency/API compatibility audit proves a lower API level.
- Treat APK size, startup, memory, frame time, audio underruns and thermal behavior as measured budgets, not assumptions.

## Repository findings

The Run34 merge is present on main. A new source review found:
1. Release minification/resource shrinking were enabled, but `app/proguard-rules.pro` contained a package-wide `-keep class com.example.engine.** { *; }`. This prevents R8 from optimizing most engine classes.
2. `LightweightKnowledgeIndex.search` rebuilt token lists, term frequencies, average document length and document frequency on every query.
3. The bytecode VM accepted unknown opcodes as no-ops, had no program-size ceiling, and the RLE decoder ignored incomplete pairs while allowing unbounded expansion.
4. Device tier classification used physical RAM and CPU count only. Android's low-RAM signal, memory class and app heap ceiling provide more useful constraints for low-memory devices.
5. `SoundEngine` creates short-lived AudioTrack instances for individual notes. This is a candidate for a measured audio backend redesign, but it is not changed in this patch because concurrency, focus, lifecycle and mixing need dedicated tests.

## Implemented in Run35

### 1. R8 release shrinker unblocked

- Removed the package-wide engine keep rule.
- Retained annotation and generic signature metadata.
- Removed blanket kotlinx.serialization warning suppression.
- Kept R8 minification and resource shrinking enabled.
- Added release APK assembly to CI so the minified configuration is actually exercised.

Typed kotlinx.serialization calls use compiler-generated serializers; release assembly and save/load regression tests remain the acceptance gate. If a concrete reflection path is found, add the narrowest keep rule for that exact type rather than restoring a package-wide keep.

### 2. Bytecode VM hardening

- Added a verifier for 16-bit instruction words and the supported opcode set.
- Rejects malformed programs before execution.
- Caps programs at 8,192 words and VM execution at 4,096 steps.
- Caps diagnostic log entries.
- Caps RLE expansion at 16 MiB.
- Rejects zero-length runs, incomplete pairs, oversized expansion and malformed UTF-8.
- Preserves the existing `runBytecodeVm`, `unpackRleBytes` signatures and valid instruction behavior.

The RLE decoder retains the existing empty-string failure contract. A future versioned binary format should return typed errors, but that would be a separate compatibility change.

### 3. BM25 index caching

- Pre-tokenizes documents when they are inserted.
- Caches term frequencies, unique terms, token counts, document frequencies and total token count.
- Updates cached statistics when a document ID is replaced or the bounded index evicts its oldest document.
- Uses Locale.ROOT for deterministic case normalization.
- Adds no dependency and keeps the same search result type and BM25 scoring formula.

This changes repeated retrieval from rebuilding corpus statistics for every query to scoring against an already-built bounded index.

### 4. Low-memory device classification

- Adds Android `isLowRamDevice`, memory class and runtime heap ceiling to tier detection.
- Adds a pure classifier so tier decisions can be unit-tested without physical Android hardware.
- Preserves the existing DeviceTierId and DeviceProfile contracts.
- Does not claim the classifier replaces real device benchmarking.

### 5. CI release validation

CI now runs:
- JVM unit tests
- Debug APK assembly
- Minified release APK assembly

No new library, native binary, model, asset pack or UI code is introduced.

## Size and performance policy

Do not bundle local LLM weights, inference runtimes, large texture packs, native rendering backends or general-purpose media frameworks in the base APK. Use explicit optional downloads/providers, capability probes and user-selected files.

Prefer, in order:
1. Remove dead code/resources and narrow broad keep rules.
2. Improve algorithms and cache bounded derived data.
3. Reuse platform APIs already available.
4. Stream assets/audio and decode on demand.
5. Use compressed formats only when target-device support and decode costs are measured.
6. Add optional backends only when a benchmark proves they provide value that cannot be achieved by existing code.

No numeric APK reduction is claimed until a baseline and release artifact are measured under the same build environment.

## Next optimization candidates (not implemented yet)

### Audio
- Replace per-note AudioTrack construction with one owned playback backend and a bounded command/PCM queue.
- Keep the existing procedural synthesis and sound presets.
- Handle AudioFocus, interruption, pause/resume, release, underrun counters and API-level capability checks.
- Tune buffer size empirically; do not assume the smallest buffer is best.

### Runtime and graphics
- Profile allocations per frame before introducing object pools.
- Separate fixed-step simulation from render interpolation.
- Add frame-time EMA with hysteresis to avoid dynamic-resolution oscillation.
- Reuse paint/path/geometry buffers where profiling proves allocation pressure.
- Preserve Canvas as the low-cost fallback; do not bundle Vulkan/OpenGL engines just to claim backend support.

### Asset pipeline
- Add bounded streaming import and dimension/decompression checks.
- Evaluate KTX2/Basis Universal only for 3D texture delivery after checking GPU support and transcoding cost.
- Keep source assets external to the base APK and generate compact device variants.

### AI
- Keep deterministic rules and BM25 as the default.
- Store indexes and embeddings only when a measured use case justifies the memory/storage cost.
- Treat local model runtimes and weights as optional user-installed components, not APK dependencies.
- Add evaluation fixtures for Indonesian and English prompts, output validity, task success and resource use.

### Measurement
- Capture release APK size, DEX/resource breakdown, cold/warm startup, P50/P95 frame time, Java/native heap, PSS, GC pauses, audio underruns, battery and thermal state.
- Use Android Studio Profiler, Perfetto and Macrobenchmark on physical devices.
- Compare identical scenes, seeds, frame limits and build variants before/after each optimization.
- Test on a low-memory Android device and an emulator; do not infer physical performance from CI.

## Acceptance gates

- All JVM unit tests pass.
- Release minification and resource shrinking complete successfully.
- Save/load and existing valid bytecode behavior remain compatible.
- Malformed bytecode and RLE inputs fail safely within configured bounds.
- BM25 replacement and eviction tests prove cached statistics do not become stale.
- Device tier classifier tests pass.
- No new runtime dependencies or bundled assets.
- Physical-device profiling is still required before declaring runtime performance gains.

## References

### Android size and runtime optimization
- R8 app optimization: https://developer.android.com/topic/performance/app-optimization/enable-app-optimization
- Reduce APK size: https://developer.android.com/topic/performance/reduce-apk-size
- Android memory management: https://developer.android.com/topic/performance/memory/manage-app-memory
- Common performance issues: https://developer.android.com/topic/performance/issues
- Baseline Profiles: https://developer.android.com/topic/performance/baselineprofiles/overview
- Macrobenchmark: https://developer.android.com/topic/performance/benchmarking/macrobenchmark-overview
- Perfetto tracing: https://developer.android.com/topic/performance/tracing
- Android frame pacing: https://developer.android.com/games/sdk/frame-pacing

### Kotlin and concurrency
- Android coroutine best practices: https://developer.android.com/kotlin/coroutines/coroutines-best-practices
- Kotlin coroutines guide: https://kotlinlang.org/docs/coroutines-guide.html

### Audio
- Android AudioTrack API: https://developer.android.com/reference/android/media/AudioTrack
- Android audio latency guidance: https://developer.android.com/ndk/guides/audio/audio-latency

### Graphics and assets
- glTF 2.0 specification: https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html
- KTX 2.0 specification: https://registry.khronos.org/KTX/specs/2.0/ktxspec.v2.html
- KTX/Basis artist guide: https://github.com/KhronosGroup/3D-Formats-Guidelines/blob/main/KTXArtistGuide.md

### Security
- OWASP MASVS: https://mas.owasp.org/MASVS/
- OWASP MASTG: https://mas.owasp.org/MASTG/

---
This document records implemented changes separately from candidates. A reference is not proof of integration. Performance improvements are not considered verified until measured on physical devices.
