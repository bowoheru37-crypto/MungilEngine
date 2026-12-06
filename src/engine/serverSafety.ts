import type { GenerationContext } from './types';

export const MAX_GENERATION_PROMPT_CHARS = 4_000;
export const MAX_GENERATION_STORE_ENTRIES = 100;
export const MAX_IMAGE_SESSION_ENTRIES = 64;
export const MAX_MCP_HTTP_BODY_BYTES = 96 * 1024;
export const MAX_GENERATION_HTTP_BODY_BYTES = 16 * 1024;
export const MAX_GUIDE_HTTP_BODY_BYTES = 8 * 1024;
export const MAX_IMAGE_HTTP_BODY_BYTES = 8 * 1024;

/** Trim the oldest insertion-ordered entries before the caller inserts a new value. */
export function trimOldestEntriesBeforeInsert<K, V>(store: Map<K, V>, maxEntries: number): void {
  if (!Number.isSafeInteger(maxEntries) || maxEntries < 1) {
    throw new RangeError('maxEntries must be a positive safe integer.');
  }
  while (store.size >= maxEntries) {
    const oldest = store.keys().next();
    if (oldest.done) return;
    store.delete(oldest.value);
  }
}

/** Normalize untrusted text and enforce a code-point limit before prompt composition. */
export function boundedString(value: unknown, fallback: string, maxCodePoints: number): string {
  if (!Number.isSafeInteger(maxCodePoints) || maxCodePoints < 0) {
    throw new RangeError('maxCodePoints must be a non-negative safe integer.');
  }
  if (typeof value !== 'string') return fallback;
  const normalized = value.trim();
  if (!normalized) return fallback;
  return Array.from(normalized).slice(0, maxCodePoints).join('');
}

export type GenerationPromptValidation =
  | { ok: true; prompt: string }
  | { ok: false; status: 400 | 413; error: string };

/** Validate the public generation route's prompt boundary without truncating user input. */
export function validateGenerationPrompt(value: unknown): GenerationPromptValidation {
  if (typeof value !== 'string' || !value.trim()) {
    return { ok: false, status: 400, error: 'Prompt is required.' };
  }
  const prompt = value.trim();
  if (Array.from(prompt).length > MAX_GENERATION_PROMPT_CHARS) {
    return {
      ok: false,
      status: 413,
      error: `Prompt exceeds the ${MAX_GENERATION_PROMPT_CHARS}-character limit.`,
    };
  }
  return { ok: true, prompt };
}



const CAMERA_PERSPECTIVES = new Set<GenerationContext['CameraPerspective']>([
  'side_scrolling', 'top_down', 'isometric', 'first_person', 'third_person',
  'portrait_bust', 'orthographic_2_5d',
]);
const ART_STYLES = new Set<GenerationContext['ArtStyle']>([
  'pixel_art', 'retro_8bit', 'anime_cel', 'clay_pastel', 'cyberpunk_neon',
  'dark_gothic', 'flat_vector', 'watercolor_hand', 'isometric_tactical',
  'lowpoly_3d', 'semi_realistic_pbr', 'retro_raycast',
]);
const SKILL_MOVEMENTS = new Set<GenerationContext['SkillMovement']>([
  'idle_guard', 'dash_slash', 'aerial_leap', 'arcane_cast',
  'stealth_roll', 'heavy_slam', 'ranged_volley',
]);
const BEHAVIORAL_STYLES = new Set<GenerationContext['BehavioralStyle']>([
  'heroic_guardian', 'agile_trickster', 'stoic_tank',
  'tactical_support', 'feral_hunter', 'mystic_sage',
]);
const DIMENSION_MODES = new Set<GenerationContext['DimensionMode']>(['2D', '2.5D', '3D']);

