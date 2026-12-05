import test from 'node:test';
import assert from 'node:assert/strict';
import { convertObjToGlb } from '../engine/objToGlb';
import { preflightGltf } from '../engine/gltfPreflight';

const TRIANGLE_OBJ = `o Triangle
v 0 0 0
v 1 0 0
v 0 1 0
f 1 2 3
`;

test('converts a bounded static OBJ mesh into valid self-contained GLB 2.0', () => {
  const glb = convertObjToGlb(new TextEncoder().encode(TRIANGLE_OBJ), 'triangle.obj');
  assert.equal(new TextDecoder().decode(glb.subarray(0, 4)), 'glTF');
  assert.equal(new DataView(glb.buffer, glb.byteOffset, glb.byteLength).getUint32(4, true), 2);
  const report = preflightGltf(glb);
  assert.equal(report.ok, true);
  assert.equal(report.format, 'glb');
  assert.equal(report.stats.estimatedTriangles, 1);
});

test('rejects empty or malformed OBJ geometry', () => {
  assert.throws(() => convertObjToGlb(new TextEncoder().encode('v 0 0 0\n'), 'empty.obj'), /OBJ_GEOMETRY_MISSING/);
});

test('rejects OBJ input above bounded size', () => {
  assert.throws(() => convertObjToGlb(new Uint8Array(16 * 1024 * 1024 + 1), 'large.obj'), /OBJ_SIZE_OUT_OF_RANGE/);
});
