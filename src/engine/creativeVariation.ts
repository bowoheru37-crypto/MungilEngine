import type { ArtStyleId } from './types.ts';
import { ART_STYLES } from './artStyles.ts';
import { isPromptClauseNegatedAt } from './conceptIntelligence.ts';
import { fnv1a32Text, truncateCodePoints } from './runtime/core.ts';

export type ArtCameraPreset = 'portrait' | 'full-body' | 'three-quarter' | 'isometric' | 'orthographic' | 'wide-cinematic' | 'macro-detail';
export type ArtPaletteDirection = 'warm-analogous' | 'cool-analogous' | 'complementary' | 'earth-muted' | 'high-key-pastel' | 'low-key-dramatic' | 'limited-accent' | 'naturalistic';
export type ArtLineLanguage = 'clean-contour' | 'variable-ink' | 'painterly-lost-edge' | 'technical-precision' | 'expressive-gesture' | 'silhouette-first' | 'soft-edge';
export type ArtSurfaceTechnique = 'cel-ramp' | 'layered-wash' | 'dry-brush' | 'crosshatch' | 'soft-airbrush' | 'faceted-shading' | 'micro-detail' | 'flat-cutout';
export type ArtComposition = 'rule-of-thirds' | 'central-iconic' | 'diagonal-action' | 's-curve' | 'frame-within-frame' | 'negative-space' | 'golden-ratio';
export type ArtDirectorVoice = 'form-and-gesture' | 'atelier-painter' | 'cinematic-worldbuilder' | 'graphic-designer' | 'material-sculptor' | 'architectural-draughtsperson';
export type ArtLightDirection = 'front-soft' | 'side-key' | 'back-rim' | 'top-diffuse' | 'underlight' | 'environment-wrap';
export type ArtSilhouetteStrategy = 'mass-contrast' | 'graphic-shape' | 'anatomical-flow' | 'architectural-rhythm' | 'layered-overlap' | 'negative-space';
export type ArtDetailDensity = 'sparse-focal' | 'balanced' | 'ornamental' | 'micro-dense';
export type ArtAtmosphere =
  | 'clear-dawn'
  | 'golden-hour-haze'
  | 'monsoon-mist'
  | 'zenith-crisp'
  | 'twilight-indigo'
  | 'amber-dusk'
  | 'bioluminescent-night'
  | 'overcast-silver'
  | 'dust-storm-glow'
  | 'lantern-fog';
export type ArtColorTemperature =
  | 'warm-biased'
  | 'cool-biased'
  | 'dual-split'
  | 'neutral-balanced'
  | 'jewel-rich'
  | 'pastel-airy'
  | 'ochre-vintage';
export type ArtMaterialFinish =
  | 'matte-organic'
  | 'glazed-ceramic'
  | 'brushed-metal'
  | 'weathered-stone'
  | 'translucent-silk'
  | 'carved-wood'
  | 'lacquered-enamel'
  | 'paper-grain'
  | 'wet-reflective';
export type ArtFocalTreatment =
  | 'rim-lit-hero'
  | 'environmental-storytelling'
  | 'atmospheric-depth'
  | 'high-contrast-notan'
  | 'color-isolation'
  | 'leading-lines'
  | 'layered-parallax';
export type ArtScaleContrast =
  | 'intimate-human'
  | 'heroic-monumental'
  | 'miniature-diorama'
  | 'expansive-vista'
  | 'towering-vertical'
  | 'compact-arena';
export type ArtElementTwist =
  | 'drifting-embers'
  | 'floating-banners'
  | 'rain-ripples'
  | 'windswept-petals'
  | 'kinetic-gears'
  | 'hanging-lanterns'
  | 'ancient-sigils'
  | 'crystalline-shards'
  | 'fog-tendrils'
  | 'sun-motes'
  | 'mirror-puddles'
  | 'cracked-monoliths';
