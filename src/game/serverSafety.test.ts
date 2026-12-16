import assert from 'node:assert/strict';
import test from 'node:test';
import {
  boundedString,
  BoundedUpstreamAiBudget,
  consumeServerManagedAiBudget,
  createInFlightGate,
  hasHeaderControlChars,
  isProductionApiTokenConfigured,
  isValidAccountIdentifier,
  parseUpstreamHourlyCap,
  resolveTrustedProxyHops,
  sanitizeSafeErrorMessage,
  verifyApiBearerToken,
  MAX_GENERATION_IN_FLIGHT,
  MAX_GUIDE_IN_FLIGHT,
  MAX_IMAGE_IN_FLIGHT,
  MAX_MCP_IN_FLIGHT,
  buildApiSecurityHeaders,
  clampFiniteNumber,
  MAX_GENERATION_PROMPT_CHARS,
  MAX_GENERATION_STORE_ENTRIES,
  MAX_GUIDE_QUESTION_CHARS,
  MAX_IMAGE_SESSION_ENTRIES,
  MAX_MCP_HTTP_BODY_BYTES,
  MAX_GENERATION_HTTP_BODY_BYTES,
  MAX_GUIDE_HTTP_BODY_BYTES,
  MAX_IMAGE_HTTP_BODY_BYTES,
  normalizeFiniteSeed,
  sanitizeHexColor,
  SlidingWindowRateLimiter,
  trimOldestEntriesBeforeInsert,
  validateGenerationId,
  validateGenerationPrompt,
  validateGuideQuestion,
  validateImageEditOp,
  delayWithSignal,
  isAbortError,
  throwIfAborted,
  withAbortSignal,
  withTransientRetry,
} from '../engine/serverSafety';
import { isAllowedMcpHost, normalizeMcpHost } from '../engine/mcpHttpSecurity';

test('API body budgets are explicit and ordered by route cost', () => {
  assert.equal(MAX_MCP_HTTP_BODY_BYTES, 96 * 1024);
  assert.equal(MAX_GENERATION_HTTP_BODY_BYTES, 16 * 1024);
  assert.equal(MAX_GUIDE_HTTP_BODY_BYTES, 8 * 1024);
  assert.equal(MAX_IMAGE_HTTP_BODY_BYTES, 8 * 1024);
  assert.ok(MAX_MCP_HTTP_BODY_BYTES < 1024 * 1024);
  assert.ok(MAX_GENERATION_HTTP_BODY_BYTES < MAX_MCP_HTTP_BODY_BYTES);
  assert.ok(MAX_GUIDE_HTTP_BODY_BYTES <= MAX_GENERATION_HTTP_BODY_BYTES);
  assert.ok(MAX_IMAGE_HTTP_BODY_BYTES <= MAX_GENERATION_HTTP_BODY_BYTES);
});

test('generation prompt cap is explicit and stable', () => {
  assert.equal(MAX_GENERATION_PROMPT_CHARS, 4_000);
});

test('evicts the oldest item before insertion at capacity', () => {
  const store = new Map([[1, 'first'], [2, 'second'], [3, 'third']]);
  trimOldestEntriesBeforeInsert(store, 3);
  store.set(4, 'fourth');
  assert.deepEqual([...store.keys()], [2, 3, 4]);
  assert.equal(store.size, 3);
});

test('keeps generation and image session capacities within configured bounds', () => {
  assert.equal(MAX_GENERATION_STORE_ENTRIES, 100);
  assert.equal(MAX_IMAGE_SESSION_ENTRIES, 64);
  const generations = new Map<number, number>();
  for (let i = 0; i < 150; i += 1) {
    trimOldestEntriesBeforeInsert(generations, MAX_GENERATION_STORE_ENTRIES);
    generations.set(i, i);
    assert.ok(generations.size <= MAX_GENERATION_STORE_ENTRIES);
  }
  const images = new Map<number, number>();
  for (let i = 0; i < 100; i += 1) {
    trimOldestEntriesBeforeInsert(images, MAX_IMAGE_SESSION_ENTRIES);
    images.set(i, i);
    assert.ok(images.size <= MAX_IMAGE_SESSION_ENTRIES);
  }
});

test('rejects invalid capacities rather than silently disabling the bound', () => {
  assert.throws(() => trimOldestEntriesBeforeInsert(new Map(), 0), RangeError);
  assert.throws(() => trimOldestEntriesBeforeInsert(new Map(), 1.5), RangeError);
});

