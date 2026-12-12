import { LMStudioClient, rawFunctionTool, type ChatMessageInput, type FileHandle, type Tool } from '@lmstudio/sdk';
import { clampFiniteNumber, sanitizeSafeErrorMessage, stripControlChars } from './serverSafety.ts';

export const LM_STUDIO_DEFAULT_ENDPOINT = 'http://127.0.0.1:1234';
export const LM_STUDIO_SDK_VERSION = '2.1.0';
export const LM_STUDIO_MAX_MESSAGES = 64;
export const LM_STUDIO_MAX_MESSAGE_CHARS = 32_768;
export const LM_STUDIO_MAX_OUTPUT_TOKENS = 8_192;
export const LM_STUDIO_MAX_RESPONSE_BYTES = 256 * 1024;
export const LM_STUDIO_MAX_MODELS = 64;
export const LM_STUDIO_MAX_EMBED_INPUTS = 16;
export const LM_STUDIO_MAX_EMBED_CHARS = 8_192;
export const LM_STUDIO_MAX_TOKENIZE_CHARS = 16_384;
export const LM_STUDIO_MAX_IMAGES = 4;
export const LM_STUDIO_MAX_IMAGE_BASE64_CHARS = 2_800_000;
export const LM_STUDIO_MAX_ACT_ROUNDS = 4;
export const LM_STUDIO_PROBE_TIMEOUT_MS = 5_000;
export const LM_STUDIO_DEFAULT_TIMEOUT_MS = 20_000;

/** Validate provider embeddings without silently dropping rows or corrupting vector dimensions. */
function normalizeEmbeddingVectors(rows: unknown, expectedCount: number): number[][] {
  if (!Number.isSafeInteger(expectedCount) || expectedCount < 1 ||
      expectedCount > LM_STUDIO_MAX_EMBED_INPUTS ||
      !Array.isArray(rows) || rows.length !== expectedCount) {
    throw new Error('LM Studio returned an unexpected number of embedding vectors.');
  }

  let dimensions = 0;
  const vectors: number[][] = [];
  for (const row of rows) {
    const vector = row && typeof row === 'object' && 'embedding' in row
      ? (row as { embedding?: unknown }).embedding
      : row;
    if (!Array.isArray(vector) || vector.length === 0 || vector.length > 32_768) {
      throw new Error('LM Studio returned an invalid embedding vector.');
    }

    if (dimensions === 0) dimensions = vector.length;
    if (vector.length !== dimensions) {
      throw new Error('LM Studio returned inconsistent or non-finite embedding values.');
    }

    // An indexed loop also rejects sparse arrays; Array#some skips holes.
    const normalized = new Array<number>(vector.length);
    for (let index = 0; index < vector.length; index += 1) {
      const value: unknown = vector[index];
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new Error('LM Studio returned inconsistent or non-finite embedding values.');
      }
      normalized[index] = value;
    }
    vectors.push(normalized);
  }
  return vectors;
}

export interface LmStudioValidatedEndpoint {
  wsUrl: string;
  httpUrl: string;
  inputProtocol: 'http:' | 'https:' | 'ws:' | 'wss:';
  hostname: string;
  isLoopback: boolean;
  isPrivateNetwork: boolean;
}

export interface LmStudioEndpointValidationOptions {
  allowPrivateNetwork?: boolean;
  allowInsecureLoopback?: boolean;
  env?: Record<string, string | undefined>;
}

export interface LmStudioMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
}

export interface LmStudioImageAttachment {
  fileName: string;
  mimeType?: 'image/png' | 'image/jpeg' | 'image/webp';
  base64: string;
}

export interface LmStudioModelSummary {
  modelKey: string;
  identifier: string;
  displayName: string;
  type: 'llm' | 'embedding' | 'decision' | 'unknown';
  loaded: boolean;
  format?: string;
  sizeBytes?: number;
  paramsString?: string;
  architecture?: string;
  quantizationName?: string;
  vision?: boolean;
  trainedForToolUse?: boolean;
  maxContextLength?: number;
  contextLength?: number;
}

export interface LmStudioProbeResult {
  ok: boolean;
  reachable: boolean;
  provider: 'lm-studio';
  transport: 'sdk-ws' | 'http-openai' | 'offline';
  sdkVersion: string;
  endpoint: string;
  lmStudioVersion?: string;
  loadedModels: LmStudioModelSummary[];
  downloadedModels: LmStudioModelSummary[];
  capabilities: {
    chat: boolean;
    structuredJson: boolean;
    streaming: boolean;
    embeddings: boolean;
    tokenization: boolean;
    modelManagement: boolean;
    toolCalling: boolean;
    vision: boolean;
  };
  error?: string;
}

export interface LmStudioLoadResult {
  ok: true;
  provider: 'lm-studio';
  model: LmStudioModelSummary;
}

export interface LmStudioCompletionResult {
  provider: 'lm-studio';
  transport: 'sdk-ws' | 'http-openai';
  model: string;
  text: string;
  reasoningContent?: string;
  stats?: {
    stopReason?: string;
    predictedTokensCount?: number;
    promptTokensCount?: number;
    totalTokensCount?: number;
    tokensPerSecond?: number;
    timeToFirstTokenSec?: number;
  };
}

export interface LmStudioTokenizeResult {
  provider: 'lm-studio';
  model: string;
  tokenCount: number;
  tokens: number[];
}

export interface LmStudioEmbeddingResult {
  provider: 'lm-studio';
  transport: 'sdk-ws' | 'http-openai';
  model: string;
  dimensions: number;
  embeddings: number[][];
}

export interface LmStudioToolSpec {
  name: string;
  description: string;
  parametersJsonSchema: Record<string, unknown>;
  execute: (params: Record<string, unknown>) => unknown | Promise<unknown>;
}

export interface LmStudioActResult {
  provider: 'lm-studio';
  model: string;
  rounds: number;
  totalExecutionTimeSeconds: number;
  messages: Array<{ role: string; text: string }>;
  finalText: string;
}

