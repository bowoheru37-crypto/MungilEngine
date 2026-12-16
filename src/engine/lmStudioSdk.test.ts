import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countLmStudioTokens,
  embedLmStudioText,
  generateLmStudioChat,
  generateLmStudioStructuredOutput,
  loadLmStudioLanguageModel,
  normalizeLmStudioBaseUrl,
  probeLmStudioClient,
  tokenizeLmStudioText,
  unloadLmStudioModel,
  type LmStudioSdkClient,
} from './lmStudioSdk';

function client(fetchImpl: typeof fetch): LmStudioSdkClient {
  return { baseUrl: 'http://127.0.0.1:1234', fetchImpl };
}

test('LM Studio REST endpoint accepts loopback HTTP and public HTTPS', () => {
  assert.equal(normalizeLmStudioBaseUrl('http://127.0.0.1:1234'), 'http://127.0.0.1:1234');
  assert.equal(normalizeLmStudioBaseUrl('http://localhost:1234'), 'http://localhost:1234');
  assert.equal(normalizeLmStudioBaseUrl('https://studio.example.test:1234'), 'https://studio.example.test:1234');
});

test('public cleartext and private-LAN endpoints require explicit policy', () => {
  assert.throws(() => normalizeLmStudioBaseUrl('http://example.test:1234'), /Plain HTTP is allowed only for loopback/);
  assert.throws(() => normalizeLmStudioBaseUrl('http://192.168.1.8:1234'), /Plain HTTP is allowed only for loopback/);
  assert.equal(normalizeLmStudioBaseUrl('http://192.168.1.8:1234', true), 'http://192.168.1.8:1234');
  assert.equal(normalizeLmStudioBaseUrl('http://studio.local:1234', true), 'http://studio.local:1234');
  assert.equal(normalizeLmStudioBaseUrl('http://[fd12::1]:1234', true), 'http://[fd12::1]:1234');
  assert.throws(() => normalizeLmStudioBaseUrl('https://192.168.1.8:1234'), /Private-LAN/);
});

test('rejects unsupported schemes, credentials, paths, queries and fragments', () => {
  for (const endpoint of [
    'ws://127.0.0.1:1234',
    'wss://studio.example.test:1234',
    'http://user:pass@127.0.0.1:1234',
    'http://127.0.0.1:1234/api',
    'http://127.0.0.1:1234?token=x',
    'http://127.0.0.1:1234#fragment',
    'not a URL',
    '',
    'http://' + 'a'.repeat(520),
  ]) {
    assert.throws(() => normalizeLmStudioBaseUrl(endpoint));
  }
});

test('private opt-in never permits unspecified, metadata, link-local, multicast or mapped special hosts', () => {
  for (const endpoint of [
    'http://0.0.0.0:1234',
    'http://169.254.169.254:1234',
    'http://224.0.0.1:1234',
    'http://255.255.255.255:1234',
    'http://100.64.0.1:1234',
    'http://[fe80::1]:1234',
    'http://[ff02::1]:1234',
    'http://[::]:1234',
  ]) {
    assert.throws(() => normalizeLmStudioBaseUrl(endpoint, true));
  }
});

test('REST probe maps native v1 model inventory and loaded instances', async () => {
  const fake = client(async (input) => {
    assert.equal(String(input), 'http://127.0.0.1:1234/api/v1/models');
    return new Response(JSON.stringify({
      models: [
        {
          key: 'community/qwen',
          display_name: 'Qwen',
          type: 'llm',
          size_bytes: 1024,
          max_context_length: 32768,
          quantization: { name: 'Q4_K_M' },
          loaded_instances: [{ id: 'qwen-instance', config: { context_length: 8192 } }],
        },
        { key: 'community/embed', display_name: 'Embed', type: 'embedding', loaded_instances: [] },
      ],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  const result = await probeLmStudioClient(fake);
  assert.deepEqual(result.loadedLlmModels, ['community/qwen']);
  assert.deepEqual(result.loadedEmbeddingModels, []);
  assert.equal(result.downloadedModels[0]?.modelKey, 'community/qwen');
  assert.equal(result.downloadedModels[1]?.type, 'embedding');
});

test('REST chat sends bearer token and returns assistant text', async () => {
  const fake = client(async (_input, init) => {
    const headers = new Headers(init?.headers);
    assert.equal(headers.get('Authorization'), 'Bearer local-secret');
    const payload = JSON.parse(String(init?.body)) as { model: string; messages: unknown[]; stream: boolean };
    assert.equal(payload.model, 'community/qwen');
    assert.equal(payload.stream, false);
    return new Response(JSON.stringify({
      model: 'community/qwen',
      choices: [{ message: { content: 'Mungil REST is connected.' }, finish_reason: 'stop' }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  const authenticated = { ...fake, apiToken: 'local-secret' };
  assert.equal(await generateLmStudioChat(authenticated, 'community/qwen', [
    { role: 'user', content: 'Status?' },
  ]), 'Mungil REST is connected.');
});

test('structured output consumes bounded SSE fragments and usage', async () => {
  const fake = client(async (_input, init) => {
    const payload = JSON.parse(String(init?.body)) as { stream: boolean; response_format?: { type?: string } };
    assert.equal(payload.stream, true);
    assert.equal(payload.response_format?.type, 'json_schema');
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('data: {"model":"community/qwen","choices":[{"delta":{"content":"{\\"ok\\":"}}]}\n\n'));
        controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"true}"}}]}\n\n'));
        controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":5,"completion_tokens":2}}\n\n'));
        controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  });
  const fragments: string[] = [];
  const result = await generateLmStudioStructuredOutput({
    client: fake,
    modelId: 'community/qwen',
    systemPrompt: 'Return JSON.',
    input: { ok: true },
    jsonSchema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
    onFragment: (fragment) => fragments.push(fragment),
  });
  assert.equal(result.content, '{"ok":true}');
  assert.deepEqual(fragments, ['{"ok":', 'true}']);
  assert.equal(result.predictedTokens, 2);
});

test('model management uses native v1 load and unload endpoints', async () => {
  const calls: Array<{ path: string; body: Record<string, unknown> }> = [];
  const fake = client(async (input, init) => {
    const url = new URL(String(input));
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    calls.push({ path: url.pathname, body });
    return new Response(JSON.stringify(url.pathname.endsWith('/load')
      ? { instance_id: 'instance-42', type: 'llm', load_config: { context_length: 4096 } }
      : { instance_id: body.instance_id }), { status: 200 });
  });
  const loaded = await loadLmStudioLanguageModel(fake, 'community/qwen', { contextLength: 4096 });
  assert.equal(loaded.identifier, 'instance-42');
  await unloadLmStudioModel(fake, 'instance-42');
  assert.deepEqual(calls.map((call) => call.path), ['/api/v1/models/load', '/api/v1/models/unload']);
});

test('embeddings validate vectors and exact tokenization is not fabricated', async () => {
  const fake = client(async (_input, init) => {
    const payload = JSON.parse(String(init?.body)) as { input: string };
    assert.equal(payload.input, 'hello');
    return new Response(JSON.stringify({ data: [{ embedding: [0.1, 0.2, 0.3] }] }), { status: 200 });
  });
  assert.deepEqual(await embedLmStudioText(fake, 'community/embed', 'hello'), [0.1, 0.2, 0.3]);
  await assert.rejects(tokenizeLmStudioText(fake, 'community/qwen', 'hello'), /Exact tokenization is not available/);
  await assert.rejects(countLmStudioTokens(fake, 'community/qwen', 'hello'), /Exact token counts are not available/);
});
