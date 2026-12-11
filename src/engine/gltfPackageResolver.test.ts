import assert from 'node:assert/strict';
import test from 'node:test';
import { preflightGltf } from './gltfPreflight';
import { resolveGltfPackagePath, resolveGltfPackageResources } from './gltfPackageResolver';

const encoder = new TextEncoder();
const jsonBytes = (value: unknown) => encoder.encode(JSON.stringify(value));

test('package URI resolution is relative, canonical and contained within the import root', () => {
  assert.equal(
    resolveGltfPackagePath('models/characters/hero.gltf', '../shared/mesh.bin'),
    'models/shared/mesh.bin'
  );
  assert.equal(resolveGltfPackagePath('hero.gltf', './mesh.bin'), 'mesh.bin');
  assert.throws(
    () => resolveGltfPackagePath('models/hero.gltf', '../../escape.bin'),
    /GLTF_PACKAGE_URI_ESCAPES_PACKAGE/
  );
  assert.throws(
    () => resolveGltfPackagePath('models/hero.gltf', 'https://example.invalid/mesh.bin'),
    /GLTF_PACKAGE_URI_UNSAFE/
  );
  assert.throws(
    () => resolveGltfPackagePath('models/hero.gltf', '%2e%2e/%2e%2e/escape.bin'),
    /GLTF_PACKAGE_URI_ESCAPES_PACKAGE/
  );
  assert.throws(
    () => resolveGltfPackagePath('models/hero.gltf', 'mesh%2fsecret.bin'),
    /GLTF_PACKAGE_URI_UNSAFE/
  );
});

test('resolver embeds package-local buffers when the sidecar is at least the declared byte length', async () => {
  const source = jsonBytes({
    asset: { version: '2.0' },
    buffers: [{ uri: 'hero.bin', byteLength: 4 }],
  });
  const binary = new Uint8Array([1, 2, 3, 4, 5, 6]);
  const result = await resolveGltfPackageResources(
    source,
    'models/hero.gltf',
    async (path) => path === 'models/hero.bin' ? binary : null
  );
  const output = JSON.parse(new TextDecoder().decode(result.bytes));
  assert.equal(output.buffers[0].uri, 'data:application/octet-stream;base64,AQIDBA==');
  assert.deepEqual(result.resolvedPaths, ['models/hero.bin']);
  assert.equal(preflightGltf(result.bytes, { requireEmbeddedResources: true }).ok, true);

  await assert.rejects(
    resolveGltfPackageResources(source, 'models/hero.gltf', async () => new Uint8Array([1, 2, 3])),
    /GLTF_PACKAGE_BUFFER_LENGTH_MISMATCH/
  );
});

test('resolver embeds raster images only after validating their signature and declared MIME', async () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const source = jsonBytes({
    asset: { version: '2.0' },
    images: [{ uri: 'textures/albedo.png', mimeType: 'image/png' }],
  });
  const result = await resolveGltfPackageResources(
    source,
    'models/hero.gltf',
    async (path) => path === 'models/textures/albedo.png' ? png : null
  );
  const output = JSON.parse(new TextDecoder().decode(result.bytes));
  assert.equal(output.images[0].uri, 'data:image/png;base64,iVBORw0KGgo=');
  assert.deepEqual(result.resolvedPaths, ['models/textures/albedo.png']);
  assert.equal(preflightGltf(result.bytes, { requireEmbeddedResources: true }).ok, true);

  await assert.rejects(
    resolveGltfPackageResources(source, 'models/hero.gltf', async () => new Uint8Array([1, 2, 3])),
    /GLTF_PACKAGE_IMAGE_SIGNATURE_OR_MIME_INVALID/
  );
});

test('resolver rejects missing resources and refuses remote references without fetching them', async () => {
  const source = jsonBytes({
    asset: { version: '2.0' },
    buffers: [{ uri: 'missing.bin', byteLength: 4 }],
  });
  let reads = 0;
  await assert.rejects(
    resolveGltfPackageResources(source, 'models/hero.gltf', async () => {
      reads += 1;
      return null;
    }),
    /GLTF_PACKAGE_RESOURCE_MISSING_OR_OVERSIZED/
  );
  assert.equal(reads, 1);

  const remote = jsonBytes({
    asset: { version: '2.0' },
    buffers: [{ uri: 'https://example.invalid/data.bin', byteLength: 4 }],
  });
  reads = 0;
  await assert.rejects(
    resolveGltfPackageResources(remote, 'models/hero.gltf', async () => {
      reads += 1;
      return new Uint8Array([1, 2, 3, 4]);
    }),
    /GLTF_PACKAGE_URI_UNSAFE/
  );
  assert.equal(reads, 0);
});


