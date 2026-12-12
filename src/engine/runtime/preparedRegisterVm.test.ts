import assert from 'node:assert/strict';
import test from 'node:test';
import { ASM_PRESET_PROGRAMS, compileAssembly, runRegisterVm } from '../bytecode';
import {
  PREPARED_VM_ECO_POOL_SLOTS,
  RegisterVmBuffers,
  RegisterVmBufferPool,
  SoAVmExecutor,
  prepareRegisterProgram,
  executePreparedRegisterProgram,
  VM_STATUS_HALTED,
  VM_STATUS_GAS_LIMIT,
  VM_STATUS_INVALID,
  type SoAVmStepStats,
} from './preparedRegisterVm';
import { SoAWorld } from './soaWorld';

const op = (opcode: number, a = 0, b = 0, c = 0, imm = 0): number =>
  (((opcode & 0xff) << 24) | ((a & 0xff) << 16) | ((b & 0xff) << 8) | (c & 0xff) | (imm & 0xffff)) >>> 0;



test('prepared register VM matches canonical VM output using stable typed buffers', () => {
  // LOADI R0,3; LOADI R1,5; ADD R2,R0,R1; SPAWN3D R0,R1,R2; HALT
  const canonicalWords = new Uint32Array([
    op(0x01, 0, 0, 0, 3),
    op(0x01, 1, 0, 0, 5),
    op(0x03, 2, 0, 1),
    op(0x0c, 0, 1, 2),
    op(0x0f),
  ]);
  const words = new Uint32Array(canonicalWords);
  const prepared = prepareRegisterProgram(words);
  assert.ok(prepared);
  words[0] = op(0x01, 0, 0, 0, 99); // prepared snapshot must not change
  const canonical = runRegisterVm(canonicalWords, 64);
  assert.equal(canonical.halted, true);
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
  assert.deepEqual(Array.from(buffers.registers), canonical.registers);
  assert.deepEqual(
    Array.from({ length: buffers.spawnCount }, (_, index) => ({
      x: buffers.spawnedX[index], y: buffers.spawnedY[index], z: buffers.spawnedZ[index],
    })),
    canonical.spawned3d,
  );
  assert.equal(buffers.yawDeg, canonical.yawDeg);
});


test('prepared VM matches canonical execution for every verified ISA opcode family', () => {
  const sources = [
    ...ASM_PRESET_PROGRAMS.filter((preset) => preset.id !== 'oob_trap').map((preset) => preset.source),
    `
      NOP
      LOADI R0, #0
      JZ R0, finished
      LOADI R1, #99
    finished:
      MOV R2, R1
      HALT
    `,
  ];

  for (const source of sources) {
    const compiled = compileAssembly(source);
    assert.deepEqual(compiled.errors, []);
    const canonical = runRegisterVm(compiled.instructions, 256);
    assert.equal(canonical.verified, true);
    const prepared = prepareRegisterProgram(compiled.instructions);
    assert.ok(prepared);
    const buffers = new RegisterVmBuffers();
    const status = executePreparedRegisterProgram(prepared, buffers, 256);
    assert.equal(
      status,
      canonical.trap === 'GAS_LIMIT' ? VM_STATUS_GAS_LIMIT : VM_STATUS_HALTED,
      `prepared status must match canonical VM for source:\\n${source}`,
    );
    assert.equal(buffers.steps, canonical.steps);
    assert.deepEqual(Array.from(buffers.registers), canonical.registers);
    assert.deepEqual(
      Array.from(buffers.memory, (value, slot) => value === 0 ? null : ({ slot, value })).filter(Boolean),
      canonical.memoryNonZero,
    );
    assert.deepEqual(
      Array.from({ length: buffers.spawnCount }, (_, index) => ({
        x: buffers.spawnedX[index], y: buffers.spawnedY[index], z: buffers.spawnedZ[index],
      })),
      canonical.spawned3d,
    );
    assert.equal(buffers.yawDeg, canonical.yawDeg);
  }
});

test('prepared instruction snapshot cannot be mutated or forged after verification', () => {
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
  assert.equal(
    executePreparedRegisterProgram(prepared, null as unknown as RegisterVmBuffers),
    VM_STATUS_INVALID,
    'untrusted/missing output buffers must not crash the execution API',
  );
});

