import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildProjectJsonBundle,
  buildProjectZipBundle,
  collectAssetRegistryEntriesForExport,
  formatArchiveBytes,
  MUNGIL_PROJECT_ARCHIVE_FORMAT,
  normalizeArchiveAssetPath,
  sanitizeArchiveFilename,
  type ProjectArchiveManifest,
} from '../engine/projectArchiveExport';
import { createPhysicsConfig } from '../engine/engineCore';
import { createProjectDocument, validateAndMigrateProjectDocument } from '../engine/runtime/projectDocument';
import { crc32, parseZipArchive } from '../engine/zipArchive';
import {
  commitImportedProjectArchive,
  type ImportedArchiveAssetRegistryPort,
} from '../engine/projectImporters';

function makeSampleProject() {
  return createProjectDocument({
    projectId: 'proj_archive_demo',
    title: 'Bowo Lantern Citadel',
    genreId: 'action-rpg',
    styleId: 'pixel',
    renderMode: '2.5D',
    physicsMode: 'Arcade',
    perspectiveConnector: '2_5d_parallax',
    targetTier: 'T1',
    entities: [
      {
        id: 'player_bowo',
        name: 'Bowo',
        kind: 'player',
        x: 160,
        y: 240,
        scale: 1,
        rotationDeg: 0,
        visible: true,
        physics: createPhysicsConfig('Default', 'capsule'),
      },
      {
        id: 'crystal_01',
        name: 'Light Shard',
        kind: 'trigger',
        x: 320,
        y: 240,
        scale: 1,
        rotationDeg: 0,
        visible: true,
        physics: createPhysicsConfig('Ghost', 'circle'),
      },
    ],
    eventRules: [
      {
        id: 'rule_collect',
        event: 'on_overlap',
        condition: 'target == trigger',
        action: 'collect_shard',
        enabled: true,
      },
    ],
  });
}

test('buildProjectJsonBundle validates, checksums, and round-trips through validateAndMigrateProjectDocument', () => {
  const doc = makeSampleProject();
  const bundle = buildProjectJsonBundle(doc);

  assert.equal(bundle.filename, 'bowo-lantern-citadel.mungil-project.json');
  assert.equal(bundle.byteLength, bundle.bytes.byteLength);
  assert.match(bundle.crc32Hex, /^[0-9a-f]{8}$/);

  const parsed = JSON.parse(bundle.jsonText) as unknown;
  const restored = validateAndMigrateProjectDocument(parsed);
  assert.equal(restored.ok, true);
  assert.equal(restored.migrated, false);
  assert.equal(restored.doc?.projectId, doc.projectId);
  assert.equal(restored.doc?.title, doc.title);
  assert.equal(restored.doc?.checksum, doc.checksum);
  assert.equal(restored.doc?.entities.length, 2);
});

test('buildProjectZipBundle packages manifest.json + project.json cleanly when zero assets exist', async () => {
  const doc = makeSampleProject();
  const zipBundle = buildProjectZipBundle({
    doc,
    exportedAt: '2026-12-11T00:00:00.000Z',
  });

  assert.equal(zipBundle.filename, 'bowo-lantern-citadel.mungil-bundle.zip');
  assert.equal(zipBundle.entryCount, 2);
  assert.equal(zipBundle.assetCount, 0);
  assert.equal(zipBundle.totalAssetBytes, 0);

  const entries = await parseZipArchive(zipBundle.archiveBytes);
  assert.deepEqual(entries.map((entry) => entry.path), ['manifest.json', 'project.json']);

  const decoder = new TextDecoder();
  const manifest = JSON.parse(decoder.decode(entries[0]!.bytes)) as ProjectArchiveManifest;
  assert.equal(manifest.format, MUNGIL_PROJECT_ARCHIVE_FORMAT);
  assert.equal(manifest.projectChecksum, doc.checksum);
  assert.equal(manifest.assetCount, 0);
  assert.equal(manifest.exportedAt, '2026-12-11T00:00:00.000Z');

  const restoredDoc = validateAndMigrateProjectDocument(JSON.parse(decoder.decode(entries[1]!.bytes)));
  assert.equal(restoredDoc.ok, true);
  assert.equal(restoredDoc.doc?.title, 'Bowo Lantern Citadel');
});

