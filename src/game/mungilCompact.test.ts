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
  buildMungilCompilerManifest,
  compileMungilSourceToMGC1,
  decodeCompactProgramMGC1,
  encodeCompactProgramMGC1,
  measureCanonicalCorpusBaseline,
  measureMgc1Size,
  measureMungilMultiTargetSizes,
  MUNGIL_TARGET_CAPABILITY_MANIFESTS,
} from '../engine/mungilCompact.ts';
import {
  compileMungilSource,
  compileMungilToWat,
  evaluateTypedIr,
} from '../engine/mungilLang.ts';
import { compileMungilToC99 } from '../engine/mungilC99Backend.ts';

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

test('optimizeTypedIr eliminates unreachable functions without changing semantics or library modules', () => {
  const sourceWithDeadHelpers = `
    module opt.reachability
    capability emit

    fn dead_leaf(a: i32) -> i32 {
      return a * 9 + 13
    }

    fn dead_chain(x: i32) -> i32 {
      return dead_leaf(x) + 1
    }

    fn live_helper(v: i32) -> i32 {
      return v + 5
    }

    fn main() -> i32 {
      let out: i32 = live_helper(37)
      emit(out)
      return out
    }
  `;
  const plainWat = compileMungilToWat(sourceWithDeadHelpers, { optimize: false, allowedCapabilities: ['emit'] });
  const optWat = compileMungilToWat(sourceWithDeadHelpers, { optimize: true, allowedCapabilities: ['emit'] });
  assert.equal(plainWat.ok, true);
  assert.equal(optWat.ok, true);
  assert.equal(plainWat.ir!.functions.length, 4);
  assert.equal(optWat.ir!.functions.length, 2);
  assert.deepEqual(
    optWat.ir!.functions.map((f) => f.name),
    ['live_helper', 'main']
  );
  assert.ok(optWat.watSource.length < plainWat.watSource.length);

  const plainC99 = compileMungilToC99(sourceWithDeadHelpers, { optimize: false, allowedCapabilities: ['emit'] });
  const optC99 = compileMungilToC99(sourceWithDeadHelpers, { optimize: true, allowedCapabilities: ['emit'] });
  assert.equal(optC99.ok, true);
  assert.ok(optC99.cSource.length < plainC99.cSource.length);

  const plainOracle = evaluateTypedIr(plainWat.ir!, { allowedCapabilities: ['emit'] });
  const optOracle = evaluateTypedIr(optWat.ir!, { allowedCapabilities: ['emit'] });
  assert.equal(optOracle.returnValue, plainOracle.returnValue);
  assert.equal(optOracle.returnValue, 42);

  // Library modules without main keep all exported functions intact
  const libraryOnly = compileMungilSource(
    'fn add_one(x: i32) -> i32 { return x + 1 }\nfn add_two(x: i32) -> i32 { return x + 2 }',
    { requireMain: false, optimize: true }
  );
  assert.equal(libraryOnly.ok, true);
  assert.equal(libraryOnly.ir!.functions.length, 2);
});

test('buildMungilCompilerManifest produces comment/whitespace-invariant semanticHash and canonical target manifests', () => {
  const srcA = 'module demo.hash\ncapability emit\nfn dead() -> i32 { return 9 }\nfn main() -> void { emit(42) }';
  const srcB = [
    '// leading comment',
    'module demo.hash',
    'capability emit',
    'fn dead() -> i32 { return 9 }',
    'fn main() -> void {',
    '  emit( 42 ) // inline note',
    '}',
  ].join('\n');

  const manifestA = buildMungilCompilerManifest(srcA, { allowedCapabilities: ['emit'], profile: 'tiny' });
  const manifestB = buildMungilCompilerManifest(srcB, { allowedCapabilities: ['emit'], profile: 'tiny' });
  assert.equal(manifestA.ok, true);
  assert.equal(manifestB.ok, true);
  assert.notEqual(manifestA.rawSourceHash, manifestB.rawSourceHash);
  assert.equal(manifestA.semanticHash, manifestB.semanticHash);
  assert.equal(manifestA.unreachableFunctionsEliminated, 1);
  assert.deepEqual(manifestA.usedCapabilities, ['emit']);

  const sizes = measureMungilMultiTargetSizes(srcA, { allowedCapabilities: ['emit'] });
  assert.equal(sizes.ok, true);
  assert.ok(sizes.mgc1Bytes !== null && sizes.mbin2Bytes !== null && sizes.mgc1Bytes < sizes.mbin2Bytes);
  assert.ok(sizes.watBytes !== null && sizes.watBytes > 0);
  assert.ok(sizes.c99Bytes !== null && sizes.c99Bytes > 0);

  const baseline = measureCanonicalCorpusBaseline();
  assert.equal(baseline.length, 3);
  assert.ok(baseline.every((entry) => entry.report.ok && (entry.report.mgc1Bytes ?? 0) < (entry.report.mbin2Bytes ?? 0)));

  assert.equal(MUNGIL_TARGET_CAPABILITY_MANIFESTS.mbin2_v2.deterministicGasLimit, true);
  assert.equal(MUNGIL_TARGET_CAPABILITY_MANIFESTS.wasm_v1.supportsUserCalls, true);
  assert.equal(MUNGIL_TARGET_CAPABILITY_MANIFESTS.c99_v1.supportsUserCalls, true);
});

test('Assembly peephole compaction eliminates redundant scratch LOADI while preserving VM equivalence', () => {
  const src = `
    module opt.peephole
    capability emit, mem
    fn main() -> void {
      mem_store(0, 5)
      mem_store(1, 8)
      let x: i32 = mem_load(0)
      let y: i32 = mem_load(1)
      let neg_x: i32 = -x
      let neg_y: i32 = -y
      emit(neg_x + neg_y)
    }
  `;
  const compiled = compileMungilSource(src, { allowedCapabilities: ['emit', 'mem'], optimize: true });
  assert.equal(compiled.ok, true, JSON.stringify(compiled.diagnostics));
  // Unary '-' emits LOADI R14, #0; peephole should retain only ONE LOADI R14, #0 in the block
  const loadiR14Zeros = compiled.asmSource.split('\n').filter((l) => l.trim() === 'LOADI R14, #0');
  assert.equal(loadiR14Zeros.length, 1);
  const vmRes = evaluateTypedIr(compiled.ir!, { allowedCapabilities: ['emit', 'mem'] });
  assert.equal(vmRes.trap, 'OK');
  assert.ok(vmRes.log.includes('EMIT=-13'));
});
