import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ASSET_REGISTRY_DB_NAME,
  deleteRegisteredAssets,
  getRegisteredAssetBytes,
  getAssetRegistryPathCollisionKey,
  listRegisteredAssetMetadata,
  saveRegisteredAssets,
} from '../engine/runtime/assetRegistry';

const hasIndexedDb = typeof indexedDB !== 'undefined';

async function resetRegistry(): Promise<void> {
  if (!hasIndexedDb) return;
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(ASSET_REGISTRY_DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error('ASSET_REGISTRY_TEST_RESET_FAILED'));
    request.onblocked = () => reject(new Error('ASSET_REGISTRY_TEST_RESET_BLOCKED'));
  });
}

function record(path: string, bytes: number[]): {
  path: string;
  category: '3D';
  mime: string;
  size: number;
  bytes: Uint8Array;
} {
  const payload = new Uint8Array(bytes);
  return { path, category: '3D', mime: 'model/gltf-binary', size: payload.byteLength, bytes: payload };
}

test('AssetRegistry lists metadata without retaining blobs and loads one blob on demand', { skip: !hasIndexedDb }, async () => {
  await resetRegistry();
  try {
    const payload = record('models/hero.glb', [1, 2, 3, 4]);
    await saveRegisteredAssets([payload]);

    const metadata = await listRegisteredAssetMetadata();
    assert.equal(metadata.length, 1);
    assert.equal(metadata[0]?.path, 'models/hero.glb');
    assert.equal(metadata[0]?.size, 4);
    assert.equal('bytes' in (metadata[0] ?? {}), false);

    const bytes = await getRegisteredAssetBytes('models/hero.glb');
    assert.deepEqual(Array.from(bytes ?? []), [1, 2, 3, 4]);
  } finally {
    await resetRegistry();
  }
});

test('AssetRegistry upserts a path once and preserves its original creation timestamp', { skip: !hasIndexedDb }, async () => {
  await resetRegistry();
  try {
    const first = await saveRegisteredAssets([record('models/hero.glb', [1, 2, 3])]);
    assert.equal(first.totalBytes, 3);
    const before = (await listRegisteredAssetMetadata())[0];
    assert.ok(before);

    const second = await saveRegisteredAssets([record('models/hero.glb', [1, 2, 3, 4, 5])]);
    assert.equal(second.saved, 1);
    assert.equal(second.totalBytes, 5);

    const after = await listRegisteredAssetMetadata();
    assert.equal(after.length, 1);
    assert.equal(after[0]?.size, 5);
    assert.equal(after[0]?.createdAt, before.createdAt);
  } finally {
    await resetRegistry();
  }
});

test('AssetRegistry rejects path traversal, duplicate paths and spoofed byte lengths', async () => {
  await assert.rejects(
    saveRegisteredAssets([record('../escape.glb', [1])]),
    /ASSET_REGISTRY_INVALID_PATH/
  );
  await assert.rejects(
    saveRegisteredAssets([record('models/a.glb', [1]), record('models/a.glb', [2])]),
    /ASSET_REGISTRY_DUPLICATE_PATH/
  );
  await assert.rejects(
    saveRegisteredAssets([{ ...record('models/a.glb', [1, 2]), size: 1 }]),
    /ASSET_REGISTRY_INVALID_RECORD/
  );
});

test('AssetRegistry deletes one requested asset without loading other blobs', { skip: !hasIndexedDb }, async () => {
  await resetRegistry();
  try {
    await saveRegisteredAssets([
      record('models/a.glb', [1, 2]),
      record('models/b.glb', [3, 4, 5]),
    ]);
    await deleteRegisteredAssets(['models/a.glb']);
    const metadata = await listRegisteredAssetMetadata();
    assert.deepEqual(metadata.map((item) => item.path), ['models/b.glb']);
    assert.equal(await getRegisteredAssetBytes('models/a.glb'), null);
  } finally {
    await resetRegistry();
  }
});

