import {
  PROMPT_DIRECTOR_JSON_SCHEMA,
  PROMPT_DIRECTOR_MODEL,
  PROMPT_DIRECTOR_SYSTEM_PROMPT,
  extractJsonFromModelText,
  extractMetaResponseText,
} from './promptDirector.ts';
import { isPlainRecord, readBoundedResponseText } from './runtime/core.ts';
import { lookup as dnsLookup } from 'node:dns/promises';
import { request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';
import { Readable } from 'node:stream';

export type AiFailureKind =
  | 'rate_limited'
  | 'schema_invalid'
  | 'budget_exceeded'
  | 'timeout'
  | 'aborted'
  | 'oversized'
  | 'network_error'
  | 'auth_error'
  | 'invalid_json';

export interface StructuredPromptAttemptTelemetry {
  provider: string;
  model: string;
  durationMs: number;
  outcome: 'ok' | AiFailureKind;
  repaired?: boolean;
  httpStatus?: number;
}

export interface SkippedProviderTelemetry {
  provider: string;
  reason: string;
}

export interface StructuredPromptResult {
  provider: string;
  model: string;
  text: string;
  repaired?: boolean;
  repairAttempts?: number;
  fallbackUsed?: boolean;
  freeOnlyApplied?: boolean;
  skippedProviders?: SkippedProviderTelemetry[];
  attempts?: StructuredPromptAttemptTelemetry[];
}

export type StructuredPromptDetailedOutcome =
  | { ok: true; result: StructuredPromptResult }
  | {
      ok: false;
      attempts: StructuredPromptAttemptTelemetry[];
      errorCode: 'NO_ELIGIBLE_PROVIDER' | 'ALL_PROVIDERS_FAILED' | 'ABORTED';
      freeOnlyApplied?: boolean;
      skippedProviders?: SkippedProviderTelemetry[];
    };

export interface StructuredPromptOptions {
  diagnoseText?: (text: string) => string[];
  maxRepairAttempts?: number;
  signal?: AbortSignal;
}

export type TextAiProviderId =
  | 'meta-model-api'
  | 'google-gemini'
  | 'openai'
  | 'groq'
  | 'cerebras'
  | 'nvidia-nim'
  | 'mistral'
  | 'cohere'
  | 'cloudflare-workers-ai'
  | 'huggingface'
  | 'github-models'
  | 'openrouter'
  | 'ollama';

export const SUPPORTED_TEXT_AI_PROVIDERS: readonly TextAiProviderId[] = [
  'meta-model-api',
  'google-gemini',
  'openai',
  'groq',
  'cerebras',
  'nvidia-nim',
  'mistral',
  'cohere',
  'cloudflare-workers-ai',
  'huggingface',
  'github-models',
  'openrouter',
  'ollama',
] as const;

export interface TextAiProviderOverride {
  provider: TextAiProviderId;
  apiKey?: string;
  accountId?: string;
  model?: string;
  endpointUrl?: string;
}

const DEFAULT_MODEL_IDS: Record<TextAiProviderId, string> = {
  'meta-model-api': PROMPT_DIRECTOR_MODEL,
  'google-gemini': 'gemini-4-hydrogen',
  openai: 'gpt-4.1-mini',
  groq: 'openai/gpt-oss-120b',
  cerebras: 'llama3.3-70b',
  'nvidia-nim': 'openai/gpt-oss-20b',
  mistral: 'mistral-small-latest',
  cohere: 'command-r7b-12-2024',
  'cloudflare-workers-ai': '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  huggingface: 'meta-llama/Llama-3.3-70B-Instruct',
  'github-models': 'openai/gpt-4o-mini',
  openrouter: 'openrouter/free',
  ollama: 'llama3.2',
};

const FREE_ONLY_MODEL_IDS: Partial<Record<TextAiProviderId, readonly string[]>> = {
  'google-gemini': ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-4-neon', 'gemini-helium'],
  // OpenAI API is paid/account-billed; intentionally excluded from free-only routing.
  groq: ['openai/gpt-oss-120b'],
  cerebras: ['llama3.3-70b', 'qwen-3-32b', 'gpt-oss-120b'],
  'nvidia-nim': ['openai/gpt-oss-20b'],
  mistral: ['mistral-small-latest', 'open-mistral-nemo'],
  cohere: ['command-r7b-12-2024'],
  'cloudflare-workers-ai': ['@cf/meta/llama-3.3-70b-instruct-fp8-fast'],
  huggingface: ['meta-llama/Llama-3.3-70B-Instruct', 'Qwen/Qwen2.5-72B-Instruct'],
  'github-models': ['openai/gpt-4o-mini', 'meta/Llama-3.3-70B-Instruct'],
  openrouter: ['openrouter/free'],
  ollama: ['llama3.2', 'qwen2.5:7b', 'gemma3:4b', 'mistral'],
};

const SAFE_SERVER_MODEL_OVERRIDES: Record<TextAiProviderId, readonly string[]> = {
  'meta-model-api': ['muse-wonder-1.0'],
  'google-gemini': ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-4-neon', 'gemini-helium'],
  openai: ['gpt-4.1-mini', 'gpt-4.1', 'gpt-4o-mini'],
  // OpenAI API is paid/account-billed; intentionally excluded from free-only routing.
  groq: ['openai/gpt-oss-120b'],
  cerebras: ['llama3.3-70b', 'qwen-3-32b', 'gpt-oss-120b'],
  'nvidia-nim': ['openai/gpt-oss-20b'],
  mistral: ['mistral-small-latest', 'open-mistral-nemo'],
  cohere: ['command-r7b-12-2024'],
  'cloudflare-workers-ai': ['@cf/meta/llama-3.3-70b-instruct-fp8-fast'],
  huggingface: ['meta-llama/Llama-3.3-70B-Instruct', 'Qwen/Qwen2.5-72B-Instruct'],
  'github-models': ['openai/gpt-4o-mini', 'meta/Llama-3.3-70B-Instruct'],
  openrouter: ['openrouter/free'],
  ollama: ['llama3.2', 'qwen2.5:7b', 'gemma3:4b', 'mistral'],
};

type ProviderAttempt = {
  kind: 'http';
  provider: string;
  model: string;
  url: string;
  apiKey?: string;
  buildBody: (repairInstruction?: string) => unknown;
  readText: (payload: unknown) => string;
  headers?: Record<string, string>;
};


function openAiText(payload: unknown): string {
  if (!isPlainRecord(payload) || !Array.isArray(payload.choices)) return '';
  const first = payload.choices[0];
  if (!isPlainRecord(first) || !isPlainRecord(first.message)) return '';
  const content = first.message.content;
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content.flatMap((part) => isPlainRecord(part) && typeof part.text === 'string' ? [part.text] : []).join('\n').trim();
  }
  return '';
}

