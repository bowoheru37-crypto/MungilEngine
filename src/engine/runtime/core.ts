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
   * up to `maxSubsteps` (or an optional lower `maxSubstepsOverride`) times. Any excess backlog
   * beyond the substep cap is dropped cleanly so mobile devices (Itel A70) never enter a spiral of death.
   */
  tick(
    nowMs: number,
    onStep: (dtSec: number) => void,
    explicitDeltaSec?: number,
    maxSubstepsOverride?: number
  ): {
    stepsRun: number;
    alpha: number;
    rawDeltaSec: number;
  } {
    const substepCap =
      typeof maxSubstepsOverride === 'number' && Number.isFinite(maxSubstepsOverride)
        ? Math.max(0, Math.min(this.maxSubsteps, Math.floor(maxSubstepsOverride)))
        : this.maxSubsteps;

    if (this.paused || substepCap === 0) {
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
    while (this.accumulatorSec >= this.stepSec && stepsRun < substepCap) {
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

export const UNSAFE_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_JSON_SANITIZE_DEPTH = 16;

export function stripUnsafeKeysDeep<T>(value: T, depth = 0): T {
  if (depth > MAX_JSON_SANITIZE_DEPTH || value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripUnsafeKeysDeep(item, depth + 1)) as unknown as T;
  }
  const src = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(src)) {
    if (UNSAFE_JSON_KEYS.has(key)) continue;
    out[key] = stripUnsafeKeysDeep(src[key], depth + 1);
  }
  return out as T;
}

/** Extract a normalized extension from a slash-separated asset or archive path. */
export function getFileExtension(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

export function sanitizeAssetPath(rawPath: string): { valid: boolean; normalized: string; reason?: string } {
  if (typeof rawPath !== 'string') {
    return { valid: false, normalized: '', reason: 'Path must be a string' };
  }
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.length > 260) {
    return { valid: false, normalized: '', reason: 'Empty or oversized path' };
  }
  // Iterative decode catches double/triple percent-encoded traversal (%252e%252e)
  let decoded = trimmed;
  for (let pass = 0; pass < 3; pass++) {
    if (/[\u0000-\u001f\u007f]/.test(decoded)) {
      return { valid: false, normalized: '', reason: 'Control characters rejected' };
    }
    if (decoded.includes('\\') || /^[a-zA-Z]:/.test(decoded) || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(decoded)) {
      return { valid: false, normalized: '', reason: 'Drive prefix, backslash, or URI scheme rejected' };
    }
    if (decoded.startsWith('/')) {
      return { valid: false, normalized: '', reason: 'Absolute leading slash rejected' };
    }
    if (decoded.includes('..')) {
      return { valid: false, normalized: '', reason: 'Directory traversal rejected' };
    }
    let next: string;
    try {
      next = decodeURIComponent(decoded);
    } catch {
      return { valid: false, normalized: '', reason: 'Malformed percent-encoding' };
    }
    if (next === decoded) break;
    decoded = next;
  }
  if (/[\u0000-\u001f\u007f]/.test(decoded) || decoded.includes('\\') || decoded.includes('..') || decoded.startsWith('/')) {
    return { valid: false, normalized: '', reason: 'Directory traversal or unsafe character rejected' };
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
  if (typeof key !== 'string' || !key || key.length > MAX_STORAGE_KEY_LEN || /[\u0000-\u001f\u007f\\/]|\.\./.test(key)) {
    return { ok: false, bytes: 0, reason: 'Invalid storage key' };
  }
  let serialized = '';
  try {
    serialized = JSON.stringify(stripUnsafeKeysDeep(value));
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
  if (typeof key !== 'string' || !key || key.length > MAX_STORAGE_KEY_LEN || /[\u0000-\u001f\u007f\\/]|\.\./.test(key)) {
    return null;
  }
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    if (!raw || raw.length > MAX_STORAGE_PAYLOAD_BYTES) return null;
    return stripUnsafeKeysDeep(JSON.parse(raw) as T);
  } catch {
    return null;
  }
}

export interface FramePacingSnapshot {
  targetFps: number;
  targetFrameMs: number;
  samples: number;
  averageFrameMs: number | null;
  fps: number | null;
  p95FrameMs: number | null;
  longFrames: number;
  longFrameThresholdMs: number;
  capacity: number;
}

/**
 * Zero-GC Frame-Pacing Probe backed by a pre-allocated Float64Array ring buffer.
 */
export class FramePacingProbe {
  readonly capacity: number;
  readonly targetFps: number;
  readonly longFrameMs: number;
  readonly pauseResetMs: number;
  private readonly samples: Float64Array;
  private readonly sortScratch: Float64Array;
  private next = 0;
  private count = 0;
  private sum = 0;
  private longCount = 0;
  private lastMs: number | null = null;

  constructor(options: { capacity?: number; targetFps?: number; longFrameMs?: number; pauseResetMs?: number } = {}) {
    const cap = Math.floor(options.capacity ?? 120);
    const fps = options.targetFps ?? 30;
    const longMs = options.longFrameMs ?? 50;
    const pauseMs = options.pauseResetMs ?? 250;
    this.capacity = Math.max(8, Math.min(600, Number.isFinite(cap) ? cap : 120));
    this.targetFps = Math.max(1, Math.min(240, Number.isFinite(fps) ? fps : 30));
    this.longFrameMs = Math.max(1, Number.isFinite(longMs) ? longMs : 50);
    this.pauseResetMs = Math.max(this.longFrameMs, Number.isFinite(pauseMs) ? pauseMs : 250);
    this.samples = new Float64Array(this.capacity);
    this.sortScratch = new Float64Array(this.capacity);
  }

  push(timestampMs: number): boolean {
    if (!Number.isFinite(timestampMs)) return false;
    if (this.lastMs === null) {
      this.lastMs = timestampMs;
      return false;
    }
    const dt = timestampMs - this.lastMs;
    this.lastMs = timestampMs;
    if (!(dt > 0)) return false;
    if (dt > this.pauseResetMs) {
      this.clearSamples();
      this.lastMs = timestampMs;
      return false;
    }
    const old = this.count === this.capacity ? this.samples[this.next] : 0;
    if (this.count === this.capacity && old >= this.longFrameMs) {
      this.longCount -= 1;
    }
    this.samples[this.next] = dt;
    this.sum += dt - old;
    if (dt >= this.longFrameMs) {
      this.longCount += 1;
    }
    this.next = (this.next + 1) % this.capacity;
    if (this.count < this.capacity) {
      this.count += 1;
    }
    return true;
  }

  clearSamples(): void {
    this.samples.fill(0);
    this.next = 0;
    this.count = 0;
    this.sum = 0;
    this.longCount = 0;
  }

  reset(timestampMs?: number): void {
    this.clearSamples();
    this.lastMs = typeof timestampMs === 'number' && Number.isFinite(timestampMs) ? timestampMs : null;
  }

  averageMs(): number {
    return this.count > 0 ? this.sum / this.count : 0;
  }

  snapshot(): FramePacingSnapshot {
    if (this.count === 0) {
      return {
        targetFps: this.targetFps,
        targetFrameMs: 1000 / this.targetFps,
        samples: 0,
        averageFrameMs: null,
        fps: null,
        p95FrameMs: null,
        longFrames: 0,
        longFrameThresholdMs: this.longFrameMs,
        capacity: this.capacity,
      };
    }
    const avg = this.sum / this.count;
    const view = this.sortScratch.subarray(0, this.count);
    view.set(this.samples.subarray(0, this.count));
    view.sort();
    const p95Idx = Math.max(0, Math.ceil(this.count * 0.95) - 1);
    return {
      targetFps: this.targetFps,
      targetFrameMs: 1000 / this.targetFps,
      samples: this.count,
      averageFrameMs: avg,
      fps: avg > 0 ? 1000 / avg : null,
      p95FrameMs: view[p95Idx]!,
      longFrames: this.longCount,
      longFrameThresholdMs: this.longFrameMs,
      capacity: this.capacity,
    };
  }
}

export type QualityTier = 0 | 1 | 2;

/**
 * Hysteretic dynamic quality & resolution governor for Itel A70 thermal stability.
 * Tier 0 = 0.72x render scale, Tier 1 = 0.85x, Tier 2 = 1.0x.
 */
export class QualityGovernor {
  private readonly samples: Float32Array;
  private readonly downMs: number;
  private readonly upMs: number;
  private readonly allowUpgrade: boolean;
  private tier: QualityTier;
  private cursor = 0;
  private count = 0;
  private sum = 0;
  private slowWindows = 0;
  private fastWindows = 0;
  private sinceEval = 0;

  constructor(
    initialTier: QualityTier = 1,
    options: { sampleCount?: number; downMs?: number; upMs?: number; allowUpgrade?: boolean } = {}
  ) {
    const req = Number.isFinite(options.sampleCount) ? Math.floor(options.sampleCount!) : 45;
    const n = Math.max(12, Math.min(240, req));
    this.samples = new Float32Array(n);
    this.tier = initialTier === 0 ? 0 : initialTier === 2 ? 2 : 1;
    this.downMs = Number.isFinite(options.downMs) && options.downMs! > 0 ? options.downMs! : 26;
    this.upMs = Number.isFinite(options.upMs) && options.upMs! > 0 ? Math.min(options.upMs!, this.downMs) : 17;
    this.allowUpgrade = options.allowUpgrade !== false;
  }

  sample(frameWorkMs: number): QualityTier {
    if (!Number.isFinite(frameWorkMs) || frameWorkMs < 0 || frameWorkMs > 1000) {
      return this.tier;
    }
    if (this.count === this.samples.length) {
      this.sum -= this.samples[this.cursor];
    } else {
      this.count += 1;
    }
    this.samples[this.cursor] = frameWorkMs;
    this.sum += frameWorkMs;
    this.cursor = (this.cursor + 1) % this.samples.length;

    if (this.count < this.samples.length) return this.tier;
    this.sinceEval += 1;
    if (this.sinceEval < this.samples.length) return this.tier;
    this.sinceEval = 0;

    const avg = this.sum / this.count;
    if (avg > this.downMs) {
      this.slowWindows += 1;
      this.fastWindows = 0;
    } else if (avg < this.upMs) {
      this.fastWindows += 1;
      this.slowWindows = 0;
    } else {
      this.slowWindows = 0;
      this.fastWindows = 0;
    }

    if (this.slowWindows >= 2 && this.tier > 0) {
      this.tier = (this.tier - 1) as QualityTier;
      this.slowWindows = 0;
    } else if (this.allowUpgrade && this.fastWindows >= 4 && this.tier < 2) {
      this.tier = (this.tier + 1) as QualityTier;
      this.fastWindows = 0;
    }
    return this.tier;
  }

  get currentTier(): QualityTier {
    return this.tier;
  }

  get renderScale(): number {
    return this.tier === 0 ? 0.72 : this.tier === 1 ? 0.85 : 1.0;
  }

  get averageMs(): number {
    return this.count > 0 ? this.sum / this.count : 0;
  }
}

export interface PowerGovernorSnapshot {
  mode: 'active' | 'idle_throttled' | 'low_battery';
  targetFps: number;
  idleMs: number;
  batteryLevel: number;
  batteryCharging: boolean;
}

/**
 * Battery & User-Inactivity Power Governor for Itel A70 / Android 5+ devices.
 * Reduces render cadence to ~12 FPS during prolonged user inactivity or <20% unplugged battery,
 * and wakes instantaneously to active target FPS on any user input.
 */
export class IdlePowerGovernor {
  readonly activeFps: number;
  readonly idleFps: number;
  readonly idleThresholdMs: number;
  readonly lowBatteryThreshold: number;
  private lastInteractionMs: number;
  private lastRenderMs = 0;
  private batteryLevel = 1.0;
  private batteryCharging = true;

  constructor(options: {
    activeFps?: number;
    idleFps?: number;
    idleThresholdMs?: number;
    lowBatteryThreshold?: number;
    nowMs?: number;
  } = {}) {
    this.activeFps = Math.max(15, Math.min(120, options.activeFps ?? 30));
    this.idleFps = Math.max(4, Math.min(this.activeFps, options.idleFps ?? 12));
    this.idleThresholdMs = Math.max(1000, options.idleThresholdMs ?? 8000);
    this.lowBatteryThreshold = Math.max(0.05, Math.min(0.5, options.lowBatteryThreshold ?? 0.2));
    this.lastInteractionMs = options.nowMs ?? 0;
  }

  recordInteraction(nowMs: number): void {
    if (Number.isFinite(nowMs)) {
      this.lastInteractionMs = nowMs;
      this.lastRenderMs = 0;
    }
  }

  updateBattery(level: number, charging: boolean): void {
    if (Number.isFinite(level)) {
      this.batteryLevel = Math.max(0, Math.min(1, level));
    }
    this.batteryCharging = Boolean(charging);
  }

  evaluate(nowMs: number): PowerGovernorSnapshot {
    const idleMs = Math.max(0, nowMs - this.lastInteractionMs);
    const lowBattery = !this.batteryCharging && this.batteryLevel <= this.lowBatteryThreshold;
    const isIdle = idleMs >= this.idleThresholdMs;
    const mode: PowerGovernorSnapshot['mode'] = lowBattery
      ? 'low_battery'
      : isIdle
        ? 'idle_throttled'
        : 'active';
    const targetFps = mode === 'active' ? this.activeFps : this.idleFps;
    return {
      mode,
      targetFps,
      idleMs,
      batteryLevel: this.batteryLevel,
      batteryCharging: this.batteryCharging,
    };
  }

  shouldRenderFrame(nowMs: number): boolean {
    const snap = this.evaluate(nowMs);
    const minIntervalMs = 1000 / snap.targetFps;
    if (this.lastRenderMs === 0 || nowMs - this.lastRenderMs >= minIntervalMs - 0.5) {
      this.lastRenderMs = nowMs;
      return true;
    }
    return false;
  }
}

function parseHexPair(hex: string, offset: number): number {
  const hi = hex.charCodeAt(offset);
  const lo = hex.charCodeAt(offset + 1);
  const dHi = hi >= 48 && hi <= 57 ? hi - 48 : hi >= 65 && hi <= 70 ? hi - 55 : hi >= 97 && hi <= 102 ? hi - 87 : -1;
  const dLo = lo >= 48 && lo <= 57 ? lo - 48 : lo >= 65 && lo <= 70 ? lo - 55 : lo >= 97 && lo <= 102 ? lo - 87 : -1;
  return dHi >= 0 && dLo >= 0 ? (dHi << 4) | dLo : -1;
}

function parseHexNibble(code: number): number {
  const n = code >= 48 && code <= 57 ? code - 48 : code >= 65 && code <= 70 ? code - 55 : code >= 97 && code <= 102 ? code - 87 : -1;
  return n >= 0 ? (n << 4) | n : -1;
}

/** Format RGB channel values as a clamped six-digit CSS hex color. */
export function rgbToHex(r: number, g: number, b: number): string {
  return `#${clampByte(r).toString(16).padStart(2, '0')}${clampByte(g).toString(16).padStart(2, '0')}${clampByte(b).toString(16).padStart(2, '0')}`;
}

/** Rec. 709 relative luminance for RGB channels in matching units ([0..255] or [0..1]). */
export function rec709Luma(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function parseHexRgb(
  hex: string,
  fallback: readonly [number, number, number] = [255, 167, 38]
): [number, number, number] {
  const trimmed = hex.trim();
  const start = trimmed.startsWith('#') ? 1 : 0;
  const len = trimmed.length - start;
  if (len === 3) {
    const r = parseHexNibble(trimmed.charCodeAt(start));
    const g = parseHexNibble(trimmed.charCodeAt(start + 1));
    const b = parseHexNibble(trimmed.charCodeAt(start + 2));
    if (r >= 0 && g >= 0 && b >= 0) return [r, g, b];
  } else if (len >= 6) {
    const r = parseHexPair(trimmed, start);
    const g = parseHexPair(trimmed, start + 2);
    const b = parseHexPair(trimmed, start + 4);
    if (r >= 0 && g >= 0 && b >= 0) return [r, g, b];
  }
  return [fallback[0], fallback[1], fallback[2]];
}

export function parseHexRgba(
  hex: string,
  alpha = 255,
  fallback: readonly [number, number, number] = [255, 170, 34]
): [number, number, number, number] {
  const rgb = parseHexRgb(hex, fallback);
  return [rgb[0], rgb[1], rgb[2], alpha];
}

export function writeHexRgbNorm(
  hex: string,
  out: Float32Array,
  fallback: readonly [number, number, number] = [0.22, 0.74, 0.97]
): void {
  const trimmed = hex.trim();
  const start = trimmed.startsWith('#') ? 1 : 0;
  const len = trimmed.length - start;
  if (len === 3) {
    const r = parseHexNibble(trimmed.charCodeAt(start));
    const g = parseHexNibble(trimmed.charCodeAt(start + 1));
    const b = parseHexNibble(trimmed.charCodeAt(start + 2));
    if (r >= 0 && g >= 0 && b >= 0) {
      out[0] = r / 255;
      out[1] = g / 255;
      out[2] = b / 255;
      return;
    }
  } else if (len >= 6) {
    const r = parseHexPair(trimmed, start);
    const g = parseHexPair(trimmed, start + 2);
    const b = parseHexPair(trimmed, start + 4);
    if (r >= 0 && g >= 0 && b >= 0) {
      out[0] = r / 255;
      out[1] = g / 255;
      out[2] = b / 255;
      return;
    }
  }
  out[0] = fallback[0];
  out[1] = fallback[1];
  out[2] = fallback[2];
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Linear interpolation shared by procedural and runtime code paths. */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Cubic smoothstep with the runtime's historical 1e-6 minimum edge span. */
export function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp((value - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Normalize one signed input axis using a scalar dead-zone remap. */
export function normalizeAxisDeadZone(value: number, deadZone: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(deadZone) || deadZone < 0 || deadZone >= 1) return 0;
  const clamped = clamp(value, -1, 1);
  const magnitude = Math.abs(clamped);
  return magnitude <= deadZone ? 0 : Math.sign(clamped) * ((magnitude - deadZone) / (1 - deadZone));
}

export function clampByte(value: number): number {
  return value < 0 ? 0 : value > 255 ? 255 : value | 0;
}

export function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? value < min
      ? min
      : value > max
        ? max
        : value
    : fallback;
}

export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : fallback;
  return n < min ? min : n > max ? max : n;
}

/** Validate a shared printable ASCII secret without exposing or logging its value. */
export function isValidPrintableAsciiSecret(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const normalized = value.trim();
  return normalized.length >= 16 && normalized.length <= 512 && /^[!-~]+$/.test(normalized);
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function isStrictOwnDataRecord(value: unknown, enumerableOnly = false): value is Record<string, unknown> {
  if (!isPlainRecord(value)) return false;
  const descriptors = Object.getOwnPropertyDescriptors(value);
  return Reflect.ownKeys(value).every((key) => {
    if (typeof key !== 'string') return false;
    const descriptor = descriptors[key];
    return Boolean(descriptor && 'value' in descriptor && (!enumerableOnly || descriptor.enumerable));
  });
}

export function isInt32(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= -0x8000_0000 && (value as number) <= 0x7fff_ffff;
}

/** Read unsigned 16-bit values with explicit byte order. */
export function readU16LE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8);
}

export function readU16BE(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0);
}

/** Read an unsigned 32-bit little-endian value without signed overflow. */
export function readU32LE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] ?? 0) |
      ((bytes[offset + 1] ?? 0) << 8) |
      ((bytes[offset + 2] ?? 0) << 16) |
      ((bytes[offset + 3] ?? 0) << 24)) >>>
    0
  );
}

