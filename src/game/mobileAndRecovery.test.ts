import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampDimensionsToTier,
  createAssetManager,
} from '../engine/assetManager.ts';
import {
  clearOfflineWorkshopQueue,
  enqueueOfflineWorkshopEntries,
  removeOfflineWorkshopQueueEntries,
  tryEnqueueOfflineWorkshopEntries,
  readOfflineWorkshopQueue,
} from '../engine/assetStaging.ts';
import {
  MAX_BOUND_RUNTIME_ZONES,
  bindLevelTilemapToWorld,
  createLevelHistory,
  createPresetLevelTilemap,
  fillTileRect,
  floodFillTiles,
  paintTileCell,
  pushLevelHistory,
  redoLevelHistory,
  summarizeLevelTilemap,
  toggleLayerVisibility,
  undoLevelHistory,
} from '../engine/runtime/levelEditor.ts';
import {
  computeProjectDocumentChecksum,
  createProjectDocument,
  clearProjectDocumentLocal,
  deleteProjectFromLibraryLocal,
  loadProjectDocumentFromLibrary,
  loadProjectDocumentLocal,
  saveProjectDocumentLocal,
  readProjectLibraryIndex,
  saveProjectToLibraryLocal,
  validateAndMigrateProjectDocument,
} from '../engine/runtime/projectDocument.ts';
import { loadGameSlot, saveGameSlot } from '../engine/storage.ts';
import { buildSceneNodesFromWorld, createInitialBowoWorld } from './bowoSim.ts';

function withMemoryLocalStorage<T>(fn: (store: Map<string, string>) => T): T {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  const g = globalThis as { localStorage?: Storage };
  const prev = g.localStorage;
  g.localStorage = mockStorage;
  try {
    return fn(store);
  } finally {
    if (prev === undefined) delete g.localStorage;
    else g.localStorage = prev;
  }
}

test('Level/Tilemap visual editor supports paint, rect, flood-fill, layer toggle, Undo/Redo, and live runtime binding', () => {
  let map = createPresetLevelTilemap('empty');
  let history = createLevelHistory(map);

  map = fillTileRect(map, 'solid', 2, 10, 6, 10, 1);
  history = pushLevelHistory(history, map);
  map = paintTileCell(map, 'oneway', 10, 6, 2);
  history = pushLevelHistory(history, map);
  map = paintTileCell(map, 'hazard', 12, 12, 3);
  history = pushLevelHistory(history, map);

  const summary = summarizeLevelTilemap(history.present);
  assert.equal(summary.solidTiles, 5);
  assert.equal(summary.oneWayTiles, 1);
  assert.equal(summary.hazardTiles, 1);

  // Undo & Redo parity
  history = undoLevelHistory(history);
  assert.equal(summarizeLevelTilemap(history.present).hazardTiles, 0);
  history = redoLevelHistory(history);
  assert.equal(summarizeLevelTilemap(history.present).hazardTiles, 1);

  // Flood fill bounded on empty layer
  const filled = floodFillTiles(createPresetLevelTilemap('empty'), 'solid', 0, 0, 1);
  assert.equal(summarizeLevelTilemap(filled).solidTiles, 24 * 14);

  // Layer visibility hides tiles from summary & runtime binding
  const hiddenHazard = toggleLayerVisibility(history.present, 'hazard');
  assert.equal(summarizeLevelTilemap(hiddenHazard).hazardTiles, 0);

  // Bind directly into live BowoWorldState without corrupting player/enemies
  const world = createInitialBowoWorld({ title: 'Level Bind Test', styleId: 'pixel', status: 'playing' });
  const initialEnemies = world.enemies.length;
  const bound = bindLevelTilemapToWorld(history.present, world);
  assert.equal(bound.solidRuns, 1);
  assert.equal(bound.oneWayRuns, 1);
  assert.equal(bound.hazardRuns, 1);
  assert.equal(world.zones.length, 3);
  assert.equal(world.enemies.length, initialEnemies);

  const nodes = buildSceneNodesFromWorld(world);
  assert.ok(nodes.some((n) => n.id.startsWith('tile_solid_')));
  assert.ok(nodes.some((n) => n.id.startsWith('tile_hazard_')));
});

test('Level runtime binder enforces mobile zone budget cap (<= 48 zones) on checkerboard worst-case', () => {
  let map = createPresetLevelTilemap('empty');
  for (let r = 0; r < map.height; r += 1) {
    for (let c = 0; c < map.width; c += 2) {
      map = paintTileCell(map, 'solid', c, r, 1);
    }
  }
  const world = createInitialBowoWorld({ title: 'Budget Test', styleId: 'pixel', status: 'playing' });
  const bound = bindLevelTilemapToWorld(map, world);
  assert.equal(bound.truncated, true);
  assert.equal(bound.boundZones.length, MAX_BOUND_RUNTIME_ZONES);
  assert.equal(world.zones.length, MAX_BOUND_RUNTIME_ZONES);
});

