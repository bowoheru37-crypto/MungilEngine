import test from 'node:test';
import assert from 'node:assert/strict';
import { generateStructuredPrompt } from './aiPromptRouter';

test('structured prompt router falls back after a provider rate limit', async () => {
  const calls: string[] = [];
  const fetchMock: typeof fetch = async (input) => {
    const url = String(input);
    calls.push(url);
    if (url.includes('api.groq.com')) return new Response('{}', { status: 429 });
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
    const url = String(input);
    calls.push(url);
    if (url.includes('api.groq.com')) return new Response(oversized, { status: 200 });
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
