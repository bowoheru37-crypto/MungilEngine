/**
 * Constructive Drawing Planner
 *
 * A deterministic, category-aware construction grammar for procedural art.
 * Combines gesture-first construction (Vilppu), proportional masses and
 * orientation guides (Loomis), interlocking planes (Bridgman), dynamic anatomy
 * (Hogarth), and observational silhouette / negative-space checks.
 *
 * This module plans drawing structure; it does not claim to be a diffusion model.
 */

import { truncateCodePoints } from './runtime/core.ts';

export type RecommendedConstructionMode =
  | 'loomis'
  | 'bridgman'
  | 'reilly'
  | 'asaro'
  | 'vilppu'
  | 'hogarth'
  | 'architectural';

export interface LoomisAtelierMetrics {
  /** Proportional head-unit ratio (e.g. chibi ~4.2, default humanoid 7.5, heroic 8.0). */
  headUnits: number;
  /** Suggested cranium yaw rotation in degrees (-35..35). */
  cranialYawDeg: number;
  /** Suggested cranium pitch rotation in degrees (-20..20). */
  cranialPitchDeg: number;
  /** Ribcage tilt in degrees (-12..12) for contrapposto. */
  ribcageTiltDeg: number;
  /** Opposing pelvis counter-tilt in degrees (-10..10). */
  pelvisCounterTiltDeg: number;
  /** Jaw wedge width ratio relative to cranial sphere (0.58..0.92). */
  jawWedgeRatio: number;
  /** Shoulder breadth to pelvis breadth ratio (0.95..1.55). */
  shoulderToPelvisRatio: number;
  /** Primary Vilppu gesture line-of-action curve family. */
  lineOfActionKind: 'C' | 'S' | 'I';
  /** Target Notan 2-value light-mass fraction for readable thumbnail contrast (0.35..0.65). */
  notanTargetLightRatio: number;
  /** Vitruvian / Golden-Ratio focal anchor X (0.382 or 0.618). */
  goldenRatioFocalX: number;
  /** Vitruvian / Golden-Ratio focal anchor Y (0.382 or 0.618). */
  goldenRatioFocalY: number;
  /** Highest-priority classical construction grammar for downstream rasterizers/rigs. */
  recommendedConstructionMode: RecommendedConstructionMode;
}


export type DrawingCategory =
  | 'humanoid'
  | 'animal'
  | 'creature'
  | 'plant'
  | 'building'
  | 'furniture'
  | 'vehicle'
  | 'object';

export type DrawingPrimitive =
  | 'gesture-curve'
  | 'sphere'
  | 'ellipsoid'
  | 'box'
  | 'wedge'
  | 'cylinder'
  | 'frustum'
  | 'sweep'
  | 'radial-cluster'
  | 'cross-contour'
  | 'negative-space-guide';

export type DrawingStage =
  | 'intent'
  | 'gesture'
  | 'primary-masses'
  | 'secondary-masses'
  | 'perspective'
  | 'silhouette'
  | 'structure'
  | 'surface'
  | 'lighting'
  | 'detail'
  | 'validation';

export type ShapeLanguage = 'circle' | 'square' | 'triangle';

export interface PhotorealismConstructionProfile {
  /** Planner intent only; downstream generators must provide artifact evidence independently. */
  enabled: boolean;
  target: 'photoreal' | 'observational-realism' | 'stylized';
  constructionPasses: readonly [
    'gesture-and-balance',
    'skeletal-landmarks',
    'primary-anatomical-masses',
    'secondary-anatomy-and-face',
    'silhouette-and-negative-space',
    'camera-and-perspective',
    'materials-and-optics',
    'lighting-and-value',
    'multi-view-review',
    'artifact-validation'
  ];
  requiredViews: readonly ['front', 'side', 'three-quarter'];
  /** Eight canonical facing directions for turn-based, top-down, isometric and side gameplay. */
  directionalViews: readonly [
    { direction: 'front'; azimuthDeg: 0 },
    { direction: 'front-right'; azimuthDeg: 45 },
    { direction: 'right'; azimuthDeg: 90 },
    { direction: 'back-right'; azimuthDeg: 135 },
    { direction: 'back'; azimuthDeg: 180 },
    { direction: 'back-left'; azimuthDeg: 225 },
    { direction: 'left'; azimuthDeg: 270 },
    { direction: 'front-left'; azimuthDeg: 315 }
  ];
  cameraSystem: {
    orbitElevationDeg: readonly [10, 25, 45];
    perspectiveFocalLengthMm: 50;
    orthographicForSpriteSheets: true;
    supportedProjectionModes: readonly ['perspective', 'orthographic'];
    framing: 'shared-subject-bounds-and-ground-contact';
    lockSubjectScaleAcrossDirections: true;
  };
  poseConsistencyChecks: readonly string[];
  anatomyLandmarks: readonly string[];
  materialChannels: readonly ['baseColor', 'roughness', 'normal', 'displacement', 'opacity', 'subsurface'];
  opticalChecks: readonly string[];
  acceptanceChecks: readonly string[];
  evidenceBoundary: 'planner-constraints-only';
}

export interface ConstructiveDrawingPlan {
  schemaVersion: 1;
  category: DrawingCategory;
  seed: number;
  shapeLanguage: ShapeLanguage;
  constructionMethod: string[];
  /** Classical atelier, anatomy, optics, and architectural master methodologies applied beyond Loomis. */
  masterMethods: string[];
  stages: DrawingStage[];
  primitives: DrawingPrimitive[];
  silhouetteProfile: string;
  proportionGuide: string;
  perspectiveGuide: string;
  anatomyOrStructureGuide: string;
  surfaceGuide: string;
  /** Shared Mungil visual identity, layered over the selected art style. */
  artDirectionGuide: string;
  valueStructureGuide: string;
  /** Classical 5-value form principle, ambient occlusion, subsurface scattering, and temperature-split optics. */
  lightingOpticsGuide: string;
  /** Two-value Notan light/shadow silhouette readability target and check. */
  notanGuide: string;
  materialResponseGuide: string;
  edgeHierarchyGuide: string;
  compositionGuide: string;
  detailBudgetGuide: string;
  /** Executable numerical proportions and atelier angles derived from Loomis, Vilppu, Bridgman, Hogarth, Notan, and Golden Ratio. */
  loomisMetrics: LoomisAtelierMetrics;
  /** Structured downstream photorealism constraints; not proof of generated visual quality. */
  photorealismProfile: PhotorealismConstructionProfile;
  /** Prompt-selected specialist construction passes; additive to category grammar. */
  visualFocusGuides: string[];
  validationChecks: string[];
  promptGuidance: string;
}

