import test from 'node:test';
import assert from 'node:assert/strict';
import { getAiProviderRegistry, getConfiguredProvidersForTask } from './aiProviderRegistry';
import { generateStructuredPrompt } from './aiPromptRouter';

test('NVIDIA NIM is registered without exposing credentials and routes to its free prototype model', async () => {
  const env = { NVIDIA_API_KEY: 'nvapi-test-secret' };
  const provider = getAiProviderRegistry(env).find((item) => item.id === 'nvidia-nim');
  assert.equal(provider?.configured, true);
  assert.equal(provider?.freeTier, 'conditional');
  assert.equal(JSON.stringify(provider).includes('nvapi-test-secret'), false);
  assert.deepEqual(getConfiguredProvidersForTask('coding', env).map((item) => item.id), ['nvidia-nim']);

  let requestUrl = '';
  let authorization = '';
  let body: Record<string, unknown> = {};
  const fetchMock: typeof fetch = async (input, init) => {
    requestUrl = String(input);
    authorization = (init?.headers as Record<string, string>).Authorization;
    body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"nvidia":true}' } }] }), { status: 200 });
  };
  const result = await generateStructuredPrompt(
    { prompt: 'Create a small platform game.' },
    (value) => value.includes('"nvidia":true'),
    env,
    fetchMock,
  );
  assert.equal(requestUrl, 'https://integrate.api.nvidia.com/v1/chat/completions');
  assert.equal(authorization, 'Bearer nvapi-test-secret');
  assert.equal(body.model, 'openai/gpt-oss-20b');
  assert.equal(result?.provider, 'nvidia-nim');
  assert.equal(JSON.stringify(result).includes('nvapi-test-secret'), false);
});

test('Cohere v2 chat adapter parses content blocks and keeps its API key server-side', async () => {
  const env = { COHERE_API_KEY: 'cohere-test-secret' };
  const provider = getAiProviderRegistry(env).find((item) => item.id === 'cohere');
  assert.equal(provider?.configured, true);
  assert.equal(JSON.stringify(provider).includes('cohere-test-secret'), false);
  assert.deepEqual(getConfiguredProvidersForTask('coding', env).map((item) => item.id), ['cohere']);

  let requestUrl = '';
  let authorization = '';
  let body: Record<string, unknown> = {};
  const fetchMock: typeof fetch = async (input, init) => {
    requestUrl = String(input);
    authorization = (init?.headers as Record<string, string>).Authorization;
    body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return new Response(JSON.stringify({
      message: { content: [{ type: 'text', text: '{"cohere":true}' }] },
    }), { status: 200 });
  };
  const result = await generateStructuredPrompt(
    { prompt: 'Create a compact puzzle game.' },
    (value) => value.includes('"cohere":true'),
    env,
    fetchMock,
  );
  assert.equal(requestUrl, 'https://api.cohere.com/v2/chat');
  assert.equal(authorization, 'Bearer cohere-test-secret');
  assert.equal(body.model, 'command-r7b-12-2024');
  assert.equal(result?.provider, 'cohere');
  assert.equal(JSON.stringify(result).includes('cohere-test-secret'), false);
});

test('NVIDIA NIM failure falls through to Cohere and then to other configured providers', async () => {
  const calls: string[] = [];
  const fetchMock: typeof fetch = async (input) => {
    const requestUrl = new URL(String(input));
    calls.push(requestUrl.hostname);
    if (requestUrl.hostname === 'integrate.api.nvidia.com') return new Response('{}', { status: 429 });
    return new Response(JSON.stringify({
      message: { content: [{ type: 'text', text: '{"fallback":"cohere"}' }] },
    }), { status: 200 });
  };
  const result = await generateStructuredPrompt(
    { prompt: 'Make a lightweight game.' },
    (value) => value.includes('"fallback":"cohere"'),
    { NVIDIA_API_KEY: 'nvapi-test', COHERE_API_KEY: 'cohere-test' },
    fetchMock,
  );
  assert.equal(result?.provider, 'cohere');
  assert.equal(calls.length, 2);
});

test('free-tier providers are classified as conditional rather than unlimited', () => {
  const registry = getAiProviderRegistry({
    NVIDIA_API_KEY: 'nvapi-test',
    COHERE_API_KEY: 'cohere-test',
  });
  assert.equal(registry.find((item) => item.id === 'nvidia-nim')?.freeTier, 'conditional');
  assert.equal(registry.find((item) => item.id === 'cohere')?.freeTier, 'conditional');
});

test('free-only mode excludes providers without a verified free model entitlement', async () => {
  let calls = 0;
  const result = await generateStructuredPrompt(
    { prompt: 'Create a game.' },
    () => true,
    { META_MODEL_API_KEY: 'meta-test-secret', MUNGIL_AI_FREE_ONLY: 'true' },
    async () => {
      calls += 1;
      return new Response(JSON.stringify({ output_text: '{"shouldNotRun":true}' }), { status: 200 });
    },
  );
  assert.equal(result, null);
  assert.equal(calls, 0);
});

test('free-only mode rejects unreviewed server-side model overrides', async () => {
  let calls = 0;
  const result = await generateStructuredPrompt(
    { prompt: 'Create a game.' },
    () => true,
    { NVIDIA_API_KEY: 'nvapi-test-secret', NVIDIA_TEXT_MODEL: 'some-paid-model' },
    async () => {
      calls += 1;
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"shouldNotRun":true}' } }] }), { status: 200 });
    },
  );
  assert.equal(result, null);
  assert.equal(calls, 0);
});
