import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import {
  compileAssembly,
  compileBytecode,
  createRegisterVmScratch,
  decodeBinaryProgramMBIN2,
  disassembleMungilBinary,
  runBytecodeVm,
  runRegisterVm,
  runRegisterVmReuse,
} from '../engine/bytecode';
import { lowerTypedIrToC99 } from '../engine/mungilC99Backend';
import {
  checkAndLowerAstToIr,
  compileAndRunMungilSource,
  compileMungilSource,
  evaluateTypedIr,
  formatMungilDiagnostics,
  lexMungilSource,
  lowerTypedIrToAssembly,
  lowerTypedIrToWat,
  MAX_MUNGIL_SOURCE_CHARS,
  MUNGIL_SEMANTICS_V1,
  MUNGIL_PRESET_PROGRAMS,
  optimizeTypedIr,
  parseMungilSource,
  verifyTypedIr,
  type TypedIrProgram,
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


test('Mungil identifier policy is ASCII-only, rejects Unicode code points, and permits Unicode comments', () => {
  const ascii = lexMungilSource('fn main() -> void { let player_2: i32 = 1 }');
  assert.deepEqual(ascii.diagnostics, []);

  const accentedSource = 'fn main() -> void { let café: i32 = 1 }';
  const accented = lexMungilSource(accentedSource);
  assert.equal(accented.diagnostics[0]?.code, 'MGL007');
  assert.equal(accented.diagnostics[0]?.span.offset, accentedSource.indexOf('é'));
  assert.equal(accented.diagnostics[0]?.span.col, accentedSource.indexOf('é') + 1);
  assert.match(accented.diagnostics[0]?.message ?? '', /ASCII letters, digits, and underscore/);

  const combiningSource = 'fn main() -> void { let cafe\u0301: i32 = 1 }';
  const combining = lexMungilSource(combiningSource);
  assert.equal(combining.diagnostics[0]?.code, 'MGL007');
  assert.equal(combining.diagnostics[0]?.span.offset, combiningSource.indexOf('\u0301'));
  assert.match(combining.diagnostics[0]?.message ?? '', /U\+0301/);

  const supplementarySource = 'fn main() -> void { let 𐐀name: i32 = 1 }';
  const supplementary = lexMungilSource(supplementarySource);
  assert.equal(supplementary.diagnostics[0]?.code, 'MGL007');
  assert.equal(supplementary.diagnostics[0]?.span.offset, supplementarySource.indexOf('𐐀'));
  assert.equal(supplementary.diagnostics[0]?.span.col, supplementarySource.indexOf('𐐀') + 1);
  assert.match(supplementary.diagnostics[0]?.message ?? '', /U\+10400/);

  const adjacentUnicodeSource = 'fn main() -> void { let 𐐀é: i32 = 1 }';
  const adjacentUnicode = lexMungilSource(adjacentUnicodeSource);
  const astralOffset = adjacentUnicodeSource.indexOf('𐐀');
  assert.equal(adjacentUnicode.diagnostics[0]?.span.offset, astralOffset);
  assert.equal(adjacentUnicode.diagnostics[1]?.span.offset, astralOffset + 2);
  assert.equal(adjacentUnicode.diagnostics[1]?.span.col, astralOffset + 3);


  const bidiSource = 'fn main() -> void { let name\u202Ehidden: i32 = 1 }';
  const bidi = lexMungilSource(bidiSource);
  assert.equal(bidi.diagnostics[0]?.code, 'MGL007');
  assert.doesNotMatch(bidi.diagnostics[0]?.message ?? '', /\u202E/);
  assert.match(bidi.diagnostics[0]?.message ?? '', /U\+202E/);

  const unicodeComment = lexMungilSource('// café 𐐀 and direction control \u202E\nfn main() -> void {}');
  assert.deepEqual(unicodeComment.diagnostics, []);
  const unicodeBlockComment = lexMungilSource('/* café 𐐀 and direction control \u202E */\nfn main() -> void {}');
  assert.deepEqual(unicodeBlockComment.diagnostics, []);
});

test('parseMungilSource publishes a deeply immutable AST snapshot', () => {
  const parsed = parseMungilSource(`
    module immutable.snapshot
    enum Direction { NORTH, SOUTH }
    const BASE: i32 = 4
    fn main() -> void { let value: i32 = BASE + Direction.NORTH }
  `);
  assert.ok(parsed.ast, formatMungilDiagnostics(parsed.diagnostics));
  const ast = parsed.ast!;
  assert.equal(Object.isFrozen(ast), true);
  assert.equal(Object.isFrozen(ast.declaredCapabilities), true);
  assert.equal(Object.isFrozen(ast.enums), true);
  assert.equal(Object.isFrozen(ast.enums![0]!.members), true);
  assert.equal(Object.isFrozen(ast.consts[0]!.span), true);
  assert.equal(Object.isFrozen(ast.functions[0]!.params), true);
  assert.equal(Object.isFrozen(ast.functions[0]!.body), true);
  const statement = ast.functions[0]!.body[0]!;
  assert.equal(statement.kind, 'let');
  if (statement.kind === 'let') {
    assert.equal(Object.isFrozen(statement.init), true);
    assert.equal(Object.isFrozen(statement.init.span), true);
  }
  assert.throws(() => { (ast as unknown as { moduleName: string }).moduleName = 'mutated'; }, TypeError);
  assert.throws(() => { (ast.functions as unknown as unknown[]).push({}); }, TypeError);
  assert.throws(() => { (ast.functions[0] as unknown as { name: string }).name = 'mutated'; }, TypeError);
});

test('numeric separators are accepted only between digits in decimal, hexadecimal, binary, and Q8 literals', () => {
  const valid = lexMungilSource('0x0f_ff 0b1010_0101 1_000 12_3.4_5q 2_000q');
  assert.deepEqual(valid.diagnostics, []);
  assert.deepEqual(
    valid.tokens.filter((token) => token.kind !== 'eof').map((token) => token.numericValue),
    [4095, 165, 1000, 31603, 512000]
  );

  const malformed = [
    '0x_FF',
    '0xFF_',
    '0b_10',
    '0b10_',
    '1__0',
    '1_',
    '1_.5q',
    '1.2_q',
    '1.2__3q',
  ];
  for (const literal of malformed) {
    const result = lexMungilSource(literal);
    assert.equal(result.diagnostics[0]?.code, 'MGL003', literal);
  }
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
  assert.ok(runRes.vm.verified && runRes.vm.trap === 'OK', 'MBIN2 VM verification/runtime diagnostics: ' + JSON.stringify(runRes.vm));
  assert.deepEqual(decodedVm, runRes.vm);

  // Differential equivalence between Typed IR oracle and Register VM
  assert.equal(runRes.vm.yawDeg, runRes.irOracle.yawDeg);
  assert.deepEqual(runRes.vm.spawned3d, runRes.irOracle.spawned3d);
  assert.deepEqual(runRes.vm.memoryNonZero, runRes.irOracle.memoryNonZero);
  assert.deepEqual(runRes.vm.memoryNonZero, [{ slot: 0, value: 20 }]);
  assert.equal(runRes.vm.yawDeg, 90);
});

test('verifyTypedIr rejects malformed untrusted IR structures without throwing', () => {
  const malformed: unknown[] = [
    null,
    {},
    { irVersion: 'mungil-ir-v1', moduleName: 'game.main', capabilitiesUsed: [], consts: {}, functions: [{}] },
    { irVersion: 'mungil-ir-v1', moduleName: 'game.main', capabilitiesUsed: null, consts: {}, functions: [] },
    {
      irVersion: 'mungil-ir-v1',
      moduleName: 'game.main',
      capabilitiesUsed: [],
      consts: {},
      functions: [{ name: 'main', params: null, returnType: 'void', tempCount: 0, instrs: [] }],
    },
    {
      irVersion: 'mungil-ir-v1',
      moduleName: 'game.main',
      capabilitiesUsed: [],
      consts: {},
      functions: [{ name: 'main', params: [], returnType: 'void', tempCount: 0, instrs: [{ op: 'unknown' }] }],
    },
    {
      irVersion: 'mungil-ir-v1',
      moduleName: 'game.main',
      capabilitiesUsed: [],
      consts: {},
      functions: [{ name: 'main', params: [], returnType: 'void', tempCount: 0, instrs: [{ op: 'intrinsic', name: 'emit', dst: null, args: null, type: 'void' }] }],
    },
    {
      irVersion: 'mungil-ir-v1',
      moduleName: 'game.main',
      capabilitiesUsed: [],
      consts: {},
      functions: [{
        name: 'main', params: [], returnType: 'void', tempCount: 0,
        instrs: [{ op: 'intrinsic', name: 'emit', dst: null, args: [], type: 'void', span: { line: 1, col: 1, offset: 0 } }],
      }],
    },
  ];

  for (const value of malformed) {
    assert.doesNotThrow(() => verifyTypedIr(value as TypedIrProgram));
    assert.equal(verifyTypedIr(value as TypedIrProgram).valid, false);
  }

  const validIr = compileMungilSource('fn main() -> void {}').ir;
  assert.ok(validIr);
  const inheritedRecord = Object.assign(Object.create({ inherited: true }), validIr);
  assert.equal(verifyTypedIr(inheritedRecord as TypedIrProgram).valid, false);
});

test('verifyTypedIr checks register typing, calls, and static/dynamic memory intrinsics', () => {
  const source = [
    'module verifier.type_safety',
    'capability emit, mem',
    'fn add(a: i32, b: i32, fraction: q8) -> i32 { return a + b }',
    'fn main() -> void {',
    '  let fraction: q8 = 0.5q',
    '  let sum: i32 = add(1, 2, fraction)',
    '  let slot: i32 = 7',
    '  mem_store(0, sum)',
    '  let immediate: i32 = mem_load(0)',
    '  emit(immediate)',
    '}'
  ].join('\n');
  const compiled = compileMungilSource(source, { optimize: false });
  assert.equal(compiled.ok, true, formatMungilDiagnostics(compiled.diagnostics));
  assert.ok(compiled.ir);
  assert.equal(verifyTypedIr(compiled.ir).valid, true);

  const clone = (): TypedIrProgram => JSON.parse(JSON.stringify(compiled.ir)) as TypedIrProgram;

  const dynamicMemory = clone();
  const dynamicMain = dynamicMemory.functions.find((fn) => fn.name === 'main');
  const slotRegister = dynamicMain?.instrs.find((ins) => ins.op === 'const' && ins.type === 'i32' && ins.value === 7);
  const sumCall = dynamicMain?.instrs.find((ins) => ins.op === 'call');
  const dynamicLoad = dynamicMain?.instrs.find((ins) => ins.op === 'intrinsic' && ins.name === 'mem_load');
  const dynamicStore = dynamicMain?.instrs.find((ins) => ins.op === 'intrinsic' && ins.name === 'mem_store');
  assert.ok(slotRegister && slotRegister.op === 'const' && sumCall && sumCall.op === 'call');
  assert.ok(dynamicLoad && dynamicLoad.op === 'intrinsic' && dynamicStore && dynamicStore.op === 'intrinsic');
  if (slotRegister && slotRegister.op === 'const' && sumCall && sumCall.op === 'call' &&
      dynamicLoad && dynamicLoad.op === 'intrinsic' && dynamicStore && dynamicStore.op === 'intrinsic') {
    delete dynamicLoad.immSlot;
    dynamicLoad.args = [slotRegister.dst];
    delete dynamicStore.immSlot;
    dynamicStore.args = [sumCall.dst as number, slotRegister.dst];
  }
  const dynamicVerification = verifyTypedIr(dynamicMemory);
  assert.equal(dynamicVerification.valid, true, 'dynamic memory forms must remain valid alongside static slots: ' + JSON.stringify(dynamicVerification.errors));

  const badBinary = clone();
  const addFn = badBinary.functions.find((fn) => fn.name === 'add');
  const binary = addFn?.instrs.find((ins) => ins.op === 'binop');
  assert.ok(binary && binary.op === 'binop');
  if (binary && binary.op === 'binop') binary.type = 'bool';
  assert.equal(verifyTypedIr(badBinary).valid, false, 'arithmetic result type mismatch must be rejected');

  const badCall = clone();
  const mainFn = badCall.functions.find((fn) => fn.name === 'main');
  const call = mainFn?.instrs.find((ins) => ins.op === 'call');
  const q8Constant = mainFn?.instrs.find((ins) => ins.op === 'const' && ins.type === 'q8');
  assert.ok(call && call.op === 'call' && q8Constant && q8Constant.op === 'const');
  if (call && call.op === 'call' && q8Constant && q8Constant.op === 'const') call.args[0] = q8Constant.dst;
  assert.equal(verifyTypedIr(badCall).valid, false, 'call argument types must match callee parameters');

  const badReturn = clone();
  const returnFn = badReturn.functions.find((fn) => fn.name === 'add');
  const returnInstruction = returnFn?.instrs.find((ins) => ins.op === 'ret');
  const q8Parameter = returnFn?.params.find((param) => param.type === 'q8');
  assert.ok(returnInstruction && returnInstruction.op === 'ret' && q8Parameter);
  if (returnInstruction && returnInstruction.op === 'ret' && q8Parameter) returnInstruction.value = q8Parameter.reg;
  assert.equal(verifyTypedIr(badReturn).valid, false, 'return register type must match function signature');

  const badBranch = clone();
  const branchFn = badBranch.functions.find((fn) => fn.name === 'main');
  if (branchFn) branchFn.instrs.push({ op: 'jz', cond: 0, target: 'missing_label' });
  assert.equal(verifyTypedIr(badBranch).valid, false, 'branch conditions and targets must be verified');

  const badDefiniteAssignment = clone();
  const assignmentMain = badDefiniteAssignment.functions.find((fn) => fn.name === 'main');
  assert.ok(assignmentMain);
  if (assignmentMain) {
    const branchRegister = assignmentMain.tempCount;
    const conditionalValueRegister = assignmentMain.tempCount + 1;
    const insertAt = assignmentMain.instrs.length > 0 && assignmentMain.instrs[assignmentMain.instrs.length - 1]?.op === 'ret'
      ? assignmentMain.instrs.length - 1
      : assignmentMain.instrs.length;
    assignmentMain.instrs.splice(insertAt, 0,
      { op: 'const', dst: branchRegister, type: 'bool', value: 0, span: { line: 1, col: 1, offset: 0 } },
      { op: 'jz', cond: branchRegister, target: 'skip_conditional_definition' },
      { op: 'const', dst: conditionalValueRegister, type: 'i32', value: 42, span: { line: 1, col: 1, offset: 0 } },
      { op: 'label', id: 'skip_conditional_definition' },
      { op: 'intrinsic', name: 'emit', dst: null, args: [conditionalValueRegister], type: 'void', span: { line: 1, col: 1, offset: 0 } },
    );
  }
  const definiteAssignmentVerification = verifyTypedIr(badDefiniteAssignment);
  assert.equal(definiteAssignmentVerification.valid, false, 'a register initialized on only one branch must be rejected');
  assert.ok(definiteAssignmentVerification.errors.some((error) => error.includes('uninitialized register')));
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
  assert.equal(infIrRes.halted, false);
  assert.equal(infIrRes.trap, 'GAS_LIMIT');
  assert.equal(infIrRes.steps, 64);
  assert.equal(infWasmRes.steps, infIrRes.steps);
  assert.deepEqual(infWasmRes.memoryNonZero, infIrRes.memoryNonZero);

  // 4) Policy capability rejection on WAT target
  const denied = compileMungilToWat(orbitSrc, { allowedCapabilities: ['emit'] });
  assert.equal(denied.ok, false);
  assert.equal(denied.watSource, '');
  assert.ok(denied.diagnostics.some((d) => d.code === 'MGL042'));
});

test('block comments, hex/binary/q8 literals, loop/break/continue, compound ops, and MGL006/MGL036/MGL037 diagnostics work cleanly', () => {
  const src = `
    /* Multi-line
       header block comment */
    module demo.v2
    capability emit, mem
    const MASK: i32 = 0x0f_ff
    const BITS: i32 = 0b1010_0101
    const STEP: q8 = 1.5q

    fn main() -> void {
      let sum: i32 = 0
      let i: i32 = 0
      loop {
        i += 1
        if i == 2 {
          continue
        }
        sum += i
        if i == 4 {
          break
        }
      }
      let q: q8 = lerpq(-0.25q, STEP, 0.5q)
      let c: i32 = from_q8(cosq(0) *q 2.0q)
      mem_store(0, sum + (MASK & BITS) + c + from_q8(q))
      emit(mem_load(0))
    }
  `;
  const run = compileAndRunMungilSource(src, { optimize: true, maxSteps: 512 });
  assert.equal(run.compile.ok, true);
  assert.ok(run.vm && run.irOracle);
  assert.equal(run.vm.halted, true);
  assert.equal(run.vm.trap, 'OK');
  assert.deepEqual(run.vm.memoryNonZero, run.irOracle.memoryNonZero);
  // i=1,3,4 => sum=8; MASK&BITS=165; c=2; q=lerpq(-64, 384, 128)=-64+(448*128>>8)=160 -> from_q8(160)=0 => total 175
  assert.deepEqual(run.vm.memoryNonZero, [{ slot: 0, value: 175 }]);

  const unclosed = lexMungilSource('/* never closed');
  assert.equal(unclosed.diagnostics[0]?.code, 'MGL006');

  const outsideBreak = compileMungilSource('fn main() -> void { break }');
  assert.equal(outsideBreak.ok, false);
  assert.ok(outsideBreak.diagnostics.some((d) => d.code === 'MGL037'));

  const outsideContinue = compileMungilSource('fn main() -> void { continue }');
  assert.equal(outsideContinue.ok, false);
  assert.ok(outsideContinue.diagnostics.some((d) => d.code === 'MGL037'));

  const constDivZero = compileMungilSource('fn main() -> void { let a: i32 = 10\n let b: i32 = a / (2 - 2) }');
  assert.equal(constDivZero.ok, false);
  assert.ok(constDivZero.diagnostics.some((d) => d.code === 'MGL036'));

  assert.ok(formatMungilDiagnostics(constDivZero.diagnostics).includes('[MGL036]'));
});

test('all MUNGIL_PRESET_PROGRAMS compile cleanly and pass IR/MBIN2 differential parity', () => {
  assert.ok(MUNGIL_PRESET_PROGRAMS.length >= 2);
  for (const preset of MUNGIL_PRESET_PROGRAMS) {
    const res = compileAndRunMungilSource(preset.source, { optimize: true, maxSteps: 512 });
    assert.equal(res.compile.ok, true, preset.id);
    assert.ok(res.vm && res.irOracle, preset.id);
    assert.equal(res.vm.trap, 'OK', preset.id);
    assert.deepEqual(res.vm.memoryNonZero, res.irOracle.memoryNonZero, preset.id);
    assert.equal(res.vm.yawDeg, res.irOracle.yawDeg, preset.id);
  }
});

test('WAT + WASM parity holds for bitwise, div/mod, abs, cosq, lerpq, dynamic mem, TRAP_DIV_ZERO, TRAP_MEM_OOB, and INT_MIN / -1', async () => {
  const { default: wabtFactory } = await import('wabt');
  const { compileMungilToWat, executeMungilWasmBytes } = await import('../engine/mungilLang');
  const wabt = await wabtFactory();

  const runWat = async (src: string, maxSteps = 512) => {
    const watRes = compileMungilToWat(src, { optimize: true });
    assert.equal(watRes.ok, true, JSON.stringify(watRes.diagnostics));
    const parsed = wabt.parseWat('mungil-ext.wat', watRes.watSource);
    try {
      parsed.resolveNames();
      parsed.validate();
      const bin = parsed.toBinary({ log: false, canonicalize_lebs: true, relocatable: false, write_debug_names: false });
      const bytes = new Uint8Array(bin.buffer.byteLength);
      bytes.set(bin.buffer);
      return {
        watRes,
        wasm: await executeMungilWasmBytes(bytes, { maxSteps }),
        oracle: evaluateTypedIr(watRes.ir!, { maxSteps }),
      };
    } finally {
      parsed.destroy();
    }
  };

  // Dynamic memory indexing, bitwise ops, runtime division/modulo, abs, cosq, lerpq, INT_MIN / -1
  const complexSrc = `
    module mungil.ext_parity
    capability emit, mem

    fn main() -> i32 {
      let i: i32 = 0
      while i < 5 {
        let v: i32 = ((i << 3) | 1) ^ 0x05
        mem_store(i, v)
        i += 1
      }
      let idx: i32 = 3
      let loaded: i32 = mem_load(idx)
      let divv: i32 = (loaded * -3) / 2
      let modv: i32 = (loaded * -3) % 2
      let neg_min: i32 = -2147483647 - 1
      let neg_one: i32 = i - 6
      let edge_div: i32 = neg_min / neg_one
      let edge_mod: i32 = neg_min % neg_one
      let a: i32 = abs(divv) + abs(edge_mod)
      let q_blend: q8 = lerpq(cosq(0), cosq(32), 0.25q)
      mem_store(idx + 10, a + from_q8(q_blend))
      emit(edge_div)
      return a + modv
    }
  `;
  const r1 = await runWat(complexSrc, 1024);
  assert.equal(r1.wasm.trap, 'OK');
  assert.equal(r1.wasm.trap, r1.oracle.trap);
  assert.equal(r1.wasm.steps, r1.oracle.steps);
  assert.equal(r1.wasm.returnValue, r1.oracle.returnValue);
  assert.deepEqual(r1.wasm.memoryNonZero, r1.oracle.memoryNonZero);
  assert.deepEqual(r1.wasm.log, r1.oracle.log);

  // Runtime division by zero -> deterministic TRAP_DIV_ZERO
  const divZeroSrc = `
    module mungil.divzero
    fn main() -> i32 {
      let x: i32 = 42
      let d: i32 = x - 42
      return x / d
    }
  `;
  const rDivZero = await runWat(divZeroSrc, 256);
  assert.equal(rDivZero.wasm.trap, 'TRAP_DIV_ZERO');
  assert.equal(rDivZero.wasm.trap, rDivZero.oracle.trap);
  assert.equal(rDivZero.wasm.steps, rDivZero.oracle.steps);

  // Dynamic out-of-bounds memory access -> deterministic TRAP_MEM_OOB
  const dynOobSrc = `
    module mungil.dynoob
    capability mem
    fn main() -> i32 {
      let idx: i32 = 60 + 5
      return mem_load(idx)
    }
  `;
  const rOob = await runWat(dynOobSrc, 256);
  assert.equal(rOob.wasm.trap, 'TRAP_MEM_OOB');
  assert.equal(rOob.wasm.trap, rOob.oracle.trap);
  assert.equal(rOob.wasm.steps, rOob.oracle.steps);

  // Verify MBIN2 rejects dynamic RAM index cleanly with MGL060
  const mbin2Dyn = compileMungilSource(dynOobSrc);
  assert.equal(mbin2Dyn.ok, false);
  assert.ok(mbin2Dyn.diagnostics.some((d) => d.code === 'MGL060'));
});

test('verifyTypedIr rejects forged capability escalation, OOB registers, undefined labels, and call cycles', () => {
  const spoofedCap: TypedIrProgram = {
    irVersion: 'mungil-ir-v1',
    moduleName: 'spoof',
    capabilitiesUsed: [], // Spoofed empty capabilities while calling emit!
    consts: {},
    functions: [
      {
        name: 'main',
        params: [],
        returnType: 'void',
        tempCount: 1,
        instrs: [
          { op: 'const', dst: 0, type: 'i32', value: 7, span: { line: 1, col: 1, offset: 0 } },
          { op: 'intrinsic', name: 'emit', dst: null, args: [0], type: 'void', span: { line: 1, col: 1, offset: 0 } },
          { op: 'ret', value: null, span: { line: 1, col: 1, offset: 0 } },
        ],
      },
    ],
  };

  assert.equal(verifyTypedIr(spoofedCap).valid, false);
  assert.equal(evaluateTypedIr(spoofedCap).trap, 'RUNTIME_ERROR');
  assert.equal(lowerTypedIrToWat(spoofedCap).ok, false);
  assert.equal(lowerTypedIrToAssembly(spoofedCap).ok, false);

  const oobReg: TypedIrProgram = {
    irVersion: 'mungil-ir-v1',
    moduleName: 'oob_reg',
    capabilitiesUsed: [],
    consts: {},
    functions: [
      {
        name: 'main',
        params: [],
        returnType: 'void',
        tempCount: 1,
        instrs: [
          { op: 'const', dst: 99, type: 'i32', value: 1, span: { line: 1, col: 1, offset: 0 } },
          { op: 'ret', value: null, span: { line: 1, col: 1, offset: 0 } },
        ],
      },
    ],
  };
  assert.equal(verifyTypedIr(oobReg).valid, false);

  const badLabel: TypedIrProgram = {
    irVersion: 'mungil-ir-v1',
    moduleName: 'bad_lbl',
    capabilitiesUsed: [],
    consts: {},
    functions: [
      {
        name: 'main',
        params: [],
        returnType: 'void',
        tempCount: 0,
        instrs: [{ op: 'jmp', target: 'nonexistent' }],
      },
    ],
  };
  assert.equal(verifyTypedIr(badLabel).valid, false);
});

test('bytecode VM supports hex immediates, disassembleMungilBinary round-trip, zero-GC scratch reuse, and malformed binary fuzzing', () => {
  const asm = compileAssembly('LOADI R0, #0x10\nLOADI R1, #-0x04\nADD R2, R0, R1\nSTOREM R2, M1\nHALT');
  assert.deepEqual(asm.errors, []);

  const dis = disassembleMungilBinary(asm.binaryBytes);
  assert.equal(dis.ok, true);
  const recompiled = compileAssembly(dis.source);
  assert.deepEqual(recompiled.instructions, asm.instructions);

  // Tamper checksum
  const tampered = new Uint8Array(asm.binaryBytes);
  tampered[tampered.length - 1] ^= 0xff;
  assert.equal(disassembleMungilBinary(tampered).ok, false);

  // Reusable scratch produces identical deterministic results across repeated invocations
  const scratch = createRegisterVmScratch();
  const r1 = runRegisterVmReuse(asm.instructions, scratch, 128);
  const r2 = runRegisterVmReuse(asm.instructions, scratch, 128);
  const rDirect = runRegisterVm(asm.instructions, 128);
  assert.deepEqual(r1, rDirect);
  assert.deepEqual(r2, rDirect);
  assert.deepEqual(r1.memoryNonZero, [{ slot: 1, value: 12 }]);

  // Negative robustness sweep over malformed binary & source inputs (never throws unhandled errors)
  let rng = 0x13579bdf;
  const nextByte = () => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return rng & 0xff;
  };
  for (let trial = 0; trial < 32; trial += 1) {
    const len = trial % 29;
    const fuzzBytes = new Uint8Array(len);
    for (let j = 0; j < len; j += 1) fuzzBytes[j] = nextByte();
    const res = disassembleMungilBinary(fuzzBytes);
    assert.equal(typeof res.ok, 'boolean');

    const fuzzSrc = `fn main() -> void { let x = ${nextByte()} ${trial % 2 === 0 ? '/* unclosed' : '???'} }`;
    const cRes = compileMungilSource(fuzzSrc);
    assert.equal(typeof cRes.ok, 'boolean');
  }
});



