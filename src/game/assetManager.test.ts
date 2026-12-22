import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  ASSET_TIER_POLICIES,
  clampDimensionsToTier,
  createAssetManager,
  TexturePool,
} from '../engine/assetManager';
import { Mpak7BinaryAssetCache, planVaultLruEvictions } from '../engine/storage';

test('assetManager registers core assets lazily with zero startup binary allocation and materializes on demand', () => {
  const manager = createAssetManager({
    tier: 0,
    cache: new Mpak7BinaryAssetCache(),
  });

  manager.ensurePrePooled();
  const initialStats = manager.getStats();
  assert.equal(initialStats.tier, 0);
  assert.equal(initialStats.prePooledReady, true);
  assert.equal(initialStats.lazyRegisteredCount, 6);
  assert.equal(initialStats.materializedCount, 0);
  assert.equal(initialStats.usedBytes, 0);
  assert.equal(initialStats.budgetBytes, ASSET_TIER_POLICIES[0].maxAssetMemoryBytes);

  // Accessing one asset materializes only that entry.
  const btn = manager.getBinaryAsset('ui/button_primary.mpak7');
  assert.ok(btn);
  assert.equal(btn.width, 128);
  assert.equal(btn.height, 48);

  const afterOne = manager.getStats();
  assert.equal(afterOne.materializedCount, 1);
  assert.equal(afterOne.lazyLoads, 1);
  assert.ok(afterOne.usedBytes > 0);

  // Second access serves from MPAK7 cache without re-running factory.
  const cachedBtn = manager.getBinaryAsset('ui/button_primary.mpak7');
  assert.ok(cachedBtn);
  const afterTwo = manager.getStats();
  assert.equal(afterTwo.lazyLoads, 1);
  assert.equal(afterTwo.cacheHits, 1);
});

test('assetManager deduplicates concurrent async lazy loads and bounds concurrency for Tier-0', async () => {
  const manager = createAssetManager({
    tier: 0,
    cache: new Mpak7BinaryAssetCache(),
  });

  let factoryInvocations = 0;
  let concurrent = 0;
  let peakConcurrent = 0;

  manager.registerLazyAsset({
    key: 'textures/hero_albedo.mpak7',
    kind: 'texture',
    width: 128,
    height: 128,
    load: async () => {
      factoryInvocations += 1;
      await new Promise((r) => setTimeout(r, 15));
      return new Uint8Array([10, 20, 30, 40]);
    },
  });

  for (let i = 0; i < 4; i++) {
    manager.registerLazyAsset({
      key: `sprites/npc_${i}.mpak7`,
      kind: 'sprite',
      width: 64,
      height: 64,
      load: async () => {
        concurrent += 1;
        peakConcurrent = Math.max(peakConcurrent, concurrent);
        await new Promise((r) => setTimeout(r, 15));
        concurrent -= 1;
        return new Uint8Array([i + 1, 2, 3, 4]);
      },
    });
  }

  // Concurrent calls for the exact same key share one promise.
  const [a, b, c] = await Promise.all([
    manager.loadAsset('textures/hero_albedo.mpak7'),
    manager.loadAsset('textures/hero_albedo.mpak7'),
    manager.loadAsset('textures/hero_albedo.mpak7'),
  ]);
  assert.ok(a && b && c);
  assert.equal(factoryInvocations, 1);

  // Bounded concurrency <= Tier-0 limit (2).
  await Promise.all([
    manager.loadAsset('sprites/npc_0.mpak7'),
    manager.loadAsset('sprites/npc_1.mpak7'),
    manager.loadAsset('sprites/npc_2.mpak7'),
    manager.loadAsset('sprites/npc_3.mpak7'),
  ]);
  assert.ok(peakConcurrent <= ASSET_TIER_POLICIES[0].maxConcurrentLoads);

  // Path traversal keys are rejected cleanly.
  assert.throws(() => manager.getBinaryAsset('../etc/passwd'), /Unsafe asset key/);
});

test('assetManager enforces Tier-0 memory caps and preserves retained assets across unloadUnused()', () => {
  const manager = createAssetManager({
    tier: 0,
    cache: new Mpak7BinaryAssetCache(64 * 1024 * 1024, 48 * 1024 * 1024),
  });

  // Oversized asset above Tier-0 48 MiB cap is rejected immediately.
  assert.throws(
    () => manager.putBinaryAsset('textures/giant.mpak7', 'texture', new Uint8Array(64), 2048, 2048, {
      declaredSizeBytes: 50 * 1024 * 1024,
    }),
    /Tier-0 memory budget/,
  );

  manager.putBinaryAsset('textures/keep_me.mpak7', 'texture', new Uint8Array([1, 2, 3, 4]), 64, 64);
  manager.putBinaryAsset('textures/drop_me.mpak7', 'texture', new Uint8Array([5, 6, 7, 8]), 64, 64);
  manager.retainAsset('textures/keep_me.mpak7');

  const freed = manager.unloadUnused();
  assert.equal(freed, 1);
  assert.ok(manager.getBinaryAsset('textures/keep_me.mpak7'));
  assert.equal(manager.getBinaryAsset('textures/drop_me.mpak7'), null);

  manager.releaseAsset('textures/keep_me.mpak7');
  assert.equal(manager.unloadUnused(), 1);
  assert.equal(manager.getStats().totalCount, 0);
});

