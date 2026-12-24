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

test('bundles OBJ + MTL materials, UVs, and map_Kd PNG textures into self-contained GLB 2.0', () => {
  const obj = [
    'mtllib hero.mtl',
    'v 0 0 0',
    'v 1 0 0',
    'v 0 1 0',
    'v 1 1 0',
    'vt 0 0',
    'vt 1 0',
    'vt 0 1',
    'vt 1 1',
    'usemtl RedPaint',
    'f 1/1 2/2 3/3',
    'usemtl TexTrim',
    'f 2/2 4/4 3/3',
  ].join('\n');

  const mtl = [
    'newmtl RedPaint',
    'Kd 0.9 0.1 0.1',
    'Ns 120',
    'newmtl TexTrim',
    'Kd 0.85 0.85 0.85',
    'map_Kd albedo.png',
  ].join('\n');

  // Valid minimal PNG header + IHDR bytes
  const pngBytes = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  ]);

  const companions = new Map<string, Uint8Array>([
    ['models/hero.mtl', new TextEncoder().encode(mtl)],
    ['models/albedo.png', pngBytes],
  ]);

  const glb = convertObjToGlb(new TextEncoder().encode(obj), 'models/hero.obj', { companions });
  const report = preflightGltf(glb, { requireEmbeddedResources: true });
  assert.equal(report.ok, true, JSON.stringify(report.issues));
  assert.equal(report.format, 'glb');
  assert.equal(report.stats.estimatedTriangles, 2);
  assert.equal(report.stats.materials, 2);

  // Inspect JSON chunk to verify TEXCOORD_0 and embedded image/texture exist
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  const jsonLen = view.getUint32(12, true);
  const gltfJson = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLen))) as Record<string, unknown>;
  const meshes = gltfJson.meshes as Array<{ primitives: Array<{ attributes: Record<string, number> }> }>;
  assert.equal(meshes[0]!.primitives.length, 2);
  assert.ok('TEXCOORD_0' in meshes[0]!.primitives[0]!.attributes);
  assert.equal((gltfJson.images as unknown[]).length, 1);
  assert.equal((gltfJson.textures as unknown[]).length, 1);
});


test('reuses the canonical finite clamp for malformed MTL material channels', () => {
  const obj = [
    'mtllib material.mtl',
    'v 0 0 0',
    'v 1 0 0',
    'v 0 1 0',
    'usemtl Guard',
    'f 1 2 3',
  ].join('\\n');
  const mtl = [
    'newmtl Guard',
    'Kd NaN Infinity -1',
    'd NaN',
  ].join('\\n');
  const glb = convertObjToGlb(new TextEncoder().encode(obj), 'model.obj', {
    companions: new Map([['material.mtl', new TextEncoder().encode(mtl)]]),
  });
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  const jsonLength = view.getUint32(12, true);
  const document = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jsonLength))) as {
    materials: Array<{ pbrMetallicRoughness: { baseColorFactor: number[] } }>;
  };
  assert.deepEqual(document.materials[0]!.pbrMetallicRoughness.baseColorFactor, [0.85, 0.85, 0, 1]);
});
