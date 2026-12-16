import assert from 'node:assert/strict';
import test from 'node:test';
import {
  completeLmStudioChat,
  embedLmStudioTexts,
  loadLmStudioModel,
  normalizeLmStudioToken,
  probeLmStudioServer,
  runLmStudioSafeAct,
  tokenizeLmStudioText,
  unloadLmStudioModel,
  validateLmStudioEndpoint,
  validateLmStudioModelKey,
} from './lmStudioAdapter';

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
}

test('validateLmStudioEndpoint enforces loopback, TLS, private LAN opt-in and metadata exclusions', () => {
  const local = validateLmStudioEndpoint('http://127.0.0.1:1234', { env: { NODE_ENV: 'test' } });
  assert.equal(local.httpUrl, 'http://127.0.0.1:1234');
  const websocketCompat = validateLmStudioEndpoint('ws://localhost:1234', { env: { NODE_ENV: 'test' } });
  assert.equal(websocketCompat.httpUrl, 'http://localhost:1234');
  assert.equal(validateLmStudioEndpoint('https://studio.example.test:1234', { env: { NODE_ENV: 'test' } }).httpUrl,
    'https://studio.example.test:1234');
  assert.throws(() => validateLmStudioEndpoint('http://192.168.1.8:1234', { env: { NODE_ENV: 'test' } }), /explicit opt-in/);
  assert.equal(validateLmStudioEndpoint('http://192.168.1.8:1234', {
    allowPrivateNetwork: true, env: { NODE_ENV: 'test' },
  }).isPrivateNetwork, true);
  assert.equal(validateLmStudioEndpoint('http://[fd12::1]:1234', {
    allowPrivateNetwork: true, env: { NODE_ENV: 'test' },
  }).isPrivateNetwork, true);
  assert.throws(() => validateLmStudioEndpoint('http://169.254.169.254:1234', {
    allowPrivateNetwork: true, env: { NODE_ENV: 'test' },
  }), /not permitted/);
  assert.throws(() => validateLmStudioEndpoint('http://127.0.0.1:1234', { env: { VERCEL: '1' } }), /public TLS/);
  assert.throws(() => validateLmStudioEndpoint('http://example.test:1234', { env: { NODE_ENV: 'test' } }), /only permitted/);
});

test('normalizeLmStudioToken and validateLmStudioModelKey reject malformed values', () => {
  assert.equal(normalizeLmStudioToken(' token '), 'token');
  assert.throws(() => normalizeLmStudioToken('bad\nvalue'), /invalid characters/);
  assert.equal(validateLmStudioModelKey(' community/model '), 'community/model');
  assert.throws(() => validateLmStudioModelKey(''), /required/);
  assert.throws(() => validateLmStudioModelKey('bad\u0000model'), /invalid/);
  assert.throws(() => validateLmStudioModelKey(42), /must be a string/);
});

test('native REST probe maps model inventory, loaded instances and truthful capabilities', async () => {
  const result = await probeLmStudioServer({
    endpointUrl: 'http://127.0.0.1:1234',
    env: { NODE_ENV: 'test' },
    fetchImpl: async (input) => {
      assert.equal(String(input), 'http://127.0.0.1:1234/api/v1/models');
      return jsonResponse({
        models: [
          {
            key: 'community/qwen',
            display_name: 'Qwen',
            type: 'llm',
            size_bytes: 4096,
            architecture: 'qwen',
            quantization: { name: 'Q4_K_M' },
            max_context_length: 32768,
            loaded_instances: [{ id: 'qwen-instance', config: { context_length: 8192 } }],
          },
          { key: 'community/embed', display_name: 'Embed', type: 'embedding', loaded_instances: [] },
        ],
      });
    },
  });
  assert.equal(result.reachable, true);
  assert.equal(result.transport, 'http-rest');
  assert.equal(result.loadedModels[0]?.identifier, 'qwen-instance');
  assert.equal(result.loadedModels[0]?.contextLength, 8192);
  assert.equal(result.downloadedModels.length, 2);
  assert.equal(result.downloadedModels[0]?.quantizationName, 'Q4_K_M');
  assert.equal(result.capabilities.tokenization, false);
  assert.equal(result.capabilities.modelManagement, true);
  assert.equal(result.capabilities.embeddings, true);
});

