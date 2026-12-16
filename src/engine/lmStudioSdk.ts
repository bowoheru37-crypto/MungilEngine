export interface LmStudioSdkClient {
  readonly baseUrl: string;
  readonly apiToken?: string;
  readonly fetchImpl: typeof fetch;
}

export interface LmStudioConnectionConfig {
  baseUrl: string;
  apiToken?: string;
  allowInsecurePrivateNetwork?: boolean;
  fetchImpl?: typeof fetch;
}

export interface LmStudioDownloadedModel {
  modelKey: string;
  displayName: string;
  type: string;
  sizeBytes: number | null;
  vision: boolean;
  trainedForToolUse: boolean;
  maxContextLength: number | null;
}

export interface LmStudioProbeResult {
  downloadedModels: LmStudioDownloadedModel[];
  loadedLlmModels: string[];
  loadedEmbeddingModels: string[];
}

const MAX_RESPONSE_BYTES = 256 * 1024;
const MAX_MODELS = 64;
const MAX_OUTPUT_TOKENS = 8192;

function parseIpv4(host: string): number[] | null {
  const parts = host.split('.');
  if (parts.length !== 4 || !parts.every((part) => /^\d{1,3}$/.test(part))) return null;
  const values = parts.map(Number);
  return values.every((value) => Number.isInteger(value) && value >= 0 && value <= 255) ? values : null;
}

function isPrivateIpv4(host: string): boolean {
  const values = parseIpv4(host);
  if (!values) return false;
  const [a, b] = values;
  return a === 10 || (a === 172 && b !== undefined && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const values = parseIpv4(host);
  return host === 'localhost' || host.endsWith('.localhost') || host === '::1' || Boolean(values && values[0] === 127);
}

function isBlockedSpecialHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === '0.0.0.0' || host === '::' || host === '::0' ||
      host.startsWith('fe') || host.startsWith('ff') || host.startsWith('fc') || host.startsWith('fd') ||
      host.startsWith('::ffff:')) return true;
  const values = parseIpv4(host);
  if (!values) return false;
  const [a, b] = values;
  return a === 0 || (a === 169 && b === 254) ||
    (a === 100 && b !== undefined && b >= 64 && b <= 127) || (a !== undefined && a >= 224);
}

function isPrivateNetworkHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return isPrivateIpv4(host) || host.endsWith('.local') || /^(fc|fd)/i.test(host);
}

/** HTTP is required by the vendor-supported REST API. Public remote endpoints must use HTTPS. */
export function normalizeLmStudioBaseUrl(value: string, allowInsecurePrivateNetwork = false): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 512) {
    throw new Error('LM Studio endpoint must contain 1-512 characters.');
  }
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('LM Studio endpoint is not a valid URL.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('LM Studio endpoint must use http:// or https://.');
  }
  if (!url.hostname || url.username || url.password || url.search || url.hash ||
      (url.pathname !== '/' && url.pathname !== '')) {
    throw new Error('LM Studio endpoint must be an origin without credentials, path, query, or fragment.');
  }
  if (url.port && (!Number.isInteger(Number(url.port)) || Number(url.port) < 1 || Number(url.port) > 65535)) {
    throw new Error('LM Studio endpoint port is invalid.');
  }
  if (isBlockedSpecialHost(url.hostname)) {
    throw new Error('LM Studio endpoint cannot target unspecified, link-local, metadata, or multicast addresses.');
  }
  const loopback = isLoopbackHost(url.hostname);
  const privateNetwork = isPrivateNetworkHost(url.hostname);
  if (url.protocol === 'http:' && !loopback &&
      !(allowInsecurePrivateNetwork && privateNetwork)) {
    throw new Error('Plain HTTP is allowed only for loopback, or an explicitly allowed private-LAN address. Use HTTPS for remote endpoints.');
  }
  if (privateNetwork && !loopback && !allowInsecurePrivateNetwork) {
    throw new Error('Private-LAN LM Studio access requires explicit opt-in.');
  }
  return url.origin;
}

