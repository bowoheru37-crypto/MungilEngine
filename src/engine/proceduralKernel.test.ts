import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeBinaryProgramMBIN2, verifyAssemblyBytecode } from './bytecode.ts';
import { buildMungilProceduralKernel } from './proceduralKernel.ts';

test('Mungil procedural kernel compiles to verified MBIN2 and WAT with deterministic 3D output', () => {
  const first = buildMungilProceduralKernel({ seed: 12345, variationIndex: 2 });
  const replay = buildMungilProceduralKernel({ seed: 12345, variationIndex: 2 });
  assert.equal(first.parityVerified, true);
  assert.equal(first.checksum, replay.checksum);
  assert.deepEqual(first.points, replay.points);
  assert.equal(first.points.length, 8);
  assert.equal(first.mbin2.length > 11, true);
  assert.match(first.watSource, /mungil[.]v1/);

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
  assert.throws(() => buildMungilProceduralKernel({ seed: 1, variationIndex: 0, pointCount: 17 }), /KERNEL_POINT_COUNT_OUT_OF_RANGE/);
  assert.throws(() => buildMungilProceduralKernel({ seed: 1, variationIndex: 0, radius: 0 }), /KERNEL_RADIUS_OUT_OF_RANGE/);
});