test('model load and unload use native REST v1 model management contract', async () => {
  const calls: Array<{ path: string; body: Record<string, unknown> }> = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    calls.push({ path: url.pathname, body });
    return jsonResponse(url.pathname.endsWith('/load')
      ? { instance_id: 'instance-42', type: 'llm', load_config: { context_length: 4096 } }
      : { instance_id: body.instance_id });
  };
  const loaded = await loadLmStudioModel({
    endpointUrl: 'http://127.0.0.1:1234',
    modelKey: 'community/qwen',
    contextLength: 4096,
    env: { NODE_ENV: 'test' },
    fetchImpl,
  });
  assert.equal(loaded.model.identifier, 'instance-42');
  await unloadLmStudioModel({
    endpointUrl: 'http://127.0.0.1:1234',
    identifier: 'instance-42',
    env: { NODE_ENV: 'test' },
    fetchImpl,
  });
  assert.deepEqual(calls.map((call) => call.path), ['/api/v1/models/load', '/api/v1/models/unload']);
  assert.equal(calls[0]?.body.context_length, 4096);
  assert.equal(calls[1]?.body.instance_id, 'instance-42');
  await assert.rejects(loadLmStudioModel({
    endpointUrl: 'http://127.0.0.1:1234',
    modelKey: 'community/qwen',
    gpuRatio: 0.75,
    env: { NODE_ENV: 'test' },
    fetchImpl,
  }), /boolean KV-cache offload/);
});

test('REST structured chat streams bounded fragments, schema and vision attachments', async () => {
  let payload: Record<string, unknown> | undefined;
  const chunks = [
    'data: {"model":"community/qwen","choices":[{"delta":{"content":"{\\"summary\\":"}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"\\"OK\\"}"}}]}\n\n',
    'data: {"choices":[{"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":18,"completion_tokens":6,"total_tokens":24}}\n\n',
    'data: [DONE]\n\n',
  ];
  const result = await completeLmStudioChat({
    endpointUrl: 'http://127.0.0.1:1234',
    model: 'community/qwen',
    messages: [{ role: 'user', content: 'Analyze sprite mood' }],
    images: [{ fileName: 'hero.png', mimeType: 'image/png', base64: 'aGVsbG8=' }],
    structuredSchema: { type: 'object', properties: { summary: { type: 'string' } }, required: ['summary'] },
    onFragment: () => undefined,
    env: { NODE_ENV: 'test' },
    fetchImpl: async (_input, init) => {
      payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(new ReadableStream<Uint8Array>({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
          controller.close();
        },
      }), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    },
  });
  assert.equal(result.transport, 'http-openai');
  assert.equal(result.text, '{"summary":"OK"}');
  assert.equal(result.stats?.totalTokensCount, 24);
  const messages = payload?.messages as Array<{ content?: unknown }>;
  assert.ok(Array.isArray(messages[0]?.content), 'vision input is encoded as OpenAI image content');
  assert.equal((payload?.response_format as { type?: string })?.type, 'json_schema');
});

test('streaming response byte budget cancels oversized Unicode content', async () => {
  await assert.rejects(completeLmStudioChat({
    endpointUrl: 'http://127.0.0.1:1234',
    model: 'community/qwen',
    messages: [{ role: 'user', content: 'produce large output' }],
    onFragment: () => undefined,
    env: { NODE_ENV: 'test' },
    fetchImpl: async () => new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"' + '💡'.repeat(70_000) + '"}}]}\n\n'));
        controller.close();
      },
    }), { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
  }), /response exceeded size limit/);
});

