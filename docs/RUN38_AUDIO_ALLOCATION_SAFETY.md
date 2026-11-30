# MUNGIL Engine — RUN38 Audio Allocation Safety

Date: 2026-11-30
Base: `main` (RUN35)
Branch: `feature/run38-audio-allocation-safety`

## Scope

This run is a conservative first step in reducing procedural-audio allocation churn without replacing the current audio backend or adding dependencies.

## Changes

- Reuse a fixed-size PCM scratch array per coroutine worker instead of allocating a new `ShortArray` for every synthesized BGM step and SFX.
- Bound scratch-buffer requests to 0.5 seconds at 22,050 Hz (11,025 mono samples).
- Pass the active sample count to the static AudioTrack writer so unused scratch-buffer tail data is never played.
- Bound generated track patterns to 64 steps, clamp BPM to 40–240, clamp frequencies to safe ranges, sanitize non-finite frequency values, and clamp percussion codes.
- Fall back to the existing level-one pattern when a generated track supplies empty note or percussion lists.
- Release an AudioTrack when a write is incomplete or an exception occurs, and use the actual sample count when scheduling normal cleanup.
- Add JVM tests for scratch-buffer reuse/bounds and malformed generated-track inputs.

## Allocation and compatibility notes

The scratch buffer is 22,050 bytes per worker thread. The existing `Dispatchers.Default` worker pool owns the ThreadLocal storage; the array is reused by subsequent synthesis tasks on that worker. AudioTrack's static-mode write transfers the sample data into the track before playback, so the scratch array is not modified while the write call is in progress.

The existing MODE_STATIC backend still creates one AudioTrack per playback event. This run does **not** claim to eliminate AudioTrack creation, guarantee lower latency, or improve battery life. Replacing it with one shared MODE_STREAM mixer would require a separate design and device-level validation for queue bounds, mixing, lifecycle, audio focus, underruns and stop/restart behavior.

No new dependency, model, asset, native library, public API or save-format change is introduced.

## Validation status

- JVM tests added; not executed in this run.
- Debug and minified release APK builds not executed in this run.
- No physical-device audio latency, underrun, memory, battery or APK-size measurements are available.
- Merge gate: run `gradle :app:testDebugUnitTest`, `gradle :app:assembleDebug`, and `gradle :app:assembleRelease`; then exercise repeated SFX, overlapping SFX, BGM start/stop, mute/unmute, pause/resume, generated empty/oversized tracks, and app background/foreground transitions on API 24+ devices.

## Research references

- Android AudioTrack API: https://developer.android.com/reference/android/media/AudioTrack
  - MODE_STATIC transfers audio data to the native layer before playback.
  - MODE_STREAM is a separate continuous streaming model; buffer size and underrun behavior must be measured.
  - Low-latency mode requires careful buffer management and a sample rate matching the output sink; it is not enabled by this change.
- Android audio latency guidance: https://developer.android.com/ndk/guides/audio/audio-latency
- Android app performance and profiling: https://developer.android.com/topic/performance/overview
- Android memory guidance: https://developer.android.com/topic/performance/memory/overview

## Next audio stage

Only after this change passes CI and manual playback tests:
1. Measure AudioTrack construction/release frequency and SFX start latency on low-end hardware.
2. Prototype a single owned streaming AudioTrack with a fixed-capacity command/PCM queue.
3. Define voice priority, voice stealing, BGM ducking and overload behavior before enabling mixing.
4. Measure underruns with `getUnderrunCount()`; tune buffers empirically rather than selecting the smallest buffer.
5. Keep the existing static backend as fallback until the stream backend demonstrates reliable behavior across supported API levels.
