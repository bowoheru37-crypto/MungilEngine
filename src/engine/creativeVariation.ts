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
}

export interface CreativeVariationPlan {
  schemaVersion: 1;
  promptFingerprint: string;
  seed: number;
  variationIndex: number;
  styleId: ArtStyleId;
  styleLabel: string;
  camera: ArtCameraPreset;
  palette: ArtPaletteDirection;
  lineLanguage: ArtLineLanguage;
  surfaceTechnique: ArtSurfaceTechnique;
  composition: ArtComposition;
  artDirector: ArtDirectorVoice;
  lightDirection: 'front-soft' | 'side-key' | 'back-rim' | 'top-diffuse' | 'underlight' | 'environment-wrap';
  silhouetteStrategy: 'mass-contrast' | 'graphic-shape' | 'anatomical-flow' | 'architectural-rhythm' | 'layered-overlap' | 'negative-space';
  detailDensity: 'sparse-focal' | 'balanced' | 'ornamental' | 'micro-dense';
  paletteReference: readonly string[];
  promptConstraints: string[];
  direction: string;
}

const STYLE_IDS: readonly ArtStyleId[] = ['pixel', 'retro', 'anime', 'clay', 'cyberpunk', 'dark', 'flat', 'vector', 'watercolor', 'isometric', 'raycast', 'realistis'];
const CAMERAS: readonly ArtCameraPreset[] = ['portrait', 'full-body', 'three-quarter', 'isometric', 'orthographic', 'wide-cinematic', 'macro-detail'];
const PALETTES: readonly ArtPaletteDirection[] = ['warm-analogous', 'cool-analogous', 'complementary', 'earth-muted', 'high-key-pastel', 'low-key-dramatic', 'limited-accent', 'naturalistic'];
const LINES: readonly ArtLineLanguage[] = ['clean-contour', 'variable-ink', 'painterly-lost-edge', 'technical-precision', 'expressive-gesture', 'silhouette-first', 'soft-edge'];
const SURFACES: readonly ArtSurfaceTechnique[] = ['cel-ramp', 'layered-wash', 'dry-brush', 'crosshatch', 'soft-airbrush', 'faceted-shading', 'micro-detail', 'flat-cutout'];
const COMPOSITIONS: readonly ArtComposition[] = ['rule-of-thirds', 'central-iconic', 'diagonal-action', 's-curve', 'frame-within-frame', 'negative-space', 'golden-ratio'];
const DIRECTORS: readonly ArtDirectorVoice[] = ['form-and-gesture', 'atelier-painter', 'cinematic-worldbuilder', 'graphic-designer', 'material-sculptor', 'architectural-draughtsperson'];
const LIGHTS = ['front-soft', 'side-key', 'back-rim', 'top-diffuse', 'underlight', 'environment-wrap'] as const;
const SILHOUETTES = ['mass-contrast', 'graphic-shape', 'anatomical-flow', 'architectural-rhythm', 'layered-overlap', 'negative-space'] as const;
const DETAILS = ['sparse-focal', 'balanced', 'ornamental', 'micro-dense'] as const;

