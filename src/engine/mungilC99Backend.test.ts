import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkAndLowerAstToIr, evaluateTypedIr, parseMungilSource } from './mungilLang.ts';

function compileIr(source: string, capabilities: ('emit' | 'spawn3d' | 'roty' | 'mem')[] = []) {
  const parsed = parseMungilSource(source);
  assert.ok(parsed.ast, JSON.stringify(parsed.diagnostics));
  const checked = checkAndLowerAstToIr(parsed.ast!, { allowedCapabilities: capabilities });
  assert.ok(checked.ir, JSON.stringify(checked.diagnostics));
  return checked.ir!;
}
import { lowerTypedIrToC99 } from './mungilC99Backend.ts';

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

  const ir = compileIr(source, ['emit', 'spawn3d', 'roty', 'mem']);
  const lowered = lowerTypedIrToC99(ir, {
    allowedCapabilities: ['emit', 'spawn3d', 'roty', 'mem'],
  });
  assert.equal(lowered.ok, true, JSON.stringify(lowered.diagnostics));
  assert.equal(lowered.requiredCapabilities, 15);
  assert.match(lowered.cSource, /MUNGIL_C99_ABI_VERSION 1u/);
  assert.match(lowered.cSource, /MUNGIL_C99_TRAP_DIV_ZERO/);
  assert.match(lowered.cSource, /static const int16_t mungil_sin_q8/);

  const oracle = evaluateTypedIr(ir, {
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
  const ir = compileIr('fn main() -> void { let value: i32 = 1 }');
  const malformed = {
    ...ir,
    functions: [],
  };
  const lowered = lowerTypedIrToC99(malformed);
  assert.equal(lowered.ok, false);
  assert.equal(lowered.cSource, '');
  assert.ok(lowered.diagnostics.length > 0);
});

test('C99 backend preserves capability denial and deterministic gas limits', (t) => {
  const compiler = process.env.CC || 'cc';
  const probe = spawnSync(compiler, ['--version'], { encoding: 'utf8' });
  if (probe.error) {
    t.skip('A C99 compiler is not available in this environment.');
    return;
  }
  const ir = compileIr([
    'module conformance.c99.limits',
    'capability emit',
    'fn main() -> void {',
    '  loop { emit(7) }',
    '}',
  ].join('\n'), ['emit']);
  const lowered = lowerTypedIrToC99(ir, { allowedCapabilities: ['emit'] });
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
