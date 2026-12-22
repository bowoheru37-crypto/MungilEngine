import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ART_STYLE_TO_ENGINE,
  ENGINE_TO_ART_STYLE,
  buildStarterAssetSpecs,
  buildTypedImagePrompt,
  generateProceduralSceneAsset,
  generateProceduralSpriteAsset,
  generateProceduralTextureAsset,
  getArtStylePromptDirective,
  getSceneDimensionsForAspect,
  isPixelArtStyleId,
} from './studioImagePipeline.ts';

test('isPixelArtStyleId flags only pixel/retro/raycast as pixel-grid styles', () => {
  assert.equal(isPixelArtStyleId('pixel'), true);
  assert.equal(isPixelArtStyleId('retro'), true);
  assert.equal(isPixelArtStyleId('raycast'), true);

  for (const style of ['anime', 'clay', 'cyberpunk', 'dark', 'flat', 'watercolor', 'isometric', 'vector', 'realistis'] as const) {
    assert.equal(isPixelArtStyleId(style), false, `${style} must not be forced into pixel-grid`);
    assert.match(getArtStylePromptDirective(style), /NO pixel grid/i);
  }
});

test('ART_STYLE_TO_ENGINE maps every studio art style cleanly to a valid engine style id', () => {
  for (const [artStyle, engineId] of Object.entries(ART_STYLE_TO_ENGINE)) {
    assert.ok(engineId in ENGINE_TO_ART_STYLE, `unmapped engine id ${engineId} for ${artStyle}`);
  }
  assert.equal(ART_STYLE_TO_ENGINE.anime_cel, 'anime');
  assert.equal(ART_STYLE_TO_ENGINE.watercolor_hand, 'watercolor');
  assert.equal(ART_STYLE_TO_ENGINE.semi_realistic_pbr, 'realistis');
});

test('buildTypedImagePrompt separates Scene environment framing from Sprite cutout framing', () => {
  const scenePrompt = buildTypedImagePrompt({
    prompt: 'Bamboo temple at sunset',
    kind: 'scene',
    styleId: 'anime',
  });
  const spritePrompt = buildTypedImagePrompt({
    prompt: 'Lantern guardian warrior',
    kind: 'sprite',
    styleId: 'watercolor',
    transparentBg: true,
  });

  assert.match(scenePrompt, /environment scene backdrop/i);
  assert.match(scenePrompt, /anime cel-shaded/i);
  assert.match(scenePrompt, /NO pixel grid/i);
  assert.match(spritePrompt, /isolated game sprite/i);
  assert.match(spritePrompt, /watercolor/i);
  assert.match(spritePrompt, /transparent/i);
});

test('generateProceduralSceneAsset renders distinct multi-layer non-pixel scenes at proper aspect ratios', () => {
  const animeScene = generateProceduralSceneAsset({
    prompt: 'Misty bamboo forest mountain sunset',
    styleId: 'anime',
    seed: 2026,
    salt: 3,
    aspectRatio: '16:9',
  });
  assert.equal(animeScene.kind, 'scene');
  assert.equal(animeScene.renderingMode, 'continuous');
  assert.equal(animeScene.width, 512);
  assert.equal(animeScene.height, 288);
  assert.ok(animeScene.objectCount > 0);
  assert.ok(animeScene.layers.includes('sky'));

  const watercolorScene = generateProceduralSceneAsset({
    prompt: 'Golden coastal shore with ancient lantern',
    styleId: 'watercolor',
    seed: 2026,
    salt: 5,
    aspectRatio: '4:3',
  });
  assert.equal(watercolorScene.renderingMode, 'continuous');
  assert.deepEqual(getSceneDimensionsForAspect('4:3', 512), { width: 512, height: 384 });
  assert.equal(watercolorScene.width, 512);
  assert.equal(watercolorScene.height, 384);

  const pixelScene = generateProceduralSceneAsset({
    prompt: 'Forest dungeon ruin',
    styleId: 'pixel',
    seed: 2026,
    salt: 3,
    aspectRatio: '16:9',
  });
  assert.equal(pixelScene.renderingMode, 'pixel-grid');
});

