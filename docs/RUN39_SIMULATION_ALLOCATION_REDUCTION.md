# MUNGIL Engine — RUN39 Simulation Allocation Reduction

Date: 2026-11-30
Base: `main` after RUN38 merge (`d41d4dc`)
Branch: `feature/run39-simulation-allocation-reduction`

## Scope

Reduce avoidable short-lived allocations in the fixed-timestep game loop while preserving simulation rules, event order, public compatibility and save data.

## Changes

1. Add an internal `GameSimulation.stepGameWorldInto(..., events)` path. It appends to a caller-owned mutable event list and does not clear it. The existing public `stepGameWorld(...): List<SimEvent>` API remains and delegates to the new implementation using a fresh list, preserving compatibility.
2. Reuse one event list for all fixed simulation steps in a rendered frame. The list is cleared before the next frame only after `syncWorldEventsAndHud` has consumed it synchronously.
3. Construct `SimConfig` once per simulation-loop lifetime instead of allocating it on every display frame.
4. Expand `LaunchedEffect` keys to include every simulation setting captured by the loop. This also fixes stale settings: physics, render mode, weather, practice mode, speed, gravity, and event-rule changes restart the loop with a fresh config.
5. Replace the per-shot shooter spread `listOf` allocation with one private constant `FloatArray`.
6. Add tests for event-output parity, append semantics, inactive-world behavior, and equivalent player movement.

## Expected allocation reduction

- Removes one mutable event-list allocation per fixed simulation step; the new path reuses one list per active game-loop lifetime.
- Removes one `SimConfig` allocation per rendered frame.
- Removes one temporary boxed/list structure for each shooter attack.
- Does not attempt to pool `SimEvent`, `SimInput`, projectiles, or other objects whose lifetimes and ownership need separate profiling.

The exact allocation/GC improvement has not yet been measured on a physical device. This is a structural reduction, not a measured FPS claim.

## Safety and compatibility

- Existing public simulation method signature and return semantics are retained.
- The caller-owned event sink is internal to the app module.
- Event ordering is unchanged; events from multiple fixed steps are appended in step order.
- The event list is consumed synchronously before it is cleared; it must not be retained by future asynchronous consumers.
- The loop now restarts when any captured simulation setting changes, preventing stale configuration.
- No dependency, asset, model, native binary, public save schema, or APK payload is added.

## Validation

- Added `GameSimulationEventBufferTest` for parity with the legacy API, append behavior, and inactive-world behavior.
- CI JVM tests, debug APK and minified release APK must pass before merge.
- Physical-device validation should profile allocations/GC during 5-minute gameplay in ECO and MID tiers, compare frame-time P50/P95 and check input latency.
- Exercise runtime changes to physics, weather, speed, gravity, practice mode, and event rules while playing.

## References

- Android Compose performance: https://developer.android.com/develop/ui/compose/performance
- Compose best practices: https://developer.android.com/develop/ui/compose/performance/bestpractices
- Android memory management and object allocation: https://developer.android.com/topic/performance/memory/manage-app-memory
- Android performance measurement: https://developer.android.com/topic/performance/measuring-performance
- Kotlin coroutine context and dispatcher behavior: https://kotlinlang.org/docs/coroutine-context-and-dispatchers.html

## Next measurement-led work

1. Run CI and inspect allocation correctness.
2. Profile actual gameplay on a low-RAM Android device before considering further object pools.
3. If profiling confirms pressure, investigate simulation event object reuse, per-frame `SimInput`, HUD snapshot churn, renderer Paint/Path allocations, and Compose invalidation.
4. Avoid broad pooling: Android guidance notes pools can increase synchronization and retained-heap costs if they are not justified by measurement.
