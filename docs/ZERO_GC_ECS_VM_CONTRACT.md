# Zero-GC ECS and VM Runtime Contract

## Scope

`src/engine/runtime/zeroGc.ts` adds a fixed-capacity TypeScript SoA world and a prepared MBIN2 register-VM execution path. It complements the existing Kotlin `SoAWorld` and VM scratch implementations; it does not replace either runtime or introduce a second scene graph.

## Allocation and ownership rules

- Construct `SoAWorld`, `RegisterVmBuffers` and prepared programs during scene/program loading, never inside the frame loop.
- ECS component storage is structure-of-arrays: `Float32Array` TRS/velocity, `Uint32Array` masks/flags/generations, `Uint8Array` activity and `Int32Array` free/dense indices.
- Capacity is fixed at construction (1..16,384); exhaustion returns `-1` and never grows storage.
- Entity slots are generation-checked. Every entity mutation/destruction requires the caller's slot plus generation token; stale tokens cannot mutate or destroy a reused slot. Destroy uses swap-remove from the dense active list.
- Transform writes validate all scalar inputs before mutating the stored tuple.
- Bytecode is copied and verified once by `prepareRegisterProgram`. The resulting instruction snapshot is not exposed as a mutable caller-owned source buffer.
- `executePreparedRegisterProgram` reuses caller-owned registers, RAM and spawn-coordinate buffers. It returns numeric status codes and does not build logs, object arrays, diagnostic maps or result objects.
- Untrusted or newly changed bytecode must be prepared and verified again. Do not bypass verifier checks for convenience.
- The existing `runRegisterVm` and diagnostics APIs remain compatible and continue to serve tooling/debug output; use the prepared API for repeated gameplay execution.

## Device and frame budgets

- 60 FPS is a target, not a guarantee: the total frame budget is 16.67 ms, including JavaScript/Kotlin, WebView, rendering, audio, OS scheduling and thermal throttling.
- Keep simulation fixed-step and bounded; cap VM gas per tick and ECS capacity per world.
- Low-entry Android profile should begin with a 256–1,024 entity budget, 1/30-second simulation cadence where required, low render resolution and bounded particles. Increase only from measured device telemetry.
- Avoid claims of zero process-wide GC: host runtimes, UI, asset loading and browser internals may still allocate. The guarantee is limited to the documented ECS integration and prepared VM hot-path methods after construction.
- No Itel A70 physical-device result is claimed by unit tests or CI alone.

## Acceptance gates

1. Node 22/24 lint, build and complete test suite pass on the exact PR head.
2. Android API 21 debug/release install and launch checks pass; add native instrumentation for the corresponding Kotlin hot paths before claiming Android-wide zero-allocation behavior.
3. Compare VM output against the canonical verifier/legacy `runRegisterVmReuse` for all supported opcodes and traps.
4. Stress entity create/destroy/reuse at capacity, generation rollover, invalid transform inputs and repeated scene resets.
5. Benchmark p50/p95/p99 frame time, heap allocation/GC pauses, peak memory and thermal behavior on a physical Itel A70. 60 FPS acceptance requires sustained frame times at or below 16.67 ms under a declared workload, not a synthetic microbenchmark alone.
