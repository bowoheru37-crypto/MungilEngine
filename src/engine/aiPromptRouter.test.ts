import test from 'node:test';
import assert from 'node:assert/strict';
import { generateStructuredPrompt, generateStructuredPromptDetailed } from './aiPromptRouter';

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

test('router allows GEMINI_TEXT_MODEL=gemini-3.8-flash when MUNGIL_AI_FREE_ONLY is true', async () => {
  const calledUrls: string[] = [];
  const fetchMock: typeof fetch = async (input) => {
    calledUrls.push(String(input));
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: '{"gemini38":true}' }] } }],
    }), { status: 200 });
  };
  const result = await generateStructuredPrompt(
    { prompt: 'Build a compact island exploration game' },
    (text) => text.includes('"gemini38":true'),
    {
      GEMINI_API_KEY: 'gem-test-key',
      GEMINI_TEXT_MODEL: 'gemini-3.8-flash',
      MUNGIL_AI_FREE_ONLY: 'true',
    },
    fetchMock,
  );
  assert.equal(result?.provider, 'google-gemini');
  assert.equal(result?.model, 'gemini-3.8-flash');
  assert.match(calledUrls[0]!, /models\/gemini-3\.8-flash:generateContent/);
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

test('router supports Cerebras, Mistral, Hugging Face, GitHub Models, and markdown-wrapped JSON output', async () => {
  const seenUrls: string[] = [];
  const fetchMock: typeof fetch = async (input) => {
    seenUrls.push(String(input));
    return new Response(JSON.stringify({
      choices: [{ message: { content: '```json\n{"providerRouted":true,"scenes":["s1","s2"]}\n```' } }],
    }), { status: 200 });
  };

  for (const [provider, expectedHost, apiKey] of [
    ['cerebras', 'api.cerebras.ai', 'csk_test_1'],
    ['mistral', 'api.mistral.ai', 'mst_test_1'],
    ['huggingface', 'router.huggingface.co', 'hf_test_1'],
    ['github-models', 'models.github.ai', 'ghp_test_1'],
  ] as const) {
    const res = await generateStructuredPrompt(
      { prompt: 'Compact dungeon game' },
      (text) => {
        try {
          const parsed = JSON.parse(text) as { providerRouted?: boolean };
          return parsed.providerRouted === true;
        } catch {
          return false;
        }
      },
      {},
      fetchMock,
      { provider, apiKey },
    );
    assert.equal(res?.provider, provider);
    assert.match(seenUrls.at(-1) ?? '', new RegExp(expectedHost.replace('.', '\\.')));
    assert.equal(JSON.stringify(res).includes(apiKey), false);
  }
});

test('SSRF-safe Ollama resolver permits localhost/loopback locally and rejects metadata/private/plaintext-remote hosts', async () => {
  const { resolveSafeOllamaBaseUrl } = await import('./aiPromptRouter');
  assert.equal(resolveSafeOllamaBaseUrl('http://127.0.0.1:11434'), 'http://127.0.0.1:11434');
  assert.equal(resolveSafeOllamaBaseUrl('http://localhost:11434/'), 'http://localhost:11434');
  assert.equal(resolveSafeOllamaBaseUrl('http://169.254.169.254/latest'), null);
  assert.equal(resolveSafeOllamaBaseUrl('https://169.254.169.254/latest'), null);
  assert.equal(resolveSafeOllamaBaseUrl('http://10.0.0.8:11434'), null);
  assert.equal(resolveSafeOllamaBaseUrl('http://evil.example.com:11434'), null);
  assert.equal(resolveSafeOllamaBaseUrl('http://127.0.0.1:11434', '1'), null);
  assert.equal(resolveSafeOllamaBaseUrl('https://ollama.example.com:11434', '1'), 'https://ollama.example.com:11434');
});

test('SSRF-safe Ollama resolver rejects special-use IPv4, metadata aliases and IPv6 literals', async () => {
  const { resolveSafeOllamaBaseUrl } = await import('./aiPromptRouter');
  for (const host of [
    '100.64.0.1', '100.127.255.254', '192.0.0.9', '192.0.1.1', '192.0.2.10', '198.18.0.1',
    '192.31.196.5', '192.52.193.8', '192.175.48.9', '198.51.100.8', '203.0.113.9', '224.0.0.1', 'metadata.google.internal',
    'instance-data.ec2.internal', '[::ffff:127.0.0.1]', '[fd00::1]', '[fe80::1]',
  ]) assert.equal(resolveSafeOllamaBaseUrl(`https://${host}:11434`), null, host);
  assert.equal(resolveSafeOllamaBaseUrl('http://192.0.2.10:11434'), null);
  assert.equal(resolveSafeOllamaBaseUrl('https://ollama.example.com:11434', 'false'), 'https://ollama.example.com:11434');
  assert.equal(resolveSafeOllamaBaseUrl('http://127.0.0.1:11434', 'false'), 'http://127.0.0.1:11434');
  assert.equal(resolveSafeOllamaBaseUrl('http://127.0.0.1:11434', 'true'), null);
});

