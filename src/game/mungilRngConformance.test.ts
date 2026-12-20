import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import wabtFactory from 'wabt';
import { compileMungilToC99 } from '../engine/mungilC99Backend';
import { compileMungilToWat, evaluateTypedIr, mungilRngNext, verifyTypedIr } from '../engine/mungilLang';
import { executeMungilWasmBytes } from '../engine/mungilWatBackend';

const source = [
  'module conformance.rng',
  'fn main() -> i32 {',
  '  let a: i32 = rng_next(0)',
  '  let b: i32 = rng_next(a)',
  '  return b',
  '}',
].join('\n');

const EXPECTED = -1847587815;

test('Mungil xorshift32 seed contract is stable, zero-safe and bit-exact', () => {
  assert.equal(mungilRngNext(0), 1085196063);
  assert.equal(mungilRngNext(1), 270369);
  assert.equal(mungilRngNext(123456789), -1579999415);
  assert.equal(mungilRngNext(-1), 253983);
  assert.equal(mungilRngNext(mungilRngNext(0)), EXPECTED);
  assert.equal(mungilRngNext(0), mungilRngNext(0));
});

test('seeded RNG produces identical Typed IR, WebAssembly and C99 results', async (t) => {
  const wat = compileMungilToWat(source);
  assert.equal(wat.ok, true, JSON.stringify(wat.diagnostics));
  assert.ok(wat.ir);
  const oracle = evaluateTypedIr(wat.ir!);
  assert.equal(oracle.halted, true);
  assert.equal(oracle.returnValue, EXPECTED);
  const malformed = structuredClone(wat.ir!);
  const rng = malformed.functions[0]!.instrs.find((instruction) => instruction.op === 'intrinsic' && instruction.name === 'rng_next');
  assert.ok(rng && rng.op === 'intrinsic');
  rng.args = [];
  const rejected = verifyTypedIr(malformed);
  assert.equal(rejected.valid, false);
  assert.ok(rejected.errors.some((error) => error.includes('rng_next')));

  const wabt = await wabtFactory();
  const parsed = wabt.parseWat('mungil-rng.wat', wat.watSource);
  const binary = parsed.toBinary({}).buffer;
  parsed.destroy();
  const wasmResult = await executeMungilWasmBytes(binary, { maxSteps: 128 });
  assert.equal(wasmResult.halted, true);
  assert.equal(wasmResult.returnValue, EXPECTED);

  const c = compileMungilToC99(source);
  assert.equal(c.ok, true, JSON.stringify(c.diagnostics));
  const compiler = process.env.CC || 'cc';
  const probe = spawnSync(compiler, ['--version'], { encoding: 'utf8' });
  if (probe.error) {
    t.skip('A C99 compiler is not available in this environment.');
    return;
  }
  const directory = mkdtempSync(join(tmpdir(), 'mungil-rng-c99-'));
  try {
    const cPath = join(directory, 'rng.c');
    const exePath = join(directory, 'rng');
    writeFileSync(cPath, c.cSource + '\nint main(void) { MungilC99Context ctx; int32_t status = mungil_c99_run(&ctx, 0u, 128u); return status == 0 && ctx.return_value == (int32_t)0x91e00c19u ? 0 : 1; }', 'utf8');
    const build = spawnSync(compiler, ['-std=c99', '-O2', '-Wall', '-Wextra', '-Werror', '-Wno-unused-function', cPath, '-o', exePath], { encoding: 'utf8' });
    assert.equal(build.status, 0, build.stderr || build.stdout);
    const run = spawnSync(exePath, [], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr || run.stdout);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
