import * as THREE from 'three';
import { computeChecksum } from './bytecode.ts';
import { clearPixelSpriteCache, getPixelSpriteCacheStats } from './pixelSpriteEngine.ts';
import { sanitizeAssetPath } from './runtime/core.ts';
import {
  Mpak7BinaryAssetCache,
  mpak7AssetCache,
  type Mpak7AssetKind,
  type Mpak7BinaryEntry,
} from './storage.ts';

export type AssetDeviceTier = 0 | 1 | 2 | 3 | 4;

export interface AssetTierPolicy {
  tier: AssetDeviceTier;
  label: string;
  maxAssetMemoryBytes: number;
  evictTargetBytes: number;
  maxTexturePoolBytes: number;
  maxIdlePooledTextures: number;
  maxTextureDimension: number;
  maxAnisotropy: number;
  maxIdleAgeMs: number;
  deferCorePrePool: boolean;
  maxConcurrentLoads: number;
  maxQueuedLoads: number;
}

export const ASSET_TIER_POLICIES: Readonly<Record<AssetDeviceTier, AssetTierPolicy>> = Object.freeze({
  0: {
    tier: 0,
    label: 'Tier 0 — Ultra-Low Baseline (Itel A70 Eco)',
    maxAssetMemoryBytes: 48 * 1024 * 1024,
    evictTargetBytes: 40 * 1024 * 1024,
    maxTexturePoolBytes: 8 * 1024 * 1024,
    maxIdlePooledTextures: 8,
    maxTextureDimension: 256,
    maxAnisotropy: 1,
    maxIdleAgeMs: 15_000,
    deferCorePrePool: true,
    maxConcurrentLoads: 2,
    maxQueuedLoads: 8,
  },
  1: {
    tier: 1,
    label: 'Tier 1 — Low-End Mobile',
    maxAssetMemoryBytes: 120 * 1024 * 1024,
    evictTargetBytes: 100 * 1024 * 1024,
    maxTexturePoolBytes: 24 * 1024 * 1024,
    maxIdlePooledTextures: 16,
    maxTextureDimension: 512,
    maxAnisotropy: 2,
    maxIdleAgeMs: 30_000,
    deferCorePrePool: true,
    maxConcurrentLoads: 3,
    maxQueuedLoads: 12,
  },
  2: {
    tier: 2,
    label: 'Tier 2 — Mid-Range Mobile',
    maxAssetMemoryBytes: 200 * 1024 * 1024,
    evictTargetBytes: 176 * 1024 * 1024,
    maxTexturePoolBytes: 48 * 1024 * 1024,
    maxIdlePooledTextures: 24,
    maxTextureDimension: 1024,
    maxAnisotropy: 4,
    maxIdleAgeMs: 45_000,
    deferCorePrePool: true,
    maxConcurrentLoads: 4,
    maxQueuedLoads: 16,
  },
  3: {
    tier: 3,
    label: 'Tier 3 — High-End Mobile',
    maxAssetMemoryBytes: 280 * 1024 * 1024,
    evictTargetBytes: 256 * 1024 * 1024,
    maxTexturePoolBytes: 64 * 1024 * 1024,
    maxIdlePooledTextures: 32,
    maxTextureDimension: 2048,
    maxAnisotropy: 8,
    maxIdleAgeMs: 60_000,
    deferCorePrePool: false,
    maxConcurrentLoads: 6,
    maxQueuedLoads: 24,
  },
  4: {
    tier: 4,
    label: 'Tier 4 — Desktop / Workstation',
    maxAssetMemoryBytes: 300 * 1024 * 1024,
    evictTargetBytes: 280 * 1024 * 1024,
    maxTexturePoolBytes: 96 * 1024 * 1024,
    maxIdlePooledTextures: 48,
    maxTextureDimension: 2048,
    maxAnisotropy: 8,
    maxIdleAgeMs: 90_000,
    deferCorePrePool: false,
    maxConcurrentLoads: 8,
    maxQueuedLoads: 32,
  },
});

export function detectDefaultAssetTier(): AssetDeviceTier {
  if (typeof navigator === 'undefined') {
    return 0;
  }
  const cores = typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency > 0
    ? navigator.hardwareConcurrency
    : 4;
  const mem = 'deviceMemory' in navigator
    ? Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4)
    : 4;
  const ua = typeof navigator.userAgent === 'string' ? navigator.userAgent : '';
  if (mem <= 2 || cores <= 2 || /itel\s*A(?:70|665L)|Android.*Go/i.test(ua)) {
    return 0;
  }
  if (mem <= 4 && cores <= 4) {
    return 1;
  }
  if (cores >= 8 && mem >= 8) {
    return 4;
  }
  if (cores >= 6 && mem >= 6) {
    return 3;
  }
  return 2;
}

export interface LazyAssetDescriptor {
  key: string;
  kind: Mpak7AssetKind;
  width?: number;
  height?: number;
  pinned?: boolean;
  declaredSizeBytes?: number;
  syncLoad?: () => Uint8Array;
  load?: () => Uint8Array | Promise<Uint8Array>;
}

interface InternalLazyDescriptor {
  key: string;
  kind: Mpak7AssetKind;
  width: number;
  height: number;
  pinned: boolean;
  declaredSizeBytes?: number;
  syncLoad?: () => Uint8Array;
  load: () => Uint8Array | Promise<Uint8Array>;
}

export type PooledTextureColorSpace = 'srgb' | 'linear';
export type PooledTextureKind = 'albedo' | 'normal' | 'roughness' | 'sprite' | 'shadow' | 'ui' | 'generic';

