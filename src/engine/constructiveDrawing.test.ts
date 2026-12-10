import test from 'node:test';
import assert from 'node:assert/strict';
import { buildConstructiveDrawingPlan, inferDrawingCategory } from './constructiveDrawing.ts';
import { renderPixelSpriteFromPrompt } from './pixelSpriteEngine.ts';

test('classifies all supported constructive drawing families', () => {
  const cases = [
    ['young woman warrior', 'humanoid'],
    ['lantern guardian', 'humanoid'],
    ['red fox running', 'animal'],
    ['ancient dragon with wings', 'creature'],
    ['bamboo tree and orchid flowers', 'plant'],
    ['isometric stone temple', 'building'],
    ['wooden chair with curved back', 'furniture'],
    ['retro motorcycle', 'vehicle'],
    ['crystal lantern artifact', 'object'],
  ] as const;
  for (const [prompt, expected] of cases) assert.equal(inferDrawingCategory(prompt), expected, prompt);
});

test('construction plans are deterministic and category-specific', () => {
  const first = buildConstructiveDrawingPlan('red fox running', 1234);
  const replay = buildConstructiveDrawingPlan('red fox running', 1234);
  const other = buildConstructiveDrawingPlan('red fox running', 1235);
  assert.deepEqual(first, replay);
  assert.equal(first.category, 'animal');
  assert.ok(first.primitives.includes('ellipsoid'));
  assert.match(first.promptGuidance, /species-specific/);
  assert.notDeepEqual(first.primitives, other.primitives);
});

test('architecture and botanical plans include structural validation guidance', () => {
  const building = buildConstructiveDrawingPlan('stone temple with columns', 9);
  const plant = buildConstructiveDrawingPlan('bonsai tree with roots', 9);
  assert.ok(building.validationChecks.some((check) => check.includes('perspective')));
  assert.ok(plant.validationChecks.some((check) => check.includes('growth')));
  assert.ok(building.stages.indexOf('primary-masses') < building.stages.indexOf('detail'));
  assert.ok(plant.stages.indexOf('structure') < plant.stages.indexOf('surface'));
});

test('local rasterizer produces validated category-aware sprites for non-humanoid subjects', () => {
  const subjects = [
    'red fox running',
    'ancient dragon with wings',
    'bamboo tree',
    'stone temple',
    'wooden chair',
    'retro motorcycle',
    'crystal lantern artifact',
  ];
  const signatures = new Set<string>();
  for (const subject of subjects) {
    const sprite = renderPixelSpriteFromPrompt(77, subject, 'pixel');
    assert.equal(sprite.validation.passed, true, subject);
    signatures.add(Array.from(sprite.rgba).join(','));
  }
  assert.equal(signatures.size, subjects.length, 'each category should produce a distinct construction silhouette');
});

test('seeded category construction changes silhouettes, not only palette colors', () => {
  const first = renderPixelSpriteFromPrompt(101, 'red fox running', 'pixel');
  const second = renderPixelSpriteFromPrompt(102, 'red fox running', 'pixel');
  const alphaMask = (rgba: Uint8ClampedArray) =>
    Array.from({ length: rgba.length / 4 }, (_, index) => rgba[index * 4 + 3]! > 0 ? '1' : '0').join('');
  assert.notEqual(alphaMask(first.rgba), alphaMask(second.rgba));
});


test('Mungil art direction adds deterministic value, material, edge and composition guidance', () => {
  const plan = buildConstructiveDrawingPlan('ancient dragon with bronze scales', 481);
  assert.match(plan.artDirectionGuide, /Mungil Signature/);
  assert.match(plan.valueStructureGuide, /value groups/);
  assert.match(plan.materialResponseGuide, /metals/);
  assert.match(plan.edgeHierarchyGuide, /sharp edges/);
  assert.match(plan.compositionGuide, /negative space/);
  assert.match(plan.detailBudgetGuide, /mobile performance budget/);
  assert.match(plan.promptGuidance, /Mungil Signature/);
  assert.deepEqual(plan, buildConstructiveDrawingPlan('ancient dragon with bronze scales', 481));
});

test('art direction preserves category-specific structure and does not replace selected styles', () => {
  const plant = buildConstructiveDrawingPlan('bamboo tree with broad leaves', 17);
  const vehicle = buildConstructiveDrawingPlan('retro motorcycle', 17);
  assert.equal(plant.category, 'plant');
  assert.equal(vehicle.category, 'vehicle');
  assert.match(plant.anatomyOrStructureGuide, /root, trunk, branch/);
  assert.match(vehicle.anatomyOrStructureGuide, /chassis/);
  assert.ok(plant.promptGuidance.length < 8_000);
});


