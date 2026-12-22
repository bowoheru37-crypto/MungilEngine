import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyWorkshopAsset,
  resolveGltfWithCompanions,
  stageWorkshopAssetBatch,
} from '../engine/assetStaging.ts';
import { createZipArchive, ZIP_IMPORT_LIMITS } from '../engine/zipArchive.ts';
import { getWorkshopPortablePathKey, normalizeWorkshopFileName } from '../engine/assetIntake.ts';

const VALID_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
  0x00, 0x00, 0x00, 0x0b, 0x49, 0x44, 0x41, 0x54,
  0x78, 0x9c, 0x63, 0x60, 0x00, 0x02, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x7a, 0x5e, 0xab, 0x3f,
  0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44,
  0xae, 0x42, 0x60, 0x82,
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
  assert.match(fakePng.reason ?? '', /strict signature/i);
});

test('STL and PLY are reachable through strict Workshop intake and staging', async () => {
  const stl = new Uint8Array(134);
  const stlView = new DataView(stl.buffer);
  stlView.setUint32(80, 1, true);
  stlView.setFloat32(84, 0, true);
  stlView.setFloat32(88, 0, true);
  stlView.setFloat32(92, 1, true);
  stlView.setFloat32(96, 0, true);
  stlView.setFloat32(100, 0, true);
  stlView.setFloat32(104, 0, true);
  stlView.setFloat32(108, 1, true);
  stlView.setFloat32(112, 0, true);
  stlView.setFloat32(116, 0, true);
  stlView.setFloat32(120, 0, true);
  stlView.setFloat32(124, 1, true);
  stlView.setFloat32(128, 0, true);

  const ply = new TextEncoder().encode([
    'ply',
    'format ascii 1.0',
    'element vertex 3',
    'property float x',
    'property float y',
    'property float z',
    'element face 1',
    'property list uchar int vertex_indices',
    'end_header',
    '0 0 0',
    '1 0 0',
    '0 1 0',
    '3 0 1 2',
    '',
  ].join('\\n'));

  assert.equal(classifyWorkshopAsset('models/triangle.stl', stl).status, 'supported');
  assert.equal(classifyWorkshopAsset('models/triangle.ply', ply).status, 'supported');
  assert.equal(classifyWorkshopAsset('models/fake.stl', new TextEncoder().encode('not stl')).status, 'unsupported');
  assert.equal(classifyWorkshopAsset('models/fake.ply', new TextEncoder().encode('not ply')).status, 'unsupported');

  const staged = await stageWorkshopAssetBatch([
    { path: 'models/triangle.stl', bytes: stl },
    { path: 'models/triangle.ply', bytes: ply },
  ], []);
  assert.equal(staged.ok, true);
  assert.deepEqual(staged.stagedRecords.map((item) => item.category), ['3D', '3D']);
});