function validateApiToken(apiToken: string | undefined): string | undefined {
  if (apiToken === undefined || apiToken.trim() === '') return undefined;
  if (apiToken.length > 4096 || /[\r\n]/.test(apiToken)) {
    throw new Error('LM Studio API token must be at most 4096 characters and contain no line breaks.');
  }
  return apiToken.trim();
}

function headers(client: LmStudioSdkClient, json = false): Headers {
  const result = new Headers({ Accept: 'application/json' });
  if (json) result.set('Content-Type', 'application/json');
  if (client.apiToken) result.set('Authorization', 'Bearer ' + client.apiToken);
  return result;
}

async function readJson<T>(response: Response, label: string): Promise<T> {
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error('LM Studio HTTP ' + response.status + ' ' + label + ' request failed.');
  }
  const text = await response.text();
  if (new TextEncoder().encode(text).byteLength > MAX_RESPONSE_BYTES) {
    throw new Error('LM Studio response exceeded the 256 KiB response limit.');
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error('LM Studio returned an invalid JSON response.');
  }
}

async function requestJson<T>(
  client: LmStudioSdkClient,
  path: string,
  init: RequestInit = {},
  label = 'API',
): Promise<T> {
  const response = await client.fetchImpl(client.baseUrl + path, {
    ...init,
    headers: new Headers([...headers(client, init.body !== undefined), ...new Headers(init.headers)]),
  });
  return readJson<T>(response, label);
}

async function postJson<T>(
  client: LmStudioSdkClient,
  path: string,
  body: unknown,
  signal?: AbortSignal,
  label = 'API',
): Promise<T> {
  return requestJson<T>(client, path, {
    method: 'POST',
    body: JSON.stringify(body),
    ...(signal ? { signal } : {}),
  }, label);
}

async function streamChat(
  client: LmStudioSdkClient,
  modelId: string,
  messages: Array<Record<string, unknown>>,
  options: {
    maxTokens?: number;
    temperature?: number;
    signal?: AbortSignal;
    responseFormat?: Record<string, unknown>;
    tools?: Array<Record<string, unknown>>;
    toolChoice?: string;
    onFragment?: (fragment: string) => void;
  } = {},
): Promise<{ content: string; model: string; usage?: Record<string, unknown>; finishReason?: string }> {
  const payload: Record<string, unknown> = {
    model: modelId,
    messages,
    max_tokens: Math.floor(Math.min(MAX_OUTPUT_TOKENS, Math.max(1, options.maxTokens ?? 1024))),
    temperature: Math.min(2, Math.max(0, options.temperature ?? 0.4)),
    stream: Boolean(options.onFragment),
    ...(options.responseFormat ? { response_format: options.responseFormat } : {}),
    ...(options.tools ? { tools: options.tools, tool_choice: options.toolChoice ?? 'auto' } : {}),
  };
  const response = await client.fetchImpl(client.baseUrl + '/v1/chat/completions', {
    method: 'POST',
    headers: headers(client, true),
    body: JSON.stringify(payload),
    ...(options.signal ? { signal: options.signal } : {}),
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error('LM Studio HTTP ' + response.status + ' chat completion failed.');
  }

  if (!options.onFragment) {
    const data = await readJson<{
      model?: unknown;
      choices?: Array<{ message?: { content?: unknown }; finish_reason?: unknown }>;
      usage?: Record<string, unknown>;
    }>(response, 'chat completion');
    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== 'string') throw new Error('LM Studio returned an empty assistant response.');
    return {
      content,
      model: typeof data.model === 'string' ? data.model : modelId,
      ...(data.usage ? { usage: data.usage } : {}),
      ...(typeof data.choices?.[0]?.finish_reason === 'string' ? { finishReason: data.choices[0].finish_reason } : {}),
    };
  }

  if (!response.body) throw new Error('LM Studio streaming response has no body.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let totalBytes = 0;
  let content = '';
  let model = modelId;
  let usage: Record<string, unknown> | undefined;
  let finishReason: string | undefined;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_RESPONSE_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new Error('LM Studio response exceeded the 256 KiB response limit.');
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
          choices?: Array<{ delta?: { content?: unknown }; finish_reason?: unknown }>;
          usage?: Record<string, unknown>;
        };
        try { event = JSON.parse(data) as typeof event; } catch { continue; }
        if (typeof event.model === 'string') model = event.model;
        if (event.usage) usage = event.usage;
        const choice = event.choices?.[0];
        if (typeof choice?.finish_reason === 'string') finishReason = choice.finish_reason;
        const fragment = choice?.delta?.content;
        if (typeof fragment === 'string' && fragment) {
          content += fragment;
          if (new TextEncoder().encode(content).byteLength > MAX_RESPONSE_BYTES) {
            await reader.cancel().catch(() => undefined);
            throw new Error('LM Studio response exceeded the 256 KiB response limit.');
          }
          options.onFragment(fragment);
        }
      }
    }
    buffer += decoder.decode();
    return { content, model, ...(usage ? { usage } : {}), ...(finishReason ? { finishReason } : {}) };
  } finally {
    reader.releaseLock();
  }
}

