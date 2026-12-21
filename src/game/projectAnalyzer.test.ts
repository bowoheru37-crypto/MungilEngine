import assert from 'node:assert/strict';
import test from 'node:test';
import type { ZipAssetFile } from '../engine/zipArchive';
import { analyzeGameProject } from '../engine/projectAnalyzer';

function asset(path: string, content: string | Uint8Array): ZipAssetFile {
  return { path, bytes: typeof content === 'string' ? new TextEncoder().encode(content) : content, crc32: 0 };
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

test('project analyzer rejects unsafe engine dependency paths without emitting import targets', async () => {
  const report = await analyzeGameProject([
    asset('Unsafe/project.godot', '[application]\\nconfig/name="Unsafe"\\nrun/main_scene="res://../outside.tscn"'),
    asset('Unsafe/Scenes/Main.tscn', '[gd_scene]'),
  ]);
  assert.equal(report.dependencies.length, 0);
  assert.ok(report.warnings.includes('ENGINE_DESCRIPTOR_NOT_FOUND') === false);
});

test('project analyzer rejects unsafe, duplicate and excessive file collections', async () => {
  await assert.rejects(analyzeGameProject([asset('../escape.png', 'x')]), /PROJECT_PATH_UNSAFE/);
  await assert.rejects(analyzeGameProject([asset('a.png', 'x'), asset('A.png', 'y')]), /PROJECT_DUPLICATE_PATH/);
  await assert.rejects(analyzeGameProject(Array.from({ length: 257 }, (_, index) => asset('a' + index + '.png', 'x'))), /PROJECT_FILE_COUNT_LIMIT/);
});