export interface LmStudioSdkModelHandle {
  identifier?: string;
  modelKey?: string;
  displayName?: string;
  respond: (chat: unknown, opts?: Record<string, unknown>) => AsyncIterable<{ content?: string; reasoningType?: string }> & Promise<{
    content?: string;
    nonReasoningContent?: string;
    reasoningContent?: string;
    stats?: Record<string, unknown>;
  }> & { cancel?: () => Promise<void>; result?: () => Promise<{ content?: string; nonReasoningContent?: string; reasoningContent?: string; stats?: Record<string, unknown> }> };
  act?: (chat: unknown, tools: Tool[], opts?: Record<string, unknown>) => Promise<{ rounds: number; totalExecutionTimeSeconds: number }>;
  tokenize?: (inputString: string) => Promise<number[]>;
  countTokens?: (inputString: string) => Promise<number>;
  getContextLength?: () => Promise<number>;
  getModelInfo?: () => Promise<Record<string, unknown> | undefined>;
}

export interface LmStudioSdkClientLike {
  llm: {
    listLoaded: () => Promise<Array<Record<string, unknown>>>;
    model: (identifier?: string) => Promise<LmStudioSdkModelHandle>;
    load: (modelKey: string, opts?: Record<string, unknown>) => Promise<Record<string, unknown>>;
    unload: (identifier: string) => Promise<void>;
  };
  embedding: {
    model: (identifier?: string) => Promise<{
      identifier?: string;
      embed: (input: string | string[]) => Promise<{ embedding: number[] } | Array<{ embedding: number[] }>>;
      getModelInfo?: () => Promise<Record<string, unknown> | undefined>;
    }>;
  };
  system: {
    listDownloadedModels: () => Promise<Array<Record<string, unknown>>>;
    getLMStudioVersion?: () => Promise<{ version: string; build: number }>;
  };
  files: {
    prepareImageBase64: (fileName: string, contentBase64: string) => Promise<FileHandle>;
  };
  [Symbol.asyncDispose]?: () => Promise<void>;
}

export type LmStudioClientFactory = (opts: { baseUrl: string; apiToken?: string }) => LmStudioSdkClientLike;

function defaultClientFactory(opts: { baseUrl: string; apiToken?: string }): LmStudioSdkClientLike {
  return new LMStudioClient({
    baseUrl: opts.baseUrl,
    ...(opts.apiToken ? { apiToken: opts.apiToken } : {}),
    verboseErrorMessages: false,
  }) as unknown as LmStudioSdkClientLike;
}

function parseIpv4Octets(hostname: string): number[] | null {
  const parts = hostname.split('.');
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    octets.push(n);
  }
  return octets;
}

function normalizeHost(rawHostname: string): string {
  return rawHostname.toLowerCase().replace(/^\[|\]$/g, '');
}

function isBlockedSpecialAddress(host: string): boolean {
  if (!host || host === '0.0.0.0' || host === '::' || host === '::0') return true;
  if (host.includes(':')) {
    // The fe00::/8 block is reserved/non-global, including link-local and site-local ranges.
    if (host.startsWith('fe') || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('ff') || host.includes('::ffff:')) {
      return true;
    }
  }
  const octets = parseIpv4Octets(host);
  if (octets) {
    const [a, b] = octets;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true; // Cloud link-local metadata address range
    if (a !== undefined && a >= 224) return true; // Multicast & reserved
  }
  return false;
}

function isLoopbackHostname(host: string): boolean {
  if (host === 'localhost' || host === '::1' || host.endsWith('.localhost')) return true;
  const octets = parseIpv4Octets(host);
  return Boolean(octets && octets[0] === 127);
}

