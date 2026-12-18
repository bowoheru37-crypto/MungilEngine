import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConstructiveDrawingPlan,
  inferDrawingCategory,
  inferShapeLanguage,
} from './constructiveDrawing.ts';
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

test('prompt-selected visual focus adds specialized construction passes without replacing category grammar', () => {
  const plan = buildConstructiveDrawingPlan(
    'Anime portrait of a warrior with braided hair, satin cloth cloak, detailed hands, polished bronze armor and isometric temple architecture',
    23
  );
  assert.equal(plan.category, 'humanoid');
  assert.match(plan.artDirectionGuide, /Mungil Signature/);
  assert.match(plan.valueStructureGuide, /thumbnail scale/);
  assert.match(plan.materialResponseGuide, /metals/);
  assert.match(plan.edgeHierarchyGuide, /focal/);
  assert.match(plan.compositionGuide, /negative space/);
  assert.match(plan.detailBudgetGuide, /mobile performance budget/);
  assert.ok(plan.visualFocusGuides.some((guide) => guide.startsWith('Face construction:')));
  assert.ok(plan.visualFocusGuides.some((guide) => guide.startsWith('Hair construction:')));
  assert.ok(plan.visualFocusGuides.some((guide) => guide.startsWith('Garment construction:')));
  assert.ok(plan.visualFocusGuides.some((guide) => guide.startsWith('Stylized character pass:')));
  assert.ok(plan.visualFocusGuides.some((guide) => guide.startsWith('Hand and foot construction:')));
  assert.ok(plan.visualFocusGuides.some((guide) => guide.startsWith('Material study:')));
  assert.ok(plan.visualFocusGuides.some((guide) => guide.startsWith('Architectural pass:')));
  assert.match(plan.promptGuidance, /preserve intentional asymmetry/);
  assert.match(plan.promptGuidance, /do not imitate a named living artist/);
});

test('construction planner validates runtime inputs and bounds prompt analysis', () => {
  assert.throws(() => buildConstructiveDrawingPlan(null as never), {
    name: 'TypeError', message: 'DRAWING_PROMPT_MUST_BE_A_STRING',
  });
  assert.throws(() => buildConstructiveDrawingPlan('valid prompt', Number.NaN), {
    name: 'RangeError', message: 'DRAWING_SEED_MUST_BE_A_SAFE_INTEGER',
  });
  assert.throws(() => buildConstructiveDrawingPlan('valid prompt', Number.MAX_SAFE_INTEGER + 1), {
    name: 'RangeError', message: 'DRAWING_SEED_MUST_BE_A_SAFE_INTEGER',
  });
  const longPrompt = 'x'.repeat(16_384) + ' face portrait';
  const plan = buildConstructiveDrawingPlan(longPrompt, 7);
  assert.equal(plan.category, 'object', 'content beyond the work bound must not affect category or focus inference');
  assert.deepEqual(plan.visualFocusGuides, []);
});

test('specialist construction rules cover perspective, MMD, pixel art, CAD, pose and coloring', () => {
  const cases: Array<[string, string]> = [
    ['two-point perspective drawing of a tower', 'Perspective pass:'],
    ['MMD PMX VMD model with IK bones', 'MMD interoperability pass:'],
    ['pixel art sprite sheet', 'Pixel-art pass:'],
    ['parametric CAD mechanical bracket blueprint', 'CAD pass:'],
    ['a dancer jumping pose with balanced support', 'Pose construction:'],
    ['digital coloring and shading palette', 'Digital coloring pass:'],
  ];
  for (const [prompt, expected] of cases) {
    const plan = buildConstructiveDrawingPlan(prompt, 11);
    assert.ok(plan.visualFocusGuides.some((guide) => guide.startsWith(expected)), prompt);
  }
});

test('classical atelier methodologies, shape language inference, and photorealism optics guides are populated per category', () => {
  assert.equal(inferShapeLanguage('friendly round slime mascot', 'creature'), 'circle');
  assert.equal(inferShapeLanguage('stoic heavy paladin fortress golem', 'humanoid'), 'square');
  assert.equal(inferShapeLanguage('fierce assassin demon boss blade', 'humanoid'), 'triangle');

  const hero = buildConstructiveDrawingPlan('photorealistic portrait warrior with rim lighting and sss', 31);
  assert.ok(hero.masterMethods.some((m) => /Bridgman/i.test(m)));
  assert.ok(hero.masterMethods.some((m) => /Reilly/i.test(m)));
  assert.ok(hero.masterMethods.some((m) => /Asaro/i.test(m)));
  assert.match(hero.lightingOpticsGuide, /Ambient Occlusion/i);
  assert.match(hero.lightingOpticsGuide, /Subsurface Scattering/i);
  assert.ok(hero.visualFocusGuides.some((g) => g.startsWith('Photorealism & Atelier Optics pass:')));

  const temple = buildConstructiveDrawingPlan('stone temple fortress', 31);
  assert.equal(temple.shapeLanguage, 'square');
  assert.ok(temple.masterMethods.some((m) => /Ching|Vitruvian/i.test(m)));

  const vehicle = buildConstructiveDrawingPlan('futuristic motorcycle racer', 31);
  assert.ok(vehicle.masterMethods.some((m) => /Scott Robertson/i.test(m)));
});
