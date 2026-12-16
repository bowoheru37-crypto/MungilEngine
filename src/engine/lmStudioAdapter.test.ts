import assert from 'node:assert/strict';
import http from 'node:http';
import { Buffer } from 'node:buffer';
import type { AddressInfo } from 'node:net';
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
  type LmStudioClientFactory,
  type LmStudioSdkClientLike,
  type LmStudioSdkModelHandle,
} from './lmStudioAdapter';

function createFakeClientFactory(overrides: Partial<LmStudioSdkClientLike> & { onDispose?: () => void } = {}): LmStudioClientFactory {
  return () => ({
    llm: overrides.llm ?? {
      listLoaded: async () => ([
        {
          identifier: 'qwen2.5-7b-instruct',
          modelKey: 'lmstudio-community/Qwen2.5-7B-Instruct-GGUF',
          displayName: 'Qwen 2.5 7B Instruct',
          type: 'llm',
          vision: false,
          trainedForToolUse: true,
          maxContextLength: 32768,
          contextLength: 8192,
        },
      ]),
      model: async () => ({
        identifier: 'qwen2.5-7b-instruct',
        modelKey: 'lmstudio-community/Qwen2.5-7B-Instruct-GGUF',
        respond: ((_chat: unknown, opts?: Record<string, unknown>) => {
          const fragments = [{ content: '{"summary":' }, { content: '"OK"}' }];
          const promise = Promise.resolve({
            content: '{"summary":"OK"}',
            nonReasoningContent: '{"summary":"OK"}',
            stats: {
              stopReason: 'eosFound',
              predictedTokensCount: 6,
              promptTokensCount: 18,
              totalTokensCount: 24,
              tokensPerSecond: 42.5,
              timeToFirstTokenSec: 0.08,
            },
          });
          return Object.assign(promise, {
            async *[Symbol.asyncIterator]() {
              for (const frag of fragments) {
                if ((opts?.signal as AbortSignal | undefined)?.aborted) break;
                yield frag;
              }
            },
            result: async () => promise,
            cancel: async () => undefined,
          });
        }) as LmStudioSdkModelHandle['respond'],
        act: async (_chat: unknown, tools: unknown[], opts?: Record<string, unknown>) => {
          assert.ok(tools.length >= 1);
          const onMsg = opts?.onMessage as ((m: { getRole: () => string; getText: () => string }) => void) | undefined;
          onMsg?.({ getRole: () => 'assistant', getText: () => 'Tool inspection verified 32 draw calls.' });
          return { rounds: 2, totalExecutionTimeSeconds: 0.25 };
        },
        tokenize: async (input: string) => input.split(/\s+/).filter(Boolean).map((_, i) => 100 + i),
        countTokens: async (input: string) => input.split(/\s+/).filter(Boolean).length,
        getContextLength: async () => 8192,
        getModelInfo: async () => ({
          modelKey: 'lmstudio-community/Qwen2.5-7B-Instruct-GGUF',
          identifier: 'qwen2.5-7b-instruct',
        }),
      }),
      load: async (modelKey: string, opts?: Record<string, unknown>) => ({
        modelKey,
        identifier: (opts?.identifier as string | undefined) ?? modelKey,
        displayName: modelKey,
        type: 'llm',
        getModelInfo: async () => ({ modelKey, maxContextLength: 8192, trainedForToolUse: true }),
      }),
      unload: async () => undefined,
    },
    embedding: overrides.embedding ?? {
      model: async () => ({
        identifier: 'text-embedding-nomic-embed-text-v1.5',
        embed: async (input: string | string[]) => {
          const list = Array.isArray(input) ? input : [input];
          return list.map((_, idx) => ({ embedding: [0.1 + idx, 0.2, 0.3] }));
        },
        getModelInfo: async () => ({ modelKey: 'nomic-ai/nomic-embed-text-v1.5' }),
      }),
    },
    system: overrides.system ?? {
      listDownloadedModels: async () => ([
        {
          modelKey: 'lmstudio-community/Qwen2.5-7B-Instruct-GGUF',
          displayName: 'Qwen 2.5 7B Instruct',
          type: 'llm',
          format: 'GGUF',
          sizeBytes: 4_500_000_000,
          paramsString: '7B',
          architecture: 'qwen2',
          quantization: { name: 'Q4_K_M' },
          vision: false,
          trainedForToolUse: true,
          maxContextLength: 32768,
        },
        {
          modelKey: 'nomic-ai/nomic-embed-text-v1.5',
          displayName: 'Nomic Embed Text v1.5',
          type: 'embedding',
          format: 'GGUF',
        },
      ]),
      getLMStudioVersion: async () => ({ version: '0.3.14', build: 1 }),
    },
    files: overrides.files ?? {
      prepareImageBase64: async (fileName: string) => ({ identifier: fileName } as unknown as never),
    },
    [Symbol.asyncDispose]: async () => {
      overrides.onDispose?.();
    },
  });
}