test('pixel raster shading is deterministic and adds geometry-aware tonal variation', () => {
  const first = renderPixelSpriteFromPrompt(912, 'lantern guardian with bronze armor', 'anime');
  const replay = renderPixelSpriteFromPrompt(912, 'lantern guardian with bronze armor', 'anime');
  assert.deepEqual(first.rgba, replay.rgba);
  const tones = new Set<number>();
  for (let i = 0; i < first.rgba.length; i += 4) {
    if (first.rgba[i + 3]! > 0) {
      tones.add((first.rgba[i]! << 16) | (first.rgba[i + 1]! << 8) | first.rgba[i + 2]!);
    }
  }
  assert.ok(tones.size >= 3);
  assert.equal(first.validation.passed, true);
});


test('prompt-selected specialist guides cover face, hair, clothing and art-style workflows', () => {
  const portrait = buildConstructiveDrawingPlan('anime girl portrait with detailed face, long hair and dress', 41);
  assert.ok(portrait.visualFocusGuides.some((guide) => guide.includes('Face construction')));
  assert.ok(portrait.visualFocusGuides.some((guide) => guide.includes('Hair construction')));
  assert.ok(portrait.visualFocusGuides.some((guide) => guide.includes('Garment construction')));
  assert.ok(portrait.visualFocusGuides.some((guide) => guide.includes('Stylized character pass')));
  assert.ok(portrait.promptGuidance.includes('Face construction'));
  assert.deepEqual(portrait, buildConstructiveDrawingPlan('anime girl portrait with detailed face, long hair and dress', 41));
});

test('specialist guides add perspective, CAD, MMD, pixel-art and coloring constraints only when requested', () => {
  const prompt = 'MMD PMX anime sprite pixel art CAD blueprint perspective coloring';
  const plan = buildConstructiveDrawingPlan(prompt, 7);
  for (const label of ['MMD interoperability', 'Pixel-art pass', 'Perspective pass', 'CAD pass', 'Digital coloring pass']) {
    assert.ok(plan.visualFocusGuides.some((guide) => guide.includes(label)), label);
  }
  const plain = buildConstructiveDrawingPlan('simple wooden box', 7);
  assert.equal(plain.visualFocusGuides.length, 0);
});


test('pixel sprite rasterizer rejects invalid numeric inputs before allocating buffers', () => {
  assert.throws(() => renderPixelSpriteFromPrompt(Number.NaN, 'hero', 'anime'), /SEED_MUST_BE_A_SAFE_INTEGER/);
  assert.throws(() => renderPixelSpriteFromPrompt(7, 'hero', 'anime', { size: Number.POSITIVE_INFINITY }), /SIZE_MUST_BE_FINITE/);
  assert.throws(() => renderPixelSpriteFromPrompt(7, 'hero', 'anime', { framePhase: 1.5 }), /FRAME_PHASE_MUST_BE_A_SAFE_INTEGER/);
  assert.throws(() => renderPixelSpriteFromPrompt(7, 'hero', 'anime', { stylisticSalt: Number.NaN }), /STYLISTIC_SALT_MUST_BE_A_SAFE_INTEGER/);
});


test('drawing planner rejects invalid runtime inputs and bounds specialist prompt processing', () => {
  assert.throws(() => buildConstructiveDrawingPlan(42 as unknown as string, 1), /PROMPT_MUST_BE_A_STRING/);
  assert.throws(() => buildConstructiveDrawingPlan('hero', Number.NaN), /SEED_MUST_BE_A_SAFE_INTEGER/);
  assert.throws(() => buildConstructiveDrawingPlan('hero', 1.5), /SEED_MUST_BE_A_SAFE_INTEGER/);
  assert.throws(() => buildConstructiveDrawingPlan('hero', Number.MAX_SAFE_INTEGER + 1), /SEED_MUST_BE_A_SAFE_INTEGER/);
  const longPrompt = `portrait with hands, feet, running pose, bronze armor ${'detail '.repeat(3000)}`;
  const plan = buildConstructiveDrawingPlan(longPrompt, 5);
  assert.ok(plan.promptGuidance.length < 8_000);
  assert.ok(plan.visualFocusGuides.some((guide) => guide.includes('Hand and foot construction')));
  assert.ok(plan.visualFocusGuides.some((guide) => guide.includes('Pose construction')));
  assert.ok(plan.visualFocusGuides.some((guide) => guide.includes('Material study')));
});

test('specialist anatomy and material guides are selected only by relevant prompt terms', () => {
  const plan = buildConstructiveDrawingPlan('character with expressive hands, dancing pose and silk dress', 83);
  assert.ok(plan.visualFocusGuides.some((guide) => guide.includes('Hand and foot construction')));
  assert.ok(plan.visualFocusGuides.some((guide) => guide.includes('Pose construction')));
  assert.ok(plan.visualFocusGuides.some((guide) => guide.includes('Material study')));
  const plain = buildConstructiveDrawingPlan('simple wooden box', 83);
  assert.equal(plain.visualFocusGuides.some((guide) => guide.includes('Hand and foot construction')), false);
});
