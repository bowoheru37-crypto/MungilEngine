import type { ClientRateLimitInfo, Store } from 'express-rate-limit';
import { SlidingWindowRateLimiter } from './serverSafety.ts';

export interface BoundedSlidingWindowRateLimitStoreOptions {
  windowMs: number;
  maxRequests: number;
  maxTrackedClients?: number;
}

/**
 * express-rate-limit Store adapter backed by the engine's bounded sliding window.
 *
 * Keeps per-process client-key allocation capped and preserves exact route-specific
 * budgets. It is intentionally local: distributed production quotas belong at the
 * trusted edge/gateway, not in this process-local store.
 */
export class BoundedSlidingWindowRateLimitStore implements Store {
  readonly localKeys = true;
  private readonly limiter: SlidingWindowRateLimiter;

  constructor(options: BoundedSlidingWindowRateLimitStoreOptions) {
    this.limiter = new SlidingWindowRateLimiter(options);
  }

  get trackedClients(): number {
    return this.limiter.trackedClients;
  }

  increment(key: string): ClientRateLimitInfo {
    const result = this.limiter.check(key);
    // A denied hit is represented as max + 1 so express-rate-limit emits 429.
    const totalHits = result.allowed ? result.limit - result.remaining : result.limit + 1;
    return {
      totalHits,
      resetTime: new Date(Date.now() + result.resetAfterSec * 1000),
    };
  }

  decrement(key: string): void {
    this.limiter.decrement(key);
  }

  resetKey(key: string): void {
    this.limiter.resetKey(key);
  }

  resetAll(): void {
    this.limiter.clear();
  }

  shutdown(): void {
    this.limiter.clear();
  }
}
