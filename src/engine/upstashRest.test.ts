import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createUpstashRestRequest,
  isValidUpstashRestTokenFormat,
  isValidUpstashRestUrlFormat,
  resolveUpstashRestConnection,
} from './upstashRest.ts';

test('shared Upstash REST validators enforce the same URL and bearer-token contract for all consumers', () => {
  assert.equal(isValidUpstashRestUrlFormat('https://redis.example.com'), true);
  assert.equal(isValidUpstashRestUrlFormat('http://redis.example.com'), false);
  assert.equal(isValidUpstashRestUrlFormat('https://user:pass@redis.example.com'), false);
  assert.equal(isValidUpstashRestUrlFormat('https://redis.example.com?query=1'), false);

  assert.equal(isValidUpstashRestTokenFormat(' 0123456789abcdef0123456789abcdef '), true);
  assert.equal(isValidUpstashRestTokenFormat('0123456789abcdef with space'), false);
  assert.equal(isValidUpstashRestTokenFormat('0123456789abcdef\nInjected: true'), false);
  assert.equal(isValidUpstashRestTokenFormat('x'.repeat(513)), false);
  assert.equal(isValidUpstashRestTokenFormat('x'.repeat(512)), true);
});

test('shared Upstash REST connection normalizes HTTPS endpoint and bearer token once', () => {
  assert.deepEqual(
    resolveUpstashRestConnection({
      url: 'https://redis.example.com/',
      token: ' 0123456789abcdef0123456789abcdef ',
    }),
    {
      url: 'https://redis.example.com',
      token: '0123456789abcdef0123456789abcdef',
    },
  );
});

test('shared Upstash REST connection rejects malformed, insecure and credential-bearing endpoints', () => {
  for (const url of [
    'not a URL',
    'http://redis.example.com',
    'https://user:pass@redis.example.com',
    'https://redis.example.com?query=1',
    'https://redis.example.com#fragment',
  ]) {
    assert.throws(
      () => resolveUpstashRestConnection({ url, token: '0123456789abcdef' }),
      TypeError,
    );
  }
});

test('shared Upstash REST connection preserves domain-specific error labels for adapters', () => {
  assert.throws(
    () => resolveUpstashRestConnection({ url: 'http://redis.example.com', token: '0123456789abcdef' }, 'OAuth Redis REST'),
    /OAuth Redis REST URL must be HTTPS/,
  );
  assert.throws(
    () => resolveUpstashRestConnection({ url: 'https://redis.example.com', token: 'short' }, 'OAuth Redis REST'),
    /OAuth Redis REST token is invalid/,
  );
});

test('shared Upstash REST connection rejects weak or header-injecting bearer tokens', () => {
  for (const token of ['', 'short', '0123456789abcdef\nInjected: true', '0123456789abcdef with space', 'x'.repeat(513)]) {
    assert.throws(
      () => resolveUpstashRestConnection({ url: 'https://redis.example.com', token }),
      /token is invalid/,
    );
  }
});

test('shared Upstash REST request builder fixes the same POST, redirect and timeout policy', () => {
  const request = createUpstashRestRequest(['SET', 'key', 'value'], '0123456789abcdef', 1_000);
  assert.equal(request.method, 'POST');
  assert.deepEqual(request.headers, {
    Authorization: 'Bearer 0123456789abcdef',
    'Content-Type': 'application/json',
  });
  assert.equal(request.body, JSON.stringify(['SET', 'key', 'value']));
  assert.equal(createUpstashRestRequest('{"command":"PING"}', '0123456789abcdef', 1_000).body, '{"command":"PING"}');
  const serialized = '{ "command": "PING" }';
  assert.equal(createUpstashRestRequest(serialized, '0123456789abcdef', 1_000).body, serialized);
  assert.equal(request.redirect, 'error');
  assert.equal(request.cache, 'no-store');
  assert.ok(request.signal instanceof AbortSignal);
});
