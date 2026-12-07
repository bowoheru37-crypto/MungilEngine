import { mpak7AssetCache, prePoolCoreEngineAssets, type Mpak7AssetKind } from './storage.ts';

let prePooled = false;

export const assetManager = {
  ensurePrePooled(): void {
    if (!prePooled) {
      prePoolCoreEngineAssets(mpak7AssetCache);
      prePooled = true;
    }
  },
  putBinaryAsset(key: string, kind: Mpak7AssetKind, data: Uint8Array, width = 64, height = 64) {
    return mpak7AssetCache.put(key, kind, data, { width, height });
  },
  getBinaryAsset(key: string) {
    return mpak7AssetCache.get(key);
  },
  getStats() {
    this.ensurePrePooled();
    const s = mpak7AssetCache.getStats();
    return {
      usedBytes: s.usedBytes,
      budgetBytes: s.budgetBytes,
      totalCount: s.totalCount,
      evictedCount: s.evictedCount,
      pinnedCount: s.pinnedCount,
      prePooledReady: prePooled,
    };
  },
};