const CATEGORY_RULES: ReadonlyArray<{ category: DrawingCategory; pattern: RegExp }> = [
  { category: 'humanoid', pattern: /\b(human|person|man|woman|boy|girl|humanoid|warrior|knight|samurai|mage|hero|guardian|paladin|hunter|ranger|archer|character|gadis|pria|wanita|pendekar|ksatria|prajurit|robot humanoid)\b/i },
  { category: 'plant', pattern: /\b(plant|tree|flower|bunga|pohon|rumput|fern|mushroom|jamur|cactus|kaktus|vine|leaf|daun|bonsai|shrub|semak)\b/i },
  { category: 'building', pattern: /\b(building|house|temple|castle|tower|bridge|architecture|rumah|gedung|candi|menara|jembatan|hut|cabin|palace|istana)\b/i },
  { category: 'furniture', pattern: /\b(furniture|chair|table|desk|sofa|cabinet|shelf|bed|kursi|meja|lemari|rak|tempat tidur|bangku)\b/i },
  { category: 'vehicle', pattern: /\b(vehicle|car|motorcycle|bike|bicycle|ship|boat|aircraft|plane|spaceship|mobil|motor|sepeda|kapal|pesawat)\b/i },
  { category: 'creature', pattern: /\b(dragon|monster|demon|alien|kaiju|griffin|wyvern|golem|phoenix|chimera|naga|raksasa|iblis|makhluk|beast|fantasy creature)\b/i },
  { category: 'animal', pattern: /\b(animal|cat|dog|wolf|fox|bear|deer|horse|cow|sheep|rabbit|bird|eagle|owl|fish|shark|whale|snake|turtle|frog|lion|tiger|elephant|giraffe|kucing|anjing|serigala|rubah|beruang|rusa|kuda|sapi|kelinci|burung|ikan|ular|katak|harimau|gajah)\b/i },
];

const CATEGORY_GUIDES: Record<DrawingCategory, Omit<ConstructiveDrawingPlan, 'schemaVersion' | 'category' | 'seed' | 'shapeLanguage' | 'constructionMethod' | 'masterMethods' | 'stages' | 'primitives' | 'promptGuidance' | 'artDirectionGuide' | 'valueStructureGuide' | 'lightingOpticsGuide' | 'notanGuide' | 'materialResponseGuide' | 'edgeHierarchyGuide' | 'compositionGuide' | 'detailBudgetGuide' | 'loomisMetrics' | 'photorealismProfile' | 'visualFocusGuides'>> = {
  humanoid: {
    silhouetteProfile: 'clear head-to-body read with a readable gesture and asymmetrical weight shift',
    proportionGuide: 'use a flexible head-unit proportion scaffold; measure shoulder, ribcage, pelvis, limb and hand relationships rather than forcing one ideal body type',
    perspectiveGuide: 'rotate the cranium cross, ribcage and pelvis independently; use foreshortened limb axes and visible near/far overlap',
    anatomyOrStructureGuide: 'connect ribcage and pelvis through a mobile spine; articulate joints, muscle groups, hands and feet',
    surfaceGuide: 'wrap clothing, hair, armor and accessories around the underlying volumes; preserve seams and material boundaries',
    validationChecks: ['gesture reads without contour', 'head and torso axes agree with view', 'limb joints connect continuously', 'near/far overlap is unambiguous'],
  },
  animal: {
    silhouetteProfile: 'species-specific body mass, head profile, limb count, tail / wing / fin shape and characteristic negative spaces',
    proportionGuide: 'derive ratios from species landmarks: skull, shoulder or withers, ribcage, pelvis, hip, hock, paw / hoof / beak and tail base',
    perspectiveGuide: 'orient the spine axis and body barrel in depth; foreshorten paired limbs and preserve near/far limb separation',
    anatomyOrStructureGuide: 'construct a species-appropriate skeleton first, then shoulder / hip masses, joint hinges, muzzle / beak and appendages',
    surfaceGuide: 'place fur, feathers, scales, shell or skin markings along anatomical flow and growth direction',
    validationChecks: ['species silhouette is identifiable at thumbnail size', 'limb count and attachment points are coherent', 'head-to-body ratio matches the selected species', 'tail / wing / fin joins the correct body region'],
  },
  creature: {
    silhouetteProfile: 'distinctive readable mass hierarchy with a primary body, head, locomotion system and one signature appendage',
    proportionGuide: 'establish a dominant body mass and scale secondary masses relative to it; allow deliberate asymmetry and controlled exaggeration',
    perspectiveGuide: 'use overlapping boxes, ellipsoids and cross-contours to show twist, depth and foreshortened appendages',
    anatomyOrStructureGuide: 'define a plausible support system, joint chain and center of gravity before adding horns, wings, tails or extra limbs',
    surfaceGuide: 'separate organic, chitinous, plated, crystalline or energy surfaces into readable material zones',
    validationChecks: ['center of gravity supports the pose', 'appendages have structural roots', 'silhouette remains distinct from generic humanoid', 'primary and secondary masses have clear overlap'],
  },
  plant: {
    silhouetteProfile: 'species-led growth habit with trunk / stem, branching rhythm, canopy or bloom and deliberate negative spaces',
    proportionGuide: 'derive scale from trunk-to-canopy, stem-to-leaf and flower-to-stem relationships; vary leaf size by growth position',
    perspectiveGuide: 'build the trunk or stem as a tapered volume; rotate leaf planes toward and away from the viewer',
    anatomyOrStructureGuide: 'follow root, trunk, branch, node, petiole, leaf, bud and flower attachment hierarchy',
    surfaceGuide: 'orient veins, bark, petals and growth rings along botanical structure; cluster foliage without merging every leaf',
    validationChecks: ['growth direction is continuous', 'branches and leaves attach at plausible nodes', 'canopy has readable negative spaces', 'leaf / petal clusters vary in scale and orientation'],
  },
  building: {
    silhouetteProfile: 'recognizable massing with primary block, roofline, vertical rhythm and entrances / openings',
    proportionGuide: 'derive facade bays, floor heights, spans, openings and roof pitch from a consistent module',
    perspectiveGuide: 'lock horizon and vanishing directions; keep verticals consistent unless intentional tilt is selected',
    anatomyOrStructureGuide: 'construct foundation, structural bays, walls, columns, lintels, roof trusses and openings in load-bearing order',
    surfaceGuide: 'apply masonry, timber, glass and trim after structure; repeat details with controlled spacing and variation',
    validationChecks: ['all major edges obey one perspective system', 'openings align to structural bays', 'roof meets supporting walls', 'repeated elements share a consistent module'],
  },
  furniture: {
    silhouetteProfile: 'object-specific ergonomic outline with clear seat / top / support / back relationships',
    proportionGuide: 'use functional dimensions and repeated component ratios; keep contact surfaces and support spacing plausible',
    perspectiveGuide: 'construct the main carcass as boxes and planes; align legs, rails and tabletops to shared perspective axes',
    anatomyOrStructureGuide: 'build frame and load-bearing joints before cushions, upholstery, handles or ornament',
    surfaceGuide: 'distinguish wood grain, fabric, leather, metal and joinery; keep material seams aligned to construction',
    validationChecks: ['supports meet the load-bearing body', 'contact surfaces are level in object space', 'left/right components align in perspective', 'joints and material transitions are readable'],
  },
  vehicle: {
    silhouetteProfile: 'directional chassis silhouette with clear front / rear, cabin and propulsion / wheel system',
    proportionGuide: 'derive wheelbase, track width, cabin, nose and tail from a coherent vehicle class',
    perspectiveGuide: 'align chassis, axles and wheel ellipses to one ground plane and camera angle',
    anatomyOrStructureGuide: 'construct chassis, suspension / propulsion mounts, cabin shell and attached components in dependency order',
    surfaceGuide: 'place panels, glazing, seams, lights and decals over the underlying shell without obscuring form',
    validationChecks: ['wheels / propulsion align to the chassis', 'front and rear are distinguishable', 'vehicle rests on a coherent ground plane', 'near/far wheels show correct perspective'],
  },
  object: {
    silhouetteProfile: 'single dominant silhouette with one or two secondary identifying features',
    proportionGuide: 'establish bounding box and major-axis ratios before local details',
    perspectiveGuide: 'use box, cylinder, sphere or lathe profile according to the object; keep cross-contours consistent',
    anatomyOrStructureGuide: 'separate primary body, attached parts, joints, openings and functional interfaces',
    surfaceGuide: 'apply material, wear, pattern and highlights after the form is stable',
    validationChecks: ['object reads from its outer contour', 'attached parts have clear connections', 'major axes remain consistent', 'details do not overpower the primary form'],
  },
};

