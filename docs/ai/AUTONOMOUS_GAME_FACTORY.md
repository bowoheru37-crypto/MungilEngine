# Autonomous Game Factory

The Autonomous Game Factory adds a bounded orchestration boundary around the
existing adaptive planner and deterministic multi-agent production pipeline.

## Execution flow

1. Validate run ID, prompt length, unsigned 32-bit seed and repair budget.
2. Create an adaptive plan with the existing canonical planner.
3. Build through `runMultiAgentGamePipeline`.
4. Convert pre-build validation into bounded, uniquely identified gate checks.
5. Run runtime playtests only when a real playtest adapter is configured.
6. Run repair only through an explicitly injected adapter, then repeat validation
   and playtesting within the configured repair budget.
7. Emit ordered lifecycle events and optional checkpoints.

## Safety and accuracy

- Prompt input is capped at 4,000 Unicode code points.
- Repair attempts are capped at three.
- Per-stage timeout is capped at 120 seconds and total workflow timeout at 300 seconds.
- Gate results are checked for unique IDs, bounded detail strings and consistent pass state.
- Model output is not executed as code and this layer grants no filesystem, shell,
  network or credential access.
- Abort signals are passed to asynchronous playtest, repair and checkpoint adapters. Synchronous planner/build calls cannot be preempted by JavaScript timers; their elapsed time is checked immediately after they return. Async adapters must cooperate with AbortSignal for prompt cancellation.
- Checkpoint persistence executes inside the originating stage budget. A stalled checkpoint therefore fails with the same bounded stage/total timeout instead of hanging the factory outside its deadline. Checkpoint durability still depends on the caller-provided persistence adapter.
- Gate results are copied into an immutable validated snapshot so later mutation of builder/adapter-owned check arrays cannot silently change the recorded validation outcome.
- A generated build without a runtime playtest adapter is reported as
  `needs_playtest`, never as a completed playable game.

## Remaining integration gates

The adaptive planner and current multi-agent builder are connected. Runtime
playtest and automated repair remain opt-in adapter interfaces; they must be
connected to a sandboxed Mungil runtime harness and validated patch application
before autonomous repair can be considered production-ready.

## Verification

```sh
npx tsx --test src/engine/autonomousGameFactory.test.ts
npm run lint
npm test
npm run build
```