function isPrivateRfc1918Ipv4(host: string): boolean {
  const octets = parseIpv4Octets(host);
  if (!octets) return false;
  const [a, b] = octets;
  return a === 10 || (a === 172 && b !== undefined && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

export function isHostedCloudEnvironment(env: Record<string, string | undefined> = process.env): boolean {
  if (env.VERCEL === '1' || env.VERCEL === 'true') return true;
  return env.NODE_ENV === 'production' && env.LM_STUDIO_ALLOW_INSECURE_LOCAL !== 'true';
}

/**
 * Validates and normalizes an LM Studio server origin into canonical WebSocket (`ws`/`wss`)
 * and OpenAI-compatible HTTP (`http`/`https`) base URLs without credentials, queries, or paths.
 */
export function validateLmStudioEndpoint(
  rawUrl: string | undefined,
  options: LmStudioEndpointValidationOptions = {},
): LmStudioValidatedEndpoint {
  const env = options.env ?? process.env;
  const candidate = (rawUrl?.trim() || env.LM_STUDIO_WS_URL?.trim() || env.LM_STUDIO_BASE_URL?.trim() || LM_STUDIO_DEFAULT_ENDPOINT).trim();
  if (!candidate || candidate.length > 512) {
    throw new Error('LM Studio endpoint URL is empty or too long.');
  }
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('LM Studio endpoint URL is invalid.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:' && parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') {
    throw new Error('LM Studio endpoint must use http, https, ws, or wss.');
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error('Credentials, query strings, and fragments are not allowed in the LM Studio URL.');
  }
  if (parsed.pathname && parsed.pathname !== '/') {
    throw new Error('Use only the LM Studio server origin without an API path.');
  }
  const host = normalizeHost(parsed.hostname);
  if (!host || isBlockedSpecialAddress(host)) {
    throw new Error('LM Studio host address is not permitted.');
  }
  if (parsed.port) {
    const portNum = Number(parsed.port);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65_535) {
      throw new Error('LM Studio port is out of range.');
    }
  }

  const isLoopback = isLoopbackHostname(host);
  const isPrivateNetwork = isPrivateRfc1918Ipv4(host);
  const isTls = parsed.protocol === 'https:' || parsed.protocol === 'wss:';
  const hosted = isHostedCloudEnvironment(env);

  if (hosted) {
    if (!isTls || isLoopback || isPrivateNetwork) {
      throw new Error('Hosted deployments require a public TLS (https:// or wss://) LM Studio endpoint.');
    }
  } else if (!isTls) {
    const allowLoopback = options.allowInsecureLoopback !== false;
    const allowPrivate = options.allowPrivateNetwork === true || env.LM_STUDIO_ALLOW_PRIVATE_NETWORK === 'true';
    if (isLoopback) {
      if (!allowLoopback) {
        throw new Error('Insecure loopback access is disabled.');
      }
    } else if (isPrivateNetwork) {
      if (!allowPrivate) {
        throw new Error('Plain HTTP/WS to a private LAN host requires explicit opt-in.');
      }
    } else {
      throw new Error('Plain HTTP/WS is only permitted for loopback or opted-in private LAN hosts.');
    }
  }

  const hostWithPort = parsed.host.toLowerCase();
  const wsProtocol = isTls ? 'wss:' : 'ws:';
  const httpProtocol = isTls ? 'https:' : 'http:';
  return {
    wsUrl: `${wsProtocol}//${hostWithPort}`,
    httpUrl: `${httpProtocol}//${hostWithPort}`,
    inputProtocol: parsed.protocol,
    hostname: host,
    isLoopback,
    isPrivateNetwork,
  };
}

export function normalizeLmStudioToken(rawToken?: string | null, env: Record<string, string | undefined> = process.env): string | undefined {
  const value = (rawToken ?? env.LM_STUDIO_API_TOKEN)?.trim();
  if (!value) return undefined;
  if (value.length > 4_096 || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new Error('LM Studio API token contains invalid characters or exceeds length limits.');
  }
  return value;
}

export function validateLmStudioModelKey(modelKey: unknown, required = true): string | undefined {
  if (modelKey === undefined || modelKey === null || modelKey === '') {
    if (required) throw new Error('LM Studio model identifier is required.');
    return undefined;
  }
  if (typeof modelKey !== 'string') {
    throw new Error('LM Studio model identifier must be a string.');
  }
  const trimmed = modelKey.trim();
  if (!trimmed) {
    if (required) throw new Error('LM Studio model identifier is required.');
    return undefined;
  }
  if (trimmed.length > 256 || /[\u0000-\u001f\u007f]/.test(trimmed)) {
    throw new Error('LM Studio model identifier is invalid.');
  }
  return trimmed;
}

function sanitizeMessages(messages: unknown): LmStudioMessage[] {
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > LM_STUDIO_MAX_MESSAGES) {
    throw new Error(`Messages must contain between 1 and ${LM_STUDIO_MAX_MESSAGES} entries.`);
  }
  const allowedRoles = new Set(['system', 'user', 'assistant', 'tool']);
  return messages.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error('Each chat message must be an object.');
    }
    const record = item as { role?: unknown; content?: unknown };
    const role = typeof record.role === 'string' ? record.role : '';
    if (!allowedRoles.has(role)) {
      throw new Error('Unsupported chat message role.');
    }
    if (typeof record.content !== 'string') {
      throw new Error('Chat message content must be a string.');
    }
    const content = stripControlChars(record.content, true);
    if (Array.from(content).length > LM_STUDIO_MAX_MESSAGE_CHARS) {
      throw new Error(`Chat message exceeds ${LM_STUDIO_MAX_MESSAGE_CHARS} characters.`);
    }
    return {
      role: role as LmStudioMessage['role'],
      content,
    };
  });
}

function sanitizeImages(images: unknown): LmStudioImageAttachment[] {
  if (images === undefined || images === null) return [];
  if (!Array.isArray(images) || images.length > LM_STUDIO_MAX_IMAGES) {
    throw new Error(`At most ${LM_STUDIO_MAX_IMAGES} images can be attached per request.`);
  }
  return images.map((item, idx) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error('Each image attachment must be an object.');
    }
    const record = item as { fileName?: unknown; base64?: unknown; mimeType?: unknown };
    let base64Raw = typeof record.base64 === 'string' ? record.base64.trim() : '';
    const dataUrlMatch = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(base64Raw);
    let mimeType: LmStudioImageAttachment['mimeType'] = 'image/png';
    if (dataUrlMatch) {
      mimeType = dataUrlMatch[1]!.toLowerCase() as LmStudioImageAttachment['mimeType'];
      base64Raw = dataUrlMatch[2]!;
    } else if (typeof record.mimeType === 'string' && (record.mimeType === 'image/png' || record.mimeType === 'image/jpeg' || record.mimeType === 'image/webp')) {
      mimeType = record.mimeType;
    }
    if (!base64Raw || base64Raw.length > LM_STUDIO_MAX_IMAGE_BASE64_CHARS || !/^[A-Za-z0-9+/=]+$/.test(base64Raw)) {
      throw new Error('Image attachment base64 payload is invalid or too large.');
    }
    const ext = mimeType === 'image/jpeg' ? 'jpg' : mimeType === 'image/webp' ? 'webp' : 'png';
    const rawName = typeof record.fileName === 'string' ? record.fileName.replace(/[^A-Za-z0-9._-]/g, '').slice(0, 64) : '';
    return {
      fileName: rawName || `mungil-image-${idx + 1}.${ext}`,
      mimeType,
      base64: base64Raw,
    };
  });
}

function mapDownloadedModel(raw: Record<string, unknown>, loadedSet: Set<string>): LmStudioModelSummary {
  const modelKey = typeof raw.modelKey === 'string' ? raw.modelKey : String(raw.path ?? raw.displayName ?? 'unknown');
  const quantObj = raw.quantization && typeof raw.quantization === 'object' ? raw.quantization as { name?: unknown } : undefined;
  const rawType = raw.type;
  const type: LmStudioModelSummary['type'] =
    rawType === 'llm' || rawType === 'embedding' || rawType === 'decision' ? rawType : 'unknown';
  return {
    modelKey,
    identifier: modelKey,
    displayName: typeof raw.displayName === 'string' ? raw.displayName : modelKey,
    type,
    loaded: loadedSet.has(modelKey),
    ...(typeof raw.format === 'string' ? { format: raw.format } : {}),
    ...(typeof raw.sizeBytes === 'number' && Number.isFinite(raw.sizeBytes) ? { sizeBytes: raw.sizeBytes } : {}),
    ...(typeof raw.paramsString === 'string' ? { paramsString: raw.paramsString } : {}),
    ...(typeof raw.architecture === 'string' ? { architecture: raw.architecture } : {}),
    ...(typeof quantObj?.name === 'string' ? { quantizationName: quantObj.name } : {}),
    ...(typeof raw.vision === 'boolean' ? { vision: raw.vision } : {}),
    ...(typeof raw.trainedForToolUse === 'boolean' ? { trainedForToolUse: raw.trainedForToolUse } : {}),
    ...(typeof raw.maxContextLength === 'number' && Number.isFinite(raw.maxContextLength) ? { maxContextLength: raw.maxContextLength } : {}),
  };
}