test('package URI resolution rejects Windows device names, trailing aliases and malformed encoding', () => {
  for (const uri of [
    'CON.bin',
    'folder/AUX.png',
    'folder/trailing.',
    'folder/trailing ',
    'folder//empty.bin',
    'bad%ZZ.bin',
    '%00.bin',
    'folder%3Astream.bin',
    '%5cwindows.bin',
  ]) {
    assert.throws(() => resolveGltfPackagePath('models/hero.gltf', uri));
  }
  assert.equal(
    resolveGltfPackagePath('models/hero.gltf', 'textures/%61lbedo.png'),
    'models/textures/albedo.png'
  );
});

test('resolver preserves already embedded data URIs and requires glTF JSON rather than GLB', async () => {
  const embedded = jsonBytes({
    asset: { version: '2.0' },
    buffers: [{ uri: 'data:application/octet-stream;base64,AQIDBA==', byteLength: 4 }],
  });
  const result = await resolveGltfPackageResources(embedded, 'models/hero.gltf', async () => null);
  assert.deepEqual(result.resolvedPaths, []);
  assert.equal(preflightGltf(result.bytes, { requireEmbeddedResources: true }).ok, true);

  const glbJson = jsonBytes({ asset: { version: '2.0' } });
  const jsonChunkLength = (glbJson.byteLength + 3) & ~3;
  const glb = new Uint8Array(20 + jsonChunkLength);
  const glbView = new DataView(glb.buffer);
  glb.set([0x67, 0x6c, 0x54, 0x46], 0);
  glbView.setUint32(4, 2, true);
  glbView.setUint32(8, glb.byteLength, true);
  glbView.setUint32(12, jsonChunkLength, true);
  glbView.setUint32(16, 0x4e4f534a, true);
  glb.fill(0x20, 20, glb.byteLength);
  glb.set(glbJson, 20);
  assert.equal(preflightGltf(glb).ok, true);
  assert.equal(preflightGltf(glb).format, 'glb');
  await assert.rejects(
    resolveGltfPackageResources(glb, 'models/hero.gltf', async () => null),
    /GLTF_PACKAGE_JSON_REQUIRED/
  );
});


test('resolver applies per-resource, aggregate-resource and output budgets before committing output', async () => {
  const source = jsonBytes({
    asset: { version: '2.0' },
    buffers: [
      { uri: 'one.bin', byteLength: 4 },
      { uri: 'two.bin', byteLength: 4 },
    ],
  });
  const resource = new Uint8Array([1, 2, 3, 4]);
  let reads = 0;
  await assert.rejects(
    resolveGltfPackageResources(source, 'models/hero.gltf', async () => {
      reads += 1;
      return resource;
    }, { maxResourceBytes: 4, maxTotalResourceBytes: 7, maxOutputBytes: 1024 }),
    /GLTF_PACKAGE_RESOURCE_BUDGET_EXCEEDED/
  );
  assert.equal(reads, 2);

  reads = 0;
  await assert.rejects(
    resolveGltfPackageResources(source, 'models/hero.gltf', async () => {
      reads += 1;
      return resource;
    }, { maxResourceBytes: 3, maxTotalResourceBytes: 16, maxOutputBytes: 1024 }),
    /GLTF_PACKAGE_RESOURCE_MISSING_OR_OVERSIZED/
  );
  assert.equal(reads, 1);

  await assert.rejects(
    resolveGltfPackageResources(source, 'models/hero.gltf', async () => resource, {
      maxResourceBytes: 4, maxTotalResourceBytes: 8, maxOutputBytes: source.byteLength + 1,
    }),
    /GLTF_PACKAGE_OUTPUT_BUDGET_EXCEEDED/
  );
  await assert.rejects(
    resolveGltfPackageResources(source, 'models/hero.gltf', async () => resource, {
      maxInputBytes: source.byteLength - 1,
    }),
    /GLTF_PACKAGE_INPUT_INVALID/
  );
  await assert.rejects(
    resolveGltfPackageResources(source, 'models/hero.gltf', async () => resource, {
      maxResourceBytes: 0,
    }),
    /GLTF_PACKAGE_LIMITS_INVALID/
  );
});

test('resolver caches canonical sidecar paths and reads each resource only once', async () => {
  const source = jsonBytes({
    asset: { version: '2.0' },
    buffers: [
      { uri: 'shared/mesh.bin', byteLength: 4 },
      { uri: './shared/mesh.bin', byteLength: 4 },
    ],
  });
  let reads = 0;
  const result = await resolveGltfPackageResources(
    source,
    'models/hero.gltf',
    async (path) => {
      reads += 1;
      assert.equal(path, 'models/shared/mesh.bin');
      return new Uint8Array([1, 2, 3, 4]);
    }
  );
  const output = JSON.parse(new TextDecoder().decode(result.bytes));
  assert.equal(reads, 1);
  assert.equal(output.buffers[0].uri, output.buffers[1].uri);
  assert.deepEqual(result.resolvedPaths, ['models/shared/mesh.bin']);
});
