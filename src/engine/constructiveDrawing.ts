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

export interface ConstructiveDrawingPlan {
  schemaVersion: 1;
  category: DrawingCategory;
  seed: number;
  constructionMethod: string[];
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
  materialResponseGuide: string;
  edgeHierarchyGuide: string;
  compositionGuide: string;
  detailBudgetGuide: string;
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

const CATEGORY_GUIDES: Record<DrawingCategory, Omit<ConstructiveDrawingPlan, 'schemaVersion' | 'category' | 'seed' | 'constructionMethod' | 'stages' | 'primitives' | 'promptGuidance' | 'artDirectionGuide' | 'valueStructureGuide' | 'materialResponseGuide' | 'edgeHierarchyGuide' | 'compositionGuide' | 'detailBudgetGuide' | 'visualFocusGuides'>> = {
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
  const text = (typeof prompt === 'string' ? prompt : '').slice(0, 16_384);
  for (const rule of CATEGORY_RULES) if (rule.pattern.test(text)) return rule.category;
  return 'object';
}

export function buildConstructiveDrawingPlan(prompt: string, seed = 0): ConstructiveDrawingPlan {
  if (typeof prompt !== 'string') throw new TypeError('DRAWING_PROMPT_MUST_BE_A_STRING');
  if (!Number.isSafeInteger(seed)) throw new RangeError('DRAWING_SEED_MUST_BE_A_SAFE_INTEGER');
  // Bound prompt work before category and specialist-rule evaluation.
  prompt = prompt.slice(0, 16_384);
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
    humanoid: ['Vilppu gesture-first', 'Loomis proportional masses and head planes', 'Bridgman interlocking blocks', 'Hogarth dynamic anatomy'],
    animal: ['gesture and line of action', 'species landmark proportion', 'skeletal and joint construction', 'anatomical surface flow'],
    creature: ['gesture and center-of-gravity study', 'primary / secondary mass construction', 'Bridgman wedge mechanics', 'controlled anatomical exaggeration'],
    plant: ['growth-axis gesture', 'botanical branching hierarchy', 'leaf / petal plane construction', 'observational silhouette and negative space'],
    building: ['architectural massing', 'modular proportion grid', 'one / two-point perspective', 'structural detail pass'],
    furniture: ['functional block-in', 'ergonomic proportion checks', 'joinery and load path construction', 'material-aware surface pass'],
    vehicle: ['directional gesture axis', 'chassis and wheelbase block-in', 'axle / wheel perspective', 'panel and material pass'],
    object: ['major-axis gesture', 'primitive decomposition', 'cross-contour and perspective', 'material and light pass'],
  };
  const stages: DrawingStage[] = ['intent', 'gesture', 'primary-masses', 'secondary-masses', 'perspective', 'silhouette', 'structure', 'surface', 'lighting', 'detail', 'validation'];
  const primitives = primitivesByCategory[category].slice();
  if (variation === 1 && primitives.length > 5) primitives.splice(3, 0, primitives.splice(4, 1)[0]!);
  if (variation === 2) primitives.reverse();
  const artDirectionGuide = [
    'Mungil Signature: handcrafted forms with physically believable construction, expressive silhouettes, deliberate asymmetry and a restrained luminous accent',
    'preserve a recognizable large-scale shape language across the asset family; use rounded transitions for organic forms and crisp plane breaks for engineered forms',
    'combine observed real-world structure with one controlled imaginative motif; do not imitate a named living artist or copy a protected character design',
  ].join('; ');
  const valueStructureGuide = 'design in readable value groups: darkest contact / occlusion accents, broad midtone body, selective light-facing planes and a small focal highlight; preserve silhouette contrast at thumbnail scale';
  const materialResponseGuide = 'assign material identity before microtexture: dielectric materials use broad diffuse response, metals use environment-shaped highlights, rough surfaces use wider softer highlights, translucent or emissive regions stay bounded and purposeful';
  const edgeHierarchyGuide = 'prioritize sharp edges at focal and structural intersections, soft or lost edges on turning forms, and controlled contour breaks; avoid uniform outlines and uniform sharpness';
  const compositionGuide = 'use a clear focal hierarchy, asymmetric balance, foreground-midground-background separation, readable negative space and a camera-aware silhouette; keep the subject identifiable when reduced';
  const detailBudgetGuide = 'spend detail only where it explains function, material, anatomy or story; scale detail density with output resolution and mobile performance budget; avoid high-frequency noise and repeated procedural stamps';
  const focusRules: ReadonlyArray<{ pattern: RegExp; guide: string }> = [
    { pattern: /\b(face|head|portrait|wajah|muka|kepala|eyes|mata)\b/i, guide: 'Face construction: block the cranium as an oriented ellipsoid with a tapered jaw wedge; establish centerline and brow, eye, nose-base, mouth and chin landmarks; build brow ridge, cheek planes, nose bridge and tip, muzzle, lips, eyelids, eyeballs and ears as attached volumes; validate profile, gaze, expression and feature intersections.' },
    { pattern: /\b(hair|hairstyle|rambut|ponytail|braid|kepang|bangs|fringe)\b/i, guide: 'Hair construction: define scalp and hairline masks, parting and gravity flow; create primary masses, tapered secondary clumps and sparse hero strands; vary length and density by region; use anisotropic highlights and distance-based hair LOD.' },
    { pattern: /\b(dress|clothing|cloth|garment|gown|skirt|fabric|baju|gaun|pakaian|kain)\b/i, guide: 'Garment construction: define pattern panels, seam graph, grain direction, ease, thickness and closures; drape panels over the body with gravity, collision, friction and tension; derive folds from contact and constraints rather than random wrinkles; preserve cloth-specific roughness and sheen.' },
    { pattern: /\b(anime|manga|chibi|toon|cel.?shad|komik)\b/i, guide: 'Stylized character pass: use a named proportion profile, intentional facial simplification, graphic hair clumps, controlled silhouette exaggeration, limited value ramps and deliberate line-weight hierarchy; do not apply realistic anatomy proportions blindly.' },
    { pattern: /\b(mmd|mikumikudance|pmx|pmd|vmd|vpd)\b/i, guide: 'MMD interoperability pass: preserve source bone and morph identifiers in an adapter layer; explicitly map coordinate systems, IK chains, morphs, material conventions and physics; validate round-trip without changing the canonical internal rig.' },
    { pattern: /\b(pixel.?art|sprite|spritesheet)\b/i, guide: 'Pixel-art pass: work at native resolution on a locked pixel grid; optimize silhouette and value clusters before palette; use controlled ramps, selective outlines and intentional dithering; preserve pivots, frame timing, padding and nearest-neighbor sampling.' },
    { pattern: /\b(perspective|vanishing point|foreshorten|perspektif)\b/i, guide: 'Perspective pass: establish camera and horizon first; solve one-, two- or three-point vanishing directions; align repeated parallel edges, verticals and ground contacts; scale detail with depth and validate foreshortened overlaps.' },
    { pattern: /\b(cad|parametric|technical drawing|blueprint|engineering|mekanik)\b/i, guide: 'CAD pass: use explicit units, parametric sketches, constraints, exact dimensions, feature dependencies and tolerance policy; preserve analytic curves and solids until mesh export; validate manifoldness and dimensional error.' },
    { pattern: /\b(building|architecture|architectural|house|temple|castle|rumah|gedung|candi)\b/i, guide: 'Architectural pass: define site, structural grid, floor heights, modular bays, openings, circulation and roof; separate load-bearing structure from facade dressing; keep camera and vanishing directions consistent.' },
    { pattern: /\\b(hand|hands|finger|fingers|palm|thumb|tangan|jari|foot|feet|toe|toes|kaki)\\b/i, guide: 'Hand and foot construction: establish palm / sole block and wrist / ankle axes first; attach thumb saddle, differentiated finger chains, heel, instep, ball and toes; validate digit count, joint direction, contact plane, proportions and silhouette before fine detail.' },
    { pattern: /\\b(pose|gesture|running|walking|jumping|sitting|kneeling|dancing|berlari|berjalan|melompat|duduk)\\b/i, guide: 'Pose construction: solve line of action, head-ribcage-pelvis counter-rotation, support polygon, center of mass, weight-bearing contacts and near/far limb overlap; validate balance and joint limits before surface work.' },
    { pattern: /\\b(material|skin|leather|cloth|fabric|silk|satin|cotton|denim|metal|bronze|steel|gold|silver|wood|timber|glass|ceramic|stone|marble|fur|feather|scale|bark|kulit|kain|kayu|kaca|batu)\\b/i, guide: 'Material study: select a physically plausible dielectric / conductor response and material-specific roughness, anisotropy, grain direction, thickness and wear scale; keep texture frequency proportional to object scale and preserve clean UV / tangent continuity.' },
    { pattern: /\b(coloring|colour|color palette|painting|shading|mewarnai|pewarnaan|lukis)\b/i, guide: 'Digital coloring pass: separate line, flats, shadows, highlights and effects into masks/layers; establish grayscale value groups first; assign material-specific palette ramps; keep color textures sRGB and lighting/data maps linear.' },
  ];
  const visualFocusGuides = focusRules.filter((rule) => rule.pattern.test(prompt.slice(0, 16_384))).map((rule) => rule.guide);
  const promptGuidance = [
    'construction-first drawing; do not begin with surface detail',
    'clear line of action and large-to-small mass hierarchy',
    guide.silhouetteProfile,
    guide.proportionGuide,
    guide.perspectiveGuide,
    guide.anatomyOrStructureGuide,
    guide.surfaceGuide,
    artDirectionGuide,
    valueStructureGuide,
    materialResponseGuide,
    edgeHierarchyGuide,
    compositionGuide,
    detailBudgetGuide,
    ...visualFocusGuides,
    'separate construction lines, silhouette, occlusion, material and lighting passes',
    'preserve intentional asymmetry and negative space; avoid generic template anatomy',
  ].join('; ');
  return {
    schemaVersion: 1,
    category,
    seed: normalizedSeed,
    constructionMethod: [...methodByCategory[category]],
    stages,
    primitives,
    ...guide,
    artDirectionGuide,
    valueStructureGuide,
    materialResponseGuide,
    edgeHierarchyGuide,
    compositionGuide,
    detailBudgetGuide,
    visualFocusGuides,
    promptGuidance,
  };
}
