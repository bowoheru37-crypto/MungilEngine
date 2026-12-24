import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { convertObjToGlb, exportObjectToObjAscii, exportObjectToStlBinary, MUNGIL_MESH_EXPORT_LIMITS } from '../engine/objToGlb';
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
  ].join('\n');
  const mtl = [
    'newmtl Guard',
    'Kd NaN Infinity -1',
    'd NaN',
  ].join('\n');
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

test('exports transformed world-space scene geometry to bounded OBJ and binary STL', () => {
  const root = new THREE.Group();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0,
    1, 0, 0,
    0, 1, 0,
  ], 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  mesh.name = 'Hero Body';
  mesh.position.set(2, 3, 4);
  root.add(mesh);

  const obj = exportObjectToObjAscii(root, 'Hero Scene');
  assert.match(obj, /^# Hero_Scene — MungilEngine OBJ Export/m);
  assert.match(obj, /^o Hero_Body$/m);
  assert.match(obj, /^v 2\\.000000 3\\.000000 4\\.000000$/m);
  assert.match(obj, /^vn 0\\.000000 0\\.000000 1\\.000000$/m);
  assert.match(obj, /^f 1\\/\\/1 2\\/\\/1 3\\/\\/1$/m);

  const stl = exportObjectToStlBinary(root);
  assert.equal(stl.byteLength, 84 + 50);
  const view = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
  assert.equal(view.getUint32(80, true), 1);
  assert.equal(view.getFloat32(92, true), 1);
  assert.equal(view.getFloat32(96, true), 2);
  assert.equal(view.getFloat32(100, true), 3);
  assert.equal(view.getFloat32(104, true), 4);
  geometry.dispose();
  mesh.material.dispose();
});

test('OBJ and STL export reject non-finite geometry and degenerate triangles', () => {
  const root = new THREE.Group();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0,
    Number.NaN, 0, 0,
    0, 1, 0,
  ], 3));
  root.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()));
  assert.throws(() => exportObjectToObjAscii(root), /MESH_EXPORT_VERTEX_NON_FINITE/);
  assert.throws(() => exportObjectToStlBinary(root), /MESH_EXPORT_VERTEX_NON_FINITE/);
  geometry.dispose();

  const flatRoot = new THREE.Group();
  const flatGeometry = new THREE.BufferGeometry();
  flatGeometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0,
    1, 0, 0,
    2, 0, 0,
  ], 3));
  flatRoot.add(new THREE.Mesh(flatGeometry, new THREE.MeshBasicMaterial()));
  assert.throws(() => exportObjectToObjAscii(flatRoot), /MESH_EXPORT_DEGENERATE_TRIANGLE/);
  assert.throws(() => exportObjectToStlBinary(flatRoot), /MESH_EXPORT_DEGENERATE_TRIANGLE/);
  flatGeometry.dispose();
});

test('mesh export limits are explicit and invalid empty roots fail closed', () => {
  assert.equal(MUNGIL_MESH_EXPORT_LIMITS.maxVertices, 250_000);
  assert.equal(MUNGIL_MESH_EXPORT_LIMITS.maxTriangles, 200_000);
  assert.equal(MUNGIL_MESH_EXPORT_LIMITS.maxObjChars, 16 * 1024 * 1024);
  assert.throws(() => exportObjectToObjAscii(new THREE.Group()), /MESH_EXPORT_GEOMETRY_MISSING/);
  assert.throws(() => exportObjectToStlBinary(new THREE.Group()), /MESH_EXPORT_GEOMETRY_MISSING/);
});