test('MungilProjectDocument preserves legacy checksums when tilemap is omitted and round-trips optional tilemap', () => {
  const legacyDoc = createProjectDocument({
    projectId: 'proj_legacy',
    title: 'Legacy Project',
    entities: [],
    createdAt: '2026-12-17T00:00:00.000Z',
    updatedAt: '2026-12-17T00:00:00.000Z',
  });
  assert.equal(legacyDoc.tilemap, undefined);
  const { checksum, ...unsignedLegacy } = legacyDoc;
  assert.equal(checksum, computeProjectDocumentChecksum(unsignedLegacy));

  const validatedLegacy = validateAndMigrateProjectDocument(JSON.parse(JSON.stringify(legacyDoc)));
  assert.equal(validatedLegacy.ok, true);
  assert.equal(validatedLegacy.doc?.createdAt, legacyDoc.createdAt);
  assert.equal(validatedLegacy.doc?.updatedAt, legacyDoc.updatedAt);

  const map = createPresetLevelTilemap('gauntlet');
  const withMap = createProjectDocument({
    projectId: 'proj_with_map',
    title: 'Map Project',
    entities: [],
    tilemap: map,
  });
  assert.ok(withMap.tilemap);
  const validated = validateAndMigrateProjectDocument(JSON.parse(JSON.stringify(withMap)));
  assert.equal(validated.ok, true);
  assert.equal(validated.doc?.tilemap?.width, 24);
  assert.equal(validated.doc?.tilemap?.layers.length, 3);

  // Prototype-pollution rejection on untrusted document
  const polluted = validateAndMigrateProjectDocument(JSON.parse('{"__proto__":{"x":1},"entities":[]}'));
  assert.equal(polluted.ok, false);
  assert.equal(polluted.error, 'UNSAFE_PROJECT_DOCUMENT_KEYS');
});

test('project documents round-trip validated gameplay asset bindings and reject unsafe paths', () => {
  const binding = {
    slotId: '2d_hero' as const,
    assetId: 'hero_asset_01',
    path: 'vault/hero.png',
    mime: 'image/png',
    bytes: 1024,
    checksum: 'a1b2c3d4',
    width: 64,
    height: 64,
    assignedAt: '2026-12-23T00:00:00.000Z',
  };
  const environmentBinding = {
    slotId: '3d_environment' as const,
    assetId: 'scene_environment_01',
    path: 'vault/environment.glb',
    mime: 'model/gltf-binary',
    bytes: 4096,
    checksum: 'b2c3d4e5',
    triangleCount: 1200,
    assignedAt: '2026-12-23T00:00:00.000Z',
  };
  const doc = createProjectDocument({
    projectId: 'proj_asset_bindings_01',
    title: 'Bound Hero and Environment',
    assetBindings: { '2d_hero': binding, '3d_environment': environmentBinding },
  });
  assert.equal(doc.schemaVersion, '7.2.0');
  const restored = validateAndMigrateProjectDocument(JSON.parse(JSON.stringify(doc)));
  assert.equal(restored.ok, true);
  assert.deepEqual(restored.doc?.assetBindings?.['2d_hero'], binding);
  assert.deepEqual(restored.doc?.assetBindings?.['3d_environment'], environmentBinding);

  const unsafe = JSON.parse(JSON.stringify(doc));
  unsafe.assetBindings['2d_hero'].path = '../private/hero.png';
  const rejected = validateAndMigrateProjectDocument(unsafe);
  assert.equal(rejected.ok, false);
  assert.equal(rejected.error, 'INVALID_PROJECT_ASSET_BINDINGS');
});

test('local My Games project persistence stores a validated document and updates its index without duplicates', () => {
  withMemoryLocalStorage(() => {
    const first = createProjectDocument({
      projectId: 'proj_library_sync_01',
      title: 'Cloud-ready project',
    });
    const firstSave = saveProjectToLibraryLocal(first);
    assert.equal(firstSave.ok, true);
    assert.equal(readProjectLibraryIndex().length, 1);
    assert.equal(loadProjectDocumentFromLibrary(first.projectId)?.title, 'Cloud-ready project');

    const updated = createProjectDocument({
      projectId: first.projectId,
      title: 'Cloud-ready project updated',
      createdAt: first.createdAt,
      updatedAt: '2026-12-23T12:00:00.000Z',
    });
    assert.equal(saveProjectToLibraryLocal(updated).ok, true);
    assert.equal(readProjectLibraryIndex().length, 1);
    assert.equal(readProjectLibraryIndex()[0]?.title, 'Cloud-ready project updated');
    assert.equal(loadProjectDocumentFromLibrary(first.projectId)?.title, 'Cloud-ready project updated');
    assert.equal(deleteProjectFromLibraryLocal(first.projectId).ok, true);
    assert.equal(readProjectLibraryIndex().length, 0);
    assert.equal(loadProjectDocumentFromLibrary(first.projectId), null);
    assert.equal(saveProjectDocumentLocal(updated).ok, true);
    assert.equal(loadProjectDocumentLocal()?.projectId, first.projectId);
    assert.equal(clearProjectDocumentLocal().ok, true);
    assert.equal(loadProjectDocumentLocal(), null);
  });
});