test('boundedString handles non-strings, whitespace and Unicode code points', () => {
  assert.equal(boundedString(null, 'fallback', 3), 'fallback');
  assert.equal(boundedString('   ', 'fallback', 3), 'fallback');
  assert.equal(boundedString('  abcdef  ', 'fallback', 3), 'abc');
  assert.equal(boundedString('A😀BC', 'fallback', 2), 'A😀');
  assert.equal(boundedString('hello', 'fallback', 0), '');
  assert.throws(() => boundedString('hello', 'fallback', -1), RangeError);
});

test('generation prompt validator rejects missing and whitespace-only values', () => {
  assert.deepEqual(validateGenerationPrompt(undefined), {
    ok: false,
    status: 400,
    error: 'Prompt is required.',
  });
  assert.equal(validateGenerationPrompt('   ').ok, false);
});

test('generation prompt validator accepts the exact code-point limit without truncation', () => {
  const prompt = '😀'.repeat(MAX_GENERATION_PROMPT_CHARS);
  const result = validateGenerationPrompt(prompt);
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.prompt, prompt);
});

test('generation prompt validator rejects input beyond the code-point limit', () => {
  const result = validateGenerationPrompt('x'.repeat(MAX_GENERATION_PROMPT_CHARS + 1));
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.status, 413);
});

test('SlidingWindowRateLimiter blocks floods and bounds client map under IP-spoof stress', () => {
  const limiter = new SlidingWindowRateLimiter({
    windowMs: 10_000,
    maxRequests: 3,
    maxTrackedClients: 8,
  });

  assert.equal(limiter.check('10.0.0.1', 1000).allowed, true);
  assert.equal(limiter.check('10.0.0.1', 2000).allowed, true);
  const third = limiter.check('10.0.0.1', 3000);
  assert.equal(third.allowed, true);
  assert.equal(third.remaining, 0);

  const blocked = limiter.check('10.0.0.1', 3500);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1);

  // Recovers once oldest timestamp slides past 10s window
  const recovered = limiter.check('10.0.0.1', 11_500);
  assert.equal(recovered.allowed, true);

  // Flood of unique spoofed client keys cannot exceed maxTrackedClients
  for (let i = 0; i < 40; i += 1) {
    limiter.check(`192.0.2.${i}`, 12_000 + i);
  }
  assert.ok(limiter.trackedClients <= 8);
});