test('seeded Typed IR verifier mutation fuzzing rejects malformed IR deterministically without throwing', () => {
  const source = [
    'module verifier.fuzz_seeded',
    'capability emit, mem',
    'fn main() -> void {',
    '  let value: i32 = 17',
    '  mem_store(0, value)',
    '  emit(mem_load(0))',
    '}',
  ].join('\n');
  const compiled = compileMungilSource(source, { optimize: false });
  assert.equal(compiled.ok, true, formatMungilDiagnostics(compiled.diagnostics));
  assert.ok(compiled.ir);

  let state = 0x114f2026;
  const next = (max: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state % max;
  };
  const cases = [
    'irVersion',
    'moduleName',
    'capabilities',
    'functionName',
    'parameters',
    'returnType',
    'tempCount',
    'instructions',
    'instructionOpcode',
    'instructionDestination',
    'branchTarget',
    'constPool',
  ] as const;

  for (let sample = 0; sample < 192; sample += 1) {
    const ir = JSON.parse(JSON.stringify(compiled.ir)) as TypedIrProgram;
    const target = cases[next(cases.length)]!;
    const main = ir.functions.find((fn) => fn.name === 'main');
    assert.ok(main, 'seeded fuzz fixture must retain main');

    switch (target) {
      case 'irVersion':
        (ir as unknown as { irVersion: unknown }).irVersion = 'unrecognized-ir-v' + next(10);
        break;
      case 'moduleName':
        (ir as unknown as { moduleName: unknown }).moduleName = next(2) ? '' : null;
        break;
      case 'capabilities':
        (ir as unknown as { capabilitiesUsed: unknown }).capabilitiesUsed =
          next(2) ? ['emit', 'emit'] : ['__unregistered_capability__'];
        break;
      case 'functionName':
        (main as unknown as { name: unknown }).name = next(2) ? '' : 7;
        break;
      case 'parameters':
        (main as unknown as { params: unknown }).params = next(2) ? null : [{ reg: -1, type: 'i32' }];
        break;
      case 'returnType':
        (main as unknown as { returnType: unknown }).returnType = '__invalid_type__';
        break;
      case 'tempCount':
        (main as unknown as { tempCount: unknown }).tempCount = next(2) ? -1 : Number.MAX_SAFE_INTEGER;
        break;
      case 'instructions':
        (main as unknown as { instrs: unknown }).instrs = next(2) ? null : [null];
        break;
      case 'instructionOpcode':
        if (main.instrs.length === 0) main.instrs.push({ op: 'ret', value: null, span: { line: 1, col: 1, offset: 0 } });
        (main.instrs[0] as unknown as { op: unknown }).op = '__unknown_opcode__';
        break;
      case 'instructionDestination': {
        const definition = main.instrs.find((instruction) => instruction.op === 'const');
        assert.ok(definition && definition.op === 'const', 'fixture must include a constant definition');
        if (definition && definition.op === 'const') definition.dst = next(2) ? -1 : Number.MAX_SAFE_INTEGER;
        break;
      }
      case 'branchTarget':
        main.instrs.push({ op: 'jz', cond: Number.MAX_SAFE_INTEGER, target: '__missing_label__' });
        break;
      case 'constPool':
        (ir as unknown as { consts: unknown }).consts = null;
        break;
    }

    let first: ReturnType<typeof verifyTypedIr> | undefined;
    assert.doesNotThrow(() => {
      first = verifyTypedIr(ir);
    }, 'verifier must not throw for ' + target + ' mutation at sample ' + sample);
    assert.ok(first);
    assert.equal(first.valid, false, target + ' mutation at sample ' + sample + ' must be rejected');
    assert.ok(first.errors.length > 0);
    assert.ok(first.errors.every((error) => typeof error === 'string' && error.length <= 2000));

    const second = verifyTypedIr(ir);
    assert.deepEqual(second, first, 'verification must be deterministic for ' + target + ' mutation at sample ' + sample);
  }
});

