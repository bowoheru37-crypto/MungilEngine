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