export interface AcquireDataTextureOptions {
  width: number;
  height: number;
  colorSpace?: THREE.ColorSpace;
  kind?: PooledTextureKind;
  repeat?: number;
  anisotropy?: number;
  generateMipmaps?: boolean;
  magFilter?: THREE.MagnificationTextureFilter;
  minFilter?: THREE.MinificationTextureFilter;
  wrapS?: THREE.Wrapping;
  wrapT?: THREE.Wrapping;
  /** When false (default), dims scale down cleanly to fit the active tier cap (e.g. <=256 on Tier-0). */
  exactDimensions?: boolean;
  /** Optional writer invoked against the pooled RGBA pixel buffer so zero heap copies occur on hits. */
  fillPixels?: (buffer: Uint8Array, effectiveWidth: number, effectiveHeight: number) => void;
}

export interface PooledDataTextureHandle {
  readonly poolId: string;
  readonly bucketKey: string;
  readonly width: number;
  readonly height: number;
  readonly byteSize: number;
  readonly reusedFromPool: boolean;
  readonly texture: THREE.DataTexture;
  readonly buffer: Uint8Array;
  release: () => void;
}

export interface PooledRgbaBufferHandle {
  readonly poolId: string;
  readonly bucketKey: string;
  readonly width: number;
  readonly height: number;
  readonly byteSize: number;
  readonly reusedFromPool: boolean;
  readonly buffer: Uint8Array;
  release: () => void;
}

export interface TexturePoolStats {
  tier: AssetDeviceTier;
  activeCount: number;
  idleCount: number;
  usedBytes: number;
  idleBytes: number;
  budgetBytes: number;
  maxDimension: number;
  hits: number;
  misses: number;
  disposed: number;
}

interface TexturePoolSlot {
  id: string;
  bucketKey: string;
  width: number;
  height: number;
  colorSpaceKey: PooledTextureColorSpace;
  kind: PooledTextureKind;
  byteSize: number;
  buffer: Uint8Array;
  texture: THREE.DataTexture | null;
  refCount: number;
  lastUsedMs: number;
  createdAtMs: number;
}

const CORE_LAZY_ASSET_SPECS: ReadonlyArray<{ key: string; kind: Mpak7AssetKind; w: number; h: number }> = [
  { key: 'ui/button_primary.mpak7', kind: 'ui_button', w: 128, h: 48 },
  { key: 'ui/button_action_round.mpak7', kind: 'ui_button', w: 64, h: 64 },
  { key: 'ui/progress_bar_hp.mpak7', kind: 'ui_progress', w: 192, h: 16 },
  { key: 'ui/progress_bar_xp.mpak7', kind: 'ui_progress', w: 192, h: 12 },
  { key: 'textures/floor_stone_64.mpak7', kind: 'texture', w: 64, h: 64 },
  { key: 'sprites/bowo_core_64.mpak7', kind: 'sprite', w: 64, h: 64 },
];

function buildCoreAssetBytes(width: number, height: number): Uint8Array {
  const bufLen = Math.max(64, Math.floor((width * height) / 4));
  const buf = new Uint8Array(bufLen);
  for (let i = 0; i < buf.length; i++) {
    buf[i] = (i * 37 + width) & 0xff;
  }
  return buf;
}

function normalizeAssetKey(rawKey: string): string {
  if (typeof rawKey !== 'string') {
    throw new TypeError('Asset key must be a non-empty string.');
  }
  const trimmed = rawKey.trim().replace(/^\/+/, '');
  if (!trimmed || trimmed.length > 240) {
    throw new TypeError('Asset key length is invalid.');
  }
  const check = sanitizeAssetPath(trimmed);
  if (!check.valid) {
    throw new TypeError(`Unsafe asset key rejected: ${check.reason ?? 'invalid path'}`);
  }
  return check.normalized;
}

function resolveColorSpaceKey(colorSpace: THREE.ColorSpace | undefined): PooledTextureColorSpace {
  return colorSpace === THREE.SRGBColorSpace ? 'srgb' : 'linear';
}

function estimateRgbaTextureBytes(width: number, height: number, hasDataTexture: boolean): number {
  const base = width * height * 4;
  return hasDataTexture ? Math.ceil(base * 1.33) : base;
}

export function clampDimensionsToTier(
  width: number,
  height: number,
  maxDimension: number,
): { width: number; height: number; scaled: boolean } {
  const w = Math.max(1, Math.min(8192, Math.floor(width)));
  const h = Math.max(1, Math.min(8192, Math.floor(height)));
  if (w <= maxDimension && h <= maxDimension) {
    return { width: w, height: h, scaled: false };
  }
  const ratio = maxDimension / Math.max(w, h);
  return {
    width: Math.max(1, Math.floor(w * ratio)),
    height: Math.max(1, Math.floor(h * ratio)),
    scaled: true,
  };
}

/**
 * Bounded Texture & RGBA Buffer Pool tuned for Tier-0 (Itel A70) GPU/RAM limits.
 * Reuses matching-dimension buffers and THREE.DataTexture instances across mounts,
 * enforces byte budgets via LRU idle eviction, and cleanly disposes excess allocations.
 */
export class TexturePool {
  private policy: AssetTierPolicy;
  private readonly nowMs: () => number;
  private readonly slotsById = new Map<string, TexturePoolSlot>();
  private readonly idleBuckets = new Map<string, TexturePoolSlot[]>();
  private nextId = 1;
  private activeBytes = 0;
  private idleBytes = 0;
  private hits = 0;
  private misses = 0;
  private disposed = 0;

  constructor(policy: AssetTierPolicy = ASSET_TIER_POLICIES[0], nowMs: () => number = () => Date.now()) {
    this.policy = policy;
    this.nowMs = nowMs;
  }

  setPolicy(policy: AssetTierPolicy): void {
    this.policy = policy;
    this.trimIdle(0, this.policy.maxIdlePooledTextures);
  }

  getPolicy(): AssetTierPolicy {
    return this.policy;
  }