function geminiText(payload: unknown): string {
  if (!isPlainRecord(payload) || !Array.isArray(payload.candidates)) return '';
  const candidate = payload.candidates[0];
  if (!isPlainRecord(candidate) || !isPlainRecord(candidate.content) || !Array.isArray(candidate.content.parts)) return '';
  return candidate.content.parts.flatMap((part) => isPlainRecord(part) && typeof part.text === 'string' ? [part.text] : []).join('\n').trim();
}

function cohereText(payload: unknown): string {
  if (!isPlainRecord(payload) || !isPlainRecord(payload.message) || !Array.isArray(payload.message.content)) return '';
  return payload.message.content.flatMap((part) => isPlainRecord(part) && part.type === 'text' && typeof part.text === 'string' ? [part.text] : []).join('\n').trim();
}

function normalizeModelOutputText(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^```/i.test(trimmed) || /```json\b/i.test(trimmed)) {
    return extractJsonFromModelText(trimmed);
  }
  return trimmed;
}

/**
 * Rejects IPv4 ranges that are not globally routable. This is deliberately
 * conservative because Ollama endpoints are configured by deployment operators.
 */
function isBlockedOllamaIpv4(host: string): boolean {
  const parts = host.split('.');
  if (parts.length !== 4) return false;
  const octets = parts.map(Number);
  if (!octets.every((value, index) => parts[index] !== '' && Number.isInteger(value) && value >= 0 && value <= 255)) return false;
  const [a, b, c] = octets as [number, number, number, number];
  return (
    a === 0 || a === 10 || a === 127 ||
    (a === 100 && b! >= 64 && b! <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b! >= 16 && b! <= 31) ||
    (a === 192 && b === 0 && c <= 2) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 192 && b === 31 && c === 196) ||
    (a === 192 && b === 52 && c === 193) ||
    (a === 192 && b === 175 && c === 48) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224
  );
}

function isBlockedOllamaHostname(host: string): boolean {
  const normalized = host.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (
    normalized === 'localhost' || normalized.endsWith('.localhost') ||
    normalized.endsWith('.local') || normalized.endsWith('.internal') ||
    normalized === 'metadata' || normalized === 'metadata.google' ||
    normalized === 'metadata.google.internal' || normalized === 'instance-data.ec2.internal'
  ) return true;
  // Reject IPv6 literals conservatively, including mapped and local ranges.
  if (normalized.includes(':')) return true;
  return isBlockedOllamaIpv4(normalized);
}

type OllamaResolvedAddress = { address: string; family: number };
type OllamaDnsResolver = (hostname: string) => Promise<OllamaResolvedAddress[]>;

const resolveOllamaDns: OllamaDnsResolver = async (hostname) =>
  dnsLookup(hostname, { all: true, verbatim: true });

/**
 * Resolve once and reject the entire DNS answer set unless every record is a
 * public IPv4 address. The selected address is pinned into the socket lookup
 * callback so the HTTP client cannot perform a second, rebinding lookup.
 */
