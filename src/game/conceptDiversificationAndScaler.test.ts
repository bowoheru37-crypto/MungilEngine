import assert from 'node:assert/strict';
import test from 'node:test';
import {
  diversifyConceptPrompt,
  extractPromptBoundaries,
  resetConceptDiversifierHistory,
} from '../engine/conceptDiversifier';
import {
  DEFAULT_GENERATION_CONTEXT,
  allocateVariationSalt,
  buildDescriptivePromptFromContext,
  constructMultiPassContext,
  generateCompleteGameBlueprint,
  proceduralSpriteEngine,
} from '../engine/generators';
import { parsePromptToGameSpecV2, runThinkingProtocolV2, MAX_THINKING_PROMPT_CHARS } from '../engine/gameSpecV2';
import { createForgedImageFromPrompt } from '../engine/imageForge';
import { renderPixelSpriteFromPrompt } from '../engine/pixelSpriteEngine';
import {
  DynamicResolutionScaler,
  computeDeviceResolutionBudget,
  detectLowEndHardwareHeuristic,
} from '../engine/powerScaler';

test('computeDeviceResolutionBudget & detectLowEndHardwareHeuristic enforce Itel A70 DPR & backing caps', () => {
  assert.equal(detectLowEndHardwareHeuristic({ deviceMemory: 2, hardwareConcurrency: 8 }), true);
  assert.equal(detectLowEndHardwareHeuristic({ deviceMemory: 8, hardwareConcurrency: 4 }), true);
  assert.equal(detectLowEndHardwareHeuristic({ userAgent: 'Mozilla/5.0 Itel A70 Android 13 Go' }), true);
  assert.equal(detectLowEndHardwareHeuristic({ deviceMemory: 8, hardwareConcurrency: 8, userAgent: 'Pixel 8' }), false);

  const lowEnd = computeDeviceResolutionBudget({
    logicalWidth: 800,
    logicalHeight: 450,
    devicePixelRatio: 3.0,
    maxDpr: 2.0,
    renderScale: 0.78,
    lowEndHardware: true,
  });
  assert.equal(lowEnd.lowEndCapped, true);
  assert.equal(lowEnd.clampedDpr, 1.25);
  assert.equal(lowEnd.effectivePixelRatio, Number((1.25 * 0.78).toFixed(3)));
  assert.equal(lowEnd.backingWidth, Math.round(800 * 1.25 * 0.78));
  assert.equal(lowEnd.backingHeight, Math.round(450 * 1.25 * 0.78));

  const softwareGl = computeDeviceResolutionBudget({
    logicalWidth: 800,
    logicalHeight: 450,
    devicePixelRatio: 2.5,
    maxDpr: 1.5,
    renderScale: 0.85,
    isSoftwareGl: true,
  });
  assert.equal(softwareGl.clampedDpr, 1.0);
  assert.equal(softwareGl.backingWidth, 680);

  const scaler = new DynamicResolutionScaler({
    targetFps: 30,
    minScale: 0.55,
    maxScale: 1.0,
    initialScale: 0.9,
    sampleCount: 16,
    cooldownFrames: 4,
  });
  for (let i = 0; i < 40; i += 1) {
    scaler.recordFrame(34, 21);
  }
  const down = computeDeviceResolutionBudget({
    logicalWidth: 800,
    logicalHeight: 450,
    devicePixelRatio: 2.0,
    maxDpr: 1.5,
    renderScale: scaler.renderScale,
    lowEndHardware: true,
  });
  assert.ok(scaler.renderScale < 0.9);
  assert.ok(down.backingWidth < Math.round(800 * 1.25 * 0.9));
});