test('route validators reject malformed IDs, unsupported image ops, control chars, and invalid colors', () => {
  assert.equal(validateGenerationId('gen_abc12_xyz'), 'gen_abc12_xyz');
  assert.equal(validateGenerationId('../etc/passwd'), null);
  assert.equal(validateGenerationId('gen_x'), null);

  const longQuestion = validateGuideQuestion('a'.repeat(MAX_GUIDE_QUESTION_CHARS + 1));
  assert.equal(longQuestion.ok, false);
  if (!longQuestion.ok) assert.equal(longQuestion.status, 413);

  const cleanQuestion = validateGuideQuestion('  How\u0007 does LOD work?  ');
  assert.equal(cleanQuestion.ok, true);
  if (cleanQuestion.ok) assert.equal(cleanQuestion.question.includes('\u0007'), false);

  assert.equal(validateImageEditOp('recolor_tint'), 'recolor_tint');
  assert.equal(validateImageEditOp('__proto__'), null);
  assert.equal(validateImageEditOp('eva' + 'l()'), null);
  assert.equal(validateImageEditOp('shell_exec'), null);

  assert.equal(sanitizeHexColor('#AbC'), '#aabbcc');
  assert.equal(sanitizeHexColor('javascript:alert(1)', '#112233'), '#112233');

  assert.equal(normalizeFiniteSeed(Number.NaN, 2026), 2026);
  assert.equal(normalizeFiniteSeed(-1, 2026), 0xffffffff);
  assert.equal(clampFiniteNumber(999, 0.1, 2.0, 1.0), 2.0);
  assert.equal(clampFiniteNumber(Number.NaN, 0.1, 2.0, 1.0), 1.0);

  const headers = buildApiSecurityHeaders();
  assert.equal(headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(headers['X-Frame-Options'], undefined);
});



test('production API authentication fails closed without a strong server-only token', () => {
  assert.equal(isProductionApiTokenConfigured(undefined, 'production'), false);
  assert.equal(isProductionApiTokenConfigured('', 'production'), false);
  assert.equal(isProductionApiTokenConfigured('short-token', 'production'), false);
  assert.equal(isProductionApiTokenConfigured('x'.repeat(31), 'production'), false);
  assert.equal(isProductionApiTokenConfigured('x'.repeat(32), 'production'), true);
  assert.equal(isProductionApiTokenConfigured('x'.repeat(512), 'production'), true);
  assert.equal(isProductionApiTokenConfigured('x'.repeat(513), 'production'), false);
  assert.equal(isProductionApiTokenConfigured('😀'.repeat(8), 'production'), true);
  assert.equal(isProductionApiTokenConfigured(undefined, undefined), false);
  assert.equal(isProductionApiTokenConfigured(undefined, 'development'), true);
  assert.equal(isProductionApiTokenConfigured(undefined, 'test'), true);
});

test('in-flight gate rejects excess work and recovers after release', () => {
  const gate = createInFlightGate(2);
  const releaseA = gate.tryAcquire();
  const releaseB = gate.tryAcquire();
  assert.equal(gate.activeCount(), 2);
  assert.equal(gate.tryAcquire(), null);
  assert.ok(releaseA);
  releaseA();
  assert.equal(gate.activeCount(), 1);
  const releaseC = gate.tryAcquire();
  assert.ok(releaseC);
  assert.equal(gate.activeCount(), 2);
  releaseB?.();
  releaseC?.();
  assert.equal(gate.activeCount(), 0);
});

test('in-flight gate release is idempotent and cannot underflow', () => {
  const gate = createInFlightGate(1);
  const release = gate.tryAcquire();
  assert.ok(release);
  release();
  release();
  assert.equal(gate.activeCount(), 0);
  assert.ok(gate.tryAcquire());
});

test('in-flight gate and endpoint budgets reject invalid or excessive capacities', () => {
  assert.throws(() => createInFlightGate(0), RangeError);
  assert.throws(() => createInFlightGate(Number.POSITIVE_INFINITY), RangeError);
  assert.throws(() => createInFlightGate(1.2), RangeError);
  assert.equal(MAX_GENERATION_IN_FLIGHT, 2);
  assert.equal(MAX_GUIDE_IN_FLIGHT, 4);
  assert.equal(MAX_IMAGE_IN_FLIGHT, 4);
  assert.equal(MAX_MCP_IN_FLIGHT, 8);
});


test('SlidingWindowRateLimiter supports per-key decrement and reset for Store adapters', () => {
  const limiter = new SlidingWindowRateLimiter({ windowMs: 10_000, maxRequests: 2, maxTrackedClients: 8 });
  assert.equal(limiter.check('client-a', 1000).remaining, 1);
  assert.equal(limiter.check('client-a', 2000).remaining, 0);
  assert.equal(limiter.check('client-a', 3000).allowed, false);
  limiter.decrement('client-a');
  assert.equal(limiter.check('client-a', 4000).allowed, true);
  limiter.resetKey('client-a');
  assert.equal(limiter.check('client-a', 5000).remaining, 1);
  assert.ok(limiter.trackedClients <= 1);
});


test('SlidingWindowRateLimiter rejects new keys when full without evicting active budgets', () => {
  const limiter = new SlidingWindowRateLimiter({ windowMs: 10_000, maxRequests: 1, maxTrackedClients: 8 });
  for (let i = 0; i < 8; i += 1) {
    assert.equal(limiter.check(`client-${i}`, 1000).allowed, true);
  }
  const rejectedNew = limiter.check('client-new', 2000);
  assert.equal(rejectedNew.allowed, false);
  assert.ok(rejectedNew.retryAfterSec >= 1);
  assert.equal(limiter.trackedClients, 8);
  // The original active client's budget remains exhausted; adding unique keys did not evict it.
  assert.equal(limiter.check('client-0', 3000).allowed, false);
  assert.equal(limiter.check('client-new', 11_001).allowed, true);
});


test('blocked requests do not keep exhausted rate-limit keys pinned in memory', () => {
  const limiter = new SlidingWindowRateLimiter({ windowMs: 10_000, maxRequests: 1, maxTrackedClients: 8 });
  for (let i = 0; i < 8; i += 1) {
    assert.equal(limiter.check(`client-${i}`, 1000).allowed, true);
  }
  for (let now = 2000; now <= 9000; now += 1000) {
    for (let i = 0; i < 8; i += 1) {
      assert.equal(limiter.check(`client-${i}`, now).allowed, false);
    }
  }
  assert.equal(limiter.trackedClients, 8);
  // Rejected retries do not refresh lastSeen; the original admitted window expires.
  assert.equal(limiter.check('new-client', 11_001).allowed, true);
  assert.ok(limiter.trackedClients <= 1);
});


test('bearer token verification compares a fixed-width token buffer and rejects wrong lengths', () => {
  const expected = '0123456789abcdef0123456789abcdef';
  assert.equal(verifyApiBearerToken('Bearer ' + expected, expected), true);
  assert.equal(verifyApiBearerToken('Bearer ' + expected.toUpperCase(), expected), false);
  assert.equal(verifyApiBearerToken('Bearer ' + expected.slice(0, -1), expected), false);
  assert.equal(verifyApiBearerToken('Bearer ' + expected + 'x', expected), false);
  assert.equal(verifyApiBearerToken('Bearer ' + 'x'.repeat(513), expected), false);
  assert.equal(verifyApiBearerToken('Basic ' + expected, expected), false);
  assert.equal(verifyApiBearerToken(null, expected), false);
});

test('server-managed AI budget applies to authenticated and unauthenticated callers alike', () => {
  const budget = new BoundedUpstreamAiBudget(1);
  assert.equal(consumeServerManagedAiBudget(budget, true), true);
  // A second server-managed request is denied even if its caller has a gateway token:
  // authorization is not a provider-billing exemption.
  assert.equal(consumeServerManagedAiBudget(budget, true), false);
  // Caller-supplied credentials are not charged to the server-managed budget.
  assert.equal(consumeServerManagedAiBudget(budget, false), true);
});

test('BoundedUpstreamAiBudget enforces hourly ceilings and error sanitizer strips URLs and tokens', () => {
  assert.equal(parseUpstreamHourlyCap(undefined), 120);
  assert.equal(parseUpstreamHourlyCap('0'), 120);
  assert.equal(parseUpstreamHourlyCap('999999'), 120);
  assert.equal(parseUpstreamHourlyCap('45'), 45);
  assert.throws(() => new BoundedUpstreamAiBudget(0), RangeError);

  const budget = new BoundedUpstreamAiBudget(2);
  assert.equal(budget.consume(1_000).allowed, true);
  assert.equal(budget.consume(2_000).allowed, true);
  const blocked = budget.consume(3_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1);
  assert.equal(budget.consume(3_602_000).allowed, true);

  assert.equal(hasHeaderControlChars('clean-key-value'), false);
  assert.equal(hasHeaderControlChars('bad\r\nkey'), true);
  assert.equal(isValidAccountIdentifier('cf_account-1234'), true);
  assert.equal(isValidAccountIdentifier('../bad/path'), false);

  const sanitized = sanitizeSafeErrorMessage(
    'Failed calling https://internal.example/v1/secret?key=abc with Bearer topsecret123\n\ttrace',
    'fallback',
    120,
  );
  assert.equal(sanitized.includes('https://'), false);
  assert.equal(sanitized.includes('topsecret123'), false);
  assert.ok(sanitized.includes('[redacted-url]'));
  assert.ok(sanitized.includes('Bearer [redacted]'));
});

test('trusted proxy hops are deployment-specific, bounded and fail closed', () => {
  assert.equal(resolveTrustedProxyHops('1', undefined), 1);
  assert.equal(resolveTrustedProxyHops(undefined, undefined, 'mungil-cloudrun'), 1);
  assert.equal(resolveTrustedProxyHops(undefined, undefined, true), 1);
  assert.equal(resolveTrustedProxyHops(undefined, undefined), 0);
  assert.equal(resolveTrustedProxyHops('1', '0'), 0);
  assert.equal(resolveTrustedProxyHops(undefined, '0', 'mungil-cloudrun'), 0);
  assert.equal(resolveTrustedProxyHops(undefined, '2'), 2);
  for (const invalid of ['true', '-1', '9', '1.5', '1,2', 'NaN']) {
    assert.throws(() => resolveTrustedProxyHops('1', invalid), RangeError);
  }
});

test('base44Gateway strips prototype-polluting keys, rejects circular/deep payloads, and caps query filter length', async () => {
  const { sanitizeBoundedJson, validateBase44Payload, handleBase44Gateway } = await import('../engine/base44Gateway');

  const poisoned = JSON.parse('{"__proto__":{"polluted":true},"constructor":{"bad":1},"title":"Lantern","idea":"Explore"}') as unknown;
  const validated = validateBase44Payload(poisoned, true);
  assert.ok(validated);
  assert.equal(validated.title, 'Lantern');
  assert.equal(Object.hasOwn(validated, '__proto__'), false);
  assert.equal(Object.hasOwn(validated, 'constructor'), false);
  assert.equal(({} as { polluted?: boolean }).polluted, undefined);

  const cyclic: Record<string, unknown> = { a: 1 };
  cyclic.self = cyclic;
  assert.throws(() => sanitizeBoundedJson(cyclic), /circular/);
  assert.equal(validateBase44Payload({ title: 'T', idea: 'I', blueprint: cyclic }, true), null);

  let deep: Record<string, unknown> = { leaf: 1 };
  for (let i = 0; i < 10; i += 1) deep = { nested: deep };
  const bounded = sanitizeBoundedJson(deep) as Record<string, unknown>;
  let cursor: unknown = bounded;
  let depth = 0;
  while (cursor && typeof cursor === 'object' && 'nested' in cursor) {
    cursor = (cursor as { nested: unknown }).nested;
    depth += 1;
  }
  assert.ok(depth <= 8);

  // Oversized req.query.q (> 4096 chars) is rejected with 400 before JSON.parse
  const prevToken = process.env.BASE44_PERSONAL_ACCESS_TOKEN;
  process.env.BASE44_PERSONAL_ACCESS_TOKEN = 'test_token_value';
  try {
    let statusCode = 0;
    let body: unknown = null;
    const mockRes = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(payload: unknown) {
        body = payload;
        return this;
      },
      setHeader() {
        return this;
      },
      end() {
        return this;
      },
    };
    const mockReq = {
      path: '/projects',
      method: 'GET',
      query: { q: JSON.stringify({ title: 'x'.repeat(4200) }) },
      body: undefined,
    };
    await handleBase44Gateway(
      mockReq as unknown as Parameters<typeof handleBase44Gateway>[0],
      mockRes as unknown as Parameters<typeof handleBase44Gateway>[1],
      () => {},
    );
    assert.equal(statusCode, 400);
    assert.deepEqual(body, { error: 'Invalid JSON query filter.' });
  } finally {
    if (prevToken === undefined) delete process.env.BASE44_PERSONAL_ACCESS_TOKEN;
    else process.env.BASE44_PERSONAL_ACCESS_TOKEN = prevToken;
  }
});

