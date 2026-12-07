import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compileAssembly,
  compileBytecode,
  decodeBinaryProgramMBIN2,
  runBytecodeVm,
  runRegisterVm,
} from '../engine/bytecode';
import {
  checkAndLowerAstToIr,
  compileAndRunMungilSource,
  compileMungilSource,
  evaluateTypedIr,
  lexMungilSource,
  MAX_MUNGIL_SOURCE_CHARS,
  optimizeTypedIr,
  parseMungilSource,
} from '../engine/mungilLang';

test('lexMungilSource and parseMungilSource enforce safety limits and report spans', () => {
  const tooLong = lexMungilSource('x'.repeat(MAX_MUNGIL_SOURCE_CHARS + 1));
  assert.equal(tooLong.tokens.length, 0);
  assert.equal(tooLong.diagnostics[0]?.code, 'MGL001');

  const badNum = lexMungilSource('fn main() -> void { let a: i32 = 12.5 }');
  assert.equal(badNum.diagnostics[0]?.code, 'MGL003');
  assert.ok((badNum.diagnostics[0]?.span.line ?? 0) >= 1);

  const deepExpr = '('.repeat(40) + '1' + ')'.repeat(40);
  const deepParsed = parseMungilSource(`fn main() -> void { let x: i32 = ${deepExpr} }`);
  assert.equal(deepParsed.ast, null);
  assert.equal(deepParsed.diagnostics[0]?.code, 'MGL010');
});

test('compileMungilSource rejects type mismatches, recursion cycles, denied capabilities, and missing returns cleanly with zero partial output', () => {
  const cases: Array<{ name: string; src: string; expectedCode: string; allowedCaps?: ('emit' | 'spawn3d' | 'roty' | 'mem')[] }> = [
    {
      name: 'arithmetic type mismatch',
      src: 'fn main() -> void { let x: i32 = 1 + true }',
      expectedCode: 'MGL032',
    },
    {
      name: 'missing return path',
      src: 'fn helper(x: i32) -> i32 { if x == 1 { return 2 } }\nfn main() -> void { let y: i32 = helper(1) }',
      expectedCode: 'MGL040',
    },
    {
      name: 'direct recursion',
      src: 'fn rec(n: i32) -> i32 { return rec(n) }\nfn main() -> void { let x: i32 = rec(1) }',
      expectedCode: 'MGL041',
    },
    {
      name: 'mutual recursion cycle',
      src: 'fn a(n: i32) -> i32 { return b(n) }\nfn b(n: i32) -> i32 { return a(n) }\nfn main() -> void { let x: i32 = a(1) }',
      expectedCode: 'MGL041',
    },
    {
      name: 'undeclared capability in module header',
      src: 'module demo.sandbox\ncapability emit\nfn main() -> void { spawn3d(1, 2, 3) }',
      expectedCode: 'MGL042',
    },
    {
      name: 'capability denied by compiler policy',
      src: 'module demo.sandbox\ncapability emit, mem\nfn main() -> void { mem_store(0, 7) }',
      expectedCode: 'MGL042',
      allowedCaps: ['emit'],
    },
    {
      name: 'mem slot out of sandbox bounds',
      src: 'module demo.mem\ncapability mem\nfn main() -> void { mem_store(64, 1) }',
      expectedCode: 'MGL034',
    },
    {
      name: 'constant reassignment rejected',
      src: 'const STEP: i32 = 5\nfn main() -> void { STEP = 9 }',
      expectedCode: 'MGL030',
    },
  ];

  for (const tc of cases) {
    const res = compileMungilSource(tc.src, { allowedCapabilities: tc.allowedCaps });
    assert.equal(res.ok, false, tc.name);
    assert.equal(res.ast, null, `${tc.name}: expected null ast on error`);
    assert.equal(res.ir, null, `${tc.name}: expected null ir on error`);
    assert.equal(res.asmSource, '', `${tc.name}: expected empty asmSource on error`);
    assert.equal(res.assembly, null, `${tc.name}: expected null assembly on error`);
    assert.ok(
      res.diagnostics.some((d) => d.code === tc.expectedCode),
      `${tc.name}: expected diagnostic ${tc.expectedCode}, got ${JSON.stringify(res.diagnostics)}`
    );
  }
});