export function inferDrawingCategory(prompt: string): DrawingCategory {
  const text = truncateCodePoints(typeof prompt === 'string' ? prompt : '', 16_384);
  for (const rule of CATEGORY_RULES) if (rule.pattern.test(text)) return rule.category;
  return 'object';
}

export function inferShapeLanguage(prompt: string, category?: DrawingCategory): ShapeLanguage {
  const text = truncateCodePoints(typeof prompt === 'string' ? prompt : '', 16_384).toLowerCase();
  if (/\b(?:fierce|evil|boss|dragon|demon|assassin|ninja|spike|blade|sword|razor|sharp|cyber|attack|serang|marah|wyvern|shark|predator|hawk|eagle)\b/.test(text)) {
    return 'triangle';
  }
  if (/\b(?:slime|wisp|orb|cute|chibi|friendly|flower|bunga|potion|cloud|bubble|spirit|cat|rabbit|kitten|round|pastel|clay)\b/.test(text)) {
    return 'circle';
  }
  if (/\b(?:tank|paladin|golem|knight|ksatria|armor|zirah|castle|temple|candi|building|house|tower|fortress|benteng|mech|robot|chair|table|chest|crate|stone|heavy|colossus)\b/.test(text)) {
    return 'square';
  }
  const cat = category ?? inferDrawingCategory(text);
  if (cat === 'building' || cat === 'furniture' || cat === 'vehicle') return 'square';
  if (cat === 'creature') return 'triangle';
  if (cat === 'plant' || cat === 'animal') return 'circle';
  return 'square';
}

/** Computes bounded, deterministic Loomis, Vilppu, contrapposto, Notan, and Golden-Ratio metrics. */
export function computeLoomisAtelierMetrics(
  prompt: string,
  category: DrawingCategory,
  shapeLanguage: ShapeLanguage,
  seed: number
): LoomisAtelierMetrics {
  const text = truncateCodePoints(typeof prompt === 'string' ? prompt : '', 16_384).toLowerCase();
  const normSeed = seed >>> 0;
  const jitter = (offset: number) => (((normSeed >>> offset) & 0x1f) / 31) * 2 - 1; // -1..1

  const isChibi = /\b(chibi|cute|mini|super.?deformed|mungil)\b/.test(text);
  const isHeroic = /\b(heroic|warrior|knight|paladin|samurai|titan|champion|ksatria|pendekar)\b/.test(text);
  const isSlender = /\b(slender|elf|graceful|slim|dancer|archer|mage|wizard|ramping)\b/.test(text);
  const isHeavy = /\b(heavy|tank|golem|brute|colossus|giant|raksasa)\b/.test(text);

  let headUnits = 7.5;
  if (category === 'humanoid') {
    headUnits = isChibi ? 4.2 : isHeroic ? 8.0 : isSlender ? 7.8 : isHeavy ? 7.0 : 7.5;
  } else if (category === 'creature') {
    headUnits = isHeavy ? 6.0 : 5.5;
  } else if (category === 'animal') {
    headUnits = 4.5;
  } else if (category === 'plant') {
    headUnits = 3.5;
  } else if (category === 'building') {
    headUnits = 1.0;
  } else if (category === 'furniture') {
    headUnits = 2.0;
  } else if (category === 'vehicle') {
    headUnits = 2.5;
  } else {
    headUnits = 3.0;
  }

  let cranialYawDeg = Math.round(jitter(0) * 18);
  if (/\b(profile|side view|tampak samping)\b/.test(text)) {
    cranialYawDeg = (normSeed & 1) === 0 ? 35 : -35;
  } else if (/\b(front view|frontal|straight on|tampak depan)\b/.test(text)) {
    cranialYawDeg = 0;
  } else if (/\b(three.?quarter|3\/4|tiga perempat)\b/.test(text)) {
    cranialYawDeg = (normSeed & 1) === 0 ? 24 : -24;
  }

  let cranialPitchDeg = Math.round(jitter(5) * 8);
  if (/\b(low.?angle|worm|hero shot|looking up)\b/.test(text)) {
    cranialPitchDeg = 14;
  } else if (/\b(high.?angle|bird|top.?down|looking down)\b/.test(text)) {
    cranialPitchDeg = -14;
  }

  const dynamicPose = /\b(run|running|jump|jumping|dash|attack|leap|dance|dancing|fight|action|berlari|melompat|menyerang|menari)\b/.test(text);
  const rawTilt = Math.round((dynamicPose ? 9 : 4) * (jitter(10) >= 0 ? 1 : -1) + jitter(15) * 3);
  const ribcageTiltDeg = Math.max(-12, Math.min(12, category === 'building' || category === 'furniture' ? 0 : rawTilt));
  const pelvisCounterTiltDeg = Math.max(-10, Math.min(10, -Math.round(ribcageTiltDeg * 0.78)));

  const jawWedgeRatio = Number(
    (shapeLanguage === 'triangle' ? 0.62 : shapeLanguage === 'circle' ? 0.78 : 0.88).toFixed(2)
  );
  const shoulderBase =
    isChibi ? 1.05
    : shapeLanguage === 'triangle' ? 1.42
    : shapeLanguage === 'square' ? 1.35
    : shapeLanguage === 'circle' ? 1.08
    : 1.22;
  const shoulderToPelvisRatio = Number(
    Math.max(0.95, Math.min(1.55, shoulderBase + (isHeavy ? 0.1 : isSlender ? -0.08 : 0))).toFixed(2)
  );

  let lineOfActionKind: 'C' | 'S' | 'I' = 'I';
  if (category === 'building' || category === 'furniture') {
    lineOfActionKind = 'I';
  } else if (dynamicPose) {
    lineOfActionKind = (normSeed & 1) === 0 ? 'S' : 'C';
  } else if (category === 'humanoid' || category === 'animal' || category === 'creature') {
    lineOfActionKind = (normSeed % 3) === 0 ? 'C' : 'S';
  }

  let notanTargetLightRatio = 0.48;
  if (/\b(dark|noir|chiaroscuro|shadow|moonlit|night|horror|malam|gelap|dungeon)\b/.test(text)) {
    notanTargetLightRatio = 0.36;
  } else if (/\b(bright|pastel|daylight|sunny|cheerful|snow|holy|cerah|siang)\b/.test(text)) {
    notanTargetLightRatio = 0.62;
  }

  const goldenRatioFocalX = cranialYawDeg >= 0 ? 0.382 : 0.618;
  const goldenRatioFocalY = /\b(face|head|portrait|bust|wajah|kepala|potret)\b/.test(text) ? 0.382 : 0.618;

  let recommendedConstructionMode: RecommendedConstructionMode;
  if (/\bloomis\b/.test(text)) recommendedConstructionMode = 'loomis';
  else if (/\bvilppu\b/.test(text)) recommendedConstructionMode = 'vilppu';
  else if (/\bhogarth\b/.test(text)) recommendedConstructionMode = 'hogarth';
  else if (/\breilly\b/.test(text)) recommendedConstructionMode = 'reilly';
  else if (/\basaro\b/.test(text)) recommendedConstructionMode = 'asaro';
  else if (/\bbridgman\b/.test(text)) recommendedConstructionMode = 'bridgman';
  else if (/\b(robertson|ching|vitruvian|architectur\w*)\b/.test(text)) recommendedConstructionMode = 'architectural';
  else if (category === 'building' || category === 'furniture' || category === 'vehicle') recommendedConstructionMode = 'architectural';
  else if (category === 'humanoid') {
    if (/\b(anime|manga|chibi|toon|cel.?shad|komik)\b/.test(text)) recommendedConstructionMode = 'reilly';
    else if (/\b(face|head|portrait|wajah|kepala)\b/.test(text)) recommendedConstructionMode = 'loomis';
    else if (/\b(realis\w*|photoreal\w*|pbr|atelier|dark|clay)\b/.test(text)) recommendedConstructionMode = 'asaro';
    else if (/\b(dynamic anatomy|foreshorten|muscle|heroic|berotot)\b/.test(text)) recommendedConstructionMode = 'hogarth';
    else if (dynamicPose) recommendedConstructionMode = 'vilppu';
    else recommendedConstructionMode = 'loomis';
  } else if (category === 'animal' || category === 'plant') {
    recommendedConstructionMode = 'vilppu';
  } else if (category === 'creature') {
    recommendedConstructionMode = 'bridgman';
  } else {
    recommendedConstructionMode = 'asaro';
  }

  return {
    headUnits,
    cranialYawDeg,
    cranialPitchDeg,
    ribcageTiltDeg,
    pelvisCounterTiltDeg,
    jawWedgeRatio,
    shoulderToPelvisRatio,
    lineOfActionKind,
    notanTargetLightRatio,
    goldenRatioFocalX,
    goldenRatioFocalY,
    recommendedConstructionMode,
  };
}