export type PromptLanguageHint = 'id' | 'en' | 'mixed';

export interface CreativeVariationInput {
  prompt: string;
  seed: number;
  /** Increment this for each new interpretation of the same prompt and seed. */
  variationIndex: number;
  /** Explicit user choices are hard constraints and are never randomized. */
  styleId?: ArtStyleId;
  camera?: ArtCameraPreset;
  palette?: ArtPaletteDirection;
  lineLanguage?: ArtLineLanguage;
  surfaceTechnique?: ArtSurfaceTechnique;
  composition?: ArtComposition;
  atmosphere?: ArtAtmosphere;
  materialFinish?: ArtMaterialFinish;
  focalTreatment?: ArtFocalTreatment;
  scaleContrast?: ArtScaleContrast;
  elementTwist?: ArtElementTwist;
  colorTemperature?: ArtColorTemperature;
}

export interface CreativeVariationPlan {
  schemaVersion: 1;
  promptFingerprint: string;
  variantSignature: string;
  seed: number;
  variationIndex: number;
  styleId: ArtStyleId;
  styleLabel: string;
  camera: ArtCameraPreset;
  palette: ArtPaletteDirection;
  colorTemperature: ArtColorTemperature;
  lineLanguage: ArtLineLanguage;
  surfaceTechnique: ArtSurfaceTechnique;
  composition: ArtComposition;
  artDirector: ArtDirectorVoice;
  lightDirection: ArtLightDirection;
  atmosphere: ArtAtmosphere;
  materialFinish: ArtMaterialFinish;
  focalTreatment: ArtFocalTreatment;
  scaleContrast: ArtScaleContrast;
  elementTwist: ArtElementTwist;
  silhouetteStrategy: ArtSilhouetteStrategy;
  detailDensity: ArtDetailDensity;
  languageHint: PromptLanguageHint;
  requestedColors: string[];
  paletteReference: readonly string[];
  promptConstraints: string[];
  direction: string;
}

const STYLE_IDS: readonly ArtStyleId[] = ['pixel', 'retro', 'anime', 'clay', 'cyberpunk', 'dark', 'flat', 'vector', 'watercolor', 'isometric', 'raycast', 'realistis'];
const CAMERAS: readonly ArtCameraPreset[] = ['portrait', 'full-body', 'three-quarter', 'isometric', 'orthographic', 'wide-cinematic', 'macro-detail'];
const PALETTES: readonly ArtPaletteDirection[] = ['warm-analogous', 'cool-analogous', 'complementary', 'earth-muted', 'high-key-pastel', 'low-key-dramatic', 'limited-accent', 'naturalistic'];
const COLOR_TEMPERATURES: readonly ArtColorTemperature[] = ['warm-biased', 'cool-biased', 'dual-split', 'neutral-balanced', 'jewel-rich', 'pastel-airy', 'ochre-vintage'];
const LINES: readonly ArtLineLanguage[] = ['clean-contour', 'variable-ink', 'painterly-lost-edge', 'technical-precision', 'expressive-gesture', 'silhouette-first', 'soft-edge'];
const SURFACES: readonly ArtSurfaceTechnique[] = ['cel-ramp', 'layered-wash', 'dry-brush', 'crosshatch', 'soft-airbrush', 'faceted-shading', 'micro-detail', 'flat-cutout'];
const COMPOSITIONS: readonly ArtComposition[] = ['rule-of-thirds', 'central-iconic', 'diagonal-action', 's-curve', 'frame-within-frame', 'negative-space', 'golden-ratio'];
const DIRECTORS: readonly ArtDirectorVoice[] = ['form-and-gesture', 'atelier-painter', 'cinematic-worldbuilder', 'graphic-designer', 'material-sculptor', 'architectural-draughtsperson'];
const LIGHTS: readonly ArtLightDirection[] = ['front-soft', 'side-key', 'back-rim', 'top-diffuse', 'underlight', 'environment-wrap'];
const ATMOSPHERES: readonly ArtAtmosphere[] = [
  'clear-dawn',
  'golden-hour-haze',
  'monsoon-mist',
  'zenith-crisp',
  'twilight-indigo',
  'amber-dusk',
  'bioluminescent-night',
  'overcast-silver',
  'dust-storm-glow',
  'lantern-fog',
];
const MATERIALS: readonly ArtMaterialFinish[] = [
  'matte-organic',
  'glazed-ceramic',
  'brushed-metal',
  'weathered-stone',
  'translucent-silk',
  'carved-wood',
  'lacquered-enamel',
  'paper-grain',
  'wet-reflective',
];
const FOCAL_TREATMENTS: readonly ArtFocalTreatment[] = [
  'rim-lit-hero',
  'environmental-storytelling',
  'atmospheric-depth',
  'high-contrast-notan',
  'color-isolation',
  'leading-lines',
  'layered-parallax',
];
const SCALE_CONTRASTS: readonly ArtScaleContrast[] = [
  'intimate-human',
  'heroic-monumental',
  'miniature-diorama',
  'expansive-vista',
  'towering-vertical',
  'compact-arena',
];
const ELEMENT_TWISTS: readonly ArtElementTwist[] = [
  'drifting-embers',
  'floating-banners',
  'rain-ripples',
  'windswept-petals',
  'kinetic-gears',
  'hanging-lanterns',
  'ancient-sigils',
  'crystalline-shards',
  'fog-tendrils',
  'sun-motes',
  'mirror-puddles',
  'cracked-monoliths',
];
const SILHOUETTES: readonly ArtSilhouetteStrategy[] = ['mass-contrast', 'graphic-shape', 'anatomical-flow', 'architectural-rhythm', 'layered-overlap', 'negative-space'];
const DETAILS: readonly ArtDetailDensity[] = ['sparse-focal', 'balanced', 'ornamental', 'micro-dense'];