test('diversifyConceptPrompt creates unique creative variants for identical prompt while strictly honoring prompt boundaries', () => {
  resetConceptDiversifierHistory();
  const prompt = 'Buat game action rpg pixel art 2d Pendekar Lentera Gadis Berjubah Merah dengan Kuncir Ponytail offline 30 fps';

  const boundaries = extractPromptBoundaries(prompt);
  assert.deepEqual(boundaries.lockedDimensions, ['2D']);
  assert.ok(boundaries.lockedStyleIds.includes('pixel_art'));
  assert.ok(boundaries.lockedGenres.includes('action_rpg'));
  assert.equal(boundaries.lockedColorName, 'Crimson / Merah');
  assert.equal(boundaries.offlineLocked, true);
  assert.equal(boundaries.targetFpsLocked, 30);

  const variants = Array.from({ length: 6 }, (_, idx) =>
    diversifyConceptPrompt({
      prompt,
      seed: 2026,
      variationSalt: idx + 1,
      avoidRecentRepeat: true,
    })
  );

  // Every repeated generation from the exact same prompt yields a distinct signature, lens/biome/silhouette mix, and quests
  const signatures = new Set(variants.map((v) => v.variantSignature));
  const titles = new Set(variants.map((v) => v.variantTitle));
  const quests = new Set(variants.map((v) => v.chapterQuests.join('|')));
  assert.equal(signatures.size, 6);
  assert.ok(titles.size >= 5);
  assert.equal(quests.size, 6);

  // Every variant locks the crimson anchor color and original prompt identity
  for (const v of variants) {
    assert.equal(v.boundaries.lockedColorName, 'Crimson / Merah');
    assert.deepEqual(v.boundaries.lockedDimensions, ['2D']);
    assert.ok(v.enrichedPrompt.includes(prompt));
    assert.equal(v.suggestedPromptTwists.length, 3);
  }

  // Deterministic bit-exactness when variationSalt === 0 (or fixed explicit salt without avoidRecentRepeat)
  const pinnedA = diversifyConceptPrompt({ prompt, seed: 2026, variationSalt: 0 });
  const pinnedB = diversifyConceptPrompt({ prompt, seed: 2026, variationSalt: 0 });
  assert.deepEqual(pinnedA, pinnedB);
});

test('Same prompt produces distinct forged sprites, blueprints, and GameSpecV2 variations cleanly', () => {
  const prompt = 'Pendekar Lentera Gadis Berjubah Merah dengan Kuncir Ponytail';

  const d1 = diversifyConceptPrompt({ prompt, seed: 404, variationSalt: allocateVariationSalt() });
  const d2 = diversifyConceptPrompt({ prompt, seed: 404, variationSalt: allocateVariationSalt() });
  assert.notEqual(d1.variantSignature, d2.variantSignature);
  const desc1 = buildDescriptivePromptFromContext(prompt, DEFAULT_GENERATION_CONTEXT, d1);
  const desc2 = buildDescriptivePromptFromContext(prompt, DEFAULT_GENERATION_CONTEXT, d2);
  assert.notEqual(desc1, desc2);

  const spr1 = proceduralSpriteEngine.generate(prompt, 404, DEFAULT_GENERATION_CONTEXT, { diversification: d1 });
  const spr2 = proceduralSpriteEngine.generate(prompt, 404, DEFAULT_GENERATION_CONTEXT, { diversification: d2 });
  assert.notEqual(spr1.checksum, spr2.checksum);
  assert.ok(spr1.sprite.validation.passed);
  assert.ok(spr2.sprite.validation.passed);

  const img1 = createForgedImageFromPrompt({ prompt, seed: 404, salt: 19 });
  const img2 = createForgedImageFromPrompt({ prompt, seed: 404, salt: 47 });
  assert.notEqual(img1.dataUrl, img2.dataUrl);
  assert.notEqual(img1.mpak7Key, img2.mpak7Key);

  // Use explicit salts so this regression test is deterministic across runtimes.
  // A single pair of randomly allocated salts can legitimately choose the same quest trio.
  const blueprints = [1, 2, 3, 4, 5, 6].map((salt) =>
    generateCompleteGameBlueprint(404, prompt, undefined, undefined, salt)
  );
  assert.ok(new Set(blueprints.map((blueprint) => blueprint.title)).size > 1);
  assert.ok(new Set(blueprints.map((blueprint) => blueprint.levelQuests.join('|'))).size > 1);
  for (const blueprint of blueprints) {
    assert.equal(blueprint.gameSpecV2?.meta.originalPrompt, prompt);
  }

  // Pinned variationSalt = 0 reproduces identical GameSpecV2 bit-for-bit
  const specA = parsePromptToGameSpecV2(prompt, 404, 0).spec;
  const specB = parsePromptToGameSpecV2(prompt, 404, 0).spec;
  assert.deepEqual(specA, specB);
});

