import assert from 'node:assert/strict';
import test from 'node:test';
import { ART_STYLES } from './artStyles.ts';
import { buildCreativeVariationPlan, formatCreativeVariationBrief } from './creativeVariation.ts';

test('creative variation is deterministic and produces a stable 64-bit prompt fingerprint', () => {
  const input = {
    prompt: 'Pixel art red robot, full-body, no text',
    seed: 42,
    variationIndex: 0,
  };
  const first = buildCreativeVariationPlan(input);
  const replay = buildCreativeVariationPlan(input);
  assert.deepEqual(replay, first);
  assert.match(first.promptFingerprint, /^[0-9a-f]{16}$/);
  assert.match(first.variantSignature, /^CV-[0-9A-F]{8}$/);
  assert.equal(first.styleId, 'pixel');
  assert.equal(first.camera, 'full-body');
  assert.ok(first.promptConstraints.some((item) => item.includes('red')));
  assert.ok(first.promptConstraints.some((item) => item.includes('no text')));
  assert.equal(first.paletteReference.length, 10);
  assert.equal(first.paletteReference, ART_STYLES.pixel.palette);
});

test('creative prompt normalization is Unicode-canonical and locale-independent', () => {
  const composed = buildCreativeVariationPlan({
    prompt: 'Café robot pixel art',
    seed: 7,
    variationIndex: 3,
  });
  const decomposed = buildCreativeVariationPlan({
    prompt: 'Cafe\u0301 robot pixel art',
    seed: 7,
    variationIndex: 3,
  });
  assert.equal(composed.promptFingerprint, decomposed.promptFingerprint);
  assert.equal(composed.direction, decomposed.direction);
  assert.deepEqual(composed.paletteReference, decomposed.paletteReference);

  const caseVariant = buildCreativeVariationPlan({
    prompt: 'CAFÉ ROBOT PIXEL ART',
    seed: 7,
    variationIndex: 3,
  });
  assert.equal(composed.promptFingerprint, caseVariant.promptFingerprint);
});

test('variation indices change unlocked art direction but preserve explicit user constraints', () => {
  const base = {
    prompt: 'pixel art full-body red robot, no text',
    seed: 2026,
    styleId: 'anime' as const,
    camera: 'portrait' as const,
    palette: 'earth-muted' as const,
    variationIndex: 0,
  };
  const first = buildCreativeVariationPlan(base);
  const second = buildCreativeVariationPlan({ ...base, variationIndex: 1 });
  assert.equal(first.styleId, 'anime');
  assert.equal(second.styleId, 'anime');
  assert.equal(first.camera, 'portrait');
  assert.equal(second.camera, 'portrait');
  assert.equal(first.palette, 'earth-muted');
  assert.equal(second.palette, 'earth-muted');
  assert.ok(
    first.lineLanguage !== second.lineLanguage ||
    first.surfaceTechnique !== second.surfaceTechnique ||
    first.composition !== second.composition ||
    first.artDirector !== second.artDirector ||
    first.lightDirection !== second.lightDirection ||
    first.atmosphere !== second.atmosphere ||
    first.materialFinish !== second.materialFinish ||
    first.focalTreatment !== second.focalTreatment ||
    first.scaleContrast !== second.scaleContrast ||
    first.elementTwist !== second.elementTwist ||
    first.silhouetteStrategy !== second.silhouetteStrategy ||
    first.detailDensity !== second.detailDensity,
    'at least one unpinned creative dimension must vary',
  );
  assert.ok(first.promptConstraints.some((item) => item.includes('red')));
  assert.ok(second.promptConstraints.some((item) => item.includes('red')));
  assert.ok(first.promptConstraints.some((item) => item.includes('no text')));
  assert.ok(second.promptConstraints.some((item) => item.includes('no text')));
});

test('prompt fingerprint changes with prompt content but not seed or variation index', () => {
  const plan = buildCreativeVariationPlan({
    prompt: 'isometric stone castle',
    seed: 1,
    variationIndex: 0,
  });
  const differentSeed = buildCreativeVariationPlan({
    prompt: 'isometric stone castle',
    seed: 2,
    variationIndex: 0,
  });
  const differentVariation = buildCreativeVariationPlan({
    prompt: 'isometric stone castle',
    seed: 1,
    variationIndex: 1,
  });
  const differentPrompt = buildCreativeVariationPlan({
    prompt: 'isometric stone keep',
    seed: 1,
    variationIndex: 0,
  });
  assert.equal(plan.promptFingerprint, differentSeed.promptFingerprint);
  assert.equal(plan.promptFingerprint, differentVariation.promptFingerprint);
  assert.notEqual(plan.promptFingerprint, differentPrompt.promptFingerprint);
  assert.notDeepEqual(plan, differentSeed);
  assert.notDeepEqual(plan, differentVariation);
});