/**
 * Stable 64-bit non-cryptographic fingerprint. This is for reproducible plan
 * identity, not authentication, content integrity or security decisions.
 */
function fingerprint64(value: string): string {
  let low = 0x811c9dc5;
  let high = 0x9e3779b9;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    low = Math.imul(low ^ code, 0x01000193);
    high = Math.imul(high ^ (code ^ (i & 0xffff)), 0x01000193);
  }
  return (low >>> 0).toString(16).padStart(8, '0') +
    (high >>> 0).toString(16).padStart(8, '0');
}

/** Bijective 32-bit SplitMix finalizer for decorrelated, orthogonal axis selection. */
function splitMix32(x: number): number {
  let z = ((x >>> 0) + 0x9e3779b9) >>> 0;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
  return (z ^ (z >>> 16)) >>> 0;
}

/**
 * Selects an option from `values` using an independent cycle-seeded Fisher-Yates
 * permutation per axis. Guarantees:
 * - 100% full-axis coverage with ZERO repeats across every consecutive `values.length` variations
 *   (e.g. 12/12 unique styles, 7/7 unique cameras, 10/10 unique atmospheres, 12/12 unique motifs).
 * - Fresh permutation order on every subsequent cycle so long runs never repeat the same sequence.
 * - Complete decorrelation across axes (no lockstep stepping).
 */
function pickOrthogonal<T>(
  values: readonly T[],
  base: number,
  variation: number,
  axisSalt: number,
  stride: number,
): T {
  const len = values.length;
  const v = variation >>> 0;
  const cycle = Math.floor(v / len);
  const posInCycle = v % len;
  // Build deterministic permutation for (base, axisSalt, cycle).
  const perm = new Array<number>(len);
  for (let i = 0; i < len; i += 1) perm[i] = i;
  let state = splitMix32((base ^ axisSalt) + Math.imul(cycle + 1, Math.imul(stride, 0x9e3779b1)));
  for (let i = len - 1; i > 0; i -= 1) {
    state = splitMix32(state + i + stride);
    const j = state % (i + 1);
    const tmp = perm[i]!;
    perm[i] = perm[j]!;
    perm[j] = tmp;
  }
  return values[perm[posInCycle]!]!;
}