test('TexturePool scales Tier-0 dimensions, reuses idle DataTextures/buffers without reallocation, and disposes on trim', () => {
  let fakeTime = 1_000;
  const pool = new TexturePool(ASSET_TIER_POLICIES[0], () => fakeTime);

  const clamped = clampDimensionsToTier(1024, 512, ASSET_TIER_POLICIES[0].maxTextureDimension);
  assert.deepEqual(clamped, { width: 256, height: 128, scaled: true });

  // Acquire a 512x512 procedural texture on Tier-0 -> automatically clamped to 256x256 and anisotropy capped to 1.
  const first = pool.acquireDataTexture({
    width: 512,
    height: 512,
    colorSpace: THREE.SRGBColorSpace,
    kind: 'albedo',
    anisotropy: 8,
    fillPixels: (buf) => {
      buf[0] = 200;
      buf[3] = 255;
    },
  });

  assert.equal(first.width, 256);
  assert.equal(first.height, 256);
  assert.equal(first.reusedFromPool, false);
  assert.equal(first.texture.anisotropy, 1);
  assert.equal(first.texture.colorSpace, THREE.SRGBColorSpace);
  assert.equal(first.buffer[0], 200);

  const firstTextureRef = first.texture;
  const firstBufferRef = first.buffer;

  // Release -> enters idle pool.
  first.release();
  first.release(); // Idempotent release
  assert.equal(pool.getStats().activeCount, 0);
  assert.equal(pool.getStats().idleCount, 1);

  // Re-acquire matching dimensions & colorSpace -> exact pool reuse with zero heap reallocation.
  const second = pool.acquireDataTexture({
    width: 512,
    height: 512,
    colorSpace: THREE.SRGBColorSpace,
    kind: 'albedo',
    fillPixels: (buf) => {
      buf[0] = 42;
    },
  });
  assert.equal(second.reusedFromPool, true);
  assert.equal(second.texture, firstTextureRef);
  assert.equal(second.buffer, firstBufferRef);
  assert.equal(second.buffer[0], 42);
  assert.equal(pool.getStats().hits, 1);
  assert.equal(pool.getStats().misses, 1);

  second.release();

  // Idle trim evicts old entries cleanly after maxIdleAgeMs.
  fakeTime += ASSET_TIER_POLICIES[0].maxIdleAgeMs + 100;
  const trimmed = pool.trimIdle();
  assert.equal(trimmed, 1);
  assert.equal(pool.getStats().idleCount, 0);
  assert.equal(pool.getStats().usedBytes, 0);
  assert.equal(pool.getStats().disposed, 1);

  // RGBA pixel buffer pooling works headless without Three.js allocation too.
  const bufA = pool.acquireRgbaBuffer(64, 64, { kind: 'sprite' });
  const rawArr = bufA.buffer;
  bufA.release();
  const bufB = pool.acquireRgbaBuffer(64, 64, { kind: 'sprite' });
  assert.equal(bufB.reusedFromPool, true);
  assert.equal(bufB.buffer, rawArr);
  bufB.release();
  pool.disposeAll();
});

test('createGroundNaturePbrTextureSet reuses pooled DataTextures across scene dispose and remount', async () => {
  const { createGroundNaturePbrTextureSet } = await import('../engine/proceduralPbrTextures');
  const { assetManager } = await import('../engine/assetManager');

  const prevTier = assetManager.getTier();
  assetManager.resetForTesting();
  assetManager.setTier(0);

  const mockRenderer = {
    capabilities: { getMaxAnisotropy: () => 4 },
  } as unknown as THREE.WebGLRenderer;

  try {
    const first = createGroundNaturePbrTextureSet(mockRenderer, {
      size: 64,
      anisotropy: 4,
      respectTierCap: true,
    });
    assert.equal(first.albedoMap.anisotropy, 1, 'Tier-0 caps anisotropy to 1');
    const firstAlbedo = first.albedoMap;
    const firstNormal = first.normalMap;
    first.dispose();

    const hitsBefore = assetManager.getStats().texturePoolHits;
    const second = createGroundNaturePbrTextureSet(mockRenderer, {
      size: 64,
      anisotropy: 4,
      respectTierCap: true,
    });
    assert.equal(second.albedoMap, firstAlbedo);
    assert.equal(second.normalMap, firstNormal);
    assert.ok(assetManager.getStats().texturePoolHits >= hitsBefore + 3);
    second.dispose();
  } finally {
    assetManager.resetForTesting();
    assetManager.setTier(prevTier);
  }
});