test('enum declarations, counted for-range loops, break/continue, sign(), and MGLW002 warnings maintain IR/MBIN2/WAT parity', async () => {
  const { default: wabtFactory } = await import('wabt');
  const { compileMungilToWat, executeMungilWasmBytes } = await import('../engine/mungilLang');
  const wabt = await wabtFactory();

  const src = `
    module game.enum_for
    capability emit, mem

    enum Phase {
      IDLE,
      MOVE = 3,
      JUMP,
      LAND
    }

    const BONUS: i32 = Phase.JUMP + 1

    fn main() -> void {
      let unused_temp: i32 = 99
      let _ignored: i32 = 1
      let sum: i32 = 0
      for idx in Phase.MOVE..=Phase.LAND {
        if idx == Phase.JUMP {
          continue
        }
        sum += idx
      }
      // Also verify empty reversed constant range executes 0 iterations
      for rev in 10..2 {
        sum += rev
      }
      let s_pos: i32 = sign(15)
      let s_neg: i32 = sign(-4.5q)
      let s_zero: i32 = sign(0)
      let out: i32 = sum + BONUS + s_pos + s_neg + s_zero
      mem_store(0, out)
      emit(out)
    }
  `;

  const run = compileAndRunMungilSource(src, { optimize: true, maxSteps: 512 });
  assert.equal(run.compile.ok, true, formatMungilDiagnostics(run.compile.diagnostics));
  assert.ok(run.compile.diagnostics.some((d) => d.code === 'MGLW002' && d.message.includes('unused_temp')));
  assert.equal(run.compile.diagnostics.some((d) => d.code === 'MGLW002' && d.message.includes('_ignored')), false);
  assert.ok(run.vm && run.irOracle);
  assert.equal(run.vm.trap, 'OK');
  // MOVE(3) + LAND(5) = 8; BONUS = JUMP(4)+1 = 5; s_pos(1)+s_neg(-1)+s_zero(0) = 0 -> out = 13
  assert.deepEqual(run.vm.memoryNonZero, [{ slot: 0, value: 13 }]);
  assert.deepEqual(run.irOracle.memoryNonZero, [{ slot: 0, value: 13 }]);

  // Verify dynamic for-range + runtime sign() on WAT/WASM + IR Oracle
  const dynSrc = `
    module game.dyn_for_sign
    capability emit, mem

    fn score(lo: i32, hi: i32) -> i32 {
      let acc: i32 = 0
      for k in lo..hi {
        if k == 2 {
          continue
        }
        acc += k * sign(k - 1)
      }
      return acc
    }

    fn main() -> void {
      let r: i32 = score(-1, 5)
      mem_store(1, r)
      emit(r)
    }
  `;
  const wat = compileMungilToWat(dynSrc, { optimize: true });
  assert.equal(wat.ok, true, formatMungilDiagnostics(wat.diagnostics));
  const parsed = wabt.parseWat('mungil-for-sign.wat', wat.watSource);
  try {
    parsed.resolveNames();
    parsed.validate();
    const bin = parsed.toBinary({ log: false, canonicalize_lebs: true, relocatable: false, write_debug_names: false });
    const bytes = new Uint8Array(bin.buffer.byteLength);
    bytes.set(bin.buffer);
    const wasmRes = await executeMungilWasmBytes(bytes, { maxSteps: 512 });
    const oracleRes = evaluateTypedIr(wat.ir!, { maxSteps: 512 });
    assert.equal(wasmRes.trap, 'OK');
    assert.equal(wasmRes.trap, oracleRes.trap);
    assert.deepEqual(wasmRes.memoryNonZero, oracleRes.memoryNonZero);
    assert.deepEqual(wasmRes.log, oracleRes.log);
  } finally {
    parsed.destroy();
  }

  // Reject duplicate enum member and bad enum access
  const dupEnum = compileMungilSource('enum Dup { A, A }\nfn main() -> void {}');
  assert.equal(dupEnum.ok, false);
  assert.ok(dupEnum.diagnostics.some((d) => d.code === 'MGL020'));

  const badMember = compileMungilSource('enum Axis { X }\nfn main() -> void { let v: i32 = Axis.Y }');
  assert.equal(badMember.ok, false);
  assert.ok(badMember.diagnostics.some((d) => d.code === 'MGL030'));
});



