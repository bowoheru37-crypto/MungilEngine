# RUN50 — Portable Runtime Core

## Purpose

RUN50 adds a small platform-neutral runtime foundation to the existing Android/Kotlin project. It is intentionally dependency-free and avoids adding a native engine, editor framework, shader compiler, or large runtime library to the APK.

## Implemented

- Capability negotiation with conservative ECO/MID/HD tiers and explicit renderer fallback order.
- Bounded memory budgets, entity/particle ceilings, logical resolutions and frame-rate targets.
- Fixed-step simulation clock with delta clamping, bounded catch-up and dropped-time accounting.
- Bounded indexed-color framebuffer with clipped drawing and caller-owned output buffers.
- Stateful EMA frame-time scaler with hysteresis, cooldown, finite-value validation and hard scale bounds.
- JVM regression tests for low-memory selection, renderer fallback, timing stalls, framebuffer bounds and scaler input validation.

## Architecture and portability contract

The portable core has no Android, Compose, OpenGL, Vulkan, JNI, filesystem, network or reflection dependency. Platform-specific adapters must implement the selected backend and pass measured capabilities into `PortableRuntimePolicy.negotiate`.

Android's NDK ABI list is finite and explicit; Android native binaries are not universal across arbitrary CPU instruction sets. Current Android NDK documentation lists arm64-v8a, armeabi-v7a, x86 and x86_64, and notes that armeabi-v7a is not compatible with ARMv5/v6. Renderer capability must be queried rather than inferred from OS version. Vulkan is optional; GLES 2 or indexed software fallback remains the compatibility path.

A SNES-class target is not an Android ABI or a drop-in backend. It requires a separate 65816/console toolchain, memory map, input/audio/video adapters and a deliberately constrained feature profile. The 256x224 indexed framebuffer is a compatibility-oriented logical surface only; it does not prove SNES execution or timing compatibility.

## Security and resource invariants

- No caller-controlled allocation above configured framebuffer dimensions and pixel cap.
- Rectangle arithmetic uses Long before clipping to avoid integer overflow.
- Frame delta, catch-up count, output scale and memory budgets are bounded.
- Invalid floating-point frame samples are ignored.
- No dynamic code loading or evaluation is introduced.
- Imported project/save data remains data; this core does not execute imported content.

## Verification status

The tests are committed as source but have not been executed in this environment. Android Gradle build, APK size comparison, instrumentation, device matrix testing, profiling, thermal tests and actual retro-target compilation remain required before claiming measured performance or universal hardware compatibility.

## Required next gates

1. Run `gradle :app:testDebugUnitTest`, `gradle :app:assembleDebug`, and `gradle :app:assembleRelease`.
2. Add Android instrumentation for lifecycle, surface recreation and low-memory behavior.
3. Measure cold start, frame-time percentiles, allocations/frame, peak Java/native/graphics memory and APK/AAB size on low-, mid- and high-tier devices.
4. Add device-specific GLES/Vulkan probes in adapters; never require Vulkan for baseline operation.
5. Build a separate retro port only after selecting a real target/toolchain and defining per-frame CPU, RAM, VRAM, ROM and audio budgets.
