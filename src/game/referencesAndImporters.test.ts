import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ASSET_REFERENCE_CATALOG,
  OPEN_CC0_REFERENCE_HUBS,
  getReferencePreviewSvgDataUrl,
  searchAssetReferences,
  synthesizeReferenceAssetBytes,
} from '../engine/assetReferences';
import { preflightGltf } from '../engine/gltfPreflight';
import {
  SUPPORTED_ENGINE_FORMATS,
  importExternalEngineProjectBytes,
} from '../engine/projectImporters';

const encoder = new TextEncoder();

test('Asset Reference Library filters accurately by query and category', () => {
  assert.ok(ASSET_REFERENCE_CATALOG.length >= 16);
  assert.ok(OPEN_CC0_REFERENCE_HUBS.length >= 6);
  assert.ok(OPEN_CC0_REFERENCE_HUBS.some((hub) => hub.id === 'polyhaven' && hub.license === 'CC0 1.0'));
  assert.ok(OPEN_CC0_REFERENCE_HUBS.some((hub) => hub.id === 'ambientcg' && hub.license === 'CC0 1.0 Universal'));

  const paladinHits = searchAssetReferences('paladin', 'all');
  assert.ok(paladinHits.some((item) => item.id === 'ref_2d_lantern_paladin'));
  assert.ok(paladinHits.some((item) => item.id === 'ref_3d_paladin_glb'));

  const audioOnly = searchAssetReferences('', 'audio');
  assert.ok(audioOnly.length >= 3);
  assert.ok(audioOnly.every((item) => item.category === 'audio'));

  const threeDOnly = searchAssetReferences('crate', '3d');
  assert.equal(threeDOnly.length, 1);
  assert.equal(threeDOnly[0]?.slotId, '3d_prop');
});

test('Asset Reference Synthesizer builds valid SVG, binary GLB 2.0 (passing glTF preflight), and RIFF WAV bytes', () => {
  for (const item of ASSET_REFERENCE_CATALOG) {
    const preview = getReferencePreviewSvgDataUrl(item);
    assert.ok(preview.startsWith('data:image/svg+xml;utf8,'));

    const out = synthesizeReferenceAssetBytes(item.id);
    assert.ok(out.bytes.byteLength > 32, `${item.id} should synthesize non-empty bytes`);
    assert.equal(out.inspected.mime, out.mime);

    if (item.formatLabel === 'GLB 2.0') {
      assert.equal(out.mime, 'model/gltf-binary');
      assert.ok(out.gltfPreflight?.ok, `${item.id} GLB must pass preflightGltf`);
      assert.ok((out.gltfPreflight?.stats.estimatedTriangles ?? 0) >= 12, `${item.id} GLB must have triangle geometry`);
    } else if (item.formatLabel === 'SVG') {
      assert.equal(out.mime, 'image/svg+xml');
      const svgText = new TextDecoder().decode(out.bytes);
      assert.ok(!/<script/i.test(svgText));
    } else {
      assert.equal(out.mime, 'audio/wav');
      assert.equal(String.fromCharCode(out.bytes[0]!, out.bytes[1]!, out.bytes[2]!, out.bytes[3]!), 'RIFF');
      assert.equal(String.fromCharCode(out.bytes[8]!, out.bytes[9]!, out.bytes[10]!, out.bytes[11]!), 'WAVE');
    }
  }
});