test('compileAndRunMungilSource achieves bit-for-bit parity between Typed IR oracle and verified MBIN2 Register VM', () => {
  const source = `
    module mungil.orbit_test
    capability emit, spawn3d, roty, mem

    const RADIUS_Q8: q8 = 32
    const ALTITUDE: i32 = 12

    fn calc_offset(angle: i32) -> i32 {
      let s: q8 = sinq(angle)
      let scaled: q8 = s *q RADIUS_Q8
      return from_q8(scaled)
    }

    fn main() -> void {
      let angle: i32 = 16
      let yaw: i32 = roty(angle)
      let pos_x: i32 = calc_offset(angle)
      let pos_z: i32 = calc_offset(angle + 48)
      let scaled_roundtrip: i32 = from_q8(to_q8(pos_x))
      let acc: i32 = scaled_roundtrip
      let iter: i32 = 4
      while iter != 0 {
        acc = acc + 5
        iter = iter - 1
      }
      mem_store(0, acc)
      let loaded: i32 = mem_load(0)
      spawn3d(loaded, ALTITUDE, pos_z)
      emit(loaded)
      emit(yaw)
    }
  `;

  const unopt = compileMungilSource(source, { optimize: false });
  assert.equal(unopt.ok, true);
  assert.ok(unopt.ir);

  const runRes = compileAndRunMungilSource(source, { optimize: true, maxSteps: 512 });
  assert.equal(runRes.compile.ok, true);
  assert.ok(runRes.compile.ir);
  assert.ok(runRes.compile.assembly);
  assert.ok(runRes.vm);
  assert.ok(runRes.irOracle);

  // Check optimization preserved semantics while eliminating constant intrinsics
  const unoptOracle = evaluateTypedIr(unopt.ir, { maxSteps: 512 });
  assert.equal(unoptOracle.halted, true);
  assert.equal(runRes.irOracle.halted, true);
  assert.deepEqual(runRes.irOracle.memoryNonZero, unoptOracle.memoryNonZero);
  assert.deepEqual(runRes.irOracle.spawned3d, unoptOracle.spawned3d);
  assert.equal(runRes.irOracle.yawDeg, unoptOracle.yawDeg);

  // Verify MBIN2 binary round-trip decode executes identically
  const decoded = decodeBinaryProgramMBIN2(runRes.compile.assembly.binaryBytes);
  assert.equal(decoded.ok, true);
  const decodedVm = runRegisterVm(decoded.instructions, 512);

  assert.equal(runRes.vm.halted, true);
  assert.equal(runRes.vm.verified, true);
  assert.equal(runRes.vm.trap, 'OK');
  assert.deepEqual(decodedVm, runRes.vm);

  // Differential equivalence between Typed IR oracle and Register VM
  assert.equal(runRes.vm.yawDeg, runRes.irOracle.yawDeg);
  assert.deepEqual(runRes.vm.spawned3d, runRes.irOracle.spawned3d);
  assert.deepEqual(runRes.vm.memoryNonZero, runRes.irOracle.memoryNonZero);
  assert.deepEqual(runRes.vm.memoryNonZero, [{ slot: 0, value: 20 }]);
  assert.equal(runRes.vm.yawDeg, 90);
});