test('prepared VM enforces gas budget and rejects invalid bytecode before execution', () => {
  // A bounded infinite loop: LOADI R0,1; JMP 1; HALT (unreachable but verified).
  const loop = new Uint32Array([op(0x01, 0, 0, 0, 1), op(0x09, 0, 0, 0, 1), op(0x0f)]);
  const preparedLoop = prepareRegisterProgram(loop);
  assert.ok(preparedLoop);
  const buffers = new RegisterVmBuffers();
  assert.equal(executePreparedRegisterProgram(preparedLoop, buffers, 7), VM_STATUS_GAS_LIMIT);
  assert.equal(buffers.steps, 7);
  const canonicalLoop = runRegisterVm(loop, 7);
  assert.equal(canonicalLoop.halted, false);
  assert.equal(canonicalLoop.trap, 'GAS_LIMIT');
  assert.equal(buffers.steps, canonicalLoop.steps);

  assert.equal(prepareRegisterProgram(new Uint32Array([op(0x01, 0, 0, 0, 1)])), null, 'missing HALT is rejected');
  assert.equal(prepareRegisterProgram(new Uint32Array(0)), null);
  assert.equal(prepareRegisterProgram(new Uint32Array(513)), null);
});

test('RegisterVmBufferPool packs VM contexts into bounded contiguous slabs with generation-checked leases and EMIT capture', () => {
  assert.throws(() => new RegisterVmBufferPool(0), RangeError);
  assert.throws(() => new RegisterVmBufferPool(1024), RangeError);

  const pool = new RegisterVmBufferPool(2);
  assert.equal(pool.slabByteLength, 2 * ((16 + 64 + 16) * 4 + 32 * 3 * 4));

  const leaseA = { slot: -1, generation: 0 };
  const leaseB = { slot: -1, generation: 0 };
  assert.equal(pool.acquireLease(leaseA), true);
  assert.equal(pool.acquireLease(leaseB), true);
  assert.equal(pool.acquireSlot(), -1);
  assert.equal(pool.exhaustedCount, 1);
  assert.equal(pool.peakActive, 2);

  // Script increments persistent memory slot [0] by 1 on every tick and emits result.
  const counterAsm = compileAssembly(`
    LOADM R1, [0]
    LOADI R2, #1
    ADD R1, R1, R2
    STOREM R1, [0]
    EMIT R1
    HALT
  `);
  assert.deepEqual(counterAsm.errors, []);
  const counterProg = prepareRegisterProgram(counterAsm.instructions);
  assert.ok(counterProg);

  assert.equal(pool.executeSlot(counterProg, leaseA.slot, leaseA.generation, 64, { preserveMemory: true }), VM_STATUS_HALTED);
  assert.equal(pool.executeSlot(counterProg, leaseA.slot, leaseA.generation, 64, { preserveMemory: true }), VM_STATUS_HALTED);
  assert.equal(pool.readMemory(leaseA.slot, leaseA.generation, 0), 2);
  assert.equal(pool.slotEmitCount[leaseA.slot], 1);
  assert.equal(pool.readEmitted(leaseA.slot, leaseA.generation, 0), 2);

  // Releasing slot A and re-acquiring bumps generation and clears previous RAM.
  assert.equal(pool.releaseSlot(leaseA.slot, leaseA.generation), true);
  assert.equal(pool.releaseSlot(leaseA.slot, leaseA.generation), false);
  assert.equal(pool.executeSlot(counterProg, leaseA.slot, leaseA.generation, 64), VM_STATUS_INVALID);

  const reusedSlot = pool.acquireSlot();
  assert.equal(reusedSlot, leaseA.slot);
  const reusedGen = pool.generationOf(reusedSlot);
  assert.notEqual(reusedGen, leaseA.generation);
  assert.equal(pool.executeSlot(counterProg, reusedSlot, reusedGen, 64, { preserveMemory: true }), VM_STATUS_HALTED);
  assert.equal(pool.readMemory(reusedSlot, reusedGen, 0), 1);

  pool.dispose();
  assert.equal(pool.disposed, true);
  assert.equal(pool.acquireSlot(), -1);
});

