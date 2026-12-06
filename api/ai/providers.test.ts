import assert from 'node:assert/strict';
import test from 'node:test';
import type { IncomingMessage, ServerResponse } from 'node:http';
import handler from './providers';

function invoke(ip: string, authorization?: string) {
  const headers = new Map<string, string>();
  let body = '';
  const req = {
    method: 'GET',
    headers: authorization ? { authorization } : {},
    socket: { remoteAddress: ip },
    query: {},
  } as unknown as IncomingMessage & { method?: string; query?: Record<string, unknown> };
  const res = {
    statusCode: 0,
    setHeader(name: string, value: string) { headers.set(name.toLowerCase(), value); },
    end(value?: string) { body = value ?? ''; },
  } as unknown as ServerResponse;
  handler(req, res);
  return { statusCode: res.statusCode, headers, body: JSON.parse(body) as Record<string, unknown> };
}

test('provider registry endpoint fails closed when production token is missing', () => {
  const previousEnv = process.env.NODE_ENV;
  const previousToken = process.env.MUNGIL_API_TOKEN;
  process.env.NODE_ENV = 'production';
  delete process.env.MUNGIL_API_TOKEN;
  try {
    const result = invoke('198.51.100.11');
    assert.equal(result.statusCode, 503);
    assert.deepEqual(result.body, { error: 'API authentication is not configured.' });
  } finally {
    if (previousEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnv;
    if (previousToken === undefined) delete process.env.MUNGIL_API_TOKEN;
    else process.env.MUNGIL_API_TOKEN = previousToken;
  }
});

test('provider registry endpoint rate limits an authenticated socket peer without returning credentials', () => {
  const previousEnv = process.env.NODE_ENV;
  const previousToken = process.env.MUNGIL_API_TOKEN;
  const secret = 'server-token-' + 'x'.repeat(32);
  process.env.NODE_ENV = 'production';
  process.env.MUNGIL_API_TOKEN = secret;
  try {
    const ip = '198.51.100.212';
    for (let i = 0; i < 60; i += 1) {
      const result = invoke(ip, 'Bearer ' + secret);
      assert.equal(result.statusCode, 200);
      assert.equal(result.body.ok, true);
      assert.equal(JSON.stringify(result.body).includes(secret), false);
      assert.ok(result.headers.has('x-ratelimit-limit'));
    }
    const blocked = invoke(ip, 'Bearer ' + secret);
    assert.equal(blocked.statusCode, 429);
    assert.ok(Number(blocked.body.retryAfterSec) >= 1);
    assert.ok(blocked.headers.has('retry-after'));
  } finally {
    if (previousEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnv;
    if (previousToken === undefined) delete process.env.MUNGIL_API_TOKEN;
    else process.env.MUNGIL_API_TOKEN = previousToken;
  }
});