test('buildProjectZipBundle packages binary assets deterministically and preserves exact CRC32 round-trip', async () => {
  const doc = makeSampleProject();
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
  const glbBytes = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 12, 0, 0, 0]);
  const wavBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 16, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]);

  const zipBundle = buildProjectZipBundle({
    doc,
    assets: [
      { path: 'models/citadel.glb', bytes: glbBytes, mime: 'model/gltf-binary', category: '3D' },
      { path: 'assets/sprites/bowo.png', bytes: pngBytes, mime: 'image/png', category: 'Image' },
      { path: 'audio/shard.wav', bytes: wavBytes, mime: 'audio/wav', category: 'Audio' },
    ],
    exportedAt: '2026-12-11T00:00:00.000Z',
  });

  assert.equal(zipBundle.entryCount, 5);
  assert.equal(zipBundle.assetCount, 3);
  assert.equal(zipBundle.totalAssetBytes, pngBytes.byteLength + glbBytes.byteLength + wavBytes.byteLength);

  const parsed = await parseZipArchive(zipBundle.archiveBytes);
  assert.deepEqual(
    parsed.map((entry) => entry.path),
    [
      'assets/audio/shard.wav',
      'assets/models/citadel.glb',
      'assets/sprites/bowo.png',
      'manifest.json',
      'project.json',
    ],
  );

  const byPath = new Map(parsed.map((entry) => [entry.path, entry]));
  assert.deepEqual(byPath.get('assets/sprites/bowo.png')?.bytes, pngBytes);
  assert.equal(byPath.get('assets/models/citadel.glb')?.crc32, crc32(glbBytes));
  assert.equal(byPath.get('assets/audio/shard.wav')?.crc32, crc32(wavBytes));
});

test('archive exporter rejects path traversal, Windows device names, duplicate paths, and prototype-polluting keys', () => {
  const doc = makeSampleProject();

  assert.throws(() => normalizeArchiveAssetPath('../etc/passwd'), /ARCHIVE_INVALID_ASSET_PATH/);
  assert.throws(() => normalizeArchiveAssetPath('models\\hero.glb'), /ARCHIVE_INVALID_ASSET_PATH/);
  assert.throws(() => normalizeArchiveAssetPath('con.png'), /ARCHIVE_INVALID_ASSET_PATH/);
  assert.throws(() => normalizeArchiveAssetPath('sprites/aux.webp'), /ARCHIVE_INVALID_ASSET_PATH/);
  assert.equal(sanitizeArchiveFilename('nul'), 'nul-bundle');
  assert.equal(formatArchiveBytes(2048), '2.0 KB');

  assert.throws(
    () =>
      buildProjectZipBundle({
        doc,
        assets: [
          { path: 'sprites/hero.png', bytes: new Uint8Array([1, 2, 3]) },
          { path: 'sprites/HERO.png', bytes: new Uint8Array([4, 5, 6]) },
        ],
      }),
    /ARCHIVE_DUPLICATE_ASSET_PATH/,
  );

  const poisoned = JSON.parse('{"__proto__":{"polluted":true},"entities":[]}') as unknown as ReturnType<
    typeof makeSampleProject
  >;
  assert.throws(() => buildProjectJsonBundle(poisoned), /ARCHIVE_UNSAFE_PROJECT_KEYS/);
});