export async function resolveSafeOllamaAddress(
  hostname: string,
  resolver: OllamaDnsResolver = resolveOllamaDns,
): Promise<string | null> {
  const normalized = hostname.toLowerCase().replace(/\.$/, '');
  if (!normalized || isBlockedOllamaHostname(normalized)) return null;

  let addresses: OllamaResolvedAddress[];
  try {
    addresses = await resolver(normalized);
  } catch {
    return null;
  }
  if (!Array.isArray(addresses) || addresses.length === 0) return null;

  for (const entry of addresses) {
    if (
      !entry || entry.family !== 4 || isIP(entry.address) !== 4 ||
      isBlockedOllamaIpv4(entry.address)
    ) return null;
  }
  return addresses[0]!.address;
}

/**
 * HTTPS-only Ollama transport. It keeps the original host for HTTP Host and
 * TLS certificate validation while pinning the TCP connection to the address
 * validated above. Node's https.request does not follow redirects.
 */
async function fetchOllamaPinned(rawUrl: string, init: RequestInit): Promise<Response> {
  const url = new URL(rawUrl);
  if (url.protocol !== 'https:') throw new TypeError('Pinned Ollama transport requires HTTPS');

  const address = await resolveSafeOllamaAddress(url.hostname);
  if (!address) throw new Error('Ollama hostname did not resolve exclusively to public IPv4 addresses');

  const requestHeaders: Record<string, string> = {};
  new Headers(init.headers).forEach((value, key) => { requestHeaders[key] = value; });
  if (!requestHeaders['accept-encoding']) requestHeaders['accept-encoding'] = 'identity';

  return new Promise<Response>((resolve, reject) => {
    const request = httpsRequest({
      protocol: 'https:',
      hostname: url.hostname,
      port: url.port ? Number(url.port) : 443,
      path: url.pathname + url.search,
      method: init.method ?? 'GET',
      headers: requestHeaders,
      signal: init.signal ?? undefined,
      rejectUnauthorized: true,
      lookup: (_hostname, _options, callback) => callback(null, address, 4),
    }, (incoming) => {
      const responseHeaders = new Headers();
      for (const [name, value] of Object.entries(incoming.headers)) {
        if (typeof value === 'string') responseHeaders.set(name, value);
        else if (Array.isArray(value)) for (const item of value) responseHeaders.append(name, item);
      }
      const status = incoming.statusCode ?? 502;
      const body = status === 204 || status === 205 || status === 304
        ? (incoming.resume(), null)
        : Readable.toWeb(incoming) as ReadableStream<Uint8Array>;
      resolve(new Response(body, {
        status,
        ...(incoming.statusMessage ? { statusText: incoming.statusMessage } : {}),
        headers: responseHeaders,
      }));
    });

    request.once('error', reject);
    if (typeof init.body === 'string') request.end(init.body);
    else if (init.body === undefined || init.body === null) request.end();
    else request.destroy(new TypeError('Pinned Ollama transport accepts only string or empty request bodies'));
  });
}

/**
 * Validates the configured Ollama origin. Every HTTPS request is separately
 * resolved, checked and pinned to a public IPv4 address by fetchOllamaPinned.
 */
export function resolveSafeOllamaBaseUrl(rawUrl: string | undefined, vercelFlag?: string | undefined): string | null {
  const raw = rawUrl?.trim();
  if (!raw || raw.length > 2_048) return null;
  try {
    const parsed = new URL(raw);
    if (
      parsed.username || parsed.password || parsed.search || parsed.hash ||
      (parsed.pathname !== '/' && parsed.pathname !== '')
    ) return null;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    const isVercel = ['1', 'true'].includes(vercelFlag?.trim().toLowerCase() ?? '');
    const isLocalHttpHost = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '10.0.2.2';
    if (isVercel) {
      if (parsed.protocol !== 'https:' || isBlockedOllamaHostname(host)) return null;
    } else if (parsed.protocol === 'https:') {
      if (isBlockedOllamaHostname(host)) return null;
    } else if (parsed.protocol === 'http:') {
      if (!isLocalHttpHost) return null;
    } else return null;
    return parsed.origin;
  } catch {
    return null;
  }
}


function buildOpenAiAttempt(
  provider: TextAiProviderId,
  model: string,
  url: string,
  apiKey: string | undefined,
  serializedInput: string,
  extra?: { responseFormat?: boolean; headers?: Record<string, string> },
): ProviderAttempt {
  return {
    kind: 'http',
    provider,
    model,
    url,
    ...(apiKey ? { apiKey } : {}),
    ...(extra?.headers ? { headers: extra.headers } : {}),
    buildBody: (repairInstruction?: string) => ({
      model,
      temperature: 0.6,
      max_tokens: 6500,
      ...(extra?.responseFormat === false ? {} : { response_format: { type: 'json_object' } }),
      messages: [
        { role: 'system', content: PROMPT_DIRECTOR_SYSTEM_PROMPT },
        { role: 'user', content: repairInstruction ?? serializedInput },
      ],
    }),
    readText: openAiText,
  };
}

