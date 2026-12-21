import assert from 'node:assert/strict';
import test from 'node:test';
import { ART_STYLES } from './artStyles.ts';
import {
  ALL_ART_STYLE_IDS,
  applyProceduralArtStyleFilter,
  buildAllArtStyleFilterPreviews,
  resampleRgbaBuffer,
  synthesizeSceneThumbnailRgba,
} from './artStyleFilter.ts';

test('ALL_ART_STYLE_IDS covers every style in ART_STYLES (12 total)', () => {
  const keys = Object.keys(ART_STYLES).sort();
  const list = [...ALL_ART_STYLE_IDS].sort();
  assert.equal(ALL_ART_STYLE_IDS.length, 12);
  assert.deepEqual(list, keys);
});

test('resampleRgbaBuffer downsamples and handles edge buffers safely', () => {
  const srcW = 64;
  const srcH = 64;
  const src = new Uint8ClampedArray(srcW * srcH * 4);
  for (let i = 0; i < srcW * srcH; i++) {
    src[i * 4] = (i * 7) & 0xff;
    src[i * 4 + 1] = (i * 13) & 0xff;
    src[i * 4 + 2] = (i * 19) & 0xff;
    src[i * 4 + 3] = 255;
  }

  const downBilinear = resampleRgbaBuffer(srcW, srcH, src, 32, 24, false);
  assert.equal(downBilinear.width, 32);
  assert.equal(downBilinear.height, 24);
  assert.equal(downBilinear.rgba.length, 32 * 24 * 4);

  const downNearest = resampleRgbaBuffer(srcW, srcH, src, 32, 24, true);
  assert.equal(downNearest.rgba.length, 32 * 24 * 4);

  const undersized = resampleRgbaBuffer(64, 64, new Uint8ClampedArray(4), 16, 16);
  assert.equal(undersized.width, 16);
  assert.equal(undersized.height, 16);
  assert.equal(undersized.rgba.length, 16 * 16 * 4);
});

test('buildAllArtStyleFilterPreviews produces 12 deterministic, distinct filter thumbnails', () => {
  const scene = synthesizeSceneThumbnailRgba('pixel', 72, 54);
  assert.equal(scene.width, 72);
  assert.equal(scene.height, 54);
  assert.equal(scene.rgba.length, 72 * 54 * 4);

  const previewsA = buildAllArtStyleFilterPreviews({
    width: scene.width,
    height: scene.height,
    rgba: scene.rgba,
    previewWidth: 48,
    previewHeight: 36,
  });
  const previewsB = buildAllArtStyleFilterPreviews({
    width: scene.width,
    height: scene.height,
    rgba: scene.rgba,
    previewWidth: 48,
    previewHeight: 36,
  });

  assert.equal(previewsA.length, 12);
  const seenUrls = new Set<string>();
  for (let i = 0; i < previewsA.length; i++) {
    const p = previewsA[i]!;
    assert.equal(p.width, 48);
    assert.equal(p.height, 36);
    assert.equal(p.rgba.length, 48 * 36 * 4);
    assert.ok(p.dataUrl.startsWith('data:image/'), `Expected data URL for ${p.styleId}`);
    assert.equal(p.dataUrl, previewsB[i]!.dataUrl, `Filter ${p.styleId} should be deterministic`);
    seenUrls.add(p.dataUrl);
  }
  assert.equal(seenUrls.size, 12, 'All 12 procedural art filters should produce visually distinct outputs');
});

test('applyProceduralArtStyleFilter renders opaque studio cards even on transparent sprites', () => {
  const transparent = new Uint8ClampedArray(16 * 16 * 4);
  // Paint a single bright sprite center pixel
  const centerIdx = (8 * 16 + 8) * 4;
  transparent[centerIdx] = 245;
  transparent[centerIdx + 1] = 158;
  transparent[centerIdx + 2] = 11;
  transparent[centerIdx + 3] = 255;

  for (const styleId of ALL_ART_STYLE_IDS) {
    const out = applyProceduralArtStyleFilter(16, 16, transparent, styleId);
    assert.equal(out.length, 16 * 16 * 4);
    assert.equal(out[3], 255);
    assert.equal(out[centerIdx + 3], 255);
  }
});

test('resampleRgbaBuffer and applyProceduralArtStyleFilter guard non-finite and oversized dimensions', () => {
  const emptySrc = new Uint8ClampedArray(16);
  const badResample = resampleRgbaBuffer(Number.NaN, 10, emptySrc, Number.POSITIVE_INFINITY, 12);
  assert.equal(badResample.width, 8);
  assert.equal(badResample.height, 12);
  assert.equal(badResample.rgba.length, 8 * 12 * 4);

  const hugeFilter = applyProceduralArtStyleFilter(99999, 16, emptySrc, 'pixel');
  assert.equal(hugeFilter.length, 0);
});