export function buildConstructiveDrawingPlan(prompt: string, seed = 0): ConstructiveDrawingPlan {
  if (typeof prompt !== 'string') throw new TypeError('DRAWING_PROMPT_MUST_BE_A_STRING');
  if (!Number.isSafeInteger(seed)) throw new RangeError('DRAWING_SEED_MUST_BE_A_SAFE_INTEGER');
  // Bound prompt work before category and specialist-rule evaluation (Unicode-safe).
  prompt = truncateCodePoints(prompt, 16_384);
  const category = inferDrawingCategory(prompt);
  const guide = CATEGORY_GUIDES[category];
  const normalizedSeed = seed >>> 0;
  const variation = normalizedSeed % 3;
  const primitivesByCategory: Record<DrawingCategory, DrawingPrimitive[]> = {
    humanoid: ['gesture-curve', 'sphere', 'ellipsoid', 'box', 'cylinder', 'wedge', 'cross-contour', 'negative-space-guide'],
    animal: ['gesture-curve', 'ellipsoid', 'sphere', 'cylinder', 'wedge', 'sweep', 'cross-contour', 'negative-space-guide'],
    creature: ['gesture-curve', 'ellipsoid', 'box', 'wedge', 'cylinder', 'sweep', 'cross-contour', 'negative-space-guide'],
    plant: ['gesture-curve', 'cylinder', 'frustum', 'ellipsoid', 'radial-cluster', 'sweep', 'negative-space-guide'],
    building: ['box', 'frustum', 'wedge', 'cylinder', 'cross-contour', 'negative-space-guide'],
    furniture: ['box', 'cylinder', 'wedge', 'frustum', 'cross-contour', 'negative-space-guide'],
    vehicle: ['box', 'ellipsoid', 'cylinder', 'frustum', 'wedge', 'cross-contour', 'negative-space-guide'],
    object: ['sphere', 'ellipsoid', 'box', 'cylinder', 'frustum', 'wedge', 'cross-contour', 'negative-space-guide'],
  };
  const methodByCategory: Record<DrawingCategory, string[]> = {
    humanoid: ['Vilppu gesture-first', 'Bridgman interlocking blocks and tapered limbs', 'Reilly rhythmic facial lines', 'Asaro planar head breakdown', 'Loomis proportional masses', 'Bargue sight-size shadow block-in', 'Hogarth dynamic anatomy'],
    animal: ['Line of action gesture', 'Bridgman thoracic/pelvic interlocking masses', 'Bargue comparative sight-size', 'Species landmark proportion and anatomical surface flow'],
    creature: ['Line of action and center-of-gravity study', 'Bridgman interlocking wedge mechanics', 'Shape language hierarchy (circle/square/triangle)', 'Asaro planar armor/hide faceting'],
    plant: ['Growth-axis gesture', 'Botanical branching hierarchy', 'Gurney translucent foliage light transport (SSS)', 'Observational silhouette and negative space'],
    building: ['Francis D.K. Ching architectural massing', 'Vitruvian and Golden Ratio modular bay grid', 'Scott Robertson analytical 2/3-point perspective', 'Cast shadow & ambient occlusion architectural depth'],
    furniture: ['Functional block-in', 'Scott Robertson orthographic-to-perspective projection', 'Joinery and load path construction', 'Material-aware specular and contact AO pass'],
    vehicle: ['Scott Robertson directional chassis & ellipse axle projection', 'Wheelbase and ground-plane lock', 'Asaro/industrial planar bevel breaks', 'Fresnel metallic reflection and panel seam pass'],
    object: ['Major-axis gesture', 'Bargue simplified shadow shape block-in', 'Gurney 5-value form principle', 'Contact ambient occlusion and material response pass'],
  };
  const masterMethodsByCategory: Record<DrawingCategory, string[]> = {
    humanoid: ['Andrew Loomis Proportional Head & Body Scaffold', 'Vilppu C/S/I Gesture Flow', 'Bridgman Constructive Anatomy', 'Hogarth Dynamic Foreshortening', 'Reilly Rhythmic Abstraction', 'Asaro Head Planes', 'Bargue Sight-Size', 'James Gurney 5-Value, SSS & Gamut Masking', 'Notan 2-Value Silhouette Readability'],
    animal: ['Vilppu C/S/I Gesture Flow', 'Bridgman Mass Interlock', 'Bargue Shadow Shapes', 'James Gurney Fur/Light Optics', 'Notan 2-Value Silhouette Readability', 'Shape Language'],
    creature: ['Vilppu C/S/I Gesture Flow', 'Bridgman Wedge Mechanics', 'Hogarth Dynamic Foreshortening', 'Asaro Planar Faceting', 'Shape Language Contrast', 'James Gurney 5-Value Optics', 'Notan 2-Value Silhouette Readability'],
    plant: ['Vilppu C/S/I Gesture Flow', 'Botanical Node Hierarchy', 'James Gurney Subsurface Translucency', 'Bargue Negative Space', 'Notan 2-Value Silhouette Readability', 'Ambient Occlusion'],
    building: ['Francis D.K. Ching Architectural Order', 'Vitruvian Golden-Ratio Grid', 'Scott Robertson 2/3-Point Perspective', 'Notan 2-Value Silhouette Readability', 'Architectural Cast Shadow & AO'],
    furniture: ['Scott Robertson Perspective Planes', 'Ching Ergonomic Proportion', 'Notan 2-Value Silhouette Readability', 'Contact Ambient Occlusion', 'Material Specular Separation'],
    vehicle: ['Scott Robertson Industrial Drawing', 'Ellipse Minor-Axis Wheel Projection', 'Fresnel Specular Reflections', 'Notan 2-Value Silhouette Readability', 'Ambient Occlusion Underbody'],
    object: ['Bargue Value Simplification', 'James Gurney 5-Value Form Principle', 'Asaro Plane Separation', 'Notan 2-Value Silhouette Readability', 'Contact Ambient Occlusion'],
  };
  const shapeLanguage = inferShapeLanguage(prompt, category);
  const loomisMetrics = computeLoomisAtelierMetrics(prompt, category, shapeLanguage, normalizedSeed);
  const stages: DrawingStage[] = ['intent', 'gesture', 'primary-masses', 'secondary-masses', 'perspective', 'silhouette', 'structure', 'surface', 'lighting', 'detail', 'validation'];
  const primitives = primitivesByCategory[category].slice();
  if (variation === 1 && primitives.length > 5) primitives.splice(3, 0, primitives.splice(4, 1)[0]!);
  if (variation === 2) primitives.reverse();
  const artDirectionGuide = [
    'Mungil Signature: handcrafted forms with physically believable construction, expressive silhouettes, deliberate asymmetry and a restrained luminous accent',
    'preserve a recognizable large-scale shape language across the asset family; use rounded transitions for organic forms and crisp plane breaks for engineered forms',
    'combine observed real-world structure with one controlled imaginative motif; do not imitate a named living artist or copy a protected character design',
  ].join('; ');
  const valueStructureGuide = 'design in readable classical 5-value groups: specular highlight, local light halftone, saturated hue-shifted core shadow, reflected bounce light strictly darker than the light family, and deep cast shadow / contact occlusion; preserve silhouette contrast at thumbnail scale';
  const lightingOpticsGuide = 'apply James Gurney warm-key / cool-fill temperature split and gamut masking, Bargue shadow-shape unification, ambient occlusion darkening in crevices and contact seams, and warm red-amber subsurface scattering along thin backlit organic edges';
  const notanGuide = `Notan 2-value check: reduce the composition to pure light vs shadow targeting ~${Math.round(loomisMetrics.notanTargetLightRatio * 100)}% light mass so the silhouette and focal shape read unmistakably at thumbnail size before adding halftones or detail`;
  const materialResponseGuide = 'assign material identity before microtexture: dielectric materials use broad diffuse response, metals use environment-shaped Fresnel highlights, rough surfaces use wider softer highlights, translucent or emissive regions stay bounded and purposeful';
  const edgeHierarchyGuide = 'prioritize sharp edges at focal and structural intersections, soft or lost edges on turning forms, and controlled contour breaks; avoid uniform outlines, orphan noise pixels, and uniform sharpness';
  const compositionGuide = `use ${shapeLanguage}-dominant shape language, Golden-Ratio focal anchor (${loomisMetrics.goldenRatioFocalX}, ${loomisMetrics.goldenRatioFocalY}), clear focal hierarchy, asymmetric balance, foreground-midground-background separation, readable negative space and a camera-aware silhouette`;
  const detailBudgetGuide = 'spend detail only where it explains function, material, anatomy or story; scale detail density with output resolution and mobile performance budget; avoid high-frequency noise and repeated procedural stamps';
  const focusRules: ReadonlyArray<{ pattern: RegExp; guide: string }> = [
    { pattern: /\b(face|head|portrait|wajah|muka|kepala|eyes|mata)\b/i, guide: 'Face construction: block the cranium with Asaro planar facets and Reilly rhythmic brow-cheekbone-jaw curves over a tapered jaw wedge; establish centerline and brow, eye, nose-base, mouth and chin landmarks; build brow ridge, cheek planes, nose bridge and tip, muzzle, lips, eyelids, eyeballs and ears as attached volumes with warm SSS on thin edges.' },
    { pattern: /\b(loomis|cranium|head.?unit|ball.?and.?plane|brow.?line|jaw.?wedge)\b/i, guide: `Loomis Ball-and-Plane pass: establish a ${loomisMetrics.headUnits} head-unit scaffold with cranium sphere sliced at the temple side planes, center and brow cross-guides rotated yaw ${loomisMetrics.cranialYawDeg}deg / pitch ${loomisMetrics.cranialPitchDeg}deg, equal hairline-brow-nose-chin thirds, and jaw wedge ratio ${loomisMetrics.jawWedgeRatio}.` },
    { pattern: /\b(vilppu|line of action|gesture drawing|c.?curve|s.?curve|flow)\b/i, guide: `Vilppu Gesture pass: lead with a sweeping ${loomisMetrics.lineOfActionKind}-curve line of action, squash-and-stretch ribcage (${loomisMetrics.ribcageTiltDeg}deg) against pelvis (${loomisMetrics.pelvisCounterTiltDeg}deg), and rhythmic spherical/cylindrical forms before anatomical outlines.` },
    { pattern: /\b(hogarth|dynamic anatomy|deep foreshorten|twist|torque)\b/i, guide: 'Hogarth Dynamic Anatomy pass: sculpt exaggerated interlocking muscle wedges, deep foreshortening overlap, ribcage-pelvis torque, and bold shadow-side plane breaks to convey dramatic volume and power.' },
    { pattern: /\b(notan|two.?value|2.?value|silhouette read|chiaroscuro|thumbnail)\b/i, guide: notanGuide },
    { pattern: /\b(gamut|color harmony|temperature split|warm.?cool|gurney|limited palette)\b/i, guide: 'Gurney Gamut Masking pass: constrain chroma inside a cohesive triangular/analogous gamut mask, pair warm key light with cool fill (or inverted dramatic key), and reserve peak saturation strictly for focal accents.' },
    { pattern: /\b(hair|hairstyle|rambut|ponytail|braid|kepang|bangs|fringe)\b/i, guide: 'Hair construction: define scalp and hairline masks, parting and gravity flow; create primary masses, tapered secondary clumps and sparse hero strands; vary length and density by region; use anisotropic highlights and distance-based hair LOD.' },
    { pattern: /\b(dress|clothing|cloth|garment|gown|skirt|fabric|baju|gaun|pakaian|kain)\b/i, guide: 'Garment construction: define pattern panels, seam graph, grain direction, ease, thickness and closures; drape panels over the body with gravity, collision, friction and tension; derive folds from contact and constraints rather than random wrinkles; preserve cloth-specific roughness and sheen.' },
    { pattern: /\b(anime|manga|chibi|toon|cel.?shad|komik)\b/i, guide: 'Stylized character pass: apply Reilly rhythmic facial flow, named proportion profile, graphic hair clumps, controlled silhouette exaggeration, limited value ramps and deliberate line-weight hierarchy; do not apply realistic anatomy proportions blindly.' },
    { pattern: /\b(mmd|mikumikudance|pmx|pmd|vmd|vpd)\b/i, guide: 'MMD interoperability pass: preserve source bone and morph identifiers in an adapter layer; explicitly map coordinate systems, IK chains, morphs, material conventions and physics; validate round-trip without changing the canonical internal rig.' },
    { pattern: /\b(pixel.?art|sprite|spritesheet)\b/i, guide: 'Pixel-art pass: work at native resolution on a locked pixel grid; optimize silhouette and 5-value clusters before palette; use hue-shifted ramps, selective outlines, Bayer 4x4 dithering, orphan pixel cleanup and sub-pixel silhouette AA; preserve pivots and nearest-neighbor sampling.' },
    { pattern: /\b(perspective|vanishing point|foreshorten|perspektif)\b/i, guide: 'Perspective pass: apply Scott Robertson analytical horizon and vanishing-point construction; align repeated parallel edges, minor-axis wheel ellipses, verticals and ground contacts; scale detail with depth and validate foreshortened overlaps.' },
    { pattern: /\b(cad|parametric|technical drawing|blueprint|engineering|mekanik)\b/i, guide: 'CAD pass: use explicit units, parametric sketches, constraints, exact dimensions, feature dependencies and tolerance policy; preserve analytic curves and solids until mesh export; validate manifoldness and dimensional error.' },
    { pattern: /\b(building|architecture|architectural|house|temple|castle|rumah|gedung|candi)\b/i, guide: 'Architectural pass: apply Ching/Vitruvian modular bay grids, plinth-wall-cornice hierarchy, structural rhythm, recessed openings with ambient occlusion, and analytical 2/3-point perspective cast shadows.' },
    { pattern: /\b(hand|hands|finger|fingers|palm|thumb|tangan|jari|foot|feet|toe|toes|kaki)\b/i, guide: 'Hand and foot construction: establish Bridgman palm/sole wedge blocks and wrist/ankle axes first; attach thumb saddle, tapered finger chains, heel, instep, ball and toes; validate digit count, joint direction, contact plane and silhouette.' },
    { pattern: /\b(pose|gesture|running|walking|jumping|sitting|kneeling|dancing|berlari|berjalan|melompat|duduk)\b/i, guide: 'Pose construction: solve Bezier line of action, Bridgman head-ribcage-pelvis counter-rotation, support polygon, center of mass, weight-bearing contacts and near/far limb overlap; validate balance and joint limits before surface work.' },
    { pattern: /\b(material|skin|leather|cloth|fabric|silk|satin|cotton|denim|metal|bronze|steel|gold|silver|wood|timber|glass|ceramic|stone|marble|fur|feather|scale|bark|kulit|kain|kayu|kaca|batu)\b/i, guide: 'Material study: select a physically plausible dielectric / conductor response and material-specific roughness, anisotropy, grain direction, thickness, cavity ambient occlusion, and subsurface scattering where organic.' },
    { pattern: /\b(coloring|colour|color palette|painting|shading|mewarnai|pewarnaan|lukis)\b/i, guide: 'Digital coloring pass: separate line, flats, 5-value light/shadow hierarchy, ambient occlusion, reflected bounce light, and specular highlights; assign hue-shifted material ramps; keep color textures sRGB and lighting/data maps linear.' },
    { pattern: /\b(photoreal\w*|realis\w*|pbr|cinematic|atelier|studio light|subsurface|sss)\b/i, guide: 'Photorealism & Atelier Optics pass: enforce Bargue value grouping, 5-value lighting separation, warm/cool light-fill split, contact ambient occlusion in crevices, Fresnel grazing reflections, and subtle organic subsurface scattering.' },
  ];
  const visualFocusGuides = focusRules.filter((rule) => rule.pattern.test(prompt)).map((rule) => rule.guide);
  const requestsPhotorealism = /\b(photoreal\w*|realistic|realism|hyperreal\w*|PBR|cinematic portrait|realis\w*)\b/i.test(prompt);
  const photorealismProfile: PhotorealismConstructionProfile = {
    enabled: requestsPhotorealism && (category === 'humanoid' || category === 'animal' || category === 'creature'),
    target: requestsPhotorealism ? 'photoreal' : 'stylized',
    constructionPasses: [
      'gesture-and-balance',
      'skeletal-landmarks',
      'primary-anatomical-masses',
      'secondary-anatomy-and-face',
      'silhouette-and-negative-space',
      'camera-and-perspective',
      'materials-and-optics',
      'lighting-and-value',
      'multi-view-review',
      'artifact-validation',
    ],
    requiredViews: ['front', 'side', 'three-quarter'],
    directionalViews: [
      { direction: 'front', azimuthDeg: 0 },
      { direction: 'front-right', azimuthDeg: 45 },
      { direction: 'right', azimuthDeg: 90 },
      { direction: 'back-right', azimuthDeg: 135 },
      { direction: 'back', azimuthDeg: 180 },
      { direction: 'back-left', azimuthDeg: 225 },
      { direction: 'left', azimuthDeg: 270 },
      { direction: 'front-left', azimuthDeg: 315 },
    ],
    cameraSystem: {
      orbitElevationDeg: [10, 25, 45],
      perspectiveFocalLengthMm: 50,
      orthographicForSpriteSheets: true,
      supportedProjectionModes: ['perspective', 'orthographic'],
      framing: 'shared-subject-bounds-and-ground-contact',
      lockSubjectScaleAcrossDirections: true,
    },
    poseConsistencyChecks: [
      'all eight views share one rig, bind pose, identity and world scale',
      'facing yaw advances in exact 45-degree increments without changing anatomy',
      'camera orbit and subject facing are separate transforms',
      'orthographic sprite views preserve scale, framing and ground contact',
      'perspective views declare focal length, sensor fit and near/far clipping planes',
      'limb visibility and near/far overlap are checked at every direction',
      'no mirrored-texture, handedness or left/right landmark swaps on rear views',
    ],
    anatomyLandmarks: category === 'humanoid'
      ? ['cranium-centerline', 'glabella', 'nasion', 'brow-line', 'left-inner-canthus', 'right-inner-canthus', 'left-outer-canthus', 'right-outer-canthus', 'eye-line', 'left-zygion', 'right-zygion', 'left-alare', 'right-alare', 'nose-bridge', 'nose-tip', 'subnasale', 'philtrum', 'upper-lip-center', 'stomion', 'lower-lip-center', 'left-mouth-corner', 'right-mouth-corner', 'chin', 'menton', 'left-gonion', 'right-gonion', 'left-tragion', 'right-tragion', 'sternum', 'shoulder-joints', 'elbows', 'wrists', 'ribcage', 'pelvis', 'hips', 'knees', 'ankles', 'finger-joints']
      : category === 'animal' || category === 'creature'
        ? ['skull', 'muzzle-or-beak', 'scapula', 'sternum', 'ribcage', 'pelvis', 'hip-joints', 'elbows', 'carpus', 'knees', 'hocks', 'digits', 'tail-root']
        : [],
    materialChannels: ['baseColor', 'roughness', 'normal', 'displacement', 'opacity', 'subsurface'],
    opticalChecks: [
      'linear-light shading and explicit color-space metadata',
      'Fresnel response and energy-conserving specular',
      'roughness variation follows material scale and wear',
      'subsurface response is limited to plausible thin organic regions',
      'cast shadows, form shadows and ambient occlusion remain distinguishable',
      'key, fill and rim lights preserve readable value groups',
    ],
    acceptanceChecks: [
      'landmark proportions and joint connectivity reviewed in all required views',
      'silhouette and negative spaces remain readable without texture',
      'no visible mesh self-intersection or broken deformation at tested poses',
      'material maps have declared dimensions, channels and color spaces',
      'lighting remains plausible under a neutral environment and a target scene',
      'exported artifact is reopened by the canonical importer and rendered from imported bytes',
    ],
    evidenceBoundary: 'planner-constraints-only',
  };

  const loomisSummary = `Loomis scaffold: ${loomisMetrics.headUnits} head-units, cranium yaw ${loomisMetrics.cranialYawDeg}deg / pitch ${loomisMetrics.cranialPitchDeg}deg, jaw wedge ${loomisMetrics.jawWedgeRatio}, shoulder/pelvis ${loomisMetrics.shoulderToPelvisRatio}, contrapposto ribcage ${loomisMetrics.ribcageTiltDeg}deg / pelvis ${loomisMetrics.pelvisCounterTiltDeg}deg, ${loomisMetrics.lineOfActionKind}-curve action line, mode=${loomisMetrics.recommendedConstructionMode}`;
  const promptGuidance = [
    'construction-first drawing; do not begin with surface detail',
    'clear Vilppu Bezier line of action, Loomis proportional cranium/jaw-wedge scaffold, and Bridgman large-to-small interlocking mass hierarchy',
    loomisSummary,
    guide.silhouetteProfile,
    guide.proportionGuide,
    guide.perspectiveGuide,
    guide.anatomyOrStructureGuide,
    guide.surfaceGuide,
    artDirectionGuide,
    valueStructureGuide,
    lightingOpticsGuide,
    notanGuide,
    materialResponseGuide,
    edgeHierarchyGuide,
    compositionGuide,
    detailBudgetGuide,
    ...visualFocusGuides,
    'separate construction lines, silhouette, Notan 2-value check, ambient occlusion, material and 5-value lighting passes',
    'preserve intentional asymmetry and negative space; avoid generic template anatomy',
  ].join('; ');
  return {
    schemaVersion: 1,
    category,
    seed: normalizedSeed,
    shapeLanguage,
    constructionMethod: [...methodByCategory[category]],
    masterMethods: [...masterMethodsByCategory[category]],
    stages,
    primitives,
    ...guide,
    artDirectionGuide,
    valueStructureGuide,
    lightingOpticsGuide,
    notanGuide,
    materialResponseGuide,
    edgeHierarchyGuide,
    compositionGuide,
    detailBudgetGuide,
    loomisMetrics,
    photorealismProfile,
    visualFocusGuides,
    promptGuidance,
  };
}