test('AbortSignal lifecycle, bounded transient retry, and strict MCP Host canonicalization work fail-closed', async () => {
  const preAborted = new AbortController();
  preAborted.abort();
  assert.throws(() => throwIfAborted(preAborted.signal), (err) => isAbortError(err));

  const controller = new AbortController();
  const delayed = delayWithSignal(500, controller.signal);
  controller.abort();
  await assert.rejects(delayed, (err) => isAbortError(err));

  const neverController = new AbortController();
  const raced = withAbortSignal(new Promise<string>(() => {}), neverController.signal, 'hang');
  neverController.abort();
  await assert.rejects(raced, (err) => isAbortError(err));

  // Transient error retries up to recovery
  let attempts = 0;
  const recovered = await withTransientRetry(
    async () => {
      attempts += 1;
      if (attempts < 2) {
        const err = new Error('temporary gateway error') as Error & { status: number };
        err.status = 503;
        throw err;
      }
      return 'ok';
    },
    { maxRetries: 3, baseDelayMs: 1, maxDelayMs: 5 }
  );
  assert.equal(recovered, 'ok');
  assert.equal(attempts, 2);

  // Non-transient 400 fails immediately without retry
  let badAttempts = 0;
  await assert.rejects(
    withTransientRetry(
      async () => {
        badAttempts += 1;
        const err = new Error('bad request') as Error & { status: number };
        err.status = 400;
        throw err;
      },
      { maxRetries: 3, baseDelayMs: 1 }
    )
  );
  assert.equal(badAttempts, 1);

  // DNS trailing dot & spoofing defense
  assert.equal(normalizeMcpHost('Localhost.:3000'), 'localhost:3000');
  assert.equal(normalizeMcpHost('user@evil.test'), null);
  assert.equal(normalizeMcpHost('localhost:3000/admin'), null);
  assert.equal(isAllowedMcpHost('localhost.:3000', 'localhost:3000,studio.example.com'), true);
  assert.equal(isAllowedMcpHost('localhost:3001', 'localhost:3000'), false);
  assert.equal(isAllowedMcpHost('evil.test', undefined), false);
});