test('embeddings require exact row count, equal dimensions and finite numeric values', async () => {
  const fetchImpl: typeof fetch = async (_input, init) => {
    const payload = JSON.parse(String(init?.body)) as { input: string[] };
    if (payload.input[0] === 'short') return jsonResponse({ data: [{ embedding: [0.1, 0.2] }] });
    if (payload.input[0] === 'unequal') return jsonResponse({ data: [{ embedding: [0.1, 0.2] }, { embedding: [0.3] }] });
    if (payload.input[0] === 'nan') return jsonResponse({ data: [{ embedding: [Number.NaN] }] });
    return jsonResponse({ model: 'community/embed', data: [{ embedding: [0.25, 0.5] }, { embedding: [0.75, 1] }] });
  };
  const result = await embedLmStudioTexts({
    endpointUrl: 'http://127.0.0.1:1234',
    model: 'community/embed',
    texts: ['first', 'second'],
    env: { NODE_ENV: 'test' },
    fetchImpl,
  });
  assert.deepEqual(result.embeddings, [[0.25, 0.5], [0.75, 1]]);
  assert.equal(result.dimensions, 2);
  await assert.rejects(embedLmStudioTexts({
    endpointUrl: 'http://127.0.0.1:1234', model: 'community/embed', texts: ['short'], env: { NODE_ENV: 'test' }, fetchImpl,
  }), /unexpected number of embedding vectors/);
  await assert.rejects(embedLmStudioTexts({
    endpointUrl: 'http://127.0.0.1:1234', model: 'community/embed', texts: ['unequal', 'second'], env: { NODE_ENV: 'test' }, fetchImpl,
  }), /inconsistent or non-finite/);
  await assert.rejects(embedLmStudioTexts({
    endpointUrl: 'http://127.0.0.1:1234', model: 'community/embed', texts: ['nan'], env: { NODE_ENV: 'test' }, fetchImpl,
  }), /inconsistent or non-finite/);
});

test('safe act executes only allowlisted tools sequentially and bounds prediction rounds', async () => {
  let call = 0;
  let executions = 0;
  const result = await runLmStudioSafeAct({
    endpointUrl: 'http://127.0.0.1:1234',
    model: 'community/qwen',
    messages: [{ role: 'user', content: 'Check draw call budget' }],
    tools: [{
      name: 'get_draw_budget',
      description: 'Reads draw call limit',
      parametersJsonSchema: { type: 'object', properties: {}, additionalProperties: false },
      execute: () => { executions += 1; return { maxDrawCalls: 35 }; },
    }],
    maxPredictionRounds: 2,
    env: { NODE_ENV: 'test' },
    fetchImpl: async (_input, init) => {
      const body = JSON.parse(String(init?.body)) as { tools?: unknown[] };
      assert.equal(body.tools?.length, 1);
      call += 1;
      return call === 1
        ? jsonResponse({ choices: [{ message: { role: 'assistant', content: '', tool_calls: [{
            id: 'call-1',
            function: { name: 'get_draw_budget', arguments: '{}' },
          }] } }] })
        : jsonResponse({ choices: [{ message: { role: 'assistant', content: 'Verified 35 draw calls.' } }] });
    },
  });
  assert.equal(call, 2);
  assert.equal(executions, 1);
  assert.equal(result.rounds, 2);
  assert.match(result.finalText, /35 draw calls/);
});

test('exact token-ID tokenization is explicitly unsupported instead of estimated', async () => {
  await assert.rejects(tokenizeLmStudioText({
    text: 'Lantern Hero 3D',
    env: { NODE_ENV: 'test' },
  }), /Exact token IDs are not exposed/);
});

test('offline probe returns bounded structured result and optional live integration is gated', async () => {
  const probe = await probeLmStudioServer({
    endpointUrl: 'http://127.0.0.1:1234',
    timeoutMs: 1000,
    env: { NODE_ENV: 'test' },
    fetchImpl: async () => { throw new Error('offline'); },
  });
  assert.equal(probe.reachable, false);
  assert.equal(probe.transport, 'offline');
  assert.ok(probe.error && probe.error.length > 0);
});

const liveUrl = process.env.LM_STUDIO_LIVE_TEST_URL?.trim();
test('optional live LM Studio integration check', { skip: !liveUrl }, async () => {
  const probe = await probeLmStudioServer({
    endpointUrl: liveUrl,
    apiToken: process.env.LM_STUDIO_API_TOKEN,
    allowPrivateNetwork: true,
    timeoutMs: 5000,
  });
  assert.equal(probe.reachable, true);
});
