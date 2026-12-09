import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_MUNGIL_ENGINE_COMMAND_QUEUE_CAPACITY,
  MAX_MUNGIL_HOST_COMMANDS_PER_BATCH,
  MungilEngineCommandQueue,
} from '../engine/mungilEngineHost';
import { compileMungilToWat, executeMungilWasmBytes } from '../engine/mungilWatBackend';

async function assembleMungil(source: string): Promise<Uint8Array> {
  const compiled = compileMungilToWat(source, { optimize: false });
  assert.equal(compiled.ok, true, JSON.stringify(compiled.diagnostics));
  const { default: wabtFactory } = await import('wabt');
  const wabt = await wabtFactory();
  const parsed = wabt.parseWat('mungil-engine-host.test.wat', compiled.watSource);
  try {
    parsed.resolveNames();
    parsed.validate();
    const binary = parsed.toBinary({
      log: false,
      canonicalize_lebs: true,
      relocatable: false,
      write_debug_names: false,
    });
    const bytes = new Uint8Array(binary.buffer.byteLength);
    bytes.set(binary.buffer);
    assert.equal(WebAssembly.validate(bytes.buffer), true);
    return bytes;
  } finally {
    parsed.destroy();
  }
}

function createTarget(received: string[]) {
  return {
    emit(value: number, tick: number, sequence: number) {
      received.push(`emit:${value}@${tick}#${sequence}`);
    },
    spawn3d(x: number, y: number, z: number, tick: number, sequence: number) {
      received.push(`spawn3d:${x},${y},${z}@${tick}#${sequence}`);
    },
    roty(angle: number, yawDeg: number, tick: number, sequence: number) {
      received.push(`roty:${angle},${yawDeg}@${tick}#${sequence}`);
    },
  };
}

test('Mungil engine command queue commits valid batches atomically and drains in tick/sequence order', () => {
  const queue = new MungilEngineCommandQueue(2);
  assert.equal(queue.capacity, 2);
  assert.equal(DEFAULT_MUNGIL_ENGINE_COMMAND_QUEUE_CAPACITY, 1024);

  const tick7 = queue.createSink(7);
  assert.equal(tick7.commitBatch([
    { type: 'emit', value: 11 },
    { type: 'spawn3d', x: 1, y: 2, z: 3 },
  ]), true);
  assert.equal(queue.pendingCount, 2);

  // Full queue rejects an entire batch, not just its tail.
  assert.equal(queue.createSink(8).commitBatch([{ type: 'emit', value: 12 }]), false);
  assert.equal(queue.pendingCount, 2);

  const received: string[] = [];
  const firstDrain = queue.drainThroughTick(6, createTarget(received));
  assert.deepEqual(firstDrain, { drained: 0, pending: 2, failedSequence: null });
  const secondDrain = queue.drainThroughTick(7, createTarget(received));
  assert.deepEqual(secondDrain, { drained: 2, pending: 0, failedSequence: null });
  assert.deepEqual(received, ['emit:11@7#0', 'spawn3d:1,2,3@7#1']);

  // The ring buffer can wrap and sequence numbers remain monotonic.
  assert.equal(queue.createSink(8).commitBatch([
    { type: 'roty', angle: 16, yawDeg: 90 },
    { type: 'emit', value: 90 },
  ]), true);
  const wrapped: string[] = [];
  const thirdDrain = queue.drainThroughTick(8, createTarget(wrapped));
  assert.deepEqual(thirdDrain, { drained: 2, pending: 0, failedSequence: null });
  assert.deepEqual(wrapped, ['roty:16,90@8#2', 'emit:90@8#3']);
  assert.equal(queue.createSink(7).commitBatch([{ type: 'emit', value: 1 }]), false);
});

test('Mungil engine command queue rejects invalid ticks, malformed values, and oversized batches without mutation', () => {
  const queue = new MungilEngineCommandQueue();
  assert.equal(queue.createSink(-1).commitBatch([{ type: 'emit', value: 1 }]), false);
  assert.equal(queue.createSink(1.5).commitBatch([{ type: 'emit', value: 1 }]), false);
  assert.equal(queue.createSink(0x1_0000_0000).commitBatch([{ type: 'emit', value: 1 }]), false);

  assert.equal(queue.enqueueBatch(1, [
    { type: 'emit', value: 3 },
    { type: 'spawn3d', x: 1, y: 2.25, z: 3 } as never,
  ]), false);
  assert.equal(queue.pendingCount, 0);

  const oversized = Array.from({ length: MAX_MUNGIL_HOST_COMMANDS_PER_BATCH + 1 }, (_, value) => ({
    type: 'emit' as const,
    value,
  }));
  assert.equal(queue.enqueueBatch(1, oversized), false);
  assert.equal(queue.pendingCount, 0);

  let getterExecuted = false;
  const accessorCommand = Object.defineProperty({ type: 'emit' }, 'value', {
    enumerable: true,
    get() {
      getterExecuted = true;
      return 7;
    },
  });
  assert.equal(queue.enqueueBatch(2, [accessorCommand as never]), false);
  assert.equal(getterExecuted, false);
  assert.equal(queue.enqueueBatch(2, [{
    type: 'emit',
    value: 7,
    unexpected: true,
  } as never]), false);
  const exoticCommand = Object.assign(Object.create({ inherited: true }), {
    type: 'emit',
    value: 7,
  });
  assert.equal(queue.enqueueBatch(2, [exoticCommand as never]), false);
  assert.equal(queue.pendingCount, 0);

  assert.throws(() => new MungilEngineCommandQueue(0), RangeError);
  assert.throws(() => new MungilEngineCommandQueue(65_537), RangeError);
});