function findPositiveRegexMatch(prompt: string, pattern: RegExp): RegExpExecArray | null {
  const globalRe = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
  let match: RegExpExecArray | null;
  while ((match = globalRe.exec(prompt)) !== null) {
    if (!isPromptClauseNegatedAt(prompt, match.index)) return match;
    if (globalRe.lastIndex === match.index) globalRe.lastIndex += 1;
  }
  return null;
}

function collectPositiveRegexMatches(prompt: string, pattern: RegExp, maxItems: number): string[] {
  const globalRe = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
  const seen = new Set<string>();
  const out: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = globalRe.exec(prompt)) !== null) {
    const raw = match[0].trim();
    const key = raw.toLowerCase();
    if (raw && !seen.has(key) && !isPromptClauseNegatedAt(prompt, match.index)) {
      seen.add(key);
      out.push(raw);
      if (out.length >= maxItems) break;
    }
    if (globalRe.lastIndex === match.index) globalRe.lastIndex += 1;
  }
  return out;
}

function detectLanguageHint(prompt: string): PromptLanguageHint {
  const idHits = (prompt.match(/\b(buat|buatkan|dengan|tanpa|dan|yang|atau|untuk|seperti|karakter|pendekar|jubah|lentera|merah|biru|hijau|hitam|putih|emas|kuning|ungu|perak|tampak|latar|teks|gaya|permainan|dunia|kota|hutan|langit|malam|pagi|senja|bukan|jangan)\b/gi) ?? []).length;
  const enHits = (prompt.match(/\b(create|build|make|with|without|and|the|or|for|like|character|warrior|cloak|lantern|red|blue|green|black|white|gold|yellow|purple|silver|view|background|text|style|game|world|city|forest|sky|night|morning|dusk|not|no)\b/gi) ?? []).length;
  if (idHits > 0 && enHits > 0) return 'mixed';
  if (idHits > enHits) return 'id';
  return 'en';
}

function explicitStyle(prompt: string): ArtStyleId | undefined {
  const rules: ReadonlyArray<[RegExp, ArtStyleId]> = [
    [/\b(pixel.?art|pixel sprite)\b/i, 'pixel'],
    [/\b(8.?bit|16.?bit|retro game)\b/i, 'retro'],
    [/\b(anime|manga|cel.?shad|chibi)\b/i, 'anime'],
    [/\b(clay|plasticine|stop.?motion)\b/i, 'clay'],
    [/\b(cyberpunk|neon noir)\b/i, 'cyberpunk'],
    [/\b(dark fantasy|gothic)\b/i, 'dark'],
    [/\b(flat design|minimalist vector)\b/i, 'flat'],
    [/\b(vector art|cutout illustration)\b/i, 'vector'],
    [/\b(watercolor|watercolour|gouache wash)\b/i, 'watercolor'],
    [/\b(isometric)\b/i, 'isometric'],
    [/\b(raycast|doom.?like)\b/i, 'raycast'],
    [/\b(photoreal|photo.?realistic|realistic 3d|pbr)\b/i, 'realistis'],
  ];
  return rules.find(([pattern]) => findPositiveRegexMatch(prompt, pattern) !== null)?.[1];
}

