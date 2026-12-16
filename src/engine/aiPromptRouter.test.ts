import test from 'node:test';
import assert from 'node:assert/strict';
import { generateStructuredPrompt } from './aiPromptRouter';

test('structured prompt router falls back after a provider rate limit', async () => {
  const calls: string[] = [];
  const fetchMock: typeof fetch = async (input) => {
    const url = new URL(String(input));
    calls.push(url.href);
    if (url.hostname === 'api.groq.com') return new Response('{}', { status: 429 });
    return new Response(JSON.stringify({
      choices: [{ message: { content: '{"valid":true}' } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const result = await generateStructuredPrompt(
    { prompt: 'test' },
    (text) => text.includes('"valid":true'),
    { GROQ_API_KEY: 'groq-test', OPENROUTER_API_KEY: 'router-test' },
    fetchMock,
  );
  assert.equal(result?.provider, 'openrouter');
  assert.equal(result?.model, 'openrouter/free');
  assert.equal(calls.length, 2);
});

test('router returns null when no provider credentials are configured', async () => {
  const result = await generateStructuredPrompt({ prompt: 'test' }, () => true, {});
  assert.equal(result, null);
});

test('router skips malformed provider output and tries the next provider', async () => {
  let calls = 0;
  const fetchMock: typeof fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify(calls === 1
      ? { choices: [{ message: { content: 'not-json' } }] }
      : { choices: [{ message: { content: '{"ok":1}' } }] }), { status: 200 });
  };
  const result = await generateStructuredPrompt(
    { prompt: 'test' },
    (text) => text.startsWith('{'),
    { GROQ_API_KEY: 'groq-test', OPENROUTER_API_KEY: 'router-test' },
    fetchMock,
  );
  assert.equal(result?.provider, 'openrouter');
});

test('router uses Cloudflare only when both account ID and token are configured', async () => {
  let calledUrl = '';
  const fetchMock: typeof fetch = async (input) => {
    calledUrl = String(input);
    return new Response(JSON.stringify({
      choices: [{ message: { content: '{"cloudflare":true}' } }],
    }), { status: 200 });
  };
  const result = await generateStructuredPrompt(
    { prompt: 'test' },
    (text) => text.includes('"cloudflare":true'),
    { CLOUDFLARE_API_TOKEN: 'cf-token', CLOUDFLARE_ACCOUNT_ID: 'cf-account' },
    fetchMock,
  );
  assert.equal(result?.provider, 'cloudflare-workers-ai');
  assert.equal(result?.model, '@cf/meta/llama-3.3-70b-instruct-fp8-fast');
  assert.match(calledUrl, /accounts\/cf-account\/ai\/v1\/chat\/completions/);
});

test('router rejects oversized streaming responses and falls back', async () => {
  const calls: string[] = [];
  const oversized = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('x'.repeat(300 * 1024)));
      controller.close();
    },
  });
  const fetchMock: typeof fetch = async (input) => {
    const url = new URL(String(input));
    calls.push(url.href);
    if (url.hostname === 'api.groq.com') return new Response(oversized, { status: 200 });
    return new Response(JSON.stringify({
      choices: [{ message: { content: '{"fallback":true}' } }],
    }), { status: 200 });
  };
  const result = await generateStructuredPrompt(
    { prompt: 'test' },
    (text) => text.includes('"fallback":true'),
    { GROQ_API_KEY: 'groq-test', OPENROUTER_API_KEY: 'router-test' },
    fetchMock,
  );
  assert.equal(result?.provider, 'openrouter');
  assert.equal(calls.length, 2);
});


