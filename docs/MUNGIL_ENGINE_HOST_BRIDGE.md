# Mungil Engine Host Command Bridge

This document specifies the bounded engine-side command boundary for Mungil WASM host ABI v1.

## Security boundary

Mungil WebAssembly receives only the capability imports declared by its verified program and allowed by the caller's policy:

| ABI import | Staged engine command | Meaning |
| --- | --- | --- |
| `emit(i32)` | `{ type: 'emit', value }` | Publish a numeric engine event code |
| `spawn3d(i32, i32, i32)` | `{ type: 'spawn3d', x, y, z }` | Request creation at an integer world position |
| `roty(i32) -> i32` | `{ type: 'roty', angle, yawDeg }` | Apply the deterministic yaw result |
| `mem_load/mem_store` | No host command | Operate only on the module's bounded 64-word sandbox |

No scene object, physics world, audio context, filesystem, network client, or renderer object is passed into WASM. A host command is data, not an object reference.

## Transaction and resource limits

- The WASM executor stages host calls locally while the module runs.
- The executor commits one immutable batch only when the module completes with trap code `OK`.
- A gas limit, arithmetic trap, invalid module, denied capability, or command-batch overflow commits nothing.
- The maximum staged batch is 256 commands per invocation.
- `MungilEngineCommandQueue` is a preallocated typed-array ring buffer; its default capacity is 1,024 commands and the configurable hard cap is 65,536.
- The queue rejects malformed integer fields, out-of-range ticks, non-monotonic tick writes, and batches that do not fit completely.
- Each queued command receives a monotonically increasing 32-bit sequence number. FIFO order is preserved within and across accepted batches.
- Draining is limited to the queue snapshot present at the start of the fixed-step phase. Commands appended by a trusted consumer are deferred rather than extending the current drain without bound.

The sink's `commitBatch` contract is synchronous and all-or-nothing. A custom sink must reject without side effects if it cannot accept the entire batch.

## Fixed-step integration

The runtime owns the simulation tick. It creates a sink for the current script phase and passes it to the WASM executor:

```ts
const sink = commandQueue.createSink(simulationTick);
const execution = await executeMungilWasmBytes(wasmBytes, {
  maxSteps: 512,
  allowedCapabilities: ['emit', 'spawn3d', 'roty'],
  hostCommandSink: sink,
});
if (execution.trap !== 'OK') {
  // No staged host command was committed.
}
```

The simulation/event phase drains commands through its current tick:

```ts
const report = commandQueue.drainThroughTick(simulationTick, {
  emit(value, tick, sequence) {
    eventSystem.enqueueNumericEvent(value, tick, sequence);
  },
  spawn3d(x, y, z, tick, sequence) {
    entityCommands.requestSpawn(x, y, z, tick, sequence);
  },
  roty(angle, yawDeg, tick, sequence) {
    transformCommands.requestYaw(angle, yawDeg, tick, sequence);
  },
});
```

The target methods are engine-owned integration points. They should be synchronous, deterministic, bounded, and idempotent by sequence when external effects can be retried. The bridge itself does not grant a script direct control over those subsystems.

## Compatibility

- Existing `executeMungilWasmBytes(bytes, options)` calls without `hostCommandSink` retain their previous result/log behavior.
- ABI v1 remains `mungil.v1`; the legacy `env` ABI v0 remains governed by the existing explicit compatibility policy.
- MBIN2 v2 and the legacy 16-bit instruction set are not modified.
- The command bridge is optional and does not change the Typed IR or WASM binary format.