test('resolveGltfWithCompanions bundles external .bin buffer and texture image into self-contained glTF 2.0', () => {
  // 3 vertices (vec3 float32 = 36 bytes) + 3 indices (uint16 = 6 bytes) => 44 bytes aligned
  const binBytes = new Uint8Array(44);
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
    buffers: [{ uri: 'mesh.bin', byteLength: binBytes.byteLength }],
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

test('glTF companion embedding enforces per-resource and aggregate expansion budgets', () => {
  const source = (uris: string[]) => new TextEncoder().encode(JSON.stringify({
    asset: { version: '2.0' },
    buffers: uris.map((uri) => ({ uri, byteLength: 1 })),
  }));
  const oversized = resolveGltfWithCompanions(
    'models/hero.gltf',
    source(['oversized.bin']),
    new Map([['models/oversized.bin', new Uint8Array(16 * 1024 * 1024 + 1)]])
  );
  assert.equal(oversized.ok, false);
  if (!oversized.ok) assert.equal(oversized.error, 'GLTF_COMPANION_RESOURCE_BUDGET_EXCEEDED');

  const aggregate = resolveGltfWithCompanions(
    'models/hero.gltf',
    source(['one.bin', 'two.bin']),
    new Map([
      ['models/one.bin', new Uint8Array(12 * 1024 * 1024)],
      ['models/two.bin', new Uint8Array(12 * 1024 * 1024 + 1)],
    ])
  );
  assert.equal(aggregate.ok, false);
  if (!aggregate.ok) assert.equal(aggregate.error, 'GLTF_COMPANION_RESOURCE_BUDGET_EXCEEDED');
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


test('strict intake rejects truncated and over-budget assets before staging', () => {
  const onePixelGif = Uint8Array.from([
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61,
    0x01, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00,
    0x2c, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0x02, 0x02, 0x44, 0x01, 0x00, 0x3b,
  ]);
  assert.equal(classifyWorkshopAsset('valid.gif', onePixelGif).status, 'supported');
  assert.equal(classifyWorkshopAsset('truncated.gif', onePixelGif.slice(0, -2)).status, 'unsupported');

  const oversizedGif = onePixelGif.slice();
  oversizedGif[6] = 0x00;
  oversizedGif[7] = 0x10;
  oversizedGif[8] = 0x00;
  oversizedGif[9] = 0x10;
  assert.equal(classifyWorkshopAsset('oversized.gif', oversizedGif).status, 'unsupported');

  const truncatedPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(classifyWorkshopAsset('truncated.png', truncatedPng).status, 'unsupported');

  const malformedGltf = new TextEncoder().encode('{"not":"gltf"}');
  assert.equal(classifyWorkshopAsset('malformed.gltf', malformedGltf).status, 'unsupported');
  assert.equal(classifyWorkshopAsset('malformed.svg', new TextEncoder().encode('<svg><script/></svg>')).status, 'unsupported');
});

test('strict intake requires valid MP4 and WebM container signatures', () => {
  const invalidMp4 = new TextEncoder().encode('not a video');
  assert.equal(classifyWorkshopAsset('fake.mp4', invalidMp4).status, 'unsupported');

  const mp4Header = new Uint8Array(16);
  const mp4View = new DataView(mp4Header.buffer);
  mp4View.setUint32(0, 16, false);
  mp4Header.set([0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d], 4);
  assert.equal(classifyWorkshopAsset('clip.mp4', mp4Header).status, 'supported');

  assert.equal(
    classifyWorkshopAsset('clip.webm', new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0])).status,
    'supported'
  );
  assert.equal(classifyWorkshopAsset('fake.webm', invalidMp4).status, 'unsupported');
});


test('staging resolves Unicode-normalized path aliases against existing assets', async () => {
  const decomposedPath = `textures/caf${String.fromCharCode(0x65, 0x0301)}.png`;
  const existingPath = 'textures/café.png';
  const result = await stageWorkshopAssetBatch(
    [{ path: decomposedPath, bytes: VALID_PNG }],
    [{ path: existingPath, size: VALID_PNG.byteLength }],
    { conflictPolicy: 'skip' }
  );
  assert.equal(result.skippedConflicts.includes(existingPath), true, 'staged conflict paths are reported in NFC canonical form');
  assert.equal(result.stagedRecords.length, 0);
});


test('glTF companion resolution is package-relative, rejects URI aliases and preserves declared buffer lengths', () => {
  const sourceFor = (uri: string, byteLength = 4) => new TextEncoder().encode(JSON.stringify({
    asset: { version: '2.0' },
    buffers: [{ uri, byteLength }],
  }));
  const sidecar = new Uint8Array([1, 2, 3, 4, 5, 6]);
  const valid = resolveGltfWithCompanions(
    'models/characters/hero.gltf',
    sourceFor('../shared/mesh.bin'),
    new Map([['models/shared/mesh.bin', sidecar]])
  );
  assert.equal(valid.ok, true, valid.ok ? '' : valid.error);
  if (!valid.ok) return;
  const output = JSON.parse(new TextDecoder().decode(valid.bundledBytes));
  assert.equal(output.buffers[0].byteLength, 4);
  assert.equal(output.buffers[0].uri, 'data:application/gltf-buffer;base64,AQIDBA==');
  assert.deepEqual(valid.resolvedCompanions, ['models/shared/mesh.bin']);

  // A matching basename in another directory must never be selected as a fallback.
  const wrongDirectory = resolveGltfWithCompanions(
    'models/characters/hero.gltf',
    sourceFor('mesh.bin'),
    new Map([['other/mesh.bin', sidecar]])
  );
  assert.equal(wrongDirectory.ok, false);

  for (const uri of [
    '../../../escape.bin',
    'https://example.invalid/mesh.bin',
    '%2e%2e/%2e%2e/%2e%2e/escape.bin',
    'mesh%2fsecret.bin',
    '/absolute/mesh.bin',
    'folder//empty.bin',
    'folder\\mesh.bin',
    'mesh.bin?download=1',
    'mesh.bin#fragment',
    'bad%ZZ.bin',
  ]) {
    const result = resolveGltfWithCompanions(
      'models/characters/hero.gltf',
      sourceFor(uri),
      new Map([['models/characters/mesh.bin', sidecar]])
    );
    assert.equal(result.ok, false, `unsafe or non-canonical URI must fail: ${uri}`);
  }

  const oversizedDeclaration = resolveGltfWithCompanions(
    'models/hero.gltf',
    sourceFor('mesh.bin', 7),
    new Map([['models/mesh.bin', sidecar]])
  );
  assert.equal(oversizedDeclaration.ok, false);
  if (!oversizedDeclaration.ok) assert.match(oversizedDeclaration.error, /GLTF_BUFFER_LENGTH_MISMATCH/);
});

test('glTF image packaging checks declared MIME against the actual signature and does not infer KTX2 from extension', () => {
  const png = VALID_PNG;
  const mismatch = resolveGltfWithCompanions(
    'models/hero.gltf',
    new TextEncoder().encode(JSON.stringify({
      asset: { version: '2.0' },
      images: [{ uri: 'textures/albedo.png', mimeType: 'image/jpeg' }],
    })),
    new Map([['models/textures/albedo.png', png]])
  );
  assert.equal(mismatch.ok, false);
  if (!mismatch.ok) assert.match(mismatch.error, /GLTF_IMAGE_MIME_MISMATCH/);

  const extensionOnlyKtx2 = resolveGltfWithCompanions(
    'models/hero.gltf',
    new TextEncoder().encode(JSON.stringify({
      asset: { version: '2.0' },
      images: [{ uri: 'textures/albedo.ktx2', mimeType: 'image/ktx2' }],
    })),
    new Map([['models/textures/albedo.ktx2', new Uint8Array([1, 2, 3, 4])]])
  );
  assert.equal(extensionOnlyKtx2.ok, false);
});

test('OBJ/MTL companion staging enforces strict package-relative paths and detects missing MTL textures', async () => {
  const objBody = 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n';
  const crossDir = await stageWorkshopAssetBatch(
    [
      { path: 'models/hero.obj', bytes: new TextEncoder().encode(`mtllib hero.mtl\n${objBody}`) },
      { path: 'other/hero.mtl', bytes: new TextEncoder().encode('newmtl Mat\nKd 1 1 1\n') },
    ],
    [],
    { conflictPolicy: 'overwrite' },
  );
  assert.equal(crossDir.missingDependencies.some((d) => d.kind === 'material' && d.missingUri === 'hero.mtl'), true);

  const traversalObj = await stageWorkshopAssetBatch(
    [
      { path: 'models/hero.obj', bytes: new TextEncoder().encode(`mtllib ../../secret.mtl\n${objBody}`) },
    ],
    [],
    { conflictPolicy: 'overwrite' },
  );
  assert.equal(traversalObj.missingDependencies.some((d) => d.kind === 'material' && d.missingUri === '../../secret.mtl'), true);

  const withTexOk = await stageWorkshopAssetBatch(
    [
      { path: 'models/hero.obj', bytes: new TextEncoder().encode(`mtllib hero.mtl\n${objBody}`) },
      { path: 'models/hero.mtl', bytes: new TextEncoder().encode('newmtl Mat\nmap_Kd -s 1 1 1 textures/albedo.png\n') },
      { path: 'models/textures/albedo.png', bytes: VALID_PNG },
    ],
    [],
    { conflictPolicy: 'overwrite' },
  );
  assert.equal(withTexOk.missingDependencies.length, 0);

  const withMissingTex = await stageWorkshopAssetBatch(
    [
      { path: 'models/hero.obj', bytes: new TextEncoder().encode(`mtllib hero.mtl\n${objBody}`) },
      { path: 'models/hero.mtl', bytes: new TextEncoder().encode('newmtl Mat\nmap_Kd textures/missing.png\n') },
    ],
    [],
    { conflictPolicy: 'overwrite' },
  );
  assert.equal(
    withMissingTex.missingDependencies.some((d) => d.assetPath === 'models/hero.mtl' && d.kind === 'image' && d.missingUri === 'textures/missing.png'),
    true,
  );
});

test('portable filename validation rejects Windows metacharacters and superscript device aliases', () => {
  for (const name of ['bad<name>.png', 'bad>name.png', 'bad:name.png', 'bad"name.png', 'bad|name.png', 'bad?name.png', 'bad*name.png', 'COM¹.txt', 'COM²', 'COM³.log', 'LPT¹.txt', 'LPT²', 'LPT³.log']) {
    assert.equal(normalizeWorkshopFileName(name), null, name);
  }
  assert.equal(normalizeWorkshopFileName('safe-name_01.png'), 'safe-name_01.png');
});

test('portable path keys fold sharp-s, capital sharp-s, long-s and Greek final sigma', () => {
  assert.equal(getWorkshopPortablePathKey('assets/straße.json'), getWorkshopPortablePathKey('assets/STRASSE.json'));
  assert.equal(getWorkshopPortablePathKey('assets/ẞ.json'), getWorkshopPortablePathKey('assets/ss.json'));
  assert.equal(getWorkshopPortablePathKey('assets/ſound.json'), getWorkshopPortablePathKey('assets/SOUND.json'));
  assert.equal(getWorkshopPortablePathKey('assets/ΟΣ.json'), getWorkshopPortablePathKey('assets/οσ.json'));
  assert.equal(getWorkshopPortablePathKey('assets/ος.json'), getWorkshopPortablePathKey('assets/οσ.json'));
});

test('staging rejects multi-code-point Unicode case-fold aliases as one collision group', async () => {
  const first = new TextEncoder().encode('{"kind":"first"}');
  const second = new TextEncoder().encode('{"kind":"second"}');
  const result = await stageWorkshopAssetBatch([
    { path: 'assets/straße.json', bytes: first },
    { path: 'assets/STRASSE.json', bytes: second },
  ], []);
  assert.equal(result.ok, false);
  assert.equal(result.error, 'NO_SUPPORTED_ASSETS_STAGED');
  assert.equal(result.stagedRecords.length, 0);
  assert.equal(result.unsupportedFiles.length, 2);
  assert.ok(result.unsupportedFiles.every((item) => /path collision/i.test(item.reason)));
});

test('staging rejects every entry in an NFC and case-insensitive path collision group', async () => {
  const first = new TextEncoder().encode('{"kind":"first"}');
  const second = new TextEncoder().encode('{"kind":"second"}');
  const third = new TextEncoder().encode('{"kind":"third"}');
  const result = await stageWorkshopAssetBatch([
    { path: 'Settings/player.json', bytes: first },
    { path: 'settings/PLAYER.JSON', bytes: second },
    { path: 'SETTINGS/Player.json', bytes: third },
    { path: 'settings/audio.json', bytes: new TextEncoder().encode('{"kind":"audio"}') },
  ], []);
  assert.equal(result.ok, true);
  assert.equal(result.stagedRecords.length, 1);
  assert.equal(result.stagedRecords[0]?.path, 'settings/audio.json');
  assert.deepEqual(result.unsupportedFiles.map((item) => item.path).sort(), [
    'SETTINGS/Player.json', 'Settings/player.json', 'settings/PLAYER.JSON',
  ].sort());
  assert.ok(result.unsupportedFiles.every((item) => /path collision/i.test(item.reason)));
});

test('staging normalizes Unicode path segments, rejects Windows devices, and deduplicates identical bytes', async () => {
  const bytes = new TextEncoder().encode('{"kind":"same"}');
  const result = await stageWorkshopAssetBatch([
    { path: 'assets/cafe\u0301.json', bytes },
    { path: 'assets/café.json', bytes: bytes.slice() },
    { path: 'assets/CON.txt', bytes: new TextEncoder().encode('{"kind":"device"}') },
  ], []);
  assert.equal(result.ok, true);
  assert.equal(result.stagedRecords.length, 1);
  assert.equal(result.stagedRecords[0]?.path, 'assets/café.json');
  assert.deepEqual(result.unsupportedFiles.map((item) => item.path), ['assets/CON.txt']);
});



test('stageWorkshopAssetBatch commits a self-contained glTF document for preview', async () => {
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
  assert.match(previewDocument.buffers[0]?.uri ?? '', /^data:application\/gltf-buffer;base64,/);
  assert.equal(previewDocument.buffers[0]?.byteLength, 44);
  assert.equal(model.size, model.bytes.byteLength);
  assert.equal(staged.projectedTotalBytes, staged.stagedRecords.reduce((total, record) => total + record.size, 0));
});


test('asset staging enforces one expanded-byte budget across direct files and multiple ZIP archives', async () => {
  const directBatch = await stageWorkshopAssetBatch([
    { path: 'one.png', bytes: VALID_PNG },
    { path: 'two.png', bytes: VALID_PNG },
  ], [], {
    maxExpandedBatchBytes: VALID_PNG.byteLength + 1,
  });
  assert.equal(directBatch.ok, false);
  assert.equal(directBatch.error, 'ASSET_IMPORT_EXPANSION_LIMIT');
  assert.equal(directBatch.stagedRecords.length, 0);

  const archiveOne = createZipArchive([{ path: 'one.png', bytes: VALID_PNG }]);
  const archiveTwo = createZipArchive([{ path: 'two.png', bytes: VALID_PNG }]);
  const multiArchiveBatch = await stageWorkshopAssetBatch([
    { path: 'one.zip', bytes: archiveOne, isZip: true },
    { path: 'two.zip', bytes: archiveTwo, isZip: true },
  ], [], {
    maxExpandedBatchBytes: VALID_PNG.byteLength + 1,
  });
  assert.equal(multiArchiveBatch.ok, false);
  assert.equal(multiArchiveBatch.error, 'ASSET_IMPORT_EXPANSION_LIMIT');
  assert.equal(multiArchiveBatch.stagedRecords.length, 0);
});

test('asset staging rejects invalid or excessive expansion-budget configuration and batch counts early', async () => {
  const invalidBudget = await stageWorkshopAssetBatch([
    { path: 'one.png', bytes: VALID_PNG },
  ], [], { maxExpandedBatchBytes: Number.POSITIVE_INFINITY });
  assert.equal(invalidBudget.ok, false);
  assert.equal(invalidBudget.error, 'ASSET_IMPORT_EXPANSION_LIMIT_CONFIG_INVALID');

  const excessiveBudget = await stageWorkshopAssetBatch([
    { path: 'one.png', bytes: VALID_PNG },
  ], [], { maxExpandedBatchBytes: ZIP_IMPORT_LIMITS.maxTotalBytes + 1 });
  assert.equal(excessiveBudget.ok, false);
  assert.equal(excessiveBudget.error, 'ASSET_IMPORT_EXPANSION_LIMIT_CONFIG_INVALID');

  const tooManyInputs = await stageWorkshopAssetBatch(
    Array.from({ length: 257 }, (_, index) => ({ path: index + '.png', bytes: VALID_PNG })),
    [],
  );
  assert.equal(tooManyInputs.ok, false);
  assert.equal(tooManyInputs.error, 'ASSET_REGISTRY_BATCH_LIMIT');
});