export async function createLmStudioClient(config: LmStudioConnectionConfig): Promise<LmStudioSdkClient> {
  if (typeof window === 'undefined') {
    throw new Error('LM Studio browser connections must be initiated from the user device.');
  }
  const baseUrl = normalizeLmStudioBaseUrl(config.baseUrl, config.allowInsecurePrivateNetwork);
  return {
    baseUrl,
    ...(validateApiToken(config.apiToken) ? { apiToken: validateApiToken(config.apiToken) } : {}),
    fetchImpl: config.fetchImpl ?? fetch,
  };
}

/** REST clients own no persistent socket; releasing the client is intentionally a no-op. */
export async function disposeLmStudioClient(_client: LmStudioSdkClient): Promise<void> {}

export async function probeLmStudioClient(client: LmStudioSdkClient): Promise<LmStudioProbeResult> {
  const data = await requestJson<{ models?: Array<Record<string, unknown>> }>(client, '/api/v1/models', {}, 'model discovery');
  const models = Array.isArray(data.models) ? data.models.slice(0, MAX_MODELS) : [];
  const downloadedModels: LmStudioDownloadedModel[] = models.flatMap((model) => {
    const key = typeof model.key === 'string' ? model.key.trim() : '';
    if (!key) return [];
    const type = typeof model.type === 'string' ? model.type : 'unknown';
    const quantization = model.quantization && typeof model.quantization === 'object'
      ? model.quantization as Record<string, unknown>
      : {};
    return [{
      modelKey: key,
      displayName: typeof model.display_name === 'string' ? model.display_name : key,
      type,
      sizeBytes: typeof model.size_bytes === 'number' && Number.isFinite(model.size_bytes) ? model.size_bytes : null,
      vision: model.vision === true || model.capabilities && typeof model.capabilities === 'object' &&
        (model.capabilities as Record<string, unknown>).vision === true,
      trainedForToolUse: model.trained_for_tool_use === true,
      maxContextLength: typeof model.max_context_length === 'number' ? model.max_context_length : null,
    }];
  });
  const loadedLlmModels: string[] = [];
  const loadedEmbeddingModels: string[] = [];
  for (const model of models) {
    const key = typeof model.key === 'string' ? model.key : '';
    const instances = Array.isArray(model.loaded_instances) ? model.loaded_instances : [];
    if (!key || instances.length === 0) continue;
    if (model.type === 'llm' || model.type === 'decision') loadedLlmModels.push(key);
    if (model.type === 'embedding') loadedEmbeddingModels.push(key);
  }
  return { downloadedModels, loadedLlmModels, loadedEmbeddingModels };
}

export interface LmStudioModelLoadOptions {
  contextLength?: number;
  gpuRatio?: number;
  signal?: AbortSignal;
}