test('collectAssetRegistryEntriesForExport reads metadata first and enforces memory budgets on-demand', async () => {
  const loadedIds: string[] = [];
  const collected = await collectAssetRegistryEntriesForExport({
    maxAssets: 2,
    maxTotalBytes: 100,
    listMetadata: async () => [
      {
        id: 'id_b',
        path: 'sprites/hero.png',
        name: 'hero.png',
        category: 'Image',
        mime: 'image/png',
        size: 60,
        createdAt: '2026-12-11T00:00:00.000Z',
        updatedAt: '2026-12-11T00:00:00.000Z',
      },
      {
        id: 'id_a',
        path: 'audio/jump.wav',
        name: 'jump.wav',
        category: 'Audio',
        mime: 'audio/wav',
        size: 50,
        createdAt: '2026-12-11T00:00:00.000Z',
        updatedAt: '2026-12-11T00:00:00.000Z',
      },
      {
        id: 'id_bad',
        path: '../escape.bin',
        name: 'escape.bin',
        category: 'Other',
        mime: 'application/octet-stream',
        size: 8,
        createdAt: '2026-12-11T00:00:00.000Z',
        updatedAt: '2026-12-11T00:00:00.000Z',
      },
    ],
    readBytes: async (id) => {
      loadedIds.push(id);
      if (id === 'id_a') return new Uint8Array(50).fill(7);
      if (id === 'id_b') return new Uint8Array(60).fill(9);
      return null;
    },
  });

  // Sorted order: '../escape.bin' rejected before reading bytes; 'audio/jump.wav' loaded (50 <= 100);
  // 'sprites/hero.png' (60) skipped before loading because 50 + 60 > 100!
  assert.deepEqual(loadedIds, ['id_a']);
  assert.equal(collected.assets.length, 1);
  assert.equal(collected.totalBytes, 50);
  assert.equal(collected.skippedAssets.length, 2);
  assert.equal(collected.skippedAssets[0]?.reason, 'INVALID_ASSET_PATH');
  assert.equal(collected.skippedAssets[1]?.reason, 'EXCEEDS_ARCHIVE_BYTE_BUDGET');
});

test('exportProjectArchiveWithProgress reports ordered progress phases and accurate summary for JSON and ZIP', async () => {
  const {
    computeArchiveExportPercent,
    exportProjectArchiveWithProgress,
  } = await import('../engine/projectArchiveExport');

  assert.equal(computeArchiveExportPercent('preparing'), 10);
  assert.equal(computeArchiveExportPercent('collecting_assets', 1, 2), 45);
  assert.equal(computeArchiveExportPercent('packaging_zip'), 85);
  assert.equal(computeArchiveExportPercent('downloading'), 95);
  assert.equal(computeArchiveExportPercent('complete'), 100);

  const doc = makeSampleProject();
  const jsonPhases: string[] = [];
  const jsonPercents: number[] = [];
  let downloadedFile = '';
  const jsonSummary = await exportProjectArchiveWithProgress({
    doc,
    format: 'json',
    onProgress: (p) => {
      jsonPhases.push(p.phase);
      jsonPercents.push(p.percent);
    },
    downloadFn: (filename) => {
      downloadedFile = filename;
      return true;
    },
  });

  assert.equal(jsonSummary.format, 'json');
  assert.equal(jsonSummary.filename, 'bowo-lantern-citadel.mungil-project.json');
  assert.equal(downloadedFile, jsonSummary.filename);
  assert.equal(jsonSummary.downloaded, true);
  assert.deepEqual(jsonPhases, ['preparing', 'downloading', 'complete']);
  assert.deepEqual(jsonPercents, [10, 95, 100]);

  const zipPhases: string[] = [];
  const zipPercents: number[] = [];
  const zipSummary = await exportProjectArchiveWithProgress({
    doc,
    format: 'zip',
    includeVaultAssets: true,
    collectOptions: {
      listMetadata: async () => [
        {
          id: 'asset_1',
          path: 'sprites/bowo.png',
          name: 'bowo.png',
          category: 'Image',
          mime: 'image/png',
          size: 4,
          createdAt: '2026-12-11T00:00:00.000Z',
          updatedAt: '2026-12-11T00:00:00.000Z',
        },
      ],
      readBytes: async () => new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
    },
    onProgress: (p) => {
      zipPhases.push(p.phase);
      zipPercents.push(p.percent);
    },
    downloadFn: () => true,
  });

  assert.equal(zipSummary.format, 'zip');
  assert.equal(zipSummary.entryCount, 3);
  assert.equal(zipSummary.assetCount, 1);
  assert.deepEqual(zipPhases, [
    'preparing',
    'collecting_assets',
    'collecting_assets',
    'packaging_zip',
    'downloading',
    'complete',
  ]);
  assert.equal(zipPercents[0], 10);
  assert.equal(zipPercents.at(-1), 100);
});

