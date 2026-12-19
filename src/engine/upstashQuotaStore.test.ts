import assert from 'node:assert/strict';
import test from 'node:test';
import { UpstashQuotaStore } from './upstashQuotaStore';

const originalFetch = globalThis.fetch;

test('rejects non-HTTPS and credential-bearing Redis endpoints', () => {
  assert.throws(() => new UpstashQuotaStore({
    url: 'http://redis.example.com',
    token: '0123456789abcdef',
    windowMs: 60_000,
    maxRequests: 10,
  }), /HTTPS/);
  assert.throws(() => new UpstashQuotaStore({
    url: 'https://user:pass@redis.example.com',
    token: '0123456789abcdef',
    windowMs: 60_000,
    maxRequests: 10,
  }), /HTTPS/);
});

test('rejects incomplete and invalid store configuration', () => {
  assert.throws(() => new UpstashQuotaStore({
    url: 'https://redis.example.com',
    token: 'short',
    windowMs: 60_000,
    maxRequests: 10,
  }), /token is invalid/);
  assert.throws(() => new UpstashQuotaStore({
    url: 'https://redis.example.com',
    token: '0123456789abcdef',
    windowMs: 0,
    maxRequests: 10,
  }), /windowMs/);
});

test('uses an atomic Redis script and maps an allowed decision to express-rate-limit', async () => {
  let capturedBody = '';
  globalThis.fetch = (async (_input: URL | RequestInfo, init?: RequestInit) => {
    capturedBody = String(init?.body ?? '');
    return new Response(JSON.stringify({ result: [3, 60_000] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
  try {
    const store = new UpstashQuotaStore({
      url: 'https://redis.example.com',
      token: '0123456789abcdef',
      windowMs: 60_000,
      maxRequests: 10,
      prefix: 'test-rate',
    });
    const result = await store.increment('203.0.113.7');
    assert.equal(result.totalHits, 3);
    assert.ok(result.resetTime instanceof Date);
    const command = JSON.parse(capturedBody) as unknown[];
    assert.equal(command[0], 'EVAL');
    assert.equal(command[2], '1');
    assert.match(String(command[3]), /^test-rate:[a-f0-9]{64}$/);
    assert.match(String(command[1]), /redis\.call\('TIME'\)/);
    assert.match(String(command[1]), /ZREMRANGEBYSCORE/);
    assert.match(String(command[1]), /ZADD/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('maps a saturated shared budget to a denied decision', async () => {
  globalThis.fetch = (async () => new Response(JSON.stringify({
    result: [121, 25_000],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } })) as typeof fetch;
  try {
    const store = new UpstashQuotaStore({
      url: 'https://redis.example.com',
      token: '0123456789abcdef',
      windowMs: 60_000,
      maxRequests: 10,
    });
    const decision = await store.consumeBudget('global-hourly', 3_600_000, 120);
    assert.equal(decision.allowed, false);
    assert.equal(decision.remaining, 0);
    assert.ok(decision.retryAfterSec >= 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fails closed when Redis is unavailable or returns malformed data', async () => {
  globalThis.fetch = (async () => new Response('unavailable', { status: 503 })) as typeof fetch;
  try {
    const store = new UpstashQuotaStore({
      url: 'https://redis.example.com',
      token: '0123456789abcdef',
      windowMs: 60_000,
      maxRequests: 10,
    });
    await assert.rejects(store.increment('203.0.113.7'), /HTTP 503/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('rejects oversized Redis responses while streaming before JSON parsing', async () => {
  globalThis.fetch = (async () => new Response('x'.repeat(64 * 1024 + 1), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })) as typeof fetch;
  try {
    const store = new UpstashQuotaStore({
      url: 'https://redis.example.com',
      token: '0123456789abcdef',
      windowMs: 60_000,
      maxRequests: 10,
    });
    await assert.rejects(store.increment('203.0.113.7'), /64 KiB limit/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('rejects impossible quota counters and reset windows from Redis', async () => {
  const payloads = [
    { result: [0, 60_000] },
    { result: [12, 60_000] },
    { result: [3, -1] },
    { result: [3, 60_001] },
  ];
  try {
    for (const payload of payloads) {
      globalThis.fetch = (async () => new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch;
      const store = new UpstashQuotaStore({
        url: 'https://redis.example.com',
        token: '0123456789abcdef',
        windowMs: 60_000,
        maxRequests: 10,
      });
      await assert.rejects(store.increment('203.0.113.7'), /invalid quota values/);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('supports bounded shared JSON caching with hashed keys and safe fallback on errors', async () => {
  const sentCommands: unknown[][] = [];
  globalThis.fetch = (async (_input: URL | RequestInfo, init?: RequestInit) => {
    const cmd = JSON.parse(String(init?.body ?? '[]')) as unknown[];
    sentCommands.push(cmd);
    if (cmd[0] === 'SET') {
      return new Response(JSON.stringify({ result: 'OK' }), { status: 200 });
    }
    return new Response(JSON.stringify({ result: JSON.stringify({ cached: true }) }), { status: 200 });
  }) as typeof fetch;
  try {
    const store = new UpstashQuotaStore({
      url: 'https://redis.example.com',
      token: '0123456789abcdef',
      windowMs: 60_000,
      maxRequests: 10,
    });
    assert.equal(await store.setCachedJson('providers', 'catalog', { cached: true }, 999_999), true);
    assert.equal(sentCommands[0]?.[0], 'SET');
    assert.match(String(sentCommands[0]?.[1]), /^mungil:cache:providers:[a-f0-9]{64}$/);
    assert.equal(sentCommands[0]?.[4], '86400');

    const hit = await store.getCachedJson<{ cached: boolean }>('providers', 'catalog');
    assert.deepEqual(hit, { cached: true });

    // Oversized cache values are rejected without hitting Redis
    const before = sentCommands.length;
    assert.equal(await store.setCachedJson('providers', 'huge', { data: 'x'.repeat(70_000) }, 60), false);
    assert.equal(sentCommands.length, before);

    // Redis outage returns null safely for cache reads
    globalThis.fetch = (async () => new Response('down', { status: 503 })) as typeof fetch;
    assert.equal(await store.getCachedJson('providers', 'catalog'), null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