test('WASM v1 capabilities stage engine commands and commit only after successful execution', async () => {
  const source = [
    'module game.host_bridge',
    'capability emit, spawn3d, roty',
    'fn main() -> void {',
    '  emit(7)',
    '  spawn3d(1, 2, 3)',
    '  let yaw: i32 = roty(16)',
    '  emit(yaw)',
    '}',
  ].join('\n');

  const bytes = await assembleMungil(source);
  const queue = new MungilEngineCommandQueue();
  const execution = await executeMungilWasmBytes(bytes, {
    maxSteps: 256,
    hostCommandSink: queue.createSink(41),
  });

  assert.equal(execution.trap, 'OK');
  assert.equal(execution.halted, true);
  assert.equal(queue.pendingCount, 4);

  const received: string[] = [];
  const drained = queue.drainThroughTick(41, createTarget(received));
  assert.deepEqual(drained, { drained: 4, pending: 0, failedSequence: null });
  assert.deepEqual(received, [
    'emit:7@41#0',
    'spawn3d:1,2,3@41#1',
    'roty:16,90@41#2',
    'emit:90@41#3',
  ]);
});

test('WASM traps, gas exhaustion, and command overflow never partially commit engine commands', async () => {
  const queue = new MungilEngineCommandQueue();
  const trapSource = [
    'module game.host_bridge_trap',
    'capability emit',
    'fn main() -> void {',
    '  emit(99)',
    '  let divisor: i32 = 0',
    '  let bad: i32 = 1 / divisor',
    '}',
  ].join('\n');
  const trapped = await executeMungilWasmBytes(await assembleMungil(trapSource), {
    maxSteps: 128,
    hostCommandSink: queue.createSink(1),
  });
  assert.equal(trapped.trap, 'TRAP_DIV_ZERO');
  assert.equal(queue.pendingCount, 0);

  const gasSource = [
    'module game.host_bridge_gas',
    'capability emit',
    'fn main() -> void {',
    '  let i: i32 = 0',
    '  while true { emit(i); i += 1 }',
    '}',
  ].join('\n');
  const gasLimited = await executeMungilWasmBytes(await assembleMungil(gasSource), {
    maxSteps: 32,
    hostCommandSink: queue.createSink(2),
  });
  assert.equal(gasLimited.trap, 'GAS_LIMIT');
  assert.equal(queue.pendingCount, 0);

  const overflowSource = [
    'module game.host_bridge_overflow',
    'capability emit',
    'fn main() -> void {',
    '  let i: i32 = 0',
    `  while i <= ${MAX_MUNGIL_HOST_COMMANDS_PER_BATCH} { emit(i); i += 1 }`,
    '}',
  ].join('\n');
  const overflow = await executeMungilWasmBytes(await assembleMungil(overflowSource), {
    maxSteps: 4096,
    hostCommandSink: queue.createSink(3),
  });
  assert.equal(overflow.trap, 'RUNTIME_ERROR');
  assert.ok(overflow.log.some((line) => line.includes('256-command atomic batch limit')));
  assert.equal(queue.pendingCount, 0);

  // Callers that do not opt into the new engine bridge retain the legacy
  // bounded-by-fuel execution path and are not subject to the queue batch cap.
  const legacyNoSink = await executeMungilWasmBytes(await assembleMungil(overflowSource), {
    maxSteps: 4096,
  });
  assert.equal(legacyNoSink.trap, 'OK');
  assert.equal(legacyNoSink.halted, true);
});

test('WASM command sink rejection fails closed and leaves the engine queue unchanged', async () => {
  const source = [
    'module game.host_bridge_reject',
    'capability emit',
    'fn main() -> void { emit(5) }',
  ].join('\n');
  const bytes = await assembleMungil(source);
  let commitCalls = 0;
  const execution = await executeMungilWasmBytes(bytes, {
    hostCommandSink: {
      commitBatch() {
        commitCalls += 1;
        return false;
      },
    },
  });
  assert.equal(commitCalls, 1);
  assert.equal(execution.trap, 'RUNTIME_ERROR');
  assert.ok(execution.log.some((line) => line.includes('Engine host did not accept')));
});