test('pixelSpriteEngine: humanoid cloak and ponytail stay intact even when lens/catalyst contains wisp or shadow tokens', () => {
  const prompt = 'Pendekar Lentera Gadis Berjubah Merah dengan Kuncir Ponytail';
  const descriptiveWithWispAndShadow =
    `${prompt} · [Style: Pixel-Art] · Lens: Shadow-Cartographer — tactical reveal · Silhouette: Asymmetric Nomad Cloak · Twin Floating Wisp Lanterns`;

  const wispVariant = renderPixelSpriteFromPrompt(2026, descriptiveWithWispAndShadow, 'pixel', {
    silhouette: {
      mantleCut: 'asymmetric_shoulder',
      catalystForm: 'twin_orb_satellite',
      headAccent: 'twin_ribbon_clasp',
      label: 'Asymmetric Nomad Cloak · Twin Floating Wisp Lanterns',
    },
    lockedColorRgb: [220, 48, 62, 255],
  });

  // Head/ponytail pixels exist above y=12 (slime fallback only draws y>=11..25)
  let headOrHairPixelsTop = 0;
  let crimsonPixels = 0;
  for (let y = 0; y < wispVariant.height; y++) {
    for (let x = 0; x < wispVariant.width; x++) {
      const idx = (y * wispVariant.width + x) * 4;
      const r = wispVariant.rgba[idx]!;
      const g = wispVariant.rgba[idx + 1]!;
      const b = wispVariant.rgba[idx + 2]!;
      const a = wispVariant.rgba[idx + 3]!;
      if (a > 0 && y <= 8) headOrHairPixelsTop++;
      if (a > 0 && r >= 180 && g <= 75 && b <= 85) crimsonPixels++;
    }
  }
  assert.ok(headOrHairPixelsTop >= 12, `Expected humanoid head/hair top rows, got ${headOrHairPixelsTop}`);
  assert.ok(crimsonPixels >= 15, `Expected crimson cloak pixels, got ${crimsonPixels}`);
});



test('prompt-analysis and sprite generation cap untrusted prompt lengths deterministically', () => {
  const overlongPrompt = 'guardian '.repeat(MAX_THINKING_PROMPT_CHARS);
  const boundedPrompt = overlongPrompt.slice(0, MAX_THINKING_PROMPT_CHARS);
  const thinkingFromLong = runThinkingProtocolV2(overlongPrompt);
  const thinkingFromBounded = runThinkingProtocolV2(boundedPrompt);
  assert.equal(thinkingFromLong.stage1DeepListening.rawPrompt.length, MAX_THINKING_PROMPT_CHARS);
  assert.deepEqual(thinkingFromLong, thinkingFromBounded);

  const longSprite = renderPixelSpriteFromPrompt(91, overlongPrompt, 'pixel', { size: 24 });
  const boundedSprite = renderPixelSpriteFromPrompt(91, boundedPrompt, 'pixel', { size: 24 });
  assert.equal(longSprite.pose, boundedSprite.pose);
  assert.deepEqual(longSprite.rgba, boundedSprite.rgba);
});


test('interactive concept synthesis keeps recent variant identities distinct and exposes the salt', () => {
  const prompt = 'A lantern guardian explores a rain-soaked clockwork city';
  resetConceptDiversifierHistory();
  const variants = Array.from({ length: 12 }, (_, index) =>
    diversifyConceptPrompt({ prompt, seed: 2026, variationSalt: index + 1, avoidRecentRepeat: true })
  );
  assert.equal(new Set(variants.map((variant) => variant.variantSignature)).size, variants.length);
  assert.equal(new Set(variants.map((variant) => variant.variationSalt)).size, variants.length);
  assert.ok(variants.every((variant) => variant.variantSignature.endsWith(variant.variationSalt.toString(36))));
  const prompts = variants.map((variant) => buildDescriptivePromptFromContext(prompt, DEFAULT_GENERATION_CONTEXT, variant));
  assert.equal(new Set(prompts).size, variants.length);
  resetConceptDiversifierHistory();
});


