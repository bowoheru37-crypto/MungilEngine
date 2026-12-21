import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compileAssembly, decodeBinaryProgramMBIN2, verifyAssemblyBytecode } from './bytecode.ts';
import { buildMungilProceduralKernel, buildProceduralControlSurface } from './proceduralKernel.ts';
import { executeMungilWasmBytes } from './mungilWatBackend.ts';


test('verified procedural control points produce a bounded, deterministic triangle-fan surface', () => {
  const artifact = buildMungilProceduralKernel({ seed: 2468, variationIndex: 4, pointCount: 10 });
  const replay = buildMungilProceduralKernel({ seed: 2468, variationIndex: 4, pointCount: 10 });
  assert.deepEqual(artifact.surface, replay.surface);
  assert.equal(artifact.surface.vertices.length, 11);
  assert.equal(artifact.surface.indices.length, 30);
  assert.equal(artifact.surface.triangleCount, 10);
  assert.equal(artifact.surface.normals.length, artifact.surface.vertices.length);
  assert.deepEqual(artifact.surface.normals[0], { x: 0, y: 1, z: 0 });
  assert.ok(artifact.surface.indices.every((index) =>
    Number.isInteger(index) && index >= 0 && index < artifact.surface.vertices.length
  ));
});


test('procedural surface triangles have nonzero +Y winding for every supported ring size', () => {
  // Exercise the surface builder's full 3–16 point contract independently of
  // the Mungil C99 backend's smaller per-function register-frame budget.
  for (let pointCount = 3; pointCount <= 16; pointCount += 1) {
    for (const seed of [0, 1, 17, 0x7fffffff]) {
      const phase = ((seed >>> 0) % 64) / 64 * Math.PI * 2;
      const ring = Array.from({ length: pointCount }, (_, index) => {
        const angle = phase + (index * Math.PI * 2) / pointCount;
        return {
          x: Math.round(Math.sin(angle) * 10_000),
          y: 0,
          z: Math.round(Math.cos(angle) * 10_000),
        };
      });
      const { vertices, indices, triangleCount } = buildProceduralControlSurface(ring);
      assert.equal(triangleCount, pointCount);
      for (let offset = 0; offset < indices.length; offset += 3) {
        const a = vertices[indices[offset]!]!;
        const b = vertices[indices[offset + 1]!]!;
        const c = vertices[indices[offset + 2]!]!;
        const abX = b.x - a.x;
        const abZ = b.z - a.z;
        const acX = c.x - a.x;
        const acZ = c.z - a.z;
        const twiceArea = abZ * acX - abX * acZ;
        assert.ok(Number.isSafeInteger(twiceArea) && twiceArea > 0,
          `expected non-degenerate +Y triangle for seed=${seed}, points=${pointCount}`);
      }
    }
  }
});

test('procedural surface builder rejects duplicate, non-integer and undersized control rings', async () => {
  const { buildProceduralControlSurface } = await import('./proceduralKernel.ts');
  assert.throws(() => buildProceduralControlSurface([]), /POINT_COUNT_OUT_OF_RANGE/);
  assert.throws(() => buildProceduralControlSurface([
    { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 1 },
  ]), /DUPLICATE_POINT/);
  assert.throws(() => buildProceduralControlSurface([
    { x: 0.5, y: 0, z: 0 }, { x: 1, y: 0, z: 1 }, { x: 2, y: 0, z: 0 },
  ]), /FINITE_INTEGER/);
  assert.doesNotThrow(() => buildProceduralControlSurface([
    { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 3 }, { x: 3, y: 0, z: 0 },
  ]));
});


