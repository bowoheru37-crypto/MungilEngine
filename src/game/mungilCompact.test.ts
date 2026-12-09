import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compileAssembly,
  computeBytesChecksumUint32,
  decodeBinaryProgramMBIN2,
  encodeBinaryProgramMBIN2,
  runRegisterVm,
} from '../engine/bytecode.ts';
import {
  compileMungilSourceToMGC1,
  decodeCompactProgramMGC1,
  encodeCompactProgramMGC1,
  measureMgc1Size,
} from '../engine/mungilCompact.ts';

test('MGC1 round-trips all currently supported register opcodes losslessly', () => {
  const source = `
    LOADI R0, 7
    LOADI R1, -2
    MOV R2, R0
    ADD R3, R0, R1
    SUB R4, R0, R1
    MULQ R5, R0, R1
    SINQ R6, R0
    LOADM R7, M3
    STOREM R7, M4
    JMP done
    NOP
    done: JNZ R0, 12
    JZ R1, 12
    SPAWN3D R0, R1, R2
    ROTY R3, R4
    EMIT R5
    HALT
  `;
  const assembly = compileAssembly(source);
  assert.deepEqual(assembly.errors, []);
  const compact = encodeCompactProgramMGC1(assembly.instructions);
  const decoded = decodeCompactProgramMGC1(compact);
  assert.equal(decoded.ok, true, decoded.reason);
  assert.deepEqual(Array.from(decoded.instructions), Array.from(assembly.instructions));
});

test('MGC1 is deterministic and smaller than MBIN2 for representative programs', () => {
  const assembly = compileAssembly(`
    LOADI R0, 1
    LOADI R1, 2
    ADD R2, R0, R1
    EMIT R2
    HALT
  `);
  const compactA = encodeCompactProgramMGC1(assembly.instructions);
  const compactB = encodeCompactProgramMGC1(assembly.instructions);
  const mbin2 = encodeBinaryProgramMBIN2(assembly.instructions);
  assert.deepEqual(compactA, compactB);
  assert.ok(compactA.byteLength < mbin2.byteLength);
  const decoded = decodeCompactProgramMGC1(compactA);
  assert.equal(decoded.ok, true);
  const compactVm = runRegisterVm(decoded.instructions);
  const legacyVm = runRegisterVm(assembly.instructions);
  assert.deepEqual(compactVm.log, legacyVm.log);
  assert.equal(compactVm.halted, legacyVm.halted);
});

test('MGC1 rejects checksum mutations, truncation, trailing bytes and invalid signatures', () => {
  const assembly = compileAssembly('LOADI R0, 1\nEMIT R0\nHALT');
  const encoded = encodeCompactProgramMGC1(assembly.instructions);

  const mutated = encoded.slice();
  mutated[6] = (mutated[6] ?? 0) ^ 0x01;
  assert.equal(decodeCompactProgramMGC1(mutated).ok, false);

  assert.equal(decodeCompactProgramMGC1(encoded.subarray(0, encoded.length - 1)).ok, false);
  const withTrailingPayload = new Uint8Array(encoded.length + 1);
  withTrailingPayload.set(encoded.subarray(0, encoded.length - 4));
  withTrailingPayload[encoded.length - 4] = 0xaa;
  const trailingChecksumOffset = withTrailingPayload.length - 4;
  new DataView(withTrailingPayload.buffer).setUint32(
    trailingChecksumOffset,
    computeBytesChecksumUint32(withTrailingPayload, trailingChecksumOffset),
    true,
  );
  assert.equal(decodeCompactProgramMGC1(withTrailingPayload).reason, 'MGC1_TRAILING_PAYLOAD');

  const reservedBits = encodeCompactProgramMGC1(compileAssembly('NOP\nHALT').instructions);
  reservedBits[6] = (reservedBits[6] ?? 0) | 0x01;
  const reservedChecksumOffset = reservedBits.length - 4;
  new DataView(reservedBits.buffer).setUint32(
    reservedChecksumOffset,
    computeBytesChecksumUint32(reservedBits, reservedChecksumOffset),
    true,
  );
  assert.equal(decodeCompactProgramMGC1(reservedBits).reason, 'MGC1_RESERVED_BITS_NONZERO');

  const badMagic = encoded.slice();
  badMagic[0] = 0;
  assert.equal(decodeCompactProgramMGC1(badMagic).ok, false);
});

test('MGC1 refuses invalid source and never returns partial executable bytes', () => {
  const invalid = compileMungilSourceToMGC1('fn main() -> void { let x: i32 = true }');
  assert.equal(invalid.ok, false);
  assert.equal(invalid.bytes.byteLength, 0);
  assert.equal(invalid.instructionCount, 0);

  const noHalt = compileAssembly('LOADI R0, 1');
  assert.throws(() => encodeCompactProgramMGC1(noHalt.instructions), /HALT as the final instruction/);

  const valid = compileMungilSourceToMGC1('fn main() -> void { let x: i32 = 3 }');
  assert.equal(valid.ok, true, JSON.stringify(valid.diagnostics));
  const decoded = decodeCompactProgramMGC1(valid.bytes);
  assert.equal(decoded.ok, true, decoded.reason);
});

test('MGC1 size report measures exact deterministic container bytes against MBIN2 v2', () => {
  const assembly = compileAssembly('LOADI R0, 21\nEMIT R0\nHALT');
  const report = measureMgc1Size(assembly.instructions);
  assert.equal(report.instructionCount, assembly.instructions.length);
  assert.equal(report.mbin2Bytes, encodeBinaryProgramMBIN2(assembly.instructions).byteLength);
  assert.equal(report.mgc1Bytes, encodeCompactProgramMGC1(assembly.instructions).byteLength);
  assert.equal(report.bytesSaved, report.mbin2Bytes - report.mgc1Bytes);
  assert.equal(report.savingsPercent, Number(((report.bytesSaved / report.mbin2Bytes) * 100).toFixed(2)));
  assert.ok(report.bytesSaved > 0);
  assert.deepEqual(report, measureMgc1Size(assembly.instructions));
  assert.equal(Object.isFrozen(report), true);
});


test('MGC1 size measurement rejects unverified streams without mutating input', () => {
  const invalid = new Uint32Array([0x0f000001]);
  const original = invalid.slice();
  assert.throws(() => measureMgc1Size(invalid), /refuses unverified instructions/);
  assert.deepEqual(invalid, original);

  assert.throws(() => measureMgc1Size(new Uint32Array(0)), /HALT as the final instruction/);
});

test('MGC1 keeps MBIN2 v2 decoding intact and both formats execute equivalently', () => {
  const assembly = compileAssembly('LOADI R0, 21\nEMIT R0\nHALT');
  const compact = decodeCompactProgramMGC1(encodeCompactProgramMGC1(assembly.instructions));
  const mbin2 = decodeBinaryProgramMBIN2(encodeBinaryProgramMBIN2(assembly.instructions));
  assert.equal(compact.ok, true);
  assert.equal(mbin2.ok, true);
  assert.deepEqual(Array.from(compact.instructions), Array.from(mbin2.instructions));
});