test('corrupted save slot checksum is rejected fail-closed during recovery', () => {
  withMemoryLocalStorage((store) => {
    const saved = saveGameSlot('slot_1', {
      title: 'Recovery Hero',
      level: 2,
      score: 420,
      hp: 85,
      maxHp: 100,
      shards: 3,
      styleId: 'pixel',
      payload: { level: 2, score: 420, hp: 85 },
    });
    assert.equal(saved.ok, true);

    const loadedOk = loadGameSlot('slot_1');
    assert.ok(loadedOk);
    assert.equal(loadedOk.score, 420);

    // Tamper stored JSON to simulate storage corruption
    const key = Array.from(store.keys()).find((k) => k.includes('slot_1'))!;
    store.set(key, store.get(key)!.replace('420', '99999'));
    const loadedCorrupt = loadGameSlot('slot_1');
    assert.equal(loadedCorrupt, null);
  });
});

test('mobile Tier-0 low-RAM asset manager clamps dimensions and evicts released textures under memory pressure', () => {
  const clamped = clampDimensionsToTier(2048, 1024, 0);
  assert.ok(clamped.width <= 512 && clamped.height <= 512);

  const mgr = createAssetManager(0);
  const pinnedHandle = mgr.acquireDataTexture({
    kind: 'sprite',
    width: 64,
    height: 64,
  });
  const tempHandle1 = mgr.acquireDataTexture({
    kind: 'albedo',
    width: 64,
    height: 64,
  });
  const tempHandle2 = mgr.acquireDataTexture({
    kind: 'albedo',
    width: 64,
    height: 64,
  });
  // Release temp handles back to idle pool while keeping hero pinned
  tempHandle1.release();
  tempHandle2.release();

  const before = mgr.getStats();
  assert.ok(before.idleTextureCount >= 2);
  assert.equal(before.activeTextureCount, 1);

  const trimmed = mgr.trimForMemoryPressure('critical');
  const after = mgr.getStats();
  assert.ok(trimmed.trimmedTextures >= 2);
  assert.equal(after.activeTextureCount, 1);
  assert.equal(after.idleTextureCount, 0);
  pinnedHandle.release();
});

test('offline workshop queue survives reload and clears cleanly after recovery', () => {
  withMemoryLocalStorage(() => {
    clearOfflineWorkshopQueue();
    enqueueOfflineWorkshopEntries([
      { id: 'q_stl_1', path: 'models/hero.stl', category: '3D', size: 1200, mime: 'model/stl', reason: 'OFFLINE_RETRY' },
      { id: 'q_gif_2', path: 'sprites/fx.gif', category: 'Image', size: 4096, mime: 'image/gif', reason: 'OFFLINE_RETRY' },
    ]);
    const recovered = readOfflineWorkshopQueue();
    assert.equal(recovered.length, 2);
    assert.equal(recovered[0]?.path, 'models/hero.stl');
    clearOfflineWorkshopQueue();
    assert.equal(readOfflineWorkshopQueue().length, 0);
  });
});

test('offline workshop queue reports quota failure instead of claiming persistence', () => {
  const g = globalThis as { localStorage?: Storage };
  const previous = g.localStorage;
  const failingStorage = {
    length: 0,
    clear() {},
    getItem() { return null; },
    key() { return null; },
    removeItem() {},
    setItem() { throw new Error('QuotaExceededError'); },
  } as unknown as Storage;
  g.localStorage = failingStorage;
  try {
    const result = tryEnqueueOfflineWorkshopEntries([
      { id: 'quota_asset', path: 'textures/quota.png', category: 'Image', size: 1024, mime: 'image/png', reason: 'IDB_UNAVAILABLE_SESSION_FALLBACK' },
    ]);
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.reason, 'STORAGE_UNAVAILABLE');
    assert.deepEqual(enqueueOfflineWorkshopEntries([
      { id: 'quota_asset', path: 'textures/quota.png', category: 'Image', size: 1024, mime: 'image/png', reason: 'IDB_UNAVAILABLE_SESSION_FALLBACK' },
    ]), []);
  } finally {
    if (previous === undefined) delete g.localStorage;
    else g.localStorage = previous;
  }
});

