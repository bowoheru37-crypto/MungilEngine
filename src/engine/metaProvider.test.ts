import assert from 'node:assert/strict';
import test from 'node:test';
import { callMetaMuse, getMetaApiKey } from './metaProvider';

test('Meta key resolution prefers the dedicated server-only variable and accepts aliases', () => {
  const previous = {
    preferred: process.env.META_MODEL_API_KEY,
    alias: process.env.META_API_KEY,
    legacy: process.env.MODEL_API_KEY,
  };
  process.env.META_MODEL_API_KEY = 'preferred-meta-key';
  process.env.META_API_KEY = 'alias-meta-key';
  process.env.MODEL_API_KEY = 'legacy-meta-key';
  assert.equal(getMetaApiKey(), 'preferred-meta-key');
  delete process.env.META_MODEL_API_KEY;
  assert.equal(getMetaApiKey(), 'alias-meta-key');
  delete process.env.META_API_KEY;
  assert.equal(getMetaApiKey(), 'legacy-meta-key');
  if (previous.preferred === undefined) delete process.env.META_MODEL_API_KEY; else process.env.META_MODEL_API_KEY = previous.preferred;
  if (previous.alias === undefined) delete process.env.META_API_KEY; else process.env.META_API_KEY = previous.alias;
  if (previous.legacy === undefined) delete process.env.MODEL_API_KEY; else process.env.MODEL_API_KEY = previous.legacy;
});

test('Meta provider sends bounded prompt to Muse Wonder and extracts a structured response', async () => {
  const previous = process.env.META_MODEL_API_KEY;
  process.env.META_MODEL_API_KEY = 'test-meta-key';
  let url = '';
  let authorization = '';
  let sentPrompt = '';
  const fakeFetch: typeof fetch = async (input, init) => {
    url = String(input);
    authorization = (init?.headers as Record<string, string>).Authorization;
    const body = JSON.parse(String(init?.body)) as { model: string; input: Array<{ content: Array<{ text: string }> }> };
    sentPrompt = body.input[0].content[0].text;
    return new Response(JSON.stringify({ output_text: '{"ok":true}' }), { status: 200 });
  };
  try {
    const result = await callMetaMuse('🚀'.repeat(900), { maxOutputChars: 64 }, fakeFetch);
    assert.equal(url, 'https://api.meta.ai/v1/responses');
    assert.equal(authorization, 'Bearer test-meta-key');
    assert.equal(Array.from(sentPrompt).length, 800);
    assert.equal(result?.model, 'muse-wonder-1.0');
    assert.equal(result?.text, '{"ok":true}');
  } finally {
    if (previous === undefined) delete process.env.META_MODEL_API_KEY; else process.env.META_MODEL_API_KEY = previous;
  }
});

test('Meta provider rejects oversized and malformed upstream responses', async () => {
  const previous = process.env.META_MODEL_API_KEY;
  process.env.META_MODEL_API_KEY = 'test-meta-key';
  const oversized: typeof fetch = async () => new Response('x'.repeat(256 * 1024 + 1), { status: 200 });
  const malformed: typeof fetch = async () => new Response('not-json', { status: 200 });
  try {
    assert.equal(await callMetaMuse('prompt', {}, oversized), null);
    assert.equal(await callMetaMuse('prompt', {}, malformed), null);
  } finally {
    if (previous === undefined) delete process.env.META_MODEL_API_KEY; else process.env.META_MODEL_API_KEY = previous;
  }
});