test('router sends Muse Wonder requests through Meta Responses API with the dedicated key', async () => {
  let calledUrl = '';
  let authorization = '';
  let model = '';
  const fetchMock: typeof fetch = async (input, init) => {
    calledUrl = String(input);
    authorization = (init?.headers as Record<string, string>).Authorization;
    const body = JSON.parse(String(init?.body)) as { model?: string };
    model = body.model ?? '';
    return new Response(JSON.stringify({ output_text: '{"valid":true}' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  const result = await generateStructuredPrompt(
    { prompt: 'Build a small game.' },
    (text) => text.includes('"valid":true'),
    { META_MODEL_API_KEY: 'primary-meta-key', MODEL_API_KEY: 'legacy-meta-key', MUNGIL_AI_FREE_ONLY: 'false' },
    fetchMock,
  );
  assert.equal(calledUrl, 'https://api.meta.ai/v1/responses');
  assert.equal(authorization, 'Bearer primary-meta-key');
  assert.equal(model, 'muse-wonder-1.0');
  assert.equal(result?.provider, 'meta-model-api');
});


test('request-scoped provider key is used only for the explicitly selected provider', async () => {
  let calledUrl = '';
  let authorization = '';
  let model = '';
  const fetchMock: typeof fetch = async (input, init) => {
    calledUrl = String(input);
    authorization = (init?.headers as Record<string, string>).Authorization;
    const body = JSON.parse(String(init?.body)) as { model?: string };
    model = body.model ?? '';
    return new Response(JSON.stringify({
      choices: [{ message: { content: '{"liveTest":true}' } }],
    }), { status: 200 });
  };
  const result = await generateStructuredPrompt(
    { prompt: 'Create a compact original game concept.' },
    (text) => text.includes('"liveTest":true'),
    { META_MODEL_API_KEY: 'server-meta-key', GEMINI_API_KEY: 'server-gemini-key', MUNGIL_AI_FREE_ONLY: 'false' },
    fetchMock,
    { provider: 'groq', apiKey: 'session-groq-key', model: 'openai/gpt-oss-120b' },
  );
  assert.equal(calledUrl, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(authorization, 'Bearer session-groq-key');
  assert.equal(model, 'openai/gpt-oss-120b');
  assert.equal(result?.provider, 'groq');
  assert.equal(JSON.stringify(result).includes('session-groq-key'), false);
});

test('request-scoped Cloudflare credentials require and use the selected account', async () => {
  let calledUrl = '';
  let authorization = '';
  const fetchMock: typeof fetch = async (input, init) => {
    calledUrl = String(input);
    authorization = (init?.headers as Record<string, string>).Authorization;
    return new Response(JSON.stringify({
      choices: [{ message: { content: '{"cloudflareLiveTest":true}' } }],
    }), { status: 200 });
  };
  const result = await generateStructuredPrompt(
    { prompt: 'Generate a harvest game production package.' },
    (text) => text.includes('"cloudflareLiveTest":true'),
    {},
    fetchMock,
    { provider: 'cloudflare-workers-ai', apiKey: 'session-cloudflare-token', accountId: 'account_1234', model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast' },
  );
  assert.match(calledUrl, /accounts\/account_1234\/ai\/v1\/chat\/completions/);
  assert.equal(authorization, 'Bearer session-cloudflare-token');
  assert.equal(result?.provider, 'cloudflare-workers-ai');
  assert.equal(JSON.stringify(result).includes('session-cloudflare-token'), false);
});

test('request-scoped model selection overrides the provider default without falling through', async () => {
  const calls: string[] = [];
  const fetchMock: typeof fetch = async (input, init) => {
    calls.push(String(input));
    const body = JSON.parse(String(init?.body)) as { model?: string };
    assert.equal(body.model, 'custom-model-id');
    return new Response(JSON.stringify({ output_text: '{"metaLiveTest":true}' }), { status: 200 });
  };
  const result = await generateStructuredPrompt(
    { prompt: 'Design a tactical puzzle game.' },
    (text) => text.includes('"metaLiveTest":true'),
    { MUNGIL_AI_FREE_ONLY: 'false' },
    fetchMock,
    { provider: 'meta-model-api', apiKey: 'session-meta-key', model: 'custom-model-id' },
  );
  assert.equal(calls.length, 1);
  assert.equal(result?.provider, 'meta-model-api');
  assert.equal(result?.model, 'custom-model-id');
});

test('server-side provider credentials cannot be forced onto an unapproved model override', async () => {
  let calls = 0;
  const fetchMock: typeof fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"unexpected":true}' } }] }), { status: 200 });
  };
  const result = await generateStructuredPrompt(
    { prompt: 'Create a compact game concept.' },
    (text) => text.includes('"unexpected":true'),
    { GROQ_API_KEY: 'server-groq-key', GROQ_TEXT_MODEL: 'openai/gpt-oss-120b' },
    fetchMock,
    { provider: 'groq', model: 'unapproved-expensive-model' },
  );
  assert.equal(calls, 0);
  assert.equal(result, null);
});

test('router invokes LM Studio SDK override and validates structured prompt output', async () => {
  let receivedModel: string | undefined;
  let disposed = false;
  const result = await generateStructuredPrompt(
    { prompt: 'Create a tactical dungeon platformer' },
    (text) => text.includes('"lmStudioPrompt":true'),
    {},
    fetch,
    {
      provider: 'lm-studio',
      endpointUrl: 'ws://127.0.0.1:1234',
      model: 'qwen2.5-7b-instruct',
      lmStudioClientFactory: () => ({
        llm: {
          listLoaded: async () => [],
          model: async (id?: string) => {
            receivedModel = id;
            return {
              modelKey: id,
              respond: (() => {
                const promise = Promise.resolve({ content: '{"lmStudioPrompt":true}' });
                return Object.assign(promise, {
                  async *[Symbol.asyncIterator]() {},
                  result: async () => promise,
                });
              }) as never,
            };
          },
          load: async () => ({}),
          unload: async () => undefined,
        },
        embedding: { model: async () => ({ embed: async () => ({ embedding: [1] }) }) },
        system: { listDownloadedModels: async () => [] },
        files: { prepareImageBase64: async () => ({}) as never },
        [Symbol.asyncDispose]: async () => { disposed = true; },
      }),
    },
  );
  assert.equal(receivedModel, 'qwen2.5-7b-instruct');
  assert.equal(result?.provider, 'lm-studio');
  assert.equal(result?.model, 'qwen2.5-7b-instruct');
  assert.equal(disposed, true);
});

test('router defaults google-gemini to gemini-4-hydrogen and permits approved AI Studio model overrides', async () => {
  const calledUrls: string[] = [];
  const fetchMock: typeof fetch = async (input) => {
    calledUrls.push(String(input));
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: '{"geminiPrompt":true}' }] } }],
    }), { status: 200 });
  };

  const defResult = await generateStructuredPrompt(
    { prompt: 'Build an atmospheric lantern platformer' },
    (text) => text.includes('"geminiPrompt":true'),
    { GEMINI_API_KEY: 'gem-test-key' },
    fetchMock,
  );
  assert.equal(defResult?.provider, 'google-gemini');
  assert.equal(defResult?.model, 'gemini-4-hydrogen');
  assert.match(calledUrls[0]!, /models\/gemini-4-hydrogen:generateContent/);

  const overrideResult = await generateStructuredPrompt(
    { prompt: 'Build an atmospheric lantern platformer' },
    (text) => text.includes('"geminiPrompt":true'),
    { GEMINI_API_KEY: 'gem-test-key' },
    fetchMock,
    { provider: 'google-gemini', model: 'gemini-4-neon' },
  );
  assert.equal(overrideResult?.model, 'gemini-4-neon');
  assert.match(calledUrls[1]!, /models\/gemini-4-neon:generateContent/);
});