test('creative variation rejects invalid seed, index and explicit art-direction values', () => {
  assert.throws(
    () => buildCreativeVariationPlan({ prompt: 'robot', seed: Number.NaN, variationIndex: 0 }),
    /CREATIVE_SEED_MUST_BE_UINT32/,
  );
  assert.throws(
    () => buildCreativeVariationPlan({ prompt: 'robot', seed: -1, variationIndex: 0 }),
    /CREATIVE_SEED_MUST_BE_UINT32/,
  );
  assert.throws(
    () => buildCreativeVariationPlan({ prompt: 'robot', seed: 0x1_0000_0000, variationIndex: 0 }),
    /CREATIVE_SEED_MUST_BE_UINT32/,
  );
  assert.throws(
    () => buildCreativeVariationPlan({ prompt: 'robot', seed: 1, variationIndex: -1 }),
    /CREATIVE_VARIATION_INDEX_MUST_BE_A_NON_NEGATIVE_SAFE_INTEGER/,
  );
  assert.throws(
    () => buildCreativeVariationPlan({ prompt: 'robot', seed: 1, variationIndex: 0, styleId: 'unknown' as never }),
    /CREATIVE_STYLE_ID_UNSUPPORTED/,
  );
  assert.throws(
    () => buildCreativeVariationPlan({ prompt: 'robot', seed: 1, variationIndex: 0, camera: 'fisheye' as never }),
    /CREATIVE_CAMERA_UNSUPPORTED/,
  );
  assert.throws(
    () => buildCreativeVariationPlan({ prompt: 'robot', seed: 1, variationIndex: 0, atmosphere: 'vacuum' as never }),
    /CREATIVE_ATMOSPHERE_UNSUPPORTED/,
  );
  assert.throws(
    () => buildCreativeVariationPlan({ prompt: 42 as never, seed: 1, variationIndex: 0 }),
    /CREATIVE_PROMPT_MUST_BE_A_STRING/,
  );
});

test('creative variation skips negated styles/colors and preserves multiple explicit exclusions', () => {
  const plan = buildCreativeVariationPlan({
    prompt: 'no pixel art, watercolor portrait, no red dress, blue cloak, no text, no logo',
    seed: 9,
    variationIndex: 0,
  });
  assert.equal(plan.styleId, 'watercolor');
  assert.ok(plan.promptConstraints.some((c) => /blue/i.test(c)));
  assert.ok(!plan.promptConstraints.some((c) => /requested color: red/i.test(c)));
  assert.ok(plan.promptConstraints.some((c) => /no text/i.test(c)));
  assert.ok(plan.promptConstraints.some((c) => /no logo/i.test(c)));
});

test('same prompt across 20 consecutive variations yields 20 unique signatures and wide orthogonal diversity', () => {
  const prompt = 'Pendekar lentera dengan jubah merah dan emas dari batu kuno, tanpa teks';
  const plans = Array.from({ length: 20 }, (_, variationIndex) =>
    buildCreativeVariationPlan({ prompt, seed: 2026, variationIndex }),
  );
  const uniqueSignatures = new Set(plans.map((p) => p.variantSignature));
  assert.equal(uniqueSignatures.size, 20);
  assert.ok(new Set(plans.map((p) => p.styleId)).size >= 8);
  assert.ok(new Set(plans.map((p) => p.camera)).size >= 5);
  assert.ok(new Set(plans.map((p) => p.atmosphere)).size >= 7);
  assert.ok(new Set(plans.map((p) => p.palette)).size >= 5);
  assert.ok(new Set(plans.map((p) => p.composition)).size >= 5);
  assert.ok(new Set(plans.map((p) => p.materialFinish)).size >= 6);
  assert.ok(new Set(plans.map((p) => p.elementTwist)).size >= 8);

  for (const plan of plans) {
    assert.equal(plan.languageHint, 'id');
    assert.ok(plan.requestedColors.some((c) => /merah/i.test(c)));
    assert.ok(plan.requestedColors.some((c) => /emas/i.test(c)));
    assert.ok(plan.promptConstraints.some((c) => /batu/i.test(c)));
    assert.ok(plan.promptConstraints.some((c) => /tanpa teks/i.test(c)));
  }

  const compact = formatCreativeVariationBrief(plans[0]!, { compact: true });
  assert.ok(compact.includes(plans[0]!.variantSignature));
});

test('negated camera keywords do not falsely lock camera projection', () => {
  const seenCameras = new Set(
    Array.from({ length: 12 }, (_, i) =>
      buildCreativeVariationPlan({ prompt: 'not isometric, not portrait, floating sanctuary ruin', seed: 11, variationIndex: i }).camera,
    ),
  );
  assert.ok(seenCameras.size >= 4);
});

test('Indonesian visual-style and framing language is interpreted as explicit creative constraints', () => {
  const photoreal = buildCreativeVariationPlan({
    prompt: 'Karakter pendekar fotorealistis, render 3D realistis seperti foto, seluruh tubuh',
    seed: 31,
    variationIndex: 4,
  });
  assert.equal(photoreal.styleId, 'realistis');
  assert.equal(photoreal.camera, 'full-body');

  const watercolor = buildCreativeVariationPlan({
    prompt: 'Lukisan cat air seorang penjaga hutan, tampak belakang dengan proyeksi ortografik',
    seed: 31,
    variationIndex: 4,
  });
  assert.equal(watercolor.styleId, 'watercolor');
  assert.equal(watercolor.camera, 'orthographic');

  const isometric = buildCreativeVariationPlan({
    prompt: 'Kota fantasi isometrik dengan jembatan batu',
    seed: 31,
    variationIndex: 4,
  });
  assert.equal(isometric.camera, 'isometric');

  const explicitIsometric = buildCreativeVariationPlan({
    prompt: 'Bangunan fantasi dengan kamera isometrik',
    seed: 1,
    variationIndex: 0,
  });
  assert.equal(explicitIsometric.camera, 'isometric');
});

test('negated Indonesian style requests do not override the positive art direction', () => {
  const plan = buildCreativeVariationPlan({
    prompt: 'Bukan seni piksel; buat karakter fotorealistis dengan detail kulit alami',
    seed: 32,
    variationIndex: 0,
  });
  assert.equal(plan.styleId, 'realistis');
});

test('Indonesian camera elevation and viewpoint terms are retained as constraints', () => {
  const plan = buildCreativeVariationPlan({
    prompt: 'Benteng kuno tampak belakang dari sudut rendah, kamera sejajar mata',
    seed: 77,
    variationIndex: 2,
  });
  assert.equal(plan.camera, 'orthographic');
  assert.ok(plan.promptConstraints.some((item) => /requested view or camera angle/i.test(item)));
});
