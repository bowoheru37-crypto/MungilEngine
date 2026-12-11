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

test('SoAWorld preallocates component/transform buffers and reuses dense slots without stale handles', () => {
  const world = new SoAWorld(3);
  const positionBuffer = world.position;
  const activeBuffer = world.active;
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
  assert.equal(world.setVelocity(reused, firstGeneration, 1, 1, 1), false, 'stale generations cannot mutate reused entities');
  assert.equal(world.position, positionBuffer);
  assert.equal(world.active, activeBuffer);
  assert.equal(world.activeCount, 2);
  assert.equal(world.createEntity(), 2);
  assert.equal(world.createEntity(), -1, 'capacity is a hard bound');
  assert.equal(world.setTransform(2, world.generationOf(2), Number.NaN, 0, 0, 0, 0, 0, 1, 1, 1, 1), false);
  world.reset();
  assert.equal(world.activeCount, 0);
  assert.equal(world.availableCount, 3);
});

test('prepared MBIN2 register VM executes into stable typed buffers without result allocations', () => {
  // LOADI R0,3; LOADI R1,5; ADD R2,R0,R1; SPAWN3D R0,R1,R2; HALT
  const words = new Uint32Array([
    op(0x01, 0, 0, 0, 3),
    op(0x01, 1, 0, 0, 5),
    op(0x03, 2, 0, 1),
    op(0x0c, 0, 1, 2),
    op(0x0f),
  ]);
  const prepared = prepareRegisterProgram(words);
  assert.ok(prepared);
  words[0] = op(0x01, 0, 0, 0, 99); // prepared snapshot must not change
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

test('prepared bytecode snapshot cannot be mutated or forged after verification', () => {
  const words = new Uint32Array([op(0x01, 0, 0, 0, 17), op(0x0f)]);
  const prepared = prepareRegisterProgram(words);
  assert.ok(prepared);
  assert.equal(Object.isFrozen(prepared), true);
  assert.equal('instructions' in prepared, false);
  words[0] = op(0x01, 0, 0, 0, 99);
  const buffers = new RegisterVmBuffers();
  assert.equal(executePreparedRegisterProgram(prepared, buffers), VM_STATUS_HALTED);
  assert.equal(buffers.registers[0], 17, 'source mutation cannot alter verified executable bytes');
  assert.equal(executePreparedRegisterProgram({ instructionCount: 2 }, buffers), 2,
    'caller-created handles without a private verified snapshot are rejected');
});

test('prepared VM enforces gas budget and rejects invalid bytecode before execution', () => {
  // A bounded infinite loop: LOADI R0,1; JMP 1; HALT (unreachable but verified).
  const loop = new Uint32Array([op(0x01, 0, 0, 0, 1), op(0x09, 0, 0, 0, 1), op(0x0f)]);
  const preparedLoop = prepareRegisterProgram(loop);
  assert.ok(preparedLoop);
  const buffers = new RegisterVmBuffers();
  assert.equal(executePreparedRegisterProgram(preparedLoop, buffers, 7), VM_STATUS_GAS_LIMIT);
  assert.equal(buffers.steps, 7);

  assert.equal(prepareRegisterProgram(new Uint32Array([op(0x01, 0, 0, 0, 1)])), null, 'missing HALT is rejected');
  assert.equal(prepareRegisterProgram(new Uint32Array(0)), null);
  assert.equal(prepareRegisterProgram(new Uint32Array(513)), null);
});