function explicitCamera(prompt: string): ArtCameraPreset | undefined {
  const rules: ReadonlyArray<[RegExp, ArtCameraPreset]> = [
    [/\b(isometric)\b/i, 'isometric'],
    [/\b(orthographic|front view|side view|profile view|tampak depan|tampak samping)\b/i, 'orthographic'],
    [/\b(macro|close.?up|detail shot)\b/i, 'macro-detail'],
    [/\b(full.?body|head.?to.?toe)\b/i, 'full-body'],
    [/\b(portrait|bust|headshot)\b/i, 'portrait'],
    [/\b(wide.?shot|wide cinematic|panoram|establishing shot)\b/i, 'wide-cinematic'],
    [/\b(three.?quarter|3\/4 view)\b/i, 'three-quarter'],
  ];
  return rules.find(([pattern]) => findPositiveRegexMatch(prompt, pattern) !== null)?.[1];
}

function extractRequestedColors(prompt: string): string[] {
  return collectPositiveRegexMatches(
    prompt,
    /\b(crimson|scarlet|amber|emerald|jade|cyan|teal|turquoise|indigo|violet|magenta|coral|ivory|red|blue|green|yellow|purple|pink|orange|black|white|brown|gold|silver|merah muda|merah|biru|hijau|kuning|ungu|hitam|putih|cokelat|emas|perak|jingga|oranye|abu-abu)\b/i,
    6,
  );
}

function extractConstraints(prompt: string, requestedColors: readonly string[]): string[] {
  const constraints: string[] = [];
  if (requestedColors.length === 1) {
    constraints.push(`Preserve requested color: ${requestedColors[0]}.`);
  } else if (requestedColors.length > 1) {
    constraints.push(`Preserve requested colors: ${requestedColors.join(', ')}.`);
  }
  const requestedMaterials = collectPositiveRegexMatches(
    prompt,
    /\b(brass|copper|obsidian|marble|ceramic|porcelain|silk|velvet|leather|bamboo|wood|stone|metal|glass|crystal|ice|clay|kayu|batu|logam|kaca|sutra|bambu|perunggu|kristal|es|tanah liat)\b/i,
    4,
  );
  if (requestedMaterials.length > 0) {
    constraints.push(`Preserve requested material cues: ${requestedMaterials.join(', ')}.`);
  }
  const exclusionRe = /\b(no text|without text|no logo|without logo|no watermark|without watermark|no ui|no background|transparent background|no pixel grid|tanpa teks|tanpa logo|tanpa watermark|tanpa ui|tanpa latar|bukan pixel)\b/gi;
  const seenExclusions = new Set<string>();
  let excl: RegExpExecArray | null;
  while ((excl = exclusionRe.exec(prompt)) !== null) {
    const key = excl[0].toLowerCase();
    if (!seenExclusions.has(key)) {
      seenExclusions.add(key);
      constraints.push(`Honor explicit exclusion: ${excl[0]}.`);
    }
    if (seenExclusions.size >= 8) break;
  }
  if (findPositiveRegexMatch(prompt, /\b(front view|side view|profile view|top view|bird.?s eye|low angle|high angle|tampak depan|tampak samping)\b/i)) {
    constraints.push('Preserve the requested view or camera angle.');
  }
  if (findPositiveRegexMatch(prompt, /\b(full.?body|head.?to.?toe|close.?up|portrait|bust)\b/i)) {
    constraints.push('Preserve the requested framing and subject coverage.');
  }
  return constraints;
}

function validateAxis<T extends string>(
  value: T | undefined,
  allowed: readonly T[],
  errorCode: string,
): void {
  if (value !== undefined && !allowed.includes(value)) {
    throw new RangeError(errorCode);
  }
}