/**
 * Stable 64-bit non-cryptographic fingerprint. This is for reproducible plan
 * identity, not authentication, content integrity or security decisions.
 * Two independently seeded FNV-1a lanes avoid the 32-bit collision ceiling
 * without relying on locale-sensitive transforms or platform crypto APIs.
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

function pick<T>(values: readonly T[], base: number, variation: number, stride: number): T {
  return values[(base + (variation % values.length) * stride) % values.length]!;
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

function extractConstraints(prompt: string): string[] {
  const constraints: string[] = [];
  const colorMatch = findPositiveRegexMatch(
    prompt,
    /\b(red|blue|green|yellow|purple|pink|orange|black|white|brown|gold|silver|merah muda|merah|biru|hijau|kuning|ungu|hitam|putih|cokelat|emas|perak)\b/i,
  );
  if (colorMatch) constraints.push(`Preserve requested color: ${colorMatch[0]}.`);
  const exclusionRe = /\b(no text|without text|no logo|without logo|no background|transparent background|tanpa teks|tanpa logo|tanpa latar)\b/gi;
  const seenExclusions = new Set<string>();
  let excl: RegExpExecArray | null;
  while ((excl = exclusionRe.exec(prompt)) !== null) {
    const key = excl[0].toLowerCase();
    if (!seenExclusions.has(key)) {
      seenExclusions.add(key);
      constraints.push(`Honor explicit exclusion: ${excl[0]}.`);
    }
    if (seenExclusions.size >= 6) break;
  }
  if (/\b(front view|side view|profile view|top view|bird.?s eye|low angle|high angle|tampak depan|tampak samping)\b/i.test(prompt)) constraints.push('Preserve the requested view or camera angle.');
  if (/\b(full.?body|head.?to.?toe|close.?up|portrait|bust)\b/i.test(prompt)) constraints.push('Preserve the requested framing and subject coverage.');
  return constraints;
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
  if (input.styleId !== undefined && !STYLE_IDS.includes(input.styleId)) throw new RangeError('CREATIVE_STYLE_ID_UNSUPPORTED');
  if (input.camera !== undefined && !CAMERAS.includes(input.camera)) throw new RangeError('CREATIVE_CAMERA_UNSUPPORTED');
  if (input.palette !== undefined && !PALETTES.includes(input.palette)) throw new RangeError('CREATIVE_PALETTE_UNSUPPORTED');
  if (input.lineLanguage !== undefined && !LINES.includes(input.lineLanguage)) throw new RangeError('CREATIVE_LINE_LANGUAGE_UNSUPPORTED');
  if (input.surfaceTechnique !== undefined && !SURFACES.includes(input.surfaceTechnique)) throw new RangeError('CREATIVE_SURFACE_TECHNIQUE_UNSUPPORTED');
  if (input.composition !== undefined && !COMPOSITIONS.includes(input.composition)) throw new RangeError('CREATIVE_COMPOSITION_UNSUPPORTED');
  const lockedStyle = input.styleId ?? explicitStyle(prompt);
  const styleId = lockedStyle ?? pick(STYLE_IDS, base % STYLE_IDS.length, variation, 1);
  const requestedCamera: ArtCameraPreset | undefined = /\b(isometric)\b/i.test(prompt) ? 'isometric' : /\b(orthographic|front view|side view|profile view)\b/i.test(prompt) ? 'orthographic' : /\b(macro|close.?up|detail shot)\b/i.test(prompt) ? 'macro-detail' : /\b(full.?body|head.?to.?toe)\b/i.test(prompt) ? 'full-body' : /\b(portrait|bust|headshot)\b/i.test(prompt) ? 'portrait' : undefined;
  const camera = input.camera ?? requestedCamera ?? pick(CAMERAS, (base >>> 3) % CAMERAS.length, variation, 1);
  const palette = input.palette ?? pick(PALETTES, (base >>> 7) % PALETTES.length, variation, 1);
  const lineLanguage = input.lineLanguage ?? pick(LINES, (base >>> 11) % LINES.length, variation, 1);
  const surfaceTechnique = input.surfaceTechnique ?? pick(SURFACES, (base >>> 15) % SURFACES.length, variation, 1);
  const composition = input.composition ?? pick(COMPOSITIONS, (base >>> 19) % COMPOSITIONS.length, variation, 1);
  const artDirector = pick(DIRECTORS, (base >>> 5) % DIRECTORS.length, variation, 1);
  const lightDirection = pick(LIGHTS, (base >>> 9) % LIGHTS.length, variation, 1);
  const silhouetteStrategy = pick(SILHOUETTES, (base >>> 13) % SILHOUETTES.length, variation, 1);
  const detailDensity = pick(DETAILS, (base >>> 17) % DETAILS.length, variation, 1);
  const style = ART_STYLES[styleId];
  const promptConstraints = extractConstraints(prompt);
  const direction = [
    `Art direction: ${style.label}`,
    `camera: ${camera}`,
    `palette: ${palette}`,
    `line language: ${lineLanguage}`,
    `surface technique: ${surfaceTechnique}`,
    `composition: ${composition}`,
    `art director: ${artDirector}`,
    `lighting: ${lightDirection}`,
    `silhouette: ${silhouetteStrategy}`,
    `detail density: ${detailDensity}`,
    ...promptConstraints,
    'Keep the prompt subject, action, identity and explicit constraints invariant; vary only the visual interpretation.',
  ].join('; ');
  return {
    schemaVersion: 1,
    promptFingerprint: fingerprint64(normalizedPrompt),
    seed: input.seed >>> 0,
    variationIndex: variation,
    styleId,
    styleLabel: style.label,
    camera,
    palette,
    lineLanguage,
    surfaceTechnique,
    composition,
    artDirector,
    lightDirection,
    silhouetteStrategy,
    detailDensity,
    paletteReference: style.palette,
    promptConstraints,
    direction,
  };
}
