import { splitMix32 } from './runtime/core.ts';

/**
 * Non-Repeating Creative Entropy Allocator (MungilEngine).
 *
 * Interactive studio clicks use CSPRNG + monotonic counter + high-res timing
 * plus a bounded per-scope history ring buffer so consecutive generations never
 * collapse to the same seed/salt ("itu-itu saja").
 *
 * Pure generator functions remain 100% deterministic whenever callers pass an
 * explicit `seed` or `variationSalt`.
 */

const MAX_SCOPE_HISTORY = 64;
const MAX_SCOPES = 32;

const scopeHistory = new Map<string, number[]>();
let monotonicSeq = 0;

function readRawEntropy32(): number {
  monotonicSeq = (monotonicSeq + 1) >>> 0;
  let hw = 0;
  if (globalThis.crypto?.getRandomValues) {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    hw = buf[0]! >>> 0;
  } else {
    hw = Math.floor(Math.random() * 0xffffffff) >>> 0;
  }
  const hiRes = typeof performance !== 'undefined'
    ? Math.floor(performance.now() * 1000) >>> 0
    : 0;
  const wall = (Date.now() >>> 0);
  const mixed = splitMix32(hw ^ Math.imul(monotonicSeq, 0x9e3779b1) ^ hiRes ^ (wall << 7));
  return mixed === 0 ? 0x5f3759df : mixed;
}

/**
 * Allocates a fresh non-zero 32-bit unsigned integer guaranteed not to match
 * the last 64 values returned for the same scope.
 */
export function allocateNonRepeatingEntropy(scope = 'global'): number {
  const key = (scope || 'global').slice(0, 32);
  let history = scopeHistory.get(key);
  if (!history) {
    if (scopeHistory.size >= MAX_SCOPES) {
      const oldest = scopeHistory.keys().next().value;
      if (oldest !== undefined) scopeHistory.delete(oldest);
    }
    history = [];
    scopeHistory.set(key, history);
  }

  const entropyBase = readRawEntropy32();
  let candidate = entropyBase;
  // Probe distinct SplitMix32 inputs until a non-zero value outside the
  // bounded history is found. The permutation prevents repeated probe values.
  for (let attempt = 0; candidate === 0 || history.includes(candidate); attempt += 1) {
    candidate = splitMix32(entropyBase + 0x7f4a7c15 + Math.imul(attempt, 97));
  }

  history.push(candidate);
  if (history.length > MAX_SCOPE_HISTORY) {
    history.shift();
  }
  return candidate >>> 0;
}

/**
 * Returns a fresh unique seed for non-deterministic creative runs.
 * An explicit uint32 seed is preserved exactly, including zero, for reproducible runs.
 * Invalid or out-of-range values fall back to a fresh non-repeating seed.
 */
export function resolveCreativeSeed(lockedSeed?: number, scope = 'seed'): number {
  if (
    lockedSeed !== undefined &&
    Number.isInteger(lockedSeed) &&
    lockedSeed >= 0 &&
    lockedSeed <= 0xffff_ffff
  ) {
    return lockedSeed >>> 0;
  }
  return allocateNonRepeatingEntropy(scope);
}