test('SoAVmExecutor binds ECS entities, enforces cumulative tick gas fairness, writes back velocity, and reclaims destroyed entities', () => {
  const world = new SoAWorld(4);
  const pool = new RegisterVmBufferPool(3);
  const executor = new SoAVmExecutor(world, { pool });

  // Script computes velocity in R5..R7 (Q8: vx = 512 => 2.0 u/s, vz = -256 => -1.0 u/s) and emits R0 (position.x Q8).
  const moverAsm = compileAssembly(`
    LOADI R5, #512
    LOADI R6, #0
    LOADI R7, #-256
    EMIT R0
    HALT
  `);
  assert.deepEqual(moverAsm.errors, []);
  const moverProg = prepareRegisterProgram(moverAsm.instructions);
  assert.ok(moverProg);

  const e0 = world.createEntity();
  const g0 = world.generationOf(e0);
  const e1 = world.createEntity();
  const g1 = world.generationOf(e1);
  const e2 = world.createEntity();
  const g2 = world.generationOf(e2);
  world.setTransform(e0, g0, 1, 0, 2, 0, 0, 0, 1, 1, 1, 1);
  world.setTransform(e1, g1, 3, 0, 4, 0, 0, 0, 1, 1, 1, 1);
  world.setTransform(e2, g2, 5, 0, 6, 0, 0, 0, 1, 1, 1, 1);

  assert.equal(executor.bindEntity(e0, g0, moverProg), true);
  assert.equal(executor.bindEntity(e1, g1, moverProg), true);
  assert.equal(executor.bindEntity(e2, g2, moverProg), true);
  assert.equal(pool.activeCount, 3);

  // Tick 1 with tight frame gas (10 steps = enough for 2 entities of 5 steps each) defers 3rd entity fairly.
  const stats: SoAVmStepStats = {
    boundCount: 0,
    executedCount: 0,
    deferredCount: 0,
    reclaimedCount: 0,
    totalGasUsed: 0,
    haltedCount: 0,
    gasLimitedCount: 0,
    trappedCount: 0,
  };
  executor.stepAllInto(0.05, stats, { maxTickGas: 10, writeBack: 'velocity_q8' });
  assert.equal(stats.executedCount, 2);
  assert.equal(stats.deferredCount, 1);
  assert.equal(stats.totalGasUsed, 10);

  // Verify Q8 seeded X position was received in R0 on e0, and velocity was written back to e0 & e1.
  const h0 = executor.getEntityVmHandle(e0, g0);
  const h2 = executor.getEntityVmHandle(e2, g2);
  assert.ok(h0 && h2);
  assert.equal(pool.readEmitted(h0.slot, h0.generation, 0), 256);

  // Tick 2 starts at deferred entity e2 via round-robin cursor!
  executor.stepAllInto(0.05, stats, { maxTickGas: 5, writeBack: 'velocity_q8' });
  assert.equal(stats.executedCount, 1);
  assert.equal(pool.readEmitted(h2.slot, h2.generation, 0), 1280); // 5 * 256

  // Integrate ECS transforms using VM-computed velocities.
  assert.equal(world.integratePositions(0.05), 3);
  assert.ok(Math.abs(world.position[e0 * 3]! - 1.1) < 0.001);
  assert.ok(Math.abs(world.position[e2 * 3 + 2]! - 5.95) < 0.001);

  // Destroying e1 in SoAWorld automatically reclaims its VM pool slot on next stepAllInto.
  assert.equal(world.destroyEntity(e1, g1), true);
  executor.stepAllInto(0.016, stats, { maxTickGas: 64 });
  assert.equal(stats.reclaimedCount, 1);
  assert.equal(executor.activeBoundCount, 2);
  assert.equal(pool.activeCount, 2);

  executor.dispose();
  assert.equal(pool.activeCount, 0);
});

