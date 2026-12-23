import {
  isPromptClauseNegatedAt,
  type ConceptAnalysis,
  type ConceptIntent,
} from './conceptIntelligence.ts';
import { escapeRegExp as baseEscapeRegExp, uniqueItems as unique } from './runtime/core.ts';
import {
  validateEngineGenerationRequest,
  type EngineGenerationModule,
  type EngineGenerationRequest,
  type EngineGenerationTarget,
  type EngineGenerationValidation,
} from './generationContracts';
import type { GameSpecV2 } from './gameSpecV2';
import type { HumanoidGenerationOptions, HumanoidArtStyle, HumanoidBodyType, HumanoidQualityTier } from './humanoidGenerator';
import type { ArtStyle, BehavioralStyle, GenerationContext, SkillMovement } from './types';

export interface ConceptGenerationDraft {
  schemaVersion: '1.0';
  sourceChecksum: string;
  sourcePrompt: string;
  sourceTruncated: boolean;
  intent: ConceptIntent;
  generationContext: Partial<GenerationContext>;
  humanoidOptions: Partial<Pick<HumanoidGenerationOptions, 'artStyle' | 'bodyType' | 'qualityTier'>>;
  gameSpecHints: {
    genres: string[];
    mechanics: string[];
    visualStyles: string[];
    platforms: string[];
    dimensions: string[];
    offlineRequired: boolean | null;
    targetFps: number | null;
  };
  missingInformation: string[];
  ambiguities: string[];
  conflicts: string[];
  warnings: string[];
}

export interface ConceptAssetRequestHints {
  sourceChecksum: string;
  sourcePrompt: string;
  sourceTruncated: boolean;
  intent: ConceptIntent;
  platforms: string[];
  dimensions: string[];
  visualStyles: string[];
  genres: string[];
  mechanics: string[];
  offlineRequired: boolean | null;
  targetFps: number | null;
}

const GENERATION_ART_STYLES: Record<string, ArtStyle> = {
  pixel_art: 'pixel_art',
  retro: 'retro_8bit',
  anime: 'anime_cel',
  clay: 'clay_pastel',
  low_poly: 'lowpoly_3d',
  realistic: 'semi_realistic_pbr',
  watercolor: 'watercolor_hand',
  gothic: 'dark_gothic',
  cyberpunk: 'cyberpunk_neon',
  isometric: 'isometric_tactical',
  raycast: 'retro_raycast',
  flat_vector: 'flat_vector',
};

const HUMANOID_ART_STYLES: Record<string, HumanoidArtStyle> = {
  anime: 'anime',
  low_poly: 'lowpoly',
  realistic: 'realistic',
  cyberpunk: 'cyberpunk',
  stylized: 'stylized',
};

const BODY_TYPE_HINTS: Array<{ value: HumanoidBodyType; terms: string[] }> = [
  { value: 'athletic', terms: ['athletic', 'atletis'] },
  { value: 'slender', terms: ['slender', 'slim', 'langsing', 'ramping'] },
  { value: 'broad', terms: ['broad', 'broad-shouldered', 'bahu lebar'] },
  { value: 'heavy', terms: ['heavy', 'brute', 'bulky', 'berotot besar'] },
  { value: 'chibi', terms: ['chibi', 'mungil', 'super deformed'] },
];

const QUALITY_TIER_HINTS: Array<{ value: HumanoidQualityTier; terms: string[] }> = [
  { value: 'mobile', terms: ['mobile quality', 'mobile tier', 'mobile-optimized', 'mobile optimized'] },
  { value: 'hero', terms: ['hero quality', 'hero tier', 'hero-grade'] },
  { value: 'cinematic', terms: ['cinematic quality', 'cinematic tier', 'cinematic-grade'] },
];

const SKILL_HINTS: Array<{ value: SkillMovement; terms: string[] }> = [
  { value: 'dash_slash', terms: ['dash', 'dash slash', 'slash attack'] },
  { value: 'aerial_leap', terms: ['jump', 'double jump', 'leap', 'lompat'] },
  { value: 'arcane_cast', terms: ['spell', 'magic', 'arcane', 'cast'] },
  { value: 'stealth_roll', terms: ['stealth', 'sneak', 'menyelinap'] },
  { value: 'heavy_slam', terms: ['heavy slam', 'ground slam', 'slam attack'] },
  { value: 'ranged_volley', terms: ['ranged', 'bow', 'arrow', 'volley'] },
  { value: 'idle_guard', terms: ['guard', 'block', 'parry'] },
];

const BEHAVIOR_HINTS: Array<{ value: BehavioralStyle; terms: string[] }> = [
  { value: 'heroic_guardian', terms: ['guardian', 'penjaga'] },
  { value: 'agile_trickster', terms: ['trickster', 'licik'] },
  { value: 'stoic_tank', terms: ['tank', 'brute'] },
  { value: 'tactical_support', terms: ['support', 'pendukung'] },
  { value: 'feral_hunter', terms: ['hunter', 'pemburu'] },
  { value: 'mystic_sage', terms: ['sage', 'mystic', 'penyihir'] },
];

