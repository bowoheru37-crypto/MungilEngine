import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ASM_MAX_PROGRAM_WORDS,
  compileAssembly,
  createRegisterVmScratch,
  decodeBinaryProgramMBIN2,
  disassembleAssemblyBytecode,
  encodeBinaryProgramMBIN2,
  runRegisterVm,
  runRegisterVmReuse,
  runRegisterVmWithDiagnostics,
  verifyAssemblyBytecode,
  type RegisterVmScratchState,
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
    const normalizeOutput = (log: string[]) => log.map((entry) => entry.replace(/^EMIT R\d+=/, 'EMIT='));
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

test('seeded differential fuzz across unoptimized IR, optimized IR, MBIN2 VM, and WASM matches identically', async () => {
  const { default: wabtFactory } = await import('wabt');
  const { compileMungilToWat, executeMungilWasmBytes } = await import('../engine/mungilLang');
  const wabt = await wabtFactory();
  const random = seeded(0x6d756e37);

  for (let sample = 0; sample < 64; sample += 1) {
    const a = (random() % 11) - 5;
    const b = (random() % 9) - 4;
    const endIter = 2 + (random() % 5);
    const angle = random() % 64;
    const src = `
      module diff.fuzz_${sample}
      capability emit, mem

      enum Step { BASE = 1, END = ${endIter} }

      fn main() -> void {
        let total: i32 = ${a}
        for i in Step.BASE..=Step.END {
          if i == 3 {
            continue
          }
          total = total + i - (${b})
        }
        let wave: i32 = from_q8(sinq(${angle}) *q 8.0q)
        let res: i32 = total + wave + sign(${a - b})
        mem_store(0, res)
        emit(res)
      }
    `;

    const plain = compileMungilSource(src, { optimize: false });
    const opt = compileMungilSource(src, { optimize: true });
    assert.equal(plain.ok, true, `plain sample ${sample}`);
    assert.equal(opt.ok, true, `opt sample ${sample}`);
    const irPlain = evaluateTypedIr(plain.ir!, { maxSteps: 512 });
    const irOpt = evaluateTypedIr(opt.ir!, { maxSteps: 512 });
    const vmRes = runRegisterVm(opt.assembly!.instructions, 512);

    const wat = compileMungilToWat(src, { optimize: true });
    assert.equal(wat.ok, true, `wat sample ${sample}`);
    const parsed = wabt.parseWat(`diff_${sample}.wat`, wat.watSource);
    let wasmMem: Array<{ slot: number; value: number }> = [];
    let wasmLog: string[] = [];
    let wasmTrap = '';
    try {
      parsed.resolveNames();
      parsed.validate();
      const bin = parsed.toBinary({ log: false, canonicalize_lebs: true, relocatable: false, write_debug_names: false });
      const bytes = new Uint8Array(bin.buffer.byteLength);
      bytes.set(bin.buffer);
      const wasmRes = await executeMungilWasmBytes(bytes, { maxSteps: 512 });
      wasmMem = wasmRes.memoryNonZero;
      wasmLog = wasmRes.log;
      wasmTrap = wasmRes.trap;
    } finally {
      parsed.destroy();
    }

    const norm = (log: string[]) => log.map((entry) => entry.replace(/^EMIT R\d+=/, 'EMIT='));
    assert.equal(irPlain.trap, 'OK');
    assert.equal(irOpt.trap, 'OK');
    assert.equal(vmRes.trap, 'OK');
    assert.equal(wasmTrap, 'OK');
    assert.deepEqual(irOpt.memoryNonZero, irPlain.memoryNonZero, `ir opt parity ${sample}`);
    assert.deepEqual(vmRes.memoryNonZero, irPlain.memoryNonZero, `vm mem parity ${sample}`);
    assert.deepEqual(wasmMem, irPlain.memoryNonZero, `wasm mem parity ${sample}`);
    assert.deepEqual(norm(vmRes.log), norm(irPlain.log), `vm log parity ${sample}`);
    assert.deepEqual(wasmLog, irPlain.log, `wasm log parity ${sample}`);
  }
});