export interface LmStudioLoadedModelSummary {
  modelKey: string;
  identifier: string;
  displayName: string;
  contextLength: number;
}

export async function loadLmStudioLanguageModel(
  client: LmStudioSdkClient,
  modelId: string,
  options: LmStudioModelLoadOptions = {},
): Promise<LmStudioLoadedModelSummary> {
  const key = modelId.trim();
  if (!key || key.length > 256) throw new Error('LM Studio model identifier is invalid.');
  if (options.contextLength !== undefined &&
      (!Number.isSafeInteger(options.contextLength) || options.contextLength < 256 || options.contextLength > 131_072)) {
    throw new Error('LM Studio context length must be an integer between 256 and 131072.');
  }
  if (options.gpuRatio !== undefined && (!Number.isFinite(options.gpuRatio) || options.gpuRatio < 0 || options.gpuRatio > 1)) {
    throw new Error('LM Studio GPU offload ratio must be between 0 and 1.');
  }
  options.signal?.throwIfAborted();
  const body = {
    model: key,
    ...(options.contextLength !== undefined ? { context_length: options.contextLength } : {}),
    ...(options.gpuRatio !== undefined ? { offload_kv_cache_to_gpu: options.gpuRatio > 0 } : {}),
  };
  const result = await postJson<{ instance_id?: unknown; load_config?: { context_length?: unknown } }>(
    client, '/api/v1/models/load', body, options.signal, 'model load',
  );
  const identifier = typeof result.instance_id === 'string' ? result.instance_id : key;
  return {
    modelKey: key,
    identifier,
    displayName: key,
    contextLength: typeof result.load_config?.context_length === 'number'
      ? result.load_config.context_length
      : options.contextLength ?? 4096,
  };
}

export interface LmStudioStructuredGenerationOptions {
  client: LmStudioSdkClient;
  modelId: string;
  systemPrompt: string;
  input: unknown;
  jsonSchema: Record<string, unknown>;
  maxTokens?: number;
  temperature?: number;
  signal?: AbortSignal;
  onFragment?: (fragment: string) => void;
  loadOptions?: LmStudioModelLoadOptions;
}

export interface LmStudioStructuredGenerationResult {
  content: string;
  model: string;
  predictedTokens: number | null;
  timeToFirstTokenSec: number | null;
  stopReason: string | null;
}

/** Uses OpenAI-compatible REST structured output; no vendor SDK or runtime schema dependency. */
export async function generateLmStudioStructuredOutput(
  options: LmStudioStructuredGenerationOptions,
): Promise<LmStudioStructuredGenerationResult> {
  const modelId = options.modelId.trim();
  if (!modelId || modelId.length > 256) throw new Error('Select a valid LM Studio model before generating.');
  options.signal?.throwIfAborted();
  const response = await streamChat(options.client, modelId, [
    { role: 'system', content: options.systemPrompt },
    { role: 'user', content: JSON.stringify(options.input) },
  ], {
    maxTokens: options.maxTokens ?? 6500,
    temperature: options.temperature ?? 0.6,
    signal: options.signal,
    responseFormat: {
      type: 'json_schema',
      json_schema: { name: 'mungil_output', strict: true, schema: options.jsonSchema },
    },
    onFragment: options.onFragment,
  });
  if (!response.content.trim()) throw new Error('LM Studio completed without returning structured text.');
  const usage = response.usage ?? {};
  return {
    content: response.content.trim(),
    model: response.model,
    predictedTokens: typeof usage.completion_tokens === 'number' ? usage.completion_tokens : null,
    timeToFirstTokenSec: null,
    stopReason: response.finishReason ?? null,
  };
}

export async function generateLmStudioChat(
  client: LmStudioSdkClient,
  modelId: string,
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  options: { maxTokens?: number; temperature?: number; signal?: AbortSignal; draftModel?: string } = {},
): Promise<string> {
  if (messages.length < 1 || messages.length > 64) throw new Error('LM Studio chat requires 1-64 messages.');
  const response = await streamChat(client, modelId, messages, {
    maxTokens: options.maxTokens ?? 1024,
    temperature: options.temperature ?? 0.4,
    signal: options.signal,
  });
  return response.content;
}

