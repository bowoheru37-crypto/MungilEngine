import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  PROMPT_DIRECTOR_JSON_SCHEMA,
  PROMPT_DIRECTOR_MODEL,
  PROMPT_DIRECTOR_SYSTEM_PROMPT,
  extractMetaResponseText,
  validatePromptDirectorPackage,
} from '../../src/engine/promptDirector';
import {
  boundedString,
  isPlainJsonObject,
  SlidingWindowRateLimiter,
  BoundedConcurrencyGuard,
  MAX_AI_CONCURRENCY,
} from '../../src/engine/serverSafety';
import { negotiateMcpProtocolVersion, validateMcpAcceptHeader, validateMcpProtocolHeader } from '../../src/engine/mcpHttpSecurity';

type MetaMcpRequest = IncomingMessage & { method?: string; body?: unknown };

const limiter = new SlidingWindowRateLimiter({ windowMs: 60_000, maxRequests: 10 });
const concurrency = new BoundedConcurrencyGuard(Math.min(2, MAX_AI_CONCURRENCY));
const MAX_BODY_BYTES = 32 * 1024;
const MAX_OUTPUT_BYTES = 256 * 1024;
const TOOL_NAME = 'mungil.meta_prompt_director';

const TOOL = {
  name: TOOL_NAME,
  description: 'Use Meta Muse Spark through Meta Model API to turn a game concept into a validated Mungil Engine production package covering gameplay, scenes, 2D/3D assets, animation, VFX, music, ambience, voice direction and sound effects.',
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    required: ['prompt'],
    properties: {
      prompt: { type: 'string', minLength: 1, maxLength: 4000 },
      generationContext: {
        type: 'object',
        additionalProperties: false,
        properties: {
          DimensionMode: { type: 'string', maxLength: 16 },
          CameraPerspective: { type: 'string', maxLength: 64 },
          ArtStyle: { type: 'string', maxLength: 64 },
          SkillMovement: { type: 'string', maxLength: 64 },
          BehavioralStyle: { type: 'string', maxLength: 64 },
          DressStyle: { type: 'string', maxLength: 120 },
          HairStyle: { type: 'string', maxLength: 120 },
          ColorMood: { type: 'string', maxLength: 120 },
        },
      },
    },
  },
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return false;
  return Reflect.ownKeys(value).every((key) => {
    if (typeof key !== 'string') return false;
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return Boolean(descriptor && descriptor.enumerable && 'value' in descriptor);
  });
}

function validateMetaPromptArguments(args: Record<string, unknown>): string | null {
  for (const key of Object.keys(args)) {
    if (key !== 'prompt' && key !== 'generationContext') return 'arguments.' + key + ': unknown property';
  }
  if (typeof args.prompt !== 'string') return 'arguments.prompt: expected string';
  const promptLength = Array.from(args.prompt.trim()).length;
  if (promptLength < 1 || promptLength > 4000) return 'arguments.prompt: must contain 1-4000 characters';

  if (args.generationContext !== undefined) {
    if (!isRecord(args.generationContext)) return 'arguments.generationContext: expected object';
    const limits: Record<string, number> = {
      DimensionMode: 16,
      CameraPerspective: 64,
      ArtStyle: 64,
      SkillMovement: 64,
      BehavioralStyle: 64,
      DressStyle: 120,
      HairStyle: 120,
      ColorMood: 120,
    };
    for (const [key, value] of Object.entries(args.generationContext)) {
      const limit = limits[key];
      if (limit === undefined) return 'arguments.generationContext.' + key + ': unknown property';
      if (typeof value !== 'string') return 'arguments.generationContext.' + key + ': expected string';
      if (Array.from(value).length > limit) return 'arguments.generationContext.' + key + ': string too long';
    }
  }
  return null;
}

function rpcError(id: unknown, code: number, message: string): Record<string, unknown> {
  return { jsonrpc: '2.0', id: typeof id === 'string' || typeof id === 'number' ? id : null, error: { code, message } };
}