/** Lightweight 2D construction primitives adapted from the owner's GenQ drawing work. */
export type ConstructivePoint2D = Readonly<{ x: number; y: number }>;
export type ConstructiveFacialExpression = 'neutral' | 'smile' | 'serious' | 'surprised' | 'determined';

function requireFiniteDrawingValues(values: readonly number[], code: string): void {
  if (values.some((value) => !Number.isFinite(value))) throw new RangeError(code);
}

/** Analytic two-bone IK with reachable-distance clamping and explicit bend direction. */
export function solveConstructiveTwoBoneIk2D(
  rootX: number,
  rootY: number,
  targetX: number,
  targetY: number,
  firstLength: number,
  secondLength: number,
  bendDirection: 1 | -1 = 1,
): Readonly<{ elbow: ConstructivePoint2D; end: ConstructivePoint2D; clamped: boolean }> {
  requireFiniteDrawingValues([rootX, rootY, targetX, targetY, firstLength, secondLength], 'DRAWING_IK_INPUT_MUST_BE_FINITE');
  if (firstLength <= 0 || secondLength <= 0) throw new RangeError('DRAWING_IK_BONE_LENGTHS_MUST_BE_POSITIVE');
  if (bendDirection !== 1 && bendDirection !== -1) throw new RangeError('DRAWING_IK_BEND_DIRECTION_INVALID');
  const dx = targetX - rootX;
  const dy = targetY - rootY;
  const rawDistance = Math.hypot(dx, dy);
  const minDistance = Math.abs(firstLength - secondLength) + 1e-4;
  const maxDistance = firstLength + secondLength - 1e-4;
  const distance = Math.max(minDistance, Math.min(maxDistance, rawDistance));
  const clamped = Math.abs(distance - rawDistance) > 1e-3;
  const baseAngle = Math.atan2(dy, dx);
  const cosine = Math.max(-1, Math.min(1,
    (firstLength * firstLength + distance * distance - secondLength * secondLength) /
    (2 * firstLength * distance)));
  const firstAngle = baseAngle + bendDirection * Math.acos(cosine);
  const elbow = {
    x: rootX + Math.cos(firstAngle) * firstLength,
    y: rootY + Math.sin(firstAngle) * firstLength,
  };
  const end = clamped
    ? { x: rootX + Math.cos(baseAngle) * distance, y: rootY + Math.sin(baseAngle) * distance }
    : { x: targetX, y: targetY };
  return { elbow, end, clamped };
}