test('compiler and Typed IR verifier enforce bounded call depth without recursive host-stack traversal', () => {
  const depth = 66;
  const functions = Array.from({ length: depth }, (_, index) => {
    const next = index + 1;
    return index === depth - 1
      ? `fn chain${index}() -> i32 { return 1 }`
      : `fn chain${index}() -> i32 { return chain${next}() }`;
  });
  const source = [`module mungil.call_depth`, ...functions, 'fn main() -> i32 { return chain0() }'].join('\n');
  const compiled = compileMungilSource(source);
  assert.equal(compiled.ok, false);
  assert.ok(compiled.diagnostics.some((diagnostic) => diagnostic.code === 'MGL041' && diagnostic.message.includes('depth')));

  const allowedDepth = Array.from({ length: 63 }, (_, index) => {
    const next = index + 1;
    return index === 62
      ? `fn safe${index}() -> i32 { return 1 }`
      : `fn safe${index}() -> i32 { return safe${next}() }`;
  });
  const accepted = compileMungilSource([`module mungil.call_depth_ok`, ...allowedDepth, 'fn main() -> i32 { return safe0() }'].join('\n'));
  assert.equal(accepted.ok, true, formatMungilDiagnostics(accepted.diagnostics));
  // Static verifier accepts a 64-function path; the reference evaluator must
  // execute that same verified boundary instead of imposing a smaller hidden limit.
  const acceptedExecution = evaluateTypedIr(accepted.ir!);
  assert.equal(acceptedExecution.trap, 'OK');
  assert.equal(acceptedExecution.returnValue, 1);

  const span = { line: 1, col: 1, offset: 0 };
  const forgedFunctions: TypedIrProgram['functions'] = [];
  for (let index = 0; index < 64; index += 1) {
    forgedFunctions.push({
      name: `forged${index}`,
      params: [],
      returnType: 'i32',
      tempCount: 1,
      instrs: index === 63
        ? [{ op: 'const', dst: 0, type: 'i32', value: 1, span }, { op: 'ret', value: 0, span }]
        : [{ op: 'call', dst: 0, callee: `forged${index + 1}`, args: [], type: 'i32', span }, { op: 'ret', value: 0, span }],
    });
  }
  forgedFunctions.push({
    name: 'main',
    params: [],
    returnType: 'i32',
    tempCount: 1,
    instrs: [
      { op: 'call', dst: 0, callee: 'forged0', args: [], type: 'i32', span },
      { op: 'ret', value: 0, span },
    ],
  });
  const forged = {
    irVersion: 'mungil-ir-v1' as const,
    moduleName: 'forged.call_depth',
    capabilitiesUsed: [],
    consts: {},
    functions: forgedFunctions,
  } satisfies TypedIrProgram;
  // A shared completed subgraph still counts toward the caller's depth.
  // This boundary program contains exactly 64 functions including main.
  const boundaryFunctions = forgedFunctions.slice(1, 64);
  boundaryFunctions.push({
    ...forgedFunctions[64]!,
    name: "main",
    instrs: [
      { op: "call", dst: 0, callee: "forged1", args: [], type: "i32", span },
      { op: "ret", value: 0, span },
    ],
  });
  const boundaryVerification = verifyTypedIr({ ...forged, functions: boundaryFunctions });
  assert.equal(boundaryVerification.valid, true, boundaryVerification.errors.join("\\n"));

  const verification = verifyTypedIr(forged);
  assert.equal(verification.valid, false);
  assert.ok(verification.errors.some((error) => error.includes('depth')));
});