test('Universal Game Engine Project Importer supports 11 popular game engines and rejects corrupt files', () => {
  assert.ok(SUPPORTED_ENGINE_FORMATS.length >= 11);

  // 1. Godot .tscn
  const godotScene = `[gd_scene load_steps=2 format=3]
[node name="CrystalTemple" type="Node2D"]
[node name="HeroPlayer" type="CharacterBody2D" parent="."]
position = Vector2(180, 240)
[node name="IceSlimeEnemy" type="CharacterBody2D" parent="."]
position = Vector2(560, 220)
[node name="StonePlatform" type="StaticBody2D" parent="."]
position = Vector2(400, 300)
`;
  const godotRes = importExternalEngineProjectBytes(encoder.encode(godotScene), 'CrystalTemple.tscn');
  assert.equal(godotRes.ok, true);
  if (godotRes.ok) {
    assert.equal(godotRes.engineId, 'godot');
    assert.ok(godotRes.stats.players >= 1);
    assert.ok(godotRes.stats.enemies >= 1);
    assert.ok(godotRes.stats.platforms >= 1);
  }

  // 2. Godot project.godot
  const godotCfg = `config_version=5
[application]
config/name="Skyward Lantern Godot"
run/main_scene="res://Main.tscn"`;
  const godotCfgRes = importExternalEngineProjectBytes(encoder.encode(godotCfg), 'project.godot');
  assert.equal(godotCfgRes.ok, true);
  if (godotCfgRes.ok) {
    assert.equal(godotCfgRes.projectDocument.title, 'Skyward Lantern Godot');
  }

  // 3. Unity .unity YAML
  const unityScene = `%YAML 1.1
--- !u!1 &1
GameObject:
  m_Name: PlayerHero
--- !u!4 &2
Transform:
  m_GameObject: {fileID: 1}
  m_LocalPosition: {x: -4, y: 0, z: 2}
--- !u!1 &3
GameObject:
  m_Name: DarkSentinelBoss
--- !u!4 &4
Transform:
  m_GameObject: {fileID: 3}
  m_LocalPosition: {x: 6, y: 0, z: -3}`;
  const unityRes = importExternalEngineProjectBytes(encoder.encode(unityScene), 'Citadel.unity');
  assert.equal(unityRes.ok, true);
  if (unityRes.ok) {
    assert.equal(unityRes.engineId, 'unity');
    assert.equal(unityRes.preferredDimension, '3D');
    assert.ok(unityRes.stats.enemies >= 1);
  }

  // 4. Unreal Engine .uproject & .t3d
  const uproject = JSON.stringify({
    FileVersion: 3,
    EngineAssociation: '5.4',
    Modules: [{ Name: 'SunlitKingdom', Type: 'Runtime' }],
  });
  const unrealJsonRes = importExternalEngineProjectBytes(encoder.encode(uproject), 'SunlitKingdom.uproject');
  assert.equal(unrealJsonRes.ok, true);
  if (unrealJsonRes.ok) {
    assert.equal(unrealJsonRes.engineId, 'unreal');
    assert.equal(unrealJsonRes.preferredDimension, '3D');
  }

  const unrealT3d = `Begin Map
  Begin Level
    Begin Actor Class=/Script/Engine.Character Name=HeroCharacter
      RelativeLocation=(X=-200.0,Y=100.0,Z=0.0)
    End Actor
    Begin Actor Class=/Script/Engine.Pawn Name=GolemGuard
      RelativeLocation=(X=350.0,Y=-120.0,Z=0.0)
    End Actor
  End Level
End Map`;
  const unrealT3dRes = importExternalEngineProjectBytes(encoder.encode(unrealT3d), 'Level01.t3d');
  assert.equal(unrealT3dRes.ok, true);
  if (unrealT3dRes.ok) {
    assert.equal(unrealT3dRes.engineId, 'unreal');
    assert.ok(unrealT3dRes.stats.total >= 2);
  }

  // 5. RPG Maker MZ System.json & Map001.json
  const rpgMap = JSON.stringify({
    displayName: 'Eldergrove Town',
    width: 24,
    height: 15,
    events: [
      null,
      { id: 1, name: 'EV_SlimeGuard', x: 14, y: 8 },
      { id: 2, name: 'EV_HealingChest', x: 6, y: 4 },
    ],
  });
  const rpgRes = importExternalEngineProjectBytes(encoder.encode(rpgMap), 'Map001.json');
  assert.equal(rpgRes.ok, true);
  if (rpgRes.ok) {
    assert.equal(rpgRes.engineId, 'rpgmaker');
    assert.ok(rpgRes.stats.enemies >= 1);
    assert.ok(rpgRes.stats.pickups >= 1);
  }

  // 6. GDevelop 5 game.json
  const gdJson = JSON.stringify({
    properties: { name: 'Neon Courier GD' },
    layouts: [
      {
        name: 'Stage1',
        instances: [
          { name: 'PlayerHero', x: 110, y: 260 },
          { name: 'DroneEnemy', x: 600, y: 200 },
        ],
      },
    ],
  });
  const gdRes = importExternalEngineProjectBytes(encoder.encode(gdJson), 'game.json');
  assert.equal(gdRes.ok, true);
  if (gdRes.ok) {
    assert.equal(gdRes.engineId, 'gdevelop');
    assert.equal(gdRes.projectDocument.title, 'Neon Courier GD');
  }

  // 7. Construct 3 .c3proj
  const c3Json = JSON.stringify({
    projectFormatVersion: 1,
    name: 'Construct Sky Citadel',
    objectTypes: { items: ['HeroSprite', 'SentinelBoss', 'CrystalShard'] },
  });
  const c3Res = importExternalEngineProjectBytes(encoder.encode(c3Json), 'SkyCitadel.c3proj');
  assert.equal(c3Res.ok, true);
  if (c3Res.ok) {
    assert.equal(c3Res.engineId, 'construct3');
    assert.ok(c3Res.stats.total >= 3);
  }

  // 8. Tiled .tmx XML & .tmj JSON
  const tmx = `<map version="1.10" orientation="orthogonal" width="30" height="17" tilewidth="32" tileheight="32">
    <objectgroup name="Spawns">
      <object id="1" name="PlayerSpawn" type="player" x="120" y="250" width="32" height="40"/>
      <object id="2" name="GoblinScout" type="enemy" x="510" y="280" width="32" height="32"/>
    </objectgroup>
  </map>`;
  const tmxRes = importExternalEngineProjectBytes(encoder.encode(tmx), 'Ruins.tmx');
  assert.equal(tmxRes.ok, true);
  if (tmxRes.ok) {
    assert.equal(tmxRes.engineId, 'tiled');
    assert.ok(tmxRes.stats.players >= 1 && tmxRes.stats.enemies >= 1);
  }

  // 9. Ren'Py .rpy & LÖVE2D conf.lua
  const rpy = `define e = Character("Eileen Hero")\nlabel start:\n  "Welcome to Lantern Shrine"`;
  const rpyRes = importExternalEngineProjectBytes(encoder.encode(rpy), 'script.rpy');
  assert.equal(rpyRes.ok, true);
  if (rpyRes.ok) assert.equal(rpyRes.engineId, 'renpy');

  const loveLua = `function love.conf(t)\n  t.window.title = "Love2D Micro Quest"\n  t.window.width = 960\n  t.window.height = 540\nend`;
  const loveRes = importExternalEngineProjectBytes(encoder.encode(loveLua), 'conf.lua');
  assert.equal(loveRes.ok, true);
  if (loveRes.ok) {
    assert.equal(loveRes.engineId, 'love2d');
    assert.equal(loveRes.projectDocument.title, 'Love2D Micro Quest');
  }

  // 10. Reject malformed / binary garbage safely
  const badRes = importExternalEngineProjectBytes(new Uint8Array([0xff, 0x00, 0xfe, 0x01]), 'broken.bin');
  assert.equal(badRes.ok, false);
});



