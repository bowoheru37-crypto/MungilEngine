import assert from 'node:assert/strict';
import test from 'node:test';
import type { ZipAssetFile } from '../engine/zipArchive';
import { analyzeGameProject, analyzeIso9660, extractIso9660Files } from '../engine/projectAnalyzer';

function asset(path: string, content: string | Uint8Array): ZipAssetFile {
  return { path, bytes: typeof content === 'string' ? new TextEncoder().encode(content) : content, crc32: 0 };
}

function writeBoth32(view: DataView, offset: number, value: number): void {
  view.setUint32(offset, value, true);
  view.setUint32(offset + 4, value, false);
}

function writeBoth16(view: DataView, offset: number, value: number): void {
  view.setUint16(offset, value, true);
  view.setUint16(offset + 2, value, false);
}

function isoRecord(identifier: Uint8Array, extentLba: number, size: number, flags: number): Uint8Array {
  const recordLength = 33 + identifier.length + (identifier.length % 2 === 0 ? 1 : 0);
  const record = new Uint8Array(recordLength);
  const view = new DataView(record.buffer);
  view.setUint8(0, recordLength);
  view.setUint8(1, 0);
  writeBoth32(view, 2, extentLba);
  writeBoth32(view, 10, size);
  view.setUint8(25, flags);
  writeBoth16(view, 28, 1);
  view.setUint8(32, identifier.length);
  record.set(identifier, 33);
  return record;
}

function makeIso(): Blob {
  const image = new Uint8Array(40 * 2048);
  const pvd = image.subarray(16 * 2048, 17 * 2048);
  const pvdView = new DataView(pvd.buffer, pvd.byteOffset, pvd.byteLength);
  pvdView.setUint8(0, 1);
  pvd.set(new TextEncoder().encode('CD001'), 1);
  pvdView.setUint8(6, 1);
  pvd.set(new TextEncoder().encode('MUNGIL_TEST'), 40);
  writeBoth32(pvdView, 80, 40);
  writeBoth16(pvdView, 128, 2048);
  const root = isoRecord(new Uint8Array([0]), 20, 2048, 2);
  pvdView.setUint8(156, root.length);
  pvd.set(root, 156);

  const terminator = image.subarray(17 * 2048, 18 * 2048);
  terminator[0] = 255;
  terminator.set(new TextEncoder().encode('CD001'), 1);
  terminator[6] = 1;

  const directory = image.subarray(20 * 2048, 21 * 2048);
  let cursor = 0;
  for (const item of [
    isoRecord(new Uint8Array([0]), 20, 2048, 2),
    isoRecord(new Uint8Array([1]), 20, 2048, 2),
    isoRecord(new TextEncoder().encode('README.TXT;1'), 21, 4, 0),
  ]) {
    directory.set(item, cursor);
    cursor += item.length;
  }
  image.set(new TextEncoder().encode('DATA'), 21 * 2048);
  return new Blob([image]);
}

test('Godot project analysis preserves scenes, res:// edges and creator-owned mappings', async () => {
  const report = await analyzeGameProject([
    asset('MyGame/project.godot', '[application]\nconfig/name="Creator World"\nrun/main_scene="res://Scenes/Main.tscn"\n[config]\nconfig/features=PackedStringArray("4.3", "GL Compatibility")'),
    asset('MyGame/Scenes/Main.tscn', '[gd_scene]\n[ext_resource type="Texture2D" path="res://Art/Hero.png" id="1"]'),
    asset('MyGame/Art/Hero.png', new Uint8Array([1, 2, 3])),
    asset('MyGame/Audio/Theme.ogg', new Uint8Array([4, 5])),
  ]);
  assert.equal(report.engine, 'godot');
  assert.equal(report.projectName, 'Creator World');
  assert.equal(report.engineVersion, '4.3');
  assert.deepEqual(report.scenes, ['MyGame/Scenes/Main.tscn']);
  assert.ok(report.dependencies.some((edge) => edge.targetPath === 'Scenes/Main.tscn' && edge.resolved));
  assert.ok(report.dependencies.some((edge) => edge.targetPath === 'Art/Hero.png' && edge.resolved));
  assert.equal(report.mappingPolicy, 'user-confirmation-required');
  assert.equal(report.sourceMutation, false);
  assert.ok(report.assets.every((entry) => entry.mappingStatus === 'suggested-only'));
});

test('Unity project analysis reads version, build scenes and GUID references', async () => {
  const report = await analyzeGameProject([
    asset('UnityGame/ProjectSettings/ProjectVersion.txt', 'm_EditorVersion: 6000.0.24f1'),
    asset('UnityGame/ProjectSettings/EditorBuildSettings.asset', 'EditorBuildSettings:\n  m_Scenes:\n  - enabled: 1\n    path: Assets/Scenes/Start.unity\n'),
    asset('UnityGame/Assets/Scenes/Start.unity', '--- !u!1\nGameObject:\n  m_Asset: {fileID: 1, guid: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa, type: 3}\n'),
    asset('UnityGame/Assets/Scenes/Start.unity.meta', 'fileFormatVersion: 2\nguid: bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\n'),
    asset('UnityGame/Assets/Art/Hero.png.meta', 'fileFormatVersion: 2\nguid: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n'),
  ]);
  assert.equal(report.engine, 'unity');
  assert.equal(report.engineVersion, '6000.0.24f1');
  assert.ok(report.scenes.some((scene) => scene.endsWith('Start.unity')));
  assert.ok(report.dependencies.some((edge) => edge.kind === 'unity-guid' && edge.resolved));
});