test('Mungil semantics v1 fixes decimal Q8 rounding exactly without floating-point conversion', () => {
  assert.equal(MUNGIL_SEMANTICS_V1.id, 'mungil-semantics-v1');
  assert.equal(MUNGIL_SEMANTICS_V1.q8LiteralRounding, 'nearest-ties-away-from-zero');
  const rounded = lexMungilSource([
    '0.001953124999999999999q',
    '0.001953125q',
    '0.005859375q',
    '8388607.99609375q',
  ].join(' '));
  assert.deepEqual(rounded.diagnostics, []);
  assert.deepEqual(rounded.tokens.filter((token) => token.kind === 'q8lit').map((token) => token.numericValue), [0, 1, 2, 2_147_483_647]);
  const overflow = lexMungilSource('8388607.998046875q');
  assert.equal(overflow.diagnostics[0]?.code, 'MGL005');
  assert.equal(overflow.tokens.filter((token) => token.kind === 'q8lit').length, 0);
});

test('Mungil integer wrap, signed divide, Q8 floor-shift and evaluation order match IR, MBIN2 and WASM', async () => {
  const arithmeticSource = `
    module mungil.semantics_arithmetic
    capability mem
    const WRAPPED: i32 = 2147483647 + 1
    fn main() -> void {
      let minimum: i32 = WRAPPED
      let quotient: i32 = minimum / -1
      let remainder: i32 = minimum % -1
      let negative_unit: q8 = -0.00390625q
      let half: q8 = 0.5q
      let fixed_product: q8 = negative_unit *q half
      mem_store(0, quotient)
      mem_store(1, remainder)
      mem_store(2, fixed_product)
    }
  `;
  const run = compileAndRunMungilSource(arithmeticSource, { optimize: true, maxSteps: 512 });
  assert.equal(run.compile.ok, true, formatMungilDiagnostics(run.compile.diagnostics));
  assert.ok(run.vm && run.irOracle && run.compile.ir);
  assert.equal(run.vm.trap, 'OK');
  const expectedMemory = [{ slot: 0, value: -2_147_483_648 }, { slot: 2, value: -1 }];
  assert.deepEqual(run.vm.memoryNonZero, expectedMemory);
  assert.deepEqual(run.irOracle.memoryNonZero, expectedMemory);

  const { default: wabtFactory } = await import('wabt');
  const { compileMungilToWat, executeMungilWasmBytes } = await import('../engine/mungilLang');
  const wabt = await wabtFactory();
  const wat = compileMungilToWat(arithmeticSource, { optimize: true });
  assert.equal(wat.ok, true, formatMungilDiagnostics(wat.diagnostics));
  const parsed = wabt.parseWat('mungil-semantics-v1.wat', wat.watSource);
  try {
    parsed.resolveNames();
    parsed.validate();
    const binary = parsed.toBinary({ log: false, canonicalize_lebs: true, relocatable: false, write_debug_names: false });
    const bytes = new Uint8Array(binary.buffer.byteLength);
    bytes.set(binary.buffer);
    const wasm = await executeMungilWasmBytes(bytes, { maxSteps: 512 });
    assert.equal(wasm.trap, 'OK');
    assert.deepEqual(wasm.memoryNonZero, expectedMemory);
    assert.deepEqual(wasm.memoryNonZero, run.irOracle.memoryNonZero);
  } finally { parsed.destroy(); }
});

test('Mungil binary logical operators and user-function arguments evaluate eagerly from left to right', () => {
  const fixtures = [
    { name: 'eager-and', first: false, second: true, operator: '&&' },
    { name: 'eager-or', first: true, second: false, operator: '||' },
  ] as const;
  for (const fixture of fixtures) {
    const source = `
      module mungil.${fixture.name.replace('-', '_')}
      capability roty
      fn first() -> bool { roty(1); return ${fixture.first} }
      fn second() -> bool { roty(2); return ${fixture.second} }
      fn main() -> void { let _result: bool = first() ${fixture.operator} second() }
    `;
    const compiled = compileMungilSource(source);
    assert.equal(compiled.ok, true, formatMungilDiagnostics(compiled.diagnostics));
    assert.ok(compiled.ir);
    assert.equal(evaluateTypedIr(compiled.ir).yawDeg, 11, fixture.name);
  }
  const argumentOrder = compileMungilSource(`
    module mungil.argument_order
    capability roty
    fn left() -> i32 { roty(1); return 10 }
    fn right() -> i32 { roty(2); return 20 }
    fn pair(a: i32, b: i32) -> i32 { return a + b }
    fn main() -> void { let _result: i32 = pair(left(), right()) }
  `);
  assert.equal(argumentOrder.ok, true, formatMungilDiagnostics(argumentOrder.diagnostics));
  assert.ok(argumentOrder.ir);
  assert.equal(evaluateTypedIr(argumentOrder.ir).yawDeg, 11);
});


test('WASM backend emits versioned Mungil host ABI v1 and preserves explicit legacy ABI v0', async () => {
  const { default: wabtFactory } = await import('wabt');
  const { compileMungilToWat, executeMungilWasmBytes } = await import('../engine/mungilWatBackend');
  const wabt = await wabtFactory();
  const source = [
    'module wasm.host_abi',
    'capability emit',
    'fn main() -> void { emit(17) }',
  ].join('\n');

  const assemble = (watSource: string): Uint8Array => {
    const parsed = wabt.parseWat('mungil-host-abi.wat', watSource);
    try {
      parsed.resolveNames();
      parsed.validate();
      const binary = parsed.toBinary({ log: false, canonicalize_lebs: true, relocatable: false, write_debug_names: false });
      const bytes = new Uint8Array(binary.buffer.byteLength);
      bytes.set(binary.buffer);
      return bytes;
    } finally { parsed.destroy(); }
  };

  const invalidAbi = compileMungilToWat(source, { hostAbiVersion: 2 as 0 | 1 });
  assert.equal(invalidAbi.ok, false);
  assert.ok(invalidAbi.diagnostics.some((diagnostic) => diagnostic.code === 'MGL071'));

  const v1 = compileMungilToWat(source);
  assert.equal(v1.ok, true, JSON.stringify(v1.diagnostics));
  assert.match(v1.watSource, /import "mungil[.]v1" "emit"/);
  assert.match(v1.watSource, /host_abi_version/);
  const v1Result = await executeMungilWasmBytes(assemble(v1.watSource));
  assert.equal(v1Result.trap, 'OK');
  assert.deepEqual(v1Result.log, ['EMIT=17']);

  const v0 = compileMungilToWat(source, { hostAbiVersion: 0 });
  assert.equal(v0.ok, true, JSON.stringify(v0.diagnostics));
  assert.match(v0.watSource, /import "env" "emit"/);
  const v0Bytes = assemble(v0.watSource);
  assert.equal((await executeMungilWasmBytes(v0Bytes)).trap, 'OK');
  const legacyDenied = await executeMungilWasmBytes(v0Bytes, { allowLegacyEnv: false });
  assert.equal(legacyDenied.trap, 'RUNTIME_ERROR');
  assert.match(legacyDenied.log.join(' '), /Legacy unversioned WASM host imports are disabled/);

  const v0NoHostCalls = compileMungilToWat([
    'module wasm.host_abi_legacy_empty',
    'fn main() -> void {}',
  ].join('\n'), { hostAbiVersion: 0 });
  assert.equal(v0NoHostCalls.ok, true, JSON.stringify(v0NoHostCalls.diagnostics));
  const v0NoHostBytes = assemble(v0NoHostCalls.watSource);
  assert.equal((await executeMungilWasmBytes(v0NoHostBytes)).trap, 'OK');
  const v0NoHostDenied = await executeMungilWasmBytes(v0NoHostBytes, { allowLegacyEnv: false });
  assert.equal(v0NoHostDenied.trap, 'RUNTIME_ERROR');
  assert.match(v0NoHostDenied.log.join(' '), /Legacy WASM host ABI v0 is disabled/);

  const capabilityDenied = await executeMungilWasmBytes(assemble(v1.watSource), { allowedCapabilities: [] });
  assert.equal(capabilityDenied.trap, 'RUNTIME_ERROR');
  assert.match(capabilityDenied.log.join(' '), /capability "emit" is denied/);
});

