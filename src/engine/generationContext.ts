import { countCodePoints, isPlainRecord, truncateCodePoints } from './runtime/core.ts';
import type {
  ArtStyle,
  BehavioralStyle,
  CameraPerspective,
  GenerationContext,
  SkillMovement,
} from './types.ts';

export const CAMERA_PERSPECTIVES = [
  'side_scrolling',
  'top_down',
  'isometric',
  'first_person',
  'third_person',
  'portrait_bust',
  'orthographic_2_5d',
] as const satisfies readonly CameraPerspective[];

export const ART_STYLES = [
  'pixel_art',
  'retro_8bit',
  'anime_cel',
  'clay_pastel',
  'cyberpunk_neon',
  'dark_gothic',
  'flat_vector',
  'watercolor_hand',
  'isometric_tactical',
  'lowpoly_3d',
  'semi_realistic_pbr',
  'retro_raycast',
] as const satisfies readonly ArtStyle[];

export const SKILL_MOVEMENTS = [
  'idle_guard',
  'dash_slash',
  'aerial_leap',
  'arcane_cast',
  'stealth_roll',
  'heavy_slam',
  'ranged_volley',
] as const satisfies readonly SkillMovement[];

export const BEHAVIORAL_STYLES = [
  'heroic_guardian',
  'agile_trickster',
  'stoic_tank',
  'tactical_support',
  'feral_hunter',
  'mystic_sage',
] as const satisfies readonly BehavioralStyle[];

export const DIMENSION_MODES = ['2D', '2.5D', '3D'] as const;

const STRING_LIMITS: Record<string, number> = {
  DimensionMode: 16,
  CameraPerspective: 64,
  ArtStyle: 64,
  SkillMovement: 64,
  BehavioralStyle: 64,
  DressStyle: 120,
  HairStyle: 120,
  ColorMood: 120,
};

const ALLOWED_KEYS = new Set(Object.keys(STRING_LIMITS));

const isRecord = isPlainRecord;

function boundedString(value: unknown, fallback: string, maxLength: number): string {
  if (typeof value !== 'string') return fallback;
  const normalized = value.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return normalized ? truncateCodePoints(normalized, maxLength) : fallback;
}

function enumValue<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  const candidate = typeof value === 'string' ? value.trim() : '';
  return (allowed as readonly string[]).includes(candidate) ? candidate as T : fallback;
}

/** Normalize untrusted JSON into the canonical engine GenerationContext. */
export function sanitizeGenerationContext(value: unknown): GenerationContext {
  const source = isRecord(value) ? value : {};
  return {
    CameraPerspective: enumValue(source.CameraPerspective, CAMERA_PERSPECTIVES, 'side_scrolling'),
    ArtStyle: enumValue(source.ArtStyle, ART_STYLES, 'pixel_art'),
    SkillMovement: enumValue(source.SkillMovement, SKILL_MOVEMENTS, 'dash_slash'),
    BehavioralStyle: enumValue(source.BehavioralStyle, BEHAVIORAL_STYLES, 'heroic_guardian'),
    DressStyle: boundedString(source.DressStyle, 'traveler_cloak', 120),
    HairStyle: boundedString(source.HairStyle, 'windswept_short', 120),
    DimensionMode: enumValue(source.DimensionMode, DIMENSION_MODES, '2.5D'),
    ColorMood: boundedString(source.ColorMood, 'cinematic readable contrast', 120),
  };
}

/** Strict validation for external tool contracts; omitted fields retain engine defaults. */
export function validateGenerationContextInput(value: unknown): string | null {
  if (!isRecord(value)) return 'must be an object';
  for (const [key, candidate] of Object.entries(value)) {
    const limit = STRING_LIMITS[key];
    if (limit === undefined || !ALLOWED_KEYS.has(key)) return 'unknown property: ' + key;
    if (typeof candidate !== 'string') return key + ': expected string';
    if (/[\u0000-\u001f\u007f]/.test(candidate)) return key + ': contains control characters';
    if (countCodePoints(candidate) > limit) return key + ': string too long';
    if (key === 'CameraPerspective' && !(CAMERA_PERSPECTIVES as readonly string[]).includes(candidate)) return key + ': unsupported value';
    if (key === 'ArtStyle' && !(ART_STYLES as readonly string[]).includes(candidate)) return key + ': unsupported value';
    if (key === 'SkillMovement' && !(SKILL_MOVEMENTS as readonly string[]).includes(candidate)) return key + ': unsupported value';
    if (key === 'BehavioralStyle' && !(BEHAVIORAL_STYLES as readonly string[]).includes(candidate)) return key + ': unsupported value';
    if (key === 'DimensionMode' && !(DIMENSION_MODES as readonly string[]).includes(candidate)) return key + ': unsupported value';
  }
  return null;
}