/** Async MCP JSON-RPC dispatcher, exported for deterministic protocol tests. */
export async function handleMetaMcpMessage(
  message: unknown,
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Record<string, unknown> | null> {
  if (!isRecord(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return rpcError(isRecord(message) ? message.id : null, -32600, 'Invalid Request');
  }
  const hasId = Object.prototype.hasOwnProperty.call(message, 'id');
  const id = hasId ? message.id : null;
  if (hasId && !(typeof id === 'string' || (typeof id === 'number' && Number.isSafeInteger(id)))) {
    return rpcError(null, -32600, 'Invalid Request');
  }
  const params = message.params === undefined ? {} : message.params;
  if (!isRecord(params)) return hasId ? rpcError(id, -32602, 'Invalid params') : null;
  const respond = (result: Record<string, unknown>): Record<string, unknown> | null => hasId ? result : null;

  if (message.method === 'notifications/initialized') return null;
  if (message.method === 'initialize') {
    const negotiated = negotiateMcpProtocolVersion(params.protocolVersion);
    if (!negotiated.ok) return respond(rpcError(id, -32602, negotiated.reason));
    return respond({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: negotiated.version,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'mungil-meta-model-api', version: '0.1.0' },
      },
    });
  }
  if (message.method === 'ping') return respond({ jsonrpc: '2.0', id, result: {} });
  if (message.method === 'tools/list') {
    return respond({ jsonrpc: '2.0', id, result: { tools: [TOOL] } });
  }
  if (message.method !== 'tools/call') return respond(rpcError(id, -32601, 'Method not found'));
  if (params.name !== TOOL_NAME || !isRecord(params.arguments)) return respond(rpcError(id, -32602, 'Invalid tool name or arguments'));

  const args = params.arguments;
  const argumentError = validateMetaPromptArguments(args);
  if (argumentError) {
    return respond({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify({ error: argumentError }) }], isError: true } });
  }
  const prompt = (args.prompt as string).trim();
  if (!apiKey || apiKey.length > 512) {
    return respond({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify({ error: 'Connect a valid Meta Model API key in the plugin settings.' }) }], isError: true } });
  }

  const contextSource = isPlainJsonObject(args.generationContext) ? args.generationContext : {};
  const generationContext = {
    DimensionMode: boundedString(contextSource.DimensionMode, '2.5D', 16),
    CameraPerspective: boundedString(contextSource.CameraPerspective, 'side_scrolling', 64),
    ArtStyle: boundedString(contextSource.ArtStyle, 'pixel_art', 64),
    SkillMovement: boundedString(contextSource.SkillMovement, 'dash_slash', 64),
    BehavioralStyle: boundedString(contextSource.BehavioralStyle, 'heroic_guardian', 64),
    DressStyle: boundedString(contextSource.DressStyle, 'traveler_cloak', 120),
    HairStyle: boundedString(contextSource.HairStyle, 'windswept_short', 120),
    ColorMood: boundedString(contextSource.ColorMood, 'cinematic readable contrast', 120),
  };
  const inputContext = {
    project: 'Mungil Engine game project',
    userPrompt: prompt,
    generationContext,
    targetProfile: {
      platform: 'Android-first mobile, web preview and export',
      frameRate: 30,
      drawCallsMax: 35,
      trianglesPerFrameMax: 44000,
      assetCacheMbMax: 300,
      textureAtlasEdgeMaxPx: 1024,
      touchTargetMinPx: 44,
    },
    outputIntent: 'Create a coherent, copy-ready game production package. Do not claim assets or audio have been rendered.',
  };

  const release = concurrency.tryAcquire();
  if (!release) {
    return respond({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify({ error: 'Meta model queue is busy; retry shortly.' }) }], isError: true } });
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);
  try {
    const upstream = await fetchImpl('https://api.meta.ai/v1/responses', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model: PROMPT_DIRECTOR_MODEL,
        reasoning: { effort: 'high' },
        max_output_tokens: 6500,
        stream: false,
        text: { format: { type: 'json_schema', name: 'mungil_game_prompt_package', strict: true, schema: PROMPT_DIRECTOR_JSON_SCHEMA } },
        input: [
          { role: 'developer', content: [{ type: 'input_text', text: PROMPT_DIRECTOR_SYSTEM_PROMPT }] },
          { role: 'user', content: [{ type: 'input_text', text: JSON.stringify(inputContext) }] },
        ],
      }),
    });
    if (!upstream.ok) {
      const messageText = upstream.status === 429
        ? 'Meta Model API rate limit reached; retry shortly.'
        : 'Meta Model API request failed. Check the key, model access and provider status.';
      return respond({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify({ error: messageText, status: upstream.status === 429 ? 'rate_limited' : 'upstream_error' }) }], isError: true } });
    }
    const payload = await upstream.json() as unknown;
    const outputText = extractMetaResponseText(payload);
    if (!outputText) return respond({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify({ error: 'Meta returned no structured output.' }) }], isError: true } });
    let parsed: unknown;
    try { parsed = JSON.parse(outputText); } catch {
      return respond({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify({ error: 'Meta returned invalid JSON.' }) }], isError: true } });
    }
    if (!validatePromptDirectorPackage(parsed)) {
      return respond({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify({ error: 'Generated package failed local validation.' }) }], isError: true } });
    }
    const output = JSON.stringify({ provider: 'meta-model-api', model: PROMPT_DIRECTOR_MODEL, result: parsed });
    if (new TextEncoder().encode(output).byteLength > MAX_OUTPUT_BYTES) {
      return respond({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify({ error: 'Tool output exceeds the 256 KiB limit.' }) }], isError: true } });
    }
    return respond({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: output }], isError: false } });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'AbortError';
    return respond({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify({ error: timedOut ? 'Meta request timed out.' : 'Meta request failed.' }) }], isError: true } });
  } finally {
    clearTimeout(timeout);
    release();
  }
}

