/**
 * Mungil Engine V7 — Hardened Runtime Core Primitives.
 * Incorporates Run 5/7 stability patterns:
 * - FixedStepClock: bounded delta, max substeps, explicit backlog drop on resume/stall, visibility pause
 * - ResourceScope: idempotent DOM/listener/disposable registry preventing leaks across mounts
 * - FixedObjectPool: upfront zero-GC handle pool with duplicate-release & post-dispose guards
 * - sanitizeAssetPath & safeJsonStorage*: strict traversal/URI rejection & 1 MiB storage cap
 */

export interface FixedStepClockOptions {
  stepSec?: number;
  maxDeltaSec?: number;
  maxSubsteps?: number;
}

export class FixedStepClock {
  readonly stepSec: number;
  readonly maxDeltaSec: number;
  readonly maxSubsteps: number;
  private accumulatorSec = 0;
  private lastTimestampMs: number | null = null;
  private paused = false;
  droppedBacklogSec = 0;
  totalSubsteps = 0;

  constructor(options: FixedStepClockOptions = {}) {
    const rawStep = options.stepSec ?? 1 / 30;
    this.stepSec = Number.isFinite(rawStep) && rawStep > 0 ? Math.min(0.1, Math.max(0.004, rawStep)) : 1 / 30;
    const rawMaxDelta = options.maxDeltaSec ?? 0.1;
    this.maxDeltaSec = Number.isFinite(rawMaxDelta) && rawMaxDelta > 0 ? Math.min(0.25, Math.max(this.stepSec, rawMaxDelta)) : 0.1;
    const rawSub = options.maxSubsteps ?? 3;
    this.maxSubsteps = Number.isFinite(rawSub) && rawSub >= 1 ? Math.min(8, Math.floor(rawSub)) : 3;
  }

  pause(): void {
    this.paused = true;
    this.accumulatorSec = 0;
    this.lastTimestampMs = null;
  }

  resume(nowMs?: number): void {
    this.paused = false;
    this.accumulatorSec = 0;
    this.lastTimestampMs = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : null;
  }

  isPaused(): boolean {
    return this.paused;
  }

  reset(nowMs?: number): void {
    this.accumulatorSec = 0;
    this.droppedBacklogSec = 0;
    this.lastTimestampMs = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : null;
  }

  /**
   * Advances clock to `nowMs` (or explicit `explicitDeltaSec`) and runs `onStep(stepSec)`
   * up to `maxSubsteps` times. Any excess backlog beyond `maxSubsteps * stepSec` is dropped
   * cleanly so mobile devices (Itel A70) never enter a spiral of death after GC/resume.
   */
  tick(nowMs: number, onStep: (dtSec: number) => void, explicitDeltaSec?: number): {
    stepsRun: number;
    alpha: number;
    rawDeltaSec: number;
  } {
    if (this.paused) {
      this.lastTimestampMs = Number.isFinite(nowMs) ? nowMs : this.lastTimestampMs;
      return { stepsRun: 0, alpha: 0, rawDeltaSec: 0 };
    }

    let deltaSec = 0;
    if (typeof explicitDeltaSec === 'number') {
      deltaSec = Number.isFinite(explicitDeltaSec) ? Math.max(0, explicitDeltaSec) : 0;
    } else if (Number.isFinite(nowMs)) {
      if (this.lastTimestampMs === null) {
        this.lastTimestampMs = nowMs;
        deltaSec = this.stepSec;
      } else {
        deltaSec = Math.max(0, (nowMs - this.lastTimestampMs) / 1000);
        this.lastTimestampMs = nowMs;
      }
    }

    const clampedDelta = Math.min(this.maxDeltaSec, deltaSec);
    if (deltaSec > clampedDelta) {
      this.droppedBacklogSec += deltaSec - clampedDelta;
    }

    this.accumulatorSec += clampedDelta;
    let stepsRun = 0;
    while (this.accumulatorSec >= this.stepSec && stepsRun < this.maxSubsteps) {
      onStep(this.stepSec);
      this.accumulatorSec -= this.stepSec;
      stepsRun += 1;
      this.totalSubsteps += 1;
    }

    if (this.accumulatorSec >= this.stepSec) {
      this.droppedBacklogSec += this.accumulatorSec;
      this.accumulatorSec = 0;
    }

    return {
      stepsRun,
      alpha: this.accumulatorSec / this.stepSec,
      rawDeltaSec: clampedDelta,
    };
  }
}

export class ResourceScope {
  private readonly cleanups: Array<() => void> = [];
  private disposed = false;

  isDisposed(): boolean {
    return this.disposed;
  }

  add(cleanup: () => void): () => void {
    if (this.disposed) {
      try {
        cleanup();
      } catch {
        // ignore cleanup fault after disposal
      }
      return () => undefined;
    }
    this.cleanups.push(cleanup);
    let removed = false;
    return () => {
      if (removed) return;
      removed = true;
      const idx = this.cleanups.indexOf(cleanup);
      if (idx >= 0) {
        this.cleanups.splice(idx, 1);
      }
      try {
        cleanup();
      } catch {
        // isolate individual teardown errors
      }
    };
  }

