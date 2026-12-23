import { createHash, randomUUID } from 'node:crypto';
import type { ClientRateLimitInfo, Store } from 'express-rate-limit';
import { readBoundedResponseText } from './runtime/core.ts';

export interface UpstashQuotaStoreOptions {
  url: string;
  token: string;
  windowMs: number;
  maxRequests: number;
  prefix?: string;
  timeoutMs?: number;
}

export interface QuotaDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAfterSec: number;
  retryAfterSec: number;
}

const SLIDING_WINDOW_SCRIPT = `
local redisTime = redis.call('TIME')
local now = tonumber(redisTime[1]) * 1000 + math.floor(tonumber(redisTime[2]) / 1000)
local windowMs = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
local member = ARGV[3]
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - windowMs)
local count = redis.call('ZCARD', KEYS[1])
if count >= limit then
  local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  local resetAt = now + windowMs
  if oldest[2] then resetAt = tonumber(oldest[2]) + windowMs end
  return { count + 1, math.max(0, resetAt - now) }
end
redis.call('ZADD', KEYS[1], now, member)
redis.call('PEXPIRE', KEYS[1], windowMs)
local oldestAfterInsert = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
local resetAt = now + windowMs
if oldestAfterInsert[2] then resetAt = tonumber(oldestAfterInsert[2]) + windowMs end
return { count + 1, math.max(0, resetAt - now) }
`;

export function validateUpstashRestUrl(raw: string): string {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new TypeError('Upstash Redis REST URL is invalid.');
  }
  if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new TypeError('Upstash Redis REST URL must be HTTPS without credentials, query or fragment.');
  }
  return parsed.toString().replace(/\/$/, '');
}


function hashKey(prefix: string, key: string): string {
  const digest = createHash('sha256').update(key).digest('hex');
  return `${prefix}:${digest}`;
}

/**
 * Shared, atomic sliding-window limiter backed by Upstash Redis REST.
 * Redis failures are deliberately propagated: callers must fail closed rather
 * than silently downgrade a production quota to a per-process counter.
 */
export class UpstashQuotaStore implements Store {
  readonly localKeys = false;
  private readonly url: string;
  private readonly token: string;
  private readonly windowMs: number;
  private readonly maxRequests: number;
  readonly prefix: string;
  private readonly timeoutMs: number;