test('google-gemini omits sampling knobs for Gemini 4 compliance and router performs bounded 1-turn schema repair', async () => {
  const requestBodies: Array<Record<string, unknown>> = [];
  let callCount = 0;
  const fetchMock: typeof fetch = async (_input, init) => {
    callCount += 1;
    requestBodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
    const text = callCount === 1
      ? '{"title":"Draft","scenes":[]}'
      : '{"title":"Fixed","scenes":["s1","s2"]}';
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text }] } }],
    }), { status: 200 });
  };

  const result = await generateStructuredPrompt(
    { prompt: 'Build a compact crystal harvest adventure' },
    (text) => {
      const parsed = JSON.parse(text) as { scenes?: unknown[] };
      return Array.isArray(parsed.scenes) && parsed.scenes.length >= 2;
    },
    { GEMINI_API_KEY: 'gem-test-key' },
    fetchMock,
    undefined,
    {
      maxRepairAttempts: 1,
      diagnoseText: (text) => {
        const parsed = JSON.parse(text) as { scenes?: unknown[] };
        return Array.isArray(parsed.scenes) && parsed.scenes.length >= 2
          ? []
          : ['scenes: expected 2..8 scenes'];
      },
    },
  );

  assert.equal(callCount, 2);
  assert.equal(result?.provider, 'google-gemini');
  assert.equal(result?.repaired, true);
  assert.equal(result?.repairAttempts, 1);
  const firstConfig = (requestBodies[0]!.generationConfig ?? {}) as Record<string, unknown>;
  assert.equal('temperature' in firstConfig, false);
  assert.equal('topP' in firstConfig, false);
  assert.equal('topK' in firstConfig, false);
  const secondContents = JSON.stringify(requestBodies[1]!.contents);
  assert.match(secondContents, /scenes: expected 2\.\.8 scenes/);
});


