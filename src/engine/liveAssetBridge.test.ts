import assert from 'node:assert/strict';
import test from 'node:test';
import { assetManager } from './assetManager.ts';
import {
  BoundedLiveAssetBridge,
  getLiveBridgeTierLimits,
  LIVE_BRIDGE_MAX_BYTES_TOTAL,
  liveAssetBridge,
} from './liveAssetBridge.ts';

test('getLiveBridgeTierLimits cuts Tier-0 RAM ceiling sharply vs desktop Tier-4', () => {
  const tier0 = getLiveBridgeTierLimits(0);
  const tier1 = getLiveBridgeTierLimits(1);
  const tier4 = getLiveBridgeTierLimits(4);

  assert.equal(tier0.maxBytesTotal, 4 * 1024 * 1024);
  assert.ok(tier0.maxBytesTotal < LIVE_BRIDGE_MAX_BYTES_TOTAL);
  assert.ok(tier0.maxBytesEntries < tier4.maxBytesEntries);
  assert.ok(tier0.maxImageEntries < tier4.maxImageEntries);
  assert.equal(tier0.releaseEncodedImageBytesAfterDecode, true);
  assert.equal(tier1.releaseEncodedImageBytesAfterDecode, true);
  assert.equal(tier4.releaseEncodedImageBytesAfterDecode, false);
  assert.equal(tier4.maxBytesTotal, LIVE_BRIDGE_MAX_BYTES_TOTAL);
});

test('BoundedLiveAssetBridge enforces Tier-0 byte cap, trims down on setTier(0), and reclaims on memory pressure', () => {
  const bridge = new BoundedLiveAssetBridge(undefined, undefined, undefined, 4);
  assert.equal(bridge.getTier(), 4);

  // Fill 5 MiB across 5 assets under Tier-4 (allowed under 24 MiB)
  for (let i = 0; i < 5; i++) {
    bridge.cacheBytes(`asset_${i}`, new Uint8Array(1024 * 1024));
  }
  assert.equal(bridge.getMemoryStats().bytesTotal, 5 * 1024 * 1024);

  // Downgrading to Tier-0 (4 MiB cap) immediately evicts oldest 1 MiB entry
  const downgraded = bridge.setTier(0);
  assert.equal(downgraded.evictedBytesEntries, 1);
  assert.equal(downgraded.bytesFreed, 1024 * 1024);
  assert.equal(bridge.getMemoryStats().bytesTotal, 4 * 1024 * 1024);
  assert.equal(bridge.getMemoryStats().bytesEntries, 4);

  // Moderate trim evicts all unbound entries
  const modTrim = bridge.trimMemoryCache('moderate');
  assert.equal(modTrim.evictedBytesEntries, 4);
  assert.equal(modTrim.bytesFreed, 4 * 1024 * 1024);
  assert.equal(bridge.getMemoryStats().bytesTotal, 0);

  // Critical trim clears everything deterministically
  bridge.cacheBytes('temp_critical', new Uint8Array(64 * 1024));
  const critTrim = bridge.trimMemoryCache('critical');
  assert.equal(critTrim.evictedBytesEntries, 1);
  assert.equal(critTrim.bytesFreed, 64 * 1024);
  assert.equal(bridge.getMemoryStats().bytesTotal, 0);
});

test('assetManager.trimForMemoryPressure automatically reclaims singleton liveAssetBridge cached bytes', () => {
  liveAssetBridge.cacheBytes('transient_bridge_blob', new Uint8Array(128 * 1024));
  assert.ok(liveAssetBridge.getMemoryStats().bytesTotal >= 128 * 1024);

  const report = assetManager.trimForMemoryPressure('moderate');
  assert.ok(report.externalTrimmedEntries >= 1);
  assert.ok(report.externalBytesFreed >= 128 * 1024);
  assert.equal(liveAssetBridge.getMemoryStats().bytesTotal, 0);
});
