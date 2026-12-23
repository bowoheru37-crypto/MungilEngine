import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveUpstashRestConnection } from './upstashRest.ts';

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
  for (const token of ['', 'short', '0123456789abcdef\nInjected: true']) {
    assert.throws(
      () => resolveUpstashRestConnection({ url: 'https://redis.example.com', token }),
      /token is invalid/,
    );
  }
});