/** Returns a deterministic 68-point construction scaffold (jaw, brows, nose, eyes, mouth). */
export function generateConstructiveFaceLandmarks68(
  centerX: number,
  centerY: number,
  radius: number,
  yawRadians = 0,
  pitchBias = 0,
  expression: ConstructiveFacialExpression = 'neutral',
): readonly ConstructivePoint2D[] {
  requireFiniteDrawingValues([centerX, centerY, radius, yawRadians, pitchBias], 'DRAWING_FACE_INPUT_MUST_BE_FINITE');
  if (radius <= 0) throw new RangeError('DRAWING_FACE_RADIUS_MUST_BE_POSITIVE');
  if (!['neutral', 'smile', 'serious', 'surprised', 'determined'].includes(expression)) {
    throw new RangeError('DRAWING_FACE_EXPRESSION_UNSUPPORTED');
  }
  const sinYaw = Math.sin(yawRadians);
  const cosYaw = Math.cos(yawRadians);
  const shift = sinYaw * radius * 0.65;
  const xScale = Math.max(0.28, Math.abs(cosYaw));
  const browY = centerY + pitchBias * radius * 0.5;
  const noseY = browY + radius * 0.58;
  const mouthY = browY + radius * 0.92;
  const chinY = centerY + radius * 1.48;
  const browLift = expression === 'surprised' ? -radius * 0.08
    : expression === 'serious' || expression === 'determined' ? radius * 0.05 : 0;
  const smileLift = expression === 'smile' ? -radius * 0.08 : expression === 'serious' ? radius * 0.04 : 0;
  const points: ConstructivePoint2D[] = [];
  for (let i = 0; i < 17; i++) {
    const t = i / 16;
    const angle = Math.PI * (0.08 + t * 0.84);
    points.push({
      x: centerX + Math.cos(angle) * radius * 0.86 + shift * 0.25 * Math.sin(t * Math.PI),
      y: centerY + Math.sin(angle) * (chinY - centerY) * 0.96,
    });
  }
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    points.push({ x: centerX + shift - radius * (0.52 - t * 0.34) * xScale,
      y: browY - Math.sin(t * Math.PI) * radius * 0.07 + browLift });
  }
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    points.push({ x: centerX + shift + radius * (0.18 + t * 0.34) * xScale,
      y: browY - Math.sin(t * Math.PI) * radius * 0.07 + browLift });
  }
  for (let i = 0; i < 4; i++) {
    points.push({ x: centerX + shift + sinYaw * radius * 0.08 * i,
      y: browY + radius * 0.1 + i * radius * 0.15 });
  }
  for (let i = 0; i < 5; i++) {
    const u = (i - 2) / 2;
    points.push({ x: centerX + shift + sinYaw * radius * 0.3 + u * radius * 0.18 * xScale,
      y: noseY + Math.abs(u) * radius * 0.03 });
  }
  const eyeOpen = expression === 'surprised' ? radius * 0.09 : radius * 0.055;
  for (let eye = 0; eye < 2; eye++) {
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const side = eye === 0 ? -1 : 1;
      points.push({
        x: centerX + shift + side * radius * 0.28 * xScale + Math.cos(angle) * radius * 0.12 * xScale,
        y: browY + radius * 0.18 + Math.sin(angle) * eyeOpen,
      });
    }
  }
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    points.push({
      x: centerX + shift + Math.cos(angle) * radius * 0.24 * xScale,
      y: mouthY + Math.sin(angle) * radius * (expression === 'surprised' ? 0.09 : 0.05) +
        Math.abs(Math.cos(angle)) * smileLift,
    });
  }
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    points.push({
      x: centerX + shift + Math.cos(angle) * radius * 0.14 * xScale,
      y: mouthY + Math.sin(angle) * radius * (expression === 'surprised' ? 0.05 : 0.02) + smileLift * 0.5,
    });
  }
  if (points.length !== 68 || points.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))) {
    throw new Error('DRAWING_FACE_LANDMARKS_INVALID');
  }
  return points;
}

