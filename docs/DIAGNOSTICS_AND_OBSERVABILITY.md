# Mungil Diagnostics and Observability

This document unifies the cross-platform bounded diagnostics contract and the existing Android runtime implementation. It distinguishes collected evidence from estimates and keeps platform-specific sampling semantics explicit.

**Status:** portable core implementation is present; Android RuntimeDiagnostics/DeviceProfiler implementations are present, while the bridge into the canonical event envelope and Node/C99/WASM/MungilLang adapters remain in progress.  
**Owner:** canonical diagnostics contract and bounded event pipeline.  
**Compatibility:** additive; Android RuntimeDiagnostics is documented in section 2. DeviceProfiler, MungilLang VM diagnostics, server health/readiness and canonical engine contracts remain their respective sources of truth.

### Purpose

Provide one normalized diagnostics vocabulary across TypeScript/browser/server, Kotlin/Android, C99/WASM, MungilLang compiler/VM, rendering, assets, AI/provider operations, audio, storage, networking and CI. Platform adapters retain ownership of platform-specific sampling. The core is deliberately passive: it does not probe hardware itself except for coarse browser hints, upload reports, change device settings, or automatically mutate source/configuration.

### Canonical event

Each event has a monotonic process-local sequence, timestamp, severity, category, stable code, bounded message, optional duration/correlation ID, and allowlisted scalar fields. Adapters should map their native events to these fields without changing their native source of truth.

Sensitive field names (credentials, tokens, prompts, payloads, personal contact data, device identifiers and network identifiers) are discarded. Accessor-bearing field objects are rejected without invoking getters. Error messages and stack traces are not retained by the core. Event buffers, fields, strings and counters are bounded; counter cardinality defaults to 128 distinct names (configurable up to 1,024), and new names are ignored when the limit is reached.

### Signals and adapters

| Adapter | Signals | Evidence boundary |
|---|---|---|
| Browser | logical CPU count, coarse platform, screen dimensions, pixel ratio, WASM/SAB availability, device-memory hint when exposed | Browser hints are estimates; GPU model and actual free memory are not generally exposed |
| Android | existing RuntimeDiagnostics and DeviceProfiler: CPU time, PSS/heap, RAM class, thermal, battery, network transport, GLES version, frame work | Preserve existing sampling cadence, privacy policy and API 21 compatibility; no device IDs |
| Server/Node | event loop delay, process memory/CPU, request duration/status class, health/readiness, provider timeouts | Do not log headers, body, secrets, prompts, URLs with query credentials or user data |
| C99/WASM/MungilLang | traps, gas/fuel, VM instruction counts, compiler diagnostics, allocations/arena high-water marks, module limits | Instrument at stable runtime boundaries; avoid per-instruction allocations |
| Rendering/assets/audio | frame-time distributions, draw/submit timings where measurable, cache hit/miss, residency, decode/compile latency, voice pressure | Do not label window timing as GPU time; do not infer FPS from unrelated callbacks |
| CI/build/security | build/test status, dependency audit, static analysis, conformance and target matrix | Attach commit SHA, toolchain and exact test command to reports |

### Operating modes

- **Off:** no collection.
- **Development:** debug/info events and detailed local test reports.
- **Production:** bounded warnings/errors and low-cost aggregate metrics; no payload capture.
- **Export:** explicit user/admin action only; reports are local by default.

### Automated diagnosis and repair safety

The analysis layer should produce findings with: stable rule ID, evidence references, confidence, impact, affected subsystem/platform, reproduction steps, suggested action and required verification. A recommendation is not an applied fix. Any source/configuration change requires explicit approval, isolated branch/patch, tests and rollback path. Security-sensitive or destructive remediation is never automatic.

### Implementation sequence

1. **Done in this slice:** portable bounded event core, ring buffer, counters, operation measurement, field redaction, hardware capability contract, browser hint adapter, focused tests.
2. **Partial:** Android RuntimeDiagnostics/DeviceProfiler already provide local sampling; bridge them into the canonical event envelope without duplicate collection and add API 21 JVM conformance fixtures.
3. **Next:** Node/server adapter for request lifecycle, event-loop delay, health/readiness and provider failures; redact request data by construction.
4. **Next:** C99/WASM/MungilLang adapter for traps, gas, compiler diagnostics and bounded VM counters.
5. **Next:** rules engine and findings schema; deterministic rules first, AI summarization only over redacted evidence.
6. **Next:** Studio dashboard, opt-in export, retention controls and per-platform overhead benchmarks.