test('Godot TSCN import preserves bounded read-only hierarchy, resource and signal metadata', () => {
  const source = [
    '[gd_scene format=3 uid="uid://scene_test"]',
    '[ext_resource type="PackedScene" uid="uid://enemy" path="res://Actors/Enemy.tscn" id="1_enemy"]',
    '[sub_resource type="StandardMaterial3D" id="StandardMaterial3D_body"]',
    '[node name="World" type="Node3D" unique_id=100]',
    '[node name="Actors" type="Node3D" parent="." unique_id=101]',
    '[node name="Sentinel" type="CharacterBody3D" parent="Actors" unique_id=102 instance=ExtResource("1_enemy")]',
    '[node name="Camera" type="Camera3D" parent="Actors/Sentinel" unique_id=103]',
    '[connection signal="body_entered" from="Actors/Sentinel/Area3D" to="Actors/Sentinel" method="_on_body_entered"]',
  ].join('\n');
  const result = importExternalEngineProjectBytes(encoder.encode(source), 'World.tscn');
  assert.equal(result.ok, true);
  if (!result.ok) return;

  const analysis = result.sourceAnalysis;
  assert.ok(analysis);
  assert.equal(analysis!.formatVersion, 3);
  assert.equal(analysis!.sceneUid, 'uid://scene_test');
  assert.equal(analysis!.rootNodeName, 'World');
  assert.equal(analysis!.nodeCount, 4);
  assert.equal(analysis!.nodes[2]?.nodePath, 'World/Actors/Sentinel');
  assert.equal(analysis!.nodes[2]?.parentPath, 'Actors');
  assert.equal(analysis!.nodes[2]?.instanceReference, 'ExtResource("1_enemy")');
  assert.equal(analysis!.externalResourceCount, 1);
  assert.equal(analysis!.externalResources[0]?.path, 'res://Actors/Enemy.tscn');
  assert.equal(analysis!.subResourceCount, 1);
  assert.equal(analysis!.subResources[0]?.type, 'StandardMaterial3D');
  assert.equal(analysis!.connectionCount, 1);
  assert.equal(analysis!.connections[0]?.method, '_on_body_entered');
  assert.deepEqual(analysis!.diagnostics, []);
  assert.equal(result.conversionReport.reviewRequired, true);
  assert.ok(result.conversionReport.omittedFeatures.some((feature) => feature.includes('not materialized')));
});

