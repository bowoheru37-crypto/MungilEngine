import type { LMStudioClient as LmStudioClientInstance, LLM as LmStudioLlm } from '@lmstudio/sdk';

export type LmStudioSdkClient = LmStudioClientInstance;

export interface LmStudioConnectionConfig {
  baseUrl: string;
  apiToken?: string;
  allowInsecurePrivateNetwork?: boolean;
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

function parseIpv4(host: string): number[] | null {
  const parts = host.split('.');
  if (parts.length !== 4 || !parts.every((part) => /^\\d{1,3}$/.test(part))) return null;
  const values = parts.map(Number);
  return values.every((value) => Number.isInteger(value) && value >= 0 && value <= 255) ? values : null;
}

function isPrivateIpv4(host: string): boolean {
  const values = parseIpv4(host);
  if (!values) return false;
  const [a, b] = values;
  return a === 10 ||
    (a === 172 && b !== undefined && b >= 16 && b <= 31) ||
    (a === 192 && b === 168);
}

function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\\[|\\]$/g, '');
  const values = parseIpv4(host);
  return host === 'localhost' || host.endsWith('.localhost') || host === '::1' ||
    Boolean(values && values[0] === 127);
}

/** Reject non-routable, metadata, multicast and unspecified targets even with LAN opt-in. */
function isBlockedSpecialHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\\[|\\]$/g, '');
  if (!host || host === '0.0.0.0' || host === '::' || host === '::0' ||
      host.startsWith('fe80:') || host.startsWith('ff') || host.startsWith('::ffff:')) return true;
  const values = parseIpv4(host);
  if (!values) return false;
  const [a, b] = values;
  return a === 0 || (a === 169 && b === 254) ||
    (a === 100 && b !== undefined && b >= 64 && b <= 127) ||
    (a !== undefined && a >= 224);
}

function isPrivateNetworkHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\\[|\\]$/g, '');
  if (isPrivateIpv4(host)) return true;
  return host.endsWith('.local') || /^(fc|fd)/i.test(host);
}

