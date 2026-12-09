import assert from 'node:assert/strict';
import test from 'node:test';
import type { Request, Response } from 'express';
import { handleBase44Gateway, normalizeBase44BaseUrl } from './base44Gateway.ts';

type RequestOverrides = Partial<Pick<Request, 'path' | 'method' | 'query' | 'body'>>;

function makeResponse() {
  const captured: { status: number; headers: Record<string, string>; body?: unknown; ended: boolean } = {
    status: 200,
    headers: {},
    ended: false,
  };
  const response = {
    status(code: number) { captured.status = code; return this; },
    setHeader(name: string, value: string) { captured.headers[name.toLowerCase()] = value; return this; },
    json(body: unknown) { captured.body = body; return this; },
    end() { captured.ended = true; return this; },
  } as unknown as Response;
  return { captured, response };
}

async function invoke(overrides: RequestOverrides = {}) {
  const { captured, response } = makeResponse();
  const request = {
    path: '/projects',
    method: 'GET',
    query: {},
    ...overrides,
  } as unknown as Request;
  await handleBase44Gateway(request, response, (() => undefined) as never);
  return captured;
}

function setEnv(values: Record<string, string | undefined>) {
  const previous = new Map<string, string | undefined>();
  for (const [key, value] of Object.entries(values)) {
    previous.set(key, process.env[key]);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  return () => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
}

test('Base44 base URL defaults to the Qolbu Core API and rejects unsafe URLs', () => {
  assert.equal(normalizeBase44BaseUrl(undefined), 'https://qolbu-core-build.base44.app/api');
  assert.throws(() => normalizeBase44BaseUrl('http://qolbu-core-build.base44.app/api'));
  assert.throws(() => normalizeBase44BaseUrl('https://user:pass@qolbu-core-build.base44.app/api'));
  assert.throws(() => normalizeBase44BaseUrl('https://qolbu-core-build.base44.app/api?x=1'));
});

test('production Base44 URL is pinned to the canonical Qolbu Core host', () => {
  const restore = setEnv({ NODE_ENV: 'production' });
  try {
    assert.equal(
      normalizeBase44BaseUrl('https://qolbu-core-build.base44.app/api'),
      'https://qolbu-core-build.base44.app/api',
    );
    assert.throws(() => normalizeBase44BaseUrl('https://other.example/api'));
  } finally {
    restore();
  }
});

test('gateway fails closed when the upstream personal access token is absent', async () => {
  const restore = setEnv({
    NODE_ENV: 'test',
    BASE44_PERSONAL_ACCESS_TOKEN: undefined,
  });
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = (async () => { called = true; return new Response('{}'); }) as typeof fetch;
  try {
    const result = await invoke();
    assert.equal(result.status, 503);
    assert.deepEqual(result.body, { error: 'Base44 integration is not configured.' });
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
    restore();
  }
});

test('gateway rejects unknown routes, invalid project IDs, unsupported methods and invalid pagination', async () => {
  const restore = setEnv({
    NODE_ENV: 'test',
    BASE44_PERSONAL_ACCESS_TOKEN: 'test-upstream-token',
    BASE44_API_BASE_URL: 'https://qolbu-core-build.base44.app/api',
  });
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = (async () => { called = true; return new Response('{}'); }) as typeof fetch;
  try {
    assert.equal((await invoke({ path: '/users' })).status, 404);
    assert.equal((await invoke({ path: '/projects/bad id' })).status, 400);
    const method = await invoke({ method: 'PATCH', path: '/projects/example' });
    assert.equal(method.status, 405);
    assert.match(method.headers.allow ?? '', /GET/);
    assert.equal((await invoke({ query: { limit: '101' } })).status, 400);
    assert.equal((await invoke({ query: { q: '{invalid' } })).status, 400);
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
    restore();
  }
});

test('gateway sends bounded list requests to the fixed GameProject entity endpoint', async () => {
  const restore = setEnv({
    NODE_ENV: 'test',
    BASE44_PERSONAL_ACCESS_TOKEN: 'test-upstream-token',
    BASE44_API_BASE_URL: 'https://qolbu-core-build.base44.app/api',
  });
  const originalFetch = globalThis.fetch;
  let requestedUrl = '';
  let requestHeaders: HeadersInit | undefined;
  globalThis.fetch = (async (input, init) => {
    requestedUrl = String(input);
    requestHeaders = init?.headers;
    return new Response(JSON.stringify([{ id: 'project-1' }]), { status: 200 });
  }) as typeof fetch;
  try {
    const result = await invoke({ query: { limit: '25', skip: '5', sort_by: '-updated_date' } });
    assert.equal(result.status, 200);
    assert.deepEqual(result.body, [{ id: 'project-1' }]);
    const parsed = new URL(requestedUrl);
    assert.equal(parsed.origin, 'https://qolbu-core-build.base44.app');
    assert.equal(parsed.pathname, '/api/entities/GameProject');
    assert.equal(parsed.searchParams.get('limit'), '25');
    assert.equal(parsed.searchParams.get('skip'), '5');
    assert.equal(parsed.searchParams.get('sort_by'), '-updated_date');
    assert.equal(new Headers(requestHeaders).get('authorization'), 'Bearer test-upstream-token');
  } finally {
    globalThis.fetch = originalFetch;
    restore();
  }
});

test('gateway validates create and update payloads before calling upstream', async () => {
  const restore = setEnv({
    NODE_ENV: 'test',
    BASE44_PERSONAL_ACCESS_TOKEN: 'test-upstream-token',
    BASE44_API_BASE_URL: 'https://qolbu-core-build.base44.app/api',
  });
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => { calls += 1; return new Response('{}'); }) as typeof fetch;
  try {
    const invalid = await invoke({ method: 'POST', query: {}, body: { title: 'No idea' } });
    assert.equal(invalid.status, 400);
    const unknownField = await invoke({
      method: 'PUT',
      path: '/projects/project-1',
      query: {},
      body: { title: 'Valid title', is_admin: true },
    });
    assert.equal(unknownField.status, 400);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
    restore();
  }
});