  constructor(options: UpstashQuotaStoreOptions) {
    if (!Number.isSafeInteger(options.windowMs) || options.windowMs < 100) {
      throw new RangeError('windowMs must be an integer of at least 100ms.');
    }
    if (!Number.isSafeInteger(options.maxRequests) || options.maxRequests < 1) {
      throw new RangeError('maxRequests must be a positive safe integer.');
    }
    const timeoutMs = options.timeoutMs ?? 1_500;
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 10_000) {
      throw new RangeError('timeoutMs must be between 100 and 10000.');
    }
    this.url = validateUpstashRestUrl(options.url);
    if (typeof options.token !== 'string' || options.token.trim().length < 16 || /[\r\n]/.test(options.token)) {
      throw new TypeError('Upstash Redis REST token is invalid.');
    }
    this.token = options.token.trim();
    this.windowMs = options.windowMs;
    this.maxRequests = options.maxRequests;
    this.prefix = (options.prefix ?? 'mungil:rate').replace(/[^a-zA-Z0-9:_-]/g, '').slice(0, 64) || 'mungil:rate';
    this.timeoutMs = timeoutMs;
  }

  private async command<T>(command: unknown[]): Promise<T> {
    const response = await fetch(this.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(command),
      redirect: 'error',
      signal: AbortSignal.timeout(this.timeoutMs),
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`Shared quota backend returned HTTP ${response.status}.`);
    const rawPayload = (await readBoundedResponseText(response, 64 * 1024, {
      checkContentLength: true,
      emptyIfNoBody: true,
      onExceedError: () => new Error('Shared quota backend response exceeds the 64 KiB limit.'),
    })) ?? '';
    let payload: unknown;
    try { payload = JSON.parse(rawPayload); } catch {
      throw new Error('Shared quota backend returned invalid JSON.');
    }
    if (!payload || typeof payload !== 'object' || !('result' in payload)) {
      throw new Error('Shared quota backend returned an invalid response.');
    }
    if ('error' in payload && typeof payload.error === 'string') {
      throw new Error('Shared quota backend rejected a command.');
    }
    return (payload as { result: T }).result;
  }

  async ping(): Promise<boolean> {
    try {
      const reply = await this.command<string>(['PING']);
      return String(reply).toUpperCase() === 'PONG';
    } catch {
      return false;
    }
  }

  private async consumeWindow(key: string, windowMs: number, limit: number, prefix: string): Promise<QuotaDecision> {
    const safeKey = hashKey(prefix, key.slice(0, 256));
    const result = await this.command<unknown>([
      'EVAL',
      SLIDING_WINDOW_SCRIPT,
      '1',
      safeKey,
      String(windowMs),
      String(limit),
      randomUUID(),
    ]);
    if (!Array.isArray(result) || result.length !== 2) {
      throw new Error('Shared quota backend returned an invalid quota decision.');
    }
    const totalHits = Number(result[0]);
    const resetAfterMs = Number(result[1]);
    if (!Number.isSafeInteger(totalHits) || totalHits < 1 || totalHits > limit + 1 ||
      !Number.isSafeInteger(resetAfterMs) || resetAfterMs < 0 || resetAfterMs > windowMs) {
      throw new Error('Shared quota backend returned invalid quota values.');
    }
    const allowed = totalHits <= limit;
    const resetAfterSec = Math.max(1, Math.ceil(resetAfterMs / 1000));
    return {
      allowed,
      limit,
      remaining: Math.max(0, limit - totalHits),
      resetAfterSec,
      retryAfterSec: allowed ? 0 : resetAfterSec,
    };
  }

  async increment(key: string): Promise<ClientRateLimitInfo> {
    const result = await this.consumeWindow(key, this.windowMs, this.maxRequests, this.prefix);
    return {
      totalHits: result.allowed ? this.maxRequests - result.remaining : this.maxRequests + 1,
      resetTime: new Date(Date.now() + result.resetAfterSec * 1000),
    };
  }

  async consumeBudget(bucket: string, windowMs: number, limit: number): Promise<QuotaDecision> {
    if (!Number.isSafeInteger(windowMs) || windowMs < 1 || !Number.isSafeInteger(limit) || limit < 1) {
      throw new RangeError('Budget window and limit must be positive safe integers.');
    }
    return this.consumeWindow(bucket, windowMs, limit, 'mungil:budget');
  }

  async decrement(_key: string): Promise<void> {
    // No route uses skipSuccessfulRequests/skipFailedRequests. Removing a member
    // safely requires a request-scoped identifier, which Store.decrement omits.
  }

  async resetKey(key: string): Promise<void> {
    await this.command<number>(['DEL', hashKey(this.prefix, key.slice(0, 256))]);
  }

  async getCachedJson<T>(namespace: string, key: string): Promise<T | null> {
    const safeNs = namespace.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'default';
    const cacheKey = hashKey(`mungil:cache:${safeNs}`, key.slice(0, 256));
    try {
      const raw = await this.command<string | null>(['GET', cacheKey]);
      if (typeof raw !== 'string' || raw.length === 0 || Buffer.byteLength(raw, 'utf8') > 64 * 1024) {
        return null;
      }
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async setCachedJson(namespace: string, key: string, value: unknown, ttlSec = 300): Promise<boolean> {
    const safeTtl = Math.max(1, Math.min(86_400, Math.floor(ttlSec)));
    const safeNs = namespace.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'default';
    let serialized: string;
    try {
      serialized = JSON.stringify(value);
    } catch {
      return false;
    }
    if (!serialized || Buffer.byteLength(serialized, 'utf8') > 64 * 1024) {
      return false;
    }
    const cacheKey = hashKey(`mungil:cache:${safeNs}`, key.slice(0, 256));
    try {
      const reply = await this.command<string>(['SET', cacheKey, serialized, 'EX', String(safeTtl)]);
      return String(reply).toUpperCase() === 'OK';
    } catch {
      return false;
    }
  }

  async resetAll(): Promise<void> {
    // A broad key scan is intentionally not exposed to application request paths.
  }

  shutdown(): void {
    // No persistent sockets or timers are held by the REST transport.
  }
}

export function createProductionQuotaStore(env: NodeJS.ProcessEnv, windowMs: number, maxRequests: number, prefix: string): UpstashQuotaStore | null {
  const url = env.MUNGIL_REDIS_REST_URL?.trim();
  const token = env.MUNGIL_REDIS_REST_TOKEN?.trim();
  if (!url && !token) return null;
  if (!url || !token) throw new Error('Both MUNGIL_REDIS_REST_URL and MUNGIL_REDIS_REST_TOKEN must be configured.');
  return new UpstashQuotaStore({ url, token, windowMs, maxRequests, prefix });
}