function sendJson(res: ServerResponse, status: number, value: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(value));
}

/** Stateless Streamable HTTP MCP endpoint. The Meta key is supplied through the plugin's secure custom-header auth. */
export default async function handler(req: MetaMcpRequest, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Method Not Allowed' });
    return;
  }
  if (!String(req.headers['content-type'] || '').toLowerCase().includes('application/json')) {
    sendJson(res, 415, { error: 'Content-Type must be application/json.' });
    return;
  }
  if (!validateMcpAcceptHeader(typeof req.headers.accept === 'string' ? req.headers.accept : undefined)) {
    sendJson(res, 406, { error: 'Accept header must permit application/json.' });
    return;
  }
  const proto = validateMcpProtocolHeader(typeof req.headers['mcp-protocol-version'] === 'string' ? req.headers['mcp-protocol-version'] : undefined);
  if (!proto.ok && (req.headers['mcp-protocol-version'] !== undefined)) {
    sendJson(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: proto.reason } });
    return;
  }

  let body: unknown = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body) as unknown; } catch {
      sendJson(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      return;
    }
  }
  if (!isRecord(body)) {
    sendJson(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } });
    return;
  }
  let bodyText = '';
  try { bodyText = JSON.stringify(body); } catch {
    sendJson(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } });
    return;
  }
  if (new TextEncoder().encode(bodyText).byteLength > MAX_BODY_BYTES) {
    sendJson(res, 413, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Request payload too large' } });
    return;
  }

  const forwarded = req.headers['x-forwarded-for'];
  const ip = (typeof forwarded === 'string' ? forwarded.split(',')[0] : '') || req.socket?.remoteAddress || 'unknown';
  const rate = limiter.check(ip);
  if (!rate.allowed) {
    sendJson(res, 429, { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Rate limit exceeded. Retry shortly.' } });
    return;
  }

  const headerKey = req.headers['x-meta-api-key'];
  const apiKey = (typeof headerKey === 'string' ? headerKey.trim() : '') || process.env.MODEL_API_KEY?.trim() || process.env.mungil_production_meta?.trim() || '';
  if (!apiKey || apiKey.length > 512) {
    sendJson(res, 401, { error: 'Meta Model API key required. Connect it in the plugin settings.' });
    return;
  }

  const reply = await handleMetaMcpMessage(body, apiKey);
  if (body.method === 'initialize' && reply && isRecord(reply.result) && typeof reply.result.protocolVersion === 'string') {
    res.setHeader('MCP-Protocol-Version', reply.result.protocolVersion);
  }
  if (!reply) {
    res.statusCode = 202;
    res.end();
    return;
  }
  sendJson(res, 200, reply);
}