test('Ollama DNS pinning accepts only DNS answer sets made entirely of public IPv4 addresses', async () => {
  const { resolveSafeOllamaAddress } = await import('./aiPromptRouter');
  const publicOnly = async () => [
    { address: '8.8.8.8', family: 4 },
    { address: '1.1.1.1', family: 4 },
  ];
  assert.equal(await resolveSafeOllamaAddress('ollama.example.com', publicOnly), '8.8.8.8');

  for (const addresses of [
    [{ address: '10.0.0.8', family: 4 }],
    [{ address: '127.0.0.1', family: 4 }],
    [{ address: '169.254.169.254', family: 4 }],
    [{ address: '8.8.8.8', family: 4 }, { address: '192.168.1.10', family: 4 }],
    [{ address: '8.8.8.8', family: 4 }, { address: '::1', family: 6 }],
    [{ address: 'fd00::1', family: 6 }],
  ]) {
    assert.equal(
      await resolveSafeOllamaAddress('ollama.example.com', async () => addresses),
      null,
    );
  }
  assert.equal(
    await resolveSafeOllamaAddress('ollama.example.com', async () => { throw new Error('DNS unavailable'); }),
    null,
  );
  assert.equal(await resolveSafeOllamaAddress('metadata.google.internal', publicOnly), null);
});

test('router disables redirects for provider requests to prevent credential forwarding', async () => {
  let redirectMode = '';
  const fetchMock: typeof fetch = async (_input, init) => {
    redirectMode = String(init?.redirect ?? '');
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"redirectGuard":true}' } }] }), { status: 200 });
  };
  const result = await generateStructuredPrompt(
    { prompt: 'test' },
    (text) => text.includes('"redirectGuard":true'),
    { GROQ_API_KEY: 'groq-test' },
    fetchMock,
  );
  assert.equal(result?.provider, 'groq');
  assert.equal(redirectMode, 'error');
});

test('bounded transient retry honors Retry-After and detailed outcome reports non-secret telemetry', async () => {
  const { generateStructuredPromptDetailed } = await import('./aiPromptRouter');
  let calls = 0;
  const retryFetch: typeof fetch = async () => {
    calls += 1;
    if (calls === 1) {
      return new Response('{}', { status: 503, headers: { 'Retry-After': '0' } });
    }
    return new Response(JSON.stringify({
      choices: [{ message: { content: '{"retriedOnce":true}' } }],
    }), { status: 200 });
  };

  const okOutcome = await generateStructuredPromptDetailed(
    { prompt: 'Action survival' },
    (text) => text.includes('"retriedOnce":true'),
    { MISTRAL_API_KEY: 'mst_retry_secret' },
    retryFetch,
  );
  assert.equal(okOutcome.ok, true);
  assert.equal(calls, 2);

  const noCredOutcome = await generateStructuredPromptDetailed({ prompt: 'test' }, () => true, {});
  assert.deepEqual(noCredOutcome, {
    ok: false,
    attempts: [],
    errorCode: 'NO_ELIGIBLE_PROVIDER',
  });

  const failFetch: typeof fetch = async () => new Response('unauthorized', { status: 401 });
  const failOutcome = await generateStructuredPromptDetailed(
    { prompt: 'test' },
    () => true,
    { CEREBRAS_API_KEY: 'csk_secret_never_leak' },
    failFetch,
  );
  assert.equal(failOutcome.ok, false);
  if (!failOutcome.ok) {
    assert.equal(failOutcome.errorCode, 'ALL_PROVIDERS_FAILED');
    assert.equal(failOutcome.attempts.length, 1);
    assert.equal(failOutcome.attempts[0]?.provider, 'cerebras');
    assert.equal(failOutcome.attempts[0]?.outcome, 'auth_error');
    assert.equal(failOutcome.attempts[0]?.httpStatus, 401);
    assert.equal(JSON.stringify(failOutcome).includes('csk_secret_never_leak'), false);
  }
});

test('Ollama uses its server-side bearer token and configured model for the default endpoint', async () => {
  let seenAuth = '';
  let seenModel = '';
  let seenUrl = '';
  const fetchMock: typeof fetch = async (input, init) => {
    seenUrl = String(input);
    seenAuth = new Headers(init?.headers).get('authorization') ?? '';
    const body = JSON.parse(String(init?.body)) as { model?: string };
    seenModel = body.model ?? '';
    return new Response(JSON.stringify({
      choices: [{ message: { content: '{"ollamaServerConfig":true}' } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  const result = await generateStructuredPrompt(
    { prompt: 'Create a small offline puzzle game.' },
    (text) => text.includes('"ollamaServerConfig":true'),
    {
      OLLAMA_BASE_URL: 'http://127.0.0.1:11434',
      OLLAMA_API_KEY: 'ollama-server-test-token',
      OLLAMA_TEXT_MODEL: 'qwen2.5:7b',
      MUNGIL_AI_FREE_ONLY: 'true',
    },
    fetchMock,
  );

  assert.equal(result?.provider, 'ollama');
  assert.equal(seenUrl, 'http://127.0.0.1:11434/v1/chat/completions');
  assert.equal(seenAuth, 'Bearer ollama-server-test-token');
  assert.equal(seenModel, 'qwen2.5:7b');
  assert.equal(JSON.stringify(result).includes('ollama-server-test-token'), false);
});

test('router strips server OLLAMA_API_KEY on endpoint override and extracts uppercase JSON fences', async () => {
  let seenAuth = '';
  const fetchMock: typeof fetch = async (_input, init) => {
    const headers = new Headers(init?.headers);
    seenAuth = headers.get('authorization') ?? '';
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: 'Here is the package:\n```JSON\n{"fenceUpper":true}\n```' } }],
      }),
      { status: 200 },
    );
  };

  const res = await generateStructuredPrompt(
    { prompt: 'Lantern courier' },
    (text) => text.includes('"fenceUpper":true'),
    { OLLAMA_BASE_URL: 'https://server-ollama.example.com', OLLAMA_API_KEY: 'server_secret_ollama_token' },
    fetchMock,
    { provider: 'ollama', endpointUrl: 'http://127.0.0.1:11434' },
  );
  assert.equal(res?.provider, 'ollama');
  assert.equal(seenAuth, '');
});