test('archive export honors AbortSignal mid-collection and prevents download dispatch', async () => {
  const { exportProjectArchiveWithProgress } = await import('../engine/projectArchiveExport');
  const controller = new AbortController();
  let downloaded = false;
  let reads = 0;

  await assert.rejects(
    () =>
      exportProjectArchiveWithProgress({
        doc: makeSampleProject(),
        format: 'zip',
        signal: controller.signal,
        collectOptions: {
          listMetadata: async () => [
            {
              id: 'asset_1',
              path: 'sprites/a.png',
              name: 'a.png',
              category: 'Image',
              mime: 'image/png',
              size: 4,
              createdAt: '2026-12-11T00:00:00.000Z',
              updatedAt: '2026-12-11T00:00:00.000Z',
            },
            {
              id: 'asset_2',
              path: 'sprites/b.png',
              name: 'b.png',
              category: 'Image',
              mime: 'image/png',
              size: 4,
              createdAt: '2026-12-11T00:00:00.000Z',
              updatedAt: '2026-12-11T00:00:00.000Z',
            },
          ],
          readBytes: async () => {
            reads += 1;
            controller.abort();
            return new Uint8Array([1, 2, 3, 4]);
          },
        },
        downloadFn: () => {
          downloaded = true;
          return true;
        },
      }),
    /ARCHIVE_EXPORT_ABORTED/,
  );

  assert.equal(reads, 1);
  assert.equal(downloaded, false);
});

