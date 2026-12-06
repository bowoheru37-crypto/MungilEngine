import assert from 'node:assert/strict';
import test from 'node:test';
import type { IncomingMessage, ServerResponse } from 'node:http';
import handler from './health';

function invoke(method: string) {
  const headers = new Map<string, string>();
  let body = '';
  const res = {
    statusCode: 0,
    setHeader(name: string, value: string) { headers.set(name.toLowerCase(), value); },
    end(value?: string) { body = value ?? ''; },
  } as unknown as ServerResponse;
  handler({ method } as IncomingMessage & { method?: string }, res);
  return { statusCode: res.statusCode, headers, body: JSON.parse(body) as Record<string, unknown> };
}

test('public health reports liveness only and never reveals provider configuration', () => {
  const previousGemini = process.env.GEMINI_API_KEY;
  const previousMeta = process.env.MODEL_API_KEY;
  process.env.GEMINI_API_KEY = 'configured-secret-placeholder';
  process.env.MODEL_API_KEY = 'configured-secret-placeholder';
  try {
    const result = invoke('GET');
    assert.equal(result.statusCode, 200);
    assert.deepEqual(result.body, { ok: true, engine: 'Mungil Engine V7' });
    assert.equal('geminiConfigured' in result.body, false);
    assert.equal('metaModelApiConfigured' in result.body, false);
    assert.equal(result.headers.get('cache-control'), 'no-store');
    assert.equal(result.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(result.headers.get('referrer-policy'), 'no-referrer');
  } finally {
    if (previousGemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousGemini;
    if (previousMeta === undefined) delete process.env.MODEL_API_KEY;
    else process.env.MODEL_API_KEY = previousMeta;
  }
});

test('public health rejects unsupported methods', () => {
  const result = invoke('POST');
  assert.equal(result.statusCode, 405);
  assert.deepEqual(result.body, { error: 'Method Not Allowed' });
});
