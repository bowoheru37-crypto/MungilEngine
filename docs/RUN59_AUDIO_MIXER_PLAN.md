# RUN59 Persistent Audio Mixer — Implementation Plan

**Date:** 3 December 2026  
**Status:** design and acceptance criteria only; no persistent mixer implementation is claimed  
**Target:** Android native audio backend in `:app`

## Why this stage is needed

RUN57 bounded the number of concurrent synthesized voices and made each static `AudioTrack` lifecycle owned by its coroutine. RUN58 corrected tracker cadence and switched timing guards to a monotonic clock. The current implementation still constructs and releases an `AudioTrack` for each note/effect. This creates recurring platform-object churn and does not provide a shared sample clock, gapless mixing, or reliable per-voice panning.

## Required architecture

1. **Single playback owner:** one audio worker owns the streaming `AudioTrack`; UI/gameplay callers submit bounded commands and never construct or release platform tracks.
2. **Bounded PCM transport:** preallocated mono/stereo PCM ring buffer with explicit capacity, read/write cursors, wrap-around handling, and a documented overflow/underrun policy. No unbounded queues.
3. **Bounded voice mixer:** fixed maximum active voices, per-voice phase/envelope state, deterministic voice stealing/drop policy, and no per-sample object allocation.
4. **Monotonic sample clock:** tracker note events are scheduled against frames/sample positions, not coroutine delay after static playback.
5. **Lifecycle state machine:** initialize, playing, paused, focus-lost, route-changed, stopping, released. Every transition must be idempotent and cancellation-safe.
6. **Output negotiation:** query the platform minimum buffer, validate the selected sample rate/channel format, and keep the application-side buffer bounded. Do not assume one sample rate or buffer size works on every device.
7. **TTS isolation:** keep Android TTS outside the real-time mixer; TTS callbacks must not block or mutate the audio worker.

## Non-negotiable safety constraints

- No blocking AudioTrack writes, waits, locks, logging, file/network I/O, or allocations in the real-time render callback/loop.
- No unbounded coroutine, voice, command, or PCM queues.
- Release the AudioTrack exactly once after the worker has stopped.
- Cancellation, focus loss, activity pause/resume, route changes, and initialization failure must not leak threads or tracks.
- Clamp and validate all generated frequencies, durations, gains, channel counts, sample counts, and buffer sizes before audio-thread use.
- On saturation, degrade predictably (drop/steal a voice or skip a noncritical event); never grow memory.
- Preserve current public SoundEngine entry points until a compatibility adapter and call-site audit are complete.

## Staged implementation

### RUN59-A — Pure bounded primitives
- Implement and test the PCM ring buffer and fixed-capacity voice command queue as standalone pure Kotlin components.
- Cover empty/full behavior, wrap-around, partial reads/writes, reset, overflow/underrun counters, and concurrent producer/consumer behavior if the chosen design permits concurrency.
- Benchmark worst-case copy/locking behavior before connecting Android APIs.

### RUN59-B — Streaming backend behind an adapter
- Add a single-owner streaming AudioTrack worker behind the existing SoundEngine facade.
- Keep the current static backend as a temporary fallback behind a feature flag until device tests pass.
- Add bounded lifecycle commands and ensure no UI-thread AudioTrack work.

### RUN59-C — Device verification and cutover
- Test on low-entry Android hardware and at least one newer device.
- Measure onset jitter, underruns, CPU, heap/native memory, battery and thermal behavior over a sustained session.
- Exercise mute, pause/resume, focus loss, Bluetooth/wired route changes, app background/foreground, rapid SFX bursts, and repeated start/stop.
- Remove the static fallback only after the acceptance criteria are met.

## Acceptance gates

- JVM tests pass for all pure primitives and lifecycle state transitions.
- Android debug and optimized release APK builds pass.
- Stress tests prove fixed upper bounds for voices, queued commands, PCM memory and worker count.
- No AudioTrack/thread leak after repeated lifecycle transitions.
- No unbounded allocation or blocking operation in the real-time render path.
- Device profiling confirms stable audio cadence and acceptable thermal/battery behavior on the low-entry target.
- Any unsupported device configuration falls back safely without crashing.

## Explicitly not claimed

This document is a roadmap, not implementation evidence. RUN59 is not complete until code, automated tests, Android builds, and physical-device measurements satisfy the gates above.