test('WASM executor rejects untrusted, mixed, unknown and mismatched host imports before entrypoint execution', async () => {
  const { default: wabtFactory } = await import('wabt');
  const { executeMungilWasmBytes } = await import('../engine/mungilWatBackend');
  const wabt = await wabtFactory();
  const assemble = (source: string): Uint8Array => {
    const parsed = wabt.parseWat('mungil-untrusted-import.wat', source);
    try {
      parsed.resolveNames();
      parsed.validate();
      const binary = parsed.toBinary({ log: false, canonicalize_lebs: true, relocatable: false, write_debug_names: false });
      const bytes = new Uint8Array(binary.buffer.byteLength);
      bytes.set(binary.buffer);
      return bytes;
    } finally { parsed.destroy(); }
  };
  const moduleSource = (imports: string, abi = 1) => [
    '(module',
    imports,
    '  (memory (export "mem") 1 1)',
    '  (global (export "host_abi_version") i32 (i32.const ' + abi + '))',
    '  (func (export "main") (param i32) (result i32) (i32.const 0))',
    ')',
  ].join('\n');

  const unknownNamespace = await executeMungilWasmBytes(assemble(moduleSource(
    '  (import "evil" "emit" (func $emit (param i32)))',
  )));
  assert.equal(unknownNamespace.trap, 'RUNTIME_ERROR');
  assert.match(unknownNamespace.log.join(' '), /namespace "evil" is not allowed/);

  const unknownFunction = await executeMungilWasmBytes(assemble(moduleSource(
    '  (import "mungil.v1" "eval" (func $eval))',
  )));
  assert.equal(unknownFunction.trap, 'RUNTIME_ERROR');
  assert.match(unknownFunction.log.join(' '), /Unknown WASM host import "eval"/);

  const memoryImport = await executeMungilWasmBytes(assemble([
    '(module',
    '  (import "mungil.v1" "memory" (memory 1))',
    '  (global (export "host_abi_version") i32 (i32.const 1))',
    '  (func (export "main") (param i32) (result i32) (i32.const 0))',
    ')',
  ].join('\n')));
  assert.equal(memoryImport.trap, 'RUNTIME_ERROR');
  assert.match(memoryImport.log.join(' '), /Unsupported WASM import kind "memory"/);

  const mixed = await executeMungilWasmBytes(assemble(moduleSource([
    '  (import "mungil.v1" "emit" (func $emit_v1 (param i32)))',
    '  (import "env" "emit" (func $emit_v0 (param i32)))',
  ].join('\n'))));
  assert.equal(mixed.trap, 'RUNTIME_ERROR');
  assert.match(mixed.log.join(' '), /Mixed legacy and versioned/);

  const mismatch = await executeMungilWasmBytes(assemble(moduleSource(
    '  (import "mungil.v1" "emit" (func $emit (param i32)))',
    0,
  )));
  assert.equal(mismatch.trap, 'RUNTIME_ERROR');
  assert.match(mismatch.log.join(' '), /namespace and exported host ABI version do not match/);

  const oversizedMemory = await executeMungilWasmBytes(assemble([
    '(module',
    '  (memory (export "mem") 1 2)',
    '  (global (export "host_abi_version") i32 (i32.const 1))',
    '  (func (export "main") (param i32) (result i32) (i32.const 0))',
    ')',
  ].join('\n')));
  assert.equal(oversizedMemory.trap, 'RUNTIME_ERROR');
  assert.match(oversizedMemory.log.join(' '), /bounded 64 KiB page/);

  const autoStartLoop = await executeMungilWasmBytes(assemble([
    '(module',
    '  (memory (export "mem") 1 1)',
    '  (global (export "host_abi_version") i32 (i32.const 1))',
    '  (func $start (loop $forever (br $forever)))',
    '  (start $start)',
    '  (func (export "main") (param i32) (result i32) (i32.const 0))',
    ')',
  ].join('\n')));
  assert.equal(autoStartLoop.trap, 'RUNTIME_ERROR');
  assert.match(autoStartLoop.log.join(' '), /WASM start sections are not allowed/);

  const abi2 = await executeMungilWasmBytes(assemble(moduleSource('', 2)));
  assert.equal(abi2.trap, 'RUNTIME_ERROR');
  assert.match(abi2.log.join(' '), /Unsupported Mungil WASM host ABI version 2/);
});

test('WAT lowering uses the bounded Typed IR verifier instead of recursive host-stack call traversal', async () => {
  const { lowerTypedIrToWat } = await import('../engine/mungilWatBackend');
  const span = { line: 1, col: 1, offset: 0 };
  const makeForgedCallChain = (count: number): TypedIrProgram => {
    const functions: TypedIrProgram['functions'] = [];
    for (let index = count - 1; index >= 0; index -= 1) {
      const name = index === count - 1 ? 'main' : 'f' + index;
      const callee = index === count - 1 ? 'f' + (count - 2) : index > 0 ? 'f' + (index - 1) : null;
      functions.push({
        name,
        params: [],
        returnType: 'void',
        tempCount: 0,
        instrs: [
          ...(callee === null ? [] : [{
            op: 'call' as const,
            dst: null,
            callee,
            args: [],
            type: 'void' as const,
            span,
          }]),
          { op: 'ret', value: null, span },
        ],
      });
    }
    return {
      irVersion: 'mungil-ir-v1',
      moduleName: 'forged.deep_call_graph',
      capabilitiesUsed: [],
      consts: {},
      functions,
    };
  };

  assert.doesNotThrow(() => {
    const malformed = lowerTypedIrToWat(null as unknown as TypedIrProgram);
    assert.equal(malformed.ok, false);
  });

  const overDepth = lowerTypedIrToWat(makeForgedCallChain(65));
  assert.equal(overDepth.ok, false);
  assert.ok(overDepth.diagnostics.some((diagnostic) => /64-function limit/.test(diagnostic.message)));

  const adversarial = makeForgedCallChain(10_000);
  let result: ReturnType<typeof lowerTypedIrToWat> | undefined;
  assert.doesNotThrow(() => { result = lowerTypedIrToWat(adversarial); });
  assert.equal(result?.ok, false);
});


test('optional Mungil number-theory source library is bounded and portable across reference, WAT and C99 targets', async () => {
  const source = await readFile(
    new URL('../../stdlib/math/number_theory.mg', import.meta.url),
    'utf8',
  );
  const sourceWithoutMain = source.replace(/\nfn main\(\) -> i32 \{[\s\S]*?\n\}\s*$/, '\n');
  assert.notEqual(sourceWithoutMain, source, 'number-theory module must keep a bounded entrypoint');

  const verificationFunctions = [
    'verify_gcd_i32',
    'verify_isqrt_i32',
    'verify_lcm_i32',
    'verify_primality_i32',
    'verify_modular_add_i32',
    'verify_modular_mul_i32',
    'verify_modular_pow_i32',
    'verify_combinatorics_i32',
  ];
  for (const functionName of verificationFunctions) {
    const evaluationSource = `${sourceWithoutMain}\nfn main() -> i32 { return ${functionName}() }\n`;
    const parsed = parseMungilSource(evaluationSource);
    assert.ok(parsed.ast, `${functionName}: ${formatMungilDiagnostics(parsed.diagnostics)}`);
    const lowered = checkAndLowerAstToIr(parsed.ast!);
    assert.ok(lowered.ir, `${functionName}: ${formatMungilDiagnostics(lowered.diagnostics)}`);
    const ir = optimizeTypedIr(lowered.ir!);
    assert.equal(verifyTypedIr(ir).valid, true, functionName);
    const oracle = evaluateTypedIr(ir, { maxSteps: 4096 });
    assert.equal(oracle.halted, true, `${functionName}: ${oracle.trap}`);
    assert.equal(oracle.trap, 'OK', functionName);
    assert.equal(oracle.returnValue, 0, functionName);
  }

  const codegenSource = `${sourceWithoutMain}
fn main() -> i32 {
  if verify_gcd_i32() != 0 { return 1 }
  if verify_isqrt_i32() != 0 { return 2 }
  if verify_lcm_i32() != 0 { return 3 }
  if verify_primality_i32() != 0 { return 4 }
  if verify_modular_add_i32() != 0 { return 5 }
  if verify_modular_mul_i32() != 0 { return 6 }
  if verify_modular_pow_i32() != 0 { return 7 }
  return verify_combinatorics_i32()
}
`;
  const parsedCodegen = parseMungilSource(codegenSource);
  assert.ok(parsedCodegen.ast, formatMungilDiagnostics(parsedCodegen.diagnostics));
  const loweredCodegen = checkAndLowerAstToIr(parsedCodegen.ast!);
  assert.ok(loweredCodegen.ir, formatMungilDiagnostics(loweredCodegen.diagnostics));
  const codegenIr = optimizeTypedIr(loweredCodegen.ir!);
  assert.equal(verifyTypedIr(codegenIr).valid, true);

  const wat = lowerTypedIrToWat(codegenIr);
  assert.equal(wat.ok, true, JSON.stringify(wat.diagnostics));
  assert.ok(wat.watSource.includes('i32.rem_s'));
  assert.ok(wat.watSource.includes('i32.div_s'));

  const c99 = lowerTypedIrToC99(codegenIr);
  assert.equal(c99.ok, true, JSON.stringify(c99.diagnostics));
  assert.ok(c99.cSource.length > 0);
  assert.ok(c99.cSource.includes('int32_t'));
});