  private evictOldestIdle(targetIdleCount: number, incomingBytes = 0): void {
    while (
      (this.idleCountInternal() > targetIdleCount ||
        this.activeBytes + this.idleBytes + incomingBytes > this.policy.maxTexturePoolBytes) &&
      this.idleCountInternal() > 0
    ) {
      let oldestBucketKey: string | null = null;
      let oldestSlot: TexturePoolSlot | null = null;
      let oldestIndex = -1;

      for (const [bKey, bucket] of this.idleBuckets) {
        for (let i = 0; i < bucket.length; i++) {
          const candidate = bucket[i]!;
          if (!oldestSlot || candidate.lastUsedMs < oldestSlot.lastUsedMs) {
            oldestSlot = candidate;
            oldestBucketKey = bKey;
            oldestIndex = i;
          }
        }
      }

      if (!oldestSlot || !oldestBucketKey || oldestIndex < 0) break;
      const bucket = this.idleBuckets.get(oldestBucketKey)!;
      bucket.splice(oldestIndex, 1);
      if (bucket.length === 0) {
        this.idleBuckets.delete(oldestBucketKey);
      }
      this.disposeSlotInternal(oldestSlot);
    }
  }

  private idleCountInternal(): number {
    let count = 0;
    for (const list of this.idleBuckets.values()) {
      count += list.length;
    }
    return count;
  }

  private disposeSlotInternal(slot: TexturePoolSlot): void {
    if (slot.refCount === 0) {
      this.idleBytes = Math.max(0, this.idleBytes - slot.byteSize);
    } else {
      this.activeBytes = Math.max(0, this.activeBytes - slot.byteSize);
    }
    slot.texture?.dispose();
    slot.texture = null;
    this.slotsById.delete(slot.id);
    this.disposed += 1;
  }

  private checkoutSlot(
    bucketKey: string,
    byteSize: number,
  ): TexturePoolSlot | null {
    const bucket = this.idleBuckets.get(bucketKey);
    if (!bucket || bucket.length === 0) return null;
    const slot = bucket.pop()!;
    if (bucket.length === 0) {
      this.idleBuckets.delete(bucketKey);
    }
    this.idleBytes = Math.max(0, this.idleBytes - slot.byteSize);
    this.activeBytes += byteSize;
    slot.byteSize = byteSize;
    slot.refCount = 1;
    slot.lastUsedMs = this.nowMs();
    this.hits += 1;
    return slot;
  }

  acquireRgbaBuffer(
    width: number,
    height: number,
    options: { exactDimensions?: boolean; kind?: PooledTextureKind; fillPixels?: (buf: Uint8Array, w: number, h: number) => void } = {},
  ): PooledRgbaBufferHandle {
    if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
      throw new RangeError('Texture buffer dimensions must be positive finite numbers.');
    }
    const resolved = options.exactDimensions
      ? { width: Math.min(8192, Math.floor(width)), height: Math.min(8192, Math.floor(height)) }
      : clampDimensionsToTier(width, height, this.policy.maxTextureDimension);
    const kind = options.kind ?? 'generic';
    const bucketKey = `buf:${resolved.width}x${resolved.height}:${kind}`;
    const byteSize = estimateRgbaTextureBytes(resolved.width, resolved.height, false);

    let slot = this.checkoutSlot(bucketKey, byteSize);
    let reused = Boolean(slot);
    if (!slot) {
      this.evictOldestIdle(this.policy.maxIdlePooledTextures, byteSize);
      if (this.activeBytes + this.idleBytes + byteSize > this.policy.maxTexturePoolBytes) {
        throw new RangeError('TEXTURE_POOL_BUDGET_EXCEEDED');
      }
      const now = this.nowMs();
      const buffer = new Uint8Array(resolved.width * resolved.height * 4);
      slot = {
        id: `texbuf_${this.nextId++}`,
        bucketKey,
        width: resolved.width,
        height: resolved.height,
        colorSpaceKey: 'linear',
        kind,
        byteSize,
        buffer,
        texture: null,
        refCount: 1,
        lastUsedMs: now,
        createdAtMs: now,
      };
      this.slotsById.set(slot.id, slot);
      this.activeBytes += byteSize;
      this.misses += 1;
      reused = false;
    }

    if (options.fillPixels) {
      options.fillPixels(slot.buffer, resolved.width, resolved.height);
    }