test('generateProceduralSpriteAsset produces smooth 256px continuous sprites with transparent cutout alpha', () => {
  const animeSprite = generateProceduralSpriteAsset({
    prompt: 'Crimson lantern warrior girl',
    styleId: 'anime',
    seed: 2026,
    salt: 11,
    size: 64, // Even if caller passes 64, non-pixel styles stay smooth 256px!
  });
  assert.equal(animeSprite.kind, 'sprite');
  assert.equal(animeSprite.renderingMode, 'continuous');
  assert.equal(animeSprite.width, 256);
  assert.equal(animeSprite.height, 256);
  // Corner pixels must be transparent (clean cutout, no dark vignette box).
  assert.equal(animeSprite.rgba[3], 0);

  const pixelSprite = generateProceduralSpriteAsset({
    prompt: 'Crimson lantern warrior girl',
    styleId: 'pixel',
    seed: 2026,
    salt: 11,
    size: 64,
  });
  assert.equal(pixelSprite.renderingMode, 'pixel-grid');
  assert.equal(pixelSprite.width, 64);
  assert.equal(pixelSprite.rgba[3], 0);

  const opaqueSprite = generateProceduralSpriteAsset({
    prompt: 'Crimson lantern warrior girl',
    styleId: 'pixel',
    seed: 2026,
    salt: 11,
    size: 64,
    transparentBackground: false,
  });
  assert.equal(opaqueSprite.rgba[3], 255);
});

test('generateProceduralTextureAsset renders opaque tileable ground surface without sky horizon', () => {
  const stoneTex = generateProceduralTextureAsset({
    prompt: 'Mossy ancient bamboo temple stone tiles',
    styleId: 'anime',
    seed: 2026,
    salt: 7,
    size: 128,
  });
  assert.equal(stoneTex.kind, 'texture');
  assert.equal(stoneTex.renderingMode, 'continuous');
  assert.equal(stoneTex.width, 128);
  assert.equal(stoneTex.height, 128);
  assert.equal(stoneTex.profile, 'stone');
  assert.equal(stoneTex.rgba[3], 255);

  // Average luminance of top band vs bottom band should stay balanced (tileable ground, not sky over soil).
  let topSum = 0;
  let botSum = 0;
  for (let x = 0; x < 128; x++) {
    const ti = x * 4;
    const bi = ((127 * 128) + x) * 4;
    topSum += stoneTex.rgba[ti]! + stoneTex.rgba[ti + 1]! + stoneTex.rgba[ti + 2]!;
    botSum += stoneTex.rgba[bi]! + stoneTex.rgba[bi + 1]! + stoneTex.rgba[bi + 2]!;
  }
  const topAvg = topSum / (128 * 3);
  const botAvg = botSum / (128 * 3);
  assert.ok(Math.abs(topAvg - botAvg) < 40, `expected balanced top/bottom ground luminance, got ${topAvg} vs ${botAvg}`);

  const pixelTex = generateProceduralTextureAsset({
    prompt: 'Desert sand dunes',
    styleId: 'pixel',
    seed: 2026,
    salt: 7,
  });
  assert.equal(pixelTex.renderingMode, 'pixel-grid');
  assert.equal(pixelTex.width, 64);
});

test('buildStarterAssetSpecs covers all generated visual and audio gameplay slots', () => {
  const specs = buildStarterAssetSpecs('Solar desert mech ruins', '2.5D');
  const ids = specs.map((s) => s.slotId);
  for (const required of [
    '2d_backdrop',
    '3d_texture',
    '2d_hero',
    '2d_enemy',
    '2d_companion',
    'ui_hud',
    'vfx_effect',
    'audio_bgm',
    'audio_sfx',
  ]) {
    assert.ok(ids.includes(required as typeof ids[number]), `missing slot ${required}`);
  }
});
