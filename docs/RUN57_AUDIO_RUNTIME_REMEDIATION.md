# RUN57 Audio Runtime Remediation

**Date:** 3 December 2026  
**Target:** staged audio hardening on `integration/archive-import-unification-audit`

## Confirmed baseline issue

The existing Android `SoundEngine` synthesized BGM/SFX PCM and created a new static `AudioTrack` for every note/effect. Each created track then scheduled a separate coroutine to stop and release it later. SFX entry points could launch without a global voice cap. Under bursty UI/gameplay events this could create excessive AudioTrack churn, coroutine pressure and overlapping playback lifetimes.

This is a real implementation path, not an inference from the archived projects.

## Change made

- Added a lock-free `BoundedVoiceLimiter` with a hard cap of four concurrent audio voices.
- SFX/custom SFX now acquire a slot before launching work. If saturated, the new one-shot effect is dropped rather than queued.
- BGM acquires a slot for each synthesis/playback step; if all slots are busy, the step is skipped rather than building a backlog.
- Converted PCM playback to a suspending, single-owner lifecycle: create -> validate -> write -> play -> wait -> stop -> release.
- Removed the per-track delayed cleanup coroutine. The owning coroutine releases the track in `finally`, including cancellation and playback failure paths.
- Cancellation is rethrown so structured coroutine cancellation remains effective.
- Added a JVM test for limiter capacity, saturation, release/reacquire and underflow protection.

## Expected effect

- At most four active synthesized audio voices/tracks from this service.
- No unbounded queue of generated SFX voices.
- No detached per-track cleanup coroutine.
- Track release is tied to the playback coroutine lifecycle.
- Under saturation, effects degrade by dropping new one-shot events rather than increasing memory/CPU pressure.

## Remaining work / limitations

This is a safety improvement, not a final audio architecture. A production mixer should eventually use one persistent streaming `AudioTrack` (or a platform audio backend) with a bounded PCM ring buffer and voice mixer, which avoids per-note AudioTrack creation entirely. That larger migration needs audio focus, route changes, pause/resume, sample-rate negotiation, underrun tests and physical-device listening tests.

TTS remains a separate Android service and needs its own lifecycle owner and cancellation policy. This change does not claim gapless BGM, sample-accurate timing, stereo panning, or verified latency on itel A70.

## Validation

- Added `BoundedVoiceLimiter` JVM unit coverage.
- Android CI must compile the suspend call graph and run the full JVM test suite.
- Debug/release APK assembly must pass before this change is considered merge-ready.
- Physical-device profiling is still required for audio underruns, CPU, memory, thermal behavior and lifecycle transitions.