test('validateLmStudioEndpoint enforces loopback, TLS, private LAN opt-in, and cloud metadata exclusions', () => {
  const local = validateLmStudioEndpoint('http://127.0.0.1:1234', { env: { NODE_ENV: 'development' } });
  assert.equal(local.wsUrl, 'ws://127.0.0.1:1234');
  assert.equal(local.httpUrl, 'http://127.0.0.1:1234');
  assert.equal(local.isLoopback, true);

  const wsLocal = validateLmStudioEndpoint('ws://localhost:8080', { env: { NODE_ENV: 'test' } });
  assert.equal(wsLocal.wsUrl, 'ws://localhost:8080');
  assert.equal(wsLocal.httpUrl, 'http://localhost:8080');

  assert.throws(() => validateLmStudioEndpoint('http://192.168.1.50:1234', { env: { NODE_ENV: 'development' } }));
  const lanOptIn = validateLmStudioEndpoint('http://192.168.1.50:1234', {
    allowPrivateNetwork: true,
    env: { NODE_ENV: 'development' },
  });
  assert.equal(lanOptIn.isPrivateNetwork, true);
  assert.equal(lanOptIn.wsUrl, 'ws://192.168.1.50:1234');

  // Hosted deployments must block loopback, private LAN, and plain HTTP
  assert.throws(() => validateLmStudioEndpoint('http://127.0.0.1:1234', { env: { VERCEL: '1', NODE_ENV: 'production' } }));
  assert.throws(() => validateLmStudioEndpoint('https://127.0.0.1:1234', { env: { VERCEL: '1', NODE_ENV: 'production' } }));
  assert.throws(() => validateLmStudioEndpoint('wss://192.168.1.10:1234', { allowPrivateNetwork: true, env: { VERCEL: '1', NODE_ENV: 'production' } }));
  const hostedPublic = validateLmStudioEndpoint('https://lm.studio.example.com:8443', { env: { VERCEL: '1', NODE_ENV: 'production' } });
  assert.equal(hostedPublic.wsUrl, 'wss://lm.studio.example.com:8443');

  // Always block metadata, unspecified, credentials, queries, and API paths
  for (const bad of [
    'http://169.254.169.254',
    'https://169.254.169.254',
    'https://[fe80::1]',
    'https://[fe90::1]',
    'https://[febf::1]',
    'https://[fec0::1]',
    'http://0.0.0.0:1234',
    'https://user:pass@lm.example.com',
    'https://lm.example.com/v1',
    'https://lm.example.com?token=secret',
    'ftp://127.0.0.1:1234',
  ]) {
    assert.throws(() => validateLmStudioEndpoint(bad, { allowPrivateNetwork: true, env: { NODE_ENV: 'development' } }), bad);
  }
});

test('normalizeLmStudioToken and validateLmStudioModelKey reject malformed values', () => {
  assert.equal(normalizeLmStudioToken('  '), undefined);
  assert.equal(normalizeLmStudioToken('lm-token-123'), 'lm-token-123');
  assert.throws(() => normalizeLmStudioToken('bad\r\ntoken'));
  assert.throws(() => normalizeLmStudioToken('x'.repeat(4097)));
  assert.equal(validateLmStudioModelKey(' qwen2.5-7b '), 'qwen2.5-7b');
  assert.throws(() => validateLmStudioModelKey('', true));
  assert.throws(() => validateLmStudioModelKey('bad\nmodel', true));
});

