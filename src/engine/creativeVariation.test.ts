import assert from 'node:assert/strict';
import test from 'node:test';
import { ART_STYLES } from './artStyles.ts';
import { buildCreativeVariationPlan } from './creativeVariation.ts';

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
    /CREATIVE_SEED_MUST_BE_A_SAFE_INTEGER/,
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