/** Read a bounded ASCII byte range. */
export function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  if (!Number.isInteger(offset) || !Number.isInteger(length) || offset < 0 || length < 0) return '';
  let result = '';
  const end = Math.min(bytes.length, offset + length);
  for (let index = offset; index < end; index += 1) result += String.fromCharCode(bytes[index]!);
  return result;
}

export function readU32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset]! << 24) |
      (bytes[offset + 1]! << 16) |
      (bytes[offset + 2]! << 8) |
      bytes[offset + 3]!) >>>
    0
  );
}

export function hasUniqueStrings(values: readonly string[]): boolean {
  return new Set(values).size === values.length;
}

export function uniqueItems<T>(items: readonly T[]): T[] {
  return [...new Set(items)];
}

export function isValidBase64(value: string): boolean {
  if (!value || value.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) return false;
  const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
  return value.length - padding > 0;
}

/** Decode base64 in Node and browser runtimes without duplicating conversion logic. */
export function base64ToUint8(base64: string): Uint8Array {
  // Buffer.from is intentionally permissive; enforce the same bounded alphabet/padding
  // contract in Node and browsers before selecting the runtime-specific decoder.
  if (base64 !== '' && !isValidBase64(base64)) {
    throw new TypeError('Invalid base64 input.');
  }
  if (typeof Buffer !== 'undefined') return Uint8Array.from(Buffer.from(base64, 'base64'));
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function uint8ToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function createAbortError(message = 'Operation aborted.'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

/** Encode UTF-8 text as base64 consistently in Node and older browser runtimes. */
export function utf8ToBase64(value: string): string {
  if (typeof Buffer !== 'undefined') return Buffer.from(value, 'utf8').toString('base64');
  return btoa(unescape(encodeURIComponent(value)));
}

export function truncateCodePoints(value: string, maxCodePoints: number): string {
  if (maxCodePoints <= 0) return '';
  // UTF-16 code units are never fewer than Unicode code points, making length check a safe O(1) fast path.
  if (value.length <= maxCodePoints) return value;
  const points: string[] = [];
  for (const point of value) {
    if (points.length >= maxCodePoints) break;
    points.push(point);
  }
  return points.join('');
}

export function countCodePoints(value: string): number {
  let count = 0;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < value.length) {
      const next = value.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) i += 1;
    }
    count += 1;
  }
  return count;
}

