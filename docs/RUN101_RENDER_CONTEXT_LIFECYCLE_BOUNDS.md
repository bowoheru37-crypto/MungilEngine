# RUN101 — Renderer Context Lifecycle and Viewport Bounds

## Findings

The renderer resource registry had four control-plane defects or gaps:

1. A resource in `QUEUED` state when its graphics context was lost remained queued. Upload completion from the old context is rejected, but without transitioning the resource to `LOST`, it could never be selected by `requeueLost()`.
2. Render-pass validation bounded viewport width and height but did not bound viewport origin plus extent.
3. A stale asynchronous upload-failure callback could call `markFailed(handle)` after context recovery. Because the handle generation identifies a registry slot rather than a graphics context, the stale callback could incorrectly fail a newly requeued upload.
4. A resource in `RELEASE_QUEUED` could remain stranded if context loss prevented its backend deletion callback from running.
5. The registry allocated arrays using caller-supplied capacity before validating the 1..4096 limit, so invalid/huge capacities could throw the wrong exception or attempt excessive allocation before the guard.

## Changes

- Context loss invalidates `READY` and `QUEUED` resources into `LOST`, clearing backend IDs and preserving descriptors for restoration.
- Upload failure completion now requires the expected context generation. Old-context callbacks cannot mutate a new-context upload.
- Context loss finalizes `RELEASE_QUEUED` resources: their context-owned backend IDs are invalidated, descriptors are cleared, slot generation advances, and stale handles stop resolving.
- A later release request against a resource already in `LOST` now finalizes immediately; it cannot wait for a delete callback from a context that no longer exists.
- Viewport validation checks origin and extent together using subtraction after dimension validation, avoiding integer-addition overflow.
- Validate registry capacity before allocating its fixed arrays, so invalid values fail before resource reservation.
- Regression tests cover stale failure callbacks, release completion during context loss, release requested after context loss, invalid capacities, stale handle invalidation, pending upload recovery, and viewport boundaries.

## Lifecycle contract

A queued GPU upload is owned by a specific context generation. Both success and failure callbacks must present that generation. Context loss invalidates pending work; only a new-generation upload may transition the resource to `READY` or `FAILED`.

A release queued for a context that is subsequently destroyed is complete at the registry level because the context-owned objects cease to exist with that context. The backend adapter must still own and dispose CPU-side staging buffers, file descriptors, decoder state, and other non-context resources independently.

The registry remains bookkeeping only; it does not prove that a GLES driver has restored actual resources correctly.

## Validation status

The PR remains Draft until the latest Android CI and acceptance workflows complete successfully. Hardware EGL/GLES context-loss, rapid pause/resume, surface recreation, and physical-device thermal tests remain separate acceptance requirements.