test('importExternalEngineProjectBytesAsync round-trips .mungil-bundle.zip and rejects tampered archives', async () => {
  const { createZipArchive } = await import('../engine/zipArchive');
  const {
    SUPPORTED_ENGINE_FORMATS,
    importExternalEngineProjectBytes,
    importExternalEngineProjectBytesAsync,
    importExternalEngineProjectFile,
  } = await import('../engine/projectImporters');

  const mungilFmt = SUPPORTED_ENGINE_FORMATS.find((fmt) => fmt.id === 'mungil');
  assert.ok(mungilFmt?.extensions.includes('.mungil-bundle.zip'));

  const doc = makeSampleProject();
  const spriteBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 8, 7, 6]);
  const audioBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 12, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]);
  const bundle = buildProjectZipBundle({
    doc,
    assets: [
      { path: 'sprites/bowo.png', bytes: spriteBytes, mime: 'image/png', category: 'Image' },
      { path: 'audio/jump.wav', bytes: audioBytes, mime: 'audio/wav', category: 'Audio' },
    ],
    exportedAt: '2026-12-12T00:00:00.000Z',
  });

  // Sync entrypoint directs ZIP callers cleanly to async importer instead of UTF-8 error
  const syncRes = importExternalEngineProjectBytes(bundle.archiveBytes, bundle.filename);
  assert.equal(syncRes.ok, false);
  if (!syncRes.ok) {
    assert.equal(syncRes.error, 'USE_ASYNC_ZIP_ARCHIVE_IMPORTER');
  }

  // Async round-trip verifies project document + every asset payload + CRC32
  const asyncRes = await importExternalEngineProjectBytesAsync(bundle.archiveBytes, bundle.filename);
  assert.equal(asyncRes.ok, true);
  if (asyncRes.ok) {
    assert.equal(asyncRes.engineId, 'mungil');
    assert.equal(asyncRes.projectDocument.checksum, doc.checksum);
    assert.equal(asyncRes.projectDocument.title, doc.title);
    assert.equal(asyncRes.importedArchiveAssets?.length, 2);
    assert.deepEqual(asyncRes.importedArchiveAssets?.[0]?.bytes, audioBytes);
    assert.deepEqual(asyncRes.importedArchiveAssets?.[1]?.bytes, spriteBytes);
    assert.equal(asyncRes.importedArchiveAssets?.[1]?.mime, 'image/png');
    assert.equal(asyncRes.importedArchiveAssets?.[1]?.category, 'Image');
  }

  // File wrapper round-trip
  if (typeof File !== 'undefined') {
    const fileCopy = new Uint8Array(bundle.archiveBytes.byteLength);
    fileCopy.set(bundle.archiveBytes);
    const zipFile = new File([fileCopy.buffer], bundle.filename, { type: 'application/zip' });
    const fileRes = await importExternalEngineProjectFile(zipFile);
    assert.equal(fileRes.ok, true);
    if (fileRes.ok) {
      assert.equal(fileRes.importedArchiveAssets?.length, 2);
    }
  }

  const encoder = new TextEncoder();
  const projectBytes = buildProjectJsonBundle(doc).bytes;

  // Tamper 1: missing manifest.json
  const missingManifestZip = createZipArchive([{ path: 'project.json', bytes: projectBytes }]);
  const missingManifestRes = await importExternalEngineProjectBytesAsync(missingManifestZip, 'broken.mungil-bundle.zip');
  assert.deepEqual(missingManifestRes, { ok: false, error: 'ARCHIVE_MISSING_REQUIRED_FILES' });

  // Tamper 2: mismatched projectChecksum
  const badChecksumManifest = { ...bundle.manifest, projectChecksum: '00000000' };
  const badChecksumZip = createZipArchive([
    { path: 'manifest.json', bytes: encoder.encode(JSON.stringify(badChecksumManifest)) },
    { path: 'project.json', bytes: projectBytes },
    { path: 'assets/audio/jump.wav', bytes: audioBytes },
    { path: 'assets/sprites/bowo.png', bytes: spriteBytes },
  ]);
  const badChecksumRes = await importExternalEngineProjectBytesAsync(badChecksumZip, 'tampered.mungil-bundle.zip');
  assert.deepEqual(badChecksumRes, { ok: false, error: 'ARCHIVE_CHECKSUM_MISMATCH' });

  // Tamper 3: mismatched asset CRC32
  const badCrcManifest = {
    ...bundle.manifest,
    assets: bundle.manifest.assets.map((item, idx) =>
      idx === 0 ? { ...item, crc32: 'deadbeef' } : item
    ),
  };
  const badCrcZip = createZipArchive([
    { path: 'manifest.json', bytes: encoder.encode(JSON.stringify(badCrcManifest)) },
    { path: 'project.json', bytes: projectBytes },
    { path: 'assets/audio/jump.wav', bytes: audioBytes },
    { path: 'assets/sprites/bowo.png', bytes: spriteBytes },
  ]);
  const badCrcRes = await importExternalEngineProjectBytesAsync(badCrcZip, 'bad-crc.mungil-bundle.zip');
  assert.deepEqual(badCrcRes, { ok: false, error: 'ARCHIVE_ASSET_CRC_MISMATCH' });

  // Tamper 4: undeclared extra entry in ZIP
  const extraEntryZip = createZipArchive([
    { path: 'manifest.json', bytes: encoder.encode(JSON.stringify(bundle.manifest)) },
    { path: 'project.json', bytes: projectBytes },
    { path: 'assets/audio/jump.wav', bytes: audioBytes },
    { path: 'assets/sprites/bowo.png', bytes: spriteBytes },
    { path: 'assets/extra/rogue.bin', bytes: new Uint8Array([1, 2, 3, 4]) },
  ]);
  const extraEntryRes = await importExternalEngineProjectBytesAsync(extraEntryZip, 'extra.mungil-bundle.zip');
  assert.deepEqual(extraEntryRes, { ok: false, error: 'ARCHIVE_UNDECLARED_ZIP_ENTRY' });

  // Tamper 5: prototype-polluting manifest key
  const poisonedManifestZip = createZipArchive([
    { path: 'manifest.json', bytes: encoder.encode('{"__proto__":{"polluted":true},"format":"mungil-project-archive-v1"}') },
    { path: 'project.json', bytes: projectBytes },
  ]);
  const poisonedRes = await importExternalEngineProjectBytesAsync(poisonedManifestZip, 'poisoned.mungil-bundle.zip');
  assert.deepEqual(poisonedRes, { ok: false, error: 'ARCHIVE_UNSAFE_MANIFEST_KEYS' });
});


