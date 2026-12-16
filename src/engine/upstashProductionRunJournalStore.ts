import { createHash } from 'node:crypto';
import {
  applyProductionRunJournalEvent,
  replayProductionRunJournal,
  type ProductionRunJournalEvent,
  type ProductionRunSnapshot,
} from './productionRunJournal.ts';
import { readBoundedResponseText } from './runtime/core.ts';

export const UPSTASH_RUN_JOURNAL_LIMITS = Object.freeze({
  maxEventBytes: 24 * 1024,
  minEventBytes: 256,
  maxConfigurableEventBytes: 32 * 1024,
  maxResponseBytes: 512 * 1024,
  pageSize: 16,
  maxEvents: 8192,
  minTimeoutMs: 100,
  maxTimeoutMs: 10_000,
  defaultTimeoutMs: 2_000,
  minTtlSeconds: 60,
  maxTtlSeconds: 30 * 24 * 60 * 60,
  defaultTtlSeconds: 7 * 24 * 60 * 60,
});

export interface UpstashProductionRunJournalOptions {
  url: string;
  token: string;
  prefix?: string;
  timeoutMs?: number;
  ttlSeconds?: number;
  maxEvents?: number;
  maxEventBytes?: number;
}

export type ProductionRunAppendResult =
  | { ok: true; status: 'appended' | 'duplicate'; snapshot: ProductionRunSnapshot }
  | { ok: false; status: 'conflict' | 'limit' | 'invalid'; error: string; snapshot?: ProductionRunSnapshot };

export interface LoadedProductionRunJournal {
  events: readonly ProductionRunJournalEvent[];
  snapshot: ProductionRunSnapshot;
}

const APPEND_EVENT_SCRIPT = [
  'local expected = tonumber(ARGV[1])',
  'local sequence = tonumber(ARGV[2])',
  'local eventJson = ARGV[3]',
  'local maxEvents = tonumber(ARGV[4])',
  'local ttlSeconds = tonumber(ARGV[5])',
  "local latest = redis.call('XREVRANGE', KEYS[1], '+', '-', 'COUNT', 1)",
  'local current = 0',
  'if #latest > 0 then',
  '  local lastId = latest[1][1]',
  "  local parsed = string.match(lastId, '^(%d+)%-0$')",
  '  if not parsed then return {-3, 0} end',
  '  current = tonumber(parsed)',
  'end',
  'if sequence == current then',
  "  local existing = redis.call('XRANGE', KEYS[1], sequence .. '-0', sequence .. '-0', 'COUNT', 1)",
  "  if #existing > 0 and existing[1][2][2] == eventJson then",
  "    redis.call('EXPIRE', KEYS[1], ttlSeconds)",
  '    return {2, current}',
  '  end',
  '  return {-1, current}',
  'end',
  'if expected ~= current or sequence ~= current + 1 then return {-1, current} end',
  'if current >= maxEvents then return {-2, current} end',
  "redis.call('XADD', KEYS[1], 'MAXLEN', '=', maxEvents, sequence .. '-0', 'event', eventJson)",
  "redis.call('EXPIRE', KEYS[1], ttlSeconds)",
  'return {1, sequence}',
].join('\n');

function validateRestUrl(raw: string): string {
  let parsed: URL;
  try { parsed = new URL(raw); } catch {
    throw new TypeError('Upstash Redis REST URL is invalid.');
  }
  if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new TypeError('Upstash Redis REST URL must be HTTPS without credentials, query or fragment.');
  }
  return parsed.toString().replace(/\/$/, '');
}

function validRunId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/.test(value);
}

function streamKey(prefix: string, runId: string): string {
  const digest = createHash('sha256').update(runId).digest('hex');
  return prefix + ':' + digest + ':events';
}

function parseRedisPayload<T>(raw: string): T {
  let payload: unknown;
  try { payload = JSON.parse(raw); } catch {
    throw new Error('Shared run journal returned invalid JSON.');
  }
  if (!payload || typeof payload !== 'object' || !('result' in payload)) {
    throw new Error('Shared run journal returned an invalid response.');
  }
  if ('error' in payload && typeof payload.error === 'string') {
    throw new Error('Shared run journal rejected a command.');
  }
  return (payload as { result: T }).result;
}

export class UpstashProductionRunJournalStore {
  private readonly url: string;
  private readonly token: string;
  private readonly prefix: string;
  private readonly timeoutMs: number;
  private readonly ttlSeconds: number;
  private readonly maxEvents: number;
  private readonly maxEventBytes: number;