test('procedural surface rejects non-coplanar, concave, reversed and collinear rings', async () => {
  const { buildProceduralControlSurface } = await import('./proceduralKernel.ts');
  assert.throws(() => buildProceduralControlSurface([
    { x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 4 }, { x: 4, y: 0, z: 0 },
  ]), /NOT_COPLANAR/);
  assert.throws(() => buildProceduralControlSurface([
    { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 4 }, { x: 2, y: 0, z: 2 },
    { x: 4, y: 0, z: 4 }, { x: 4, y: 0, z: 0 },
  ]), /STRICTLY_CONVEX/);
  assert.throws(() => buildProceduralControlSurface([
    { x: 0, y: 0, z: 0 }, { x: 4, y: 0, z: 0 },
    { x: 4, y: 0, z: 4 }, { x: 0, y: 0, z: 4 },
  ]), /STRICTLY_CONVEX/);
  assert.throws(() => buildProceduralControlSurface([
    { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 2 }, { x: 0, y: 0, z: 4 },
  ]), /STRICTLY_CONVEX/);
});

test('procedural surface rejects coordinates outside the safe geometry budget', async () => {
  const { buildProceduralControlSurface } = await import('./proceduralKernel.ts');
  assert.throws(() => buildProceduralControlSurface([
    { x: 1_000_001, y: 0, z: 0 }, { x: 0, y: 0, z: 4 }, { x: 4, y: 0, z: 0 },
  ]), /COORDINATE_OUT_OF_RANGE/);
});

test('Mungil procedural kernel compiles to verified MBIN2 and WAT with deterministic 3D output', () => {
  const first = buildMungilProceduralKernel({ seed: 12345, variationIndex: 2 });
  const replay = buildMungilProceduralKernel({ seed: 12345, variationIndex: 2 });
  assert.equal(first.parityVerified, true);
  assert.ok(first.source.includes('\n'));
  assert.ok(!first.source.includes('\\n'));
  assert.equal(first.checksum, replay.checksum);
  assert.deepEqual(first.points, replay.points);
  assert.equal(first.points.length, 3, 'default kernel size must fit the bounded C99 target');
  assert.equal(first.mbin2.length > 11, true);
  assert.match(first.watSource, /mungil[.]v1/);
  assert.match(first.assemblySource, /SPAWN3D/);
  assert.match(first.c99Source, /Generated by MungilLang C99 backend v1/);
  assert.equal(first.irVersion, 'mungil-ir-v1');
  assert.equal(first.wasmHostAbiVersion, 1);
  const asmReplay = compileAssembly(first.assemblySource);
  assert.deepEqual(asmReplay.errors, []);

  const decoded = decodeBinaryProgramMBIN2(first.mbin2);
  assert.equal(decoded.ok, true);
  assert.equal(verifyAssemblyBytecode(decoded.instructions).valid, true);
  assert.equal(first.instructionCount, decoded.instructions.length);
  assert.ok(first.gasUsed > 0);
  assert.ok(first.points.every((point) =>
    Number.isSafeInteger(point.x) && Number.isSafeInteger(point.y) && Number.isSafeInteger(point.z)
  ));
});

test('Mungil procedural kernel variation changes the control ring without breaking replay', () => {
  const a = buildMungilProceduralKernel({ seed: 77, variationIndex: 0 });
  const b = buildMungilProceduralKernel({ seed: 77, variationIndex: 1 });
  assert.notDeepEqual(a.points, b.points);
  assert.equal(a.points.length, b.points.length);
});

test('Mungil procedural kernel rejects invalid resource limits before compiling', () => {
  assert.throws(() => buildMungilProceduralKernel({ seed: 1, variationIndex: -1 }), /KERNEL_VARIATION_INDEX_OUT_OF_RANGE/);
  assert.doesNotThrow(() => buildMungilProceduralKernel({ seed: 1, variationIndex: 0xffffffff }));
  assert.throws(() => buildMungilProceduralKernel({ seed: 1, variationIndex: 0x1_0000_0000 }), /KERNEL_VARIATION_INDEX_OUT_OF_RANGE/);
  assert.throws(() => buildMungilProceduralKernel({ seed: 1, variationIndex: 0, pointCount: 17 }), /KERNEL_POINT_COUNT_OUT_OF_RANGE/);
  assert.throws(() => buildMungilProceduralKernel({ seed: 1, variationIndex: 0, radius: 0 }), /KERNEL_RADIUS_OUT_OF_RANGE/);
});

