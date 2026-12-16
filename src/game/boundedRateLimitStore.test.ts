import assert from 'node:assert/strict';
import test from 'node:test';
import { BoundedSlidingWindowRateLimitStore } from '../engine/boundedRateLimitStore';

test('bounded express rate-limit store enforces the configured client quota', () => {
  const store = new BoundedSlidingWindowRateLimitStore({
    windowMs: 10_000,
    maxRequests: 2,
    maxTrackedClients: 8,
  });

  assert.equal(store.increment('client-a').totalHits, 1);
  assert.equal(store.increment('client-a').totalHits, 2);
  assert.equal(store.increment('client-a').totalHits, 3);
  assert.equal(store.trackedClients, 1);
});

test('bounded express rate-limit store resets and decrements individual client keys', () => {
  const store = new BoundedSlidingWindowRateLimitStore({
    windowMs: 10_000,
    maxRequests: 2,
    maxTrackedClients: 8,
  });

  store.increment('client-a');
  store.increment('client-a');
  store.decrement('client-a');
  assert.equal(store.increment('client-a').totalHits, 2);
  store.resetKey('client-a');
  assert.equal(store.increment('client-a').totalHits, 1);
  assert.ok(store.increment('client-a').resetTime instanceof Date);
});

test('bounded express rate-limit store caps key allocations during unique-client floods', () => {
  const store = new BoundedSlidingWindowRateLimitStore({
    windowMs: 60_000,
    maxRequests: 120,
    maxTrackedClients: 8,
  });

  for (let i = 0; i < 64; i += 1) {
    store.increment(`192.0.2.${i}`);
  }
  assert.ok(store.trackedClients <= 8);
  store.resetAll();
  assert.equal(store.trackedClients, 0);
});