test('OpenAI uses the official Chat Completions endpoint and server-side key', async () => {
  let calledUrl = '';
  let authorization = '';
  let requestedModel = '';
  const fetchMock: typeof fetch = async (input, init) => {
    calledUrl = String(input);
    authorization = new Headers(init?.headers).get('authorization') ?? '';
    const body = JSON.parse(String(init?.body)) as { model?: string; response_format?: { type?: string } };
    requestedModel = body.model ?? '';
    assert.equal(body.response_format?.type, 'json_object');
    return new Response(JSON.stringify({
      choices: [{ message: { content: '{"openai":true}' } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const result = await generateStructuredPrompt(
    { prompt: 'Create an original puzzle game.' },
    (text) => text.includes('"openai":true'),
    { OPENAI_API_KEY: 'server-openai-test-key', MUNGIL_AI_FREE_ONLY: 'false' },
    fetchMock,
  );
  assert.equal(calledUrl, 'https://api.openai.com/v1/chat/completions');
  assert.equal(authorization, 'Bearer server-openai-test-key');
  assert.equal(requestedModel, 'gpt-4.1-mini');
  assert.equal(result?.provider, 'openai');
  assert.equal(JSON.stringify(result).includes('server-openai-test-key'), false);
});

test('strict offline-only policy blocks every remote text provider even with explicit credentials and paid opt-out', async () => {
  let calls = 0;
  const fetchMock: typeof fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"shouldNotRun":true}' } }] }), { status: 200 });
  };
  const outcome = await generateStructuredPromptDetailed(
    { prompt: 'Create an offline game blueprint.' },
    () => true,
    {
      MUNGIL_AI_OFFLINE_ONLY: 'true',
      MUNGIL_AI_FREE_ONLY: 'false',
      OPENAI_API_KEY: 'paid-openai-test-key',
      GEMINI_API_KEY: 'gemini-test-key',
      OLLAMA_BASE_URL: 'http://127.0.0.1:11434',
    },
    fetchMock,
    { provider: 'openai', apiKey: 'session-openai-test-key' },
  );
  assert.equal(calls, 0);
  assert.deepEqual(outcome, {
    ok: false,
    attempts: [],
    errorCode: 'NO_ELIGIBLE_PROVIDER',
    freeOnlyApplied: false,
    skippedProviders: [{ provider: 'remote-text-router', reason: 'offline_only_policy' }],
  });
});

test('OpenAI is not silently used when free-only routing is enabled', async () => {
  let calls = 0;
  const fetchMock: typeof fetch = async () => {
    calls += 1;
    return new Response('{}', { status: 200 });
  };
  const result = await generateStructuredPrompt(
    { prompt: 'Create a game.' },
    () => true,
    { OPENAI_API_KEY: 'server-openai-test-key' },
    fetchMock,
  );
  assert.equal(result, null);
  assert.equal(calls, 0);
});

test('request-scoped OpenAI selection uses only the selected server credential', async () => {
  let calledUrl = '';
  let authorization = '';
  const fetchMock: typeof fetch = async (input, init) => {
    calledUrl = String(input);
    authorization = new Headers(init?.headers).get('authorization') ?? '';
    return new Response(JSON.stringify({
      choices: [{ message: { content: '{"selectedOpenAI":true}' } }],
    }), { status: 200 });
  };
  const result = await generateStructuredPrompt(
    { prompt: 'Generate a platform game.' },
    (text) => text.includes('"selectedOpenAI":true'),
    { OPENAI_API_KEY: 'server-openai-key', GEMINI_API_KEY: 'server-gemini-key', MUNGIL_AI_FREE_ONLY: 'false' },
    fetchMock,
    { provider: 'openai' },
  );
  assert.equal(calledUrl, 'https://api.openai.com/v1/chat/completions');
  assert.equal(authorization, 'Bearer server-openai-key');
  assert.equal(result?.provider, 'openai');
  assert.equal(JSON.stringify(result).includes('server-openai-key'), false);
});