test('Unreal descriptor is identified and opaque package binaries are never deserialized', async () => {
  const report = await analyzeGameProject([
    asset('Island/Island.uproject', JSON.stringify({ EngineAssociation: '5.4', Name: 'Island', Modules: [{ Name: 'Island', Type: 'Runtime' }] })),
    asset('Island/Content/Maps/Main.umap', new Uint8Array([0, 1, 2, 3])),
    asset('Island/Content/Characters/Hero.uasset', new Uint8Array([4, 5, 6])),
  ]);
  assert.equal(report.engine, 'unreal');
  assert.equal(report.engineVersion, '5.4');
  assert.equal(report.projectName, 'Island');
  assert.ok(report.scenes.some((scene) => scene.endsWith('Main.umap')));
  assert.equal(report.unsupportedFiles.length, 2);
});

test('project analyzer rejects unsafe, duplicate and excessive file collections', async () => {
  await assert.rejects(analyzeGameProject([asset('../escape.png', 'x')]), /PROJECT_PATH_UNSAFE/);
  await assert.rejects(analyzeGameProject([asset('a.png', 'x'), asset('A.png', 'y')]), /PROJECT_DUPLICATE_PATH/);
  await assert.rejects(analyzeGameProject(Array.from({ length: 257 }, (_, index) => asset('a' + index + '.png', 'x'))), /PROJECT_FILE_COUNT_LIMIT/);
});

test('ISO-9660 analyzer reports metadata and bounded directory extents', async () => {
  const report = await analyzeIso9660(makeIso());
  assert.equal(report.format, 'ISO-9660 / ECMA-119');
  assert.equal(report.volumeIdentifier, 'MUNGIL_TEST');
  assert.equal(report.logicalBlockBytes, 2048);
  assert.ok(report.files.some((entry) => entry.path === 'README.TXT' && entry.byteLength === 4));
  assert.equal(report.extractionPolicy, 'metadata-only-user-review-required');
  assert.equal(report.drmBypass, false);

  const malformed = new Uint8Array(await makeIso().arrayBuffer());
  malformed[16 * 2048 + 1] = 0;
  await assert.rejects(analyzeIso9660(new Blob([malformed])), /ISO9660_VOLUME_DESCRIPTOR_INVALID/);
});

test('ISO-9660 analyzer rejects endian mismatch and out-of-range directory extents', async () => {
  const malformed = new Uint8Array(await makeIso().arrayBuffer());
  const view = new DataView(malformed.buffer);
  view.setUint32(16 * 2048 + 84, 41, false);
  await assert.rejects(analyzeIso9660(new Blob([malformed])), /ISO9660_VOLUME_SIZE_MISMATCH/);

  const malformedRoot = new Uint8Array(await makeIso().arrayBuffer());
  const pvd = new DataView(malformedRoot.buffer, 16 * 2048, 2048);
  writeBoth32(pvd, 156 + 2, 1000);
  await assert.rejects(analyzeIso9660(new Blob([malformedRoot])), /ISO9660_DIRECTORY_OUT_OF_RANGE/);
});


test('ISO extraction returns only selected in-range files with deterministic export paths', async () => {
  const blob = makeIso();
  const report = await analyzeIso9660(blob);
  const extracted = await extractIso9660Files(blob, report, ['README.TXT']);
  assert.equal(extracted.length, 1);
  assert.equal(extracted[0]!.path, 'iso/README.TXT');
  assert.deepEqual(extracted[0]!.bytes, new TextEncoder().encode('DATA'));
});

test('ISO extraction rejects unselected, excessive, duplicate and unsupported extents', async () => {
  const blob = makeIso();
  const report = await analyzeIso9660(blob);
  await assert.rejects(extractIso9660Files(blob, report, ['NOT_IN_IMAGE.TXT']), /ISO9660_EXTRACTION_UNSUPPORTED_ENTRY/);
  await assert.rejects(extractIso9660Files(blob, report, ['README.TXT', 'README.TXT']), /ISO9660_EXTRACTION_DUPLICATE_SELECTION/);
  await assert.rejects(extractIso9660Files(blob, report, ['README.TXT'], { maxTotalBytes: 2 }), /ISO9660_EXTRACTION_TOTAL_SIZE_LIMIT/);
  const cancelled = new AbortController();
  cancelled.abort();
  await assert.rejects(extractIso9660Files(blob, report, ['README.TXT'], {}, cancelled.signal), /ISO9660_EXTRACTION_CANCELLED/);
});


test('project analyzer validates malformed file records before sorting or decoding', async () => {
  await assert.rejects(analyzeGameProject(null as unknown as readonly ZipAssetFile[]), /PROJECT_INPUT_INVALID/);
  await assert.rejects(
    analyzeGameProject([{ path: undefined, bytes: new Uint8Array([1]), crc32: 0 } as unknown as ZipAssetFile]),
    /PROJECT_INPUT_INVALID/
  );
});

test('ISO directory and file extents cannot point into volume descriptor sectors', async () => {
  const malformed = new Uint8Array(await makeIso().arrayBuffer());
  const pvd = new DataView(malformed.buffer, 16 * 2048, 2048);
  writeBoth32(pvd, 156 + 2, 17);
  await assert.rejects(analyzeIso9660(new Blob([malformed])), /ISO9660_DIRECTORY_OVERLAPS_VOLUME_DESCRIPTORS/);
});


test('ISO selected extraction rejects a tampered traversal path in an untrusted report', async () => {
  const blob = makeIso();
  const report = await analyzeIso9660(blob);
  const source = report.files.find((entry) => entry.path === 'README.TXT')!;
  const forged = { ...report, files: [{ ...source, path: '../escape.txt' }] };
  await assert.rejects(
    extractIso9660Files(blob, forged, ['../escape.txt']),
    /ISO9660_EXTRACTION_PATH_UNSAFE/
  );
});
