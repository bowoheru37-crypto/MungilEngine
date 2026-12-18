import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SoAWorld,
  RegisterVmBuffers,
  prepareRegisterProgram,
  executePreparedRegisterProgram,
  VM_STATUS_HALTED,
  VM_STATUS_GAS_LIMIT,
} from '../engine/runtime/zeroGc';

const op = (opcode: number, a = 0, b = 0, c = 0, imm = 0): number =>
  (((opcode & 0xff) << 24) | ((a & 0xff) << 16) | ((b & 0xff) << 8) | (c & 0xff) | (imm & 0xffff)) >>> 0;

test('SoAWorld preallocates buffers, reuses dense slots and rejects stale handles', () => {
  const world = new SoAWorld(3);
  const positionBuffer = world.position;
  const first = world.createEntity();
  const second = world.createEntity();
  assert.equal(first, 0);
  assert.equal(second, 1);
  assert.equal(world.activeCount, 2);
  const firstGeneration = world.generationOf(first);
  assert.equal(world.setTransform(first, firstGeneration, 1, 2, 3, 0, 0, 0, 1, 1, 1, 1), true);
  assert.equal(world.setVelocity(first, firstGeneration, 2, 0, -1), true);
  assert.equal(world.integratePositions(0.05), 2);
  assert.deepEqual(Array.from(world.position.slice(0, 3)), [Math.fround(1.1), 2, Math.fround(2.95)]);
  assert.equal(world.destroyEntity(first, firstGeneration), true);
  assert.equal(world.destroyEntity(first, firstGeneration), false);
  const reused = world.createEntity();
  assert.equal(reused, first);
  assert.notEqual(world.generationOf(reused), firstGeneration);
  assert.equal(world.isAlive(reused, firstGeneration), false);
  assert.equal(world.setVelocity(reused, firstGeneration, 1, 1, 1), false);
  assert.equal(world.position, positionBuffer);
  assert.equal(world.activeCount, 2);
  assert.equal(world.createEntity(), 2);
  assert.equal(world.createEntity(), -1);
  assert.equal(world.setTransform(2, world.generationOf(2), Number.NaN, 0, 0, 0, 1, 1, 1, 1, 1, 1), false);
  world.reset();
  assert.equal(world.activeCount, 0);
  assert.equal(world.availableCount, 3);
});

test('SoAWorld rejects Float32 overflow without partially integrating entities', () => {
  const world = new SoAWorld(2);
  const a = world.createEntity();
  const b = world.createEntity();
  assert.equal(world.setTransform(a, world.generationOf(a), 10, 0, 0, 0, 0, 0, 1, 1, 1, 1), true);
  assert.equal(world.setVelocity(a, world.generationOf(a), 1, 0, 0), true);
  assert.equal(world.setTransform(b, world.generationOf(b), 3.3e38, 0, 0, 0, 0, 0, 1, 1, 1, 1), true);
  assert.equal(world.setVelocity(b, world.generationOf(b), 3.3e38, 0, 0), true);
  assert.equal(world.integratePositions(0.1), -1);
  assert.equal(world.position[0], 10, 'preflight prevents partial world mutation');
});

test('prepared MBIN2 register VM snapshots verified bytes and reuses stable buffers', () => {
  const words = new Uint32Array([
    op(0x01, 0, 0, 0, 3),
    op(0x01, 1, 0, 0, 5),
    op(0x03, 2, 0, 1),
    op(0x0c, 0, 1, 2),
    op(0x0f),
  ]);
  const prepared = prepareRegisterProgram(words);
  assert.ok(prepared);
  words[0] = op(0x01, 0, 0, 0, 99);
  const buffers = new RegisterVmBuffers();
  const regs = buffers.registers;
  const ram = buffers.memory;
  assert.equal(executePreparedRegisterProgram(prepared, buffers, 64), VM_STATUS_HALTED);
  assert.equal(buffers.registers[0], 3);
  assert.equal(buffers.registers[1], 5);
  assert.equal(buffers.registers[2], 8);
  assert.equal(buffers.spawnCount, 1);
  assert.deepEqual([buffers.spawnedX[0], buffers.spawnedY[0], buffers.spawnedZ[0]], [3, 5, 8]);
  assert.equal(executePreparedRegisterProgram(prepared, buffers, 64), VM_STATUS_HALTED);
  assert.equal(buffers.registers, regs);
  assert.equal(buffers.memory, ram);
  assert.equal(buffers.registers[0], 3);
});

test('prepared bytecode handles cannot be forged and gas remains bounded', () => {
  const loop = new Uint32Array([op(0x01, 0, 0, 0, 1), op(0x09, 0, 0, 0, 1), op(0x0f)]);
  const prepared = prepareRegisterProgram(loop);
  assert.ok(prepared);
  const buffers = new RegisterVmBuffers();
  assert.equal(executePreparedRegisterProgram(prepared, buffers, 7), VM_STATUS_GAS_LIMIT);
  assert.equal(buffers.steps, 7);
  assert.equal(executePreparedRegisterProgram({ instructionCount: 2 }, buffers), 2);
  assert.equal(prepareRegisterProgram(new Uint32Array([op(0x01, 0, 0, 0, 1)])), null);
  assert.equal(prepareRegisterProgram(new Uint32Array(0)), null);
  assert.equal(prepareRegisterProgram(new Uint32Array(513)), null);
});
