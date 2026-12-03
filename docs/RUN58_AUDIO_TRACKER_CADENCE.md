# RUN58 Audio Tracker Cadence Correction

**Date:** 3 December 2026  
**Branch:** `fix/run58-audio-tracker-cadence`  
**Scope:** Android synthesized BGM tracker timing only

## Confirmed timing defect

The tracker calculated an interval from BPM, played a fixed 160 ms PCM buffer, waited for playback plus a 40 ms cleanup guard, and then delayed for the entire BPM interval again. This made the effective note interval approximately:

`PCM duration + AudioTrack guard + configured step delay + synthesis/setup overhead`

The resulting tempo could be materially slower than the configured BPM. A fixed 160 ms note also exceeded the nominal step duration at high BPM.

## Correction

- Compute the tracker step interval before synthesis.
- Bound the PCM duration to the step interval minus the playback guard, with a 40–160 ms safe range.
- Measure elapsed step time using Android's monotonic `SystemClock.elapsedRealtime()`.
- Delay only for the remaining step budget; never append the full step delay after playback.
- Use the monotonic clock for BGM ducking and UI-hover throttling so wall-clock adjustments cannot distort audio timing.
- Keep the existing voice cap and deterministic AudioTrack ownership unchanged.

## Regression coverage

JVM tests cover:
- 240 BPM / 125 ms step -> 85 ms PCM target.
- Moderate and slow steps -> 160 ms PCM cap.
- A non-zero minimum PCM duration.
- Remaining-delay calculations, including elapsed-time overrun.

## Limits and next stage

This reduces the double-wait timing error but is not sample-accurate scheduling. Coroutine dispatch, PCM synthesis, AudioTrack construction, device audio routing and platform scheduling still contribute latency and jitter. A persistent streaming AudioTrack with a bounded PCM ring buffer and mixer remains the preferred long-term design.

No claim is made for gapless playback or verified timing on a physical itel A70. Device testing must measure actual note onset intervals, underruns, CPU, memory, battery and thermal behavior over a long session.

## Validation status

- Source-level change and JVM regression tests added.
- Android CI is required to pass before merge.
- Physical-device listening and timing tests remain outstanding.