    let released = false;
    return {
      poolId: slot.id,
      bucketKey: slot.bucketKey,
      width: slot.width,
      height: slot.height,
      byteSize: slot.byteSize,
      reusedFromPool: reused,
      buffer: slot.buffer,
      release: () => {
        if (released) return;
        released = true;
        this.release(slot!.id);
      },
    };
  }

  acquireDataTexture(options: AcquireDataTextureOptions): PooledDataTextureHandle {
    if (!Number.isFinite(options.width) || !Number.isFinite(options.height) || options.width < 1 || options.height < 1) {
      throw new RangeError('DataTexture dimensions must be positive finite numbers.');
    }
    const resolved = options.exactDimensions
      ? { width: Math.min(8192, Math.floor(options.width)), height: Math.min(8192, Math.floor(options.height)) }
      : clampDimensionsToTier(options.width, options.height, this.policy.maxTextureDimension);
    const colorSpace = options.colorSpace ?? THREE.SRGBColorSpace;
    const colorSpaceKey = resolveColorSpaceKey(colorSpace);
    const kind = options.kind ?? 'generic';
    const bucketKey = `tex:${resolved.width}x${resolved.height}:${colorSpaceKey}:${kind}`;
    const byteSize = estimateRgbaTextureBytes(resolved.width, resolved.height, true);

    let slot = this.checkoutSlot(bucketKey, byteSize);
    let reused = Boolean(slot);
    if (!slot) {
      this.evictOldestIdle(this.policy.maxIdlePooledTextures, byteSize);
      if (this.activeBytes + this.idleBytes + byteSize > this.policy.maxTexturePoolBytes) {
        throw new RangeError('TEXTURE_POOL_BUDGET_EXCEEDED');
      }
      const now = this.nowMs();
      const buffer = new Uint8Array(resolved.width * resolved.height * 4);
      const texture = new THREE.DataTexture(buffer, resolved.width, resolved.height, THREE.RGBAFormat);
      slot = {
        id: `tex_${this.nextId++}`,
        bucketKey,
        width: resolved.width,
        height: resolved.height,
        colorSpaceKey,
        kind,
        byteSize,
        buffer,
        texture,
        refCount: 1,
        lastUsedMs: now,
        createdAtMs: now,
      };
      this.slotsById.set(slot.id, slot);
      this.activeBytes += byteSize;
      this.misses += 1;
      reused = false;
    }

    if (options.fillPixels) {
      options.fillPixels(slot.buffer, resolved.width, resolved.height);
    }

    const tex = slot.texture!;
    const rep = Math.max(1, options.repeat ?? 1);
    const requestedAniso = options.anisotropy ?? this.policy.maxAnisotropy;
    const effectiveAniso = options.exactDimensions
      ? Math.max(1, Math.floor(requestedAniso))
      : Math.max(1, Math.min(Math.floor(requestedAniso), this.policy.maxAnisotropy));

    tex.colorSpace = colorSpace;
    tex.wrapS = options.wrapS ?? THREE.RepeatWrapping;
    tex.wrapT = options.wrapT ?? THREE.RepeatWrapping;
    tex.repeat.set(rep, rep);
    tex.magFilter = options.magFilter ?? THREE.LinearFilter;
    tex.minFilter = options.minFilter ?? THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = options.generateMipmaps ?? true;
    tex.anisotropy = effectiveAniso;
    tex.needsUpdate = true;

    let released = false;
    return {
      poolId: slot.id,
      bucketKey: slot.bucketKey,
      width: slot.width,
      height: slot.height,
      byteSize: slot.byteSize,
      reusedFromPool: reused,
      texture: tex,
      buffer: slot.buffer,
      release: () => {
        if (released) return;
        released = true;
        this.release(slot!.id);
      },
    };
  }

  release(poolId: string): boolean {
    const slot = this.slotsById.get(poolId);
    if (!slot || slot.refCount <= 0) return false;
    slot.refCount -= 1;
    if (slot.refCount > 0) return true;

    this.activeBytes = Math.max(0, this.activeBytes - slot.byteSize);
    slot.lastUsedMs = this.nowMs();

    const canParkIdle =
      this.policy.maxIdlePooledTextures > 0 &&
      this.activeBytes + this.idleBytes + slot.byteSize <= this.policy.maxTexturePoolBytes;
    if (!canParkIdle) {
      slot.texture?.dispose();
      slot.texture = null;
      this.slotsById.delete(slot.id);
      this.disposed += 1;
      return true;
    }

    this.evictOldestIdle(Math.max(0, this.policy.maxIdlePooledTextures - 1), slot.byteSize);
    const bucket = this.idleBuckets.get(slot.bucketKey) ?? [];
    bucket.push(slot);
    this.idleBuckets.set(slot.bucketKey, bucket);
    this.idleBytes += slot.byteSize;
    return true;
  }

  trimIdle(maxAgeMs = this.policy.maxIdleAgeMs, maxKeepIdle = this.policy.maxIdlePooledTextures): number {
    const cutoff = this.nowMs() - Math.max(0, maxAgeMs);
    let evicted = 0;

    if (maxAgeMs >= 0) {
      for (const [bKey, bucket] of [...this.idleBuckets.entries()]) {
        for (let i = bucket.length - 1; i >= 0; i--) {
          const slot = bucket[i]!;
          if (maxAgeMs === 0 || slot.lastUsedMs <= cutoff) {
            bucket.splice(i, 1);
            this.disposeSlotInternal(slot);
            evicted += 1;
          }
        }
        if (bucket.length === 0) {
          this.idleBuckets.delete(bKey);
        }
      }
    }

    const before = this.disposed;
    this.evictOldestIdle(Math.max(0, maxKeepIdle), 0);
    return evicted + (this.disposed - before);
  }

  disposeAll(): number {
    const count = this.slotsById.size;
    for (const slot of [...this.slotsById.values()]) {
      slot.texture?.dispose();
      slot.texture = null;
    }
    this.slotsById.clear();
    this.idleBuckets.clear();
    this.activeBytes = 0;
    this.idleBytes = 0;
    this.disposed += count;
    return count;
  }

  getStats(): TexturePoolStats {
    let activeCount = 0;
    for (const slot of this.slotsById.values()) {
      if (slot.refCount > 0) activeCount += 1;
    }
    return {
      tier: this.policy.tier,
      activeCount,
      idleCount: this.idleCountInternal(),
      usedBytes: this.activeBytes + this.idleBytes,
      idleBytes: this.idleBytes,
      budgetBytes: this.policy.maxTexturePoolBytes,
      maxDimension: this.policy.maxTextureDimension,
      hits: this.hits,
      misses: this.misses,
      disposed: this.disposed,
    };
  }
}

export interface AssetManagerStats {
  tier: AssetDeviceTier;
  usedBytes: number;
  budgetBytes: number;
  totalCount: number;
  evictedCount: number;
  pinnedCount: number;
  prePooledReady: boolean;
  lazyRegisteredCount: number;
  materializedCount: number;
  lazyLoads: number;
  cacheHits: number;
  activeTextureCount: number;
  idleTextureCount: number;
  texturePoolUsedBytes: number;
  texturePoolBudgetBytes: number;
  texturePoolHits: number;
  texturePoolMisses: number;
  texturePoolDisposed: number;
  peakUsedBytes: number;
  peakQueuedLoads: number;
  inFlightLoadCount: number;
  queuedLoadCount: number;
  abortedLoads: number;
  queueRejections: number;
}