/** Validate untrusted generation context without allowing arbitrary values into engine systems. */
export function sanitizeGenerationContext(value: unknown): Partial<GenerationContext> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const input = value as Record<string, unknown>;
  const output: Partial<GenerationContext> = {};

  if (typeof input.CameraPerspective === 'string' && CAMERA_PERSPECTIVES.has(input.CameraPerspective as GenerationContext['CameraPerspective'])) {
    output.CameraPerspective = input.CameraPerspective as GenerationContext['CameraPerspective'];
  }
  if (typeof input.ArtStyle === 'string' && ART_STYLES.has(input.ArtStyle as GenerationContext['ArtStyle'])) {
    output.ArtStyle = input.ArtStyle as GenerationContext['ArtStyle'];
  }
  if (typeof input.SkillMovement === 'string' && SKILL_MOVEMENTS.has(input.SkillMovement as GenerationContext['SkillMovement'])) {
    output.SkillMovement = input.SkillMovement as GenerationContext['SkillMovement'];
  }
  if (typeof input.BehavioralStyle === 'string' && BEHAVIORAL_STYLES.has(input.BehavioralStyle as GenerationContext['BehavioralStyle'])) {
    output.BehavioralStyle = input.BehavioralStyle as GenerationContext['BehavioralStyle'];
  }
  if (typeof input.DimensionMode === 'string' && DIMENSION_MODES.has(input.DimensionMode as GenerationContext['DimensionMode'])) {
    output.DimensionMode = input.DimensionMode as GenerationContext['DimensionMode'];
  }

  const dressStyle = boundedString(input.DressStyle, '', 128);
  const hairStyle = boundedString(input.HairStyle, '', 128);
  const colorMood = boundedString(input.ColorMood, '', 128);
  if (dressStyle) output.DressStyle = dressStyle;
  if (hairStyle) output.HairStyle = hairStyle;
  if (colorMood) output.ColorMood = colorMood;

  return output;
}

export const MAX_GENERATION_IN_FLIGHT = 2;
export const MAX_GUIDE_IN_FLIGHT = 4;
export const MAX_IMAGE_IN_FLIGHT = 4;
export const MAX_MCP_IN_FLIGHT = 8;

/**
 * Process-local concurrency gate. Every successful acquire must be released.
 * Release is idempotent so response finish/close races cannot underflow the count.
 */
export function createInFlightGate(maxInFlight: number): {
  tryAcquire: () => (() => void) | null;
  activeCount: () => number;
} {
  if (!Number.isSafeInteger(maxInFlight) || maxInFlight < 1) {
    throw new RangeError('maxInFlight must be a positive safe integer.');
  }
  let active = 0;
  return {
    tryAcquire: () => {
      if (active >= maxInFlight) return null;
      active += 1;
      let released = false;
      return () => {
        if (released) return;
        released = true;
        active = Math.max(0, active - 1);
      };
    },
    activeCount: () => active,
  };
}


export const IMAGE_FORGE_EDIT_OPS = [
  'palette_swap',
  'recolor_tint',
  'outline_boost',
  'pixelate_crisp',
  'brightness_contrast',
  'flip_x',
  'invert',
] as const;

export type ImageForgeEditOperation = (typeof IMAGE_FORGE_EDIT_OPS)[number];

/** Validate untrusted image edit operations before they reach the pixel-processing engine. */
export function isImageForgeEditOperation(value: unknown): value is ImageForgeEditOperation {
  return typeof value === 'string' && (IMAGE_FORGE_EDIT_OPS as readonly string[]).includes(value);
}

/** Accept only short RGB/RRGGBB hex colors; reject malformed values instead of coercing them. */
export function isValidImageTintHex(value: unknown): value is string {
  return typeof value === 'string' && /^#?(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value);
}

/** Shared finite range for image edit intensity; the engine applies operation-specific clamping. */
export function isValidImageEditAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 3;
}


/**
 * Release a concurrency slot exactly once when an HTTP response completes or
 * its connection closes early. Both events can occur for one response.
 */
export function releaseOnResponseLifecycle(
  response: { once: (event: 'finish' | 'close', listener: () => void) => unknown },
  release: () => void,
): void {
  let released = false;
  const releaseOnce = () => {
    if (released) return;
    released = true;
    release();
  };
  response.once('finish', releaseOnce);
  response.once('close', releaseOnce);
}