interface BuiltAttemptPlan {
  attempts: ProviderAttempt[];
  freeOnlyApplied: boolean;
  skippedProviders: SkippedProviderTelemetry[];
}

function buildAttempts(input: unknown, env: Record<string, string | undefined>, override?: TextAiProviderOverride): BuiltAttemptPlan {
  // Strict offline mode is a hard network boundary for this server-side router.
  // On-device Android inference and the in-process procedural renderer are separate
  // local execution paths and must be invoked directly by their canonical owners.
  if (env.MUNGIL_AI_OFFLINE_ONLY?.trim().toLowerCase() === 'true') {
    return {
      attempts: [],
      freeOnlyApplied: env.MUNGIL_AI_FREE_ONLY?.trim().toLowerCase() !== 'false',
      skippedProviders: [{ provider: 'remote-text-router', reason: 'offline_only_policy' }],
    };
  }
  let effectiveEnv = env;
  if (override) {
    const scopedEnv: Record<string, string | undefined> = { ...env };
    for (const key of [
      'META_MODEL_API_KEY', 'META_API_KEY', 'MODEL_API_KEY', 'GEMINI_API_KEY', 'OPENAI_API_KEY',
      'GROQ_API_KEY', 'CEREBRAS_API_KEY', 'NVIDIA_API_KEY', 'MISTRAL_API_KEY',
      'COHERE_API_KEY', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID',
      'HF_TOKEN', 'HUGGINGFACE_API_KEY', 'GITHUB_MODELS_TOKEN', 'OPENROUTER_API_KEY',
      'OLLAMA_BASE_URL', 'OLLAMA_API_KEY',
    ]) scopedEnv[key] = undefined;
    const keyMap: Record<TextAiProviderId, string> = {
      'meta-model-api': 'META_MODEL_API_KEY',
      'google-gemini': 'GEMINI_API_KEY',
      openai: 'OPENAI_API_KEY',
      groq: 'GROQ_API_KEY',
      cerebras: 'CEREBRAS_API_KEY',
      'nvidia-nim': 'NVIDIA_API_KEY',
      mistral: 'MISTRAL_API_KEY',
      cohere: 'COHERE_API_KEY',
      'cloudflare-workers-ai': 'CLOUDFLARE_API_TOKEN',
      huggingface: 'HF_TOKEN',
      'github-models': 'GITHUB_MODELS_TOKEN',
      openrouter: 'OPENROUTER_API_KEY',
      ollama: 'OLLAMA_BASE_URL',
    };
    const modelMap: Record<TextAiProviderId, string> = {
      'meta-model-api': 'META_TEXT_MODEL',
      'google-gemini': 'GEMINI_TEXT_MODEL',
      openai: 'OPENAI_TEXT_MODEL',
      groq: 'GROQ_TEXT_MODEL',
      cerebras: 'CEREBRAS_TEXT_MODEL',
      'nvidia-nim': 'NVIDIA_TEXT_MODEL',
      mistral: 'MISTRAL_TEXT_MODEL',
      cohere: 'COHERE_TEXT_MODEL',
      'cloudflare-workers-ai': 'CLOUDFLARE_TEXT_MODEL',
      huggingface: 'HF_TEXT_MODEL',
      'github-models': 'GITHUB_MODELS_TEXT_MODEL',
      openrouter: 'OPENROUTER_FREE_MODEL',
      ollama: 'OLLAMA_TEXT_MODEL',
    };
    const sessionKey = override.apiKey?.trim();
    const serverKey = override.provider === 'meta-model-api'
      ? env.META_MODEL_API_KEY?.trim() || env.META_API_KEY?.trim() || env.MODEL_API_KEY?.trim()
      : override.provider === 'huggingface'
        ? env.HF_TOKEN?.trim() || env.HUGGINGFACE_API_KEY?.trim()
        : env[keyMap[override.provider]]?.trim();
    const requestedModel = override.model?.trim();
    const configuredModel = override.provider === 'meta-model-api'
      ? env.META_TEXT_MODEL?.trim() || env.MUSE_WONDER_MODEL?.trim() || DEFAULT_MODEL_IDS['meta-model-api']
      : env[modelMap[override.provider]]?.trim() || DEFAULT_MODEL_IDS[override.provider];
    if (requestedModel && !sessionKey && serverKey
      && requestedModel !== configuredModel
      && !SAFE_SERVER_MODEL_OVERRIDES[override.provider].includes(requestedModel)) {
      return {
        attempts: [],
        freeOnlyApplied: env.MUNGIL_AI_FREE_ONLY?.trim().toLowerCase() !== 'false',
        skippedProviders: [{ provider: override.provider, reason: 'unapproved_server_model_override' }],
      };
    }
    if (override.provider === 'ollama') {
      scopedEnv.OLLAMA_BASE_URL = override.endpointUrl?.trim() || env.OLLAMA_BASE_URL;
      if (sessionKey) scopedEnv.OLLAMA_API_KEY = sessionKey;
    } else {
      scopedEnv[keyMap[override.provider]] = sessionKey || serverKey;
    }
    if (override.provider === 'cloudflare-workers-ai') {
      scopedEnv.CLOUDFLARE_ACCOUNT_ID = override.accountId?.trim() || env.CLOUDFLARE_ACCOUNT_ID;
    }

    if (requestedModel) scopedEnv[modelMap[override.provider]] = requestedModel;
    effectiveEnv = scopedEnv;
  }

  const serialized = JSON.stringify(input) ?? 'null';
  const attempts: ProviderAttempt[] = [];
  const metaKeyCandidate = effectiveEnv.META_MODEL_API_KEY?.trim() || effectiveEnv.META_API_KEY?.trim() || effectiveEnv.MODEL_API_KEY?.trim();
  const metaKey = metaKeyCandidate && metaKeyCandidate.length > 8 && metaKeyCandidate.length <= 512 ? metaKeyCandidate : undefined;
  if (metaKey) {
    const metaModel = effectiveEnv.META_TEXT_MODEL?.trim() || effectiveEnv.MUSE_WONDER_MODEL?.trim() || DEFAULT_MODEL_IDS['meta-model-api'];
    attempts.push({
      kind: 'http',
      provider: 'meta-model-api',
      model: metaModel,
      url: 'https://api.meta.ai/v1/responses',
      apiKey: metaKey,
      headers: {},
      buildBody: (repairInstruction?: string) => ({
        model: metaModel,
        reasoning: { effort: 'high' },
        max_output_tokens: 6500,
        stream: false,
        text: { format: { type: 'json_schema', name: 'mungil_game_prompt_package', strict: true, schema: PROMPT_DIRECTOR_JSON_SCHEMA } },
        input: [
          { role: 'developer', content: [{ type: 'input_text', text: PROMPT_DIRECTOR_SYSTEM_PROMPT }] },
          { role: 'user', content: [{ type: 'input_text', text: repairInstruction ?? serialized }] },
        ],
      }),
      readText: extractMetaResponseText,
    });
  }

  const geminiKey = effectiveEnv.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    const geminiModel = effectiveEnv.GEMINI_TEXT_MODEL?.trim() || DEFAULT_MODEL_IDS['google-gemini'];
    attempts.push({
      kind: 'http',
      provider: 'google-gemini',
      model: geminiModel,
      url: 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(geminiModel) + ':generateContent',
      apiKey: geminiKey,
      headers: { 'x-goog-api-key': geminiKey },
      buildBody: (repairInstruction?: string) => ({
        systemInstruction: { parts: [{ text: PROMPT_DIRECTOR_SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: repairInstruction ?? serialized }] }],
        generationConfig: { responseMimeType: 'application/json', responseJsonSchema: PROMPT_DIRECTOR_JSON_SCHEMA, maxOutputTokens: 6500 },
      }),
      readText: geminiText,
    });
  }

  const openAiKey = effectiveEnv.OPENAI_API_KEY?.trim();
  if (openAiKey) {
    const model = effectiveEnv.OPENAI_TEXT_MODEL?.trim() || DEFAULT_MODEL_IDS.openai;
    attempts.push(buildOpenAiAttempt('openai', model, 'https://api.openai.com/v1/chat/completions', openAiKey, serialized));
  }

  const groqKey = effectiveEnv.GROQ_API_KEY?.trim();
  if (groqKey) {
    const model = effectiveEnv.GROQ_TEXT_MODEL?.trim() || DEFAULT_MODEL_IDS.groq;
    attempts.push(buildOpenAiAttempt('groq', model, 'https://api.groq.com/openai/v1/chat/completions', groqKey, serialized));
  }

  const cerebrasKey = effectiveEnv.CEREBRAS_API_KEY?.trim();
  if (cerebrasKey) {
    const model = effectiveEnv.CEREBRAS_TEXT_MODEL?.trim() || DEFAULT_MODEL_IDS.cerebras;
    attempts.push(buildOpenAiAttempt('cerebras', model, 'https://api.cerebras.ai/v1/chat/completions', cerebrasKey, serialized));
  }

  const nvidiaKey = effectiveEnv.NVIDIA_API_KEY?.trim();
  if (nvidiaKey) {
    const model = effectiveEnv.NVIDIA_TEXT_MODEL?.trim() || DEFAULT_MODEL_IDS['nvidia-nim'];
    attempts.push({
      ...buildOpenAiAttempt('nvidia-nim', model, 'https://integrate.api.nvidia.com/v1/chat/completions', nvidiaKey, serialized),
      buildBody: (repairInstruction?: string) => ({
        model,
        temperature: 0.6,
        max_tokens: 6500,
        response_format: { type: 'json_object' },
        stream: false,
        messages: [
          { role: 'system', content: PROMPT_DIRECTOR_SYSTEM_PROMPT },
          { role: 'user', content: repairInstruction ?? serialized },
        ],
      }),
    });
  }

  const mistralKey = effectiveEnv.MISTRAL_API_KEY?.trim();
  if (mistralKey) {
    const model = effectiveEnv.MISTRAL_TEXT_MODEL?.trim() || DEFAULT_MODEL_IDS.mistral;
    attempts.push(buildOpenAiAttempt('mistral', model, 'https://api.mistral.ai/v1/chat/completions', mistralKey, serialized));
  }

  const cohereKey = effectiveEnv.COHERE_API_KEY?.trim();
  if (cohereKey) {
    const model = effectiveEnv.COHERE_TEXT_MODEL?.trim() || DEFAULT_MODEL_IDS.cohere;
    attempts.push({
      kind: 'http',
      provider: 'cohere',
      model,
      url: 'https://api.cohere.com/v2/chat',
      apiKey: cohereKey,
      buildBody: (repairInstruction?: string) => ({
        model,
        stream: false,
        temperature: 0.6,
        max_tokens: 6500,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: PROMPT_DIRECTOR_SYSTEM_PROMPT },
          { role: 'user', content: repairInstruction ?? serialized },
        ],
      }),
      readText: cohereText,
    });
  }

  const cloudflareToken = effectiveEnv.CLOUDFLARE_API_TOKEN?.trim();
  const cloudflareAccount = effectiveEnv.CLOUDFLARE_ACCOUNT_ID?.trim();
  if (cloudflareToken && cloudflareAccount) {
    const model = effectiveEnv.CLOUDFLARE_TEXT_MODEL?.trim() || DEFAULT_MODEL_IDS['cloudflare-workers-ai'];
    attempts.push(
      buildOpenAiAttempt(
        'cloudflare-workers-ai',
        model,
        'https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(cloudflareAccount) + '/ai/v1/chat/completions',
        cloudflareToken,
        serialized,
      ),
    );
  }

  const hfKey = effectiveEnv.HF_TOKEN?.trim() || effectiveEnv.HUGGINGFACE_API_KEY?.trim();
  if (hfKey) {
    const model = effectiveEnv.HF_TEXT_MODEL?.trim() || effectiveEnv.HUGGINGFACE_TEXT_MODEL?.trim() || DEFAULT_MODEL_IDS.huggingface;
    attempts.push(
      buildOpenAiAttempt('huggingface', model, 'https://router.huggingface.co/v1/chat/completions', hfKey, serialized, {
        responseFormat: false,
      }),
    );
  }

  const githubModelsToken = effectiveEnv.GITHUB_MODELS_TOKEN?.trim();
  if (githubModelsToken) {
    const model = effectiveEnv.GITHUB_MODELS_TEXT_MODEL?.trim() || DEFAULT_MODEL_IDS['github-models'];
    attempts.push(
      buildOpenAiAttempt('github-models', model, 'https://models.github.ai/inference/chat/completions', githubModelsToken, serialized),
    );
  }

  const openRouterKey = effectiveEnv.OPENROUTER_API_KEY?.trim();
  if (openRouterKey) {
    const model = effectiveEnv.OPENROUTER_FREE_MODEL?.trim() || DEFAULT_MODEL_IDS.openrouter;
    attempts.push(buildOpenAiAttempt('openrouter', model, 'https://openrouter.ai/api/v1/chat/completions', openRouterKey, serialized));
  }

  const ollamaOrigin = resolveSafeOllamaBaseUrl(effectiveEnv.OLLAMA_BASE_URL, effectiveEnv.VERCEL);
  if (ollamaOrigin) {
    const model = effectiveEnv.OLLAMA_TEXT_MODEL?.trim() || DEFAULT_MODEL_IDS.ollama;
    const ollamaKey = effectiveEnv.OLLAMA_API_KEY?.trim() || undefined;
    attempts.push(buildOpenAiAttempt('ollama', model, `${ollamaOrigin}/v1/chat/completions`, ollamaKey, serialized));
  }

  const priority: Record<string, number> = {
    'meta-model-api': 10,
    ollama: 16,
    'google-gemini': 20,
    openai: 25,
    groq: 30,
    cerebras: 32,
    'nvidia-nim': 35,
    mistral: 38,
    cohere: 40,
    'cloudflare-workers-ai': 45,
    huggingface: 46,
    'github-models': 48,
    openrouter: 50,
  };
  const freeOnly = env.MUNGIL_AI_FREE_ONLY?.trim().toLowerCase() !== 'false';
  const skippedProviders: SkippedProviderTelemetry[] = [];
  const eligibleAttempts = freeOnly
    ? attempts.filter((attempt) => {
        if (attempt.provider === 'meta-model-api') {
          skippedProviders.push({ provider: attempt.provider, reason: 'excluded_by_free_only_policy' });
          return false;
        }
        const allowedModels = FREE_ONLY_MODEL_IDS[attempt.provider as TextAiProviderId] ?? [];
        if (!allowedModels.includes(attempt.model)) {
          skippedProviders.push({ provider: attempt.provider, reason: 'model_not_in_free_allowlist' });
          return false;
        }
        return true;
      })
    : attempts;
  return {
    attempts: eligibleAttempts.sort((a, b) => (priority[a.provider] ?? 100) - (priority[b.provider] ?? 100)),
    freeOnlyApplied: freeOnly,
    skippedProviders,
  };
}