/**
 * LM Studio's SDK uses a WebSocket base URL, normally ws://127.0.0.1:1234.
 * Insecure WebSocket connections are limited to loopback unless the user
 * explicitly opts into private-LAN access. Public remote endpoints must use WSS.
 */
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

  if (url.protocol !== 'ws:' && url.protocol !== 'wss:') {
    throw new Error('LM Studio endpoint must use ws:// or wss://.');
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

  if (url.protocol === 'ws:' && !isLoopbackHost(url.hostname) &&
      !(allowInsecurePrivateNetwork && isPrivateNetworkHost(url.hostname))) {
    throw new Error('Plain ws:// is allowed only for loopback, or an explicitly allowed private-LAN address. Use wss:// for remote endpoints.');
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

export async function createLmStudioClient(config: LmStudioConnectionConfig): Promise<LmStudioSdkClient> {
  if (typeof window === 'undefined') {
    throw new Error('LM Studio browser connections must be initiated from the user device.');
  }

  const baseUrl = normalizeLmStudioBaseUrl(config.baseUrl, config.allowInsecurePrivateNetwork);
  const apiToken = validateApiToken(config.apiToken);
  const { LMStudioClient } = await import('@lmstudio/sdk');
  return new LMStudioClient({
    baseUrl,
    ...(apiToken ? { apiToken } : {}),
  });
}

/** Releases all namespace WebSocket ports when the UI disconnects. */
export async function disposeLmStudioClient(client: LmStudioSdkClient): Promise<void> {
  const asyncDisposeSymbol = (Symbol as unknown as { asyncDispose?: symbol }).asyncDispose;
  if (!asyncDisposeSymbol) return;
  const disposer = (client as unknown as Record<symbol, unknown>)[asyncDisposeSymbol];
  if (typeof disposer === 'function') await (disposer as () => Promise<void>).call(client);
}

export async function probeLmStudioClient(client: LmStudioSdkClient): Promise<LmStudioProbeResult> {
  const [downloaded, loadedLlm, loadedEmbedding] = await Promise.all([
    client.system.listDownloadedModels(),
    client.llm.listLoaded(),
    client.embedding.listLoaded(),
  ]);

  const downloadedModels = downloaded.map((model) => ({
    modelKey: model.modelKey,
    displayName: model.displayName || model.modelKey,
    type: model.type,
    sizeBytes: typeof model.sizeBytes === 'number' ? model.sizeBytes : null,
    vision: model.type === 'llm' && model.vision,
    trainedForToolUse: model.type === 'llm' && model.trainedForToolUse,
    maxContextLength: model.type === 'llm' || model.type === 'embedding' ? model.maxContextLength : null,
  }));

  return {
    downloadedModels,
    loadedLlmModels: loadedLlm.map((model) => model.modelKey).filter(Boolean),
    loadedEmbeddingModels: loadedEmbedding.map((model) => model.modelKey).filter(Boolean),
  };
}

export interface LmStudioModelLoadOptions {
  /** Context length used only when the selected model is not already loaded. */
  contextLength?: number;
  /** GPU offload ratio (0-1), only applied on a fresh load when supported by the model backend. */
  gpuRatio?: number;
  /** Cancels model loading when the caller aborts. */
  signal?: AbortSignal;
}

export interface LmStudioLoadedModelSummary {
  modelKey: string;
  identifier: string;
  displayName: string;
  contextLength: number;
}

async function getLmStudioLanguageModel(
  client: LmStudioSdkClient,
  modelId: string,
  options: LmStudioModelLoadOptions = {},
): Promise<LmStudioLlm> {
  const key = modelId.trim();
  if (!key || key.length > 256) throw new Error('LM Studio model identifier is invalid.');
  if (options.contextLength !== undefined && (!Number.isSafeInteger(options.contextLength) || options.contextLength < 256 || options.contextLength > 131_072)) {
    throw new Error('LM Studio context length must be an integer between 256 and 131072.');
  }
  if (options.gpuRatio !== undefined && (!Number.isFinite(options.gpuRatio) || options.gpuRatio < 0 || options.gpuRatio > 1)) {
    throw new Error('LM Studio GPU offload ratio must be between 0 and 1.');
  }
  options.signal?.throwIfAborted();
  const config = {
    ...(options.contextLength !== undefined ? { contextLength: options.contextLength } : {}),
    ...(options.gpuRatio !== undefined ? { gpu: { ratio: options.gpuRatio } } : {}),
  };
  return await client.llm.model(key, {
    verbose: false,
    ...(options.signal ? { signal: options.signal } : {}),
    ...(Object.keys(config).length ? { config } : {}),
  });
}

export async function loadLmStudioLanguageModel(
  client: LmStudioSdkClient,
  modelId: string,
  options: LmStudioModelLoadOptions = {},
): Promise<LmStudioLoadedModelSummary> {
  const model = await getLmStudioLanguageModel(client, modelId, options);
  const contextLength = await model.getContextLength();
  return {
    modelKey: model.modelKey,
    identifier: model.identifier,
    displayName: model.displayName,
    contextLength,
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

/** Runs streaming, schema-constrained generation directly against the user's LM Studio instance. */
export async function generateLmStudioStructuredOutput(
  options: LmStudioStructuredGenerationOptions,
): Promise<LmStudioStructuredGenerationResult> {
  const modelId = options.modelId.trim();
  if (!modelId || modelId.length > 256) throw new Error('Select a valid LM Studio model before generating.');
  if (options.signal?.aborted) throw new DOMException('Generation cancelled.', 'AbortError');

  const model = await getLmStudioLanguageModel(options.client, modelId, {
    ...options.loadOptions,
    signal: options.signal ?? options.loadOptions?.signal,
  });
  const prediction = model.respond(
    [
      { role: 'system', content: options.systemPrompt },
      { role: 'user', content: JSON.stringify(options.input) },
    ],
    {
      structured: { type: 'json', jsonSchema: options.jsonSchema },
      maxTokens: options.maxTokens ?? 6500,
      temperature: options.temperature ?? 0.6,
      ...(options.signal ? { signal: options.signal } : {}),
    },
  );

  let streamedContent = '';
  for await (const fragment of prediction) {
    if (options.signal?.aborted) {
      await prediction.cancel();
      throw new DOMException('Generation cancelled.', 'AbortError');
    }
    const text = typeof fragment.content === 'string' ? fragment.content : '';
    streamedContent += text;
    if (streamedContent.length > 256 * 1024) {
      await prediction.cancel();
      throw new Error('LM Studio output exceeded the 256 KiB response limit.');
    }
    if (text) options.onFragment?.(text);
  }

  const result = await prediction.result();
  const content = typeof result.content === 'string' && result.content.trim()
    ? result.content.trim()
    : streamedContent.trim();
  if (!content) throw new Error('LM Studio completed without returning structured text.');

  return {
    content,
    model: result.modelInfo?.displayName || modelId,
    predictedTokens: typeof result.stats?.predictedTokensCount === 'number' ? result.stats.predictedTokensCount : null,
    timeToFirstTokenSec: typeof result.stats?.timeToFirstTokenSec === 'number' ? result.stats.timeToFirstTokenSec : null,
    stopReason: typeof result.stats?.stopReason === 'string' ? result.stats.stopReason : null,
  };
}

/** Streaming chat response using the official SDK; never routes local prompts through Mungil's backend. */
export async function generateLmStudioChat(
  client: LmStudioSdkClient,
  modelId: string,
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  options: { maxTokens?: number; temperature?: number; signal?: AbortSignal; draftModel?: string } = {},
): Promise<string> {
  if (messages.length < 1 || messages.length > 64) throw new Error('LM Studio chat requires 1-64 messages.');
  const model = await client.llm.model(modelId);
  const prediction = model.respond(messages, {
    maxTokens: options.maxTokens ?? 1024,
    temperature: options.temperature ?? 0.4,
    ...(options.signal ? { signal: options.signal } : {}),
    ...(options.draftModel ? { draftModel: options.draftModel } : {}),
  });
  let content = '';
  for await (const fragment of prediction) {
    content += typeof fragment.content === 'string' ? fragment.content : '';
    if (content.length > 256 * 1024) {
      await prediction.cancel();
      throw new Error('LM Studio chat output exceeded the 256 KiB response limit.');
    }
  }
  await prediction.result();
  return content;
}

/** Text completion through the SDK's non-chat completion API. */
export async function completeLmStudioText(
  client: LmStudioSdkClient,
  modelId: string,
  prompt: string,
  options: { maxTokens?: number; temperature?: number; signal?: AbortSignal } = {},
): Promise<string> {
  if (prompt.length < 1 || prompt.length > 32_768) throw new Error('LM Studio completion prompt must be 1-32768 characters.');
  const model = await client.llm.model(modelId);
  const prediction = model.complete(prompt, {
    maxTokens: options.maxTokens ?? 512,
    temperature: options.temperature ?? 0.4,
    ...(options.signal ? { signal: options.signal } : {}),
  });
  let content = '';
  for await (const fragment of prediction) {
    content += typeof fragment.content === 'string' ? fragment.content : '';
    if (content.length > 128 * 1024) {
      await prediction.cancel();
      throw new Error('LM Studio completion exceeded the 128 KiB response limit.');
    }
  }
  await prediction.result();
  return content;
}

export async function embedLmStudioText(
  client: LmStudioSdkClient,
  modelId: string,
  input: string,
): Promise<number[]> {
  if (input.length < 1 || input.length > 32_768) throw new Error('Embedding input must be 1-32768 characters.');
  const model = await client.embedding.model(modelId);
  const result = await model.embed(input);
  if (!Array.isArray(result.embedding) || result.embedding.length < 1 || result.embedding.length > 65_536 ||
      !result.embedding.every((value) => Number.isFinite(value))) {
    throw new Error('LM Studio returned an invalid or oversized embedding vector.');
  }
  return result.embedding;
}

export async function tokenizeLmStudioText(
  client: LmStudioSdkClient,
  modelId: string,
  input: string,
): Promise<number[]> {
  if (input.length > 32_768) throw new Error('Tokenization input exceeds 32768 characters.');
  const model = await client.llm.model(modelId);
  const tokens = await model.tokenize(input);
  if (!Array.isArray(tokens) || tokens.length > 1_000_000 ||
      !tokens.every((token) => Number.isSafeInteger(token) && token >= 0)) {
    throw new Error('LM Studio returned an invalid or oversized token sequence.');
  }
  return tokens;
}

export async function countLmStudioTokens(
  client: LmStudioSdkClient,
  modelId: string,
  input: string,
): Promise<number> {
  if (input.length > 32_768) throw new Error('Tokenization input exceeds 32768 characters.');
  const model = await client.llm.model(modelId);
  const count = await model.countTokens(input);
  if (!Number.isSafeInteger(count) || count < 0 || count > 1_000_000) {
    throw new Error('LM Studio returned an invalid token count.');
  }
  return count;
}

export async function unloadLmStudioModel(
  client: LmStudioSdkClient,
  modelId: string,
): Promise<void> {
  if (!modelId.trim() || modelId.length > 256) throw new Error('Model identifier is invalid.');
  const loaded = await client.llm.listLoaded();
  const model = loaded.find((candidate) => candidate.modelKey === modelId || candidate.identifier === modelId);
  if (!model) return;
  await model.unload();
}

/**
 * Read-only agent tools. The model can inspect MungilEngine constraints and
 * analyze an input prompt, but cannot execute code, modify files, export assets,
 * or perform network requests.
 */
export async function runLmStudioReadOnlyAgent(
  client: LmStudioSdkClient,
  modelId: string,
  prompt: string,
): Promise<unknown> {
  if (!prompt.trim() || prompt.length > 16_000) throw new Error('Agent prompt must be 1-16000 characters.');
  const { rawFunctionTool } = await import('@lmstudio/sdk');
  const { analyzeConceptPrompt } = await import('./conceptIntelligence');
  const tools = [
    rawFunctionTool({
      name: 'inspect_mungil_runtime_constraints',
      description: 'Read the documented entry-level Android target budgets and platform constraints for MungilEngine.',
      parametersJsonSchema: { type: 'object', properties: {}, required: [], additionalProperties: false },
      implementation: () => JSON.stringify({
        platform: 'Android-first with web preview',
        targetFrameRate: 30,
        maximumDrawCalls: 35,
        maximumTextureAtlasEdgePx: 1024,
        maximumAssetCacheMb: 300,
        touchTargetMinimumPx: 44,
        note: 'These are design targets, not measured device benchmarks.',
      }),
    }),
    rawFunctionTool({
      name: 'analyze_game_prompt',
      description: 'Run MungilEngine deterministic local concept analysis for a game prompt.',
      parametersJsonSchema: {
        type: 'object',
        properties: { prompt: { type: 'string', minLength: 1, maxLength: 4000 } },
        required: ['prompt'],
        additionalProperties: false,
      },
      implementation: (params) => {
        const gamePrompt = params.prompt;
        if (typeof gamePrompt !== 'string' || gamePrompt.length < 1 || gamePrompt.length > 4000) {
          return JSON.stringify({ error: 'prompt must be 1-4000 characters.' });
        }
        const result = analyzeConceptPrompt(gamePrompt);
        return JSON.stringify({
          intent: result.intent,
          qualityScore: result.qualityScore,
          missingInformation: result.missingInformation.slice(0, 8),
          ambiguities: result.ambiguities.slice(0, 8),
          conflicts: result.conflicts.slice(0, 8),
        });
      },
    }),
  ];
  const model = await client.llm.model(modelId);
  return model.act(prompt, tools);
}

export async function describeLmStudioImage(
  client: LmStudioSdkClient,
  modelId: string,
  prompt: string,
  base64Image: string,
): Promise<string> {
  if (prompt.length < 1 || prompt.length > 4000) throw new Error('Image prompt must be 1-4000 characters.');
  const rawBase64 = base64Image.replace(/^data:image\/(?:png|jpeg|webp);base64,/i, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(rawBase64) || rawBase64.length > 8 * 1024 * 1024) {
    throw new Error('Image must be a base64 PNG, JPEG, or WebP under 6 MiB.');
  }
  const image = await client.files.prepareImageBase64('mungil-vision-input.' + (base64Image.startsWith('data:image/jpeg') ? 'jpg' : base64Image.startsWith('data:image/webp') ? 'webp' : 'png'), rawBase64);
  const model = await client.llm.model(modelId);
  const result = await model.respond([
    { role: 'user', content: prompt, images: [image] },
  ], { maxTokens: 512, temperature: 0.2 });
  return result.content;
}
