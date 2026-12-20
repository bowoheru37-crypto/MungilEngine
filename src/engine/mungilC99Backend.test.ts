import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  compileMungilSource,
  compileMungilToWat,
  evaluateTypedIr,
  executeMungilWasmBytes,
} from './mungilLang.ts';
import { runRegisterVm } from './bytecode.ts';
import wabtFactory from 'wabt';

import {
  compileMungilProjectToC99,
  compileMungilToC99,
  lowerTypedIrToC99,
} from './mungilC99Backend.ts';

test('C99 backend emits compilable C and matches the Typed IR scalar execution contract', (t) => {
  const compiler = process.env.CC || 'cc';
  const probe = spawnSync(compiler, ['--version'], { encoding: 'utf8' });
  if (probe.error) {
    t.skip('A C99 compiler is not available in this environment.');
    return;
  }

  const source = [
    'module conformance.c99',
    'capability emit, spawn3d, roty, mem',
    'fn twice(value: i32) -> i32 { return value * 2 }',
    'fn main() -> i32 {',
    '  let result: i32 = twice(21)',
    '  mem_store(7, result)',
    '  emit(result)',
    '  spawn3d(result, 2, 3)',
    '  let yaw: i32 = roty(16)',
    '  let q_product: q8 = 2q *q 3q',
    '  let q_result: i32 = from_q8(q_product)',
    '  let sine: i32 = from_q8(sinq(16))',
    '  let cosine: i32 = from_q8(cosq(0))',
    '  return result + yaw + q_result + sine + cosine',
    '}',
  ].join('\n');

  const lowered = compileMungilToC99(source, {
    allowedCapabilities: ['emit', 'spawn3d', 'roty', 'mem'],
  });
  assert.ok(lowered.ir);
  assert.equal(lowered.ok, true, JSON.stringify(lowered.diagnostics));
  assert.equal(lowered.requiredCapabilities, 15);
  assert.match(lowered.cSource, /MUNGIL_C99_ABI_VERSION 1u/);
  assert.match(lowered.cSource, /MUNGIL_C99_TRAP_DIV_ZERO/);
  assert.match(lowered.cSource, /static const int16_t mungil_sin_q8/);

  const oracle = evaluateTypedIr(lowered.ir!, {
    maxSteps: 512,
    allowedCapabilities: ['emit', 'spawn3d', 'roty', 'mem'],
  });
  assert.equal(oracle.halted, true);
  assert.equal(oracle.returnValue, 140);
  assert.equal(oracle.yawDeg, 90);
  assert.deepEqual(oracle.memoryNonZero, [{ slot: 7, value: 42 }]);
  assert.deepEqual(oracle.spawned3d, [{ x: 42, y: 2, z: 3 }]);

  const harness = [
    '#include <stdio.h>',
    'int main(void) {',
    '  MungilC99Context ctx;',
    '  int32_t status = mungil_c99_run(&ctx, 15u, 512u);',
    '  printf("%d,%d,%u,%d,%u,%d,%u,%d\\n", status, ctx.return_value, ctx.steps, ctx.yaw_deg, ctx.emitted_count, ctx.emitted_values[0], ctx.spawned3d_count, ctx.memory[7]);',
    '  return status == MUNGIL_C99_TRAP_OK ? 0 : 1;',
    '}',
  ].join('\n');
  const directory = mkdtempSync(join(tmpdir(), 'mungil-c99-'));
  try {
    const cPath = join(directory, 'generated.c');
    const exePath = join(directory, 'generated');
    writeFileSync(cPath, lowered.cSource + '\n' + harness, 'utf8');
    const build = spawnSync(compiler, [
      '-std=c99', '-O2', '-Wall', '-Wextra', '-Werror', '-Wno-unused-function',
      cPath, '-o', exePath,
    ], { encoding: 'utf8' });
    assert.equal(build.status, 0, build.stderr || build.stdout);
    const run = spawnSync(exePath, [], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr || run.stdout);
    const [trap, returnValue, steps, yaw, emittedCount, emitted, spawnedCount, memory7] =
      run.stdout.trim().split(',').map(Number);
    assert.equal(trap, 0);
    assert.equal(returnValue, oracle.returnValue);
    assert.equal(yaw, oracle.yawDeg);
    assert.equal(emittedCount, 1);
    assert.equal(emitted, 42);
    assert.equal(spawnedCount, 1);
    assert.equal(memory7, 42);
    assert.ok(steps > 0 && steps <= 512);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('C99 backend rejects malformed IR before generating partial source', () => {
  const compiled = compileMungilToC99('fn main() -> void { let value: i32 = 1 }');
  assert.ok(compiled.ir);
  const malformed = {
    ...compiled.ir!,
    functions: [],
  };
  const lowered = lowerTypedIrToC99(malformed);
  assert.equal(lowered.ok, false);
  assert.equal(lowered.cSource, '');
  assert.ok(lowered.diagnostics.length > 0);

  const oversizedFrame = {
    ...compiled.ir!,
    functions: compiled.ir!.functions.map((fn) => ({ ...fn, tempCount: 125 })),
  };
  const frameResult = lowerTypedIrToC99(oversizedFrame);
  assert.equal(frameResult.ok, false);
  assert.equal(frameResult.cSource, '');
  assert.ok(frameResult.diagnostics.some((item) => item.code === 'MGL096'));
});

test('C99 backend preserves capability denial and deterministic gas limits', (t) => {
  const compiler = process.env.CC || 'cc';
  const probe = spawnSync(compiler, ['--version'], { encoding: 'utf8' });
  if (probe.error) {
    t.skip('A C99 compiler is not available in this environment.');
    return;
  }
  const lowered = compileMungilToC99([
    'module conformance.c99.limits',
    'capability emit',
    'fn main() -> void {',
    '  loop { emit(7) }',
    '}',
  ].join('\n'), { allowedCapabilities: ['emit'] });
  assert.ok(lowered.ir);
  assert.equal(lowered.ok, true, JSON.stringify(lowered.diagnostics));
  const harness = [
    '#include <stdio.h>',
    'int main(void) {',
    '  MungilC99Context ctx;',
    '  int32_t denied = mungil_c99_run(&ctx, 0u, 16u);',
    '  int32_t gas = mungil_c99_run(&ctx, 1u, 16u);',
    '  printf("%d,%d,%u\\n", denied, gas, ctx.steps);',
    '  return (denied == MUNGIL_C99_TRAP_CAPABILITY_DENIED && gas == MUNGIL_C99_TRAP_GAS_LIMIT && ctx.steps == 16u) ? 0 : 1;',
    '}',
  ].join('\n');
  const directory = mkdtempSync(join(tmpdir(), 'mungil-c99-limits-'));
  try {
    const cPath = join(directory, 'generated.c');
    const exePath = join(directory, 'generated');
    writeFileSync(cPath, lowered.cSource + '\n' + harness, 'utf8');
    const build = spawnSync(compiler, [
      '-std=c99', '-O2', '-Wall', '-Wextra', '-Werror', '-Wno-unused-function',
      cPath, '-o', exePath,
    ], { encoding: 'utf8' });
    assert.equal(build.status, 0, build.stderr || build.stdout);
    const run = spawnSync(exePath, [], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr || run.stdout);
    assert.deepEqual(run.stdout.trim().split(',').map(Number), [4, 1, 16]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('C99 backend traps division by zero identically to the Typed IR evaluator', (t) => {
  const compiler = process.env.CC || 'cc';
  const probe = spawnSync(compiler, ['--version'], { encoding: 'utf8' });
  if (probe.error) {
    t.skip('A C99 compiler is not available in this environment.');
    return;
  }
  const compiled = compileMungilToC99([
    'module conformance.c99.division',
    'fn divide(value: i32) -> i32 { return 100 / value }',
    'fn main() -> i32 { return divide(0) }',
  ].join('\n'));
  assert.equal(compiled.ok, true, JSON.stringify(compiled.diagnostics));
  assert.ok(compiled.ir);
  const oracle = evaluateTypedIr(compiled.ir!);
  assert.equal(oracle.trap, 'TRAP_DIV_ZERO');
  const harness = [
    'int main(void) {',
    '  MungilC99Context ctx;',
    '  int32_t status = mungil_c99_run(&ctx, 0u, 512u);',
    '  return status == MUNGIL_C99_TRAP_DIV_ZERO ? 0 : 1;',
    '}',
  ].join('\n');
  const directory = mkdtempSync(join(tmpdir(), 'mungil-c99-divzero-'));
  try {
    const cPath = join(directory, 'generated.c');
    const exePath = join(directory, 'generated');
    writeFileSync(cPath, compiled.cSource + '\n' + harness, 'utf8');
    const build = spawnSync(compiler, [
      '-std=c99', '-O2', '-Wall', '-Wextra', '-Werror', '-Wno-unused-function',
      cPath, '-o', exePath,
    ], { encoding: 'utf8' });
    assert.equal(build.status, 0, build.stderr || build.stdout);
    const run = spawnSync(exePath, [], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr || run.stdout);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('C99 backend matches Typed IR evaluator for dot2q and dist2sq_q intrinsics', (t) => {
  const compiler = process.env.CC || 'cc';
  const probe = spawnSync(compiler, ['--version'], { encoding: 'utf8' });
  if (probe.error) {
    t.skip('A C99 compiler is not available in this environment.');
    return;
  }
  const source = [
    'module conformance.c99.q8geom',
    'capability mem',
    'fn calc(ax: q8, ay: q8, bx: q8, by: q8) -> i32 {',
    '  let d: q8 = dot2q(ax, ay, bx, by)',
    '  let l: q8 = dist2sq_q(bx - ax, by - ay)',
    '  return from_q8(d + l)',
    '}',
    'fn main() -> i32 {',
    '  let out: i32 = calc(1.5q, -2.0q, 4.5q, 2.0q)',
    '  mem_store(2, out)',
    '  return out',
    '}',
  ].join('\n');
  const compiled = compileMungilToC99(source, { allowedCapabilities: ['mem'] });
  assert.equal(compiled.ok, true, JSON.stringify(compiled.diagnostics));
  assert.ok(compiled.ir);
  const oracle = evaluateTypedIr(compiled.ir!);
  assert.equal(oracle.trap, 'OK');
  assert.equal(oracle.returnValue, 27);

  const harness = [
    '#include <stdio.h>',
    'int main(void) {',
    '  MungilC99Context ctx;',
    '  int32_t status = mungil_c99_run(&ctx, 8u, 512u);',
    '  printf("%d,%d,%d\\n", status, ctx.return_value, ctx.memory[2]);',
    '  return status == MUNGIL_C99_TRAP_OK ? 0 : 1;',
    '}',
  ].join('\n');
  const directory = mkdtempSync(join(tmpdir(), 'mungil-c99-q8geom-'));
  try {
    const cPath = join(directory, 'generated.c');
    const exePath = join(directory, 'generated');
    writeFileSync(cPath, compiled.cSource + '\n' + harness, 'utf8');
    const build = spawnSync(compiler, [
      '-std=c99', '-O2', '-Wall', '-Wextra', '-Werror', '-Wno-unused-function',
      cPath, '-o', exePath,
    ], { encoding: 'utf8' });
    assert.equal(build.status, 0, build.stderr || build.stdout);
    const run = spawnSync(exePath, [], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr || run.stdout);
    assert.deepEqual(run.stdout.trim().split(',').map(Number), [0, oracle.returnValue, 27]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('C99 backend matches Typed IR for dot3q and dist3sq_q Q8 intrinsics', (t) => {
  const compiler = process.env.CC || 'cc';
  const probe = spawnSync(compiler, ['--version'], { encoding: 'utf8' });
  if (probe.error) {
    t.skip('A C99 compiler is not available in this environment.');
    return;
  }
  const source = [
    'module conformance.c99.q8geom3',
    'capability mem',
    'fn vector_metrics(ax: q8, ay: q8, az: q8, bx: q8, by: q8, bz: q8) -> i32 {',
    '  let dot: q8 = dot3q(ax, ay, az, bx, by, bz)',
    '  let dx: q8 = bx - ax',
    '  let dy: q8 = by - ay',
    '  let dz: q8 = bz - az',
    '  let length2: q8 = dist3sq_q(dx, dy, dz)',
    '  return from_q8(dot + length2)',
    '}',
    'fn main() -> i32 {',
    '  let dynamic: i32 = vector_metrics(1.5q, -2.0q, 0.5q, 4.5q, 2.0q, -1.5q)',
    '  let folded_dot: q8 = dot3q(3.0q, 4.0q, 12.0q, 2.0q, -1.0q, 0.5q)',
    '  let folded_length: q8 = dist3sq_q(3.0q, 4.0q, 12.0q)',
    '  let folded: i32 = from_q8(folded_dot + folded_length)',
    '  let out: i32 = dynamic + folded',
    '  mem_store(0, out)',
    '  mem_store(1, dynamic)',
    '  mem_store(2, folded)',
    '  return out',
    '}',
  ].join('\n');
  const compiled = compileMungilToC99(source, { allowedCapabilities: ['mem'] });
  assert.equal(compiled.ok, true, JSON.stringify(compiled.diagnostics));
  assert.ok(compiled.ir);
  const oracle = evaluateTypedIr(compiled.ir!);
  assert.equal(oracle.trap, 'OK');
  assert.equal(oracle.returnValue, 208);
  assert.deepEqual(oracle.memoryNonZero, [
    { slot: 0, value: 208 },
    { slot: 1, value: 31 },
    { slot: 2, value: 177 },
  ]);

  const harness = [
    '#include <stdio.h>',
    'int main(void) {',
    '  MungilC99Context ctx;',
    '  int32_t status = mungil_c99_run(&ctx, 8u, 512u);',
    '  printf("%d,%d,%d,%d,%d\\n", status, ctx.return_value, ctx.memory[0], ctx.memory[1], ctx.memory[2]);',
    '  return status == MUNGIL_C99_TRAP_OK ? 0 : 1;',
    '}',
  ].join('\n');
  const directory = mkdtempSync(join(tmpdir(), 'mungil-c99-q8geom3-'));
  try {
    const cPath = join(directory, 'generated.c');
    const exePath = join(directory, 'generated');
    writeFileSync(cPath, compiled.cSource + '\n' + harness, 'utf8');
    const build = spawnSync(compiler, [
      '-std=c99', '-O2', '-Wall', '-Wextra', '-Werror', '-Wno-unused-function',
      cPath, '-o', exePath,
    ], { encoding: 'utf8' });
    assert.equal(build.status, 0, build.stderr || build.stdout);
    const run = spawnSync(exePath, [], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr || run.stdout);
    assert.deepEqual(run.stdout.trim().split(',').map(Number), [0, 208, 208, 31, 177]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('compileMungilProjectToC99 links multi-module projects and matches Typed IR oracle', (t) => {
  const compiler = process.env.CC || 'cc';
  const probe = spawnSync(compiler, ['--version'], { encoding: 'utf8' });

  const projectResult = compileMungilProjectToC99(
    [
      {
        moduleName: 'lib.math',
        source: [
          'module lib.math',
          'fn bounded_step(x: i32, lo: i32, hi: i32) -> i32 { return clamp(abs(x), lo, hi) }',
        ].join('\n'),
      },
      {
        moduleName: 'game.entry',
        source: [
          'module game.entry',
          'capability emit',
          'import lib.math',
          'fn main() -> i32 {',
          '  let v: i32 = bounded_step(-75, 10, 60)',
          '  emit(v)',
          '  return v + sign(-42)',
          '}',
        ].join('\n'),
      },
    ],
    'game.entry',
    { allowedImports: ['lib.math'], allowedCapabilities: ['emit'] }
  );

  assert.equal(projectResult.ok, true, JSON.stringify(projectResult.diagnostics));
  assert.deepEqual(projectResult.resolvedModules, ['lib.math', 'game.entry']);
  assert.ok(projectResult.ir);

  const oracle = evaluateTypedIr(projectResult.ir!, { allowedCapabilities: ['emit'] });
  assert.equal(oracle.trap, 'OK');
  assert.equal(oracle.returnValue, 59);
  assert.deepEqual(oracle.log, ['EMIT=60']);

  if (probe.error) {
    t.skip('A C99 compiler is not available to execute generated project binary.');
    return;
  }

  const harness = [
    '#include <stdio.h>',
    'int main(void) {',
    '  MungilC99Context ctx;',
    '  int32_t status = mungil_c99_run(&ctx, 1u, 512u);',
    '  printf("%d,%d,%u,%d\\n", status, ctx.return_value, ctx.emitted_count, ctx.emitted_values[0]);',
    '  return status == MUNGIL_C99_TRAP_OK ? 0 : 1;',
    '}',
  ].join('\n');
  const directory = mkdtempSync(join(tmpdir(), 'mungil-c99-proj-'));
  try {
    const cPath = join(directory, 'project.c');
    const exePath = join(directory, 'project');
    writeFileSync(cPath, projectResult.cSource + '\n' + harness, 'utf8');
    const build = spawnSync(compiler, [
      '-std=c99', '-O2', '-Wall', '-Wextra', '-Werror', '-Wno-unused-function',
      cPath, '-o', exePath,
    ], { encoding: 'utf8' });
    assert.equal(build.status, 0, build.stderr || build.stdout);
    const run = spawnSync(exePath, [], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr || run.stdout);
    assert.deepEqual(run.stdout.trim().split(',').map(Number), [0, oracle.returnValue, 1, 60]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('cross-target parity across Typed IR, MBIN2 VM, WAT/WASM, and C99 for edge i32 values & math intrinsics', async (t) => {
  // 1) Subset supported by ALL 4 targets (Typed IR, MBIN2 VM, WAT/WASM, C99): sign + i32 edge values + Q8 ops
  const mbin2ParitySrc = [
    'module conformance.parity_all',
    'capability emit, mem',
    'fn main() -> void {',
    '  let min_val: i32 = -2147483647 - 1',
    '  let max_val: i32 = 2147483647',
    '  let s_min: i32 = sign(min_val)',
    '  let s_neg: i32 = sign(-1)',
    '  let s_zero: i32 = sign(0)',
    '  let s_one: i32 = sign(1)',
    '  let s_max: i32 = sign(max_val)',
    '  let d: q8 = dot2q(1.5q, -2.0q, 4.0q, 2.0q)',
    '  let l: q8 = dist2sq_q(3.0q, 4.0q)',
    '  let combined: i32 = s_min + s_neg + s_zero + s_one + s_max + from_q8(d + l)',
    '  mem_store(0, s_min)',
    '  mem_store(1, s_max)',
    '  mem_store(2, combined)',
    '  emit(combined)',
    '}',
  ].join('\n');

  const compiledSrc = compileMungilSource(mbin2ParitySrc, { optimize: true, allowedCapabilities: ['emit', 'mem'] });
  assert.equal(compiledSrc.ok, true, JSON.stringify(compiledSrc.diagnostics));
  assert.ok(compiledSrc.ir);
  assert.ok(compiledSrc.assembly);

  const irRes = evaluateTypedIr(compiledSrc.ir!, { allowedCapabilities: ['emit', 'mem'] });
  assert.equal(irRes.trap, 'OK');

  const vmRes = runRegisterVm(compiledSrc.assembly!.instructions, 512);
  assert.equal(vmRes.trap, 'OK');
  assert.deepEqual(
    vmRes.log.map((line) => line.replace(/^EMIT R\d+=/, 'EMIT=')),
    irRes.log
  );
  assert.deepEqual(vmRes.memoryNonZero, irRes.memoryNonZero);

  const watRes = compileMungilToWat(mbin2ParitySrc, { optimize: true, allowedCapabilities: ['emit', 'mem'] });
  assert.equal(watRes.ok, true);
  const wabt = await wabtFactory();
  const parsedWat = wabt.parseWat('parity.wat', watRes.watSource);
  try {
    parsedWat.resolveNames();
    parsedWat.validate();
    const bin = parsedWat.toBinary({ log: false, canonicalize_lebs: true, relocatable: false, write_debug_names: false });
    const wasmBytes = new Uint8Array(bin.buffer.byteLength);
    wasmBytes.set(bin.buffer);
    const wasmRes = await executeMungilWasmBytes(wasmBytes, { maxSteps: 512, allowedCapabilities: ['emit', 'mem'] });
    assert.equal(wasmRes.trap, 'OK');
    assert.deepEqual(wasmRes.log, irRes.log);
    assert.deepEqual(wasmRes.memoryNonZero, irRes.memoryNonZero);
  } finally {
    parsedWat.destroy();
  }

  // 2) Full scalar math intrinsics (abs, min, max, clamp, INT32_MIN negation wrap) across Typed IR, WAT/WASM, and C99
  const scalarEdgeSrc = [
    'module conformance.parity_edges',
    'capability emit',
    'fn main() -> i32 {',
    '  let min_val: i32 = -2147483647 - 1',
    '  let max_val: i32 = 2147483647',
    '  let wrapped_abs: i32 = abs(min_val)',
    '  let a: i32 = min(-50, 12)',
    '  let b: i32 = max(-50, 12)',
    '  let a_rev: i32 = min(12, -50)',
    '  let b_rev: i32 = max(12, -50)',
    '  let c: i32 = clamp(999, -10, 42)',
    '  let d: i32 = clamp(-999, -10, 42)',
    '  let c_rev: i32 = clamp(999, 42, -10)',
    '  let d_rev: i32 = clamp(-999, 42, -10)',
    '  let e: i32 = sign(min_val) + sign(max_val)',
    '  let sum: i32 = a + b + a_rev + b_rev + c + d + c_rev + d_rev + e + abs(-17)',
    '  emit(sum)',
    '  emit(wrapped_abs)',
    '  return sum',
    '}',
  ].join('\n');

  const edgeC99 = compileMungilToC99(scalarEdgeSrc, { optimize: true, allowedCapabilities: ['emit'] });
  assert.equal(edgeC99.ok, true, JSON.stringify(edgeC99.diagnostics));
  const edgeIr = evaluateTypedIr(edgeC99.ir!, { allowedCapabilities: ['emit'] });
  assert.equal(edgeIr.trap, 'OK');
  assert.equal(edgeIr.returnValue, 5);
  assert.deepEqual(edgeIr.log, ['EMIT=5', 'EMIT=-2147483648']);

  // Run the same scalar edge cases as small MBIN2 programs. Keeping each case
  // isolated respects the verifier's hard 512-instruction artifact ceiling while
  // still checking both optimization modes against the Typed IR oracle.
  const mbin2ScalarCases = [
    { expression: 'min(-50, 12)', expected: -50 },
    { expression: 'max(-50, 12)', expected: 12 },
    { expression: 'min(12, -50)', expected: -50 },
    { expression: 'max(12, -50)', expected: 12 },
    { expression: 'clamp(999, -10, 42)', expected: 42 },
    { expression: 'clamp(-999, -10, 42)', expected: -10 },
    { expression: 'clamp(999, 42, -10)', expected: 42 },
    { expression: 'clamp(-999, 42, -10)', expected: -10 },
    { expression: 'abs(-2147483647 - 1)', expected: -2147483648 },
    { expression: 'abs(-17)', expected: 17 },
  ] as const;
  for (const item of mbin2ScalarCases) {
    const source = [
      'module conformance.mbin2.scalar_case',
      'capability emit',
      'fn main() -> i32 {',
      '  let value: i32 = ' + item.expression,
      '  emit(value)',
      '  return value',
      '}',
    ].join('\n');
    for (const optimize of [false, true] as const) {
      const compiled = compileMungilSource(source, { optimize, allowedCapabilities: ['emit'] });
      assert.equal(compiled.ok, true, JSON.stringify(compiled.diagnostics));
      assert.ok(compiled.ir && compiled.assembly);
      const oracle = evaluateTypedIr(compiled.ir!, { allowedCapabilities: ['emit'] });
      assert.equal(oracle.trap, 'OK');
      assert.equal(oracle.returnValue, item.expected);
      assert.deepEqual(oracle.log, ['EMIT=' + item.expected]);
      const vm = runRegisterVm(compiled.assembly!.instructions, 512);
      assert.equal(vm.trap, 'OK');
      assert.deepEqual(vm.log.map((line) => line.replace(/^EMIT R\d+=/, 'EMIT=')), oracle.log);
    }
  }

  const edgeWat = compileMungilToWat(scalarEdgeSrc, { optimize: true, allowedCapabilities: ['emit'] });
  assert.equal(edgeWat.ok, true);
  const parsedEdgeWat = wabt.parseWat('edge.wat', edgeWat.watSource);
  try {
    parsedEdgeWat.resolveNames();
    parsedEdgeWat.validate();
    const bin = parsedEdgeWat.toBinary({ log: false, canonicalize_lebs: true, relocatable: false, write_debug_names: false });
    const wasmBytes = new Uint8Array(bin.buffer.byteLength);
    wasmBytes.set(bin.buffer);
    const edgeWasm = await executeMungilWasmBytes(wasmBytes, { maxSteps: 512, allowedCapabilities: ['emit'] });
    assert.equal(edgeWasm.trap, 'OK');
    assert.equal(edgeWasm.returnValue, edgeIr.returnValue);
    assert.deepEqual(edgeWasm.log, edgeIr.log);
  } finally {
    parsedEdgeWat.destroy();
  }

  const compiler = process.env.CC || 'cc';
  const probe = spawnSync(compiler, ['--version'], { encoding: 'utf8' });
  if (probe.error) {
    t.skip('A C99 compiler is not available in this environment.');
    return;
  }

  const harness = [
    '#include <stdio.h>',
    'int main(void) {',
    '  MungilC99Context ctx;',
    '  int32_t status = mungil_c99_run(&ctx, 1u, 512u);',
    '  printf("%d,%d,%d,%d\\n", status, ctx.return_value, ctx.emitted_values[0], ctx.emitted_values[1]);',
    '  return status == MUNGIL_C99_TRAP_OK ? 0 : 1;',
    '}',
  ].join('\n');
  const directory = mkdtempSync(join(tmpdir(), 'mungil-c99-parity-'));
  try {
    const cPath = join(directory, 'parity.c');
    const exePath = join(directory, 'parity');
    writeFileSync(cPath, edgeC99.cSource + '\n' + harness, 'utf8');
    const build = spawnSync(compiler, [
      '-std=c99', '-O2', '-Wall', '-Wextra', '-Werror', '-Wno-unused-function',
      cPath, '-o', exePath,
    ], { encoding: 'utf8' });
    assert.equal(build.status, 0, build.stderr || build.stdout);
    const run = spawnSync(exePath, [], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr || run.stdout);
    const [status, ret, emit0, emit1] = run.stdout.trim().split(',').map(Number);
    assert.equal(status, 0);
    assert.equal(ret, edgeIr.returnValue);
    assert.equal(`EMIT=${emit0}`, edgeIr.log[0]);
    assert.equal(`EMIT=${emit1}`, edgeIr.log[1]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

