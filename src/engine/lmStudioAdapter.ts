import { readBoundedResponseText } from './runtime/core.ts';
import { clampFiniteNumber, sanitizeSafeErrorMessage, stripControlChars } from './serverSafety.ts';

export const LM_STUDIO_DEFAULT_ENDPOINT = 'http://127.0.0.1:1234';
/** Compatibility field retained on the API response; transport is the native REST v1 API. */
export const LM_STUDIO_SDK_VERSION = 'native-rest-v1';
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
  transport: 'http-rest' | 'http-openai' | 'offline';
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
  transport: 'http-rest' | 'http-openai';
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
    if (host.startsWith('fe') || host.startsWith('ff') || host.includes('::ffff:')) {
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
  const isPrivateNetwork = isPrivateRfc1918Ipv4(host) || host.startsWith('fc') || host.startsWith('fd') || host.endsWith('.local');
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

async function requestLmStudioJson<T>(
  endpoint: LmStudioValidatedEndpoint,
  token: string | undefined,
  path: string,
  init: RequestInit = {},
  fetchImpl: typeof fetch = fetch,
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = 'Bearer ' + token;
  const response = await fetchImpl(endpoint.httpUrl + path, {
    ...init,
    headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error('LM Studio HTTP ' + response.status + ' request failed for ' + path + '.');
  }
  const text = await readBoundedResponseText(response, LM_STUDIO_MAX_RESPONSE_BYTES);
  if (text === null) throw new Error('LM Studio response exceeded size limit.');
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error('LM Studio returned invalid JSON for ' + path + '.');
  }
}

function mapRestModel(raw: Record<string, unknown>, loaded: boolean): LmStudioModelSummary {
  const modelKey = typeof raw.key === 'string' ? raw.key : '';
  const quantization = raw.quantization && typeof raw.quantization === 'object'
    ? raw.quantization as Record<string, unknown>
    : {};
  const instances = Array.isArray(raw.loaded_instances) ? raw.loaded_instances : [];
  const firstInstance = instances[0] && typeof instances[0] === 'object'
    ? instances[0] as Record<string, unknown>
    : {};
  const config = firstInstance.config && typeof firstInstance.config === 'object'
    ? firstInstance.config as Record<string, unknown>
    : {};
  const type = raw.type === 'llm' || raw.type === 'embedding' || raw.type === 'decision'
    ? raw.type
    : 'unknown';
  const instanceId = typeof firstInstance.id === 'string' ? firstInstance.id : modelKey;
  return {
    modelKey,
    identifier: loaded ? instanceId : modelKey,
    displayName: typeof raw.display_name === 'string' ? raw.display_name : modelKey,
    type,
    loaded,
    ...(typeof raw.format === 'string' ? { format: raw.format } : {}),
    ...(typeof raw.size_bytes === 'number' && Number.isFinite(raw.size_bytes) ? { sizeBytes: raw.size_bytes } : {}),
    ...(typeof raw.params_string === 'string' ? { paramsString: raw.params_string } : {}),
    ...(typeof raw.architecture === 'string' ? { architecture: raw.architecture } : {}),
    ...(typeof quantization.name === 'string' ? { quantizationName: quantization.name } : {}),
    ...(typeof raw.vision === 'boolean' ? { vision: raw.vision } : {}),
    ...(typeof raw.trained_for_tool_use === 'boolean' ? { trainedForToolUse: raw.trained_for_tool_use } : {}),
    ...(typeof raw.max_context_length === 'number' && Number.isFinite(raw.max_context_length) ? { maxContextLength: raw.max_context_length } : {}),
    ...(typeof config.context_length === 'number' && Number.isFinite(config.context_length) ? { contextLength: config.context_length } : {}),
  };
}

function toOpenAiMessages(
  messages: LmStudioMessage[],
  images: LmStudioImageAttachment[],
): Array<Record<string, unknown>> {
  const lastUserIndex = messages.map((message) => message.role).lastIndexOf('user');
  return messages.map((message, index) => {
    if (images.length === 0 || index !== lastUserIndex) {
      return { role: message.role === 'tool' ? 'user' : message.role, content: message.content };
    }
    return {
      role: 'user',
      content: [
        { type: 'text', text: message.content },
        ...images.map((image) => ({
          type: 'image_url',
          image_url: { url: 'data:' + (image.mimeType ?? 'image/png') + ';base64,' + image.base64 },
        })),
      ],
    };
  });
}

async function readLmStudioSse(
  response: Response,
  signal: AbortSignal,
  onFragment?: (fragment: string, meta: { reasoningType?: string }) => void,
): Promise<{ text: string; reasoning: string; model?: string; usage?: Record<string, unknown>; finishReason?: string }> {
  if (!response.body) throw new Error('LM Studio streaming response has no body.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let totalBytes = 0;
  let text = '';
  let reasoning = '';
  let model: string | undefined;
  let usage: Record<string, unknown> | undefined;
  let finishReason: string | undefined;
  try {
    while (true) {
      if (signal.aborted) {
        await reader.cancel().catch(() => undefined);
        throw new Error('LM Studio request aborted.');
      }
      const { value, done } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > LM_STUDIO_MAX_RESPONSE_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new Error('LM Studio response exceeded size limit.');
      }
      buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf('\n');
      while (newline >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf('\n');
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        let event: {
          model?: unknown;
          choices?: Array<{ delta?: { content?: unknown; reasoning_content?: unknown }; finish_reason?: unknown }>;
          usage?: Record<string, unknown>;
        };
        try { event = JSON.parse(data) as typeof event; } catch { continue; }
        if (typeof event.model === 'string') model = event.model;
        if (event.usage) usage = event.usage;
        const choice = event.choices?.[0];
        if (typeof choice?.finish_reason === 'string') finishReason = choice.finish_reason;
        const fragment = choice?.delta?.content;
        if (typeof fragment === 'string' && fragment) {
          text += fragment;
          if (Buffer.byteLength(text, 'utf8') > LM_STUDIO_MAX_RESPONSE_BYTES) {
            await reader.cancel().catch(() => undefined);
            throw new Error('LM Studio response exceeded size limit.');
          }
          onFragment?.(fragment, {});
        }
        const reasoningFragment = choice?.delta?.reasoning_content;
        if (typeof reasoningFragment === 'string' && reasoningFragment) reasoning += reasoningFragment;
      }
    }
    buffer += decoder.decode();
    return { text, reasoning, ...(model ? { model } : {}), ...(usage ? { usage } : {}), ...(finishReason ? { finishReason } : {}) };
  } finally {
    reader.releaseLock();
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
} = {}): Promise<LmStudioProbeResult> {
  const env = opts.env ?? process.env;
  const endpoint = validateLmStudioEndpoint(opts.endpointUrl, { allowPrivateNetwork: opts.allowPrivateNetwork, env });
  const token = normalizeLmStudioToken(opts.apiToken, env);
  const timeoutMs = clampFiniteNumber(opts.timeoutMs, 1_000, 30_000, LM_STUDIO_PROBE_TIMEOUT_MS);
  const fetchImpl = opts.fetchImpl ?? fetch;
  const { signal, cleanup } = combineSignals(opts.signal, timeoutMs);
  try {
    const data = await requestLmStudioJson<{ models?: Array<Record<string, unknown>> }>(
      endpoint, token, '/api/v1/models', { method: 'GET', signal }, fetchImpl,
    );
    const rawModels = Array.isArray(data.models) ? data.models.slice(0, LM_STUDIO_MAX_MODELS) : [];
    const downloadedModels = rawModels.map((model) => mapRestModel(model, Array.isArray(model.loaded_instances) && model.loaded_instances.length > 0));
    const loadedModels = rawModels
      .filter((model) => Array.isArray(model.loaded_instances) && model.loaded_instances.length > 0)
      .flatMap((model) => {
        const instances = model.loaded_instances as Array<Record<string, unknown>>;
        return instances.map((instance) => mapRestModel({
          ...model,
          loaded_instances: [instance],
        }, true));
      });
    const hasEmbeddings = rawModels.some((model) => model.type === 'embedding');
    const hasVision = rawModels.some((model) => model.type === 'vlm' || model.vision === true);
    return {
      ok: true,
      reachable: true,
      provider: 'lm-studio',
      transport: 'http-rest',
      sdkVersion: LM_STUDIO_SDK_VERSION,
      endpoint: endpoint.httpUrl,
      loadedModels,
      downloadedModels,
      capabilities: {
        chat: rawModels.some((model) => model.type === 'llm' || model.type === 'decision'),
        structuredJson: true,
        streaming: true,
        embeddings: hasEmbeddings,
        tokenization: false,
        modelManagement: true,
        toolCalling: true,
        vision: hasVision,
      },
    };
  } catch (error) {
    if (opts.signal?.aborted) {
      return {
        ok: false, reachable: false, provider: 'lm-studio', transport: 'offline',
        sdkVersion: LM_STUDIO_SDK_VERSION, endpoint: endpoint.httpUrl,
        loadedModels: [], downloadedModels: [],
        capabilities: { chat: false, structuredJson: false, streaming: false, embeddings: false, tokenization: false, modelManagement: false, toolCalling: false, vision: false },
        error: 'Probe cancelled.',
      };
    }
    return {
      ok: false, reachable: false, provider: 'lm-studio', transport: 'offline',
      sdkVersion: LM_STUDIO_SDK_VERSION, endpoint: endpoint.httpUrl,
      loadedModels: [], downloadedModels: [],
      capabilities: { chat: false, structuredJson: false, streaming: false, embeddings: false, tokenization: false, modelManagement: false, toolCalling: false, vision: false },
      error: sanitizeSafeErrorMessage(error, 'LM Studio server is not reachable at the configured endpoint.'),
    };
  } finally {
    cleanup();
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
  fetchImpl?: typeof fetch;
}): Promise<LmStudioLoadResult> {
  const env = opts.env ?? process.env;
  const modelKey = validateLmStudioModelKey(opts.modelKey, true)!;
  const endpoint = validateLmStudioEndpoint(opts.endpointUrl, { allowPrivateNetwork: opts.allowPrivateNetwork, env });
  const token = normalizeLmStudioToken(opts.apiToken, env);
  const timeoutMs = clampFiniteNumber(opts.timeoutMs, 2_000, 120_000, 60_000);
  if (opts.contextLength !== undefined && (!Number.isSafeInteger(opts.contextLength) || opts.contextLength < 256 || opts.contextLength > 131_072)) {
    throw new Error('LM Studio context length must be an integer between 256 and 131072.');
  }
  if (opts.gpuRatio !== undefined && (!Number.isFinite(opts.gpuRatio) || opts.gpuRatio < 0 || opts.gpuRatio > 1)) {
    throw new Error('LM Studio GPU offload ratio must be between 0 and 1.');
  }
  if (opts.gpuRatio !== undefined) {
    throw new Error('The native LM Studio REST API exposes boolean KV-cache offload, not a GPU ratio. Omit gpuRatio and configure the model in LM Studio.');
  }
  const { signal, cleanup } = combineSignals(opts.signal, timeoutMs);
  try {
    const result = await requestLmStudioJson<{
      instance_id?: unknown;
      type?: unknown;
      load_config?: { context_length?: unknown };
    }>(endpoint, token, '/api/v1/models/load', {
      method: 'POST',
      signal,
      body: JSON.stringify({
        model: modelKey,
        ...(opts.contextLength !== undefined ? { context_length: opts.contextLength } : {}),
      }),
    }, opts.fetchImpl ?? fetch);
    const identifier = typeof result.instance_id === 'string' ? result.instance_id : modelKey;
    return {
      ok: true,
      provider: 'lm-studio',
      model: {
        modelKey,
        identifier,
        displayName: modelKey,
        type: result.type === 'embedding' ? 'embedding' : result.type === 'decision' ? 'decision' : 'llm',
        loaded: true,
        ...(typeof result.load_config?.context_length === 'number' ? { contextLength: result.load_config.context_length } : {}),
      },
    };
  } finally {
    cleanup();
  }
}

export async function unloadLmStudioModel(opts: {
  identifier: string;
  endpointUrl?: string;
  apiToken?: string;
  allowPrivateNetwork?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: true; provider: 'lm-studio'; unloaded: string }> {
  const env = opts.env ?? process.env;
  const identifier = validateLmStudioModelKey(opts.identifier, true)!;
  const endpoint = validateLmStudioEndpoint(opts.endpointUrl, { allowPrivateNetwork: opts.allowPrivateNetwork, env });
  const token = normalizeLmStudioToken(opts.apiToken, env);
  const timeoutMs = clampFiniteNumber(opts.timeoutMs, 1_000, 30_000, 10_000);
  const { signal, cleanup } = combineSignals(opts.signal, timeoutMs);
  try {
    await requestLmStudioJson(endpoint, token, '/api/v1/models/unload', {
      method: 'POST', signal, body: JSON.stringify({ instance_id: identifier }),
    }, opts.fetchImpl ?? fetch);
    return { ok: true, provider: 'lm-studio', unloaded: identifier };
  } finally {
    cleanup();
  }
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
}): Promise<LmStudioCompletionResult> {
  const env = opts.env ?? process.env;
  const endpoint = validateLmStudioEndpoint(opts.endpointUrl, { allowPrivateNetwork: opts.allowPrivateNetwork, env });
  const token = normalizeLmStudioToken(opts.apiToken, env);
  const messages = sanitizeMessages(opts.messages);
  const images = sanitizeImages(opts.images);
  const requestedModel = validateLmStudioModelKey(opts.model ?? env.LM_STUDIO_MODEL, false);
  if (!requestedModel) throw new Error('Select an LM Studio model before generating.');
  const maxTokens = Math.floor(clampFiniteNumber(opts.maxTokens, 1, LM_STUDIO_MAX_OUTPUT_TOKENS, 1024));
  const temperature = clampFiniteNumber(opts.temperature, 0, 2, 0.3);
  const timeoutMs = clampFiniteNumber(opts.timeoutMs, 1_000, 120_000, LM_STUDIO_DEFAULT_TIMEOUT_MS);
  const schemaName = opts.schemaName?.trim() || 'mungil_structured_output';
  if (opts.structuredSchema && !/^[A-Za-z0-9_-]{1,64}$/.test(schemaName)) {
    throw new Error('Structured output schema name is invalid.');
  }
  const { signal, cleanup, wasTimedOut } = combineSignals(opts.signal, timeoutMs);
  try {
    const payload: Record<string, unknown> = {
      model: requestedModel,
      messages: toOpenAiMessages(messages, images),
      max_tokens: maxTokens,
      temperature,
      stream: Boolean(opts.onFragment),
      ...(opts.structuredSchema ? {
        response_format: {
          type: 'json_schema',
          json_schema: { name: schemaName, strict: true, schema: opts.structuredSchema },
        },
      } : {}),
    };
    const response = await (opts.fetchImpl ?? fetch)(endpoint.httpUrl + '/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: opts.onFragment ? 'text/event-stream' : 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      signal,
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error('LM Studio HTTP ' + response.status + ' completion failed.');
    }
    if (opts.onFragment) {
      const streamed = await readLmStudioSse(response, signal, opts.onFragment);
      if (signal.aborted) throw new Error(wasTimedOut() ? 'LM Studio request timed out.' : 'LM Studio request aborted.');
      const text = streamed.text.trim();
      if (!text) throw new Error('LM Studio returned an empty assistant response.');
      return {
        provider: 'lm-studio', transport: 'http-openai',
        model: streamed.model ?? requestedModel, text,
        ...(streamed.reasoning ? { reasoningContent: streamed.reasoning } : {}),
        ...(streamed.usage ? {
          stats: {
            ...(typeof streamed.finishReason === 'string' ? { stopReason: streamed.finishReason } : {}),
            ...(typeof streamed.usage.completion_tokens === 'number' ? { predictedTokensCount: streamed.usage.completion_tokens } : {}),
            ...(typeof streamed.usage.prompt_tokens === 'number' ? { promptTokensCount: streamed.usage.prompt_tokens } : {}),
            ...(typeof streamed.usage.total_tokens === 'number' ? { totalTokensCount: streamed.usage.total_tokens } : {}),
          },
        } : {}),
      };
    }
    const rawText = await readBoundedResponseText(response, LM_STUDIO_MAX_RESPONSE_BYTES);
    if (rawText === null) throw new Error('LM Studio HTTP response exceeded size limit.');
    const parsed = JSON.parse(rawText) as {
      model?: unknown;
      choices?: Array<{ message?: { content?: unknown; reasoning_content?: unknown }; finish_reason?: unknown }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
    };
    const choice = parsed.choices?.[0];
    const content = choice?.message?.content;
    const text = typeof content === 'string' ? content.trim() : '';
    if (!text) throw new Error('LM Studio returned an empty assistant response.');
    return {
      provider: 'lm-studio', transport: 'http-openai',
      model: typeof parsed.model === 'string' ? parsed.model : requestedModel,
      text,
      ...(typeof choice?.message?.reasoning_content === 'string' ? { reasoningContent: choice.message.reasoning_content } : {}),
      ...(parsed.usage ? {
        stats: {
          ...(typeof choice?.finish_reason === 'string' ? { stopReason: choice.finish_reason } : {}),
          ...(typeof parsed.usage.completion_tokens === 'number' ? { predictedTokensCount: parsed.usage.completion_tokens } : {}),
          ...(typeof parsed.usage.prompt_tokens === 'number' ? { promptTokensCount: parsed.usage.prompt_tokens } : {}),
          ...(typeof parsed.usage.total_tokens === 'number' ? { totalTokensCount: parsed.usage.total_tokens } : {}),
        },
      } : {}),
    };
  } catch (error) {
    if (signal.aborted) throw new Error(wasTimedOut() ? 'LM Studio request timed out.' : 'LM Studio request aborted.');
    throw error;
  } finally {
    cleanup();
  }
}

/** LM Studio's documented REST endpoints do not expose raw token IDs. */
export async function tokenizeLmStudioText(opts: {
  text: string;
  model?: string;
  endpointUrl?: string;
  apiToken?: string;
  allowPrivateNetwork?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
  env?: Record<string, string | undefined>;
}): Promise<LmStudioTokenizeResult> {
  if (typeof opts.text !== 'string' || !opts.text.length || Array.from(opts.text).length > LM_STUDIO_MAX_TOKENIZE_CHARS) {
    throw new Error(\`Tokenization text must be 1-\${LM_STUDIO_MAX_TOKENIZE_CHARS} characters.\`);
  }
  throw new Error('Exact token IDs are not exposed by the LM Studio native REST API. Use inference usage counts; do not substitute an estimate.');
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
}): Promise<LmStudioEmbeddingResult> {
  const env = opts.env ?? process.env;
  if (!Array.isArray(opts.texts) || opts.texts.length === 0 || opts.texts.length > LM_STUDIO_MAX_EMBED_INPUTS) {
    throw new Error(\`Embedding input must contain 1-\${LM_STUDIO_MAX_EMBED_INPUTS} text entries.\`);
  }
  const cleanedTexts = opts.texts.map((text) => {
    if (typeof text !== 'string' || !text.trim() || Array.from(text).length > LM_STUDIO_MAX_EMBED_CHARS) {
      throw new Error(\`Each embedding text must be 1-\${LM_STUDIO_MAX_EMBED_CHARS} characters.\`);
    }
    return stripControlChars(text, true);
  });
  const endpoint = validateLmStudioEndpoint(opts.endpointUrl, { allowPrivateNetwork: opts.allowPrivateNetwork, env });
  const token = normalizeLmStudioToken(opts.apiToken, env);
  const requestedModel = validateLmStudioModelKey(opts.model ?? env.LM_STUDIO_EMBED_MODEL, false);
  if (!requestedModel) throw new Error('Select an LM Studio embedding model before generating embeddings.');
  const timeoutMs = clampFiniteNumber(opts.timeoutMs, 1_000, 60_000, LM_STUDIO_DEFAULT_TIMEOUT_MS);
  const { signal, cleanup } = combineSignals(opts.signal, timeoutMs);
  try {
    const parsed = await requestLmStudioJson<{
      model?: unknown;
      data?: Array<{ embedding?: unknown }>;
    }>(endpoint, token, '/v1/embeddings', {
      method: 'POST',
      signal,
      body: JSON.stringify({ model: requestedModel, input: cleanedTexts }),
    }, opts.fetchImpl ?? fetch);
    const vectors = normalizeEmbeddingVectors(parsed.data, cleanedTexts.length);
    return {
      provider: 'lm-studio', transport: 'http-openai',
      model: typeof parsed.model === 'string' && parsed.model ? parsed.model : requestedModel,
      dimensions: vectors[0]!.length,
      embeddings: vectors,
    };
  } finally {
    cleanup();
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
  fetchImpl?: typeof fetch;
}): Promise<LmStudioActResult> {
  const startedAt = Date.now();
  const env = opts.env ?? process.env;
  const endpoint = validateLmStudioEndpoint(opts.endpointUrl, { allowPrivateNetwork: opts.allowPrivateNetwork, env });
  const token = normalizeLmStudioToken(opts.apiToken, env);
  const messages = sanitizeMessages(opts.messages).map((message) => ({
    role: message.role === 'tool' ? 'user' : message.role,
    content: message.content,
  })) as Array<Record<string, unknown>>;
  const requestedModel = validateLmStudioModelKey(opts.model ?? env.LM_STUDIO_MODEL, false);
  if (!requestedModel) throw new Error('Select an LM Studio model before invoking tools.');
  const tools = opts.tools.slice(0, 8);
  if (tools.some((tool) => !/^[A-Za-z0-9_-]{1,64}$/.test(tool.name) || tool.description.length > 1024)) {
    throw new Error('LM Studio tool specification contains an invalid name or description.');
  }
  const roundsCap = Math.floor(clampFiniteNumber(opts.maxPredictionRounds, 1, LM_STUDIO_MAX_ACT_ROUNDS, 2));
  const maxTokens = Math.floor(clampFiniteNumber(opts.maxTokens, 1, LM_STUDIO_MAX_OUTPUT_TOKENS, 1024));
  const temperature = clampFiniteNumber(opts.temperature, 0, 2, 0.2);
  const timeoutMs = clampFiniteNumber(opts.timeoutMs, 1_000, 120_000, 30_000);
  const { signal, cleanup, wasTimedOut } = combineSignals(opts.signal, timeoutMs);
  const toolMap = new Map(tools.map((tool) => [tool.name, tool]));
  const captured: Array<{ role: string; text: string }> = [];
  let rounds = 0;
  let finalText = '';
  try {
    for (; rounds < roundsCap; rounds += 1) {
      const parsed = await requestLmStudioJson<{
        choices?: Array<{ message?: { role?: string; content?: unknown; tool_calls?: Array<{ id?: string; function?: { name?: string; arguments?: string } }> } }>;
      }>(endpoint, token, '/v1/chat/completions', {
        method: 'POST',
        signal,
        body: JSON.stringify({
          model: requestedModel,
          messages,
          tools: tools.map((tool) => ({
            type: 'function',
            function: { name: tool.name, description: tool.description, parameters: tool.parametersJsonSchema },
          })),
          tool_choice: 'auto',
          max_tokens: maxTokens,
          temperature,
        }),
      }, opts.fetchImpl ?? fetch);
      const assistant = parsed.choices?.[0]?.message;
      if (!assistant) throw new Error('LM Studio returned an empty tool-call response.');
      const content = typeof assistant.content === 'string' ? assistant.content : '';
      captured.push({ role: 'assistant', text: content });
      finalText = content;
      const calls = Array.isArray(assistant.tool_calls) ? assistant.tool_calls.slice(0, 8) : [];
      if (calls.length === 0) break;
      messages.push({ role: 'assistant', content: assistant.content ?? null, tool_calls: calls });
      for (const call of calls) {
        const callId = typeof call.id === 'string' ? call.id : '';
        const name = call.function?.name ?? '';
        const tool = toolMap.get(name);
        let result: unknown;
        try {
          const argsValue = JSON.parse(call.function?.arguments ?? '{}') as unknown;
          if (!argsValue || typeof argsValue !== 'object' || Array.isArray(argsValue)) {
            throw new Error('Tool arguments must be a JSON object.');
          }
          if (!tool) throw new Error('Tool is not in the allowlist.');
          result = await tool.execute(argsValue as Record<string, unknown>);
        } catch (error) {
          result = { error: sanitizeSafeErrorMessage(error, 'Tool execution failed.') };
        }
        const resultText = typeof result === 'string' ? result : JSON.stringify(result ?? null);
        if (Buffer.byteLength(resultText, 'utf8') > 32 * 1024) {
          throw new Error('LM Studio tool output exceeded the 32 KiB limit.');
        }
        messages.push({ role: 'tool', tool_call_id: callId, content: resultText });
        captured.push({ role: 'tool', text: resultText });
      }
    }
    if (signal.aborted) throw new Error(wasTimedOut() ? 'LM Studio tool request timed out.' : 'LM Studio tool request aborted.');
    if (rounds >= roundsCap && !finalText) throw new Error('LM Studio tool execution exceeded the prediction-round budget.');
    return {
      provider: 'lm-studio',
      model: requestedModel,
      rounds: Math.min(rounds + 1, roundsCap),
      totalExecutionTimeSeconds: (Date.now() - startedAt) / 1000,
      messages: captured,
      finalText,
    };
  } finally {
    cleanup();
  }
}
