import assert from 'node:assert/strict';
import test from 'node:test';
import {
  boundedString,
  extractBearerToken,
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
  isProductionApiTokenConfigured,
  normalizeFiniteSeed,
  sanitizeHexColor,
  SlidingWindowRateLimiter,
  trimOldestEntriesBeforeInsert,
  validateGenerationId,
  validateGenerationPrompt,
  validateGuideQuestion,
  validateImageEditOp,
  verifyApiBearerToken,
} from '../engine/serverSafety';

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


test('production API authentication fails closed unless a strong token is configured', () => {
  assert.equal(isProductionApiTokenConfigured(undefined, 'production'), false);
  assert.equal(isProductionApiTokenConfigured('', 'production'), false);
  assert.equal(isProductionApiTokenConfigured('short-token', 'production'), false);
  assert.equal(isProductionApiTokenConfigured('x'.repeat(31), 'production'), false);
  assert.equal(isProductionApiTokenConfigured('x'.repeat(32), 'production'), true);
  assert.equal(isProductionApiTokenConfigured('x'.repeat(512), 'production'), true);
  assert.equal(isProductionApiTokenConfigured('x'.repeat(513), 'production'), false);
  assert.equal(isProductionApiTokenConfigured(undefined, 'development'), true);
  assert.equal(isProductionApiTokenConfigured(undefined, 'test'), true);
});

test('Bearer token parsing is byte-bounded and verification uses exact token bytes', () => {
  const token = 'a'.repeat(32);
  assert.equal(extractBearerToken('Bearer ' + token), token);
  assert.equal(extractBearerToken('Basic ' + token), null);
  assert.equal(extractBearerToken('Bearer ' + '😀'.repeat(129)), null);
  assert.equal(verifyApiBearerToken('Bearer ' + token, token), true);
  assert.equal(verifyApiBearerToken('Bearer ' + token, token + 'x'), false);
  assert.equal(verifyApiBearerToken('Bearer wrong', token), false);
  assert.equal(verifyApiBearerToken(undefined, undefined), true);
});