export interface MemoryPressureTrimHookResult {
  bytesFreed?: number;
  evictedEntries?: number;
}

export type MemoryPressureTrimHook = (
  level: 'moderate' | 'critical'
) => MemoryPressureTrimHookResult | void;

export interface LoadAssetOptions {
  signal?: AbortSignal;
}

export interface PrefetchAssetsOptions {
  maxCount?: number;
  maxBytes?: number;
  signal?: AbortSignal;
}

interface LoadWaiterEntry {
  start: () => void;
  cancel: (reason: Error) => void;
}

function createAbortError(message = 'Asset load aborted.'): Error {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

export interface AssetDiagnosticEvent {
  severity: 'info' | 'warning' | 'error';
  code: string;
  message: string;
  fields?: Record<string, string | number | boolean>;
}

export interface MungilAssetManagerOptions {
  tier?: AssetDeviceTier;
  cache?: Mpak7BinaryAssetCache;
  nowMs?: () => number;
  onDiagnostic?: (event: AssetDiagnosticEvent) => void;
}

/**
 * Tier-0-first Asset Manager providing:
 * 1. Deferred lazy asset registration & deduplicated bounded async loading (faster startup, lower boot RAM).
 * 2. Tier-aware MPAK7 binary budget enforcement & zero-ref unloading.
 * 3. Reusable RGBA buffer and THREE.DataTexture pooling across scene transitions.
 */
export class MungilAssetManager {
  readonly cache: Mpak7BinaryAssetCache;
  readonly texturePool: TexturePool;
  private policy: AssetTierPolicy;
  private prePooledReady = false;
  private readonly lazyRegistry = new Map<string, InternalLazyDescriptor>();
  private readonly refCounts = new Map<string, number>();
  private readonly inFlightLoads = new Map<string, Promise<Mpak7BinaryEntry | null>>();
  private activeAsyncLoads = 0;
  private readonly loadWaiters: LoadWaiterEntry[] = [];
  private readonly memoryPressureTrimHooks = new Set<MemoryPressureTrimHook>();
  private lazyLoads = 0;
  private cacheHits = 0;
  private tierEvictions = 0;
  private peakUsedBytes = 0;
  private peakQueuedLoads = 0;
  private abortedLoads = 0;
  private queueRejections = 0;
  private diagnosticSink?: (event: AssetDiagnosticEvent) => void;

  constructor(options: MungilAssetManagerOptions | AssetDeviceTier = {}) {
    const resolvedOpts = typeof options === 'number' ? { tier: options } : options;
    const initialTier = resolvedOpts.tier ?? detectDefaultAssetTier();
    this.policy = ASSET_TIER_POLICIES[initialTier];
    this.cache = resolvedOpts.cache ?? mpak7AssetCache;
    this.texturePool = new TexturePool(this.policy, resolvedOpts.nowMs);
    this.diagnosticSink = resolvedOpts.onDiagnostic;
  }

  setDiagnosticSink(sink?: (event: AssetDiagnosticEvent) => void): void {
    this.diagnosticSink = sink;
  }

  /**
   * Registers a non-circular memory-pressure hook invoked when trimForMemoryPressure runs
   * (used by sibling caches such as BoundedLiveAssetBridge to stay within low-end RAM budgets).
   */
  registerMemoryPressureTrimHook(hook: MemoryPressureTrimHook): () => void {
    this.memoryPressureTrimHooks.add(hook);
    return () => {
      this.memoryPressureTrimHooks.delete(hook);
    };
  }

  getTier(): AssetDeviceTier {
    return this.policy.tier;
  }

  getPolicy(): AssetTierPolicy {
    return this.policy;
  }

  setTier(tier: AssetDeviceTier): void {
    this.policy = ASSET_TIER_POLICIES[tier];
    this.texturePool.setPolicy(this.policy);
    this.trimToBudget(0);
  }

  /**
   * Registers core UI/sprite/texture descriptors lazily so startup pays zero pixel-packing
   * or heap-allocation cost until an asset is actually requested.
   * Pass `{ eager: true }` only when pre-warming is explicitly required.
   */
  ensurePrePooled(options: { eager?: boolean } = {}): void {
    if (!this.prePooledReady) {
      for (const item of CORE_LAZY_ASSET_SPECS) {
        if (!this.lazyRegistry.has(item.key)) {
          this.registerLazyAsset({
            key: item.key,
            kind: item.kind,
            width: item.w,
            height: item.h,
            pinned: true,
            syncLoad: () => buildCoreAssetBytes(item.w, item.h),
          });
        }
      }
      this.prePooledReady = true;
    }

    if (options.eager) {
      for (const item of CORE_LAZY_ASSET_SPECS) {
        this.getBinaryAsset(item.key);
      }
    }
  }

  warmCoreAssets(): number {
    this.ensurePrePooled({ eager: true });
    return this.cache.getStats().totalCount;
  }

  registerLazyAsset(descriptor: LazyAssetDescriptor): void {
    const normalizedKey = normalizeAssetKey(descriptor.key);
    const width = Math.max(1, Math.min(8192, Math.floor(descriptor.width ?? 64)));
    const height = Math.max(1, Math.min(8192, Math.floor(descriptor.height ?? 64)));
    const syncLoad = descriptor.syncLoad;
    const loadFn = descriptor.load ?? syncLoad;
    if (typeof loadFn !== 'function') {
      throw new TypeError('Lazy asset descriptor must provide a load or syncLoad function.');
    }
    this.lazyRegistry.set(normalizedKey, {
      key: normalizedKey,
      kind: descriptor.kind,
      width,
      height,
      pinned: Boolean(descriptor.pinned),
      declaredSizeBytes: descriptor.declaredSizeBytes,
      syncLoad,
      load: loadFn,
    });
  }

  hasLazyAsset(key: string): boolean {
    const normalized = normalizeAssetKey(key);
    return this.lazyRegistry.has(normalized) || this.cache.has(normalized);
  }

  hasAsset(key: string): boolean {
    return this.hasLazyAsset(key);
  }

  getRefCount(key: string): number {
    const normalized = normalizeAssetKey(key);
    return this.refCounts.get(normalized) ?? 0;
  }

  private getEffectiveBudgetBytes(): number {
    return Math.min(this.cache.hardLimitBytes, this.policy.maxAssetMemoryBytes);
  }

  private trimToBudget(incomingBytes: number): void {
    const hardBudget = this.getEffectiveBudgetBytes();
    const targetBytes = Math.min(hardBudget, this.policy.evictTargetBytes);
    let stats = this.cache.getStats();
    if (stats.usedBytes + incomingBytes <= hardBudget) return;

    let evictedInPass = 0;
    // Pass 1: Evict unpinned zero-reference keys in cache insertion order.
    const keys = this.listMaterializedKeys();
    for (const key of keys) {
      stats = this.cache.getStats();
      if (stats.usedBytes + incomingBytes <= targetBytes) break;
      const refs = this.refCounts.get(key) ?? 0;
      const entry = this.peekEntryWithoutTouch(key);
      if (!entry || entry.pinned || refs > 0) continue;
      if (this.cache.delete(key)) {
        this.tierEvictions += 1;
        evictedInPass += 1;
      }
    }

    // Pass 2: If still above hard budget, evict remaining zero-ref (even pinned) entries.
    stats = this.cache.getStats();
    if (stats.usedBytes + incomingBytes > hardBudget) {
      for (const key of this.listMaterializedKeys()) {
        stats = this.cache.getStats();
        if (stats.usedBytes + incomingBytes <= hardBudget) break;
        if ((this.refCounts.get(key) ?? 0) > 0) continue;
        if (this.cache.delete(key)) {
          this.tierEvictions += 1;
          evictedInPass += 1;
        }
      }
    }
    if (evictedInPass > 0) {
      this.diagnosticSink?.({
        severity: 'warning',
        code: 'ASSET.TIER_EVICTION',
        message: `Evicted ${evictedInPass} asset(s) to preserve Tier-${this.policy.tier} memory budget.`,
        fields: { tier: this.policy.tier, evictedInPass, incomingBytes, hardBudget },
      });
    }
  }

  private listMaterializedKeys(): string[] {
    return this.cache.keys();
  }

  private peekEntryWithoutTouch(key: string): Mpak7BinaryEntry | null {
    return this.cache.peek(key);
  }

  putBinaryAsset(
    key: string,
    kind: Mpak7AssetKind,
    data: Uint8Array,
    width = 64,
    height = 64,
    opts: { pinned?: boolean; declaredSizeBytes?: number } = {},
  ): Mpak7BinaryEntry {
    const normalizedKey = normalizeAssetKey(key);
    const effectiveBudget = this.getEffectiveBudgetBytes();
    const incomingSize = Math.max(data.byteLength + 16, opts.declaredSizeBytes ?? data.byteLength + 16);
    if (incomingSize > effectiveBudget) {
      this.diagnosticSink?.({
        severity: 'error',
        code: 'ASSET.BUDGET_REJECTED',
        message: `Asset "${normalizedKey}" rejected: exceeds Tier-${this.policy.tier} budget (${effectiveBudget} B).`,
        fields: { key: normalizedKey, incomingSize, effectiveBudget, tier: this.policy.tier },
      });
      throw new RangeError(`Asset "${normalizedKey}" exceeds Tier-${this.policy.tier} memory budget (${effectiveBudget} B).`);
    }
    this.trimToBudget(incomingSize);
    const stored = this.cache.put(normalizedKey, kind, data, {
      width,
      height,
      pinned: opts.pinned,
      declaredSizeBytes: opts.declaredSizeBytes,
    });
    const usedAfter = this.cache.getStats().usedBytes;
    if (usedAfter > this.peakUsedBytes) {
      this.peakUsedBytes = usedAfter;
    }
    return stored;
  }

  /**
   * Synchronous read with transparent on-demand materialization for registered sync lazy assets.
   */
  getBinaryAsset(key: string): Mpak7BinaryEntry | null {
    const normalizedKey = normalizeAssetKey(key);
    const cached = this.cache.get(normalizedKey);
    if (cached) {
      this.cacheHits += 1;
      return cached;
    }
    const lazy = this.lazyRegistry.get(normalizedKey);
    if (!lazy?.syncLoad) {
      return null;
    }
    const payload = lazy.syncLoad();
    this.lazyLoads += 1;
    return this.putBinaryAsset(normalizedKey, lazy.kind, payload, lazy.width, lazy.height, {
      pinned: lazy.pinned,
      declaredSizeBytes: lazy.declaredSizeBytes,
    });
  }

  private acquireLoadSlot(signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) {
      this.abortedLoads += 1;
      return Promise.reject(createAbortError('Asset load aborted before scheduling.'));
    }
    if (this.activeAsyncLoads < this.policy.maxConcurrentLoads) {
      this.activeAsyncLoads += 1;
      return Promise.resolve();
    }
    if (this.loadWaiters.length >= this.policy.maxQueuedLoads) {
      this.queueRejections += 1;
      this.diagnosticSink?.({
        severity: 'warning',
        code: 'ASSET.LOAD_QUEUE_FULL',
        message: `Asset load queue reached Tier-${this.policy.tier} cap (${this.policy.maxQueuedLoads}).`,
        fields: { tier: this.policy.tier, maxQueuedLoads: this.policy.maxQueuedLoads },
      });
      return Promise.reject(new RangeError('ASSET_LOAD_QUEUE_FULL'));
    }
    return new Promise((resolve, reject) => {
      let settled = false;
      const onAbort = () => {
        if (settled) return;
        settled = true;
        const idx = this.loadWaiters.indexOf(waiter);
        if (idx >= 0) {
          this.loadWaiters.splice(idx, 1);
        }
        this.abortedLoads += 1;
        reject(createAbortError('Asset load aborted while queued.'));
      };
      const waiter: LoadWaiterEntry = {
        start: () => {
          if (settled) return;
          settled = true;
          signal?.removeEventListener('abort', onAbort);
          this.activeAsyncLoads += 1;
          resolve();
        },
        cancel: (reason) => {
          if (settled) return;
          settled = true;
          signal?.removeEventListener('abort', onAbort);
          this.abortedLoads += 1;
          reject(reason);
        },
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      this.loadWaiters.push(waiter);
      if (this.loadWaiters.length > this.peakQueuedLoads) {
        this.peakQueuedLoads = this.loadWaiters.length;
      }
    });
  }

  private releaseLoadSlot(): void {
    this.activeAsyncLoads = Math.max(0, this.activeAsyncLoads - 1);
    const next = this.loadWaiters.shift();
    if (next) next.start();
  }

  /**
   * Deduplicated, tier-concurrency-bounded async lazy loader with bounded waiter queue
   * and optional AbortSignal cancellation before scheduling.
   */
  async loadAsset(key: string, options?: LoadAssetOptions): Promise<Mpak7BinaryEntry | null> {
    const normalizedKey = normalizeAssetKey(key);
    const cached = this.cache.get(normalizedKey);
    if (cached) {
      this.cacheHits += 1;
      return cached;
    }

    const existingFlight = this.inFlightLoads.get(normalizedKey);
    if (existingFlight) {
      return existingFlight;
    }

    const descriptor = this.lazyRegistry.get(normalizedKey);
    if (!descriptor) {
      return null;
    }

    if (options?.signal?.aborted) {
      this.abortedLoads += 1;
      throw createAbortError(`Asset "${normalizedKey}" load aborted.`);
    }

    const promise = (async () => {
      let acquiredSlot = false;
      try {
        await this.acquireLoadSlot(options?.signal);
        acquiredSlot = true;
        if (options?.signal?.aborted) {
          this.abortedLoads += 1;
          throw createAbortError(`Asset "${normalizedKey}" load aborted.`);
        }
        const recheck = this.cache.get(normalizedKey);
        if (recheck) {
          this.cacheHits += 1;
          return recheck;
        }
        const payload = await descriptor.load();
        if (!(payload instanceof Uint8Array)) {
          throw new TypeError(`Lazy asset "${normalizedKey}" loader did not resolve a Uint8Array.`);
        }
        this.lazyLoads += 1;
        return this.putBinaryAsset(
          normalizedKey,
          descriptor.kind,
          payload,
          descriptor.width,
          descriptor.height,
          {
            pinned: descriptor.pinned,
            declaredSizeBytes: descriptor.declaredSizeBytes,
          },
        );
      } finally {
        if (acquiredSlot) {
          this.releaseLoadSlot();
        }
        this.inFlightLoads.delete(normalizedKey);
      }
    })();

    this.inFlightLoads.set(normalizedKey, promise);
    return promise;
  }

  async prefetchAssets(
    keys: readonly string[],
    maxCountOrOptions: number | PrefetchAssetsOptions = 4,
  ): Promise<number> {
    const opts: PrefetchAssetsOptions =
      typeof maxCountOrOptions === 'number' ? { maxCount: maxCountOrOptions } : maxCountOrOptions;
    const maxCount = opts.maxCount ?? 4;
    const bounded = keys.slice(0, Math.max(0, Math.min(16, Math.floor(maxCount))));
    const stopBytes = Math.min(
      this.policy.evictTargetBytes,
      typeof opts.maxBytes === 'number' && Number.isFinite(opts.maxBytes)
        ? Math.max(0, Math.floor(opts.maxBytes))
        : this.policy.evictTargetBytes,
    );
    let loaded = 0;
    for (const rawKey of bounded) {
      if (opts.signal?.aborted) break;
      const usedBytes = this.cache.getStats().usedBytes;
      if (usedBytes >= stopBytes) break;
      const normalized = normalizeAssetKey(rawKey);
      const descriptor = this.lazyRegistry.get(normalized);
      if (
        descriptor?.declaredSizeBytes &&
        !this.cache.has(normalized) &&
        usedBytes + descriptor.declaredSizeBytes > stopBytes
      ) {
        continue;
      }
      try {
        const entry = await this.loadAsset(normalized, { signal: opts.signal });
        if (entry) loaded += 1;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') break;
        throw err;
      }
    }
    return loaded;
  }

  retainAsset(key: string): number {
    const normalizedKey = normalizeAssetKey(key);
    const next = (this.refCounts.get(normalizedKey) ?? 0) + 1;
    this.refCounts.set(normalizedKey, next);
    return next;
  }

  releaseAsset(key: string): number {
    const normalizedKey = normalizeAssetKey(key);
    const current = this.refCounts.get(normalizedKey) ?? 0;
    const next = Math.max(0, current - 1);
    if (next === 0) {
      this.refCounts.delete(normalizedKey);
    } else {
      this.refCounts.set(normalizedKey, next);
    }
    return next;
  }

  private unloadUnusedCacheEntries(includePinned: boolean): { count: number; bytesFreed: number } {
    let freed = 0;
    let bytesFreed = 0;
    for (const key of this.listMaterializedKeys()) {
      if ((this.refCounts.get(key) ?? 0) > 0) continue;
      const entry = this.peekEntryWithoutTouch(key);
      if (!entry) continue;
      if (entry.pinned && !includePinned) continue;
      const entryBytes = entry.declaredSizeBytes;
      if (this.cache.delete(key)) {
        freed += 1;
        bytesFreed += entryBytes;
        this.tierEvictions += 1;
      }
    }
    return { count: freed, bytesFreed };
  }

  unloadUnused(options: { includePinned?: boolean } = {}): number {
    const { count } = this.unloadUnusedCacheEntries(Boolean(options.includePinned));
    return (
      count +
      this.texturePool.trimIdle(0, options.includePinned ? 0 : Math.floor(this.policy.maxIdlePooledTextures / 2))
    );
  }

  acquireDataTexture(options: AcquireDataTextureOptions): PooledDataTextureHandle {
    return this.texturePool.acquireDataTexture(options);
  }

  acquireRgbaBuffer(
    width: number,
    height: number,
    options?: { exactDimensions?: boolean; kind?: PooledTextureKind; fillPixels?: (buf: Uint8Array, w: number, h: number) => void },
  ): PooledRgbaBufferHandle {
    return this.texturePool.acquireRgbaBuffer(width, height, options);
  }

  releaseTexture(poolId: string): boolean {
    return this.texturePool.release(poolId);
  }

  trimIdleTextures(maxAgeMs?: number, maxKeepIdle?: number): number {
    return this.texturePool.trimIdle(maxAgeMs, maxKeepIdle);
  }

  trimForMemoryPressure(level: 'moderate' | 'critical' = 'moderate'): {
    unloadedAssets: number;
    trimmedTextures: number;
    clearedSpriteCacheEntries: number;
    bytesFreed: number;
    externalTrimmedEntries: number;
    externalBytesFreed: number;
  } {
    const includePinned = level === 'critical';
    const { count: unloadedAssets, bytesFreed: assetBytesFreed } = this.unloadUnusedCacheEntries(includePinned);
    const texIdleBytesBefore = this.texturePool.getStats().idleBytes;
    const trimmedTextures = this.texturePool.trimIdle(0, includePinned ? 0 : 1);
    const texBytesFreed = Math.max(0, texIdleBytesBefore - this.texturePool.getStats().idleBytes);
    let clearedSpriteCacheEntries = 0;
    if (level === 'critical') {
      clearedSpriteCacheEntries = getPixelSpriteCacheStats().size;
      clearPixelSpriteCache();
    }
    let externalTrimmedEntries = 0;
    let externalBytesFreed = 0;
    for (const hook of this.memoryPressureTrimHooks) {
      try {
        const res = hook(level);
        if (res && typeof res === 'object') {
          if (typeof res.evictedEntries === 'number' && Number.isFinite(res.evictedEntries)) {
            externalTrimmedEntries += Math.max(0, Math.floor(res.evictedEntries));
          }
          if (typeof res.bytesFreed === 'number' && Number.isFinite(res.bytesFreed)) {
            externalBytesFreed += Math.max(0, Math.floor(res.bytesFreed));
          }
        }
      } catch {
        // isolate subscriber errors during memory pressure reclamation
      }
    }
    const bytesFreed = assetBytesFreed + texBytesFreed + externalBytesFreed;
    return {
      unloadedAssets,
      trimmedTextures,
      clearedSpriteCacheEntries,
      bytesFreed,
      externalTrimmedEntries,
      externalBytesFreed,
    };
  }

  disposePools(): void {
    this.texturePool.disposeAll();
  }

  resetForTesting(): void {
    while (this.loadWaiters.length > 0) {
      this.loadWaiters.shift()?.cancel(createAbortError('Asset manager reset.'));
    }
    this.cache.clear();
    this.texturePool.disposeAll();
    this.lazyRegistry.clear();
    this.refCounts.clear();
    this.inFlightLoads.clear();
    this.activeAsyncLoads = 0;
    this.prePooledReady = false;
    this.lazyLoads = 0;
    this.cacheHits = 0;
    this.tierEvictions = 0;
    this.peakUsedBytes = 0;
    this.peakQueuedLoads = 0;
    this.abortedLoads = 0;
    this.queueRejections = 0;
  }

  getStats(): AssetManagerStats {
    this.ensurePrePooled();
    const s = this.cache.getStats();
    const texStats = this.texturePool.getStats();
    return {
      tier: this.policy.tier,
      usedBytes: s.usedBytes,
      budgetBytes: this.getEffectiveBudgetBytes(),
      totalCount: s.totalCount,
      evictedCount: s.evictedCount + this.tierEvictions,
      pinnedCount: s.pinnedCount,
      prePooledReady: this.prePooledReady,
      lazyRegisteredCount: this.lazyRegistry.size,
      materializedCount: s.totalCount,
      lazyLoads: this.lazyLoads,
      cacheHits: this.cacheHits,
      activeTextureCount: texStats.activeCount,
      idleTextureCount: texStats.idleCount,
      texturePoolUsedBytes: texStats.usedBytes,
      texturePoolBudgetBytes: texStats.budgetBytes,
      texturePoolHits: texStats.hits,
      texturePoolMisses: texStats.misses,
      texturePoolDisposed: texStats.disposed,
      peakUsedBytes: Math.max(this.peakUsedBytes, s.usedBytes),
      peakQueuedLoads: this.peakQueuedLoads,
      inFlightLoadCount: this.inFlightLoads.size,
      queuedLoadCount: this.loadWaiters.length,
      abortedLoads: this.abortedLoads,
      queueRejections: this.queueRejections,
    };
  }
}

export function createAssetManager(options?: MungilAssetManagerOptions | AssetDeviceTier): MungilAssetManager {
  return new MungilAssetManager(options);
}

export const assetManager = new MungilAssetManager();

export function getLazyCoreAssetChecksum(key: string): string {
  return computeChecksum(normalizeAssetKey(key));
}
