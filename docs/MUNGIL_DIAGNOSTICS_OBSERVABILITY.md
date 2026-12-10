# Mungil Diagnostics & Observability Engine (MDOE)

**Status:** initial portable core implementation; platform wiring and production validation remain in progress.  
**Owner:** canonical diagnostics contract and bounded event pipeline.  
**Compatibility:** additive; does not replace Android RuntimeDiagnostics, DeviceProfiler, MungilLang VM diagnostics, server health/readiness, or existing canonical engine contracts.

## Purpose

Provide one normalized diagnostics vocabulary across TypeScript/browser/server, Kotlin/Android, C99/WASM, MungilLang compiler/VM, rendering, assets, AI/provider operations, audio, storage, networking and CI. Platform adapters retain ownership of platform-specific sampling. The core is deliberately passive: it does not probe hardware itself except for coarse browser hints, upload reports, change device settings, or automatically mutate source/configuration.

## Canonical event

Each event has a monotonic process-local sequence, timestamp, severity, category, stable code, bounded message, optional duration/correlation ID, and allowlisted scalar fields. Adapters should map their native events to these fields without changing their native source of truth.

Sensitive field names (credentials, tokens, prompts, payloads, personal contact data, device identifiers and network identifiers) are discarded. Accessor-bearing field objects are rejected without invoking getters. Error messages and stack traces are not retained by the core. Event buffers, fields, strings and counters are bounded; counter cardinality defaults to 128 distinct names (configurable up to 1,024), and new names are ignored when the limit is reached.

## Signals and adapters

| Adapter | Signals | Evidence boundary |
|---|---|---|
| Browser | logical CPU count, coarse platform, screen dimensions, pixel ratio, WASM/SAB availability, device-memory hint when exposed | Browser hints are estimates; GPU model and actual free memory are not generally exposed |
| Android | existing RuntimeDiagnostics and DeviceProfiler: CPU time, PSS/heap, RAM class, thermal, battery, network transport, GLES version, frame work | Preserve existing sampling cadence, privacy policy and API 21 compatibility; no device IDs |
| Server/Node | event loop delay, process memory/CPU, request duration/status class, health/readiness, provider timeouts | Do not log headers, body, secrets, prompts, URLs with query credentials or user data |
| C99/WASM/MungilLang | traps, gas/fuel, VM instruction counts, compiler diagnostics, allocations/arena high-water marks, module limits | Instrument at stable runtime boundaries; avoid per-instruction allocations |
| Rendering/assets/audio | frame-time distributions, draw/submit timings where measurable, cache hit/miss, residency, decode/compile latency, voice pressure | Do not label window timing as GPU time; do not infer FPS from unrelated callbacks |
| CI/build/security | build/test status, dependency audit, static analysis, conformance and target matrix | Attach commit SHA, toolchain and exact test command to reports |

## Operating modes

- **Off:** no collection.
- **Development:** debug/info events and detailed local test reports.
- **Production:** bounded warnings/errors and low-cost aggregate metrics; no payload capture.
- **Export:** explicit user/admin action only; reports are local by default.

## Automated diagnosis and repair safety

The analysis layer should produce findings with: stable rule ID, evidence references, confidence, impact, affected subsystem/platform, reproduction steps, suggested action and required verification. A recommendation is not an applied fix. Any source/configuration change requires explicit approval, isolated branch/patch, tests and rollback path. Security-sensitive or destructive remediation is never automatic.

## Implementation sequence

1. **Done in this slice:** portable bounded event core, ring buffer, counters, operation measurement, field redaction, hardware capability contract, browser hint adapter, focused tests.
2. **Next:** bridge existing Android RuntimeDiagnostics/DeviceProfiler into the canonical event envelope without duplicate collection; add JVM conformance fixtures.
3. **Next:** Node/server adapter for request lifecycle, event-loop delay, health/readiness and provider failures; redact request data by construction.
4. **Next:** C99/WASM/MungilLang adapter for traps, gas, compiler diagnostics and bounded VM counters.
5. **Next:** rules engine and findings schema; deterministic rules first, AI summarization only over redacted evidence.
6. **Next:** Studio dashboard, opt-in export, retention controls and per-platform overhead benchmarks.

## Acceptance gates

- TypeScript strict type-check and focused test pass.
- Existing full suite, build, security/static checks remain green.
- Android API 24+ JVM tests and APK assembly; physical low-tier device soak and thermal/memory profiling.
- C99/WASM/MungilLang conformance and bounded-overhead tests.
- Redaction tests include malicious keys, long strings, invalid numeric values and no secret-bearing messages.
- Verify diagnostics disabled mode has no event allocations; compare enabled/disabled CPU and memory overhead.
- No production-ready claim until exact-head CI and physical target evidence are green.
