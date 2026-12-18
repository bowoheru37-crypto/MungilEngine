# Zero-GC ECS and VM Runtime Contract

## Scope

The TypeScript runtime provides a fixed-capacity structure-of-arrays world and a prepared MBIN2 register-VM execution path. It complements existing platform runtimes and does not replace the canonical scene graph, simulation owner, assembler, verifier or MBIN2 v2 wire format.

## Allocation and ownership

- Construct `SoAWorld`, `RegisterVmBuffers` and prepared programs during scene/program loading, never inside the frame loop.
- ECS storage uses preallocated typed arrays for transforms, velocity, flags, generations and dense/free indices.
- Capacity is fixed at construction (1..16,384); exhaustion returns `-1` and never grows storage.
- Entity mutations and destruction require a slot plus generation token. Destroy uses swap-remove from the dense active list.
- Transform/velocity inputs must be finite and representable as Float32. Integration preflights all active transforms before writing, so overflow cannot partially update the world.
- Bytecode is copied and verified once by `prepareRegisterProgram`. The executable snapshot is private to this module and cannot be changed through the caller's source buffer.
- The prepared VM reuses caller-owned register, RAM and spawn-coordinate buffers, returns numeric status codes and applies a bounded gas budget.
- Untrusted or changed bytecode must be prepared and verified again. Do not bypass the canonical verifier.

## Performance boundaries

- “Zero-GC” means no intentional per-entity/per-instruction allocations in the documented hot-path methods after construction; it does not mean the JS engine, browser, UI, host or full application never performs garbage collection.
- 60 FPS is a target, not a guarantee: the total frame budget is 16.67 ms across simulation, UI, rendering, audio, OS scheduling and thermal throttling.
- Start low-entry profiles with measured capacity and frame budgets. Do not increase limits without device telemetry.
- No physical Itel A70 performance result or Android API 21 compatibility result is claimed by these unit tests.

## Acceptance gates

1. Exact-head Node 22/24/26 lint, build and test suite pass.
2. Differential tests compare all supported opcodes and trap cases against the canonical register VM.
3. Stress tests cover capacity, reuse, stale generations, reset, invalid numeric inputs and repeated execution.
4. Android API 21 build/install/launch tests and native instrumentation are separate gates.
5. Record p50/p95/p99 frame time, heap allocation/GC pauses, peak memory and thermal behavior on physical devices before making performance claims.
