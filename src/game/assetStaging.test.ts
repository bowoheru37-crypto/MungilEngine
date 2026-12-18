import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyWorkshopAsset,
  resolveGltfWithCompanions,
  stageWorkshopAssetBatch,
} from '../engine/assetStaging.ts';
import { createZipArchive } from '../engine/zipArchive.ts';

const VALID_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

test('classifyWorkshopAsset separates supported, blocked executables, and unsupported 3D/DCC formats honestly', () => {
  const fbx = classifyWorkshopAsset('hero.fbx', new Uint8Array([1, 2, 3, 4]));
  assert.equal(fbx.status, 'unsupported');
  assert.match(fbx.reason ?? '', /FBX/i);

  const blend = classifyWorkshopAsset('scene.blend', new Uint8Array([1, 2, 3, 4]));
  assert.equal(blend.status, 'unsupported');
  assert.match(blend.reason ?? '', /Blender/i);

  const script = classifyWorkshopAsset('payload.js', new TextEncoder().encode('alert(1)'));
  assert.equal(script.status, 'blocked');

  const png = classifyWorkshopAsset('sprite.png', VALID_PNG);
  assert.equal(png.status, 'supported');
  assert.equal(png.category, 'Image');

  const fakePng = classifyWorkshopAsset('corrupt.png', new TextEncoder().encode('not-a-png'));
  assert.equal(fakePng.status, 'unsupported');
  assert.match(fakePng.reason ?? '', /header bytes/i);
});

test('resolveGltfWithCompanions bundles external .bin buffer and texture image into self-contained glTF 2.0', () => {
  // 3 vertices (vec3 float32 = 36 bytes) + 3 indices (uint16 = 6 bytes) => 44 bytes aligned
  const binBytes = new Uint8Array(48); // extra trailing bytes beyond the glTF-declared range
  const view = new DataView(binBytes.buffer);
  // v0 = (0,0,0), v1 = (1,0,0), v2 = (0,1,0)
  view.setFloat32(12, 1, true);
  view.setFloat32(28, 1, true);
  view.setUint16(36, 0, true);
  view.setUint16(38, 1, true);
  view.setUint16(40, 2, true);

  const gltfDoc = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    buffers: [{ uri: 'mesh.bin', byteLength: 44 }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 36 },
      { buffer: 0, byteOffset: 36, byteLength: 6 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
    ],
    images: [{ uri: 'textures/albedo.png', mimeType: 'image/png' }],
  };

  const companions = new Map<string, Uint8Array>([
    ['props/mesh.bin', binBytes],
    ['props/textures/albedo.png', VALID_PNG],
  ]);

  const resolved = resolveGltfWithCompanions(
    'props/crate.gltf',
    new TextEncoder().encode(JSON.stringify(gltfDoc)),
    companions
  );
  assert.equal(resolved.ok, true, resolved.ok ? '' : resolved.error);
  if (!resolved.ok) return;
  assert.equal(resolved.preflight.ok, true);
  assert.equal(resolved.resolvedCompanions.length, 2);
  const bundledDocument = JSON.parse(new TextDecoder().decode(resolved.bundledBytes)) as {
    buffers: Array<{ uri: string; byteLength: number }>;
  };
  assert.equal(bundledDocument.buffers[0]?.byteLength, 44, 'declared glTF length must remain unchanged');
  const bundledBufferUri = bundledDocument.buffers[0]?.uri ?? '';
  const bundledBufferBytes = Uint8Array.from(atob(bundledBufferUri.split(',')[1] ?? ''), (char) => char.charCodeAt(0));
  assert.equal(bundledBufferBytes.byteLength, 44, 'trailing sidecar bytes must not be copied into the glTF resource');

  // Missing companion reports structured diagnostic cleanly
  const missing = resolveGltfWithCompanions(
    'props/crate.gltf',
    new TextEncoder().encode(JSON.stringify(gltfDoc)),
    new Map()
  );
  assert.equal(missing.ok, false);
  if (missing.ok) return;
  assert.equal(missing.missingDependencies.length, 2);
  assert.equal(missing.missingDependencies[0]!.missingUri, 'mesh.bin');
});