function createInMemoryArchiveRegistry(): {
  port: ImportedArchiveAssetRegistryPort;
  bytes: Map<string, Uint8Array>;
  setReadbackMismatch(value: boolean): void;
} {
  const bytes = new Map<string, Uint8Array>();
  let readbackMismatch = false;
  const port: ImportedArchiveAssetRegistryPort = {
    isAvailable: () => true,
    listMetadata: async () => [...bytes.entries()].map(([path, value]) => ({
      id: path,
      path,
      name: path.slice(path.lastIndexOf('/') + 1),
      category: 'Image' as const,
      mime: 'image/png',
      size: value.byteLength,
      createdAt: '',
      updatedAt: '',
    })),
    readBytes: async (path) => {
      if (readbackMismatch) return null;
      return bytes.get(path)?.slice() ?? null;
    },
    save: async (records) => {
      for (const record of records) {
        if (bytes.has(record.path)) throw new Error('ASSET_REGISTRY_PATH_EXISTS');
      }
      for (const record of records) bytes.set(record.path, record.bytes.slice());
    },
    remove: async (paths) => {
      for (const path of paths) bytes.delete(path);
    },
  };
  return {
    port,
    bytes,
    setReadbackMismatch: (value) => { readbackMismatch = value; },
  };
}

function importedArchiveAsset(path = 'sprites/player.png', data = [1, 2, 3, 4], category = 'Image', mime = 'image/png') {
  const bytes = Uint8Array.from(data);
  return {
    path,
    mime,
    category,
    bytes,
    crc32: crc32(bytes).toString(16).padStart(8, '0'),
  };
}

test('project archive import persists exact asset bytes before committing the project document', async () => {
  const registry = createInMemoryArchiveRegistry();
  const assetA = importedArchiveAsset('sprites/player.png', [1, 2, 3, 4]);
  const assetB = importedArchiveAsset('audio/theme.wav', [5, 6, 7, 8, 9], 'Audio', 'audio/wav');
  let documentCommitted = false;

  await commitImportedProjectArchive(
    [assetA, assetB],
    () => {
      documentCommitted = true;
      return { ok: true };
    },
    registry.port,
  );

  assert.equal(documentCommitted, true);
  assert.deepEqual([...registry.bytes.keys()].sort(), [
    'audio/theme.wav',
    'sprites/player.png',
  ]);
  assert.deepEqual(registry.bytes.get(assetA.path), assetA.bytes);
  assert.deepEqual(registry.bytes.get(assetB.path), assetB.bytes);
});

test('project archive import rolls back newly written assets when project document persistence fails', async () => {
  const registry = createInMemoryArchiveRegistry();
  let documentCommitCalls = 0;

  await assert.rejects(
    commitImportedProjectArchive(
      [importedArchiveAsset()],
      () => {
        documentCommitCalls += 1;
        return { ok: false, reason: 'PROJECT_DOCUMENT_QUOTA_EXCEEDED' };
      },
      registry.port,
    ),
    /PROJECT_DOCUMENT_QUOTA_EXCEEDED/,
  );

  assert.equal(documentCommitCalls, 1);
  assert.equal(registry.bytes.size, 0);
});

