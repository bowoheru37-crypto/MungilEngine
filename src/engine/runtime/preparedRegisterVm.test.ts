import assert from 'node:assert/strict';
import test from 'node:test';
import { ASM_PRESET_PROGRAMS, compileAssembly, runRegisterVm } from '../bytecode';
import {
  RegisterVmBuffers,
  prepareRegisterProgram,
  executePreparedRegisterProgram,
  VM_STATUS_HALTED,
  VM_STATUS_GAS_LIMIT,
  VM_STATUS_INVALID,
} from './preparedRegisterVm';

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