const DRESS_TERMS = new Set([
  'armor', 'armored', 'zirah', 'berzirah', 'jubah', 'berjubah', 'cape', 'cloak',
  'robe', 'kostum', 'outfit', 'pakaian', 'perisai', 'tombak', 'busur', 'tongkat',
  'lentera', 'lantern',
]);
const HAIR_TERMS = new Set([
  'ponytail', 'kuncir', 'bob', 'bob cut', 'curly', 'spiky', 'wavy', 'waves',
  'braid', 'braids', 'kepang',
]);
const COLOR_TERMS = [
  'crimson', 'red', 'merah', 'blue', 'biru', 'gold', 'golden', 'emas',
  'silver', 'perak', 'purple', 'ungu', 'green', 'hijau', 'black', 'hitam',
  'white', 'putih', 'orange', 'oranye',
];

function escapeRegExp(value: string): string {
  return baseEscapeRegExp(value).replace(/\s+/g, '\\s+');
}

function containsTerm(prompt: string, term: string): boolean {
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(term)}($|[^\\p{L}\\p{N}])`, 'iu').test(prompt);
}

function containsPositiveTerm(prompt: string, term: string): boolean {
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(term)}(?![\\p{L}\\p{N}])`, 'giu');
  let match: RegExpExecArray | null;
  while ((match = re.exec(prompt)) !== null) {
    if (!isPromptClauseNegatedAt(prompt, match.index)) return true;
    if (re.lastIndex === match.index) re.lastIndex += 1;
  }
  return false;
}

function matchValues<T extends string>(
  prompt: string,
  entries: Array<{ value: T; terms: string[] }>
): T[] {
  return unique(entries.filter((entry) => entry.terms.some((term) => containsTerm(prompt, term))).map((entry) => entry.value));
}

function matchedSignalTerms(analysis: ConceptAnalysis, signalId: string): string[] {
  const signal = analysis.signals.character.find((item) => item.id === signalId);
  return signal?.matchedTerms ?? [];
}

function oneOrWarn<T>(
  matches: T[],
  warning: string,
  warnings: string[]
): T | undefined {
  const values = unique(matches);
  if (values.length > 1) {
    warnings.push(warning);
    return undefined;
  }
  return values[0];
}

function buildGenerationContextHints(analysis: ConceptAnalysis, warnings: string[]): Partial<GenerationContext> {
  const hints: Partial<GenerationContext> = {};
  const dimensions = unique(analysis.constraints.dimensions);
  const dimension = dimensions[0];
  if (dimensions.length === 1 && (dimension === '2D' || dimension === '2.5D' || dimension === '3D')) {
    hints.DimensionMode = dimension;
  } else if (dimensions.length > 1) {
    warnings.push('Dimension hints conflict; the existing GenerationContext dimension was preserved.');
  }

  const styleIds = unique(analysis.signals.visualStyle.map((signal) => signal.id));
  const mappedStyles = styleIds.flatMap((id) => GENERATION_ART_STYLES[id] ? [GENERATION_ART_STYLES[id]] : []);
  const artStyle = oneOrWarn(mappedStyles, 'Multiple visual styles were detected; the existing art style was preserved.', warnings);
  if (artStyle) hints.ArtStyle = artStyle;

  const skill = oneOrWarn(
    matchValues(analysis.normalizedPrompt, SKILL_HINTS),
    'Multiple movement skills were detected; the existing skill was preserved.',
    warnings
  );
  if (skill) hints.SkillMovement = skill;

  const behavior = oneOrWarn(
    matchValues(analysis.normalizedPrompt, BEHAVIOR_HINTS),
    'Multiple behavioral archetypes were detected; the existing behavior was preserved.',
    warnings
  );
  if (behavior) hints.BehavioralStyle = behavior;

  const equipmentTerms = matchedSignalTerms(analysis, 'equipment');
  const dress = unique(equipmentTerms.filter((term) => DRESS_TERMS.has(term)));
  const hair = unique(equipmentTerms.filter((term) => HAIR_TERMS.has(term)));
  if (dress.length > 0) hints.DressStyle = dress.join(', ');
  if (hair.length > 0) hints.HairStyle = hair.join(', ');

  const colors = COLOR_TERMS.filter((term) => containsPositiveTerm(analysis.normalizedPrompt, term));
  if (colors.length > 0) hints.ColorMood = unique(colors).join(', ');
  return hints;
}