test('offline workshop queue rejects unsafe paths and verifies persisted metadata fields', () => {
  const unsafe = tryEnqueueOfflineWorkshopEntries([
    { id: 'unsafe', path: '../../outside.png', category: 'Image', size: 64, mime: 'image/png', reason: 'OFFLINE_RETRY' },
  ]);
  assert.equal(unsafe.ok, false);
  if (!unsafe.ok) assert.equal(unsafe.reason, 'INVALID_ENTRY');

  const store = new Map<string, string>();
  let reads = 0;
  const g = globalThis as { localStorage?: Storage };
  const previous = g.localStorage;
  g.localStorage = {
    get length() { return store.size; },
    clear() { store.clear(); },
    key(index: number) { return Array.from(store.keys())[index] ?? null; },
    removeItem(key: string) { store.delete(key); },
    setItem(key: string, value: string) { store.set(key, String(value)); },
    getItem(key: string) {
      const raw = store.get(key) ?? null;
      reads++;
      if (reads === 2 && raw !== null) {
        const forged = JSON.parse(raw) as Array<Record<string, unknown>>;
        forged[0]!.mime = 'image/jpeg';
        return JSON.stringify(forged);
      }
      return raw;
    },
  };
  try {
    const result = tryEnqueueOfflineWorkshopEntries([
      { id: 'readback', path: 'textures/readback.png', category: 'Image', size: 64, mime: 'image/png', reason: 'OFFLINE_RETRY' },
    ]);
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.reason, 'WRITE_NOT_VERIFIED');
    const stored = JSON.parse(store.get('mungil_workshop_offline_queue_v1') || '[]') as Array<Record<string, unknown>>;
    assert.equal(stored[0]?.mime, 'image/png');
  } finally {
    if (previous === undefined) delete g.localStorage;
    else g.localStorage = previous;
  }
});

test('offline workshop queue refuses overflow without evicting pending entries', () => {
  withMemoryLocalStorage(() => {
    clearOfflineWorkshopQueue();
    const initial = Array.from({ length: 32 }, (_, i) => ({
      id: `pending_${i}`, path: `assets/${i}.png`, category: 'Image' as const,
      size: 64, mime: 'image/png', reason: 'OFFLINE_RETRY',
    }));
    assert.equal(tryEnqueueOfflineWorkshopEntries(initial).ok, true);
    const overflow = tryEnqueueOfflineWorkshopEntries([
      { id: 'pending_new', path: 'assets/new.png', category: 'Image', size: 64, mime: 'image/png', reason: 'OFFLINE_RETRY' },
    ]);
    assert.equal(overflow.ok, false);
    if (!overflow.ok) assert.equal(overflow.reason, 'QUEUE_LIMIT');
    assert.equal(readOfflineWorkshopQueue().length, 32);
    assert.equal(readOfflineWorkshopQueue().some((entry) => entry.id === 'pending_0'), true);
    clearOfflineWorkshopQueue();
  });
});


test('offline workshop queue acknowledges only asset IDs whose bytes were reconciled', () => {
  withMemoryLocalStorage(() => {
    clearOfflineWorkshopQueue();
    const queued = tryEnqueueOfflineWorkshopEntries([
      { id: 'old_a', path: 'textures/a.png', category: 'Image', size: 64, mime: 'image/png', reason: 'IDB_UNAVAILABLE_SESSION_FALLBACK' },
      { id: 'old_b', path: 'textures/b.png', category: 'Image', size: 96, mime: 'image/png', reason: 'IDB_UNAVAILABLE_SESSION_FALLBACK' },
      { id: 'new_c', path: 'textures/c.png', category: 'Image', size: 128, mime: 'image/png', reason: 'IDB_UNAVAILABLE_SESSION_FALLBACK' },
    ]);
    assert.equal(queued.ok, true);

    const reconciled = removeOfflineWorkshopQueueEntries(['old_a', 'new_c']);
    assert.equal(reconciled.ok, true);
    assert.deepEqual(
      reconciled.entries.map((entry) => entry.id),
      ['old_b']
    );
    assert.deepEqual(
      readOfflineWorkshopQueue().map((entry) => entry.path),
      ['textures/b.png']
    );

    const noOp = removeOfflineWorkshopQueueEntries(['not_queued']);
    assert.equal(noOp.ok, true);
    assert.equal(noOp.entries.length, 1);

    const invalid = removeOfflineWorkshopQueueEntries(['']);
    assert.equal(invalid.ok, false);
    if (!invalid.ok) assert.equal(invalid.reason, 'INVALID_ENTRY');
    clearOfflineWorkshopQueue();
  });
});