  on<K extends keyof WindowEventMap>(
    target: EventTarget,
    type: K | string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions
  ): () => void {
    if (this.disposed) return () => undefined;
    target.addEventListener(type, listener, options);
    return this.add(() => {
      target.removeEventListener(type, listener, options);
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    while (this.cleanups.length > 0) {
      const fn = this.cleanups.pop();
      if (!fn) continue;
      try {
        fn();
      } catch {
        // continue disposing remaining resources
      }
    }
  }
}

export const MAX_OBJECT_POOL_CAPACITY = 4096;

export class FixedObjectPool<T extends object> {
  readonly capacity: number;
  private readonly items: T[];
  private readonly freeHandles: Int32Array;
  private readonly activeFlags: Uint8Array;
  private freeTop: number;
  private disposed = false;

  constructor(capacity: number, factory: (index: number) => T) {
    if (!Number.isInteger(capacity) || capacity <= 0 || capacity > MAX_OBJECT_POOL_CAPACITY) {
      throw new RangeError(`Pool capacity must be an integer between 1 and ${MAX_OBJECT_POOL_CAPACITY}`);
    }
    this.capacity = capacity;
    this.items = new Array<T>(capacity);
    this.freeHandles = new Int32Array(capacity);
    this.activeFlags = new Uint8Array(capacity);
    for (let i = 0; i < capacity; i++) {
      this.items[i] = factory(i);
      this.freeHandles[i] = capacity - 1 - i;
    }
    this.freeTop = capacity;
  }

  acquire(): { handle: number; item: T } | null {
    if (this.disposed || this.freeTop <= 0) return null;
    this.freeTop -= 1;
    const handle = this.freeHandles[this.freeTop];
    this.activeFlags[handle] = 1;
    return { handle, item: this.items[handle] };
  }

  get(handle: number): T | null {
    if (this.disposed || !Number.isInteger(handle) || handle < 0 || handle >= this.capacity) return null;
    if (this.activeFlags[handle] === 0) return null;
    return this.items[handle];
  }

  release(handle: number, onReset?: (item: T) => void): boolean {
    if (this.disposed || !Number.isInteger(handle) || handle < 0 || handle >= this.capacity) return false;
    if (this.activeFlags[handle] === 0) return false;
    this.activeFlags[handle] = 0;
    if (onReset) {
      onReset(this.items[handle]);
    }
    this.freeHandles[this.freeTop] = handle;
    this.freeTop += 1;
    return true;
  }

  activeCount(): number {
    return this.capacity - this.freeTop;
  }

  dispose(): void {
    this.disposed = true;
    this.activeFlags.fill(0);
    this.freeTop = 0;
  }
}

export const MAX_STORAGE_KEY_LEN = 128;
export const MAX_STORAGE_PAYLOAD_BYTES = 1024 * 1024; // 1 MiB cap

export function sanitizeAssetPath(rawPath: string): { valid: boolean; normalized: string; reason?: string } {
  if (typeof rawPath !== 'string') {
    return { valid: false, normalized: '', reason: 'Path must be a string' };
  }
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.length > 260) {
    return { valid: false, normalized: '', reason: 'Empty or oversized path' };
  }
  // Reject control characters, backslashes, Windows drive prefixes, URI schemes, leading slashes, and encoded traversal
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) {
    return { valid: false, normalized: '', reason: 'Control characters rejected' };
  }
  if (trimmed.includes('\\') || /^[a-zA-Z]:/.test(trimmed) || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return { valid: false, normalized: '', reason: 'Drive prefix, backslash, or URI scheme rejected' };
  }
  if (trimmed.startsWith('/')) {
    return { valid: false, normalized: '', reason: 'Absolute leading slash rejected' };
  }
  let decoded = trimmed;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    return { valid: false, normalized: '', reason: 'Malformed percent-encoding' };
  }
  if (decoded.includes('\\') || decoded.includes('..')) {
    return { valid: false, normalized: '', reason: 'Directory traversal rejected' };
  }
  const segments = decoded.split('/');
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..') {
      return { valid: false, normalized: '', reason: 'Invalid empty or dot segment' };
    }
  }
  return { valid: true, normalized: segments.join('/') };
}

export function safeJsonStorageWrite(key: string, value: unknown): { ok: boolean; bytes: number; reason?: string } {
  if (typeof key !== 'string' || !key || key.length > MAX_STORAGE_KEY_LEN) {
    return { ok: false, bytes: 0, reason: 'Invalid storage key length' };
  }
  let serialized = '';
  try {
    serialized = JSON.stringify(value);
  } catch {
    return { ok: false, bytes: 0, reason: 'Serialization failed' };
  }
  const bytes = new TextEncoder().encode(serialized).length;
  if (bytes > MAX_STORAGE_PAYLOAD_BYTES) {
    return { ok: false, bytes, reason: 'Payload exceeds 1 MiB storage budget' };
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, serialized);
    }
    return { ok: true, bytes };
  } catch {
    return { ok: false, bytes, reason: 'Storage unavailable or quota exceeded' };
  }
}

export function safeJsonStorageRead<T>(key: string): T | null {
  if (typeof key !== 'string' || !key || key.length > MAX_STORAGE_KEY_LEN) {
    return null;
  }
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    if (!raw || raw.length > MAX_STORAGE_PAYLOAD_BYTES) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}
