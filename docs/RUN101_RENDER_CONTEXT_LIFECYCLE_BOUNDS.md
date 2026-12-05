# RUN101 — Renderer Context Lifecycle and Viewport Bounds

## Findings

Two control-plane defects were found in the existing renderer resource contracts:

1. A resource in `QUEUED` state when its graphics context is lost remained queued. Upload completion from the old context is correctly rejected by the context-generation check, but without transitioning the resource to `LOST`, it could never be selected by `requeueLost()`. The slot and descriptor could therefore remain stranded.
2. Render-pass validation bounded viewport width and height but did not bound the viewport origin plus extent. A descriptor could pass validation with an origin outside the maximum viewport, or with an extent that crossed the limit.

## Changes

- Context loss now invalidates both `READY` and `QUEUED` resources into `LOST`, clearing backend IDs and preserving descriptors for restoration.
- Viewport validation now checks origin and extent together using subtraction after dimension validation, avoiding integer-addition overflow.
- Added regression tests for pending upload invalidation, stale context completion, successful requeue on the new generation, and viewport edge/overflow cases.

## Lifecycle contract

A queued GPU upload is owned by a specific context generation. Context loss invalidates that pending operation; only a new-generation upload may transition the resource back to `READY`. The registry remains bookkeeping only; the backend adapter still owns actual GPU destruction and restoration.

## Validation status

This PR is Draft pending Android CI and acceptance checks. No hardware context-loss test or GLES driver test is claimed.
