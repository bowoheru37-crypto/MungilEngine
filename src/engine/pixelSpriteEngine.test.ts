import test from 'node:test';
import assert from 'node:assert/strict';
import {
  build5ValueRamp,
  clearPixelSpriteCache,
  getPixelSpriteCacheStats,
  renderPixelSpriteFromPrompt,
  renderPixelSpriteSheetFromPrompt,
  type ConstructionStyle,
  type LightDir,
  type PixelShadingMode,
  type ShapeLanguage,
} from './pixelSpriteEngine.ts';
import { createForgedImageFromPrompt, createForgedSpriteSheetFromPrompt, renderPromptPreviewTile } from './imageForge.ts';
import { DEFAULT_GENERATION_CONTEXT, proceduralSpriteEngine } from './generators.ts';

function bufferSig(rgba: Uint8ClampedArray): string {
  let hash = 2166136261 >>> 0;
  for (let i = 0; i < rgba.length; i++) {
    hash ^= rgba[i]!;
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return `${rgba.length}:${hash.toString(16)}`;
}

test('pixelSpriteEngine V8 renders distinct validated sprites across all 15+ subject families', () => {
  clearPixelSpriteCache();
  const subjects = [
    'ksatria pendekar berjubah merah',
    'stone golem brute',
    'battle mech robot',
    'emerald slime spirit',
    'red fox running',
    'golden eagle bird',
    'ocean shark fish',
    'ancient dragon with wings',
    'shadow chimera beast',
    'bamboo tree with orchid flowers',
    'stone temple building',
    'wooden chair with curved back',
    'retro motorcycle vehicle',
    'wooden treasure chest',
    'flame sword weapon',
    'healing ruby potion',
    'pixel healthbar hud',
    'target crosshair cursor',
    'mysterious artifact',
  ];

  const sigs = new Set<string>();
  for (const subject of subjects) {
    const sprite = renderPixelSpriteFromPrompt(42, subject, 'pixel', { size: 32 });
    assert.equal(sprite.width, 32);
    assert.equal(sprite.height, 32);
    assert.equal(sprite.validation.passed, true, `Expected validation pass for "${subject}"`);
    assert.ok(sprite.validation.opaquePixels >= 30, `Expected readable pixel mass for "${subject}"`);
    assert.ok(sprite.validation.opaquePixels < 32 * 32 * 0.9, `Outline must never flood canvas for "${subject}"`);
    sigs.add(bufferSig(sprite.rgba));
  }
  assert.equal(sigs.size, subjects.length, 'Every subject family should generate a unique sprite buffer');
});

test('pixelSpriteEngine V8 preserves humanoid priority over prop/weapon/hud keywords and splits metadata clauses', () => {
  clearPixelSpriteCache();
  const prompts = [
    'lantern guardian with glowing sword',
    'Pendekar Lentera Gadis Berjubah Merah · [Style: Pixel-Art] · Lens: Shadow Wisp · Silhouette: Twin Orb',
    'mage warrior holding crystal staff · Mechanic: HUD Dash',
  ];
  for (const prompt of prompts) {
    const sprite = renderPixelSpriteFromPrompt(303, prompt, 'pixel', { size: 32 });
    assert.equal(sprite.validation.passed, true, prompt);
    let topHeadPixels = 0;
    for (let y = 0; y <= 8; y++) {
      for (let x = 0; x < 32; x++) {
        if (sprite.rgba[(y * 32 + x) * 4 + 3]! > 0) topHeadPixels += 1;
      }
    }
    assert.ok(topHeadPixels >= 10, `Expected humanoid head region in top rows for "${prompt}", got ${topHeadPixels}`);
  }
});

test('non-pixel styles use continuous antialiased sampling while explicit pixel art remains grid-based', () => {
  const continuous = renderPixelSpriteFromPrompt(7001, 'realistic human adventurer', 'realistis');
  const pixel = renderPixelSpriteFromPrompt(7001, 'pixel art human adventurer', 'pixel');
  assert.equal(continuous.renderingMode, 'continuous');
  assert.equal(continuous.width, 256);
  assert.equal(pixel.renderingMode, 'pixel-grid');
  assert.equal(pixel.width, 32);
  assert.ok(continuous.rgba.some((channel, index) => index % 4 === 3 && channel > 0 && channel < 255), 'continuous edges retain fractional alpha coverage');
  assert.ok(continuous.validation.passed);
  assert.ok(pixel.validation.passed);
});

test('pixelSpriteEngine V8 outline modes are snapshot-safe and never cascade-flood the canvas', () => {
  clearPixelSpriteCache();
  const none = renderPixelSpriteFromPrompt(77, 'ksatria neon armor', 'pixel', { outlineMode: 'none' });
  const selective = renderPixelSpriteFromPrompt(77, 'ksatria neon armor', 'pixel', { outlineMode: 'selective' });
  const uniform = renderPixelSpriteFromPrompt(77, 'ksatria neon armor', 'pixel', { outlineMode: 'uniform' });
  const flatDefault = renderPixelSpriteFromPrompt(77, 'ksatria neon armor', 'flat', { renderingMode: 'pixel-grid' });

  assert.ok(selective.validation.opaquePixels > none.validation.opaquePixels);
  assert.ok(uniform.validation.opaquePixels > none.validation.opaquePixels);
  assert.equal(selective.validation.opaquePixels, uniform.validation.opaquePixels);
  // 1px perimeter around a ~350px sprite adds ~80..180 pixels, never flooding > 700px
  const added = selective.validation.opaquePixels - none.validation.opaquePixels;
  assert.ok(added >= 35 && added <= 220, `Expected bounded 1px perimeter outline, added ${added} pixels`);
  assert.notDeepEqual(selective.rgba, uniform.rgba, 'Selective outline should tint lit edge differently from uniform');
  assert.ok(selective.validation.opaquePixels > flatDefault.validation.opaquePixels);
});

test('pixelSpriteEngine V8 shadingMode, lightDir, dither, AA, and paletteLimit all produce measurable distinct output', () => {
  clearPixelSpriteCache();
  const modes: PixelShadingMode[] = ['pillow', 'banded', 'cel', 'flat', 'rim'];
  const modeSigs = new Set<string>();
  for (const shadingMode of modes) {
    const sp = renderPixelSpriteFromPrompt(512, 'stone temple building', 'pixel', {
      shadingMode,
      lightDir: 'top-left',
      outlineMode: 'selective',
    });
    assert.equal(sp.validation.passed, true, shadingMode);
    modeSigs.add(bufferSig(sp.rgba));
  }
  assert.equal(modeSigs.size, modes.length, 'Each shading mode should produce distinct output');

  const dirs: LightDir[] = ['top-left', 'top-right', 'bottom', 'right'];
  const dirSigs = new Set<string>();
  for (const lightDir of dirs) {
    const sp = renderPixelSpriteFromPrompt(512, 'emerald slime spirit', 'pixel', {
      shadingMode: 'rim',
      lightDir,
    });
    dirSigs.add(bufferSig(sp.rgba));
  }
  assert.equal(dirSigs.size, dirs.length, 'Different lightDir values should shift shading and rim light');

  const noDither = renderPixelSpriteFromPrompt(88, 'red fox running', 'pixel', {
    shadingMode: 'pillow',
    enableDither: false,
    enableAA: false,
    size: 48,
  });
  const withDither = renderPixelSpriteFromPrompt(88, 'red fox running', 'pixel', {
    shadingMode: 'pillow',
    enableDither: true,
    enableAA: false,
    size: 48,
  });
  const withAA = renderPixelSpriteFromPrompt(88, 'red fox running', 'pixel', {
    shadingMode: 'pillow',
    enableDither: false,
    enableAA: true,
    size: 48,
  });
  assert.notDeepEqual(noDither.rgba, withDither.rgba, 'Bayer dithering should alter shading transitions');
  assert.notDeepEqual(noDither.rgba, withAA.rgba, 'Pixel AA should refine interior diagonal corners');

  const quantized = renderPixelSpriteFromPrompt(88, 'red fox running', 'pixel', {
    size: 48,
    paletteLimit: 5,
  });
  assert.equal(quantized.validation.passed, true);
  assert.ok(quantized.validation.toneCount <= 5, `Expected <= 5 unique tones, got ${quantized.validation.toneCount}`);
});

test('pixelSpriteEngine V8 scales proportionally across 24, 32, 48, and 64 without clipping or empty buffers', () => {
  clearPixelSpriteCache();
  const sizes = [24, 32, 48, 64] as const;
  let prevOpaque = 0;
  for (const size of sizes) {
    const sp = renderPixelSpriteFromPrompt(909, 'ancient dragon with wings', 'pixel', { size });
    assert.equal(sp.width, size);
    assert.equal(sp.height, size);
    assert.equal(sp.rgba.length, size * size * 4);
    assert.equal(sp.validation.passed, true, `size=${size}`);
    assert.ok(sp.validation.opaquePixels > prevOpaque, `Expected opaque coverage to grow with size=${size}`);
    prevOpaque = sp.validation.opaquePixels;
  }
});

test('pixelSpriteEngine V8 building roof variants all render cleanly including gable shapeVar=0', () => {
  clearPixelSpriteCache();
  const sigs = new Set<string>();
  for (let seed = 0; seed < 4; seed++) {
    const sp = renderPixelSpriteFromPrompt(seed, 'stone temple', 'pixel', { size: 32 });
    assert.equal(sp.validation.passed, true, `building seed=${seed}`);
    sigs.add(bufferSig(sp.rgba));
  }
  assert.equal(sigs.size, 4, 'All 4 architectural roof variants should be distinct');
});

test('continuous and large sprite cache tiers enforce bounded memory entry counts', () => {
  clearPixelSpriteCache();
  for (let seed = 0; seed < 20; seed += 1) {
    renderPixelSpriteFromPrompt(8100 + seed, 'continuous hero with layered armor', 'realistis', { size: 128 });
  }
  assert.ok(getPixelSpriteCacheStats().size <= 16, 'continuous raster cache must stay within its bounded entry tier');
  clearPixelSpriteCache();
  for (let seed = 0; seed < 6; seed += 1) {
    renderPixelSpriteFromPrompt(8200 + seed, 'cinematic stone guardian', 'realistis', { size: 512 });
  }
  assert.ok(getPixelSpriteCacheStats().size <= 4, 'large render cache must stay within its tighter memory tier');
  clearPixelSpriteCache();
});

test('pixelSpriteEngine V8 LRU cache isolates returned buffers, respects full option keys, and enforces max capacity', () => {
  clearPixelSpriteCache();
  const a = renderPixelSpriteFromPrompt(123, 'lantern guardian', 'pixel', { stylisticSalt: 1 });
  const statsAfterFirst = getPixelSpriteCacheStats();
  assert.equal(statsAfterFirst.size, 1);
  assert.equal(statsAfterFirst.misses, 1);
  assert.equal(statsAfterFirst.hits, 0);

  // Mutating returned buffer must NOT poison cached buffer
  a.rgba.fill(0);
  const aReplay = renderPixelSpriteFromPrompt(123, 'lantern guardian', 'pixel', { stylisticSalt: 1 });
  assert.equal(getPixelSpriteCacheStats().hits, 1);
  assert.ok(aReplay.rgba.some((v) => v !== 0), 'Cached sprite must remain unmutated');

  // Option differences beyond prompt prefix must miss cache and return distinct sprites
  const differentSalt = renderPixelSpriteFromPrompt(123, 'lantern guardian', 'pixel', { stylisticSalt: 2 });
  assert.notDeepEqual(aReplay.rgba, differentSalt.rgba);

  const prefix = 'guardian '.repeat(30); // > 200 chars
  const longA = renderPixelSpriteFromPrompt(123, `${prefix}crimson cape`, 'pixel');
  const longB = renderPixelSpriteFromPrompt(123, `${prefix}emerald blade`, 'pixel');
  assert.notDeepEqual(longA.rgba, longB.rgba, 'Prompts differing past char 200 must not collide in cache');

  // Verify LRU eviction stays bounded at maxSize (64)
  clearPixelSpriteCache();
  for (let i = 0; i < 80; i++) {
    renderPixelSpriteFromPrompt(i, `warrior ${i}`, 'pixel');
  }
  const stats = getPixelSpriteCacheStats();
  assert.equal(stats.size, stats.maxSize);
  assert.equal(stats.maxSize, 64);
});

test('renderPixelSpriteSheetFromPrompt composes multi-frame & multi-pose sheets and lowFpsMode quantizes phases', () => {
  clearPixelSpriteCache();
  const sheet = renderPixelSpriteSheetFromPrompt(77, 'lantern guardian', 'pixel', {
    size: 32,
    poses: ['idle', 'walk', 'attack', 'jump'],
  });
  assert.equal(sheet.frameCount, 4);
  assert.equal(sheet.width, 128);
  assert.equal(sheet.height, 32);
  assert.equal(sheet.rgba.length, 128 * 32 * 4);
  assert.deepEqual(sheet.poses, ['idle', 'walk', 'attack', 'jump']);
  assert.equal(new Set(sheet.frames.map((f) => bufferSig(f.rgba))).size, 4);

  const ecoSheet = renderPixelSpriteSheetFromPrompt(77, 'lantern guardian', 'pixel', {
    size: 32,
    lowFpsMode: true,
  });
  assert.equal(ecoSheet.frameCount, 2);
  assert.equal(ecoSheet.width, 64);

  // Verify caller integrations (imageForge & ProceduralSpriteDrawingEngine)
  const tile = renderPromptPreviewTile('crystal lantern', 'cyberpunk', 55, { shadingMode: 'rim', paletteLimit: 8 });
  assert.equal(tile.styleId, 'cyberpunk');
  assert.equal(tile.width, 256);

  const loomis = proceduralSpriteEngine.generate('red fox running', 55, DEFAULT_GENERATION_CONTEXT, {
    size: 48,
    shadingMode: 'cel',
    outlineMode: 'uniform',
    paletteLimit: 10,
  });
  assert.equal(loomis.sprite.width, 48);
  assert.equal(loomis.sprite.validation.passed, true);
  assert.ok(loomis.sprite.validation.toneCount <= 10);
});

test('pixelSpriteEngine V9 build5ValueRamp preserves exact local light and keeps reflected light strictly darker than local light', () => {
  const crimson: [number, number, number, number] = [220, 48, 62, 255];
  const ramp = build5ValueRamp(crimson, 'top-left', 0.35);
  assert.equal(ramp.length, 5);
  assert.deepEqual(ramp[1], crimson, 'Index 1 (Local Light) must preserve exact locked base color');
  const luma = (c: [number, number, number, number]) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  assert.ok(luma(ramp[0]) > luma(ramp[1]), 'Specular highlight must be brighter than local light');
  assert.ok(luma(ramp[2]) < luma(ramp[1]), 'Core shadow must be darker than local light');
  assert.ok(luma(ramp[3]) < luma(ramp[1]), 'Reflected light must stay strictly darker than local light (Gurney law)');
  assert.ok(luma(ramp[4]) < luma(ramp[2]), 'Deep cast shadow must be darker than core shadow');
});

test('pixelSpriteEngine V9 shadingModel 5-value, shapeLanguage, and constructionStyle produce distinct sculpted sprites', () => {
  clearPixelSpriteCache();

  // 1. All 6 shading modes including 5-value produce distinct output
  const allModes: PixelShadingMode[] = ['5-value', 'pillow', 'banded', 'cel', 'flat', 'rim'];
  const modeSigs = new Set<string>();
  for (const shadingMode of allModes) {
    const sp = renderPixelSpriteFromPrompt(601, 'stone temple building', 'pixel', {
      size: 48,
      shadingMode,
      enableCastShadow: false,
      enableAmbientOcclusion: false,
    });
    assert.equal(sp.validation.passed, true, shadingMode);
    modeSigs.add(bufferSig(sp.rgba));
  }
  assert.equal(modeSigs.size, allModes.length, 'All 6 shading modes including 5-value must be distinct');

  // 2. Shape language (circle, square, triangle) changes silhouette & mass
  const shapes: ShapeLanguage[] = ['circle', 'square', 'triangle'];
  const shapeSigs = new Set<string>();
  for (const shapeLanguage of shapes) {
    const sp = renderPixelSpriteFromPrompt(602, 'lantern guardian hero', 'pixel', {
      size: 48,
      shadingModel: '5-value',
      shapeLanguage,
    });
    assert.equal(sp.validation.passed, true, shapeLanguage);
    shapeSigs.add(bufferSig(sp.rgba));
  }
  assert.equal(shapeSigs.size, 3, 'Circle, square, and triangle shape languages must produce distinct sprites');

  // 3. All 7 classical construction styles (loomis, bridgman, reilly, asaro, vilppu, hogarth, architectural)
  const styles: Exclude<ConstructionStyle, 'auto'>[] = [
    'loomis',
    'bridgman',
    'reilly',
    'asaro',
    'vilppu',
    'hogarth',
    'architectural',
  ];
  const styleSigs = new Set<string>();
  for (const constructionStyle of styles) {
    const sp = renderPixelSpriteFromPrompt(603, 'ksatria pendekar berjubah merah', 'realistis', {
      size: 48,
      constructionStyle,
      shadingModel: '5-value',
    });
    assert.equal(sp.validation.passed, true, constructionStyle);
    assert.ok(sp.validation.notanLightRatio > 0 && sp.validation.notanLightRatio < 1, `${constructionStyle} notanLightRatio`);
    assert.equal(typeof sp.validation.notanPassed, 'boolean', `${constructionStyle} notanPassed`);
    styleSigs.add(bufferSig(sp.rgba));
  }
  assert.equal(styleSigs.size, styles.length, 'All 7 classical construction styles must produce distinct output');
});

test('pixelSpriteEngine V9 AO, SSS, silhouette cleanup, cast shadow, and realistis 64px forge pipeline work deterministically', () => {
  clearPixelSpriteCache();

  const base = renderPixelSpriteFromPrompt(701, 'ksatria pendekar berjubah merah', 'pixel', {
    size: 48,
    shadingModel: '5-value',
    enableAmbientOcclusion: false,
    enableSubsurfaceScattering: false,
    enableCastShadow: false,
    enableSilhouetteCleanup: false,
  });
  const withAO = renderPixelSpriteFromPrompt(701, 'ksatria pendekar berjubah merah', 'pixel', {
    size: 48,
    shadingModel: '5-value',
    enableAmbientOcclusion: true,
    enableSubsurfaceScattering: false,
    enableCastShadow: false,
    enableSilhouetteCleanup: false,
  });
  const withSSS = renderPixelSpriteFromPrompt(701, 'ksatria pendekar berjubah merah', 'pixel', {
    size: 48,
    shadingModel: '5-value',
    enableAmbientOcclusion: false,
    enableSubsurfaceScattering: true,
    enableCastShadow: false,
    enableSilhouetteCleanup: false,
  });
  const withShadow = renderPixelSpriteFromPrompt(701, 'ksatria pendekar berjubah merah', 'pixel', {
    size: 48,
    shadingModel: '5-value',
    enableAmbientOcclusion: false,
    enableSubsurfaceScattering: false,
    enableCastShadow: true,
    enableSilhouetteCleanup: true,
  });

  assert.notDeepEqual(base.rgba, withAO.rgba, 'Ambient occlusion must darken crevices/seams');
  assert.notDeepEqual(base.rgba, withSSS.rgba, 'Subsurface scattering must warm thin backlit organic edges');
  assert.ok(
    withShadow.validation.opaquePixels > base.validation.opaquePixels,
    'Grounded cast shadow must project soft floor shadow pixels'
  );

  // Continuous 64px target integration for semi_realistic_pbr; visual photorealism is a separate 3D acceptance gate.
  const forged = createForgedImageFromPrompt({
    prompt: 'ksatria pendekar berjubah merah di kuil batu',
    seed: 707,
    salt: 1,
    size: 64,
    context: {
      ...DEFAULT_GENERATION_CONTEXT,
      ArtStyle: 'semi_realistic_pbr',
    },
  });
  assert.equal(forged.width, 64);
  assert.equal(forged.height, 64);
  assert.equal(forged.styleId, 'realistis');
  assert.equal(forged.renderingMode, 'continuous');
  assert.ok(forged.dataUrl.startsWith('data:image/'));
  const defaultForge = createForgedImageFromPrompt({ prompt: 'forest guardian in natural armor', seed: 708, salt: 2 });
  assert.equal(defaultForge.width, 256);
  assert.equal(defaultForge.renderingMode, 'continuous');
  assert.notEqual(defaultForge.styleId, 'pixel');
});


test('humanoid continuous styles and explicit body/clothing descriptors change constructed form, not only palette', () => {
  clearPixelSpriteCache();
  const anime = renderPixelSpriteFromPrompt(911, 'young woman, petite slender anime warrior wearing a flowing dress and long hair', 'anime', { size: 256, renderingMode: 'continuous' });
  const realistic = renderPixelSpriteFromPrompt(911, 'young woman, petite slender anime warrior wearing a flowing dress and long hair', 'realistis', { size: 256, renderingMode: 'continuous' });
  const armoredMan = renderPixelSpriteFromPrompt(911, 'tall muscular man warrior wearing heavy plate armor and short hair', 'realistis', { size: 256, renderingMode: 'continuous' });
  const mask = (rgba: Uint8ClampedArray) => {
    let count = 0; let minX = 256; let maxX = -1; let minY = 256; let maxY = -1;
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      if (rgba[(y * 256 + x) * 4 + 3]! > 32) { count++; minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
    }
    return { count, width: maxX - minX + 1, height: maxY - minY + 1 };
  };
  const animeMask = mask(anime.rgba);
  const realisticMask = mask(realistic.rgba);
  const armoredMask = mask(armoredMan.rgba);
  assert.notDeepEqual(animeMask, realisticMask, 'Anime and PBR-like styles must change head/form geometry');
  assert.notDeepEqual(realisticMask, armoredMask, 'gender/build/clothing descriptors must change the subject silhouette');
  assert.equal(anime.renderingMode, 'continuous');
  assert.equal(realistic.renderingMode, 'continuous');
  assert.equal(armoredMan.renderingMode, 'continuous');
});

test('image forge is replay-stable for a pinned run and prompt-sensitive across distinct concepts', () => {
  clearPixelSpriteCache();
  const pinned = {
    seed: 0,
    salt: 0,
    size: 64 as const,
  };
  const forestPrompt = 'Photorealistic forest shrine with moss-covered stone arches and a waterfall';
  const oceanPrompt = 'Isometric underwater coral city with glass domes and glowing jellyfish';

  const forestFirst = createForgedImageFromPrompt({ ...pinned, prompt: forestPrompt });
  const forestReplay = createForgedImageFromPrompt({ ...pinned, prompt: forestPrompt });
  const ocean = createForgedImageFromPrompt({ ...pinned, prompt: oceanPrompt });
  const forestVariantA = createForgedImageFromPrompt({ ...pinned, salt: 1, prompt: forestPrompt });
  const forestVariantAReplay = createForgedImageFromPrompt({ ...pinned, salt: 1, prompt: forestPrompt });
  const forestVariantB = createForgedImageFromPrompt({ ...pinned, salt: 2, prompt: forestPrompt });
  const forestLarge = createForgedImageFromPrompt({ ...pinned, size: 128, prompt: forestPrompt });
  const forestCutout = createForgedImageFromPrompt({ ...pinned, transparentBackground: true, prompt: forestPrompt });

  assert.deepEqual(forestReplay.rgba, forestFirst.rgba, 'the same prompt and pinned baseline run must replay bit-exactly');
  assert.equal(forestReplay.id, forestFirst.id, 'replayed content must retain the same stable asset identity');
  assert.notEqual(forestFirst.id, ocean.id, 'different semantic prompts must never collide on public asset identity');
  assert.notEqual(forestVariantA.id, forestVariantB.id, 'distinct creative variations must have distinct public asset identities');
  assert.notEqual(forestFirst.id, forestLarge.id, 'different output dimensions must have distinct public asset identities');
  assert.notEqual(forestFirst.id, forestCutout.id, 'transparent cutouts must not collide with composited backgrounds');
  assert.deepEqual(forestVariantAReplay.rgba, forestVariantA.rgba, 'the same non-zero run salt must also replay bit-exactly');
  assert.notDeepEqual(forestVariantA.rgba, forestVariantB.rgba, 'new run salts must produce distinct pixels for the same prompt');
  assert.notEqual(forestVariantA.variantSignature, forestVariantB.variantSignature);
  assert.notDeepEqual(ocean.rgba, forestFirst.rgba, 'different semantic prompts must change generated image pixels');
  assert.equal(forestVariantA.seed, Math.imul(1, 2654435761) >>> 0, 'run salt must use exact uint32 seed mixing');
  assert.equal(forestVariantB.seed, Math.imul(2, 2654435761) >>> 0, 'distinct run salts must produce distinct mixed seeds');
  assert.equal(forestFirst.rgba.length, 64 * 64 * 4);
  assert.equal(ocean.rgba.length, 64 * 64 * 4);
});

test('forged sprite sheets replay exactly per run and vary across distinct salts', () => {
  clearPixelSpriteCache();
  const prompt = 'Photorealistic red-cloaked forest guardian with a curved silver sword';
  const first = createForgedSpriteSheetFromPrompt({
    prompt,
    styleId: 'realistis',
    seed: 73,
    variationSalt: 1,
    sheetOptions: { size: 32, poses: ['idle', 'walk', 'attack', 'jump'] },
  });
  const replay = createForgedSpriteSheetFromPrompt({
    prompt,
    styleId: 'realistis',
    seed: 73,
    variationSalt: 1,
    sheetOptions: { size: 32, poses: ['idle', 'walk', 'attack', 'jump'] },
  });
  const nextRun = createForgedSpriteSheetFromPrompt({
    prompt,
    styleId: 'realistis',
    seed: 73,
    variationSalt: 2,
    sheetOptions: { size: 32, poses: ['idle', 'walk', 'attack', 'jump'] },
  });
  const automaticRunA = createForgedSpriteSheetFromPrompt({
    prompt,
    styleId: 'realistis',
    seed: 73,
    sheetOptions: { size: 32, poses: ['idle', 'walk', 'attack', 'jump'] },
  });
  const automaticRunB = createForgedSpriteSheetFromPrompt({
    prompt,
    styleId: 'realistis',
    seed: 73,
    sheetOptions: { size: 32, poses: ['idle', 'walk', 'attack', 'jump'] },
  });

  const differentSize = createForgedSpriteSheetFromPrompt({
    prompt,
    styleId: 'realistis',
    seed: 73,
    variationSalt: 1,
    sheetOptions: { size: 64, poses: ['idle', 'walk', 'attack', 'jump'] },
  });

  assert.deepEqual(replay.rgba, first.rgba, 'same sprite-sheet run identity must replay bit-exactly');
  assert.notDeepEqual(nextRun.rgba, first.rgba, 'a new sprite-sheet run salt must change generated pixels');
  assert.notEqual(nextRun.variantSignature, first.variantSignature);
  assert.deepEqual(first.poses, ['idle', 'walk', 'attack', 'jump']);
  assert.equal(replay.id, first.id, 'identical sheet metadata and pixels must have stable asset identity');
  assert.notEqual(differentSize.id, first.id, 'different sheet dimensions must never reuse the same asset identity');
  assert.equal(first.rgba.length, first.width * first.height * 4);
  assert.notEqual(automaticRunA.salt, automaticRunB.salt, 'new requests without an explicit salt must receive unique run identities');
  assert.notDeepEqual(automaticRunA.rgba, automaticRunB.rgba, 'new requests with the same prompt must not silently repeat the same sprite sheet');
  const pinnedBaseline = createForgedSpriteSheetFromPrompt({
    prompt,
    styleId: 'realistis',
    seed: 73,
    variationSalt: 0,
    sheetOptions: { size: 32, poses: ['idle', 'walk', 'attack', 'jump'] },
  });
  const pinnedBaselineReplay = createForgedSpriteSheetFromPrompt({
    prompt,
    styleId: 'realistis',
    seed: 73,
    variationSalt: 0,
    sheetOptions: { size: 32, poses: ['idle', 'walk', 'attack', 'jump'] },
  });
  assert.deepEqual(pinnedBaselineReplay.rgba, pinnedBaseline.rgba, 'explicit salt zero remains a reproducible baseline');
});