test('dot2q and dist2sq_q Q8 geometry intrinsics maintain bit-for-bit parity across Typed IR, MBIN2 VM, and WAT/WASM', async () => {
  const { default: wabtFactory } = await import('wabt');
  const { compileMungilToWat, executeMungilWasmBytes } = await import('../engine/mungilLang');
  const wabt = await wabtFactory();

  const src = `
    module mungil.q8_geometry
    capability emit, mem

    fn vec_metrics(ax: q8, ay: q8, bx: q8, by: q8) -> i32 {
      let d: q8 = dot2q(ax, ay, bx, by)
      let dx: q8 = bx - ax
      let dy: q8 = by - ay
      let len2: q8 = dist2sq_q(dx, dy)
      return from_q8(d + len2)
    }

    fn main() -> i32 {
      let dyn: i32 = vec_metrics(1.5q, -2.0q, 4.5q, 2.0q)
      let folded: q8 = dot2q(3.0q, 4.0q, 2.0q, -1.0q) + dist2sq_q(3.0q, 4.0q)
      let out: i32 = dyn + from_q8(folded)
      mem_store(0, out)
      mem_store(1, dyn)
      emit(out)
      return out
    }
  `;

  // dot2q(1.5, -2, 4.5, 2) = 6.75 - 4 = 2.75q (704); dx=3, dy=4 => dist2sq_q=25q (6400); dyn = from_q8(7104) = 27
  // folded = dot2q(3,4,2,-1)=2q + dist2sq_q(3,4)=25q => 27q => out = 27 + 27 = 54
  const run = compileAndRunMungilSource(src, { optimize: true, maxSteps: 512 });
  assert.equal(run.compile.ok, true, formatMungilDiagnostics(run.compile.diagnostics));
  assert.ok(run.vm && run.irOracle);
  assert.equal(run.vm.trap, 'OK');
  assert.deepEqual(run.vm.memoryNonZero, run.irOracle.memoryNonZero);
  assert.deepEqual(run.vm.memoryNonZero, [{ slot: 0, value: 54 }, { slot: 1, value: 27 }]);

  const wat = compileMungilToWat(src, { optimize: true });
  assert.equal(wat.ok, true, JSON.stringify(wat.diagnostics));
  const parsed = wabt.parseWat('mungil-q8-geometry.wat', wat.watSource);
  try {
    parsed.resolveNames();
    parsed.validate();
    const bin = parsed.toBinary({ log: false, canonicalize_lebs: true, relocatable: false, write_debug_names: false });
    const bytes = new Uint8Array(bin.buffer.byteLength);
    bytes.set(bin.buffer);
    const wasm = await executeMungilWasmBytes(bytes, { maxSteps: 512 });
    assert.equal(wasm.trap, 'OK');
    assert.equal(wasm.returnValue, 54);
    assert.deepEqual(wasm.memoryNonZero, run.irOracle.memoryNonZero);
    assert.deepEqual(wasm.log, run.irOracle.log);
  } finally {
    parsed.destroy();
  }
});

test('dot3q and dist3sq_q maintain deterministic Q8 parity across Typed IR, MBIN2 VM and WAT/WASM', async () => {
  const { default: wabtFactory } = await import('wabt');
  const { compileMungilToWat, executeMungilWasmBytes } = await import('../engine/mungilLang');
  const wabt = await wabtFactory();
  const src = `
    module mungil.q8_geometry3
    capability mem

    fn vector_metrics(ax: q8, ay: q8, az: q8, bx: q8, by: q8, bz: q8) -> i32 {
      let dot: q8 = dot3q(ax, ay, az, bx, by, bz)
      let dx: q8 = bx - ax
      let dy: q8 = by - ay
      let dz: q8 = bz - az
      let length2: q8 = dist3sq_q(dx, dy, dz)
      return from_q8(dot + length2)
    }

    fn main() -> i32 {
      let dynamic: i32 = vector_metrics(1.5q, -2.0q, 0.5q, 4.5q, 2.0q, -1.5q)
      let folded_dot: q8 = dot3q(3.0q, 4.0q, 12.0q, 2.0q, -1.0q, 0.5q)
      let folded_length: q8 = dist3sq_q(3.0q, 4.0q, 12.0q)
      let folded: i32 = from_q8(folded_dot + folded_length)
      let out: i32 = dynamic + folded
      mem_store(0, out)
      mem_store(1, dynamic)
      mem_store(2, folded)
      return out
    }
  `;

  // Dynamic: dot((1.5,-2,0.5),(4.5,2,-1.5)) = 2; distance²=(3,4,-2) = 29; total=31.
  // Folded: dot((3,4,12),(2,-1,0.5)) = 8; distance²=(3,4,12) = 169; total=177; final=208.
  const run = compileAndRunMungilSource(src, { optimize: true, maxSteps: 512 });
  assert.equal(run.compile.ok, true, formatMungilDiagnostics(run.compile.diagnostics));
  assert.ok(run.vm && run.irOracle);
  assert.equal(run.vm.trap, 'OK');
  assert.equal(run.vm.halted, true);
  assert.equal(run.irOracle.returnValue, 208);
  assert.deepEqual(run.vm.memoryNonZero, run.irOracle.memoryNonZero);
  assert.deepEqual(run.vm.memoryNonZero, [
    { slot: 0, value: 208 },
    { slot: 1, value: 31 },
    { slot: 2, value: 177 },
  ]);

  const wat = compileMungilToWat(src, { optimize: true });
  assert.equal(wat.ok, true, JSON.stringify(wat.diagnostics));
  const parsed = wabt.parseWat('mungil-q8-geometry3.wat', wat.watSource);
  try {
    parsed.resolveNames();
    parsed.validate();
    const bin = parsed.toBinary({ log: false, canonicalize_lebs: true, relocatable: false, write_debug_names: false });
    const bytes = new Uint8Array(bin.buffer.byteLength);
    bytes.set(bin.buffer);
    const wasm = await executeMungilWasmBytes(bytes, { maxSteps: 512 });
    assert.equal(wasm.trap, 'OK');
    assert.equal(wasm.returnValue, 208);
    assert.deepEqual(wasm.memoryNonZero, run.irOracle.memoryNonZero);
  } finally {
    parsed.destroy();
  }
});

test('3D Q8 geometry intrinsics reject malformed arity and non-q8 operands', () => {
  const invalidSources = [
    'module mungil.invalid.dot3q\nfn main() -> q8 { return dot3q(1q, 2q, 3q, 4q, 5q) }',
    'module mungil.invalid.dist3sq\nfn main() -> q8 { return dist3sq_q(1q, 2q) }',
    'module mungil.invalid.dot3type\nfn main() -> q8 { return dot3q(1q, 2q, 3q, 4q, 5q, true) }',
  ];
  for (const source of invalidSources) {
    const result = compileMungilSource(source);
    assert.equal(result.ok, false);
    assert.ok(result.diagnostics.some((item) => item.code === 'MGL033'));
    assert.equal(result.assembly, null);
    assert.equal(result.asmSource, '');
  }
});

test('MBIN2 lowers signed comparisons and abs/min/max/clamp with exact i32 parity', () => {
  const scoreCases = [
    { a: -12, b: 7, x: 20, expected: 17 },
    { a: 7, b: -12, x: -20, expected: 2 },
    { a: 5, b: 5, x: 5, expected: 30 },
    { a: 7, b: 12, x: 9, expected: 38 },
    { a: -12, b: -7, x: -10, expected: -14 },
  ] as const;

  for (const item of scoreCases) {
    const src = `
      module mungil.math_scalar_ordering
      capability mem

      fn score(a: i32, b: i32, x: i32) -> i32 {
        let lt: i32 = 0
        let le: i32 = 0
        let gt: i32 = 0
        let ge: i32 = 0
        if a < b { lt = 1 }
        if a <= b { le = 1 }
        if a > b { gt = 1 }
        if a >= b { ge = 1 }
        return abs(a) + min(a, b) + max(a, b) + clamp(x, a, b) + lt + le * 2 + gt * 4 + ge * 8
      }

      fn main() -> i32 {
        let result: i32 = score(${item.a}, ${item.b}, ${item.x})
        mem_store(0, result)
        return result
      }
    `;

    for (const optimize of [false, true] as const) {
      const run = compileAndRunMungilSource(src, { optimize, maxSteps: 2048 });
      assert.equal(run.compile.ok, true, formatMungilDiagnostics(run.compile.diagnostics));
      assert.ok(run.vm && run.irOracle && run.compile.assembly);
      assert.equal(run.vm.trap, 'OK');
      assert.equal(run.irOracle.trap, 'OK');
      assert.equal(run.irOracle.returnValue, item.expected);
      assert.deepEqual(run.vm.memoryNonZero, [{ slot: 0, value: item.expected }]);
      assert.deepEqual(run.vm.memoryNonZero, run.irOracle.memoryNonZero);
    }
  }

  const extremeCompare = `
    module mungil.math_scalar_ordering_extremes
    capability mem
    fn compare(a: i32, b: i32) -> i32 {
      let lt: i32 = 0
      let le: i32 = 0
      let gt: i32 = 0
      let ge: i32 = 0
      if a < b { lt = 1 }
      if a <= b { le = 1 }
      if a > b { gt = 1 }
      if a >= b { ge = 1 }
      return lt + le * 2 + gt * 4 + ge * 8
    }
    fn main() -> i32 {
      let result: i32 = compare(-2147483647 - 1, 2147483647)
      mem_store(0, result)
      return result
    }
  `;
  const extreme = compileAndRunMungilSource(extremeCompare, { optimize: false, maxSteps: 2048 });
  assert.equal(extreme.compile.ok, true, formatMungilDiagnostics(extreme.compile.diagnostics));
  assert.ok(extreme.vm && extreme.irOracle);
  assert.equal(extreme.irOracle.returnValue, 3);
  assert.deepEqual(extreme.vm.memoryNonZero, [{ slot: 0, value: 3 }]);
  assert.deepEqual(extreme.vm.memoryNonZero, extreme.irOracle.memoryNonZero);
});