test('LM Studio SDK adapter handles probe, load/unload, streaming structured completion, vision, tokenize, embed, and bounded act', async () => {
  let disposedCount = 0;
  const factory = createFakeClientFactory({ onDispose: () => { disposedCount += 1; } });

  const probe = await probeLmStudioServer({
    endpointUrl: 'http://127.0.0.1:1234',
    env: { NODE_ENV: 'test' },
    clientFactory: factory,
  });
  assert.equal(probe.reachable, true);
  assert.equal(probe.transport, 'sdk-ws');
  assert.equal(probe.loadedModels.length, 1);
  assert.equal(probe.downloadedModels.length, 2);
  assert.equal(probe.downloadedModels[0]?.loaded, true);
  assert.equal(probe.downloadedModels[1]?.type, 'embedding');
  assert.equal(probe.lmStudioVersion, '0.3.14 (build 1)');

  const loaded = await loadLmStudioModel({
    modelKey: 'lmstudio-community/Qwen2.5-7B-Instruct-GGUF',
    identifier: 'mungil-dev',
    contextLength: 4096,
    gpuRatio: 0.75,
    env: { NODE_ENV: 'test' },
    clientFactory: factory,
  });
  assert.equal(loaded.ok, true);
  assert.equal(loaded.model.identifier, 'mungil-dev');

  const unloaded = await unloadLmStudioModel({
    identifier: 'mungil-dev',
    env: { NODE_ENV: 'test' },
    clientFactory: factory,
  });
  assert.equal(unloaded.unloaded, 'mungil-dev');

  const streamedChunks: string[] = [];
  const completed = await completeLmStudioChat({
    endpointUrl: 'ws://127.0.0.1:1234',
    messages: [{ role: 'user', content: 'Analyze this sprite mood' }],
    images: [{ fileName: 'hero.png', base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' }],
    structuredSchema: { type: 'object', properties: { summary: { type: 'string' } }, required: ['summary'] },
    onFragment: (chunk) => streamedChunks.push(chunk),
    env: { NODE_ENV: 'test' },
    clientFactory: factory,
  });
  assert.equal(completed.transport, 'sdk-ws');
  assert.equal(completed.text, '{"summary":"OK"}');
  assert.deepEqual(streamedChunks, ['{"summary":', '"OK"}']);
  assert.equal(completed.stats?.predictedTokensCount, 6);

  const tok = await tokenizeLmStudioText({
    text: 'Lantern Hero 3D',
    env: { NODE_ENV: 'test' },
    clientFactory: factory,
  });
  assert.equal(tok.tokenCount, 3);
  assert.deepEqual(tok.tokens, [100, 101, 102]);

  const emb = await embedLmStudioTexts({
    texts: ['platformer', 'arcade'],
    env: { NODE_ENV: 'test' },
    clientFactory: factory,
  });
  assert.equal(emb.transport, 'sdk-ws');
  assert.equal(emb.dimensions, 3);
  assert.equal(emb.embeddings.length, 2);

  const actRes = await runLmStudioSafeAct({
    messages: [{ role: 'user', content: 'Check draw call budget' }],
    tools: [
      {
        name: 'get_draw_budget',
        description: 'Reads draw call limit',
        parametersJsonSchema: { type: 'object', properties: {}, additionalProperties: false },
        execute: () => ({ maxDrawCalls: 35 }),
      },
    ],
    maxPredictionRounds: 2,
    env: { NODE_ENV: 'test' },
    clientFactory: factory,
  });
  assert.equal(actRes.rounds, 2);
  assert.match(actRes.finalText, /32 draw calls/);
  assert.equal(disposedCount, 7);
});



test('LM Studio streaming response budget counts UTF-8 bytes and cancels oversized Unicode before final result', async () => {
  let cancelCalled = false;
  let resultCalled = false;
  const baseFactory = createFakeClientFactory();
  const factory: LmStudioClientFactory = (opts) => {
    const client = baseFactory(opts);
    const originalModel = client.llm.model;
    client.llm.model = async (modelKey) => {
      const model = await originalModel(modelKey);
      model.respond = (() => {
        const finalResult = { content: 'small final result', nonReasoningContent: 'small final result' };
        const promise = Promise.resolve(finalResult);
        return Object.assign(promise, {
          async *[Symbol.asyncIterator]() {
            // UTF-16 length is 140,000, but UTF-8 size is 280,000 bytes (> 256 KiB).
            yield { content: '💡'.repeat(70_000) };
          },
          result: async () => {
            resultCalled = true;
            return finalResult;
          },
          cancel: async () => {
            cancelCalled = true;
          },
        });
      }) as LmStudioSdkModelHandle['respond'];
      return model;
    };
    return client;
  };

  await assert.rejects(completeLmStudioChat({
    endpointUrl: 'ws://127.0.0.1:1234',
    messages: [{ role: 'user', content: 'produce a large unicode response' }],
    onFragment: () => undefined,
    env: { NODE_ENV: 'test' },
    clientFactory: factory,
  }), /LM Studio response exceeded size limit/);
  assert.equal(cancelCalled, true);
  assert.equal(resultCalled, false, 'the final SDK result must not be awaited after the byte budget is exceeded');
});

test('LM Studio HTTP endpoint seamlessly falls back to OpenAI-compatible REST when WS RPC is unavailable', async () => {
  const srv = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      if (req.url === '/v1/models') {
        res.end(JSON.stringify({ data: [{ id: 'local-gguf-model' }] }));
        return;
      }
      if (req.url === '/v1/chat/completions') {
        res.end(JSON.stringify({
          model: 'local-gguf-model',
          choices: [{ message: { content: '{"title":"Lantern Quest"}' } }],
          usage: { prompt_tokens: 12, completion_tokens: 5, total_tokens: 17 },
        }));
        return;
      }
      if (req.url === '/v1/embeddings') {
        const request = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { input?: unknown };
        const inputs = Array.isArray(request.input) ? request.input : [request.input];
        if (inputs[0] === 'inconsistent-dimensions') {
          res.end(JSON.stringify({
            model: 'embed-local',
            data: [{ embedding: [0.25, 0.5, 0.75] }, { embedding: [0.5, 0.75] }],
          }));
          return;
        }
        if (inputs[0] === 'non-finite-value') {
          res.end(JSON.stringify({
            model: 'embed-local',
            data: [{ embedding: [0.25, null, 0.75] }, { embedding: [0.5, 0.75, 1] }],
          }));
          return;
        }
        res.end(JSON.stringify({
          model: 'embed-local',
          data: [{ embedding: [0.25, 0.5, 0.75] }],
        }));
        return;
      }
      res.statusCode = 404;
      res.end('{}');
    });
  });
  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const addr = srv.address() as AddressInfo;
  const httpUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // Use real LMStudioClient (defaultClientFactory) pointed at HTTP-only server; WS handshake fails cleanly & falls back
    const probe = await probeLmStudioServer({ endpointUrl: httpUrl, env: { NODE_ENV: 'test' } });
    assert.equal(probe.reachable, true);
    assert.equal(probe.transport, 'http-openai');
    assert.equal(probe.loadedModels[0]?.modelKey, 'local-gguf-model');

    const chat = await completeLmStudioChat({
      endpointUrl: httpUrl,
      model: 'local-gguf-model',
      messages: [{ role: 'user', content: 'Return JSON title' }],
      structuredSchema: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] },
      env: { NODE_ENV: 'test' },
    });
    assert.equal(chat.transport, 'http-openai');
    assert.equal(chat.text, '{"title":"Lantern Quest"}');
    assert.equal(chat.stats?.totalTokensCount, 17);

    const emb = await embedLmStudioTexts({
      endpointUrl: httpUrl,
      model: 'embed-local',
      texts: ['hello world'],
      env: { NODE_ENV: 'test' },
    });
    assert.equal(emb.transport, 'http-openai');
    assert.deepEqual(emb.embeddings, [[0.25, 0.5, 0.75]]);

    // The provider must return exactly one embedding for each submitted text.
    await assert.rejects(
      embedLmStudioTexts({
        endpointUrl: httpUrl,
        model: 'embed-local',
        texts: ['first', 'second'],
        env: { NODE_ENV: 'test' },
      }),
      /unexpected number of embedding vectors/,
    );

    await assert.rejects(
      embedLmStudioTexts({
        endpointUrl: httpUrl,
        model: 'embed-local',
        texts: ['inconsistent-dimensions', 'second'],
        env: { NODE_ENV: 'test' },
      }),
      /inconsistent or non-finite embedding values/,
    );
    await assert.rejects(
      embedLmStudioTexts({
        endpointUrl: httpUrl,
        model: 'embed-local',
        texts: ['non-finite-value', 'second'],
        env: { NODE_ENV: 'test' },
      }),
      /inconsistent or non-finite embedding values/,
    );
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
});

test('LM Studio returns clean offline probe when nothing is listening and skips live test unless configured', async () => {
  const probe = await probeLmStudioServer({
    endpointUrl: 'http://127.0.0.1:1',
    timeoutMs: 1200,
    env: { NODE_ENV: 'test' },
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
