import { createHash } from 'node:crypto';
import { isPlainRecord, readBoundedResponseText, stripUnsafeKeysDeep } from './runtime/core.ts';
import {
  isValidVaultOwnerId,
  PROVIDER_VAULT_MAX_CIPHERTEXT_BYTES,
  ProviderVaultCryptoError,
  validateEncryptedEnvelopeStructure,
  type ProviderVaultEnvelopeV1,
} from './providerVaultCrypto.ts';

/**
 * Server-side persistence abstraction for encrypted Provider Vault envelopes.
 * Fail-closed storage semantics: outages and concurrency conflicts must be
 * explicitly surfaced rather than falling back to process-local or plaintext state.
 */

export type ProviderVaultStoreMode = 'unconfigured' | 'in-memory' | 'firestore' | 'upstash-redis';

export class ProviderVaultStoreUnavailableError extends Error {
  readonly code = 'PROVIDER_VAULT_UNAVAILABLE';
  readonly status = 503;

  constructor(message = 'Personal provider vault storage is unavailable.') {
    super(message);
    this.name = 'ProviderVaultStoreUnavailableError';
  }
}

export class ProviderVaultConcurrencyError extends Error {
  readonly code = 'VAULT_CONCURRENT_UPDATE';
  readonly status = 409;

  constructor(message = 'Provider vault was modified concurrently. Retry request.') {
    super(message);
    this.name = 'ProviderVaultConcurrencyError';
  }
}

export interface ProviderVaultWriteOptions {
  expectedUpdatedAt?: string | null;
}

export interface ProviderVaultServerStore {
  readonly mode: ProviderVaultStoreMode;
  getEnvelope: (ownerId: string) => Promise<ProviderVaultEnvelopeV1 | null>;
  putEnvelope: (
    ownerId: string,
    envelope: ProviderVaultEnvelopeV1,
    options?: ProviderVaultWriteOptions,
  ) => Promise<void>;
  deleteEnvelope: (ownerId: string) => Promise<boolean>;
  getLegacyPlaintext?: (ownerId: string) => Promise<Record<string, unknown> | null>;
  ping?: () => Promise<boolean>;
}

/**
 * Bounded in-memory vault store strictly for local automated unit and HTTP tests.
 * Never wired automatically in production runtimes.
 */
export class InMemoryProviderVaultServerStore implements ProviderVaultServerStore {
  readonly mode: ProviderVaultStoreMode = 'in-memory';
  private readonly envelopes = new Map<string, ProviderVaultEnvelopeV1>();
  private readonly legacyPlaintext = new Map<string, Record<string, unknown>>();
  private readonly maxEntries: number;

  constructor(maxEntries = 1024) {
    this.maxEntries = Math.max(8, Math.min(10_000, Math.floor(maxEntries)));
  }

  seedLegacyPlaintext(ownerId: string, doc: Record<string, unknown>): void {
    if (!this.legacyPlaintext.has(ownerId) && this.legacyPlaintext.size >= this.maxEntries) {
      const oldest = this.legacyPlaintext.keys().next();
      if (!oldest.done) this.legacyPlaintext.delete(oldest.value);
    }
    this.legacyPlaintext.set(ownerId, stripUnsafeKeysDeep(structuredClone(doc)));
  }

  async getEnvelope(ownerId: string): Promise<ProviderVaultEnvelopeV1 | null> {
    const found = this.envelopes.get(ownerId);
    return found ? structuredClone(found) : null;
  }

  async putEnvelope(
    ownerId: string,
    envelope: ProviderVaultEnvelopeV1,
    options: ProviderVaultWriteOptions = {},
  ): Promise<void> {
    const existing = this.envelopes.get(ownerId) ?? null;
    if (options.expectedUpdatedAt !== undefined) {
      const actualUpdatedAt = existing ? existing.updatedAt : null;
      if (actualUpdatedAt !== options.expectedUpdatedAt) {
        throw new ProviderVaultConcurrencyError();
      }
    }
    if (!this.envelopes.has(ownerId) && this.envelopes.size >= this.maxEntries) {
      const oldest = this.envelopes.keys().next();
      if (!oldest.done) this.envelopes.delete(oldest.value);
    }
    this.envelopes.set(ownerId, structuredClone(envelope));
  }

  async deleteEnvelope(ownerId: string): Promise<boolean> {
    return this.envelopes.delete(ownerId);
  }

  async getLegacyPlaintext(ownerId: string): Promise<Record<string, unknown> | null> {
    const found = this.legacyPlaintext.get(ownerId);
    if (!found || !isPlainRecord(found)) return null;
    return structuredClone(found);
  }

  async ping(): Promise<boolean> {
    return true;
  }
}