/** Bijective 32-bit SplitMix finalizer shared by deterministic generation pipelines. */
export function splitMix32(value: number): number {
  let z = ((value >>> 0) + 0x9e3779b9) >>> 0;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
  return (z ^ (z >>> 16)) >>> 0;
}

/**
 * Selects one index from a deterministic Fisher-Yates permutation for a cycle.
 * Callers supply cycle/step salts to preserve each creative axis' established sequence.
 */
export function selectCyclePermutationIndex(
  length: number,
  index: number,
  seed: number,
  axisSalt: number,
  cycleMultiplier: number,
  stepSalt: number,
): number {
  if (!Number.isInteger(length) || length < 1 || !Number.isFinite(index)) return -1;
  const normalizedIndex = Math.floor(index) >>> 0;
  const cycle = Math.floor(normalizedIndex / length);
  const position = normalizedIndex % length;
  const permutation = new Array<number>(length);
  for (let i = 0; i < length; i += 1) permutation[i] = i;
  let state = splitMix32(((seed >>> 0) ^ (axisSalt >>> 0)) + Math.imul(cycle + 1, cycleMultiplier));
  for (let i = length - 1; i > 0; i -= 1) {
    state = splitMix32(state + i + stepSalt);
    const j = state % (i + 1);
    const temp = permutation[i]!;
    permutation[i] = permutation[j]!;
    permutation[j] = temp;
  }
  return permutation[position] ?? -1;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function fnv1a32Text(text: string, seed = 2166136261): number {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function fnv1a32Bytes(
  bytes: Uint8Array,
  byteOffset = 0,
  byteLength = bytes.length - byteOffset
): number {
  let hash = 0x811c9dc5;
  const start = Math.max(0, byteOffset);
  const end = Math.min(bytes.length, start + Math.max(0, byteLength));
  for (let i = start; i < end; i += 1) {
    hash ^= bytes[i]!;
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function fnv1a32BytesHex(bytes: Uint8Array): string {
  return fnv1a32Bytes(bytes).toString(16).padStart(8, '0');
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface BoundedReadOptions {
  checkContentLength?: boolean;
  onExceedError?: () => Error;
  emptyIfNoBody?: boolean;
  fatalUtf8?: boolean;
}

export async function readBoundedResponseBytes(
  response: Response,
  maxBytes: number,
  options?: BoundedReadOptions
): Promise<Uint8Array | null> {
  if (options?.checkContentLength) {
    const rawLen = response.headers.get('content-length');
    const declared = rawLen !== null && /^\d+$/.test(rawLen.trim()) ? Number(rawLen.trim()) : NaN;
    if (Number.isFinite(declared) && declared > maxBytes) {
      await response.body?.cancel('response size limit exceeded').catch(() => undefined);
      if (options.onExceedError) throw options.onExceedError();
      return null;
    }
  }
  if (!response.body) {
    if (options?.emptyIfNoBody) return new Uint8Array(0);
    const ab = await response.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      if (options?.onExceedError) throw options.onExceedError();
      return null;
    }
    return new Uint8Array(ab);
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel('response size limit exceeded').catch(() => undefined);
        if (options?.onExceedError) throw options.onExceedError();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export async function readBoundedResponseText(
  response: Response,
  maxBytes: number,
  options?: BoundedReadOptions
): Promise<string | null> {
  if (!response.body) {
    if (options?.checkContentLength) {
      const rawLen = response.headers.get('content-length');
      const declared = rawLen !== null && /^\d+$/.test(rawLen.trim()) ? Number(rawLen.trim()) : NaN;
      if (Number.isFinite(declared) && declared > maxBytes) {
        if (options.onExceedError) throw options.onExceedError();
        return null;
      }
    }
    if (options?.emptyIfNoBody) return '';
    const text = await response.text();
    const byteLength = typeof Buffer !== 'undefined'
      ? Buffer.byteLength(text, 'utf8')
      : new TextEncoder().encode(text).byteLength;
    if (byteLength > maxBytes) {
      if (options?.onExceedError) throw options.onExceedError();
      return null;
    }
    return text;
  }
  const bytes = await readBoundedResponseBytes(response, maxBytes, options);
  if (!bytes) return null;
  return new TextDecoder('utf-8', options?.fatalUtf8 ? { fatal: true } : undefined).decode(bytes);
}

/** Determine whether a hostname refers to loopback or a non-public RFC1918/ULA/link-local address. */
export function isLocalOrPrivateHostname(hostname: string, includeLinkLocalAndTrailingDot = true): boolean {
  let host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (includeLinkLocalAndTrailingDot) host = host.replace(/\.$/, '');
  if (host === 'localhost' || host === '::1' || host.endsWith('.localhost')) return true;
  if (host.includes(':') && (host.startsWith('fc') || host.startsWith('fd') || (includeLinkLocalAndTrailingDot && host.startsWith('fe80:')))) {
    return true;
  }
  const parts = host.split('.');
  if (parts.length !== 4 || !parts.every((part) => /^\d{1,3}$/.test(part))) return false;
  const octets = parts.map(Number);
  if (!octets.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) return false;
  return (
    octets[0] === 10 ||
    octets[0] === 127 ||
    (octets[0] === 172 && octets[1]! >= 16 && octets[1]! <= 31) ||
    (octets[0] === 192 && octets[1] === 168) ||
    (includeLinkLocalAndTrailingDot && octets[0] === 169 && octets[1] === 254)
  );
}

/** Verify a root HTTPS origin URL with no credentials, query, fragment, path segments, or private host. */
export function isPublicHttpsOriginUrl(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    if (
      url.protocol !== 'https:' ||
      url.username !== '' ||
      url.password !== '' ||
      url.search !== '' ||
      url.hash !== '' ||
      (url.pathname !== '/' && url.pathname !== '')
    ) {
      return false;
    }
    return !isLocalOrPrivateHostname(url.hostname, true);
  } catch {
    return false;
  }
}

export type SupportedExternalEngine =
  | 'mungil'
  | 'godot'
  | 'unity'
  | 'unreal'
  | 'rpgmaker'
  | 'gdevelop'
  | 'construct3'
  | 'tiled'
  | 'renpy'
  | 'love2d'
  | 'phaser'
  | 'pico8'
  | 'bitsy'
  | 'defold'
  | 'gamemaker'
  | 'twine';

export const SUPPORTED_ENGINE_FORMATS: ReadonlyArray<{
  id: SupportedExternalEngine;
  label: string;
  extensions: string;
}> = [
  { id: 'godot', label: 'Godot 3/4', extensions: '.tscn, project.godot' },
  { id: 'unity', label: 'Unity', extensions: '.unity, .prefab, .asset' },
  { id: 'unreal', label: 'Unreal Engine', extensions: '.uproject, .t3d' },
  { id: 'rpgmaker', label: 'RPG Maker MV/MZ', extensions: 'System.json, Map*.json' },
  { id: 'gdevelop', label: 'GDevelop 5', extensions: 'game.json' },
  { id: 'construct3', label: 'Construct 3', extensions: '.c3proj, .json' },
  { id: 'tiled', label: 'Tiled Map', extensions: '.tmj, .tmx' },
  { id: 'renpy', label: "Ren'Py", extensions: '.rpy' },
  { id: 'love2d', label: 'LÖVE2D', extensions: 'conf.lua, .lua' },
  { id: 'phaser', label: 'Phaser 3', extensions: '.json' },
  { id: 'pico8', label: 'PICO-8', extensions: '.p8' },
  { id: 'bitsy', label: 'Bitsy', extensions: '.bitsy, .txt' },
  { id: 'defold', label: 'Defold Engine', extensions: 'game.project' },
  { id: 'gamemaker', label: 'GameMaker', extensions: '.yyp' },
  { id: 'twine', label: 'Twine / Twee', extensions: '.twee, .tw' },
  { id: 'mungil', label: 'Mungil Engine', extensions: '.json, .mpak7, .mungil-bundle.zip' },
];