export async function completeLmStudioText(
  client: LmStudioSdkClient,
  modelId: string,
  prompt: string,
  options: { maxTokens?: number; temperature?: number; signal?: AbortSignal } = {},
): Promise<string> {
  if (prompt.length < 1 || prompt.length > 32_768) throw new Error('LM Studio completion prompt must be 1-32768 characters.');
  const result = await postJson<{
    choices?: Array<{ text?: unknown }>;
  }>(client, '/v1/completions', {
    model: modelId,
    prompt,
    max_tokens: Math.min(MAX_OUTPUT_TOKENS, Math.max(1, options.maxTokens ?? 512)),
    temperature: Math.min(2, Math.max(0, options.temperature ?? 0.4)),
  }, options.signal, 'text completion');
  const text = result.choices?.[0]?.text;
  if (typeof text !== 'string') throw new Error('LM Studio returned an empty completion.');
  return text;
}

export async function embedLmStudioText(
  client: LmStudioSdkClient,
  modelId: string,
  input: string,
): Promise<number[]> {
  if (input.length < 1 || input.length > 32_768) throw new Error('Embedding input must be 1-32768 characters.');
  const result = await postJson<{ data?: Array<{ embedding?: unknown }> }>(
    client, '/v1/embeddings', { model: modelId, input }, undefined, 'embeddings',
  );
  const vector = result.data?.[0]?.embedding;
  if (!Array.isArray(vector) || vector.length < 1 || vector.length > 65_536 ||
      !vector.every((value) => typeof value === 'number' && Number.isFinite(value))) {
    throw new Error('LM Studio returned an invalid or oversized embedding vector.');
  }
  return vector as number[];
}

/** Native REST v1 does not expose token IDs. Do not fabricate counts or substitute character estimates. */
export async function tokenizeLmStudioText(
  _client: LmStudioSdkClient,
  _modelId: string,
  input: string,
): Promise<number[]> {
  if (input.length > 32_768) throw new Error('Tokenization input exceeds 32768 characters.');
  throw new Error('Exact tokenization is not available through the LM Studio REST API; use usage counts returned by inference.');
}

export async function countLmStudioTokens(
  _client: LmStudioSdkClient,
  _modelId: string,
  input: string,
): Promise<number> {
  if (input.length > 32_768) throw new Error('Tokenization input exceeds 32768 characters.');
  throw new Error('Exact token counts are not available without a tokenizer endpoint; use usage counts returned by inference.');
}

export async function unloadLmStudioModel(
  client: LmStudioSdkClient,
  modelId: string,
): Promise<void> {
  const key = modelId.trim();
  if (!key || key.length > 256) throw new Error('Model identifier is invalid.');
  const data = await requestJson<{ models?: Array<Record<string, unknown>> }>(client, '/api/v1/models', {}, 'model discovery');
  const model = data.models?.find((entry) => entry.key === key);
  const instances = Array.isArray(model?.loaded_instances) ? model.loaded_instances : [];
  const instance = instances[0] as Record<string, unknown> | undefined;
  const instanceId = typeof instance?.id === 'string' ? instance.id : key;
  await postJson(client, '/api/v1/models/unload', { instance_id: instanceId }, undefined, 'model unload');
}

