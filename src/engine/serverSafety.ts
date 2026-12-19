import { timingSafeEqual } from 'node:crypto';
import { clampFinite, isPlainRecord } from './runtime/core.ts';

export const MAX_GENERATION_PROMPT_CHARS = 4_000;
export const MAX_GUIDE_QUESTION_CHARS = 1_500;
export const MAX_GENERATION_STORE_ENTRIES = 100;
export const MAX_IMAGE_SESSION_ENTRIES = 64;
export const MAX_MCP_HTTP_BODY_BYTES = 96 * 1024;
export const MAX_GENERATION_HTTP_BODY_BYTES = 16 * 1024;
export const MAX_GUIDE_HTTP_BODY_BYTES = 8 * 1024;
export const MAX_IMAGE_HTTP_BODY_BYTES = 8 * 1024;
export const MAX_RATE_LIMIT_CLIENTS = 2_048;
export const MAX_AI_CONCURRENCY = 8;
export const AI_REQUEST_TIMEOUT_MS = 12_000;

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
        active -= 1;
      };
    },
    activeCount: () => active,
  };
}

export const ALLOWED_IMAGE_EDIT_OPS = [
  'palette_swap',
  'recolor_tint',
  'outline_boost',
  'pixelate_crisp',
  'brightness_contrast',
  'flip_x',
  'invert',
] as const;

export type AllowedImageEditOp = (typeof ALLOWED_IMAGE_EDIT_OPS)[number];
const ALLOWED_IMAGE_EDIT_OP_SET = new Set<string>(ALLOWED_IMAGE_EDIT_OPS);

/** Strip ASCII C0/DEL control characters except newline/tab where permitted. */
export function stripControlChars(value: string, preserveNewlines = false): string {
  if (preserveNewlines) {
    return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ');
  }
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ');
}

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
  const normalized = stripControlChars(value).trim();
  if (!normalized) return fallback;
  return Array.from(normalized).slice(0, maxCodePoints).join('');
}

export const isPlainJsonObject = isPlainRecord;

export type GenerationPromptValidation =
  | { ok: true; prompt: string }
  | { ok: false; status: 400 | 413; error: string };

/** Validate the public generation route's prompt boundary without truncating user input. */
export function validateGenerationPrompt(value: unknown): GenerationPromptValidation {
  if (typeof value !== 'string' || !value.trim()) {
    return { ok: false, status: 400, error: 'Prompt is required.' };
  }
  const prompt = stripControlChars(value, true).trim();
  if (!prompt) {
    return { ok: false, status: 400, error: 'Prompt is required.' };
  }
  if (Array.from(prompt).length > MAX_GENERATION_PROMPT_CHARS) {
    return {
      ok: false,
      status: 413,
      error: `Prompt exceeds the ${MAX_GENERATION_PROMPT_CHARS}-character limit.`,
    };
  }
  return { ok: true, prompt };
}

export type GuideQuestionValidation =
  | { ok: true; question: string }
  | { ok: false; status: 400 | 413; error: string };

export function validateGuideQuestion(value: unknown): GuideQuestionValidation {
  if (typeof value !== 'string' || !value.trim()) {
    return { ok: false, status: 400, error: 'Question is required.' };
  }
  const question = stripControlChars(value).trim();
  if (!question) {
    return { ok: false, status: 400, error: 'Question is required.' };
  }
  if (Array.from(question).length > MAX_GUIDE_QUESTION_CHARS) {
    return {
      ok: false,
      status: 413,
      error: `Question exceeds the ${MAX_GUIDE_QUESTION_CHARS}-character limit.`,
    };
  }
  return { ok: true, question };
}

export function validateGenerationId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return /^gen_[a-z0-9_]{4,48}$/.test(trimmed) ? trimmed : null;
}

export function validateImageEditOp(value: unknown): AllowedImageEditOp | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return ALLOWED_IMAGE_EDIT_OP_SET.has(normalized) ? (normalized as AllowedImageEditOp) : null;
}

