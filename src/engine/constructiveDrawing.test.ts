import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConstructiveDrawingPlan,
  generateConstructiveFaceLandmarks68,
  sampleConstructiveFbm2D,
  sampleConstructiveValueNoise2D,
  sampleConstructiveVoronoi2D,
  solveConstructiveTwoBoneIk2D,
  inferDrawingCategory,
  inferShapeLanguage,
} from './constructiveDrawing.ts';
import { renderPixelSpriteFromPrompt } from './pixelSpriteEngine.ts';
import {
  autoRigHumanoidMesh,
  buildConstructiveDrawingPlan as buildUnifiedCharacterPlan,
  createHumanCharacter,
  exportHumanoidGlb,
  generateHumanoidAsset,
  generateHumanoidLodSet,
  resetHumanoidRestPose,
  retargetHumanoidClip,
} from './humanCharacterSystem.ts';
import { buildCreativeVariationPlan } from './creativeVariation.ts';
import { buildPixiSpritesheetManifest, buildSpriteAtlas, type PixiSpritesheetFrame } from './spriteAtlas.ts';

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

test('photorealism profile emits structured anatomy, optics and artifact gates without claiming generation success', () => {
  const portrait = buildConstructiveDrawingPlan(
    'photorealistic full-body humanoid portrait, three-quarter camera, physically based skin and studio lighting',
    2026
  );
  const animal = buildConstructiveDrawingPlan('hyperrealistic running wolf in natural light', 2026);
  const stylized = buildConstructiveDrawingPlan('stylized fantasy humanoid character', 2026);

  assert.equal(portrait.photorealismProfile.enabled, true);
  assert.equal(portrait.photorealismProfile.target, 'photoreal');
  assert.ok(portrait.photorealismProfile.anatomyLandmarks.includes('cranium-centerline'));
  assert.ok(portrait.photorealismProfile.anatomyLandmarks.includes('finger-joints'));
  assert.deepEqual(portrait.photorealismProfile.requiredViews, ['front', 'side', 'three-quarter']);
  assert.deepEqual(portrait.photorealismProfile.directionalViews.map((view) => view.azimuthDeg),
    [0, 45, 90, 135, 180, 225, 270, 315]);
  assert.equal(portrait.photorealismProfile.directionalViews.length, 8);
  assert.equal(portrait.photorealismProfile.cameraSystem.lockSubjectScaleAcrossDirections, true);
  assert.deepEqual(portrait.photorealismProfile.cameraSystem.orbitElevationDeg, [10, 25, 45]);
  assert.ok(portrait.photorealismProfile.poseConsistencyChecks.some((check) => check.includes('mirrored-texture')));
  assert.ok(portrait.photorealismProfile.opticalChecks.some((check) => check.includes('Fresnel')));
  assert.ok(portrait.photorealismProfile.acceptanceChecks.some((check) => check.includes('imported bytes')));
  assert.equal(portrait.photorealismProfile.evidenceBoundary, 'planner-constraints-only');

  assert.equal(animal.photorealismProfile.enabled, true);
  assert.ok(animal.photorealismProfile.anatomyLandmarks.includes('scapula'));
  assert.equal(stylized.photorealismProfile.enabled, false);
  assert.equal(stylized.photorealismProfile.target, 'stylized');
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

test('Loomis, Vilppu, Hogarth, Notan, and Gurney gamut metrics and focus rules are deterministic and Unicode-safe', () => {
  const hero = buildConstructiveDrawingPlan(
    'heroic knight portrait in three-quarter view using loomis cranium, vilppu gesture flow, hogarth dynamic anatomy, notan chiaroscuro, and limited gamut palette',
    42
  );
  assert.ok(hero.masterMethods.some((m) => /Andrew Loomis/i.test(m)));
  assert.ok(hero.masterMethods.some((m) => /Vilppu/i.test(m)));
  assert.ok(hero.masterMethods.some((m) => /Hogarth/i.test(m)));
  assert.ok(hero.masterMethods.some((m) => /Notan/i.test(m)));
  assert.equal(hero.loomisMetrics.headUnits, 8.0);
  assert.ok(Math.abs(hero.loomisMetrics.cranialYawDeg) === 24);
  assert.ok(hero.loomisMetrics.ribcageTiltDeg * hero.loomisMetrics.pelvisCounterTiltDeg <= 0, 'contrapposto tilts must oppose');
  assert.equal(hero.loomisMetrics.notanTargetLightRatio, 0.36);
  assert.ok(hero.loomisMetrics.goldenRatioFocalX === 0.382 || hero.loomisMetrics.goldenRatioFocalX === 0.618);
  assert.equal(hero.loomisMetrics.recommendedConstructionMode, 'loomis');
  assert.match(hero.notanGuide, /Notan 2-value check:/);
  assert.ok(hero.visualFocusGuides.some((g) => g.startsWith('Loomis Ball-and-Plane pass:')));
  assert.ok(hero.visualFocusGuides.some((g) => g.startsWith('Vilppu Gesture pass:')));
  assert.ok(hero.visualFocusGuides.some((g) => g.startsWith('Hogarth Dynamic Anatomy pass:')));
  assert.ok(hero.visualFocusGuides.some((g) => g.startsWith('Notan 2-value check:')));
  assert.ok(hero.visualFocusGuides.some((g) => g.startsWith('Gurney Gamut Masking pass:')));
  assert.match(hero.promptGuidance, /Loomis scaffold: 8 head-units/);

  const chibi = buildConstructiveDrawingPlan('cute chibi mage', 7);
  assert.equal(chibi.loomisMetrics.headUnits, 4.2);
  assert.equal(chibi.loomisMetrics.recommendedConstructionMode, 'reilly');

  const unicodeBoundary = '😀'.repeat(16_383) + ' face';
  const bounded = buildConstructiveDrawingPlan(unicodeBoundary, 5);
  assert.equal(bounded.visualFocusGuides.length, 0, 'Unicode-safe truncation must bound code points cleanly without splitting pairs');
});


test('creative variation plans are reproducible and diversify the visual interpretation without changing prompt constraints', () => {
  const prompt = 'a fantasy girl in an elegant red dress standing in a magical garden';
  const variants = Array.from({ length: 12 }, (_, variationIndex) =>
    buildCreativeVariationPlan({ prompt, seed: 2026, variationIndex }),
  );
  assert.deepEqual(variants[0], buildCreativeVariationPlan({ prompt, seed: 2026, variationIndex: 0 }));
  assert.equal(new Set(variants.map((variant) => variant.styleId)).size, 12);
  assert.equal(new Set(variants.map((variant) => variant.camera)).size, 7);
  assert.ok(new Set(variants.map((variant) => variant.palette)).size > 1);
  assert.ok(new Set(variants.map((variant) => variant.composition)).size > 1);
  assert.ok(variants.every((variant) => variant.promptConstraints.some((constraint) => constraint.includes('red'))));
  assert.ok(variants.every((variant) => variant.direction.includes('Keep the prompt subject')));
});

test('explicit art direction locks requested style and framing while other axes remain variable', () => {
  const prompt = 'photorealistic full-body portrait of a woman wearing a blue silk dress';
  const first = buildCreativeVariationPlan({ prompt, seed: 88, variationIndex: 0 });
  const second = buildCreativeVariationPlan({ prompt, seed: 88, variationIndex: 1 });
  assert.equal(first.styleId, 'realistis');
  assert.equal(second.styleId, 'realistis');
  assert.equal(first.camera, 'full-body');
  assert.equal(second.camera, 'full-body');
  assert.notEqual(first.lineLanguage, second.lineLanguage);
  assert.ok(first.promptConstraints.some((constraint) => constraint.includes('blue')));
});

test('explicit creative overrides remain locked and invalid variation inputs fail closed', () => {
  const locked = buildCreativeVariationPlan({
    prompt: 'a fantasy castle',
    seed: 4,
    variationIndex: 0,
    styleId: 'watercolor',
    camera: 'wide-cinematic',
    palette: 'earth-muted',
  });
  assert.equal(locked.styleId, 'watercolor');
  assert.equal(locked.camera, 'wide-cinematic');
  assert.equal(locked.palette, 'earth-muted');
  assert.throws(() => buildCreativeVariationPlan({ prompt: 'hero', seed: Number.NaN, variationIndex: 0 }), /CREATIVE_SEED_MUST_BE_UINT32/);
  assert.throws(() => buildCreativeVariationPlan({ prompt: 'hero', seed: 1, variationIndex: -1 }), /CREATIVE_VARIATION_INDEX_MUST_BE_A_NON_NEGATIVE_SAFE_INTEGER/);
  assert.throws(() => buildCreativeVariationPlan({ prompt: 'hero', seed: 1, variationIndex: 0, styleId: 'unknown' as never }), /CREATIVE_STYLE_ID_UNSUPPORTED/);
});
 
test('photoreal humanoid planner exposes detailed facial landmarks and honest eight-direction camera gates', () => {
  const plan = buildConstructiveDrawingPlan('Photorealistic full-body humanoid portrait, front view', 2026);
  const profile = plan.photorealismProfile;
  assert.equal(profile.enabled, true);
  assert.equal(profile.evidenceBoundary, 'planner-constraints-only');
  const requiredLandmarks = [
    'glabella', 'nasion', 'left-inner-canthus', 'right-inner-canthus',
    'left-outer-canthus', 'right-outer-canthus', 'left-zygion', 'right-zygion',
    'left-alare', 'right-alare', 'subnasale', 'philtrum', 'upper-lip-center',
    'stomion', 'lower-lip-center', 'left-mouth-corner', 'right-mouth-corner',
    'menton', 'left-gonion', 'right-gonion', 'left-tragion', 'right-tragion',
  ];
  for (const landmark of requiredLandmarks) {
    assert.ok(profile.anatomyLandmarks.includes(landmark), `missing planned landmark: ${landmark}`);
  }
  assert.deepEqual(
    profile.directionalViews.map((view) => view.azimuthDeg),
    [0, 45, 90, 135, 180, 225, 270, 315],
  );
  assert.deepEqual(profile.cameraSystem.orbitElevationDeg, [10, 25, 45]);
  assert.deepEqual(profile.cameraSystem.supportedProjectionModes, ['perspective', 'orthographic']);
  assert.equal(profile.cameraSystem.lockSubjectScaleAcrossDirections, true);
});


test('PixiJS export metadata reuses canonical atlas frame coordinates and rejects invalid pages', () => {
  const packed = buildSpriteAtlas([
    { id: 'hero_front', width: 32, height: 48 },
    { id: 'hero_right', width: 32, height: 48 },
    { id: 'hero_back', width: 32, height: 48 },
  ], { maxSize: 128, maxPages: 1, padding: 2 });
  assert.equal(packed.ok, true);
  if (!packed.ok) return;
  const exported = buildPixiSpritesheetManifest(packed.atlas, 0, 'hero-atlas.png');
  assert.equal(exported.ok, true);
  if (!exported.ok) return;
  assert.equal(exported.manifest.meta.app, 'MungilEngine');
  assert.equal(exported.manifest.meta.image, 'hero-atlas.png');
  assert.deepEqual(Object.keys(exported.manifest.frames).sort(), [
    'hero_back.png', 'hero_front.png', 'hero_right.png',
  ]);
  for (const source of packed.atlas.frames) {
    const frame: PixiSpritesheetFrame | undefined = exported.manifest.frames[source.id + '.png'];
    assert.deepEqual(frame?.frame, { x: source.x, y: source.y, w: source.width, h: source.height });
  }
  assert.deepEqual(buildPixiSpritesheetManifest(packed.atlas, 4, 'hero.png'), {
    ok: false, error: 'ATLAS_PAGE_NOT_FOUND',
  });
  assert.equal(buildPixiSpritesheetManifest(packed.atlas, 0, 'bad\nname.png').ok, false);
});


test('GenQ Loomis math adapter supplies bounded two-bone IK and a complete 68-point face scaffold', () => {
  const reachable = solveConstructiveTwoBoneIk2D(0, 0, 6, 0, 4, 4, 1);
  assert.equal(reachable.clamped, false);
  assert.ok(Math.abs(Math.hypot(reachable.elbow.x, reachable.elbow.y) - 4) < 1e-8);
  assert.ok(Math.abs(Math.hypot(reachable.end.x - reachable.elbow.x, reachable.end.y - reachable.elbow.y) - 4) < 1e-8);
  const unreachable = solveConstructiveTwoBoneIk2D(0, 0, 100, 0, 4, 4, -1);
  assert.equal(unreachable.clamped, true);
  assert.ok(Math.hypot(unreachable.end.x, unreachable.end.y) < 8);
  assert.equal(generateConstructiveFaceLandmarks68(100, 80, 30).length, 68);
  assert.equal(generateConstructiveFaceLandmarks68(100, 80, 30, 0.4, 0.1, 'smile').length, 68);
  assert.throws(() => solveConstructiveTwoBoneIk2D(0, 0, 1, 1, 0, 4), /DRAWING_IK_BONE_LENGTHS_MUST_BE_POSITIVE/);
  assert.throws(() => generateConstructiveFaceLandmarks68(0, 0, -1), /DRAWING_FACE_RADIUS_MUST_BE_POSITIVE/);
});

test('GenQ-derived procedural material fields are deterministic, seed-sensitive and bounded', () => {
  const sample = sampleConstructiveValueNoise2D(1.25, -2.75, 91);
  assert.equal(sample, sampleConstructiveValueNoise2D(1.25, -2.75, 91));
  assert.notEqual(sample, sampleConstructiveValueNoise2D(1.25, -2.75, 92));
  const fbm = sampleConstructiveFbm2D(2.1, 3.4, 5, 91);
  assert.ok(fbm >= 0 && fbm <= 1);
  const voronoi = sampleConstructiveVoronoi2D(2.1, 3.4, 91);
  assert.ok(voronoi >= 0 && voronoi <= 1);
  assert.throws(() => sampleConstructiveFbm2D(0, 0, 9, 1), /DRAWING_FBM_OCTAVES_OUT_OF_RANGE/);
});


test('unified human character entrypoint reuses the canonical drawing and humanoid generator owners', () => {
  const directPlan = buildConstructiveDrawingPlan('anime human character, three-quarter pose', 314);
  const unifiedPlan = buildUnifiedCharacterPlan('anime human character, three-quarter pose', 314);
  assert.deepEqual(unifiedPlan, directPlan);
  assert.equal(createHumanCharacter, generateHumanoidAsset);
  assert.equal(typeof createHumanCharacter, 'function');
  assert.equal(typeof autoRigHumanoidMesh, 'function');
  assert.equal(typeof exportHumanoidGlb, 'function');
  assert.equal(typeof generateHumanoidLodSet, 'function');
  assert.equal(typeof resetHumanoidRestPose, 'function');
  assert.equal(typeof retargetHumanoidClip, 'function');
});