test('AssetRegistry corrects legacy size metadata from stored byte length', { skip: !hasIndexedDb }, async () => {
  await resetRegistry();
  try {
    await saveRegisteredAssets([record('models/legacy.glb', [1, 2, 3])]);
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(ASSET_REGISTRY_DB_NAME, 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('ASSET_REGISTRY_TEST_OPEN_FAILED'));
    });
    const tx = db.transaction('assets', 'readwrite');
    tx.objectStore('assets').put({
      id: 'models/legacy.glb',
      path: 'models/legacy.glb',
      name: 'legacy.glb',
      category: '3D',
      mime: 'model/gltf-binary',
      size: 1,
      bytes: new Uint8Array([1, 2, 3]),
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('ASSET_REGISTRY_TEST_WRITE_FAILED'));
      tx.onabort = () => reject(tx.error ?? new Error('ASSET_REGISTRY_TEST_ABORTED'));
    });
    db.close();

    const metadata = await listRegisteredAssetMetadata();
    assert.equal(metadata[0]?.size, 3);
    const updated = await saveRegisteredAssets([record('models/legacy.glb', [1, 2, 3, 4, 5])]);
    assert.equal(updated.totalBytes, 5);
  } finally {
    await resetRegistry();
  }
});


test('AssetRegistry collision keys normalize Unicode and case consistently', () => {
  assert.equal(
    getAssetRegistryPathCollisionKey('Textures/Café.png'),
    getAssetRegistryPathCollisionKey('textures/cafe\u0301.PNG')
  );
});

test('AssetRegistry rejects Unicode and case-equivalent duplicate paths before persistence', async () => {
  await assert.rejects(
    saveRegisteredAssets([
      record('Textures/Café.png', [1]),
      record('textures/cafe\u0301.PNG', [2]),
    ]),
    /ASSET_REGISTRY_DUPLICATE_PATH/
  );
});

test('AssetRegistry rejects non-portable Windows path segments and C1 controls', async () => {
  for (const path of [
    'CON.txt',
    'models/PRN.glb',
    'models/trailing./hero.glb',
    'models/trailing /hero.glb',
    'models/control\u007fname.glb',
    'models/control\u0085name.glb',
  ]) {
    await assert.rejects(
      saveRegisteredAssets([record(path, [1])]),
      /ASSET_REGISTRY_INVALID_PATH/
    );
  }
});

test('AssetRegistry reject policy is atomic and preserves existing bytes', { skip: !hasIndexedDb }, async () => {
  await resetRegistry();
  try {
    await saveRegisteredAssets([record('textures/hero.png', [1, 2, 3])]);
    await assert.rejects(
      saveRegisteredAssets([
        record('models/new.glb', [9, 8, 7]),
        record('textures/hero.png', [4, 5, 6]),
      ], { collisionPolicy: 'reject' }),
      /ASSET_REGISTRY_PATH_EXISTS/
    );

    const metadata = await listRegisteredAssetMetadata();
    assert.deepEqual(metadata.map((item) => item.path), ['textures/hero.png']);
    assert.deepEqual(
      Array.from((await getRegisteredAssetBytes('textures/hero.png')) ?? []),
      [1, 2, 3]
    );
    assert.equal(await getRegisteredAssetBytes('models/new.glb'), null);
  } finally {
    await resetRegistry();
  }
});

test('AssetRegistry rejects stored Unicode/case path aliases without overwriting bytes', { skip: !hasIndexedDb }, async () => {
  await resetRegistry();
  try {
    await saveRegisteredAssets([record('Textures/Café.png', [1, 2, 3])]);
    await assert.rejects(
      saveRegisteredAssets([record('textures/cafe\u0301.PNG', [7, 8, 9])], { collisionPolicy: 'reject' }),
      /ASSET_REGISTRY_PATH_COLLISION/
    );

    const metadata = await listRegisteredAssetMetadata();
    assert.equal(metadata.length, 1);
    assert.equal(metadata[0]?.path, 'Textures/Café.png');
    assert.deepEqual(
      Array.from((await getRegisteredAssetBytes('Textures/Café.png')) ?? []),
      [1, 2, 3]
    );
  } finally {
    await resetRegistry();
  }
});