function buildHumanoidHints(analysis: ConceptAnalysis, warnings: string[]): ConceptGenerationDraft['humanoidOptions'] {
  const styleIds = unique(analysis.signals.visualStyle.map((signal) => signal.id));
  const specificStyleIds = styleIds.filter((id) => id !== 'stylized');
  let styleId: string | undefined;
  if (specificStyleIds.length === 1) styleId = specificStyleIds[0];
  else if (specificStyleIds.length > 1) warnings.push('Multiple specific art styles were detected; the humanoid art style was left unchanged.');
  else if (styleIds.includes('stylized')) styleId = 'stylized';

  const humanoidOptions: ConceptGenerationDraft['humanoidOptions'] = {};
  if (styleId && HUMANOID_ART_STYLES[styleId]) humanoidOptions.artStyle = HUMANOID_ART_STYLES[styleId];

  const bodyType = oneOrWarn(
    matchValues(analysis.normalizedPrompt, BODY_TYPE_HINTS),
    'Multiple body-proportion hints were detected; the humanoid body type was left unchanged.',
    warnings
  );
  if (bodyType) humanoidOptions.bodyType = bodyType;

  const qualityTier = oneOrWarn(
    matchValues(analysis.normalizedPrompt, QUALITY_TIER_HINTS),
    'Multiple quality-tier hints were detected; the humanoid quality tier was left unchanged.',
    warnings
  );
  if (qualityTier) humanoidOptions.qualityTier = qualityTier;
  return humanoidOptions;
}

export function buildConceptGenerationDraft(analysis: ConceptAnalysis): ConceptGenerationDraft {
  const warnings: string[] = [];
  if (analysis.sourceTruncated) {
    warnings.push('The source prompt exceeded the analysis limit and was truncated; review the original before generation.');
  }
  const generationContext = buildGenerationContextHints(analysis, warnings);
  const humanoidOptions = buildHumanoidHints(analysis, warnings);
  return {
    schemaVersion: '1.0',
    sourceChecksum: analysis.checksum,
    sourcePrompt: analysis.sourcePrompt,
    sourceTruncated: analysis.sourceTruncated,
    intent: analysis.intent,
    generationContext,
    humanoidOptions,
    gameSpecHints: {
      genres: analysis.signals.genre.map((signal) => signal.label),
      mechanics: analysis.signals.mechanics.map((signal) => signal.label),
      visualStyles: analysis.signals.visualStyle.map((signal) => signal.label),
      platforms: [...analysis.constraints.platforms],
      dimensions: [...analysis.constraints.dimensions],
      offlineRequired: analysis.constraints.offlineRequired,
      targetFps: analysis.constraints.targetFps,
    },
    missingInformation: [...analysis.missingInformation],
    ambiguities: [...analysis.ambiguities],
    conflicts: [...analysis.conflicts],
    warnings: unique(warnings),
  };
}

export function applyConceptDraftToGenerationContext(
  current: GenerationContext,
  draft: ConceptGenerationDraft
): GenerationContext {
  return { ...current, ...draft.generationContext };
}

export function toHumanoidGenerationOptions(
  draft: ConceptGenerationDraft,
  seed?: number
): HumanoidGenerationOptions {
  return {
    prompt: draft.sourcePrompt,
    ...(seed === undefined ? {} : { seed }),
    ...draft.humanoidOptions,
  };
}

export function toConceptAssetRequestHints(draft: ConceptGenerationDraft): ConceptAssetRequestHints {
  return {
    sourceChecksum: draft.sourceChecksum,
    sourcePrompt: draft.sourcePrompt,
    sourceTruncated: draft.sourceTruncated,
    intent: draft.intent,
    platforms: [...draft.gameSpecHints.platforms],
    dimensions: [...draft.gameSpecHints.dimensions],
    visualStyles: [...draft.gameSpecHints.visualStyles],
    genres: [...draft.gameSpecHints.genres],
    mechanics: [...draft.gameSpecHints.mechanics],
    offlineRequired: draft.gameSpecHints.offlineRequired,
    targetFps: draft.gameSpecHints.targetFps,
  };
}

export function attachConceptDraftToGameSpec(spec: GameSpecV2, draft: ConceptGenerationDraft): GameSpecV2 {
  return {
    ...spec,
    customDimensions: {
      ...spec.customDimensions,
      mungilConceptDraft: draft,
    },
  };
}

/**
 * Projects the existing P9 concept draft into the canonical generation boundary.
 * Targets and execution modules are explicit caller choices; prompt text cannot enable them.
 */
export function toEngineGenerationRequest(
  draft: ConceptGenerationDraft,
  seed: number,
  targets: EngineGenerationTarget[],
  modules: EngineGenerationModule[] = []
): EngineGenerationValidation {
  const checksumId = draft.sourceChecksum.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || '00000000';
  const request: EngineGenerationRequest = {
    schemaVersion: '1.0.0',
    requestId: `gen_${checksumId}`,
    seed,
    sourcePrompt: draft.sourcePrompt,
    sourceChecksum: draft.sourceChecksum,
    sourceTruncated: draft.sourceTruncated,
    intent: draft.intent,
    targets: [...targets],
    modules: [...modules],
    hints: {
      genres: [...draft.gameSpecHints.genres],
      mechanics: [...draft.gameSpecHints.mechanics],
      visualStyles: [...draft.gameSpecHints.visualStyles],
    },
    constraints: {
      platforms: [...draft.gameSpecHints.platforms],
      dimensions: draft.gameSpecHints.dimensions.filter((value): value is '2D' | '2.5D' | '3D' =>
        value === '2D' || value === '2.5D' || value === '3D'
      ),
      offlineRequired: draft.gameSpecHints.offlineRequired,
      targetFps: draft.gameSpecHints.targetFps,
    },
  };
  return validateEngineGenerationRequest(request);
}
