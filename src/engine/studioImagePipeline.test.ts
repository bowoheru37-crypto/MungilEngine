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

  for (const style of ['anime', 'clay', 'cyberpunk', 'dark', 'flat', 'watercolor', 'isometric', 'vector', 'realistis', 'lowpoly'] as const) {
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
  assert.equal(ART_STYLE_TO_ENGINE.lowpoly_3d, 'lowpoly');
  assert.equal(ENGINE_TO_ART_STYLE.lowpoly, 'lowpoly_3d');
  assert.match(getArtStylePromptDirective('lowpoly'), /low-poly 3D game art/i);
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

  const lowpolyScene = generateProceduralSceneAsset({
    prompt: 'Faceted low-poly island fortress',
    styleId: 'lowpoly',
    seed: 2026,
    salt: 4,
    aspectRatio: '16:9',
  });
  assert.equal(lowpolyScene.renderingMode, 'continuous');
  assert.equal(lowpolyScene.artStyle, 'lowpoly_3d');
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

test('identical prompts with different salts yield unique prompts, signatures, and rendered pixels across scene, sprite, and texture', () => {
  const prompt = 'Lantern shrine beside misty bamboo cliffs';
  const p1 = buildTypedImagePrompt({ prompt, kind: 'scene', styleId: 'anime', seed: 2026, salt: 1 });
  const p2 = buildTypedImagePrompt({ prompt, kind: 'scene', styleId: 'anime', seed: 2026, salt: 2 });
  assert.notEqual(p1, p2);
  assert.match(p1, /Creative variation \(CV-[0-9A-F]{8}\)/);
  assert.match(p2, /Creative variation \(CV-[0-9A-F]{8}\)/);
  assert.match(p1, /NO pixel grid/i);

  const s1 = generateProceduralSceneAsset({ prompt, styleId: 'anime', seed: 2026, salt: 1, aspectRatio: '16:9' });
  const s2 = generateProceduralSceneAsset({ prompt, styleId: 'anime', seed: 2026, salt: 2, aspectRatio: '16:9' });
  assert.notEqual(s1.variationSignature, s2.variationSignature);
  assert.notEqual(s1.variationDirection, s2.variationDirection);
  assert.notEqual(s1.dataUrl, s2.dataUrl);

  const sp1 = generateProceduralSpriteAsset({ prompt, styleId: 'anime', seed: 2026, salt: 1 });
  const sp2 = generateProceduralSpriteAsset({ prompt, styleId: 'anime', seed: 2026, salt: 2 });
  assert.notEqual(sp1.variationSignature, sp2.variationSignature);
  assert.notEqual(sp1.dataUrl, sp2.dataUrl);
  assert.match(sp1.forgedAsset.prompt, /CREATIVE VARIATION DIRECTION:/);
  assert.match(sp2.forgedAsset.prompt, /CREATIVE VARIATION DIRECTION:/);
  assert.notEqual(sp1.forgedAsset.prompt, sp2.forgedAsset.prompt);

  const distinctPromptSprite = generateProceduralSpriteAsset({
    prompt: 'Ancient moss-covered stone golem carrying a basalt hammer',
    styleId: 'anime',
    seed: 2026,
    salt: 1,
  });
  assert.match(distinctPromptSprite.forgedAsset.prompt, /stone golem/i);
  assert.notEqual(sp1.variationSignature, distinctPromptSprite.variationSignature);
  assert.notEqual(sp1.dataUrl, distinctPromptSprite.dataUrl);

  const t1 = generateProceduralTextureAsset({ prompt: 'Mossy stone temple tiles', styleId: 'anime', seed: 2026, salt: 1, size: 64 });
  const t2 = generateProceduralTextureAsset({ prompt: 'Mossy stone temple tiles', styleId: 'anime', seed: 2026, salt: 2, size: 64 });
  assert.notEqual(t1.variationSignature, t2.variationSignature);
  assert.notEqual(t1.dataUrl, t2.dataUrl);
});

test('all 13 art styles strictly override prompt keywords and produce distinct outputs for identical prompt and seed', async () => {
  const { ALL_ART_STYLE_IDS } = await import('./artStyleFilter.ts');
  const { generateProceduralIllustrationAsset } = await import('./studioImagePipeline.ts');
  assert.equal(ALL_ART_STYLE_IDS.length, 13);

  const prompt = 'Dramatic erupting volcano caldera at crimson sunset, thick oil';
  const illSignatures = new Set<string>();
  const sceneBytes = new Set<string>();
  const texBytes = new Set<string>();

  for (const styleId of ALL_ART_STYLE_IDS) {
    const ill = generateProceduralIllustrationAsset({
      prompt,
      styleId,
      seed: 2026,
      salt: 1,
      aspectRatio: '16:9',
    });
    assert.equal(
      ill.renderingMode,
      styleId === 'pixel' ? 'pixel-grid' : 'continuous',
      `unexpected renderingMode for ${styleId}`,
    );
    illSignatures.add(`${ill.illustrationStyle}|${ill.rgba[0]},${ill.rgba[1]},${ill.rgba[2]}|${ill.rgba[Math.floor(ill.rgba.length / 2)]}`);

    const scene = generateProceduralSceneAsset({
      prompt: 'Ancient temple beside misty mountains',
      styleId,
      seed: 2026,
      salt: 1,
      aspectRatio: '16:9',
      width: 128,
      height: 72,
    });
    sceneBytes.add(`${scene.renderingMode}|${scene.rgba.slice(0, 64).join(',')}`);

    const tex = generateProceduralTextureAsset({
      prompt: 'Mossy ancient stone temple floor tiles',
      styleId,
      seed: 2026,
      salt: 1,
      size: 64,
    });
    texBytes.add(`${tex.renderingMode}|${tex.rgba.slice(0, 64).join(',')}`);
  }

  assert.equal(illSignatures.size, ALL_ART_STYLE_IDS.length, 'every engine art style must produce a distinct illustration');
  assert.ok(sceneBytes.size >= 11, `expected distinct scene outputs across 13 styles, got ${sceneBytes.size}`);
  assert.ok(texBytes.size >= 11, `expected distinct texture outputs across 13 styles, got ${texBytes.size}`);

  // Specifically verify pixel, anime, realistis, clay, and lowpoly honor the chosen style even on an "oil" prompt.
  assert.equal(generateProceduralIllustrationAsset({ prompt, styleId: 'pixel', seed: 42, salt: 1 }).illustrationStyle, 'pixel_art');
  assert.equal(generateProceduralIllustrationAsset({ prompt, styleId: 'anime', seed: 42, salt: 1 }).illustrationStyle, 'anime_cel');
  assert.equal(generateProceduralIllustrationAsset({ prompt, styleId: 'realistis', seed: 42, salt: 1 }).illustrationStyle, 'pbr_atmospheric');
  assert.equal(generateProceduralIllustrationAsset({ prompt, styleId: 'clay', seed: 42, salt: 1 }).illustrationStyle, 'clay_diorama');
  assert.equal(generateProceduralIllustrationAsset({ prompt, styleId: 'lowpoly', seed: 42, salt: 1 }).illustrationStyle, 'lowpoly_facet');
});