test('Typed IR optimizer reduces instruction count on constant expressions', () => {
  const source = `
    module fold.check
    capability emit
    fn main() -> void {
      let c: i32 = min(10 + 5, max(2, 12))
      let q: q8 = to_q8(2) *q to_q8(3)
      emit(c + from_q8(q))
    }
  `;
  const parsed = parseMungilSource(source);
  assert.ok(parsed.ast);
  const checked = checkAndLowerAstToIr(parsed.ast);
  assert.ok(checked.ir);
  const folded = optimizeTypedIr(checked.ir);
  assert.ok(folded.functions[0]!.instrs.length < checked.ir.functions[0]!.instrs.length);

  const compiled = compileMungilSource(source, { optimize: true });
  assert.equal(compiled.ok, true);
  const vm = runRegisterVm(compiled.assembly!.instructions, 128);
  assert.equal(vm.halted, true);
  assert.ok(vm.log.some((entry) => entry.endsWith('=18')));
});

test('frozen legacy 16-bit bytecode and MBIN2 assembly fixtures remain backward-compatible', () => {
  const legacy = compileBytecode('SET 12\nADD 8\nSUB 5\nSPAWN 2\nEND');
  assert.deepEqual(legacy.errors, []);
  const legacyVm = runBytecodeVm(legacy.instructions);
  assert.equal(legacyVm.halted, true);
  assert.equal(legacyVm.registers[0], 15);
  assert.equal(legacyVm.registers[2], 2);

  const asm = compileAssembly('LOADI R0, #7\nLOADI R1, #5\nADD R2, R0, R1\nSTOREM R2, M3\nHALT');
  assert.deepEqual(asm.errors, []);
  const vm = runRegisterVm(asm.instructions);
  assert.equal(vm.halted, true);
  assert.deepEqual(vm.memoryNonZero, [{ slot: 3, value: 12 }]);
});