test('MBIN2 min/max select the correct signed operand in both argument orders', () => {
  const cases = [
    { a: -12, b: 7, min: -12, max: 7 },
    { a: 7, b: -12, min: -12, max: 7 },
    { a: -7, b: -12, min: -12, max: -7 },
    { a: 12, b: 7, min: 7, max: 12 },
    { a: 5, b: 5, min: 5, max: 5 },
  ] as const;

  for (const item of cases) {
    const src = [
      'module mungil.math_min_max_regression',
      'capability mem',
      'fn main() -> i32 {',
      '  let lo: i32 = min(' + item.a + ', ' + item.b + ')',
      '  let hi: i32 = max(' + item.a + ', ' + item.b + ')',
      '  mem_store(0, lo)',
      '  mem_store(1, hi)',
      '  return hi',
      '}',
    ].join('\n');
    for (const optimize of [false, true] as const) {
      const run = compileAndRunMungilSource(src, { optimize, maxSteps: 2048 });
      assert.equal(run.compile.ok, true, formatMungilDiagnostics(run.compile.diagnostics));
      assert.ok(run.vm && run.irOracle);
      assert.equal(run.vm.trap, 'OK');
      assert.equal(run.irOracle.trap, 'OK');
      assert.deepEqual(run.vm.memoryNonZero, [
        { slot: 0, value: item.min },
        { slot: 1, value: item.max },
      ]);
      assert.deepEqual(run.vm.memoryNonZero, run.irOracle.memoryNonZero);
    }
  }
});

test('runtime constant shift (<<) and multiply (*) lowering + asm peephole maintain 4-way IR/MBIN2/WASM/C99 parity', async () => {
  const { spawnSync } = await import('node:child_process');
  const { mkdtempSync, rmSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { default: wabtFactory } = await import('wabt');
  const { compileMungilToWat, executeMungilWasmBytes } = await import('../engine/mungilLang');
  const { compileMungilToC99 } = await import('../engine/mungilC99Backend');
  const wabt = await wabtFactory();

  const src = `
    module mungil.opt_shift_mul_peephole
    capability emit, mem

    fn main() -> void {
      let acc: i32 = 0
      for i in 1..=5 {
        let base: i32 = i + 2
        let selfAlias: i32 = base
        selfAlias = selfAlias * 5
        acc = acc + (base << 3) + (base << 0)
        acc = acc + (base * -3) + (7 * base)
        acc = acc + (base * 4) + (base * -8)
        acc = acc + (base * 0) + (base * 1) + (base * -1) + selfAlias
        if i == 4 {
          mem_store(1, acc)
          break
          acc = acc + 99999
        }
      }
      mem_store(0, acc)
      emit(acc)
      return;
      emit(123456)
    }
  `;

  // Verify both optimize:false (direct IR -> asm with vConst tracking) and optimize:true
  for (const optimize of [false, true] as const) {
    const run = compileAndRunMungilSource(src, { optimize, maxSteps: 1024 });
    assert.equal(run.compile.ok, true, formatMungilDiagnostics(run.compile.diagnostics));
    assert.ok(run.vm && run.irOracle && run.compile.assembly);
    assert.equal(run.vm.trap, 'OK');
    assert.equal(run.irOracle.trap, 'OK');
    assert.deepEqual(run.vm.memoryNonZero, run.irOracle.memoryNonZero);
    assert.equal(run.vm.log.length, 1);
    assert.equal(run.irOracle.log.length, 1);
    assert.equal(run.vm.log[0]!.replace(/^EMIT R\d+=/, 'EMIT='), run.irOracle.log[0]);
    // Sum of multiplier coefficients: 8 + 1 - 3 + 7 + 4 - 8 + 0 + 1 - 1 + 5 = 14
    // i=1..4 => base = 3,4,5,6 => sum(base)=18 => acc = 18 * 14 = 252
    assert.deepEqual(run.vm.memoryNonZero, [{ slot: 0, value: 252 }, { slot: 1, value: 252 }]);
    assert.equal(run.compile.asmSource.includes('123456'), false);
    assert.equal(run.compile.asmSource.includes('99999'), false);

    const wat = compileMungilToWat(src, { optimize });
    assert.equal(wat.ok, true, JSON.stringify(wat.diagnostics));
    const parsed = wabt.parseWat('mungil-opt-shift-mul.wat', wat.watSource);
    try {
      parsed.resolveNames();
      parsed.validate();
      const bin = parsed.toBinary({ log: false, canonicalize_lebs: true, relocatable: false, write_debug_names: false });
      const bytes = new Uint8Array(bin.buffer.byteLength);
      bytes.set(bin.buffer);
      const wasm = await executeMungilWasmBytes(bytes, { maxSteps: 1024 });
      assert.equal(wasm.trap, 'OK');
      assert.deepEqual(wasm.memoryNonZero, run.irOracle.memoryNonZero);
      assert.deepEqual(wasm.log, run.irOracle.log);
    } finally {
      parsed.destroy();
    }
  }

  // Verify C99 parity with gcc -std=c99 -O2 -Wall -Wextra -Werror when a compiler is available
  const compiler = process.env.CC || 'gcc';
  const probe = spawnSync(compiler, ['--version'], { encoding: 'utf8' });
  if (!probe.error && probe.status === 0) {
    const c99 = compileMungilToC99(src, { optimize: true, allowedCapabilities: ['emit', 'mem'] });
    assert.equal(c99.ok, true, JSON.stringify(c99.diagnostics));
    const harness = [
      '#include <stdio.h>',
      'int main(void) {',
      '  MungilC99Context ctx;',
      '  int32_t status = mungil_c99_run(&ctx, 15u, 1024u);',
      '  printf("%d,%d,%d,%u,%d\\n", status, ctx.memory[0], ctx.memory[1], ctx.emitted_count, ctx.emitted_values[0]);',
      '  return status == MUNGIL_C99_TRAP_OK ? 0 : 1;',
      '}',
    ].join('\n');
    const dir = mkdtempSync(join(tmpdir(), 'mungil-opt-c99-'));
    try {
      const cPath = join(dir, 'opt_test.c');
      const exePath = join(dir, 'opt_test');
      writeFileSync(cPath, `${c99.cSource}\n${harness}`, 'utf8');
      const build = spawnSync(compiler, ['-std=c99', '-O2', '-Wall', '-Wextra', '-Werror', cPath, '-o', exePath], { encoding: 'utf8' });
      assert.equal(build.status, 0, build.stderr);
      const exec = spawnSync(exePath, [], { encoding: 'utf8' });
      assert.equal(exec.status, 0, exec.stderr);
      assert.equal(exec.stdout.trim(), '0,252,252,1,252');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});




test('Typed IR optimizer collapses copy-alias chains beyond eight registers without changing execution', () => {
  const source = `
    module mungil.alias_depth
    capability emit
    fn relay(value: i32) -> i32 {
      let a1: i32 = value
      let a2: i32 = a1
      let a3: i32 = a2
      let a4: i32 = a3
      let a5: i32 = a4
      let a6: i32 = a5
      let a7: i32 = a6
      let a8: i32 = a7
      let a9: i32 = a8
      let a10: i32 = a9
      let a11: i32 = a10
      let a12: i32 = a11
      return a12
    }
    fn main() -> void {
      emit(relay(37))
    }
  `;
  const parsed = parseMungilSource(source);
  assert.ok(parsed.ast);
  const checked = checkAndLowerAstToIr(parsed.ast);
  assert.ok(checked.ir);
  const optimized = optimizeTypedIr(checked.ir);
  const beforeRelay = checked.ir.functions.find((fn) => fn.name === 'relay');
  const afterRelay = optimized.functions.find((fn) => fn.name === 'relay');
  assert.ok(beforeRelay && afterRelay);
  assert.ok(beforeRelay.instrs.filter((ins) => ins.op === 'copy').length >= 12);
  assert.equal(afterRelay.instrs.filter((ins) => ins.op === 'copy').length, 0);
  const before = evaluateTypedIr(checked.ir);
  const after = evaluateTypedIr(optimized);
  assert.equal(before.halted, true);
  assert.equal(after.halted, true);
  assert.deepEqual(after.log, before.log);
  assert.equal(after.returnValue, before.returnValue);
});
