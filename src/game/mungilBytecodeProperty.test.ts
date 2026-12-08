import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compileAssembly,
  decodeBinaryProgramMBIN2,
  disassembleAssemblyBytecode,
  encodeBinaryProgramMBIN2,
  runRegisterVm,
} from '../engine/bytecode';
import {
  compileMungilSource,
  evaluateTypedIr,
} from '../engine/mungilLang';

/** Small deterministic PRNG: fixtures must be reproducible across Node versions. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state;
  };
}

function expression(random: () => number, depth: number): string {
  if (depth === 0 || (random() & 3) === 0) {
    return String((random() % 7) - 3);
  }
  const operators = ['+', '-'] as const;
  const operator = operators[random() % operators.length]!;
  return `(${expression(random, depth - 1)} ${operator} ${expression(random, depth - 1)})`;
}

test('seeded MBIN2-compatible Mungil expressions preserve semantics through optimization, Typed IR and MBIN2 VM', () => {
  const random = seeded(0x2d6a2026);
  for (let sample = 0; sample < 64; sample += 1) {
    const expr = expression(random, 3);
    const source = `
      module conformance.seed_${sample}
      capability emit
      fn main() -> void {
        emit(${expr})
      }
    `;

    const plain = compileMungilSource(source, { optimize: false });
    const optimized = compileMungilSource(source, { optimize: true });
    assert.equal(plain.ok, true, `unoptimized sample ${sample}: ${JSON.stringify(plain.diagnostics)}`);
    assert.equal(optimized.ok, true, `optimized sample ${sample}: ${JSON.stringify(optimized.diagnostics)}`);
    assert.ok(plain.ir);
    assert.ok(optimized.ir);
    assert.ok(plain.assembly);
    assert.ok(optimized.assembly);

    const reference = evaluateTypedIr(plain.ir, { maxSteps: 256 });
    const optimizedReference = evaluateTypedIr(optimized.ir, { maxSteps: 256 });
    const plainBinary = encodeBinaryProgramMBIN2(plain.assembly.instructions);
    const optimizedBinary = encodeBinaryProgramMBIN2(optimized.assembly.instructions);
    const decodedPlain = decodeBinaryProgramMBIN2(plainBinary);
    const decodedOptimized = decodeBinaryProgramMBIN2(optimizedBinary);
    assert.ok(decodedPlain.ok, `plain MBIN2 envelope sample ${sample}`);
    assert.ok(decodedOptimized.ok, `optimized MBIN2 envelope sample ${sample}`);
    const plainVm = runRegisterVm(decodedPlain.instructions, 256);
    const optimizedVm = runRegisterVm(decodedOptimized.instructions, 256);
    assert.equal(reference.halted, true, `reference sample ${sample}`);
    assert.equal(optimizedReference.halted, true, `optimized reference sample ${sample}`);
    assert.equal(plainVm.halted, true, `plain MBIN2 VM sample ${sample}`);
    assert.equal(optimizedVm.halted, true, `optimized MBIN2 VM sample ${sample}`);
    assert.equal(plainVm.trap, 'OK', `plain VM trap sample ${sample}`);
    assert.equal(optimizedVm.trap, 'OK', `optimized VM trap sample ${sample}`);
    // IR and bytecode VM include different register annotations in diagnostics.
    // Normalize only that presentation detail; emitted values must remain identical.
    const normalizeOutput = (log: string[]) => log.map((entry) => entry.replace(/^EMIT R\\d+=/, 'EMIT='));
    assert.deepEqual(normalizeOutput(optimizedReference.log), normalizeOutput(reference.log), `optimizer parity sample ${sample}`);
    assert.deepEqual(normalizeOutput(plainVm.log), normalizeOutput(reference.log), `plain MBIN2 VM parity sample ${sample}`);
    assert.deepEqual(normalizeOutput(optimizedVm.log), normalizeOutput(reference.log), `optimized MBIN2 VM parity sample ${sample}`);
  }
});

test('MBIN2 decoding respects typed-array byte offsets and rejects malformed envelope mutations', () => {
  const program = compileAssembly('LOADI R0, #-17\nLOADI R1, #9\nADD R2, R0, R1\nEMIT R2\nHALT');
  assert.deepEqual(program.errors, []);
  const encoded = encodeBinaryProgramMBIN2(program.instructions);

  const padded = new Uint8Array(encoded.length + 11);
  padded.fill(0xa5);
  padded.set(encoded, 5);
  const view = padded.subarray(5, 5 + encoded.length);
  const decoded = decodeBinaryProgramMBIN2(view);
  assert.equal(decoded.ok, true);
  assert.deepEqual(decoded.instructions, program.instructions);

  const checksumMutation = new Uint8Array(view);
  checksumMutation[8] ^= 0x80;
  assert.equal(decodeBinaryProgramMBIN2(checksumMutation).ok, false);

  const trailingByte = new Uint8Array(encoded.length + 1);
  trailingByte.set(encoded);
  assert.equal(decodeBinaryProgramMBIN2(trailingByte).ok, false);

  const truncated = encoded.subarray(0, encoded.length - 1);
  assert.equal(decodeBinaryProgramMBIN2(truncated).ok, false);

  const wrongMagic = new Uint8Array(encoded);
  wrongMagic[4] = 0x33;
  assert.equal(decodeBinaryProgramMBIN2(wrongMagic).ok, false);

  const reassembled = compileAssembly(disassembleAssemblyBytecode(decoded.instructions).source);
  assert.deepEqual(reassembled.errors, []);
  assert.deepEqual(reassembled.binaryBytes, encoded);
});

test('seeded register-assembly fixtures round-trip without opcode or binary drift', () => {
  const random = seeded(0x41534d32);
  for (let sample = 0; sample < 48; sample += 1) {
    const left = (random() % 60_001) - 30_000;
    const right = (random() % 60_001) - 30_000;
    const source = `LOADI R0, #${left}\nLOADI R1, #${right}\nADD R2, R0, R1\nEMIT R2\nHALT`;
    const compiled = compileAssembly(source);
    assert.deepEqual(compiled.errors, [], `assembler sample ${sample}`);
    const decoded = decodeBinaryProgramMBIN2(compiled.binaryBytes);
    assert.equal(decoded.ok, true, `binary sample ${sample}`);
    const disassembly = disassembleAssemblyBytecode(decoded.instructions);
    assert.deepEqual(disassembly.errors, [], `disassembly sample ${sample}`);
    const roundTrip = compileAssembly(disassembly.source);
    assert.deepEqual(roundTrip.errors, [], `reassembly sample ${sample}`);
    assert.deepEqual(roundTrip.instructions, compiled.instructions, `instruction drift sample ${sample}`);
    assert.deepEqual(roundTrip.binaryBytes, compiled.binaryBytes, `binary drift sample ${sample}`);
    assert.equal(runRegisterVm(decoded.instructions, 64).trap, 'OK');
  }
});