function drawingLatticeHash(x: number, y: number, seed: number): number {
  let value = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041)) >>> 0;
  value = Math.imul(value ^ (value >>> 13), 1274126177) >>> 0;
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}

/** Seeded smooth value noise in [0, 1], suitable for compact procedural material fields. */
export function sampleConstructiveValueNoise2D(x: number, y: number, seed = 42): number {
  requireFiniteDrawingValues([x, y, seed], 'DRAWING_NOISE_INPUT_MUST_BE_FINITE');
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = drawingLatticeHash(ix, iy, seed);
  const b = drawingLatticeHash(ix + 1, iy, seed);
  const c = drawingLatticeHash(ix, iy + 1, seed);
  const d = drawingLatticeHash(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** Bounded fractal Brownian motion; octave count is capped to keep mobile work predictable. */
export function sampleConstructiveFbm2D(x: number, y: number, octaves = 4, seed = 42): number {
  requireFiniteDrawingValues([x, y, octaves, seed], 'DRAWING_FBM_INPUT_MUST_BE_FINITE');
  if (!Number.isInteger(octaves) || octaves < 1 || octaves > 8) throw new RangeError('DRAWING_FBM_OCTAVES_OUT_OF_RANGE');
  let total = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let normalization = 0;
  for (let i = 0; i < octaves; i++) {
    total += sampleConstructiveValueNoise2D(x * frequency, y * frequency, seed + i * 31) * amplitude;
    normalization += amplitude;
    amplitude *= 0.5;
    frequency *= 2.02;
  }
  return total / normalization;
}

/** Seeded Voronoi distance field in [0, 1], for stone, cellular and organic materials. */
export function sampleConstructiveVoronoi2D(x: number, y: number, seed = 42): number {
  requireFiniteDrawingValues([x, y, seed], 'DRAWING_VORONOI_INPUT_MUST_BE_FINITE');
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let minimumDistance = 9;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cellX = ix + dx;
      const cellY = iy + dy;
      const px = cellX + drawingLatticeHash(cellX, cellY, seed);
      const py = cellY + drawingLatticeHash(cellX, cellY, seed + 97);
      minimumDistance = Math.min(minimumDistance, Math.hypot(x - px, y - py));
    }
  }
  return Math.min(1, minimumDistance);
}