export function sanitizeHexColor(value: unknown, fallback = '#38bdf8'): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`.toLowerCase();
  }
  return fallback;
}

export function normalizeFiniteSeed(value: unknown, fallback = 2026): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return (Math.floor(value) >>> 0);
}

export const clampFiniteNumber = clampFinite;

export interface RateLimitCheckResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAfterSec: number;
  retryAfterSec: number;
}

interface RateLimitBucket {
  timestamps: number[];
  lastSeenMs: number;
}

/**
 * Bounded per-client sliding-window rate limiter.
 * Prevents network flood DoS while bounding client map cardinality against IP-spoof memory bloat.
 */
export class SlidingWindowRateLimiter {
  readonly windowMs: number;
  readonly maxRequests: number;
  readonly maxTrackedClients: number;
  private readonly buckets = new Map<string, RateLimitBucket>();

  constructor(options: { windowMs: number; maxRequests: number; maxTrackedClients?: number }) {
    if (!Number.isFinite(options.windowMs) || options.windowMs < 100) {
      throw new RangeError('windowMs must be >= 100ms.');
    }
    if (!Number.isSafeInteger(options.maxRequests) || options.maxRequests < 1) {
      throw new RangeError('maxRequests must be a positive safe integer.');
    }
    const cap = options.maxTrackedClients ?? MAX_RATE_LIMIT_CLIENTS;
    if (!Number.isSafeInteger(cap) || cap < 8) {
      throw new RangeError('maxTrackedClients must be >= 8.');
    }
    this.windowMs = Math.floor(options.windowMs);
    this.maxRequests = options.maxRequests;
    this.maxTrackedClients = cap;
  }

  get trackedClients(): number {
    return this.buckets.size;
  }

  check(rawKey: string, nowMs = Date.now()): RateLimitCheckResult {
    const key = (typeof rawKey === 'string' && rawKey.trim() ? rawKey.trim() : 'unknown').slice(0, 128);
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    const cutoff = now - this.windowMs;

    let bucket = this.buckets.get(key);
    if (!bucket) {
      // Prune expired entries. Never evict an active client's window just to admit
      // a new key: otherwise a unique-IP flood could continuously reset old budgets.
      if (this.buckets.size >= this.maxTrackedClients) {
        for (const [k, b] of this.buckets) {
          if (now - b.lastSeenMs >= this.windowMs) {
            this.buckets.delete(k);
          }
        }
        if (this.buckets.size >= this.maxTrackedClients) {
          let earliestExpiryMs = now + this.windowMs;
          for (const activeBucket of this.buckets.values()) {
            earliestExpiryMs = Math.min(earliestExpiryMs, activeBucket.lastSeenMs + this.windowMs);
          }
          const retryAfterSec = Math.max(1, Math.ceil((earliestExpiryMs - now) / 1000));
          return {
            allowed: false,
            limit: this.maxRequests,
            remaining: 0,
            resetAfterSec: retryAfterSec,
            retryAfterSec,
          };
        }
      }
      bucket = { timestamps: [], lastSeenMs: now };
    }

    // Evict timestamps outside sliding window
    let firstValidIdx = 0;
    while (firstValidIdx < bucket.timestamps.length && bucket.timestamps[firstValidIdx]! <= cutoff) {
      firstValidIdx += 1;
    }
    if (firstValidIdx > 0) {
      bucket.timestamps.splice(0, firstValidIdx);
    }

    if (bucket.timestamps.length >= this.maxRequests) {
      const oldestTs = bucket.timestamps[0] ?? now;
      const waitMs = Math.max(1000, this.windowMs - (now - oldestTs));
      const retryAfterSec = Math.ceil(waitMs / 1000);
      return {
        allowed: false,
        limit: this.maxRequests,
        remaining: 0,
        resetAfterSec: retryAfterSec,
        retryAfterSec,
      };
    }

    bucket.timestamps.push(now);
    bucket.lastSeenMs = now;
    // Refresh insertion order only after a request is admitted.
    if (this.buckets.has(key)) this.buckets.delete(key);
    this.buckets.set(key, bucket);
    const remaining = Math.max(0, this.maxRequests - bucket.timestamps.length);
    const oldestTs = bucket.timestamps[0] ?? now;
    const resetAfterSec = Math.max(1, Math.ceil((this.windowMs - (now - oldestTs)) / 1000));
    return {
      allowed: true,
      limit: this.maxRequests,
      remaining,
      resetAfterSec,
      retryAfterSec: 0,
    };
  }

  decrement(rawKey: string): void {
    const key = (typeof rawKey === 'string' && rawKey.trim() ? rawKey.trim() : 'unknown').slice(0, 128);
    const bucket = this.buckets.get(key);
    if (!bucket || bucket.timestamps.length === 0) return;
    bucket.timestamps.pop();
    if (bucket.timestamps.length === 0) this.buckets.delete(key);
  }

  resetKey(rawKey: string): void {
    const key = (typeof rawKey === 'string' && rawKey.trim() ? rawKey.trim() : 'unknown').slice(0, 128);
    this.buckets.delete(key);
  }

  clear(): void {
    this.buckets.clear();
  }
}

export function extractBearerToken(authorizationHeader: unknown, maxBytes = 8192): string | null {
  if (typeof authorizationHeader !== 'string') return null;
  const trimmed = authorizationHeader.trim();
  const match = /^Bearer\s+([^\s]+)$/i.exec(trimmed);
  if (!match) return null;
  const token = match[1]!;
  if (token.length === 0 || Buffer.byteLength(token, 'utf8') > maxBytes) return null;
  return token;
}

/**
 * Production API routes must fail closed unless a strong server-only gateway token is configured.
 * Only explicit local development/test environments may use zero-config access.
 */
export function isProductionApiTokenConfigured(expectedToken: string | undefined, nodeEnv: string | undefined): boolean {
  if (nodeEnv === 'development' || nodeEnv === 'test') return true;
  if (typeof expectedToken !== 'string') return false;
  const token = expectedToken.trim();
  const tokenBytes = Buffer.byteLength(token, 'utf8');
  return tokenBytes >= 32 && tokenBytes <= 512;
}

/**
 * Constant-time verification of the configured `MUNGIL_API_TOKEN` gateway bearer secret.
 * When unset/empty this helper preserves zero-config behavior for local development only;
 * production routes must call isProductionApiTokenConfigured before verification.
 */
export function verifyApiBearerToken(authorizationHeader: unknown, expectedToken: string | undefined): boolean {
  const normalizedExpected = typeof expectedToken === 'string' ? expectedToken.trim() : '';
  if (!normalizedExpected) return true;
  const provided = extractBearerToken(authorizationHeader);
  if (!provided) return false;
  const expectedBytes = Buffer.from(normalizedExpected, 'utf8');
  const providedBytes = Buffer.from(provided, 'utf8');
  if (expectedBytes.length > 512 || providedBytes.length > 512) return false;

  // Compare fixed-width buffers. These values are random gateway bearer tokens,
  // not user passwords; do not hash them as password material.
  const expectedFixed = Buffer.alloc(512);
  const providedFixed = Buffer.alloc(512);
  expectedBytes.copy(expectedFixed);
  providedBytes.copy(providedFixed);
  const equalBytes = timingSafeEqual(expectedFixed, providedFixed);
  return expectedBytes.length === providedBytes.length && equalBytes;
}

/** Bounded in-flight concurrency guard preventing upstream AI resource exhaustion. */
export class BoundedConcurrencyGuard {
  readonly maxConcurrent: number;
  private active = 0;

  constructor(maxConcurrent = MAX_AI_CONCURRENCY) {
    if (!Number.isSafeInteger(maxConcurrent) || maxConcurrent < 1) {
      throw new RangeError('maxConcurrent must be a positive safe integer.');
    }
    this.maxConcurrent = maxConcurrent;
  }

  get inFlight(): number {
    return this.active;
  }

  tryAcquire(): (() => void) | null {
    if (this.active >= this.maxConcurrent) return null;
    this.active += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (this.active > 0) this.active -= 1;
    };
  }
}

export async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label = 'operation'): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1) {
    throw new RangeError('timeoutMs must be a positive finite number.');
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`${label} timed out after ${Math.floor(timeoutMs)}ms`));
        }, Math.floor(timeoutMs));
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function buildApiSecurityHeaders(): Record<string, string> {
  // Keep framing compatible with embedded workspace iframe; harden MIME sniffing, referrer, and sensor permissions.
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  };
}

export const DEFAULT_UPSTREAM_AI_HOURLY_CAP = 120;
export const MAX_UPSTREAM_AI_HOURLY_CAP = 10_000;

export function parseUpstreamHourlyCap(raw: string | undefined): number {
  if (typeof raw !== 'string' || !raw.trim()) return DEFAULT_UPSTREAM_AI_HOURLY_CAP;
  const parsed = Number(raw.trim());
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_UPSTREAM_AI_HOURLY_CAP) {
    return DEFAULT_UPSTREAM_AI_HOURLY_CAP;
  }
  return parsed;
}

/** Process-local hourly ceiling for server-managed provider spend, independent of caller authentication. */
export class BoundedUpstreamAiBudget {
  readonly hourlyCap: number;
  private readonly limiter: SlidingWindowRateLimiter;

  constructor(hourlyCap = DEFAULT_UPSTREAM_AI_HOURLY_CAP) {
    if (!Number.isSafeInteger(hourlyCap) || hourlyCap < 1 || hourlyCap > MAX_UPSTREAM_AI_HOURLY_CAP) {
      throw new RangeError('hourlyCap must be between 1 and 10000.');
    }
    this.hourlyCap = hourlyCap;
    this.limiter = new SlidingWindowRateLimiter({
      windowMs: 3_600_000,
      maxRequests: hourlyCap,
      maxTrackedClients: 8,
    });
  }

  consume(nowMs = Date.now(), bucketKey = 'server-upstream-ai'): RateLimitCheckResult {
    return this.limiter.check(bucketKey, nowMs);
  }

  reset(): void {
    this.limiter.clear();
  }
}

/**
 * Consume the server-managed provider budget independently of gateway
 * authentication. A gateway token authorizes access; it is not a billing exemption.
 */
export function consumeServerManagedAiBudget(
  budget: Pick<BoundedUpstreamAiBudget, 'consume'>,
  usesServerManagedCredentials: boolean,
): boolean {
  return !usesServerManagedCredentials || budget.consume().allowed;
}

export function hasHeaderControlChars(value: string): boolean {
  return /[\u0000-\u001f\u007f]/.test(value);
}

export function isValidAccountIdentifier(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return /^[A-Za-z0-9_-]{4,128}$/.test(trimmed);
}

export function sanitizeSafeErrorMessage(
  value: unknown,
  fallback = 'Upstream request failed.',
  maxCodePoints = 240,
): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = stripControlChars(value)
    .replace(/https?:\/\/[^\s"'<>]+/gi, '[redacted-url]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [redacted]')
    .replace(/\b(?:AIza[0-9A-Za-z_-]{12,}|(?:sk|gsk|hf|nvapi|csk|github_pat)[-_][0-9A-Za-z._-]{10,}|BSA[0-9A-Za-z._-]{12,})/g, '[redacted-key]')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return fallback;
  return Array.from(cleaned).slice(0, maxCodePoints).join('');
}

/**
 * Resolve the exact reverse-proxy hop count used for client-IP derivation.
 * Vercel and Google Cloud Run strip/overwrite edge X-Forwarded-For with one
 * trusted edge hop. Other hosts remain direct/untrusted by default unless
 * MUNGIL_TRUST_PROXY_HOPS is explicitly configured.
 */
export function resolveTrustedProxyHops(
  vercelEnv: string | undefined,
  configuredHops: string | undefined,
  cloudRunService?: string | boolean,
): number {
  const raw = configuredHops?.trim();
  if (raw === undefined || raw === '') {
    const isTrustedCloudRun = typeof cloudRunService === 'boolean'
      ? cloudRunService
      : Boolean(cloudRunService?.trim());
    return vercelEnv === '1' || isTrustedCloudRun ? 1 : 0;
  }
  if (!/^(?:0|[1-8])$/.test(raw)) {
    throw new RangeError('MUNGIL_TRUST_PROXY_HOPS must be an integer between 0 and 8.');
  }
  return Number(raw);
}

export const MAX_TRANSIENT_RETRIES = 5;
const TRANSIENT_HTTP_STATUSES = new Set([408, 429, 500, 502, 503, 504]);
const TRANSIENT_ERROR_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EAI_AGAIN',
  'ENOTFOUND',
  'UND_ERR_SOCKET',
  'UND_ERR_CONNECT_TIMEOUT',
]);

export function createAbortError(message = 'Operation aborted.'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

export function throwIfAborted(signal?: AbortSignal | null): void {
  if (signal?.aborted) {
    throw createAbortError('Request cancelled before completion.');
  }
}

export function delayWithSignal(ms: number, signal?: AbortSignal | null): Promise<void> {
  if (!Number.isFinite(ms) || ms < 0) {
    return Promise.reject(new RangeError('Delay milliseconds must be non-negative and finite.'));
  }
  if (signal?.aborted) {
    return Promise.reject(createAbortError('Delay aborted.'));
  }
  const safeMs = Math.floor(ms);
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(createAbortError('Delay aborted.'));
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, safeMs);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function withAbortSignal<T>(
  promise: Promise<T>,
  signal?: AbortSignal | null,
  label = 'operation'
): Promise<T> {
  throwIfAborted(signal);
  if (!signal) return promise;
  return await new Promise<T>((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      reject(createAbortError(`${label} aborted.`));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err: unknown) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

export interface TransientRetryOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  signal?: AbortSignal | null;
  shouldRetry?: (error: unknown, attempt: number) => boolean;
}

export function isTransientNetworkError(error: unknown): boolean {
  if (isAbortError(error) || !error || typeof error !== 'object') return false;
  const candidate = error as { status?: unknown; code?: unknown; cause?: unknown };
  if (typeof candidate.status === 'number' && TRANSIENT_HTTP_STATUSES.has(candidate.status)) {
    return true;
  }
  if (typeof candidate.code === 'string' && TRANSIENT_ERROR_CODES.has(candidate.code)) {
    return true;
  }
  if (candidate.cause && typeof candidate.cause === 'object') {
    const causeCode = (candidate.cause as { code?: unknown }).code;
    if (typeof causeCode === 'string' && TRANSIENT_ERROR_CODES.has(causeCode)) {
      return true;
    }
  }
  return false;
}

export async function withTransientRetry<T>(
  fn: (attempt: number) => Promise<T>,
  options: TransientRetryOptions = {}
): Promise<T> {
  const maxRetriesRaw = options.maxRetries ?? 2;
  const maxRetries = Number.isSafeInteger(maxRetriesRaw)
    ? Math.max(0, Math.min(MAX_TRANSIENT_RETRIES, maxRetriesRaw))
    : 2;
  const baseDelayMs =
    Number.isFinite(options.baseDelayMs) && (options.baseDelayMs as number) >= 0
      ? Math.min(30_000, Math.floor(options.baseDelayMs as number))
      : 100;
  const maxDelayMs =
    Number.isFinite(options.maxDelayMs) && (options.maxDelayMs as number) >= baseDelayMs
      ? Math.min(30_000, Math.floor(options.maxDelayMs as number))
      : 2_000;
  const predicate = options.shouldRetry ?? ((err: unknown) => isTransientNetworkError(err));

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    throwIfAborted(options.signal);
    try {
      return await withAbortSignal(fn(attempt), options.signal, 'retry-attempt');
    } catch (error) {
      lastError = error;
      if (isAbortError(error) || attempt >= maxRetries || !predicate(error, attempt)) {
        throw error;
      }
      const backoff = Math.min(maxDelayMs, baseDelayMs * (1 << attempt));
      await delayWithSignal(backoff, options.signal);
    }
  }
  throw lastError;
}

export const CANONICAL_VERCEL_ORIGIN = 'https://mungil-engine.vercel.app';
export const FORBIDDEN_VERCEL_PROJECT_SLUGS = ['mungil-engine-nf8k'] as const;
export const CANONICAL_FIREBASE_PROJECT_ID = 'ace-catcher-n9brs';
export const CANONICAL_FIREBASE_DATABASE_ID = 'ai-studio-mungilenginev7bo-ce23576e-b682-4716-a40f-ccb3c29e8bc7';
export const FIREBASE_BROWSER_OAUTH_CLIENT_ID = '485503046000-1oa5muej7f6k1eelghl3boebfq6f25ps.apps.googleusercontent.com';

export const DEFAULT_GEMINI_TEXT_MODEL = 'gemini-4-hydrogen';
export const APPROVED_GEMINI_TEXT_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-4-neon',
  'gemini-helium',
] as const;
const APPROVED_GEMINI_TEXT_MODEL_SET = new Set<string>(APPROVED_GEMINI_TEXT_MODELS);

const DEPRECATED_GEMINI_MODEL_PATTERN = /^(?:gemini-1\.5-|gemini-2\.0-|gemini-pro(?:$|-)|lyria-realtime-exp$)/i;
const AI_STUDIO_ORIGIN_PATTERN = /^https:\/\/ais-(dev|pre)-[a-z0-9-]+\.[a-z0-9.-]+\.run\.app$/i;

export type RuntimeEnvironmentPlatform = 'vercel' | 'aistudio-dev' | 'aistudio-preview' | 'cloud-run' | 'node';

export function isAiStudioOrigin(raw: string | undefined): boolean {
  if (typeof raw !== 'string') return false;
  return AI_STUDIO_ORIGIN_PATTERN.test(raw.trim());
}

export function isDeprecatedGeminiModel(raw: string | undefined): boolean {
  if (typeof raw !== 'string') return false;
  return DEPRECATED_GEMINI_MODEL_PATTERN.test(raw.trim());
}

/**
 * Resolve the effective Gemini text model from env without allowing deprecated
 * or unapproved model identifiers to break server routes.
 */
export function resolveGeminiTextModel(env: Record<string, string | undefined>): string {
  const configured = (typeof env.GEMINI_TEXT_MODEL === 'string' ? env.GEMINI_TEXT_MODEL : '').trim();
  if (!configured) return DEFAULT_GEMINI_TEXT_MODEL;
  if (isDeprecatedGeminiModel(configured)) return DEFAULT_GEMINI_TEXT_MODEL;
  if (APPROVED_GEMINI_TEXT_MODEL_SET.has(configured)) return configured;
  return DEFAULT_GEMINI_TEXT_MODEL;
}

/**
 * Classify the active runtime environment so Google AI Studio previews,
 * Vercel production, and Cloud Run backup can share code without conflicts.
 */
export function detectRuntimePlatform(env: Record<string, string | undefined>): RuntimeEnvironmentPlatform {
  const get = (k: string) => (typeof env[k] === 'string' ? env[k]!.trim() : '');
  if (get('VERCEL') === '1') return 'vercel';
  const kService = get('K_SERVICE');
  const appUrl = get('APP_URL');
  if (/^ais-dev-/i.test(kService) || /^https:\/\/ais-dev-/i.test(appUrl)) return 'aistudio-dev';
  if (/^ais-pre-/i.test(kService) || /^https:\/\/ais-pre-/i.test(appUrl)) return 'aistudio-preview';
  if (kService) return 'cloud-run';
  return 'node';
}

export interface EnvContractIssue {
  code: string;
  severity: 'error' | 'warning';
  variable: string;
  message: string;
}

export interface EnvContractAuditResult {
  ok: boolean;
  errors: EnvContractIssue[];
  warnings: EnvContractIssue[];
}

function decodeRawOAuthKeyForComparison(raw: string): Buffer | null {
  const value = raw.trim();
  if (/^[a-f0-9]{64}$/i.test(value)) {
    return Buffer.from(value, 'hex');
  }
  if (/^[A-Za-z0-9_-]{43}=?$/.test(value)) {
    const buf = Buffer.from(value, 'base64url');
    if (buf.byteLength === 32) return buf;
  }
  if (/^[A-Za-z0-9+/]{42,44}={0,2}$/.test(value)) {
    const buf = Buffer.from(value, 'base64');
    if (buf.byteLength === 32) return buf;
  }
  return null;
}

function extractVaultKeyBuffersForComparison(raw: string): Buffer[] {
  const trimmed = raw.trim();
  if (!trimmed || Buffer.byteLength(trimmed, 'utf8') > 16 * 1024) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return [];
  }
  if (!isPlainRecord(parsed) || !isPlainRecord(parsed.keys)) return [];
  const result: Buffer[] = [];
  for (const encoded of Object.values(parsed.keys)) {
    if (typeof encoded !== 'string') continue;
    const norm = encoded.trim();
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(norm) || norm.length % 4 !== 0) continue;
    const buf = Buffer.from(norm, 'base64');
    if (buf.byteLength === 32 && buf.toString('base64') === norm) {
      result.push(buf);
    }
  }
  return result;
}

export function isValidServerGeminiApiKey(raw: string | undefined): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  return trimmed.length >= 16 && trimmed.length <= 512 && /^[!-~]+$/.test(trimmed);
}

function fixedWidthSecretEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.byteLength === 0 || bufB.byteLength === 0 || bufA.byteLength > 512 || bufB.byteLength > 512) {
    return false;
  }
  const fixedA = Buffer.alloc(512);
  const fixedB = Buffer.alloc(512);
  bufA.copy(fixedA);
  bufB.copy(fixedB);
  const equalBytes = timingSafeEqual(fixedA, fixedB);
  return bufA.byteLength === bufB.byteLength && equalBytes;
}

function isValidUpstashRestUrlFormat(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return (
      parsed.protocol === 'https:' &&
      Boolean(parsed.hostname) &&
      !parsed.username &&
      !parsed.password &&
      !parsed.search &&
      !parsed.hash
    );
  } catch {
    return false;
  }
}

function isValidUpstashRestTokenFormat(raw: string): boolean {
  return raw.length >= 16 && raw.length <= 512 && /^[!-~]+$/.test(raw);
}

/**
 * Audit runtime environment variable names and relationships without ever
 * returning or logging secret values.
 */
export function auditRuntimeEnvironmentContract(
  env: Record<string, string | undefined>,
): EnvContractAuditResult {
  const errors: EnvContractIssue[] = [];
  const warnings: EnvContractIssue[] = [];
  const get = (name: string): string => (typeof env[name] === 'string' ? env[name]!.trim() : '');
  const isProd =
    get('NODE_ENV') === 'production' ||
    get('VERCEL') === '1' ||
    Boolean(get('K_SERVICE'));

  // 1. Disallow forbidden duplicate Vercel project URLs in origin/URL settings.
  const urlVars = [
    'APP_URL',
    'PUBLIC_APP_ORIGIN',
    'BACKEND_ALLOWED_ORIGINS',
    'MCP_ALLOWED_ORIGINS',
    'OAUTH_ISSUER',
    'VITE_BACKEND_URL',
    'VITE_FAILOVER_BACKEND_URL',
  ];
  for (const name of urlVars) {
    const val = get(name).toLowerCase();
    if (!val) continue;
    if (FORBIDDEN_VERCEL_PROJECT_SLUGS.some((slug) => val.includes(slug))) {
      errors.push({
        code: 'DUPLICATE_VERCEL_PROJECT',
        severity: 'error',
        variable: name,
        message: `${name} references a deprecated duplicate Vercel project. Use ${CANONICAL_VERCEL_ORIGIN}.`,
      });
    }
  }

  // 2. Block secret-like VITE_* variables so server credentials never enter the browser bundle.
  for (const [name, rawValue] of Object.entries(env)) {
    if (!name.startsWith('VITE_')) continue;
    const val = typeof rawValue === 'string' ? rawValue.trim() : '';
    if (!val) continue;
    if (/(?:KEY|TOKEN|SECRET|PASSWORD|KEYRING|CREDENTIAL)$/i.test(name)) {
      errors.push({
        code: 'SECRET_IN_VITE_ENV',
        severity: 'error',
        variable: name,
        message: `${name} must not carry credential material in a VITE_* browser variable.`,
      });
    }
  }

  // 3. Warn on deprecated/conflicting legacy environment aliases.
  const legacyAliases: ReadonlyArray<{ alias: string; canonical: string; conflict: boolean }> = [
    { alias: 'UPSTASH_REDIS_REST_URL', canonical: 'MUNGIL_REDIS_REST_URL', conflict: true },
    { alias: 'UPSTASH_REDIS_REST_TOKEN', canonical: 'MUNGIL_REDIS_REST_TOKEN', conflict: true },
    { alias: 'REDIS_URL', canonical: 'MUNGIL_REDIS_REST_URL', conflict: true },
    { alias: 'FIREBASE_API_KEY', canonical: 'FIREBASE_WEB_API_KEY', conflict: true },
    { alias: 'GOOGLE_API_KEY', canonical: 'GEMINI_API_KEY', conflict: true },
    { alias: 'META_API_KEY', canonical: 'META_MODEL_API_KEY', conflict: false },
    { alias: 'MODEL_API_KEY', canonical: 'META_MODEL_API_KEY', conflict: false },
    { alias: 'MUNGIL_WEB_01_API_KEY', canonical: 'BRAVE_SEARCH_API_KEY', conflict: false },
  ];
  for (const entry of legacyAliases) {
    const aliasVal = get(entry.alias);
    if (!aliasVal) continue;
    const canonicalVal = get(entry.canonical);
    if (entry.conflict && canonicalVal && aliasVal !== canonicalVal) {
      warnings.push({
        code: 'LEGACY_ENV_ALIAS_CONFLICT',
        severity: 'warning',
        variable: entry.alias,
        message: `${entry.alias} conflicts with canonical ${entry.canonical}; remove the legacy alias.`,
      });
    } else {
      warnings.push({
        code: 'LEGACY_ENV_ALIAS_PRESENT',
        severity: 'warning',
        variable: entry.alias,
        message: `${entry.alias} is a deprecated alias; use canonical ${entry.canonical} instead.`,
      });
    }
  }

  // 4. Validate GEMINI_API_KEY presence, format, and separation from FIREBASE_WEB_API_KEY.
  const geminiKey = get('GEMINI_API_KEY');
  const firebaseWebKey = get('FIREBASE_WEB_API_KEY');
  if (!geminiKey) {
    warnings.push({
      code: 'GEMINI_API_KEY_MISSING',
      severity: 'warning',
      variable: 'GEMINI_API_KEY',
      message: 'GEMINI_API_KEY is not configured. Set GEMINI_API_KEY from Google AI Studio in your server environment (never use GOOGLE_API_KEY or FIREBASE_WEB_API_KEY).',
    });
  } else {
    if (!isValidServerGeminiApiKey(geminiKey)) {
      errors.push({
        code: 'INVALID_GEMINI_API_KEY_FORMAT',
        severity: 'error',
        variable: 'GEMINI_API_KEY',
        message: 'GEMINI_API_KEY must be 16-512 printable non-whitespace ASCII characters from Google AI Studio.',
      });
    }
    if (firebaseWebKey && fixedWidthSecretEquals(geminiKey, firebaseWebKey)) {
      errors.push({
        code: 'GEMINI_KEY_EQUALS_FIREBASE_WEB_KEY',
        severity: 'error',
        variable: 'GEMINI_API_KEY',
        message: 'GEMINI_API_KEY must not reuse FIREBASE_WEB_API_KEY; supply a dedicated Gemini key from Google AI Studio.',
      });
    }
  }

  // 5. Redis, Google OAuth, and encryption-key pairing + format checks.
  const redisUrl = get('MUNGIL_REDIS_REST_URL');
  const redisToken = get('MUNGIL_REDIS_REST_TOKEN');
  const hasRedis = Boolean(redisUrl && redisToken);
  if (Boolean(redisUrl) !== Boolean(redisToken)) {
    errors.push({
      code: 'PARTIAL_REDIS_CONFIG',
      severity: 'error',
      variable: redisUrl ? 'MUNGIL_REDIS_REST_TOKEN' : 'MUNGIL_REDIS_REST_URL',
      message: 'Both MUNGIL_REDIS_REST_URL and MUNGIL_REDIS_REST_TOKEN must be configured together.',
    });
  } else if (!hasRedis && isProd) {
    warnings.push({
      code: 'SHARED_REDIS_UNCONFIGURED',
      severity: 'warning',
      variable: 'MUNGIL_REDIS_REST_URL',
      message: 'MUNGIL_REDIS_REST_URL and MUNGIL_REDIS_REST_TOKEN are unset; configure both to enable shared quota, caching, and durable auth across replicas.',
    });
  }
  if (redisUrl && !isValidUpstashRestUrlFormat(redisUrl)) {
    errors.push({
      code: 'INVALID_REDIS_REST_URL',
      severity: 'error',
      variable: 'MUNGIL_REDIS_REST_URL',
      message: 'MUNGIL_REDIS_REST_URL must be an HTTPS URL without embedded credentials, query string, or fragment.',
    });
  }
  if (redisToken && !isValidUpstashRestTokenFormat(redisToken)) {
    errors.push({
      code: 'INVALID_REDIS_REST_TOKEN',
      severity: 'error',
      variable: 'MUNGIL_REDIS_REST_TOKEN',
      message: 'MUNGIL_REDIS_REST_TOKEN must be 16-512 printable non-whitespace ASCII characters.',
    });
  }

  const googleId = get('GOOGLE_CLIENT_ID');
  const googleSecret = get('GOOGLE_CLIENT_SECRET');
  if (Boolean(googleId) !== Boolean(googleSecret)) {
    errors.push({
      code: 'PARTIAL_GOOGLE_OAUTH_CONFIG',
      severity: 'error',
      variable: googleId ? 'GOOGLE_CLIENT_SECRET' : 'GOOGLE_CLIENT_ID',
      message: 'Both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be configured together.',
    });
  }

  const oauthKeyRaw = get('MUNGIL_OAUTH_ENCRYPTION_KEY');
  const vaultKeyringRaw = get('MUNGIL_PROVIDER_VAULT_KEYRING');
  if (oauthKeyRaw && !hasRedis) {
    errors.push({
      code: 'OAUTH_KEY_WITHOUT_REDIS',
      severity: 'error',
      variable: 'MUNGIL_OAUTH_ENCRYPTION_KEY',
      message: 'MUNGIL_OAUTH_ENCRYPTION_KEY requires MUNGIL_REDIS_REST_URL and MUNGIL_REDIS_REST_TOKEN.',
    });
  }
  if (vaultKeyringRaw && !hasRedis) {
    errors.push({
      code: 'VAULT_KEYRING_WITHOUT_REDIS',
      severity: 'error',
      variable: 'MUNGIL_PROVIDER_VAULT_KEYRING',
      message: 'MUNGIL_PROVIDER_VAULT_KEYRING requires MUNGIL_REDIS_REST_URL and MUNGIL_REDIS_REST_TOKEN.',
    });
  }
  if (googleId && googleSecret && (!hasRedis || !oauthKeyRaw)) {
    const issue: EnvContractIssue = {
      code: 'GOOGLE_OIDC_WITHOUT_DURABLE_STORE',
      severity: isProd ? 'error' : 'warning',
      variable: 'GOOGLE_CLIENT_ID',
      message: 'Google OIDC requires MUNGIL_REDIS_REST_URL, MUNGIL_REDIS_REST_TOKEN, and MUNGIL_OAUTH_ENCRYPTION_KEY.',
    };
    if (isProd) errors.push(issue);
    else warnings.push(issue);
  }

  // 6. Enforce strict separation between OAuth encryption key and Provider Vault keyring keys.
  if (oauthKeyRaw && vaultKeyringRaw) {
    const oauthKeyBuf = decodeRawOAuthKeyForComparison(oauthKeyRaw);
    const vaultKeyBufs = extractVaultKeyBuffersForComparison(vaultKeyringRaw);
    if (oauthKeyBuf && vaultKeyBufs.some((k) => k.byteLength === oauthKeyBuf.byteLength && timingSafeEqual(k, oauthKeyBuf))) {
      errors.push({
        code: 'OAUTH_VAULT_KEY_REUSE',
        severity: 'error',
        variable: 'MUNGIL_PROVIDER_VAULT_KEYRING',
        message: 'MUNGIL_OAUTH_ENCRYPTION_KEY and MUNGIL_PROVIDER_VAULT_KEYRING must use distinct encryption keys.',
      });
    }
  }

  // 7. Validate Google AI Studio vs Vercel non-conflict boundaries.
  const geminiTextModel = get('GEMINI_TEXT_MODEL');
  if (geminiTextModel && isDeprecatedGeminiModel(geminiTextModel)) {
    errors.push({
      code: 'DEPRECATED_GEMINI_MODEL',
      severity: 'error',
      variable: 'GEMINI_TEXT_MODEL',
      message: `GEMINI_TEXT_MODEL "${geminiTextModel}" is deprecated or retiring. Use one of: ${APPROVED_GEMINI_TEXT_MODELS.join(', ')}.`,
    });
  }

  const fbProjectId = get('FIREBASE_PROJECT_ID');
  if (fbProjectId && fbProjectId !== CANONICAL_FIREBASE_PROJECT_ID) {
    warnings.push({
      code: 'FIREBASE_PROJECT_MISMATCH',
      severity: 'warning',
      variable: 'FIREBASE_PROJECT_ID',
      message: `FIREBASE_PROJECT_ID differs from canonical "${CANONICAL_FIREBASE_PROJECT_ID}" used by AI Studio and Vercel.`,
    });
  }

  const fbDatabaseId = get('FIREBASE_FIRESTORE_DATABASE_ID');
  if (fbDatabaseId && fbDatabaseId !== CANONICAL_FIREBASE_DATABASE_ID) {
    warnings.push({
      code: 'FIREBASE_DB_MISMATCH',
      severity: 'warning',
      variable: 'FIREBASE_FIRESTORE_DATABASE_ID',
      message: 'FIREBASE_FIRESTORE_DATABASE_ID differs from the canonical AI Studio/Vercel Firestore database.',
    });
  }

  if (googleId && googleId === FIREBASE_BROWSER_OAUTH_CLIENT_ID) {
    warnings.push({
      code: 'GOOGLE_OAUTH_BROWSER_CLIENT_MISUSED',
      severity: 'warning',
      variable: 'GOOGLE_CLIENT_ID',
      message: 'GOOGLE_CLIENT_ID matches the browser Firebase Google Sign-In oAuthClientId. Use a dedicated server-side OAuth client for MCP Google OIDC.',
    });
  }

  if (get('VERCEL') === '1') {
    for (const varName of ['PUBLIC_APP_ORIGIN', 'BACKEND_ALLOWED_ORIGINS', 'MCP_ALLOWED_ORIGINS']) {
      const val = get(varName);
      if (!val) continue;
      if (val.split(',').some((entry) => isAiStudioOrigin(entry))) {
        errors.push({
          code: 'AISTUDIO_PREVIEW_IN_VERCEL_PROD',
          severity: 'error',
          variable: varName,
          message: `${varName} on Vercel must not include ephemeral AI Studio preview origins (ais-dev-* / ais-pre-*). Keep ${CANONICAL_VERCEL_ORIGIN} on Vercel.`,
        });
      }
    }
  }

  // 8. Validate AI safety flags & hourly cap bounds.
  const freeOnly = get('MUNGIL_AI_FREE_ONLY').toLowerCase();
  if (freeOnly && freeOnly !== 'true' && freeOnly !== 'false') {
    warnings.push({
      code: 'INVALID_AI_FREE_ONLY_FLAG',
      severity: 'warning',
      variable: 'MUNGIL_AI_FREE_ONLY',
      message: 'MUNGIL_AI_FREE_ONLY should be "true" or "false".',
    });
  }
  if (get('MUNGIL_AI_ROTATION_ENABLED').toLowerCase() === 'true') {
    warnings.push({
      code: 'AI_ROTATION_ENABLED_BEFORE_GATE',
      severity: 'warning',
      variable: 'MUNGIL_AI_ROTATION_ENABLED',
      message: 'MUNGIL_AI_ROTATION_ENABLED should remain "false" until all task adapters and shared quota gates are verified.',
    });
  }
  const hourlyCapRaw = get('MUNGIL_UPSTREAM_AI_HOURLY_CAP');
  if (hourlyCapRaw) {
    const parsedCap = Number(hourlyCapRaw);
    if (!Number.isSafeInteger(parsedCap) || parsedCap < 1 || parsedCap > MAX_UPSTREAM_AI_HOURLY_CAP) {
      warnings.push({
        code: 'INVALID_UPSTREAM_AI_HOURLY_CAP',
        severity: 'warning',
        variable: 'MUNGIL_UPSTREAM_AI_HOURLY_CAP',
        message: `MUNGIL_UPSTREAM_AI_HOURLY_CAP must be an integer between 1 and ${MAX_UPSTREAM_AI_HOURLY_CAP}.`,
      });
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
  };
}