function classifyHttpFailure(status: number): AiFailureKind {
  if (status === 429) return 'rate_limited';
  if (status === 401 || status === 403) return 'auth_error';
  if (status === 402 || status === 409) return 'budget_exceeded';
  return 'network_error';
}

function parseRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (/^\d{1,4}$/.test(trimmed)) {
    return Math.min(1_500, Math.max(50, Number(trimmed) * 1000));
  }
  const timestamp = Date.parse(trimmed);
  if (Number.isFinite(timestamp)) {
    const delta = timestamp - Date.now();
    if (delta <= 0) return 50;
    return Math.min(1_500, Math.max(50, delta));
  }
  return null;
}

function isRetryableTransientStatus(status: number): boolean {
  return status === 429 || status === 502 || status === 503 || status === 504;
}

function sleepMs(ms: number, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function buildRepairMessage(rawInput: unknown, brokenOutput: string, issues: string[]): string {
  const inputExcerpt = (JSON.stringify(rawInput) ?? '{}').slice(0, 1_500);
  const brokenExcerpt = brokenOutput.slice(0, 3_500);
  const issueList = issues.slice(0, 8).map((item, idx) => `${idx + 1}. ${item}`).join('\n');
  return [
    'REPAIR TASK: The previous JSON output failed local schema validation.',
    'Fix ONLY the failing fields while keeping all valid creative intent intact. Return strictly valid JSON matching the schema.',
    `Validation errors:\n${issueList || 'Output did not satisfy schema constraints.'}`,
    `Original request:\n${inputExcerpt}`,
    `Previous invalid output:\n${brokenExcerpt}`,
  ].join('\n\n');
}

/**
 * Routes one structured prompt request through configured text providers in priority order,
 * preserving full attempt diagnostics even when all providers fail.
 */
export async function generateStructuredPromptDetailed(
  input: unknown,
  validateText: (text: string) => boolean,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
  providerOverride?: TextAiProviderOverride,
  options?: StructuredPromptOptions,
): Promise<StructuredPromptDetailedOutcome> {
  if (options?.signal?.aborted) {
    return { ok: false, attempts: [], errorCode: 'ABORTED' };
  }
  const deadline = Date.now() + 24_000;
  const { attempts, freeOnlyApplied, skippedProviders } = buildAttempts(input, env, providerOverride);
  if (attempts.length === 0) {
    return {
      ok: false,
      attempts: [],
      errorCode: 'NO_ELIGIBLE_PROVIDER',
      ...(skippedProviders.length > 0 ? { freeOnlyApplied, skippedProviders } : {}),
    };
  }
  const telemetry: StructuredPromptAttemptTelemetry[] = [];
  const maxRepairs = Math.max(0, Math.min(1, Math.floor(options?.maxRepairAttempts ?? (options?.diagnoseText ? 1 : 0))));
  let totalRepairAttempts = 0;

  for (let attemptIndex = 0; attemptIndex < attempts.length; attemptIndex += 1) {
    if (options?.signal?.aborted) {
      return {
        ok: false,
        attempts: telemetry,
        errorCode: 'ABORTED',
        freeOnlyApplied,
        ...(skippedProviders.length > 0 ? { skippedProviders } : {}),
      };
    }
    const attempt = attempts[attemptIndex]!;
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) break;
    const remainingAttempts = attempts.length - attemptIndex;
    const timeoutMs = Math.min(20_000, remainingMs, Math.max(2_000, Math.floor(remainingMs / remainingAttempts)));
    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    options?.signal?.addEventListener('abort', onExternalAbort, { once: true });
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const attemptStart = Date.now();

    const recordAttempt = (outcome: 'ok' | AiFailureKind, model: string, repaired = false, httpStatus?: number) => {
      telemetry.push({
        provider: attempt.provider,
        model,
        durationMs: Math.max(0, Date.now() - attemptStart),
        outcome,
        ...(repaired ? { repaired } : {}),
        ...(httpStatus !== undefined ? { httpStatus } : {}),
      });
    };

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(attempt.apiKey ? { Authorization: 'Bearer ' + attempt.apiKey } : {}),
        ...(attempt.headers ?? {}),
      };
      // Gemini's native generateContent endpoint uses x-goog-api-key, not Bearer auth.
      if (attempt.provider === 'google-gemini') delete headers.Authorization;

      const sendRequest = (body: string) => {
        const requestInit: RequestInit = {
          method: 'POST',
          headers,
          signal: controller.signal,
          redirect: 'error',
          body,
        };
        if (attempt.provider === 'ollama' && attempt.url.startsWith('https:') && fetchImpl === fetch) {
          return fetchOllamaPinned(attempt.url, requestInit);
        }
        return fetchImpl(attempt.url, requestInit);
      };
      const bodyJson = JSON.stringify(attempt.buildBody());
      let response = await sendRequest(bodyJson);

      // Bounded single transient retry only when upstream provides Retry-After (or 503) and ample deadline remains.
      if (!response.ok && isRetryableTransientStatus(response.status) && !options?.signal?.aborted) {
        const retryWait = parseRetryAfterMs(response.headers?.get('retry-after') ?? null);
        if (retryWait !== null && deadline - Date.now() > retryWait + 3_000) {
          await response.body?.cancel().catch(() => undefined);
          const slept = await sleepMs(retryWait, options?.signal);
          if (!slept || options?.signal?.aborted) {
            recordAttempt('aborted', attempt.model, false, response.status);
            return {
              ok: false,
              attempts: telemetry,
              errorCode: 'ABORTED',
              freeOnlyApplied,
              ...(skippedProviders.length > 0 ? { skippedProviders } : {}),
            };
          }
          if (deadline - Date.now() > 1_000) {
            response = await sendRequest(bodyJson);
          }
        }
      }

      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        recordAttempt(classifyHttpFailure(response.status), attempt.model, false, response.status);
        continue;
      }
      const responseText = await readBoundedResponseText(response, 256 * 1024);
      if (responseText === null) {
        recordAttempt('oversized', attempt.model, false);
        continue;
      }
      let payload: unknown;
      try { payload = JSON.parse(responseText) as unknown; } catch {
        recordAttempt('invalid_json', attempt.model, false);
        continue;
      }
      const text = normalizeModelOutputText(attempt.readText(payload));
      if (text && validateText(text)) {
        recordAttempt('ok', attempt.model, false);
        return {
          ok: true,
          result: {
            provider: attempt.provider,
            model: attempt.model,
            text,
            repairAttempts: totalRepairAttempts,
            fallbackUsed: attemptIndex > 0,
            freeOnlyApplied,
            ...(skippedProviders.length > 0 ? { skippedProviders } : {}),
            attempts: telemetry,
          },
        };
      }

      if (text && maxRepairs > 0 && options?.diagnoseText && !options?.signal?.aborted && deadline - Date.now() > 2_500) {
        const issues = options.diagnoseText(text);
        if (issues.length > 0) {
          totalRepairAttempts += 1;
          const repairRes = await sendRequest(JSON.stringify(attempt.buildBody(buildRepairMessage(input, text, issues))));
          if (repairRes.ok) {
            const repairRaw = await readBoundedResponseText(repairRes, 256 * 1024);
            if (repairRaw !== null) {
              try {
                const repairPayload = JSON.parse(repairRaw) as unknown;
                const repairedText = normalizeModelOutputText(attempt.readText(repairPayload));
                if (repairedText && validateText(repairedText)) {
                  recordAttempt('ok', attempt.model, true);
                  return {
                    ok: true,
                    result: {
                      provider: attempt.provider,
                      model: attempt.model,
                      text: repairedText,
                      repaired: true,
                      repairAttempts: totalRepairAttempts,
                      fallbackUsed: attemptIndex > 0,
                      freeOnlyApplied,
                      ...(skippedProviders.length > 0 ? { skippedProviders } : {}),
                      attempts: telemetry,
                    },
                  };
                }
              } catch {
                // Fall through to next provider
              }
            }
          } else {
            await repairRes.body?.cancel().catch(() => undefined);
          }
        }
      }
      recordAttempt('schema_invalid', attempt.model, false);
    } catch (error) {
      const externallyAborted = Boolean(options?.signal?.aborted);
      const isTimeout = error instanceof Error && error.name === 'AbortError';
      recordAttempt(externallyAborted ? 'aborted' : isTimeout ? 'timeout' : 'network_error', attempt.model, false);
      if (externallyAborted) {
        return {
          ok: false,
          attempts: telemetry,
          errorCode: 'ABORTED',
          freeOnlyApplied,
          ...(skippedProviders.length > 0 ? { skippedProviders } : {}),
        };
      }
    } finally {
      clearTimeout(timeout);
      options?.signal?.removeEventListener('abort', onExternalAbort);
    }
  }
  return {
    ok: false,
    attempts: telemetry,
    errorCode: 'ALL_PROVIDERS_FAILED',
    freeOnlyApplied,
    ...(skippedProviders.length > 0 ? { skippedProviders } : {}),
  };
}

/**
 * Routes one structured prompt request through configured text providers in priority order.
 * Supports a bounded 1-turn diagnostic schema repair loop before falling through to the next provider.
 * No secret is returned.
 */
export async function generateStructuredPrompt(
  input: unknown,
  validateText: (text: string) => boolean,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
  providerOverride?: TextAiProviderOverride,
  options?: StructuredPromptOptions,
): Promise<StructuredPromptResult | null> {
  const outcome = await generateStructuredPromptDetailed(input, validateText, env, fetchImpl, providerOverride, options);
  return outcome.ok ? outcome.result : null;
}