  constructor(options: UpstashProductionRunJournalOptions) {
    this.url = validateRestUrl(options.url);
    if (typeof options.token !== 'string' || options.token.trim().length < 16 || /[\r\n]/.test(options.token)) {
      throw new TypeError('Upstash Redis REST token is invalid.');
    }
    const timeoutMs = options.timeoutMs ?? UPSTASH_RUN_JOURNAL_LIMITS.defaultTimeoutMs;
    const ttlSeconds = options.ttlSeconds ?? UPSTASH_RUN_JOURNAL_LIMITS.defaultTtlSeconds;
    const maxEvents = options.maxEvents ?? UPSTASH_RUN_JOURNAL_LIMITS.maxEvents;
    const maxEventBytes = options.maxEventBytes ?? UPSTASH_RUN_JOURNAL_LIMITS.maxEventBytes;
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < UPSTASH_RUN_JOURNAL_LIMITS.minTimeoutMs ||
        timeoutMs > UPSTASH_RUN_JOURNAL_LIMITS.maxTimeoutMs) {
      throw new RangeError('timeoutMs is outside the supported run-journal range.');
    }
    if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds < UPSTASH_RUN_JOURNAL_LIMITS.minTtlSeconds ||
        ttlSeconds > UPSTASH_RUN_JOURNAL_LIMITS.maxTtlSeconds) {
      throw new RangeError('ttlSeconds is outside the supported run-journal range.');
    }
    if (!Number.isSafeInteger(maxEvents) || maxEvents < 1 || maxEvents > UPSTASH_RUN_JOURNAL_LIMITS.maxEvents) {
      throw new RangeError('maxEvents is outside the supported run-journal range.');
    }
    if (!Number.isSafeInteger(maxEventBytes) || maxEventBytes < UPSTASH_RUN_JOURNAL_LIMITS.minEventBytes ||
        maxEventBytes > UPSTASH_RUN_JOURNAL_LIMITS.maxConfigurableEventBytes) {
      throw new RangeError('maxEventBytes is outside the supported run-journal range.');
    }
    this.token = options.token.trim();
    this.prefix = (options.prefix ?? 'mungil:run').replace(/[^a-zA-Z0-9:_-]/g, '').slice(0, 48) || 'mungil:run';
    this.timeoutMs = timeoutMs;
    this.ttlSeconds = ttlSeconds;
    this.maxEvents = maxEvents;
    this.maxEventBytes = maxEventBytes;
  }

  private async command<T>(command: unknown[], maxResponseBytes = UPSTASH_RUN_JOURNAL_LIMITS.maxResponseBytes): Promise<T> {
    const response = await fetch(this.url, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + this.token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(command),
      signal: AbortSignal.timeout(this.timeoutMs),
      cache: 'no-store',
    });
    if (!response.ok) throw new Error('Shared run journal returned HTTP ' + response.status + '.');
    const raw = (await readBoundedResponseText(response, maxResponseBytes, {
      checkContentLength: true,
      emptyIfNoBody: false,
      onExceedError: () => new Error('Shared run journal response exceeds its configured byte limit.'),
    })) ?? '';
    return parseRedisPayload<T>(raw);
  }

  async load(runId: string): Promise<LoadedProductionRunJournal | null> {
    if (!validRunId(runId)) throw new TypeError('Run ID is invalid.');
    const key = streamKey(this.prefix, runId);
    const events: ProductionRunJournalEvent[] = [];
    let cursor = '-';
    while (events.length < this.maxEvents) {
      const rows = await this.command<unknown>([
        'XRANGE', key, cursor, '+', 'COUNT', String(UPSTASH_RUN_JOURNAL_LIMITS.pageSize),
      ]);
      if (!Array.isArray(rows)) throw new Error('Shared run journal returned an invalid stream page.');
      if (rows.length === 0) break;
      for (const row of rows) {
        if (!Array.isArray(row) || row.length !== 2 || typeof row[0] !== 'string' || !Array.isArray(row[1])) {
          throw new Error('Shared run journal returned a malformed stream entry.');
        }
        const id = row[0];
        const fields = row[1] as unknown[];
        if (fields.length !== 2 || fields[0] !== 'event' || typeof fields[1] !== 'string') {
          throw new Error('Shared run journal returned malformed event fields.');
        }
        const expectedId = String(events.length + 1) + '-0';
        if (id !== expectedId) throw new Error('Shared run journal stream sequence is not contiguous.');
        if (new TextEncoder().encode(fields[1]).byteLength > this.maxEventBytes) {
          throw new Error('Shared run journal event exceeds its configured byte limit.');
        }
        let event: unknown;
        try { event = JSON.parse(fields[1]); } catch {
          throw new Error('Shared run journal contains an invalid event payload.');
        }
        if (!event || typeof event !== 'object' || (event as { runId?: unknown }).runId !== runId ||
            (event as { sequence?: unknown }).sequence !== events.length + 1) {
          throw new Error('Shared run journal event identity does not match its stream entry.');
        }
        events.push(event as ProductionRunJournalEvent);
        if (events.length > this.maxEvents) throw new Error('Shared run journal event limit exceeded.');
      }
      const last = rows[rows.length - 1];
      if (!Array.isArray(last) || typeof last[0] !== 'string') {
        throw new Error('Shared run journal returned an invalid pagination cursor.');
      }
      cursor = '(' + last[0];
      if (rows.length < UPSTASH_RUN_JOURNAL_LIMITS.pageSize) break;
    }
    if (events.length === 0) return null;
    if (events.length >= this.maxEvents) {
      const extra = await this.command<unknown>(['XRANGE', key, '(' + String(events.length) + '-0', '+', 'COUNT', '1']);
      if (Array.isArray(extra) && extra.length > 0) throw new Error('Shared run journal event limit exceeded.');
    }
    const replay = replayProductionRunJournal(events);
    if (!replay.ok) throw new Error('Shared run journal replay rejected: ' + replay.error + '.');
    return { events: Object.freeze(events), snapshot: replay.snapshot };
  }

  async append(
    event: ProductionRunJournalEvent,
    previous: ProductionRunSnapshot | null,
  ): Promise<ProductionRunAppendResult> {
    if (!event || typeof event !== 'object' || !validRunId(event.runId)) {
      return { ok: false, status: 'invalid', error: 'INVALID_EVENT' };
    }
    const expectedSequence = previous?.lastSequence ?? 0;
    if (previous && previous.runId !== event.runId) {
      return { ok: false, status: 'invalid', error: 'RUN_ID_MISMATCH' };
    }
    const transition = applyProductionRunJournalEvent(previous, event);
    if (!transition.ok) return { ok: false, status: 'invalid', error: transition.error, snapshot: previous ?? undefined };
    let eventJson: string;
    try {
      const serialized = JSON.stringify(event);
      if (typeof serialized !== 'string') return { ok: false, status: 'invalid', error: 'EVENT_NOT_SERIALIZABLE', snapshot: previous ?? undefined };
      eventJson = serialized;
    } catch {
      return { ok: false, status: 'invalid', error: 'EVENT_NOT_SERIALIZABLE', snapshot: previous ?? undefined };
    }
    if (new TextEncoder().encode(eventJson).byteLength > this.maxEventBytes) {
      return { ok: false, status: 'invalid', error: 'EVENT_TOO_LARGE', snapshot: previous ?? undefined };
    }
    const result = await this.command<unknown>([
      'EVAL',
      APPEND_EVENT_SCRIPT,
      '1',
      streamKey(this.prefix, event.runId),
      String(expectedSequence),
      String(event.sequence),
      eventJson,
      String(this.maxEvents),
      String(this.ttlSeconds),
    ]);
    if (!Array.isArray(result) || result.length !== 2 ||
        !Number.isSafeInteger(Number(result[0])) || !Number.isSafeInteger(Number(result[1]))) {
      throw new Error('Shared run journal returned an invalid append result.');
    }
    const code = Number(result[0]);
    const persistedSequence = Number(result[1]);
    if (code === 1) {
      if (persistedSequence !== event.sequence) throw new Error('Shared run journal append sequence mismatch.');
      return { ok: true, status: 'appended', snapshot: transition.snapshot };
    }
    if (code === 2) {
      if (persistedSequence !== event.sequence) throw new Error('Shared run journal duplicate sequence mismatch.');
      // A retry may arrive with a stale caller snapshot after the original write committed.
      // Return the snapshot reconstructed from Redis, never the caller-derived transition.
      const persisted = await this.load(event.runId);
      const persistedEvent = persisted?.events[persisted.events.length - 1];
      if (!persisted || persisted.snapshot.lastSequence !== persistedSequence ||
          !persistedEvent || JSON.stringify(persistedEvent) !== eventJson) {
        throw new Error('Shared run journal duplicate event could not be verified from persisted history.');
      }
      return { ok: true, status: 'duplicate', snapshot: persisted.snapshot };
    }
    if (code === -2) return { ok: false, status: 'limit', error: 'EVENT_LIMIT_EXCEEDED', snapshot: previous ?? undefined };
    if (code === -1) return { ok: false, status: 'conflict', error: 'STALE_OR_CONFLICTING_SEQUENCE', snapshot: previous ?? undefined };
    throw new Error('Shared run journal returned an invalid stream state.');
  }

  async ping(): Promise<boolean> {
    try {
      return String(await this.command<string>(['PING'])).toUpperCase() === 'PONG';
    } catch {
      return false;
    }
  }
}

export function createProductionRunJournalStore(
  env: NodeJS.ProcessEnv,
): UpstashProductionRunJournalStore | null {
  const url = env.MUNGIL_REDIS_REST_URL?.trim();
  const token = env.MUNGIL_REDIS_REST_TOKEN?.trim();
  if (!url && !token) return null;
  if (!url || !token) {
    throw new Error('Both MUNGIL_REDIS_REST_URL and MUNGIL_REDIS_REST_TOKEN must be configured.');
  }
  return new UpstashProductionRunJournalStore({ url, token });
}