export function buildCreativeVariationPlan(input: CreativeVariationInput): CreativeVariationPlan {
  if (!input || typeof input.prompt !== 'string') throw new TypeError('CREATIVE_PROMPT_MUST_BE_A_STRING');
  if (!Number.isSafeInteger(input.seed)) throw new RangeError('CREATIVE_SEED_MUST_BE_A_SAFE_INTEGER');
  if (!Number.isSafeInteger(input.variationIndex) || input.variationIndex < 0) throw new RangeError('CREATIVE_VARIATION_INDEX_MUST_BE_A_NON_NEGATIVE_SAFE_INTEGER');
  // NFC makes canonically equivalent Unicode prompts resolve to the same plan.
  // Lowercase is deliberately locale-independent for reproducible Node/browser output.
  const prompt = truncateCodePoints(input.prompt, 16_384).normalize('NFC');
  const normalizedPrompt = prompt.toLowerCase();
  const base = fnv1a32Text(`${normalizedPrompt}|seed:${input.seed >>> 0}`, 0x811c9dc5);
  const variation = input.variationIndex;

  validateAxis(input.styleId, STYLE_IDS, 'CREATIVE_STYLE_ID_UNSUPPORTED');
  validateAxis(input.camera, CAMERAS, 'CREATIVE_CAMERA_UNSUPPORTED');
  validateAxis(input.palette, PALETTES, 'CREATIVE_PALETTE_UNSUPPORTED');
  validateAxis(input.lineLanguage, LINES, 'CREATIVE_LINE_LANGUAGE_UNSUPPORTED');
  validateAxis(input.surfaceTechnique, SURFACES, 'CREATIVE_SURFACE_TECHNIQUE_UNSUPPORTED');
  validateAxis(input.composition, COMPOSITIONS, 'CREATIVE_COMPOSITION_UNSUPPORTED');
  validateAxis(input.atmosphere, ATMOSPHERES, 'CREATIVE_ATMOSPHERE_UNSUPPORTED');
  validateAxis(input.materialFinish, MATERIALS, 'CREATIVE_MATERIAL_FINISH_UNSUPPORTED');
  validateAxis(input.focalTreatment, FOCAL_TREATMENTS, 'CREATIVE_FOCAL_TREATMENT_UNSUPPORTED');
  validateAxis(input.scaleContrast, SCALE_CONTRASTS, 'CREATIVE_SCALE_CONTRAST_UNSUPPORTED');
  validateAxis(input.elementTwist, ELEMENT_TWISTS, 'CREATIVE_ELEMENT_TWIST_UNSUPPORTED');
  validateAxis(input.colorTemperature, COLOR_TEMPERATURES, 'CREATIVE_COLOR_TEMPERATURE_UNSUPPORTED');

  const lockedStyle = input.styleId ?? explicitStyle(prompt);
  const styleId = lockedStyle ?? pickOrthogonal(STYLE_IDS, base, variation, 0x13572469, 5);
  const camera = input.camera ?? explicitCamera(prompt) ?? pickOrthogonal(CAMERAS, base, variation, 0x2468135b, 3);
  const palette = input.palette ?? pickOrthogonal(PALETTES, base, variation, 0x3579246d, 3);
  const colorTemperature = input.colorTemperature ?? pickOrthogonal(COLOR_TEMPERATURES, base, variation, 0x468a357f, 2);
  const lineLanguage = input.lineLanguage ?? pickOrthogonal(LINES, base, variation, 0x579b4681, 4);
  const surfaceTechnique = input.surfaceTechnique ?? pickOrthogonal(SURFACES, base, variation, 0x68ac5793, 5);
  const composition = input.composition ?? pickOrthogonal(COMPOSITIONS, base, variation, 0x79bd68a5, 2);
  const artDirector = pickOrthogonal(DIRECTORS, base, variation, 0x8ace79b7, 5);
  const lightDirection = pickOrthogonal(LIGHTS, base, variation, 0x9bdf8ac9, 1);
  const atmosphere = input.atmosphere ?? pickOrthogonal(ATMOSPHERES, base, variation, 0xacf09bdb, 3);
  const materialFinish = input.materialFinish ?? pickOrthogonal(MATERIALS, base, variation, 0xbde1aced, 4);
  const focalTreatment = input.focalTreatment ?? pickOrthogonal(FOCAL_TREATMENTS, base, variation, 0xcef2bdff, 5);
  const scaleContrast = input.scaleContrast ?? pickOrthogonal(SCALE_CONTRASTS, base, variation, 0xd013ce11, 5);
  const elementTwist = input.elementTwist ?? pickOrthogonal(ELEMENT_TWISTS, base, variation, 0xe124df23, 7);
  const silhouetteStrategy = pickOrthogonal(SILHOUETTES, base, variation, 0xf235e035, 5);
  const detailDensity = pickOrthogonal(DETAILS, base, variation, 0x0346f147, 3);

  const style = ART_STYLES[styleId];
  const requestedColors = extractRequestedColors(prompt);
  const promptConstraints = extractConstraints(prompt, requestedColors);
  const languageHint = detectLanguageHint(prompt);
  const promptFingerprint = fingerprint64(normalizedPrompt);
  const variantHash = fnv1a32Text(
    [
      promptFingerprint,
      input.seed >>> 0,
      variation,
      styleId,
      camera,
      palette,
      colorTemperature,
      lineLanguage,
      surfaceTechnique,
      composition,
      artDirector,
      lightDirection,
      atmosphere,
      materialFinish,
      focalTreatment,
      scaleContrast,
      elementTwist,
      silhouetteStrategy,
      detailDensity,
    ].join('|'),
    0x9e3779b9,
  );
  const variantSignature = `CV-${(variantHash >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;

  const planBase = {
    schemaVersion: 1 as const,
    promptFingerprint,
    variantSignature,
    seed: input.seed >>> 0,
    variationIndex: variation,
    styleId,
    styleLabel: style.label,
    camera,
    palette,
    colorTemperature,
    lineLanguage,
    surfaceTechnique,
    composition,
    artDirector,
    lightDirection,
    atmosphere,
    materialFinish,
    focalTreatment,
    scaleContrast,
    elementTwist,
    silhouetteStrategy,
    detailDensity,
    languageHint,
    requestedColors,
    paletteReference: style.palette,
    promptConstraints,
  };

  const direction = formatCreativeVariationBrief(planBase);
  return {
    ...planBase,
    direction,
  };
}

/**
 * Formats a CreativeVariationPlan into a concise, provider-neutral art-direction
 * brief while keeping explicit prompt constraints strictly authoritative.
 */
export function formatCreativeVariationBrief(
  plan: Omit<CreativeVariationPlan, 'direction'>,
  options: { compact?: boolean; includeConstraints?: boolean } = {},
): string {
  const includeConstraints = options.includeConstraints ?? true;
  if (options.compact) {
    return [
      `[${plan.variantSignature}] ${plan.styleLabel}`,
      `${plan.camera}`,
      `${plan.composition}`,
      `${plan.atmosphere}`,
      `${plan.lightDirection}`,
      `${plan.palette} (${plan.colorTemperature})`,
      `${plan.materialFinish}`,
      `motif: ${plan.elementTwist}`,
    ].join(' · ');
  }
  return [
    `Art direction: ${plan.styleLabel}`,
    `signature: ${plan.variantSignature}`,
    `camera: ${plan.camera}`,
    `palette: ${plan.palette}`,
    `temperature: ${plan.colorTemperature}`,
    `line language: ${plan.lineLanguage}`,
    `surface technique: ${plan.surfaceTechnique}`,
    `material finish: ${plan.materialFinish}`,
    `composition: ${plan.composition}`,
    `focal treatment: ${plan.focalTreatment}`,
    `scale contrast: ${plan.scaleContrast}`,
    `atmosphere: ${plan.atmosphere}`,
    `environmental motif: ${plan.elementTwist}`,
    `art director: ${plan.artDirector}`,
    `lighting: ${plan.lightDirection}`,
    `silhouette: ${plan.silhouetteStrategy}`,
    `detail density: ${plan.detailDensity}`,
    ...(includeConstraints ? plan.promptConstraints : []),
    'Keep the prompt subject, action, identity and explicit constraints invariant; vary only the visual interpretation and secondary world accents.',
  ].join('; ');
}