test('gateway forwards allowlisted GameProject create, read, update and delete operations', async () => {
  const restore = setEnv({
    NODE_ENV: 'test',
    BASE44_PERSONAL_ACCESS_TOKEN: 'test-upstream-token',
    BASE44_API_BASE_URL: 'https://qolbu-core-build.base44.app/api',
  });
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method: string; body?: string }> = [];
  globalThis.fetch = (async (input, init) => {
    calls.push({
      url: String(input),
      method: init?.method ?? 'GET',
      body: typeof init?.body === 'string' ? init.body : undefined,
    });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }) as typeof fetch;
  try {
    const created = await invoke({
      method: 'POST',
      path: '/projects',
      body: { title: 'Lantern Fox', idea: 'A compact puzzle adventure', genre: 'puzzle' },
    });
    assert.equal(created.status, 200);

    const read = await invoke({ method: 'GET', path: '/projects/project-1' });
    assert.equal(read.status, 200);

    const updated = await invoke({
      method: 'PUT',
      path: '/projects/project-1',
      body: { title: 'Lantern Fox: Revised' },
    });
    assert.equal(updated.status, 200);

    const deleted = await invoke({ method: 'DELETE', path: '/projects/project-1' });
    assert.equal(deleted.status, 200);

    assert.deepEqual(calls.map((call) => call.method), ['POST', 'GET', 'PUT', 'DELETE']);
    assert.equal(new URL(calls[0]!.url).pathname, '/api/entities/GameProject');
    assert.equal(new URL(calls[1]!.url).pathname, '/api/entities/GameProject/project-1');
    assert.equal(new URL(calls[2]!.url).pathname, '/api/entities/GameProject/project-1');
    assert.equal(new URL(calls[3]!.url).pathname, '/api/entities/GameProject/project-1');
    assert.deepEqual(JSON.parse(calls[0]!.body ?? '{}'), {
      title: 'Lantern Fox',
      idea: 'A compact puzzle adventure',
      genre: 'puzzle',
    });
    assert.deepEqual(JSON.parse(calls[2]!.body ?? '{}'), { title: 'Lantern Fox: Revised' });
  } finally {
    globalThis.fetch = originalFetch;
    restore();
  }
});

test('gateway maps upstream failures and oversized responses to bounded errors', async () => {
  const restore = setEnv({
    NODE_ENV: 'test',
    BASE44_PERSONAL_ACCESS_TOKEN: 'test-upstream-token',
    BASE44_API_BASE_URL: 'https://qolbu-core-build.base44.app/api',
  });
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () => new Response('unauthorized', { status: 401 })) as typeof fetch;
    const upstreamFailure = await invoke();
    assert.equal(upstreamFailure.status, 502);
    assert.deepEqual(upstreamFailure.body, { error: 'Base44 request failed.', upstreamStatus: 401 });

    globalThis.fetch = (async () => new Response('x'.repeat(1_048_577))) as typeof fetch;
    const oversized = await invoke();
    assert.equal(oversized.status, 502);
    assert.deepEqual(oversized.body, { error: 'Base44 unavailable.' });
  } finally {
    globalThis.fetch = originalFetch;
    restore();
  }
});

test('gateway returns 504 when the upstream request times out', async () => {
  const restore = setEnv({
    NODE_ENV: 'test',
    BASE44_PERSONAL_ACCESS_TOKEN: 'test-upstream-token',
    BASE44_API_BASE_URL: 'https://qolbu-core-build.base44.app/api',
  });
  const originalFetch = globalThis.fetch;
  const timeout = Object.assign(new Error('aborted'), { name: 'AbortError' });
  globalThis.fetch = (async () => { throw timeout; }) as typeof fetch;
  try {
    const result = await invoke();
    assert.equal(result.status, 504);
    assert.deepEqual(result.body, { error: 'Base44 request timed out.' });
  } finally {
    globalThis.fetch = originalFetch;
    restore();
  }
});