test('Mungil procedural WAT assembles to valid WASM and matches MBIN2 control points', async () => {
  const artifact = buildMungilProceduralKernel({ seed: 2468, variationIndex: 4, pointCount: 10 });
  const { default: wabtFactory } = await import('wabt');
  const wabt = await wabtFactory();
  const parsed = wabt.parseWat('mungil-procedural-kernel.wat', artifact.watSource);
  try {
    parsed.resolveNames();
    parsed.validate();
    const binary = parsed.toBinary({
      log: false,
      canonicalize_lebs: true,
      relocatable: false,
      write_debug_names: false,
    });
    const bytes = new Uint8Array(binary.buffer.byteLength);
    bytes.set(binary.buffer);
    assert.equal(WebAssembly.validate(bytes), true);
    const wasm = await executeMungilWasmBytes(bytes, {
      maxSteps: 512,
      allowedCapabilities: ['spawn3d', 'emit'],
    });
    assert.equal(wasm.halted, true);
    assert.equal(wasm.trap, 'OK');
    assert.deepEqual(wasm.spawned3d, artifact.points);
  } finally {
    parsed.destroy();
  }
});


test('Mungil procedural C99 backend compiles and executes with exact MBIN2 control-point parity', (t) => {
  const compiler = process.env.CC || 'cc';
  const probe = spawnSync(compiler, ['--version'], { encoding: 'utf8' });
  if (probe.error) {
    t.skip('A C99 compiler is not available in this environment.');
    return;
  }

  const artifact = buildMungilProceduralKernel({
    seed: 13579,
    variationIndex: 6,
    radius: 11,
  });
  assert.equal(artifact.points.length, 3, 'default kernel size must fit the bounded C99 target');
  const harness = [
    '#include <stdio.h>',
    'int main(void) {',
    '  MungilC99Context ctx;',
    '  int32_t status = mungil_c99_run(&ctx, 3u, 512u);',
    '  printf("%d,%u", status, ctx.spawned3d_count);',
    '  for (uint32_t i = 0u; i < ctx.spawned3d_count; i++) {',
    '    printf(",%d,%d,%d", ctx.spawned3d[i][0], ctx.spawned3d[i][1], ctx.spawned3d[i][2]);',
    '  }',
    '  printf("\\n");',
    '  return status == MUNGIL_C99_TRAP_OK ? 0 : 1;',
    '}',
  ].join('\n');
  const directory = mkdtempSync(join(tmpdir(), 'mungil-procedural-c99-'));
  try {
    const cPath = join(directory, 'procedural-kernel.c');
    const exePath = join(directory, 'procedural-kernel');
    writeFileSync(cPath, artifact.c99Source + '\n' + harness, 'utf8');
    const build = spawnSync(compiler, [
      '-std=c99', '-O2', '-Wall', '-Wextra', '-Werror', '-Wno-unused-function',
      cPath, '-o', exePath,
    ], { encoding: 'utf8' });
    assert.equal(build.status, 0, build.stderr || build.stdout);

    const run = spawnSync(exePath, [], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr || run.stdout);
    const values = run.stdout.trim().split(',').map(Number);
    assert.equal(values[0], 0, 'C99 runtime must return MUNGIL_C99_TRAP_OK');
    assert.equal(values[1], artifact.points.length);
    const c99Points: Array<{ x: number; y: number; z: number }> = [];
    for (let index = 0; index < values[1]!; index += 1) {
      const offset = 2 + index * 3;
      c99Points.push({
        x: values[offset]!,
        y: values[offset + 1]!,
        z: values[offset + 2]!,
      });
    }
    assert.deepEqual(c99Points, artifact.points);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
