# RUN37 — Lightweight Canvas Culling

Date: 2026-11-30
Branch: feature/run37-render-culling
Parent: RUN36 CI/correctness fixes

## Implementation

The Compose Canvas game renderer now rejects off-viewport primitives before issuing drawing commands:
- Platforms use full rectangle intersection rather than horizontal-only checks.
- Top-down obstacles and the gate are skipped when outside the viewport.
- Switches, shards, coins, rhythm notes and turrets use bounded rectangle/circle checks.
- Enemies use their full visible bounds instead of checking only their horizontal center.
- Companion, projectiles and active particles are culled before draw calls.
- Culling reuses the existing pure `Culling` helpers. The renderer calls primitive-bounds overloads so it does not allocate a `ViewportBounds` object on every frame; no new dependency, native code, asset, model or renderer was introduced.

This reduces unnecessary Canvas draw commands for objects outside the visible area. It does not change simulation, collision, entity lifetime, save data, game logic or public APIs.

## Regression coverage

Added unit tests for:
- Objects intersecting viewport edges.
- Circle and point visibility at viewport boundaries.
- Objects outside the vertical and horizontal viewport bounds.

## Safety and performance notes

- Culling is a rendering-only decision. Off-screen entities continue to update and collide exactly as before.
- A small margin preserves partially visible objects and effects near screen edges.
- The renderer continues to use the existing Compose Canvas path, avoiding APK growth from a new graphics framework.
- Expected benefit depends on scene density and camera position. No FPS, battery or APK-size improvement is claimed without physical-device A/B measurements.
- Verify that game scenes with camera scrolling, top-down obstacles, projectiles and particles look identical at viewport edges.

## Validation required

1. JVM unit tests.
2. Debug APK assembly.
3. Minified release APK assembly.
4. Manual visual regression on an entry-level Android device at 30 FPS.
5. Compare draw command counts and P50/P95 frame time on the same scene before/after.

## Research references

- Android game optimization and off-screen/frustum culling: https://developer.android.com/games/optimize
- CPU/GPU optimization, geometry reduction and culling: https://developer.android.com/games/optimize/optimization-tips
- Android performance measurement: https://developer.android.com/topic/performance/measuring-performance
- Macrobenchmark and Microbenchmark overview: https://developer.android.com/topic/performance/overview
- Perfetto tracing: https://perfetto.dev/docs/
- Android thermal and performance adaptation: https://developer.android.com/games/optimize/overview

Adopt additional graphics complexity only when profiling demonstrates a measurable bottleneck.
