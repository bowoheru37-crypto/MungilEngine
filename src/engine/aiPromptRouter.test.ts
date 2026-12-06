import test from 'node:test';
import assert from 'node:assert/strict';
import { generateStructuredPrompt } from './aiPromptRouter';

test('structured prompt router falls back after a provider rate limit', async () => {
  const calls: string[] = [];
  const fetchMock: typeof fetch = async (input, init) => {
    const url = String(input);
    calls.push(url);
    if (url.includes('api.meta.ai')) return new Response('{}', { status: 429 });
    return new Response(JSON.stringify({
      choices: [{ message: { content: '{"valid":true}' } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const result = await generateStructuredPrompt(
    { prompt: 'test' },
    (text) => text.includes('"valid":true'),
    { MODEL_API_KEY: 'meta-test', GROQ_API_KEY: 'groq-test' },
    fetchMock,
  );
  assert.equal(result?.provider, 'groq');
  assert.equal(result?.model, 'openai/gpt-oss-120b');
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