test('compileMungilToWat + WABT + WebAssembly runtime achieves bit-for-bit parity with Typed IR oracle including orbit_test, runtime comparisons, and clamp', async () => {
  const { default: wabtFactory } = await import('wabt');
  const {
    compileMungilToWat,
    executeMungilWasmBytes,
  } = await import('../engine/mungilLang');
  const wabt = await wabtFactory();

  const assembleAndRunWat = async (watSource: string, maxSteps = 512) => {
    const parsed = wabt.parseWat('mungil-test.wat', watSource);
    try {
      parsed.resolveNames();
      parsed.validate();
      const bin = parsed.toBinary({ log: false, canonicalize_lebs: true, relocatable: false, write_debug_names: false });
      const bytes = new Uint8Array(bin.buffer.byteLength);
      bytes.set(bin.buffer);
      assert.equal(WebAssembly.validate(bytes.buffer), true);
      return await executeMungilWasmBytes(bytes, { maxSteps });
    } finally {
      parsed.destroy();
    }
  };

  // 1) Full orbit_test differential parity across Typed IR (optimized & unoptimized) and WASM
  const orbitSrc = `
    module mungil.orbit_wat
    capability emit, spawn3d, roty, mem

    const RADIUS_Q8: q8 = 32
    const ALTITUDE: i32 = 12

    fn calc_offset(angle: i32) -> i32 {
      let s: q8 = sinq(angle)
      let scaled: q8 = s *q RADIUS_Q8
      return from_q8(scaled)
    }

    fn main() -> i32 {
      let angle: i32 = 16
      let yaw: i32 = roty(angle)
      let pos_x: i32 = calc_offset(angle)
      let pos_z: i32 = calc_offset(angle + 48)
      let acc: i32 = from_q8(to_q8(pos_x))
      let iter: i32 = 4
      while iter > 0 {
        acc = acc + 5
        iter = iter - 1
      }
      mem_store(0, acc)
      let loaded: i32 = mem_load(0)
      spawn3d(loaded, ALTITUDE, pos_z)
      emit(loaded)
      emit(yaw)
      return loaded
    }
  `;

  const compiledWat = compileMungilToWat(orbitSrc, { optimize: true });
  assert.equal(compiledWat.ok, true);
  assert.ok(compiledWat.ir);
  const wasmRes = await assembleAndRunWat(compiledWat.watSource, 512);
  const irOracle = evaluateTypedIr(compiledWat.ir, { maxSteps: 512 });

  assert.equal(wasmRes.halted, true);
  assert.equal(wasmRes.trap, 'OK');
  assert.equal(wasmRes.steps, irOracle.steps);
  assert.equal(wasmRes.returnValue, irOracle.returnValue);
  assert.equal(wasmRes.yawDeg, irOracle.yawDeg);
  assert.deepEqual(wasmRes.memoryNonZero, irOracle.memoryNonZero);
  assert.deepEqual(wasmRes.spawned3d, irOracle.spawned3d);
  assert.deepEqual(wasmRes.log, irOracle.log);

  // 2) Runtime operators beyond legacy MBIN2 (<, <=, >, >=, *, min, max, clamp, unary -, !, &&, ||)
  const fullOpsSrc = `
    module mungil.full_ops
    capability emit, mem

    fn mix_score(a: i32, b: i32) -> i32 {
      let prod: i32 = a * b
      let lo: i32 = min(a, b)
      let hi: i32 = max(a, b)
      let c: i32 = clamp(prod, hi, lo)
      if c >= 10 && !(a < 0) || b == -99 {
        return -c + 100
      } else {
        return c - 5
      }
    }

    fn main() -> i32 {
      let i: i32 = -1
      let sum: i32 = 0
      while i <= 4 {
        let v: i32 = mix_score(i, 3)
        sum = sum + v
        i = i + 1
      }
      let s_neg: q8 = sinq(-16)
      mem_store(7, from_q8(s_neg *q to_q8(4)))
      emit(sum)
      return sum
    }
  `;

  const fullOpt = compileMungilToWat(fullOpsSrc, { optimize: true });
  const fullUnopt = compileMungilToWat(fullOpsSrc, { optimize: false });
  assert.equal(fullOpt.ok, true);
  assert.equal(fullUnopt.ok, true);
  const wasmFullOpt = await assembleAndRunWat(fullOpt.watSource, 1024);
  const wasmFullUnopt = await assembleAndRunWat(fullUnopt.watSource, 1024);
  const irFullOracle = evaluateTypedIr(fullOpt.ir!, { maxSteps: 1024 });

  assert.equal(wasmFullOpt.halted, true);
  assert.equal(wasmFullOpt.steps, irFullOracle.steps);
  assert.equal(wasmFullOpt.returnValue, irFullOracle.returnValue);
  assert.equal(wasmFullUnopt.returnValue, irFullOracle.returnValue);
  assert.deepEqual(wasmFullOpt.memoryNonZero, irFullOracle.memoryNonZero);
  assert.deepEqual(wasmFullOpt.memoryNonZero, wasmFullUnopt.memoryNonZero);
  assert.deepEqual(wasmFullOpt.log, irFullOracle.log);

  // 3) Deterministic gas trap on infinite loop without hanging
  const infSrc = `
    module mungil.gas_guard
    capability mem
    fn main() -> i32 {
      let n: i32 = 0
      while true {
        n = n + 1
        mem_store(1, n)
      }
      return n
    }
  `;
  const infWat = compileMungilToWat(infSrc, { optimize: true });
  assert.equal(infWat.ok, true);
  const infWasmRes = await assembleAndRunWat(infWat.watSource, 64);
  const infIrRes = evaluateTypedIr(infWat.ir!, { maxSteps: 64 });
  assert.equal(infWasmRes.halted, false);
  assert.equal(infWasmRes.trap, 'GAS_LIMIT');
  assert.equal(infWasmRes.steps, 64);
  assert.equal(infWasmRes.steps, infIrRes.steps);
  assert.deepEqual(infWasmRes.memoryNonZero, infIrRes.memoryNonZero);

  // 4) Policy capability rejection on WAT target
  const denied = compileMungilToWat(orbitSrc, { allowedCapabilities: ['emit'] });
  assert.equal(denied.ok, false);
  assert.equal(denied.watSource, '');
  assert.ok(denied.diagnostics.some((d) => d.code === 'MGL042'));
});