test('RegisterVmBufferPool enforces low-memory pressure trimming, post-dispose reclamation, program-swap isolation, and 10k-tick zero-leak churn', () => {
  const ecoPool = RegisterVmBufferPool.forDeviceTier('eco');
  assert.equal(ecoPool.capacity, PREPARED_VM_ECO_POOL_SLOTS);
  assert.equal(ecoPool.effectiveCapacity, PREPARED_VM_ECO_POOL_SLOTS);
  assert.ok(ecoPool.slabByteLength > 0 && ecoPool.slabByteLength < 32 * 1024);

  // Critical pressure halves effective slot lease ceiling without reallocating slabs
  assert.equal(ecoPool.trimMemory('critical'), PREPARED_VM_ECO_POOL_SLOTS);
  assert.equal(ecoPool.effectiveCapacity, Math.ceil(PREPARED_VM_ECO_POOL_SLOTS * 0.5));
  const acquiredSlots: Array<{ slot: number; gen: number }> = [];
  for (let i = 0; i < PREPARED_VM_ECO_POOL_SLOTS; i += 1) {
    const slot = ecoPool.acquireSlot();
    if (slot >= 0) {
      acquiredSlots.push({ slot, gen: ecoPool.generationOf(slot) });
    }
  }
  assert.equal(acquiredSlots.length, Math.ceil(PREPARED_VM_ECO_POOL_SLOTS * 0.5));
  assert.equal(ecoPool.acquireSlot(), -1);
  assert.equal(ecoPool.availableCount, 0);

  for (const item of acquiredSlots) {
    assert.equal(ecoPool.releaseSlot(item.slot, item.gen), true);
  }
  ecoPool.setMemoryPressure('normal');
  assert.equal(ecoPool.availableCount, PREPARED_VM_ECO_POOL_SLOTS);
  ecoPool.dispose();
  assert.equal(ecoPool.slabByteLength, 0);
  assert.equal(ecoPool.availableCount, 0);

  // ROTY -0 normalization check
  const rotyWords = new Uint32Array([op(0x01, 1, 0, 0, (-64) & 0xffff), op(0x0d, 0, 1), op(0x0f)]);
  const rotyProg = prepareRegisterProgram(rotyWords);
  assert.ok(rotyProg);
  const rotyBuf = new RegisterVmBuffers();
  assert.equal(executePreparedRegisterProgram(rotyProg, rotyBuf, 16), VM_STATUS_HALTED);
  assert.equal(Object.is(rotyBuf.yawDeg, 0), true, 'ROTY must normalize -0 to +0');

  // Program hot-swap clears old persistent RAM & 10,000-tick create/bind/step/destroy churn stays leak-free
  const progAAsm = compileAssembly(`
    LOADM R1, [0]
    LOADI R2, #1
    ADD R1, R1, R2
    STOREM R1, [0]
    EMIT R1
    HALT
  `);
  const progBAsm = compileAssembly(`
    LOADM R1, [0]
    EMIT R1
    HALT
  `);
  assert.deepEqual(progAAsm.errors, []);
  assert.deepEqual(progBAsm.errors, []);
  const progA = prepareRegisterProgram(progAAsm.instructions)!;
  const progB = prepareRegisterProgram(progBAsm.instructions)!;

  const world = new SoAWorld(8);
  const pool = new RegisterVmBufferPool(8);
  const executor = new SoAVmExecutor(world, { pool });
  const e = world.createEntity();
  const g = world.generationOf(e);
  assert.equal(executor.bindEntity(e, g, progA, { preserveMemory: true }), true);
  const stats: SoAVmStepStats = {
    boundCount: 0,
    executedCount: 0,
    deferredCount: 0,
    reclaimedCount: 0,
    totalGasUsed: 0,
    haltedCount: 0,
    gasLimitedCount: 0,
    trappedCount: 0,
  };
  executor.stepAllInto(0.016, stats);
  const h = executor.getEntityVmHandle(e, g)!;
  assert.equal(pool.readMemory(h.slot, h.generation, 0), 1);

  // Rebinding same entity to progB clears slot RAM immediately
  assert.equal(executor.bindEntity(e, g, progB, { preserveMemory: true }), true);
  assert.equal(pool.readMemory(h.slot, h.generation, 0), 0);
  world.destroyEntity(e, g);
  executor.stepAllInto(0.016, stats);

  // 10,000-cycle churn stress test on 8-slot pool
  for (let tick = 0; tick < 10_000; tick += 1) {
    const ent = world.createEntity();
    const gen = world.generationOf(ent);
    assert.ok(ent >= 0);
    assert.equal(executor.bindEntity(ent, gen, progA, { preserveMemory: true }), true);
    executor.stepAllInto(0.016, stats, { maxTickGas: 64 });
    assert.equal(world.destroyEntity(ent, gen), true);
    executor.stepAllInto(0.016, stats, { maxTickGas: 64 });
  }
  assert.equal(pool.activeCount, 0);
  assert.equal(pool.exhaustedCount, 0);
  assert.equal(executor.activeBoundCount, 0);

  pool.dispose();
  assert.equal(executor.bindEntity(world.createEntity(), 1, progA), false);
  executor.dispose();
});

test('SoAVmExecutor forwards setMemoryPressure and trimMemory while sweeping dead entities cleanly', () => {
  const world = new SoAWorld(8);
  const pool = RegisterVmBufferPool.forDeviceTier('eco');
  const executor = new SoAVmExecutor(world, { pool });
  const asm = compileAssembly('LOADI R0, #7\nHALT');
  assert.deepEqual(asm.errors, []);
  const prog = prepareRegisterProgram(asm.instructions)!;

  const e0 = world.createEntity();
  const g0 = world.generationOf(e0);
  const e1 = world.createEntity();
  const g1 = world.generationOf(e1);
  assert.equal(executor.bindEntity(e0, g0, prog), true);
  assert.equal(executor.bindEntity(e1, g1, prog), true);
  assert.equal(executor.activeBoundCount, 2);

  // Destroy e0 so trimMemory reclaims it while applying critical pressure to the pool
  assert.equal(world.destroyEntity(e0, g0), true);
  const scrubbed = executor.trimMemory('critical');
  assert.equal(scrubbed, PREPARED_VM_ECO_POOL_SLOTS - 1);
  assert.equal(executor.activeBoundCount, 1);
  assert.equal(pool.activeCount, 1);
  assert.equal(pool.effectiveCapacity, Math.ceil(PREPARED_VM_ECO_POOL_SLOTS * 0.5));
  assert.equal(pool.availableCount, pool.effectiveCapacity - 1);

  executor.setMemoryPressure('normal');
  assert.equal(pool.effectiveCapacity, PREPARED_VM_ECO_POOL_SLOTS);
  assert.equal(pool.availableCount, PREPARED_VM_ECO_POOL_SLOTS - 1);

  executor.dispose();
});