test('Mpak7 keys/peek preserve LRU order, trimForMemoryPressure frees assets, and planVaultLruEvictions enforces cumulative cap', () => {
  const cache = new Mpak7BinaryAssetCache(4 * 1024 * 1024, 2 * 1024 * 1024);
  const manager = createAssetManager({ tier: 0, cache });

  manager.putBinaryAsset('sprites/a.mpak7', 'sprite', new Uint8Array([1, 2]), 32, 32);
  manager.putBinaryAsset('sprites/b.mpak7', 'sprite', new Uint8Array([3, 4]), 32, 32, { pinned: true });
  manager.putBinaryAsset('sprites/c.mpak7', 'sprite', new Uint8Array([5, 6]), 32, 32);
  manager.retainAsset('sprites/c.mpak7');

  // peek() and keys() must not alter LRU insertion order (a -> b -> c)
  assert.deepEqual(cache.keys(), ['sprites/a.mpak7', 'sprites/b.mpak7', 'sprites/c.mpak7']);
  const peekedA = cache.peek('sprites/a.mpak7');
  assert.ok(peekedA);
  assert.deepEqual(cache.keys(), ['sprites/a.mpak7', 'sprites/b.mpak7', 'sprites/c.mpak7']);

  // Allocate idle pooled texture
  const tex = manager.acquireDataTexture({ width: 64, height: 64, kind: 'ui' });
  tex.release();
  assert.equal(manager.texturePool.getStats().idleCount, 1);

  // Moderate pressure evicts unpinned zero-ref assets (a) but preserves pinned (b) & retained (c)
  const modTrim = manager.trimForMemoryPressure('moderate');
  assert.equal(modTrim.unloadedAssets, 1);
  assert.equal(cache.has('sprites/a.mpak7'), false);
  assert.equal(cache.has('sprites/b.mpak7'), true);
  assert.equal(cache.has('sprites/c.mpak7'), true);

  // Critical pressure evicts remaining zero-ref assets including pinned (b) and drains idle textures
  const critTrim = manager.trimForMemoryPressure('critical');
  assert.ok(critTrim.unloadedAssets >= 1);
  assert.equal(cache.has('sprites/b.mpak7'), false);
  assert.equal(cache.has('sprites/c.mpak7'), true);
  assert.equal(manager.texturePool.getStats().idleCount, 0);

  // planVaultLruEvictions enforces maxBytes, evicts oldest unpinned first, then oldest pinned if required
  const maxBytes = 1024 * 1024;
  const plan = planVaultLruEvictions(
    [
      { id: 'pinned_old', byteLength: 400_000, lastAccessedAt: 100, pinned: true },
      { id: 'unpinned_old', byteLength: 450_000, lastAccessedAt: 200, pinned: false },
      { id: 'unpinned_new', byteLength: 300_000, lastAccessedAt: 500, pinned: false },
    ],
    'incoming',
    300_000,
    maxBytes,
  );
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.evictIds, ['unpinned_old']);
  assert.equal(plan.projectedTotalBytes, 1_000_000);
  assert.ok(plan.projectedTotalBytes <= maxBytes);

  // When unpinned evictions are not enough, pinned entries are evicted oldest-first
  const hardPlan = planVaultLruEvictions(
    [
      { id: 'pinned_oldest', byteLength: 500_000, lastAccessedAt: 50, pinned: true },
      { id: 'pinned_newer', byteLength: 400_000, lastAccessedAt: 300, pinned: true },
    ],
    'big_incoming',
    600_000,
    maxBytes,
  );
  assert.equal(hardPlan.ok, true);
  assert.deepEqual(hardPlan.evictIds, ['pinned_oldest']);
  assert.equal(hardPlan.projectedTotalBytes, 1_000_000);

  // Single asset larger than maxBytes is rejected cleanly
  const tooLarge = planVaultLruEvictions([], 'huge', maxBytes + 1, maxBytes);
  assert.equal(tooLarge.ok, false);
});

