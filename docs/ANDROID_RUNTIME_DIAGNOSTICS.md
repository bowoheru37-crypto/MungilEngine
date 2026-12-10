# Android Runtime Diagnostics

**Status:** diagnostics foundations are present in the Android source tree; API 21 compatibility and physical-device acceptance remain separate gates. PR #307 has merged; exact API 21 debug and minified-release emulator smoke passed. Physical low-end device profiling remains outstanding.  
**Platform baseline:** current main declares Android API 21 as its minimum; Android 5.0/API 21+ is the product target and is not accepted until the exact API 21 debug and minified release smoke tests pass.  
**Storage:** private app-internal file \`filesDir/runtime-diagnostics.json\`; explicit user export from Studio Services.

## Purpose

Collect evidence that can guide subsequent optimization of MungilEngine on low-memory, low-core-count and thermally constrained Android devices. This layer supplements the existing \`DeviceProfiler\` and gameplay analytics; it does not replace either.

## Captured signals

| Area | Signal | Semantics / limitation |
|---|---|---|
| Window rendering | FrameMetrics total, layout/measure and draw durations | Window work timing, not a guaranteed game FPS or GPU execution time |
| Frame distribution | Approximate p50/p95 bucket bounds, max, average | Fixed histogram boundaries; percentile values are upper bucket limits, not exact quantiles |
| Slow work | Window render work exceeding 33.3 ms | A 30 FPS work-budget indicator, not proof that the display dropped a frame |
| Callback health | FrameMetrics reports dropped between callbacks | Dropped diagnostic reports, not dropped display frames |
| Memory | Process PSS, native PSS, Dalvik PSS, Java heap used/max | Sampled; values are point-in-time and must not be added together as independent totals |
| Device profile | Android API, manufacturer/model, RAM, ActivityManager memory class, low-RAM flag, CPU core count, existing ECO/MID/HD tier | No serial number, Android ID, advertising ID or account identifier |
| CPU | Process CPU time delta divided by elapsed time | Can exceed 100% on multi-core devices; capped at core-count × 100 |
| Thermal and power | Thermal status, battery percent/charging and power-save mode | Thermal status is UNAVAILABLE below API 29 |
| Connectivity | Coarse transport only (WIFI/CELLULAR/ETHERNET/BLUETOOTH/OFFLINE/OTHER) | No SSID, BSSID, IP address, endpoint, payload or request content |
| Storage / graphics capability | Free internal app-data storage and device-reported GLES version | GLES version is advertised device configuration, not proof of the renderer context actually selected |
| Operations | Count, elapsed average/max and failures for level start, blueprint launch, save, load, save import, gameplay update batches and world-event dispatch | The generic measurement API supports later AI/audio/compiler/network/asset instrumentation; those are not all wired yet |
| Runtime events | App lifecycle, level/blueprint start and level clear, pause/resume, Android memory trim, low-memory transition, thermal change, sample/persistence failure and operation exception category | A ring of the newest 128 events, no exception messages or stack traces |

## Low-overhead design

- Frame callbacks update fixed-size counters and histogram buckets. They do not create a per-frame event, retain the reused \`FrameMetrics\` object, format strings or write files.
- The Android adapter uses one background \`HandlerThread\` for periodic sampling and persistence.
- Device/memory/thermal/battery/network snapshots are sampled every 30 seconds while the Activity is foregrounded.
- A compact JSON snapshot is atomically written at most once per 60 seconds and when the Activity pauses/closes or a memory-pressure event is received.
- The event ring is capped at 128. Operation metrics are indexed by a fixed enum; there is no unbounded label map.
- The report is local-only. There is no automatic telemetry endpoint or background upload. The user explicitly exports JSON from Studio Services.

## Interpretation

1. Compare p50/p95 and average under the same device, scene, quality tier, resolution, thermal state, power mode and workload.
2. Track PSS and Java heap separately; total process PSS includes multiple memory classes and should not be derived by summing reported subcategories.
3. Treat an increase in thermal status or power-save activation as a changed test condition, not just an application regression.
4. Do not infer actual GPU time from window render duration. Use device GPU profiling / Perfetto for GPU-stage analysis.
5. Compare operation latency and failure counts after the sample has enough observations; a single sample is not a statistically useful benchmark.
6. Run cold-start, warm-start, interactive scene, asset import, save/load, background/foreground, low-storage and long-session tests on physical low-end devices.

## Acceptance and evidence still required

- JVM unit tests for histogram boundaries, p50/p95 bucket estimates, bounded ring, JSON output, operation failure accounting and concurrent frame updates.
- Android JVM tests, debug/release APK assembly, R8 and API 36 GLES3 instrumentation on the exact PR head.
- API 21 emulator installation and launch for both debug and minified release APKs; a debug-only pass is insufficient.
- Manual physical-device runs on a low-end device (including representative low-end devices such as Itel A70 where available): cold/warm start, frame pacing, PSS/heap, CPU, thermal progression, battery, storage and lifecycle/soak behavior.
- Inspect exported report to confirm no user content or credentials.
- Compare telemetry overhead with collection enabled/disabled.
- Add subsystem-specific spans before claiming AI, physics, audio, compiler or import timings are covered.

This implementation does not claim zero GC, zero ANR, zero OOM, no crashes, a fixed 30 FPS, a GPU frame budget, or any measured performance result on Itel A70. It is an evidence-collection baseline to make those future claims testable.