function mapLoadedModel(raw: Record<string, unknown>): LmStudioModelSummary {
  const identifier = typeof raw.identifier === 'string' ? raw.identifier : typeof raw.modelKey === 'string' ? raw.modelKey : 'loaded-model';
  const modelKey = typeof raw.modelKey === 'string' ? raw.modelKey : identifier;
  const rawType = raw.type;
  const type: LmStudioModelSummary['type'] =
    rawType === 'llm' || rawType === 'embedding' || rawType === 'decision' ? rawType : 'llm';
  return {
    modelKey,
    identifier,
    displayName: typeof raw.displayName === 'string' ? raw.displayName : identifier,
    type,
    loaded: true,
    ...(typeof raw.format === 'string' ? { format: raw.format } : {}),
    ...(typeof raw.sizeBytes === 'number' && Number.isFinite(raw.sizeBytes) ? { sizeBytes: raw.sizeBytes } : {}),
    ...(typeof raw.vision === 'boolean' ? { vision: raw.vision } : {}),
    ...(typeof raw.trainedForToolUse === 'boolean' ? { trainedForToolUse: raw.trainedForToolUse } : {}),
    ...(typeof raw.maxContextLength === 'number' && Number.isFinite(raw.maxContextLength) ? { maxContextLength: raw.maxContextLength } : {}),
    ...(typeof raw.contextLength === 'number' && Number.isFinite(raw.contextLength) ? { contextLength: raw.contextLength } : {}),
  };
}

async function readBoundedResponseText(response: Response, maxBytes: number): Promise<string | null> {
  if (!response.body) {
    const text = await response.text();
    return Buffer.byteLength(text, 'utf8') <= maxBytes ? text : null;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel('response size limit exceeded').catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

function combineSignals(parentSignal: AbortSignal | undefined, timeoutMs: number): {
  signal: AbortSignal;
  cleanup: () => void;
  wasTimedOut: () => boolean;
} {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error(`LM Studio request timed out after ${timeoutMs}ms.`));
  }, timeoutMs);
  const onParentAbort = () => {
    controller.abort(parentSignal?.reason ?? new Error('Request aborted.'));
  };
  if (parentSignal) {
    if (parentSignal.aborted) {
      onParentAbort();
    } else {
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      if (parentSignal) parentSignal.removeEventListener('abort', onParentAbort);
    },
    wasTimedOut: () => timedOut,
  };
}