export interface UpstashProviderVaultServerStoreOptions {
  url: string;
  token: string;
  prefix?: string;
  timeoutMs?: number;
  maxResponseBytes?: number;
  fetchImpl?: typeof fetch;
}

const MAX_ENVELOPE_JSON_BYTES = PROVIDER_VAULT_MAX_CIPHERTEXT_BYTES + 8 * 1024;

const PUT_ENVELOPE_CAS_SCRIPT = [
  "local raw = redis.call('GET', KEYS[1])",
  'local expectedMode = ARGV[1]',
  'local expectedUpdatedAt = ARGV[2]',
  'local nextJson = ARGV[3]',
  "if expectedMode == 'match' then",
  '  if not raw then',
  "    if expectedUpdatedAt ~= '' then",
  '      return -1',
  '    end',
  '  else',
  '    local ok, decoded = pcall(cjson.decode, raw)',
  "    if not ok or type(decoded) ~= 'table' then",
  '      return -2',
  '    end',
  "    local actualUpdatedAt = decoded['updatedAt']",
  "    if type(actualUpdatedAt) ~= 'string' then",
  "      actualUpdatedAt = ''",
  '    end',
  "    if expectedUpdatedAt == '' or actualUpdatedAt ~= expectedUpdatedAt then",
  '      return -1',
  '    end',
  '  end',
  'end',
  "redis.call('SET', KEYS[1], nextJson)",
  'return 1',
].join('\n');

function validateUpstashRestUrl(raw: string): string {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new TypeError('Upstash Redis REST URL is invalid.');
  }
  if (
    parsed.protocol !== 'https:' ||
    !parsed.hostname ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  ) {
    throw new TypeError('Upstash Redis REST URL must be HTTPS without credentials, query or fragment.');
  }
  return parsed.toString().replace(/\/$/, '');
}

function hashVaultOwnerKey(prefix: string, ownerId: string): string {
  const digest = createHash('sha256').update(ownerId).digest('hex');
  return `${prefix}:${digest}`;
}

/**
 * Shared durable Provider Vault store backed by Upstash Redis REST.
 * Requires zero Firebase IAM or GCP service account credentials, while
 * preserving encrypted-only AES-256-GCM envelopes, atomic CAS writes,
 * and fail-closed outage handling.
 */
