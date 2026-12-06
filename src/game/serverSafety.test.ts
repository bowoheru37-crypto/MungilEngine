import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import {
  boundedString,
  createInFlightGate,
  releaseOnResponseLifecycle,
  MAX_GENERATION_IN_FLIGHT,
  MAX_GUIDE_IN_FLIGHT,
  MAX_IMAGE_IN_FLIGHT,
  MAX_MCP_IN_FLIGHT,
  MAX_GENERATION_PROMPT_CHARS,
  MAX_GENERATION_STORE_ENTRIES,
  MAX_IMAGE_SESSION_ENTRIES,
  MAX_MCP_HTTP_BODY_BYTES,
  MAX_GENERATION_HTTP_BODY_BYTES,
  MAX_GUIDE_HTTP_BODY_BYTES,
  MAX_IMAGE_HTTP_BODY_BYTES,
  trimOldestEntriesBeforeInsert,
  validateGenerationPrompt,
  sanitizeGenerationContext,
  isImageForgeEditOperation,
  isValidImageTintHex,
  isValidImageEditAmount,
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


test('generation context accepts only known enum values and bounds free-text fields', () => {
  const sanitized = sanitizeGenerationContext({
    CameraPerspective: 'side_scrolling',
    ArtStyle: 'invalid-style',
    SkillMovement: 'dash_slash',
    BehavioralStyle: { unexpected: true },
    DimensionMode: '4D',
    DressStyle: 'D'.repeat(200),
    HairStyle: 123,
    ColorMood: 'warm',
    __proto__: { polluted: true },
  });
  assert.deepEqual(sanitized, {
    CameraPerspective: 'side_scrolling',
    SkillMovement: 'dash_slash',
    DressStyle: 'D'.repeat(128),
    ColorMood: 'warm',
  });
  assert.equal(sanitizeGenerationContext(null), undefined);
  assert.equal(sanitizeGenerationContext([]), undefined);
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


test('in-flight gate rejects excess work and recovers after release', async () => {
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

test('in-flight gate rejects invalid capacities', () => {
  assert.throws(() => createInFlightGate(0), RangeError);
  assert.throws(() => createInFlightGate(Number.POSITIVE_INFINITY), RangeError);
  assert.throws(() => createInFlightGate(1.2), RangeError);
});

test('endpoint concurrency budgets remain explicit and bounded', () => {
  assert.equal(MAX_GENERATION_IN_FLIGHT, 2);
  assert.equal(MAX_GUIDE_IN_FLIGHT, 4);
  assert.equal(MAX_IMAGE_IN_FLIGHT, 4);
  assert.equal(MAX_MCP_IN_FLIGHT, 8);
  for (const limit of [
    MAX_GENERATION_IN_FLIGHT,
    MAX_GUIDE_IN_FLIGHT,
    MAX_IMAGE_IN_FLIGHT,
    MAX_MCP_IN_FLIGHT,
  ]) {
    assert.ok(Number.isSafeInteger(limit) && limit > 0 && limit <= 8);
  }
});


test('image edit API validators reject unknown operations and malformed colors', () => {
  for (const op of ['__proto__', 'constructor', 'unknown', null, 1, {}]) {
    assert.equal(isImageForgeEditOperation(op), false);
  }
  for (const op of ['palette_swap', 'recolor_tint', 'outline_boost', 'pixelate_crisp', 'brightness_contrast', 'flip_x', 'invert']) {
    assert.equal(isImageForgeEditOperation(op), true);
  }
  for (const tint of ['#fff', 'fff', '#A1b2C3', 'a1B2c3']) {
    assert.equal(isValidImageTintHex(tint), true);
  }
  for (const tint of ['', '#12', '#1234', '#ggg', 'red', '#12345678', null, 123]) {
    assert.equal(isValidImageTintHex(tint), false);
  }
});

test('image edit intensity must be finite and within the documented range', () => {
  for (const amount of [0, 0.15, 0.34, 0.65, 1, 3]) {
    assert.equal(isValidImageEditAmount(amount), true);
  }
  for (const amount of [-0.01, 3.01, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, '0.5', null]) {
    assert.equal(isValidImageEditAmount(amount), false);
  }
});


test('response finish releases an in-flight slot exactly once', () => {
  const gate = createInFlightGate(1);
  const release = gate.tryAcquire();
  assert.ok(release);
  const response = new EventEmitter();
  releaseOnResponseLifecycle(response, release);
  assert.equal(gate.activeCount(), 1);
  response.emit('finish');
  assert.equal(gate.activeCount(), 0);
  response.emit('close');
  assert.equal(gate.activeCount(), 0);
  assert.ok(gate.tryAcquire());
});

test('premature response close releases an in-flight slot', () => {
  const gate = createInFlightGate(1);
  const release = gate.tryAcquire();
  assert.ok(release);
  const response = new EventEmitter();
  releaseOnResponseLifecycle(response, release);
  response.emit('close');
  assert.equal(gate.activeCount(), 0);
  assert.ok(gate.tryAcquire());
});

test('response lifecycle release remains safe when finish and close race', () => {
  const gate = createInFlightGate(1);
  const release = gate.tryAcquire();
  assert.ok(release);
  const response = new EventEmitter();
  releaseOnResponseLifecycle(response, release);
  response.emit('close');
  response.emit('finish');
  response.emit('close');
  assert.equal(gate.activeCount(), 0);
  const nextRelease = gate.tryAcquire();
  assert.ok(nextRelease);
  nextRelease();
  assert.equal(gate.activeCount(), 0);
});