test('legacy glTF companion resolver does not treat KTX2 filename extension as full format support', () => {
  const document = {
    asset: { version: '2.0' },
    images: [{ uri: 'textures/albedo.ktx2' }],
  };
  const ktx2IdentifierOnly = new Uint8Array([
    0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);
  const result = resolveGltfWithCompanions(
    'props/crate.gltf',
    new TextEncoder().encode(JSON.stringify(document)),
    new Map([['props/textures/albedo.ktx2', ktx2IdentifierOnly]]),
  );
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.match(result.error, /Unsupported or corrupt glTF texture/i);
});

test('stageWorkshopAssetBatch enforces conflict policies, quota prechecks, ZIP expansion, and atomic rollback', async () => {
  const zipBytes = createZipArchive([
    { path: 'models/hero.obj', bytes: new TextEncoder().encode('mtllib hero.mtl\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n') },
    { path: 'models/hero.mtl', bytes: new TextEncoder().encode('newmtl Mat\nKd 0.2 0.7 0.9\n') },
    { path: 'bad/character.fbx', bytes: new Uint8Array([1, 2, 3]) },
    { path: 'bad/hack.js', bytes: new TextEncoder().encode('evil()') },
  ]);

  const existing = [{ path: 'models/hero.obj', size: 128 }];

  // keep_both renames conflicting hero.obj -> hero_1.obj
  const keepBoth = await stageWorkshopAssetBatch(
    [{ path: 'pack.zip', bytes: zipBytes, isZip: true }],
    existing,
    { conflictPolicy: 'keep_both' }
  );
  assert.equal(keepBoth.ok, true);
  assert.equal(keepBoth.blockedFiles.length, 1);
  assert.equal(keepBoth.unsupportedFiles.length, 1);
  assert.ok(keepBoth.stagedRecords.some((r) => r.path === 'models/hero_1.obj'));
  assert.ok(keepBoth.stagedRecords.some((r) => r.path === 'models/hero.mtl'));

  // skip omits existing hero.obj cleanly
  const skipped = await stageWorkshopAssetBatch(
    [{ path: 'pack.zip', bytes: zipBytes, isZip: true }],
    existing,
    { conflictPolicy: 'skip' }
  );
  assert.equal(skipped.skippedConflicts.includes('models/hero.obj'), true);
  assert.equal(skipped.stagedRecords.some((r) => r.path === 'models/hero.obj'), false);

  // quota limit fails cleanly before commit
  const quotaExceeded = await stageWorkshopAssetBatch(
    [{ path: 'sprite.png', bytes: VALID_PNG }],
    [{ path: 'big.glb', size: 256 }],
    { maxRegistryBytes: 260 }
  );
  assert.equal(quotaExceeded.ok, false);
  assert.equal(quotaExceeded.error, 'ASSET_REGISTRY_QUOTA_LIMIT');

  // rollback invokes rollbackFn when persistence throws
  let rolledBackCount = 0;
  const commitRes = await keepBoth.commit(
    async () => {
      throw new Error('IDB_WRITE_FAILURE');
    },
    async (records) => {
      rolledBackCount = records.length;
    }
  );
  assert.equal(commitRes.committed, 0);
  assert.equal(commitRes.rolledBack, true);
  assert.equal(rolledBackCount, 2);
});

test('staging rejects every member of a portable case-insensitive path collision', async () => {
  const first = new TextEncoder().encode('{"kind":"first"}');
  const second = new TextEncoder().encode('{"kind":"second"}');
  const result = await stageWorkshopAssetBatch([
    { path: 'Settings/player.json', bytes: first },
    { path: 'settings/PLAYER.JSON', bytes: second },
  ], []);

  assert.equal(result.ok, false);
  assert.equal(result.stagedRecords.length, 0);
  assert.deepEqual(
    result.unsupportedFiles.map((item) => item.path).sort(),
    ['Settings/player.json', 'settings/PLAYER.JSON'].sort(),
  );
  assert.ok(result.unsupportedFiles.every((item) => /path collision/i.test(item.reason)));
});

test('staging deduplicates byte-identical same-path entries and rejects malformed image payloads', async () => {
  const bytes = new TextEncoder().encode('{"kind":"same"}');
  const duplicate = await stageWorkshopAssetBatch([
    { path: 'settings/player.json', bytes },
    { path: 'settings/player.json', bytes: bytes.slice() },
  ], []);
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.stagedRecords.length, 1);

  const spoofed = classifyWorkshopAsset('textures/fake.png', new Uint8Array([1, 2, 3, 4]));
  assert.equal(spoofed.status, 'unsupported');
});


test('stageWorkshopAssetBatch stores resolved self-contained glTF bytes for the canonical preview path', async () => {
  const gltfDocument = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    buffers: [{ uri: 'mesh.bin', byteLength: 44 }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 36 },
      { buffer: 0, byteOffset: 36, byteLength: 6 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
    ],
  };
  const meshBytes = new Uint8Array(44);
  const staged = await stageWorkshopAssetBatch([
    { path: 'models/crate.gltf', bytes: new TextEncoder().encode(JSON.stringify(gltfDocument)) },
    { path: 'models/mesh.bin', bytes: meshBytes },
  ], []);

  assert.equal(staged.ok, true, staged.error);
  const model = staged.stagedRecords.find((record) => record.path === 'models/crate.gltf');
  assert.ok(model, 'the glTF document must remain in the staged batch');
  const previewDocument = JSON.parse(new TextDecoder().decode(model.bytes)) as {
    buffers: Array<{ uri: string; byteLength: number }>;
  };
  assert.match(previewDocument.buffers[0]?.uri ?? '', /^data:application\\/octet-stream;base64,/);
  assert.equal(previewDocument.buffers[0]?.byteLength, 44);
  assert.equal(model.size, model.bytes.byteLength);
  assert.equal(staged.projectedTotalBytes, staged.stagedRecords.reduce((total, record) => total + record.size, 0));
});