export class UpstashProviderVaultServerStore implements ProviderVaultServerStore {
  readonly mode: ProviderVaultStoreMode = 'upstash-redis';
  private readonly url: string;
  private readonly token: string;
  private readonly prefix: string;
  private readonly timeoutMs: number;
  private readonly maxResponseBytes: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: UpstashProviderVaultServerStoreOptions) {
    this.url = validateUpstashRestUrl(options.url);
    if (typeof options.token !== 'string' || options.token.trim().length < 16 || /[\r\n]/.test(options.token)) {
      throw new TypeError('Upstash Redis REST token is invalid.');
    }
    const timeoutMs = options.timeoutMs ?? 2_000;
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 10_000) {
      throw new RangeError('timeoutMs must be between 100 and 10000.');
    }
    const maxResponseBytes = options.maxResponseBytes ?? 64 * 1024;
    if (!Number.isSafeInteger(maxResponseBytes) || maxResponseBytes < 8 * 1024 || maxResponseBytes > 512 * 1024) {
      throw new RangeError('maxResponseBytes must be between 8 KiB and 512 KiB.');
    }
    this.token = options.token.trim();
    this.prefix = (options.prefix ?? 'mungil:vault:v1').replace(/[^a-zA-Z0-9:_-]/g, '').slice(0, 48) || 'mungil:vault:v1';
    this.timeoutMs = timeoutMs;
    this.maxResponseBytes = maxResponseBytes;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private async command<T>(command: unknown[]): Promise<T> {
    let response: Response;
    try {
      response = await this.fetchImpl(this.url, {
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
    } catch {
      throw new ProviderVaultStoreUnavailableError('Personal provider vault storage could not be reached.');
    }

    if (!response.ok) {
      throw new ProviderVaultStoreUnavailableError(`Personal provider vault storage returned HTTP ${response.status}.`);
    }

    let raw: string;
    try {
      raw = (await readBoundedResponseText(response, this.maxResponseBytes, {
        checkContentLength: true,
        emptyIfNoBody: false,
        onExceedError: () => new ProviderVaultStoreUnavailableError('Provider vault backend response exceeds size limit.'),
      })) ?? '';
    } catch (error) {
      if (error instanceof ProviderVaultStoreUnavailableError) throw error;
      throw new ProviderVaultStoreUnavailableError('Failed to read provider vault storage response.');
    }

    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      throw new ProviderVaultStoreUnavailableError('Provider vault storage returned invalid JSON.');
    }

    if (!isPlainRecord(payload) || !('result' in payload)) {
      throw new ProviderVaultStoreUnavailableError('Provider vault storage returned an unexpected response.');
    }
    if ('error' in payload && typeof payload.error === 'string') {
      throw new ProviderVaultStoreUnavailableError('Provider vault storage rejected a persistence command.');
    }
    return payload.result as T;
  }

  async getEnvelope(ownerId: string): Promise<ProviderVaultEnvelopeV1 | null> {
    if (!isValidVaultOwnerId(ownerId)) {
      throw new ProviderVaultCryptoError('VAULT_INVALID_OWNER', 'Invalid vault owner identifier.', 400);
    }
    const key = hashVaultOwnerKey(this.prefix, ownerId);
    const raw = await this.command<unknown>(['GET', key]);
    if (raw === null || raw === undefined) return null;
    if (typeof raw !== 'string') {
      throw new ProviderVaultCryptoError('VAULT_MALFORMED_ENVELOPE', 'Stored vault record is malformed.', 500);
    }
    if (Buffer.byteLength(raw, 'utf8') > MAX_ENVELOPE_JSON_BYTES) {
      throw new ProviderVaultCryptoError('VAULT_MALFORMED_ENVELOPE', 'Stored vault record exceeds size limit.', 500);
    }
    let parsed: unknown;
    try {
      parsed = stripUnsafeKeysDeep(JSON.parse(raw));
    } catch {
      throw new ProviderVaultCryptoError('VAULT_MALFORMED_ENVELOPE', 'Stored vault record is not valid JSON.', 500);
    }
    return validateEncryptedEnvelopeStructure(parsed, ownerId);
  }

  async putEnvelope(
    ownerId: string,
    envelope: ProviderVaultEnvelopeV1,
    options: ProviderVaultWriteOptions = {},
  ): Promise<void> {
    if (!isValidVaultOwnerId(ownerId)) {
      throw new ProviderVaultCryptoError('VAULT_INVALID_OWNER', 'Invalid vault owner identifier.', 400);
    }
    const validated = validateEncryptedEnvelopeStructure(envelope, ownerId);
    const serialized = JSON.stringify(validated);
    if (Buffer.byteLength(serialized, 'utf8') > MAX_ENVELOPE_JSON_BYTES) {
      throw new ProviderVaultCryptoError('VAULT_SECRETS_TOO_LARGE', 'Encrypted vault envelope exceeds storage bound.', 413);
    }

    const expectedMode = options.expectedUpdatedAt !== undefined ? 'match' : 'any';
    const expectedUpdatedAt = typeof options.expectedUpdatedAt === 'string' ? options.expectedUpdatedAt : '';
    const key = hashVaultOwnerKey(this.prefix, ownerId);

    const code = await this.command<unknown>([
      'EVAL',
      PUT_ENVELOPE_CAS_SCRIPT,
      '1',
      key,
      expectedMode,
      expectedUpdatedAt,
      serialized,
    ]);
    const numericCode = Number(code);
    if (numericCode === 1) return;
    if (numericCode === -1) {
      throw new ProviderVaultConcurrencyError();
    }
    if (numericCode === -2) {
      throw new ProviderVaultCryptoError('VAULT_MALFORMED_ENVELOPE', 'Existing stored vault envelope is corrupted.', 500);
    }
    throw new ProviderVaultStoreUnavailableError('Provider vault storage returned an invalid write state.');
  }

  async deleteEnvelope(ownerId: string): Promise<boolean> {
    if (!isValidVaultOwnerId(ownerId)) {
      throw new ProviderVaultCryptoError('VAULT_INVALID_OWNER', 'Invalid vault owner identifier.', 400);
    }
    const key = hashVaultOwnerKey(this.prefix, ownerId);
    const deletedCount = await this.command<unknown>(['DEL', key]);
    return Number(deletedCount) > 0;
  }

  async ping(): Promise<boolean> {
    try {
      const reply = await this.command<string>(['PING']);
      return String(reply).toUpperCase() === 'PONG';
    } catch {
      return false;
    }
  }
}

export function createProductionProviderVaultStore(env: NodeJS.ProcessEnv): UpstashProviderVaultServerStore | null {
  const url = env.MUNGIL_REDIS_REST_URL?.trim();
  const token = env.MUNGIL_REDIS_REST_TOKEN?.trim();
  if (!url && !token) return null;
  if (!url || !token) {
    throw new Error('Both MUNGIL_REDIS_REST_URL and MUNGIL_REDIS_REST_TOKEN must be configured.');
  }
  return new UpstashProviderVaultServerStore({ url, token });
}