### Acceptance gates

- TypeScript strict type-check and focused test pass.
- Existing full suite, build, security/static checks remain green.
- Android API 21 JVM tests and debug/minified-release APK smoke; physical low-tier device soak and thermal/memory profiling.
- C99/WASM/MungilLang conformance and bounded-overhead tests.
- Redaction tests include malicious keys, long strings, invalid numeric values and no secret-bearing messages.
- Verify diagnostics disabled mode has no event allocations; compare enabled/disabled CPU and memory overhead.
- No production-ready claim until exact-head CI and physical target evidence are green.

## Android Runtime Diagnostics

**Status:** diagnostics foundations are present in the Android source tree; API 21 compatibility and physical-device acceptance remain separate gates. PR #307 has merged; exact API 21 debug and minified-release emulator smoke passed. Physical low-end device profiling remains outstanding.  
**Platform baseline:** current main declares Android API 21 as its minimum; exact API 21 debug and minified-release emulator smoke passed. Full physical low-end device acceptance remains outstanding.  
**Storage:** private app-internal file \`filesDir/runtime-diagnostics.json\`; explicit user export from Studio Services.

### Purpose

Collect evidence that can guide subsequent optimization of MungilEngine on low-memory, low-core-count and thermally constrained Android devices. This layer supplements the existing \`DeviceProfiler\` and gameplay analytics; it does not replace either.

### Captured signals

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

### Low-overhead design

- Frame callbacks update fixed-size counters and histogram buckets. They do not create a per-frame event, retain the reused \`FrameMetrics\` object, format strings or write files.
- The Android adapter uses one background \`HandlerThread\` for periodic sampling and persistence.
- Device/memory/thermal/battery/network snapshots are sampled every 30 seconds while the Activity is foregrounded.
- A compact JSON snapshot is atomically written at most once per 60 seconds and when the Activity pauses/closes or a memory-pressure event is received.
- The event ring is capped at 128. Operation metrics are indexed by a fixed enum; there is no unbounded label map.
- The report is local-only. There is no automatic telemetry endpoint or background upload. The user explicitly exports JSON from Studio Services.

### Interpretation

1. Compare p50/p95 and average under the same device, scene, quality tier, resolution, thermal state, power mode and workload.
2. Track PSS and Java heap separately; total process PSS includes multiple memory classes and should not be derived by summing reported subcategories.
3. Treat an increase in thermal status or power-save activation as a changed test condition, not just an application regression.
4. Do not infer actual GPU time from window render duration. Use device GPU profiling / Perfetto for GPU-stage analysis.
5. Compare operation latency and failure counts after the sample has enough observations; a single sample is not a statistically useful benchmark.
6. Run cold-start, warm-start, interactive scene, asset import, save/load, background/foreground, low-storage and long-session tests on physical low-end devices.

### Acceptance and evidence still required

- JVM unit tests for histogram boundaries, p50/p95 bucket estimates, bounded ring, JSON output, operation failure accounting and concurrent frame updates.
- Android JVM tests, debug/release APK assembly, R8 and API 36 GLES3 instrumentation on the exact PR head.
- API 21 emulator installation and launch for both debug and minified release APKs; a debug-only pass is insufficient.
- Manual physical-device runs on a low-end device (including representative low-end devices such as Itel A70 where available): cold/warm start, frame pacing, PSS/heap, CPU, thermal progression, battery, storage and lifecycle/soak behavior.
- Inspect exported report to confirm no user content or credentials.
- Compare telemetry overhead with collection enabled/disabled.
- Add subsystem-specific spans before claiming AI, physics, audio, compiler or import timings are covered.

This implementation does not claim zero GC, zero ANR, zero OOM, no crashes, a fixed 30 FPS, a GPU frame budget, or any measured performance result on Itel A70. It is an evidence-collection baseline to make those future claims testable.