test('synthesized GenerationContext prompt carries every context parameter and the selected variation', () => {
  const context = {
    ...DEFAULT_GENERATION_CONTEXT,
    CameraPerspective: 'portrait_bust' as const,
    ArtStyle: 'watercolor_hand' as const,
    SkillMovement: 'arcane_cast' as const,
    BehavioralStyle: 'mystic_sage' as const,
    DressStyle: 'Moonlit layered robe',
    HairStyle: 'Silver braided crown',
    DimensionMode: '3D' as const,
    ColorMood: 'Teal moonlight and copper sparks',
  };
  const variant = diversifyConceptPrompt({ prompt: 'A moonlit archive keeper', seed: 17, variationSalt: 29 });
  const synthesized = buildDescriptivePromptFromContext('A moonlit archive keeper', context, variant);
  for (const expected of ['Character Bust Portrait 256px', context.ArtStyle, context.SkillMovement, context.BehavioralStyle, context.DressStyle, context.HairStyle, context.DimensionMode, context.ColorMood!, variant.variantSignature, String(variant.variationSalt)]) {
    assert.ok(synthesized.includes(expected), `Expected synthesized prompt to include ${expected}`);
  }
});


test('pixel sprite rasterizer consumes canonical camera, lighting, brush and salt context', () => {
  const options = {
    cameraAngle: 'eye_level_hero' as const,
    lightingBias: 'golden_rim_chiaroscuro' as const,
    brushTechnique: 'crisp_pixel_dither' as const,
    stylisticSalt: 17,
  };
  const first = renderPixelSpriteFromPrompt(90210, 'lantern guardian', 'pixel', options);
  const repeat = renderPixelSpriteFromPrompt(90210, 'lantern guardian', 'pixel', options);
  const changed = renderPixelSpriteFromPrompt(90210, 'lantern guardian', 'pixel', {
    ...options,
    cameraAngle: 'low_angle_dramatic',
  });
  assert.deepEqual(first.rgba, repeat.rgba);
  assert.notDeepEqual(first.rgba, changed.rgba);
});