async function runWithTimeout<T>(
  work: Promise<T>,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<T> {
  if (signal?.aborted) {
    throw new Error('Request aborted.');
  }
  return await new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(`LM Studio operation timed out after ${timeoutMs}ms.`));
    }, timeoutMs);
    const onAbort = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error('LM Studio operation was cancelled.'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    work.then(
      (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}

async function withSdkClient<T>(
  endpoint: LmStudioValidatedEndpoint,
  apiToken: string | undefined,
  clientFactory: LmStudioClientFactory,
  fn: (client: LmStudioSdkClientLike) => Promise<T>,
): Promise<T> {
  const client = clientFactory({ baseUrl: endpoint.wsUrl, apiToken });
  try {
    return await fn(client);
  } finally {
    await client[Symbol.asyncDispose]?.().catch(() => undefined);
  }
}

export async function probeLmStudioServer(opts: {
  endpointUrl?: string;
  apiToken?: string;
  allowPrivateNetwork?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  clientFactory?: LmStudioClientFactory;
} = {}): Promise<LmStudioProbeResult> {
  const env = opts.env ?? process.env;
  const endpoint = validateLmStudioEndpoint(opts.endpointUrl, {
    allowPrivateNetwork: opts.allowPrivateNetwork,
    env,
  });
  const token = normalizeLmStudioToken(opts.apiToken, env);
  const timeoutMs = clampFiniteNumber(opts.timeoutMs, 1_000, 30_000, LM_STUDIO_PROBE_TIMEOUT_MS);
  const clientFactory = opts.clientFactory ?? defaultClientFactory;
  const fetchImpl = opts.fetchImpl ?? fetch;

  try {
    return await runWithTimeout(
      withSdkClient(endpoint, token, clientFactory, async (client) => {
        const [loadedSettled, downloadedSettled, versionSettled] = await Promise.allSettled([
          client.llm.listLoaded(),
          client.system.listDownloadedModels(),
          client.system.getLMStudioVersion?.() ?? Promise.resolve(undefined),
        ]);
        if (loadedSettled.status === 'rejected' && downloadedSettled.status === 'rejected') {
          throw loadedSettled.reason ?? downloadedSettled.reason ?? new Error('LM Studio SDK WebSocket endpoint unreachable.');
        }
        const loadedRaw = loadedSettled.status === 'fulfilled' ? loadedSettled.value : [];
        const downloadedRaw = downloadedSettled.status === 'fulfilled' ? downloadedSettled.value : [];
        const versionInfo = versionSettled.status === 'fulfilled' ? versionSettled.value : undefined;
        const loadedModels = loadedRaw.slice(0, LM_STUDIO_MAX_MODELS).map(mapLoadedModel);
        const loadedKeys = new Set(loadedModels.map((m) => m.modelKey));
        const downloadedModels = downloadedRaw
          .slice(0, LM_STUDIO_MAX_MODELS)
          .map((item) => mapDownloadedModel(item, loadedKeys));
        const hasVision = loadedModels.some((m) => m.vision) || downloadedModels.some((m) => m.vision);
        const hasToolUse = loadedModels.some((m) => m.trainedForToolUse) || downloadedModels.some((m) => m.trainedForToolUse);
        const hasEmbeddings = downloadedModels.some((m) => m.type === 'embedding');
        return {
          ok: true,
          reachable: true,
          provider: 'lm-studio',
          transport: 'sdk-ws',
          sdkVersion: LM_STUDIO_SDK_VERSION,
          endpoint: endpoint.wsUrl,
          ...(versionInfo?.version ? { lmStudioVersion: `${versionInfo.version} (build ${versionInfo.build})` } : {}),
          loadedModels,
          downloadedModels,
          capabilities: {
            chat: true,
            structuredJson: true,
            streaming: true,
            embeddings: hasEmbeddings || downloadedModels.length > 0,
            tokenization: true,
            modelManagement: true,
            toolCalling: hasToolUse || true,
            vision: hasVision,
          },
        };
      }),
      timeoutMs,
      opts.signal,
    );
  } catch (sdkErr) {
    if (opts.signal?.aborted) {
      return {
        ok: false,
        reachable: false,
        provider: 'lm-studio',
        transport: 'offline',
        sdkVersion: LM_STUDIO_SDK_VERSION,
        endpoint: endpoint.wsUrl,
        loadedModels: [],
        downloadedModels: [],
        capabilities: {
          chat: false,
          structuredJson: false,
          streaming: false,
          embeddings: false,
          tokenization: false,
          modelManagement: false,
          toolCalling: false,
          vision: false,
        },
        error: 'Probe cancelled.',
      };
    }

    if (endpoint.inputProtocol === 'http:' || endpoint.inputProtocol === 'https:') {
      const { signal, cleanup } = combineSignals(opts.signal, timeoutMs);
      try {
        const headers: Record<string, string> = { Accept: 'application/json' };
        if (token) headers.Authorization = `Bearer ${token}`;
        const response = await fetchImpl(`${endpoint.httpUrl}/v1/models`, {
          method: 'GET',
          headers,
          signal,
        });
        if (response.ok) {
          const text = await readBoundedResponseText(response, LM_STUDIO_MAX_RESPONSE_BYTES);
          if (text !== null) {
            const parsed = JSON.parse(text) as { data?: Array<{ id?: unknown }> };
            const models = Array.isArray(parsed.data)
              ? parsed.data
                .map((m) => (typeof m?.id === 'string' ? m.id.trim() : ''))
                .filter(Boolean)
                .slice(0, LM_STUDIO_MAX_MODELS)
                .map((id): LmStudioModelSummary => ({
                  modelKey: id,
                  identifier: id,
                  displayName: id,
                  type: 'llm',
                  loaded: true,
                }))
              : [];
            return {
              ok: true,
              reachable: true,
              provider: 'lm-studio',
              transport: 'http-openai',
              sdkVersion: LM_STUDIO_SDK_VERSION,
              endpoint: endpoint.httpUrl,
              loadedModels: models,
              downloadedModels: models,
              capabilities: {
                chat: true,
                structuredJson: true,
                streaming: true,
                embeddings: true,
                tokenization: false,
                modelManagement: false,
                toolCalling: true,
                vision: false,
              },
            };
          }
        }
      } catch {
        // Fall through to structured offline result.
      } finally {
        cleanup();
      }
    }

    return {
      ok: false,
      reachable: false,
      provider: 'lm-studio',
      transport: 'offline',
      sdkVersion: LM_STUDIO_SDK_VERSION,
      endpoint: endpoint.wsUrl,
      loadedModels: [],
      downloadedModels: [],
      capabilities: {
        chat: false,
        structuredJson: false,
        streaming: false,
        embeddings: false,
        tokenization: false,
        modelManagement: false,
        toolCalling: false,
        vision: false,
      },
      error: sanitizeSafeErrorMessage(sdkErr, 'LM Studio server is not reachable at the configured endpoint.'),
    };
  }
}

export async function loadLmStudioModel(opts: {
  modelKey: string;
  identifier?: string;
  contextLength?: number;
  gpuRatio?: number;
  endpointUrl?: string;
  apiToken?: string;
  allowPrivateNetwork?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
  env?: Record<string, string | undefined>;
  clientFactory?: LmStudioClientFactory;
}): Promise<LmStudioLoadResult> {
  const env = opts.env ?? process.env;
  const modelKey = validateLmStudioModelKey(opts.modelKey, true)!;
  const identifier = opts.identifier ? validateLmStudioModelKey(opts.identifier, false) : undefined;
  const endpoint = validateLmStudioEndpoint(opts.endpointUrl, { allowPrivateNetwork: opts.allowPrivateNetwork, env });
  const token = normalizeLmStudioToken(opts.apiToken, env);
  const timeoutMs = clampFiniteNumber(opts.timeoutMs, 2_000, 120_000, 60_000);
  const clientFactory = opts.clientFactory ?? defaultClientFactory;
  const config: Record<string, unknown> = {};
  if (typeof opts.contextLength === 'number' && Number.isFinite(opts.contextLength)) {
    config.contextLength = Math.floor(clampFiniteNumber(opts.contextLength, 256, 32_768, 4_096));
  }
  if (typeof opts.gpuRatio === 'number' && Number.isFinite(opts.gpuRatio)) {
    config.gpu = { ratio: clampFiniteNumber(opts.gpuRatio, 0, 1, 1) };
  }

  const loaded = await runWithTimeout(
    withSdkClient(endpoint, token, clientFactory, async (client) => {
      const handle = await client.llm.load(modelKey, {
        ...(identifier ? { identifier } : {}),
        ...(Object.keys(config).length ? { config } : {}),
        ...(opts.signal ? { signal: opts.signal } : {}),
      });
      const info = typeof handle.getModelInfo === 'function'
        ? await (handle.getModelInfo as () => Promise<Record<string, unknown> | undefined>)().catch(() => undefined)
        : undefined;
      return mapLoadedModel({ ...handle, ...(info ?? {}) });
    }),
    timeoutMs,
    opts.signal,
  );
  return { ok: true, provider: 'lm-studio', model: loaded };
}

export async function unloadLmStudioModel(opts: {
  identifier: string;
  endpointUrl?: string;
  apiToken?: string;
  allowPrivateNetwork?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
  env?: Record<string, string | undefined>;
  clientFactory?: LmStudioClientFactory;
}): Promise<{ ok: true; provider: 'lm-studio'; unloaded: string }> {
  const env = opts.env ?? process.env;
  const identifier = validateLmStudioModelKey(opts.identifier, true)!;
  const endpoint = validateLmStudioEndpoint(opts.endpointUrl, { allowPrivateNetwork: opts.allowPrivateNetwork, env });
  const token = normalizeLmStudioToken(opts.apiToken, env);
  const timeoutMs = clampFiniteNumber(opts.timeoutMs, 1_000, 30_000, 10_000);
  const clientFactory = opts.clientFactory ?? defaultClientFactory;

  await runWithTimeout(
    withSdkClient(endpoint, token, clientFactory, async (client) => {
      await client.llm.unload(identifier);
    }),
    timeoutMs,
    opts.signal,
  );
  return { ok: true, provider: 'lm-studio', unloaded: identifier };
}

export async function completeLmStudioChat(opts: {
  messages: LmStudioMessage[];
  model?: string;
  endpointUrl?: string;
  apiToken?: string;
  allowPrivateNetwork?: boolean;
  maxTokens?: number;
  temperature?: number;
  structuredSchema?: Record<string, unknown>;
  schemaName?: string;
  images?: LmStudioImageAttachment[];
  onFragment?: (fragment: string, meta: { reasoningType?: string }) => void;
  timeoutMs?: number;
  signal?: AbortSignal;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  clientFactory?: LmStudioClientFactory;
}): Promise<LmStudioCompletionResult> {
  const env = opts.env ?? process.env;
  const endpoint = validateLmStudioEndpoint(opts.endpointUrl, { allowPrivateNetwork: opts.allowPrivateNetwork, env });
  const token = normalizeLmStudioToken(opts.apiToken, env);
  const messages = sanitizeMessages(opts.messages);
  const images = sanitizeImages(opts.images);
  const requestedModel = validateLmStudioModelKey(opts.model ?? env.LM_STUDIO_MODEL, false);
  const maxTokens = Math.floor(clampFiniteNumber(opts.maxTokens, 1, LM_STUDIO_MAX_OUTPUT_TOKENS, 1024));
  const temperature = clampFiniteNumber(opts.temperature, 0, 2, 0.3);
  const timeoutMs = clampFiniteNumber(opts.timeoutMs, 1_000, 120_000, LM_STUDIO_DEFAULT_TIMEOUT_MS);
  const schemaName = opts.schemaName?.trim() || 'mungil_structured_output';
  if (opts.structuredSchema && !/^[A-Za-z0-9_-]{1,64}$/.test(schemaName)) {
    throw new Error('Structured output schema name is invalid.');
  }

  const clientFactory = opts.clientFactory ?? defaultClientFactory;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const { signal, cleanup, wasTimedOut } = combineSignals(opts.signal, timeoutMs);

  let sdkConnectionAttempted = false;
  let sdkConnected = false;

  try {
    return await withSdkClient(endpoint, token, clientFactory, async (client) => {
      sdkConnectionAttempted = true;
      const modelHandle = await client.llm.model(requestedModel);
      sdkConnected = true;

      let preparedFiles: FileHandle[] = [];
      if (images.length > 0) {
        preparedFiles = await Promise.all(
          images.map((img) => client.files.prepareImageBase64(img.fileName, img.base64)),
        );
      }

      const lastUserIndex = messages.map((m) => m.role).lastIndexOf('user');
      const sdkMessages: ChatMessageInput[] = messages.map((m, idx) => ({
        role: m.role === 'tool' ? 'user' : m.role,
        content: m.content,
        ...(preparedFiles.length > 0 && idx === lastUserIndex ? { images: preparedFiles } : {}),
      }));

      const predictOpts: Record<string, unknown> = {
        maxTokens,
        temperature,
        signal,
        ...(opts.structuredSchema
          ? { structured: { type: 'json', jsonSchema: opts.structuredSchema } }
          : {}),
      };

      const prediction = modelHandle.respond(sdkMessages, predictOpts);
      const onAbortCancel = () => {
        prediction.cancel?.().catch(() => undefined);
      };
      signal.addEventListener('abort', onAbortCancel, { once: true });

      let totalChars = 0;
      let streamedText = '';
      try {
        if (opts.onFragment) {
          for await (const fragment of prediction) {
            if (signal.aborted) break;
            const textChunk = typeof fragment.content === 'string' ? fragment.content : '';
            if (textChunk) {
              totalChars += textChunk.length;
              if (totalChars > LM_STUDIO_MAX_RESPONSE_BYTES) {
                await prediction.cancel?.().catch(() => undefined);
                throw new Error('LM Studio response exceeded size limit.');
              }
              streamedText += textChunk;
              opts.onFragment(textChunk, { reasoningType: fragment.reasoningType });
            }
          }
        }
        const finalResult = typeof prediction.result === 'function' ? await prediction.result() : await prediction;
        if (signal.aborted) {
          throw new Error(wasTimedOut() ? `LM Studio request timed out after ${timeoutMs}ms.` : 'LM Studio request aborted.');
        }
        const resolvedContent =
          (typeof finalResult.nonReasoningContent === 'string' && finalResult.nonReasoningContent.trim()) ||
          (typeof finalResult.content === 'string' && finalResult.content.trim()) ||
          streamedText.trim();
        if (Buffer.byteLength(resolvedContent, 'utf8') > LM_STUDIO_MAX_RESPONSE_BYTES) {
          throw new Error('LM Studio response exceeded size limit.');
        }
        const modelInfo = await modelHandle.getModelInfo?.().catch(() => undefined);
        const resolvedModel =
          (typeof modelInfo?.modelKey === 'string' && modelInfo.modelKey) ||
          (typeof modelInfo?.identifier === 'string' && modelInfo.identifier) ||
          modelHandle.modelKey ||
          modelHandle.identifier ||
          requestedModel ||
          'lm-studio-loaded';
        const stats = finalResult.stats;
        return {
          provider: 'lm-studio',
          transport: 'sdk-ws',
          model: resolvedModel,
          text: resolvedContent,
          ...(typeof finalResult.reasoningContent === 'string' && finalResult.reasoningContent ? { reasoningContent: finalResult.reasoningContent } : {}),
          ...(stats && typeof stats === 'object'
            ? {
                stats: {
                  ...(typeof stats.stopReason === 'string' ? { stopReason: stats.stopReason } : {}),
                  ...(typeof stats.predictedTokensCount === 'number' ? { predictedTokensCount: stats.predictedTokensCount } : {}),
                  ...(typeof stats.promptTokensCount === 'number' ? { promptTokensCount: stats.promptTokensCount } : {}),
                  ...(typeof stats.totalTokensCount === 'number' ? { totalTokensCount: stats.totalTokensCount } : {}),
                  ...(typeof stats.tokensPerSecond === 'number' ? { tokensPerSecond: stats.tokensPerSecond } : {}),
                  ...(typeof stats.timeToFirstTokenSec === 'number' ? { timeToFirstTokenSec: stats.timeToFirstTokenSec } : {}),
                },
              }
            : {}),
        };
      } finally {
        signal.removeEventListener('abort', onAbortCancel);
      }
    });
  } catch (sdkErr) {
    if (sdkConnected || !sdkConnectionAttempted || signal.aborted || endpoint.inputProtocol.startsWith('ws')) {
      throw sdkErr;
    }

    // Graceful OpenAI-compatible HTTP fallback when connecting to an http(s) reverse-proxied LM Studio server
    // whose WebSocket RPC port isn't exposed.
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (token) headers.Authorization = `Bearer ${token}`;

    const httpMessages = messages.map((m) => ({ role: m.role, content: m.content }));
    const payload: Record<string, unknown> = {
      ...(requestedModel ? { model: requestedModel } : {}),
      messages: httpMessages,
      max_tokens: maxTokens,
      temperature,
      stream: false,
      ...(opts.structuredSchema
        ? {
            response_format: {
              type: 'json_schema',
              json_schema: {
                name: schemaName,
                strict: true,
                schema: opts.structuredSchema,
              },
            },
          }
        : {}),
    };

    const response = await fetchImpl(`${endpoint.httpUrl}/v1/chat/completions`, {
      method: 'POST',
      headers,
      signal,
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error(`LM Studio HTTP ${response.status} completion failed.`);
    }
    const rawText = await readBoundedResponseText(response, LM_STUDIO_MAX_RESPONSE_BYTES);
    if (rawText === null) {
      throw new Error('LM Studio HTTP response exceeded size limit.');
    }
    const parsed = JSON.parse(rawText) as {
      model?: unknown;
      choices?: Array<{ message?: { content?: unknown } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
    };
    const content = parsed.choices?.[0]?.message?.content;
    const text = typeof content === 'string' ? content.trim() : '';
    if (!text) {
      throw new Error('LM Studio returned an empty assistant response.');
    }
    opts.onFragment?.(text, {});
    return {
      provider: 'lm-studio',
      transport: 'http-openai',
      model: typeof parsed.model === 'string' && parsed.model ? parsed.model : (requestedModel || 'lm-studio'),
      text,
      ...(parsed.usage
        ? {
            stats: {
              promptTokensCount: parsed.usage.prompt_tokens,
              predictedTokensCount: parsed.usage.completion_tokens,
              totalTokensCount: parsed.usage.total_tokens,
            },
          }
        : {}),
    };
  } finally {
    cleanup();
  }
}

export async function tokenizeLmStudioText(opts: {
  text: string;
  model?: string;
  endpointUrl?: string;
  apiToken?: string;
  allowPrivateNetwork?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
  env?: Record<string, string | undefined>;
  clientFactory?: LmStudioClientFactory;
}): Promise<LmStudioTokenizeResult> {
  const env = opts.env ?? process.env;
  if (typeof opts.text !== 'string' || !opts.text.length || Array.from(opts.text).length > LM_STUDIO_MAX_TOKENIZE_CHARS) {
    throw new Error(`Tokenization text must be 1-${LM_STUDIO_MAX_TOKENIZE_CHARS} characters.`);
  }
  const endpoint = validateLmStudioEndpoint(opts.endpointUrl, { allowPrivateNetwork: opts.allowPrivateNetwork, env });
  const token = normalizeLmStudioToken(opts.apiToken, env);
  const requestedModel = validateLmStudioModelKey(opts.model ?? env.LM_STUDIO_MODEL, false);
  const timeoutMs = clampFiniteNumber(opts.timeoutMs, 1_000, 30_000, 10_000);
  const clientFactory = opts.clientFactory ?? defaultClientFactory;

  return await runWithTimeout(
    withSdkClient(endpoint, token, clientFactory, async (client) => {
      const modelHandle = await client.llm.model(requestedModel);
      if (typeof modelHandle.tokenize !== 'function') {
        throw new Error('Loaded LM Studio model handle does not support tokenization.');
      }
      const tokens = await modelHandle.tokenize(opts.text);
      const count = typeof modelHandle.countTokens === 'function' ? await modelHandle.countTokens(opts.text) : tokens.length;
      const info = await modelHandle.getModelInfo?.().catch(() => undefined);
      const model =
        (typeof info?.modelKey === 'string' && info.modelKey) ||
        modelHandle.modelKey ||
        modelHandle.identifier ||
        requestedModel ||
        'lm-studio-loaded';
      return {
        provider: 'lm-studio',
        model,
        tokenCount: count,
        tokens: tokens.slice(0, 8_192),
      };
    }),
    timeoutMs,
    opts.signal,
  );
}

export async function embedLmStudioTexts(opts: {
  texts: string[];
  model?: string;
  endpointUrl?: string;
  apiToken?: string;
  allowPrivateNetwork?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  clientFactory?: LmStudioClientFactory;
}): Promise<LmStudioEmbeddingResult> {
  const env = opts.env ?? process.env;
  if (!Array.isArray(opts.texts) || opts.texts.length === 0 || opts.texts.length > LM_STUDIO_MAX_EMBED_INPUTS) {
    throw new Error(`Embedding input must contain 1-${LM_STUDIO_MAX_EMBED_INPUTS} text entries.`);
  }
  const cleanedTexts = opts.texts.map((text) => {
    if (typeof text !== 'string' || !text.trim() || Array.from(text).length > LM_STUDIO_MAX_EMBED_CHARS) {
      throw new Error(`Each embedding text must be 1-${LM_STUDIO_MAX_EMBED_CHARS} characters.`);
    }
    return stripControlChars(text, true);
  });

  const endpoint = validateLmStudioEndpoint(opts.endpointUrl, { allowPrivateNetwork: opts.allowPrivateNetwork, env });
  const token = normalizeLmStudioToken(opts.apiToken, env);
  const requestedModel = validateLmStudioModelKey(opts.model ?? env.LM_STUDIO_EMBED_MODEL, false);
  const timeoutMs = clampFiniteNumber(opts.timeoutMs, 1_000, 60_000, LM_STUDIO_DEFAULT_TIMEOUT_MS);
  const clientFactory = opts.clientFactory ?? defaultClientFactory;
  const fetchImpl = opts.fetchImpl ?? fetch;

  let connected = false;
  try {
    return await runWithTimeout(
      withSdkClient(endpoint, token, clientFactory, async (client) => {
        const embedModel = await client.embedding.model(requestedModel);
        connected = true;
        const result = await embedModel.embed(cleanedTexts);
        const rows = Array.isArray(result) ? result : [result];
        const vectors = normalizeEmbeddingVectors(rows, cleanedTexts.length);
        const info = await embedModel.getModelInfo?.().catch(() => undefined);
        const model =
          (typeof info?.modelKey === 'string' && info.modelKey) ||
          embedModel.identifier ||
          requestedModel ||
          'lm-studio-embedding';
        return {
          provider: 'lm-studio',
          transport: 'sdk-ws',
          model,
          dimensions: vectors[0]?.length ?? 0,
          embeddings: vectors,
        };
      }),
      timeoutMs,
      opts.signal,
    );
  } catch (sdkErr) {
    if (connected || opts.signal?.aborted || endpoint.inputProtocol.startsWith('ws')) {
      throw sdkErr;
    }
    const { signal, cleanup } = combineSignals(opts.signal, timeoutMs);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const response = await fetchImpl(`${endpoint.httpUrl}/v1/embeddings`, {
        method: 'POST',
        headers,
        signal,
        body: JSON.stringify({
          ...(requestedModel ? { model: requestedModel } : {}),
          input: cleanedTexts,
        }),
      });
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        throw new Error(`LM Studio HTTP ${response.status} embeddings request failed.`);
      }
      const rawText = await readBoundedResponseText(response, LM_STUDIO_MAX_RESPONSE_BYTES);
      if (rawText === null) throw new Error('LM Studio embeddings response exceeded size limit.');
      const parsed = JSON.parse(rawText) as {
        model?: unknown;
        data?: Array<{ embedding?: unknown }>;
      };
      const vectors = normalizeEmbeddingVectors(parsed.data, cleanedTexts.length);
      return {
        provider: 'lm-studio',
        transport: 'http-openai',
        model: typeof parsed.model === 'string' && parsed.model ? parsed.model : (requestedModel || 'lm-studio-embedding'),
        dimensions: vectors[0].length,
        embeddings: vectors,
      };
    } finally {
      cleanup();
    }
  }
}

export async function runLmStudioSafeAct(opts: {
  messages: LmStudioMessage[];
  tools: LmStudioToolSpec[];
  model?: string;
  endpointUrl?: string;
  apiToken?: string;
  allowPrivateNetwork?: boolean;
  maxPredictionRounds?: number;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  env?: Record<string, string | undefined>;
  clientFactory?: LmStudioClientFactory;
}): Promise<LmStudioActResult> {
  const env = opts.env ?? process.env;
  const endpoint = validateLmStudioEndpoint(opts.endpointUrl, { allowPrivateNetwork: opts.allowPrivateNetwork, env });
  const token = normalizeLmStudioToken(opts.apiToken, env);
  const messages = sanitizeMessages(opts.messages);
  const requestedModel = validateLmStudioModelKey(opts.model ?? env.LM_STUDIO_MODEL, false);
  const roundsCap = Math.floor(clampFiniteNumber(opts.maxPredictionRounds, 1, LM_STUDIO_MAX_ACT_ROUNDS, 2));
  const maxTokens = Math.floor(clampFiniteNumber(opts.maxTokens, 1, LM_STUDIO_MAX_OUTPUT_TOKENS, 1024));
  const temperature = clampFiniteNumber(opts.temperature, 0, 2, 0.2);
  const timeoutMs = clampFiniteNumber(opts.timeoutMs, 1_000, 120_000, 30_000);
  const clientFactory = opts.clientFactory ?? defaultClientFactory;
  const { signal, cleanup } = combineSignals(opts.signal, timeoutMs);

  const sdkTools: Tool[] = opts.tools.slice(0, 8).map((spec) =>
    rawFunctionTool({
      name: spec.name,
      description: spec.description,
      parametersJsonSchema: spec.parametersJsonSchema,
      implementation: async (params) => await spec.execute(params),
    }),
  );

  try {
    return await withSdkClient(endpoint, token, clientFactory, async (client) => {
      const modelHandle = await client.llm.model(requestedModel);
      if (typeof modelHandle.act !== 'function') {
        throw new Error('Loaded LM Studio model handle does not support .act() tool calls.');
      }
      const capturedMessages: Array<{ role: string; text: string }> = [];
      const sdkMessages = messages.map((m) => ({
        role: (m.role === 'tool' ? 'user' : m.role) as 'system' | 'user' | 'assistant',
        content: m.content,
      }));
      const actResult = await modelHandle.act(sdkMessages, sdkTools, {
        maxPredictionRounds: roundsCap,
        maxTokens,
        temperature,
        signal,
        allowParallelToolExecution: false,
        onMessage: (message: { getRole?: () => string; getText?: () => string; toString?: () => string }) => {
          const role = typeof message.getRole === 'function' ? message.getRole() : 'assistant';
          const text = typeof message.getText === 'function' ? message.getText() : String(message.toString?.() ?? '');
          capturedMessages.push({ role, text });
        },
      });
      const info = await modelHandle.getModelInfo?.().catch(() => undefined);
      const resolvedModel =
        (typeof info?.modelKey === 'string' && info.modelKey) ||
        modelHandle.modelKey ||
        modelHandle.identifier ||
        requestedModel ||
        'lm-studio-loaded';
      const lastAssistant = [...capturedMessages].reverse().find((m) => m.role === 'assistant');
      return {
        provider: 'lm-studio',
        model: resolvedModel,
        rounds: actResult.rounds,
        totalExecutionTimeSeconds: actResult.totalExecutionTimeSeconds,
        messages: capturedMessages,
        finalText: lastAssistant?.text ?? '',
      };
    });
  } finally {
    cleanup();
  }
}