test('Godot TSCN source analysis reports multiple roots and preserves unresolved external paths', () => {
  const malformed = [
    '[gd_scene format=3]',
    '[ext_resource type="Texture2D" path="https://example.invalid/texture.png" id="remote_texture"]',
    '[node name="World" type="Node2D"]',
    '[node name="Child" type="Node2D" parent="Missing"]',
    '[node name="SecondRoot" type="Node2D"]',
  ].join('\n');
  const result = importExternalEngineProjectBytes(encoder.encode(malformed), 'Malformed.tscn');
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.ok(result.sourceAnalysis?.diagnostics.includes('SCENE_ROOT_COUNT_INVALID'));
  assert.equal(result.sourceAnalysis?.externalResources[0]?.path, 'https://example.invalid/texture.png');
  assert.equal(result.sourceAnalysis?.truncated, false);
  assert.equal(result.sourceAnalysis?.truncated, false);
});


test('Godot TSCN hierarchy validation detects unresolved parents when one root is present', () => {
  const source = [
    '[gd_scene format=3]',
    '[node name="World" type="Node2D"]',
    '[node name="Child" type="Node2D" parent="Missing"]',
  ].join('\n');
  const result = importExternalEngineProjectBytes(encoder.encode(source), 'BrokenHierarchy.tscn');
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.ok(result.sourceAnalysis?.diagnostics.includes('UNRESOLVED_NODE_PARENT_PATH'));
});

test('Godot TSCN parser recognizes a scene fixture shaped like the supplied upstream Android sample', () => {
  const source = [
    '[gd_scene format=3 uid="uid://cg3hylang5fxn"]',
    '[ext_resource type="Script" uid="uid://bv6y7in6otgcm" path="res://main.gd" id="1_j0gfq"]',
    '[node name="Main" type="Node2D" unique_id=852911723]',
    'script = ExtResource("1_j0gfq")',
    '[node name="VBoxContainer" type="VBoxContainer" parent="." unique_id=1839352715]',
    '[node name="PluginToastButton" type="Button" parent="VBoxContainer" unique_id=1670434164]',
    '[node name="VibrationButton" type="Button" parent="VBoxContainer" unique_id=648980813]',
    '[node name="GDScriptToastButton" type="Button" parent="VBoxContainer" unique_id=95554078]',
    '[connection signal="pressed" from="VBoxContainer/PluginToastButton" to="." method="_on_plugin_toast_button_pressed"]',
    '[connection signal="pressed" from="VBoxContainer/VibrationButton" to="." method="_on_vibration_button_pressed"]',
    '[connection signal="pressed" from="VBoxContainer/GDScriptToastButton" to="." method="_on_gd_script_toast_button_pressed"]',
  ].join('\n');
  const result = importExternalEngineProjectBytes(encoder.encode(source), 'main.tscn');
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.sourceAnalysis?.rootNodeName, 'Main');
  assert.equal(result.sourceAnalysis?.nodeCount, 5);
  assert.equal(result.sourceAnalysis?.nodes[3]?.nodePath, 'Main/VBoxContainer/VibrationButton');
  assert.equal(result.sourceAnalysis?.externalResourceCount, 1);
  assert.equal(result.sourceAnalysis?.connectionCount, 3);
  assert.deepEqual(result.sourceAnalysis?.diagnostics, []);
});