test('multi-pass generator integrates deterministic art direction without overriding explicit creative constraints', () => {
  const prompt = 'A young woman in a red dress with long braided hair standing in a garden';
  const first = constructMultiPassContext({ basePrompt: prompt, seed: 551, variationSalt: 11 });
  const second = constructMultiPassContext({ basePrompt: prompt, seed: 551, variationSalt: 12 });

  assert.notEqual(first.creativeDirection.styleId, second.creativeDirection.styleId);
  assert.notEqual(first.creativeDirection.composition, second.creativeDirection.composition);
  assert.ok(first.descriptivePrompt.includes('Creative Art Direction:'));
  assert.ok(first.creativeDirection.promptConstraints.some((constraint) => constraint.includes('red')));
  assert.equal(first.context.ArtStyle, ({
    pixel: 'pixel_art', retro: 'retro_8bit', anime: 'anime_cel', clay: 'clay_pastel',
    cyberpunk: 'cyberpunk_neon', dark: 'dark_gothic', flat: 'flat_vector', vector: 'flat_vector',
    watercolor: 'watercolor_hand', isometric: 'isometric_tactical', raycast: 'retro_raycast',
    realistis: 'semi_realistic_pbr', lowpoly: 'lowpoly_3d',
  } as const)[first.creativeDirection.styleId]);

  const renderedA = proceduralSpriteEngine.generate(prompt, 551, undefined, { variationSalt: 21 });
  const renderedB = proceduralSpriteEngine.generate(prompt, 551, undefined, { variationSalt: 22 });
  assert.notEqual(renderedA.styleId, renderedB.styleId);
  const selectedAStyle = constructMultiPassContext({
    basePrompt: prompt, seed: 551, variationSalt: 21,
  }).creativeDirection.styleId;
  const expectedContinuousStyle = selectedAStyle === 'pixel' ? 'vector' : selectedAStyle === 'retro' ? 'watercolor' : selectedAStyle === 'raycast' ? 'isometric' : selectedAStyle;
  assert.equal(renderedA.styleId, expectedContinuousStyle);
  assert.ok(renderedA.sprite.validation.passed);
  assert.ok(renderedB.sprite.validation.passed);
  assert.notEqual(renderedA.context.ArtStyle, renderedB.context.ArtStyle);

  const pinned = constructMultiPassContext({
    basePrompt: prompt,
    seed: 551,
    variationSalt: 11,
    context: { ...DEFAULT_GENERATION_CONTEXT, ArtStyle: 'watercolor_hand' },
  });
  assert.equal(pinned.creativeDirection.styleId, 'watercolor');
  assert.equal(pinned.context.ArtStyle, 'watercolor_hand');

  const pinnedDefaultStyle = constructMultiPassContext({
    basePrompt: prompt,
    seed: 551,
    variationSalt: 11,
    pinStylisticParams: true,
  });
  assert.equal(pinnedDefaultStyle.context.ArtStyle, DEFAULT_GENERATION_CONTEXT.ArtStyle);
  const pinnedExplicitDefault = constructMultiPassContext({
    basePrompt: prompt,
    seed: 551,
    variationSalt: 11,
    context: DEFAULT_GENERATION_CONTEXT,
  });
  assert.equal(pinnedDefaultStyle.creativeDirection.styleId, pinnedExplicitDefault.creativeDirection.styleId);
  assert.equal(pinned.creativeDirection.camera, 'orthographic');
  assert.equal(pinned.creativeDirection.palette, 'warm-analogous');
  assert.equal(pinned.creativeDirection.surfaceTechnique, 'dry-brush');

  const blueprint = generateCompleteGameBlueprint(
    551, prompt, undefined, { ...DEFAULT_GENERATION_CONTEXT, ArtStyle: 'watercolor_hand' }, 11,
  );
  assert.equal(blueprint.conceptDiversification !== undefined, true);
  assert.equal(blueprint.proceduralKernel !== undefined, true);
  assert.equal(blueprint.generationContext?.ArtStyle, 'watercolor_hand');
});

test('conceptDiversifier skips negated color locks and handles non-finite salts safely', () => {
  const boundaries = extractPromptBoundaries('Buat karakter tanpa warna merah, gunakan warna biru');
  assert.equal(boundaries.lockedColorName, 'Cerulean / Biru');

  const noColor = extractPromptBoundaries('Create a knight with no red armor');
  assert.equal(noColor.lockedColorName, null);

  const nanSalt = diversifyConceptPrompt({
    prompt: 'Pendekar biru 2D',
    seed: 123,
    variationSalt: Number.NaN,
  });
  assert.equal(nanSalt.variationSalt, 0);
});

test('consecutive variation salts achieve full-cycle layout, audio, weather, and blueprint composition diversity within A70 caps', () => {
  const prompt = 'Pendekar lentera berpetualang di kuil kuno';
  const bps = Array.from({ length: 6 }, (_, i) =>
    generateCompleteGameBlueprint(2026, prompt, undefined, undefined, i + 1)
  );
  assert.equal(new Set(bps.map((b) => b.conceptDiversification!.levelLayout.id)).size, 6);
  assert.equal(new Set(bps.map((b) => b.conceptDiversification!.audioDirection.id)).size, 6);
  assert.equal(new Set(bps.map((b) => b.conceptDiversification!.weatherAtmosphere.id)).size, 6);
  assert.ok(new Set(bps.map((b) => b.prefabs.length)).size >= 2);
  assert.ok(new Set(bps.map((b) => b.prefabs.map((p) => `${p.kind}:${Math.round(p.x / 20)}:${Math.round(p.y / 20)}`).join('|'))).size >= 5);
  for (const bp of bps) {
    assert.equal(bp.budgetReport.passesA70, true);
    assert.ok(bp.rules.some((r) => r.id === 'rule_audio_weather'));
  }
});
