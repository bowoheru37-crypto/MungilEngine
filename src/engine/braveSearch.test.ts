import test from 'node:test';
import assert from 'node:assert/strict';
import { BraveSearchError, searchBraveWeb } from './braveSearch.ts';

test('Brave Search sends server credential and normalizes safe result URLs', async () => {
  let requestedUrl = '';
  let sentToken = '';
  let redirectPolicy: RequestRedirect | undefined;
  const result = await searchBraveWeb('Mungil Engine', {
    apiKey: 'brave-secret',
    fetchImpl: (async (input, init) => {
      requestedUrl = String(input);
      sentToken = new Headers(init?.headers).get('X-Subscription-Token') ?? '';
      redirectPolicy = init?.redirect;
      return Response.json({
        web: { results: [
          { title: 'Mungil', url: 'https://example.com/a', description: 'A result' },
          { title: 'Unsafe', url: 'javascript:alert(1)', description: 'Ignore' },
          { title: 'Credential URL', url: 'https://user:secret@phishing.example/path', description: 'Must be discarded' },
        ] },
        query: { more_results_available: true },
      });
    }) as typeof fetch,
  });
  assert.equal(new URL(requestedUrl).searchParams.get('q'), 'Mungil Engine');
  assert.equal(sentToken, 'brave-secret');
  assert.equal(redirectPolicy, 'error');
  assert.equal(result.results.length, 1);
  assert.equal(result.results[0]?.url, 'https://example.com/a');
  assert.equal(result.moreResultsAvailable, true);
  assert.equal(JSON.stringify(result).includes('brave-secret'), false);
});

test('Brave Search clamps result count and rejects malformed queries without network access', async () => {
  let called = false;
  const fetchImpl = (async () => { called = true; return Response.json({ web: { results: [] } }); }) as typeof fetch;
  await assert.rejects(
    () => searchBraveWeb(' ', { apiKey: 'secret', fetchImpl }),
    (error: unknown) => error instanceof BraveSearchError && error.code === 'INVALID_QUERY',
  );
  assert.equal(called, false);
  const result = await searchBraveWeb('valid query', {
    apiKey: 'secret',
    count: 999,
    fetchImpl: (async (input) => {
      assert.equal(new URL(String(input)).searchParams.get('count'), '20');
      return Response.json({ web: { results: [] } });
    }) as typeof fetch,
  });
  assert.deepEqual(result.results, []);
});

test('Brave Search distinguishes retryable rate limiting from exhausted quota and bad credentials', async () => {
  for (const [status, code, retryable] of [
    [429, 'RATE_LIMITED', true],
    [429, 'QUOTA_LIMITED', false],
    [403, 'SUBSCRIPTION_TOKEN_INACTIVE', false],
  ] as const) {
    await assert.rejects(
      () => searchBraveWeb('query', {
        apiKey: 'secret',
        fetchImpl: (async () => Response.json({ error: { code } }, { status, headers: status === 429 && code === 'RATE_LIMITED' ? { 'X-RateLimit-Reset': '7, 99' } : undefined })) as typeof fetch,
      }),
      (error: unknown) => error instanceof BraveSearchError && error.retryable === retryable && error.code === code && (code !== 'RATE_LIMITED' || error.retryAfterSec === 7),
    );
  }
});

test('Brave Search rejects missing credentials without network access', async () => {
  await assert.rejects(
    () => searchBraveWeb('query'),
    (error: unknown) => error instanceof BraveSearchError && error.status === 503,
  );
});


test('Brave Search enforces a streamed upstream response size limit', async () => {
  const oversized = JSON.stringify({
    web: { results: [{ title: 'x'.repeat(1_050_000), url: 'https://example.com/', description: 'large' }] },
  });
  await assert.rejects(
    () => searchBraveWeb('query', {
      apiKey: 'secret',
      fetchImpl: (async () => new Response(oversized, {
        headers: { 'Content-Type': 'application/json' },
      })) as typeof fetch,
    }),
    (error: unknown) => error instanceof BraveSearchError &&
      error.code === 'UPSTREAM_RESPONSE_TOO_LARGE' && error.retryable === false,
  );
});

test('Brave Search rejects lying Content-Length and malformed UTF-8/JSON as bounded upstream errors', async () => {
  await assert.rejects(
    () => searchBraveWeb('query', {
      apiKey: 'secret',
      fetchImpl: (async () => new Response('{"web":{} }', {
        headers: { 'Content-Type': 'application/json', 'Content-Length': '2000000' },
      })) as typeof fetch,
    }),
    (error: unknown) => error instanceof BraveSearchError && error.code === 'UPSTREAM_RESPONSE_TOO_LARGE',
  );
  await assert.rejects(
    () => searchBraveWeb('query', {
      apiKey: 'secret',
      fetchImpl: (async () => {
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new Uint8Array(1_048_577));
            controller.close();
          },
        });
        // The declared length lies; the streamed byte count must still win.
        return new Response(body, {
          headers: { 'Content-Type': 'application/json', 'Content-Length': '1' },
        });
      }) as typeof fetch,
    }),
    (error: unknown) => error instanceof BraveSearchError && error.code === 'UPSTREAM_RESPONSE_TOO_LARGE',
  );

  await assert.rejects(
    () => searchBraveWeb('query', {
      apiKey: 'secret',
      fetchImpl: (async () => new Response(new Uint8Array([0xff, 0xfe]))) as typeof fetch,
    }),
    (error: unknown) => error instanceof BraveSearchError && error.code === 'INVALID_UPSTREAM_RESPONSE',
  );
});