test('Godot TSCN analysis counts complete scene entries while bounding retained metadata', () => {
  const nodes = ['[gd_scene format=3]', '[node name="Root" type="Node2D"]'];
  for (let index = 0; index < 260; index++) {
    nodes.push('[node name="Node' + index + '" type="Node2D" parent="."]');
  }
  const result = importExternalEngineProjectBytes(encoder.encode(nodes.join('\n')), 'LargeScene.tscn');
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.sourceAnalysis?.nodeCount, 261);
  assert.equal(result.sourceAnalysis?.nodes.length, 256);
  assert.equal(result.sourceAnalysis?.truncated, true);
  assert.ok(result.sourceAnalysis?.diagnostics.includes('NODE_HIERARCHY_VALIDATION_TRUNCATED'));
});

test('GLTF byte preflight blocks remote resources and active image data URIs for safe previews', () => {
  const encodeDocument = (document: unknown) => encoder.encode(JSON.stringify(document));
  const external = encodeDocument({
    asset: { version: '2.0' },
    buffers: [{ byteLength: 4, uri: 'https://attacker.invalid/payload.bin' }],
    images: [{ uri: 'https://attacker.invalid/pixel.png', mimeType: 'image/png' }],
  });
  assert.equal(preflightGltf(external).ok, true, 'non-strict audit mode retains warning-only compatibility');
  const strict = preflightGltf(external, { requireEmbeddedResources: true });
  assert.equal(strict.ok, false);
  assert.ok(strict.issues.some((entry) => entry.code === 'GLTF_EXTERNAL_RESOURCE_REJECTED'));
  assert.ok(strict.issues.some((entry) => entry.code === 'GLTF_IMAGE_URI_UNSAFE'));

  const embeddedRaster = encodeDocument({
    asset: { version: '2.0' },
    images: [{ uri: 'data:image/png;base64,iVBORw0KGgo=', mimeType: 'image/png' }],
  });
  assert.equal(preflightGltf(embeddedRaster, { requireEmbeddedResources: true }).ok, true);

  const activeContent = encodeDocument({
    asset: { version: '2.0' },
    images: [{ uri: 'data:image/svg+xml;base64,PHN2Zz4=', mimeType: 'image/svg+xml' }],
  });
  assert.equal(preflightGltf(activeContent, { requireEmbeddedResources: true }).ok, false);
});


test('cross-engine imports expose an explicit, review-required conversion loss report', () => {
  const source = '<map version="1.10" orientation="orthogonal" width="30" height="17" tilewidth="32" tileheight="32">' +
    '<objectgroup name="Spawns">' +
    '<object id="1" name="PlayerSpawn" type="player" x="120" y="250" width="32" height="40"/>' +
    '<object id="2" name="GoblinScout" type="enemy" x="510" y="280" width="32" height="32"/>' +
    '</objectgroup></map>';
  const result = importExternalEngineProjectBytes(encoder.encode(source), 'Ruins.tmx');
  assert.equal(result.ok, true);
  if (!result.ok) return;

  const report = result.conversionReport;
  assert.equal(report.schemaVersion, '1.0');
  assert.equal(report.fidelity, 'approximate_scene_subset');
  assert.equal(report.reviewRequired, true);
  assert.equal(report.adapterNodeCount, 2);
  assert.equal(report.finalEntityCount, result.projectDocument.entities.length);
  assert.equal(report.normalizationAddedEntityCount, 0);
  assert.equal(report.truncatedAdapterNodeCount, 0);
  assert.ok(report.preservedFields.some((field) => field.includes('entity names')));
  assert.ok(report.normalizationNotes.some((note) => note.includes('960x540')));
  assert.ok(report.omittedFeatures.some((feature) => feature.includes('Tile-layer')));
  assert.ok(report.omittedFeatures.some((feature) => feature.includes('never imported or executed')));

  const descriptor = 'function love.conf(t)\n  t.window.title = "Love2D Micro Quest"\n  t.window.width = 960\n  t.window.height = 540\nend';
  const descriptorResult = importExternalEngineProjectBytes(encoder.encode(descriptor), 'conf.lua');
  assert.equal(descriptorResult.ok, true);
  if (descriptorResult.ok) {
    assert.equal(descriptorResult.conversionReport.fidelity, 'descriptor_scaffold');
    assert.equal(descriptorResult.conversionReport.reviewRequired, true);
    assert.ok(descriptorResult.conversionReport.normalizationAddedEntityCount >= 0);
    assert.ok(descriptorResult.conversionReport.omittedFeatures.some((feature) => feature.includes('Lua module behavior')));
  }
});