test('assetManager bounds Tier-0 load queue, supports AbortSignal cancellation, and records peak streaming metrics', async () => {
  const manager = createAssetManager({
    tier: 0,
    cache: new Mpak7BinaryAssetCache(8 * 1024 * 1024, 4 * 1024 * 1024),
  });

  const blockers: Array<() => void> = [];
  const totalSpecs = ASSET_TIER_POLICIES[0].maxConcurrentLoads + ASSET_TIER_POLICIES[0].maxQueuedLoads + 2;
  for (let i = 0; i < totalSpecs; i++) {
    manager.registerLazyAsset({
      key: `stream/item_${i}.mpak7`,
      kind: 'sprite',
      width: 32,
      height: 32,
      load: () => new Promise<Uint8Array>((resolve) => {
        blockers.push(() => resolve(new Uint8Array([i, 1, 2, 3])));
      }),
    });
  }

  // Fill active slots (2) + entire Tier-0 waiter queue (8)
  const accepted: Array<Promise<unknown>> = [];
  for (let i = 0; i < ASSET_TIER_POLICIES[0].maxConcurrentLoads + ASSET_TIER_POLICIES[0].maxQueuedLoads; i++) {
    accepted.push(manager.loadAsset(`stream/item_${i}.mpak7`));
  }

  // Next queued request beyond Tier-0 maxQueuedLoads (8) must reject cleanly with ASSET_LOAD_QUEUE_FULL
  await assert.rejects(
    manager.loadAsset(`stream/item_${totalSpecs - 2}.mpak7`),
    /ASSET_LOAD_QUEUE_FULL/,
  );

  // Abort a pre-aborted call cleanly
  const preAborted = new AbortController();
  preAborted.abort();
  await assert.rejects(
    manager.loadAsset(`stream/item_${totalSpecs - 1}.mpak7`, { signal: preAborted.signal }),
    (err: unknown) => err instanceof Error && err.name === 'AbortError',
  );

  // Release all blocked loads with a bounded safety loop
  for (let tick = 0; tick < 50; tick++) {
    while (blockers.length > 0) {
      blockers.shift()?.();
    }
    await new Promise((r) => setTimeout(r, 5));
    if (blockers.length === 0 && manager.getStats().inFlightLoadCount === 0) break;
  }
  await Promise.all(accepted);

  // Key that previously hit ASSET_LOAD_QUEUE_FULL must NOT stay stuck in inFlightLoads
  const retryPromise = manager.loadAsset(`stream/item_${totalSpecs - 2}.mpak7`);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(blockers.length, 1);
  blockers.shift()?.();
  const retryEntry = await retryPromise;
  assert.ok(retryEntry);


  const stats = manager.getStats();
  assert.equal(stats.queueRejections, 1);
  assert.equal(stats.abortedLoads, 1);
  assert.equal(stats.peakQueuedLoads, ASSET_TIER_POLICIES[0].maxQueuedLoads);
  assert.ok(stats.peakUsedBytes > 0);
  assert.equal(stats.queuedLoadCount, 0);
  assert.equal(stats.inFlightLoadCount, 0);
});

test('assetManager prefetchAssets respects maxBytes headroom and trimForMemoryPressure invokes external trim hooks', async () => {
  const manager = createAssetManager({
    tier: 0,
    cache: new Mpak7BinaryAssetCache(8 * 1024 * 1024, 4 * 1024 * 1024),
  });

  manager.registerLazyAsset({
    key: 'stream/small_a.mpak7',
    kind: 'sprite',
    declaredSizeBytes: 512,
    load: async () => new Uint8Array(64),
  });
  manager.registerLazyAsset({
    key: 'stream/huge_b.mpak7',
    kind: 'texture',
    declaredSizeBytes: 4096,
    load: async () => new Uint8Array(128),
  });
  manager.registerLazyAsset({
    key: 'stream/small_c.mpak7',
    kind: 'sprite',
    declaredSizeBytes: 512,
    load: async () => new Uint8Array(64),
  });

  const prefetched = await manager.prefetchAssets(
    ['stream/small_a.mpak7', 'stream/huge_b.mpak7', 'stream/small_c.mpak7'],
    { maxCount: 3, maxBytes: 1200 },
  );
  assert.equal(prefetched, 2);
  assert.equal(manager.cache.has('stream/small_a.mpak7'), true);
  assert.equal(manager.cache.has('stream/huge_b.mpak7'), false);
  assert.equal(manager.cache.has('stream/small_c.mpak7'), true);

  let hookLevel: string | null = null;
  const unsub = manager.registerMemoryPressureTrimHook((level) => {
    hookLevel = level;
    return { evictedEntries: 3, bytesFreed: 2048 };
  });

  const trim = manager.trimForMemoryPressure('moderate');
  assert.equal(hookLevel, 'moderate');
  assert.equal(trim.unloadedAssets, 2);
  assert.equal(trim.externalTrimmedEntries, 3);
  assert.equal(trim.externalBytesFreed, 2048);
  assert.equal(trim.bytesFreed, 512 + 512 + 2048);

  unsub();
  hookLevel = null;
  manager.trimForMemoryPressure('critical');
  assert.equal(hookLevel, null);
});