/** Read-only agent tools; all tool implementations execute locally and sequentially. */
export async function runLmStudioReadOnlyAgent(
  client: LmStudioSdkClient,
  modelId: string,
  prompt: string,
): Promise<unknown> {
  if (!prompt.trim() || prompt.length > 16_000) throw new Error('Agent prompt must be 1-16000 characters.');
  const { analyzeConceptPrompt } = await import('./conceptIntelligence');
  const tools = [
    {
      type: 'function',
      function: {
        name: 'inspect_mungil_runtime_constraints',
        description: 'Read documented MungilEngine platform design targets.',
        parameters: { type: 'object', properties: {}, required: [], additionalProperties: false },
      },
    },
    {
      type: 'function',
      function: {
        name: 'analyze_game_prompt',
        description: 'Run deterministic local concept analysis for a game prompt.',
        parameters: {
          type: 'object',
          properties: { prompt: { type: 'string', minLength: 1, maxLength: 4000 } },
          required: ['prompt'],
          additionalProperties: false,
        },
      },
    },
  ];
  const messages: Array<Record<string, unknown>> = [{ role: 'user', content: prompt }];
  for (let round = 0; round < 3; round += 1) {
    const response = await postJson<{
      choices?: Array<{ message?: { content?: unknown; tool_calls?: Array<{ id: string; function?: { name?: string; arguments?: string } }> } }>;
    }>(client, '/v1/chat/completions', {
      model: modelId,
      messages,
      tools,
      tool_choice: 'auto',
      max_tokens: 1024,
      temperature: 0.2,
    }, undefined, 'read-only agent');
    const message = response.choices?.[0]?.message;
    if (!message) throw new Error('LM Studio returned an empty agent response.');
    if (!Array.isArray(message.tool_calls) || message.tool_calls.length === 0) {
      return typeof message.content === 'string' ? message.content : '';
    }
    messages.push({ role: 'assistant', content: message.content ?? null, tool_calls: message.tool_calls });
    for (const call of message.tool_calls.slice(0, 4)) {
      const name = call.function?.name;
      let args: Record<string, unknown> = {};
      try {
        const parsed = JSON.parse(call.function?.arguments ?? '{}') as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) args = parsed as Record<string, unknown>;
      } catch {
        messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify({ error: 'Invalid tool arguments.' }) });
        continue;
      }
      let result: unknown;
      if (name === 'inspect_mungil_runtime_constraints') {
        result = {
          platform: 'Android and Web hosts with versioned shared contracts',
          targetFrameRate: 30,
          maximumDrawCalls: 35,
          maximumTextureAtlasEdgePx: 1024,
          maximumAssetCacheMb: 300,
          touchTargetMinimumPx: 44,
          note: 'These are design targets, not measured device benchmarks.',
        };
      } else if (name === 'analyze_game_prompt' && typeof args.prompt === 'string' &&
          args.prompt.length >= 1 && args.prompt.length <= 4000) {
        const analysis = analyzeConceptPrompt(args.prompt);
        result = {
          intent: analysis.intent,
          qualityScore: analysis.qualityScore,
          missingInformation: analysis.missingInformation.slice(0, 8),
          ambiguities: analysis.ambiguities.slice(0, 8),
          conflicts: analysis.conflicts.slice(0, 8),
        };
      } else {
        result = { error: 'Unknown tool or invalid arguments.' };
      }
      messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) });
    }
  }
  throw new Error('LM Studio read-only agent exceeded its three-round tool budget.');
}

export async function describeLmStudioImage(
  client: LmStudioSdkClient,
  modelId: string,
  prompt: string,
  base64Image: string,
): Promise<string> {
  if (prompt.length < 1 || prompt.length > 4000) throw new Error('Image prompt must be 1-4000 characters.');
  const rawBase64 = base64Image.replace(/^data:image\/(png|jpeg|webp);base64,/i, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(rawBase64) || rawBase64.length > 8 * 1024 * 1024) {
    throw new Error('Image must be a base64 PNG, JPEG, or WebP under 6 MiB.');
  }
  const mime = base64Image.startsWith('data:image/jpeg') ? 'image/jpeg' :
    base64Image.startsWith('data:image/webp') ? 'image/webp' : 'image/png';
  const dataUrl = 'data:' + mime + ';base64,' + rawBase64;
  const response = await streamChat(client, modelId, [{
    role: 'user',
    content: [
      { type: 'text', text: prompt },
      { type: 'image_url', image_url: { url: dataUrl } },
    ],
  }], { maxTokens: 512, temperature: 0.2 });
  return response.content;
}