test('project archive import refuses existing path collisions without overwriting assets', async () => {
  const registry = createInMemoryArchiveRegistry();
  const existingBytes = Uint8Array.from([9, 9, 9]);
  registry.bytes.set('sprites/Player.png', existingBytes);
  let saveCalls = 0;
  const save = registry.port.save;
  registry.port.save = async (records) => {
    saveCalls += 1;
    await save(records);
  };

  await assert.rejects(
    commitImportedProjectArchive(
      [importedArchiveAsset('sprites/player.png')],
      () => ({ ok: true }),
      registry.port,
    ),
    /ARCHIVE_ASSET_PATH_EXISTS/,
  );

  assert.equal(saveCalls, 0);
  assert.deepEqual(registry.bytes.get('sprites/Player.png'), existingBytes);
});

test('project archive import verifies read-back and removes bytes if the registry write is incomplete', async () => {
  const registry = createInMemoryArchiveRegistry();
  registry.setReadbackMismatch(true);

  await assert.rejects(
    commitImportedProjectArchive(
      [importedArchiveAsset()],
      () => ({ ok: true }),
      registry.port,
    ),
    /ARCHIVE_ASSET_REGISTRY_VERIFY_FAILED/,
  );

  assert.equal(registry.bytes.size, 0);
});

test('project archive import rejects corrupted asset CRC before registry mutation', async () => {
  const registry = createInMemoryArchiveRegistry();
  const asset = importedArchiveAsset();
  asset.crc32 = '00000000';

  await assert.rejects(
    commitImportedProjectArchive(
      [asset],
      () => ({ ok: true }),
      registry.port,
    ),
    /ARCHIVE_ASSET_CRC_MISMATCH/,
  );

  assert.equal(registry.bytes.size, 0);
});


test('project archive import is idempotent for byte-identical existing registry assets', async () => {
  const registry = createInMemoryArchiveRegistry();
  const asset = importedArchiveAsset();
  registry.bytes.set(asset.path, asset.bytes.slice());
  let saveCalls = 0;
  const save = registry.port.save;
  registry.port.save = async (records) => {
    saveCalls += 1;
    await save(records);
  };

  let documentCommitted = false;
  await commitImportedProjectArchive(
    [asset],
    () => {
      documentCommitted = true;
      return { ok: true };
    },
    registry.port,
  );

  assert.equal(documentCommitted, true);
  assert.equal(saveCalls, 0);
  assert.deepEqual(registry.bytes.get(asset.path), asset.bytes);
});


test('default project ZIP export is byte-deterministic across asset and skipped-item order', async () => {
  const doc = makeSampleProject();
  const assets = [
    { path: 'sprites/zeta.png', bytes: new Uint8Array([9, 8, 7]), mime: 'image/png', category: 'Image' },
    { path: 'audio/alpha.wav', bytes: new Uint8Array([1, 2, 3, 4]), mime: 'audio/wav', category: 'Audio' },
  ];
  const skippedAssets = [
    { path: 'textures/zeta.ktx', reason: 'UNSUPPORTED_FORMAT', size: 30 },
    { path: 'models/alpha.fbx', reason: 'PARSER_NOT_AVAILABLE', size: 40 },
  ];

  const first = buildProjectZipBundle({ doc, assets, skippedAssets });
  const second = buildProjectZipBundle({
    doc,
    assets: [...assets].reverse(),
    skippedAssets: [...skippedAssets].reverse(),
  });

  assert.deepEqual(first.archiveBytes, second.archiveBytes);
  assert.equal(first.manifest.exportedAt, doc.updatedAt);
  assert.deepEqual(first.manifest.assets.map((asset) => asset.path), [
    'assets/audio/alpha.wav',
    'assets/sprites/zeta.png',
  ]);
  assert.deepEqual(first.manifest.skippedAssets.map((asset) => asset.path), [
    'models/alpha.fbx',
    'textures/zeta.ktx',
  ]);

  const entries = await parseZipArchive(first.archiveBytes);
  const manifestEntry = entries.find((entry) => entry.path === 'manifest.json');
  assert.ok(manifestEntry);
  const manifest = JSON.parse(new TextDecoder().decode(manifestEntry.bytes)) as ProjectArchiveManifest;
  assert.equal(manifest.exportedAt, doc.updatedAt);
});