test('MBIN2 verifier requires the only HALT to be the final instruction', () => {
  const empty = compileAssembly('; empty program');
  assert.ok(empty.errors.some((error) => error.includes('Empty instruction stream')));
  assert.equal(empty.instructions.length, 0);
  assert.equal(empty.binaryBytes.length, 0);

  const valid = compileAssembly('NOP\nHALT');
  assert.deepEqual(valid.errors, []);
  const validVerification = verifyAssemblyBytecode(valid.instructions);
  assert.equal(validVerification.valid, true);
  assert.equal(validVerification.hasTerminalEnd, true);

  const earlyHalt = new Uint32Array([0x0f000000, 0x00000000, 0x0f000000]);
  const earlyVerification = verifyAssemblyBytecode(earlyHalt);
  assert.equal(earlyVerification.valid, false);
  assert.ok(earlyVerification.errors.some((error) => error.includes('HALT must be the final instruction')));

  const missingHalt = new Uint32Array([0x00000000]);
  const missingVerification = verifyAssemblyBytecode(missingHalt);
  assert.equal(missingVerification.valid, false);
  assert.equal(missingVerification.hasTerminalEnd, false);
  assert.equal(runRegisterVm(missingHalt, 64).trap, 'VERIFIER_BLOCKED');

  const missingHaltAssembly = compileAssembly('NOP');
  assert.ok(missingHaltAssembly.errors.some((error) => error.includes('Missing terminal HALT')));
  assert.equal(missingHaltAssembly.instructions.length, 0);
  assert.equal(missingHaltAssembly.binaryBytes.length, 0);

  const earlyHaltAssembly = compileAssembly('HALT\\nNOP');
  assert.ok(earlyHaltAssembly.errors.some((error) => error.includes('HALT must be the final instruction')));
  assert.equal(earlyHaltAssembly.instructions.length, 0);
  assert.equal(earlyHaltAssembly.binaryBytes.length, 0);

  const bypassedMissingHalt = runRegisterVmReuse(
    missingHalt,
    createRegisterVmScratch(),
    64,
    { skipVerify: true },
  );
  assert.equal(bypassedMissingHalt.trap, 'VERIFIER_BLOCKED');
});

test('MBIN2 verifier rejects oversized programs before VM checksum and execution', () => {
  const oversized = new Uint32Array(ASM_MAX_PROGRAM_WORDS + 1);
  oversized[oversized.length - 1] = 0x0f000000;

  const verification = verifyAssemblyBytecode(oversized);
  assert.equal(verification.valid, false);
  assert.equal(verification.instructionCount, ASM_MAX_PROGRAM_WORDS + 1);
  assert.ok(verification.errors.some((error) => error.includes('exceeds 512-instruction cap')));

  const run = runRegisterVm(oversized, 64);
  assert.equal(run.verified, false);
  assert.equal(run.halted, false);
  assert.equal(run.trap, 'VERIFIER_BLOCKED');
  assert.equal(run.binaryChecksum, '');

  const diagnosticRun = runRegisterVmWithDiagnostics(oversized, 64);
  assert.equal(diagnosticRun.result.trap, 'VERIFIER_BLOCKED');
  assert.equal(diagnosticRun.result.binaryChecksum, '');
  assert.equal(diagnosticRun.diagnostics.gasUsed, 0);
});

test('Register VM rejects malformed caller-owned scratch buffers without throwing', () => {
  const program = compileAssembly('NOP\nHALT').instructions;
  const malformedScratch = {
    regs: new Int32Array(1),
    mem: new Int32Array(64),
    log: [],
    spawned3d: [],
  } as unknown as RegisterVmScratchState;

  const reused = runRegisterVmReuse(program, malformedScratch, 64);
  assert.equal(reused.trap, 'VERIFIER_BLOCKED');
  assert.equal(reused.verified, false);

  const diagnosed = runRegisterVmWithDiagnostics(program, 64, { scratch: malformedScratch });
  assert.equal(diagnosed.result.trap, 'VERIFIER_BLOCKED');
  assert.equal(diagnosed.result.verified, false);
  assert.equal(diagnosed.diagnostics.trapOpcode, 'VERIFIER_BLOCKED');
});
