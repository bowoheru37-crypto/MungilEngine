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

test('ALL_ART_STYLE_IDS covers every style in ART_STYLES (13 total)', () => {
  const keys = Object.keys(ART_STYLES).sort();
  const list = [...ALL_ART_STYLE_IDS].sort();
  assert.equal(ALL_ART_STYLE_IDS.length, keys.length);
  assert.equal(Object.isFrozen(ALL_ART_STYLE_IDS), true);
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

test('buildAllArtStyleFilterPreviews produces 13 deterministic, distinct filter thumbnails', () => {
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

  assert.equal(previewsA.length, 13);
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
  assert.equal(seenUrls.size, 13, 'All 13 procedural art filters should produce visually distinct outputs');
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


test('continuous procedural scene renderers are deterministic and style-independent', async () => {
  const { renderProceduralScene } = await import('./artStyleFilter.ts');
  const scene = { subject: 'mountain' as const, seed: 9182, mood: 'warm' as const };
  const styles = ['vector', 'painterly', 'watercolor', 'realistic-nature', 'pixel'] as const;
  const results = styles.map((style) => renderProceduralScene({ scene, style, width: 64, height: 48 }));
  assert.equal(results.length, 5);
  for (let index = 0; index < results.length; index += 1) {
    const result = results[index]!;
    assert.equal(result.rgba.length, 64 * 48 * 4);
    assert.equal(result.colorField, 'continuous-v1');
    assert.equal(result.sceneSeed, scene.seed);
    assert.equal(result.style, styles[index]);
    assert.ok(result.rgba.every((channel) => Number.isFinite(channel) && channel >= 0 && channel <= 255));
    const repeated = renderProceduralScene({ scene, style: styles[index]!, width: 64, height: 48 });
    assert.deepEqual(result.rgba, repeated.rgba);
  }
  const signatures = new Set(results.map((result) => Array.from(result.rgba.slice(0, 64 * 48 * 4)).join(',')));
  assert.equal(signatures.size, styles.length, 'Each renderer must produce a distinct output');
});

test('continuous scene renderer validates dimensions, scene metadata and style', async () => {
  const { renderProceduralScene } = await import('./artStyleFilter.ts');
  const scene = { subject: 'forest' as const, seed: 7 };
  assert.throws(() => renderProceduralScene({ scene, style: 'vector', width: 0, height: 64 }), /DIMENSIONS_OUT_OF_RANGE/);
  assert.throws(() => renderProceduralScene({ scene, style: 'vector', width: 769, height: 64 }), /DIMENSIONS_OUT_OF_RANGE/);
  assert.throws(() => renderProceduralScene({ scene: { subject: 'forest', seed: Number.NaN }, style: 'vector' }), /SAFE_INTEGER_SEED/);
  assert.throws(() => renderProceduralScene({ scene: { subject: 'forest', seed: 7, horizon: 0.1 }, style: 'vector' }), /HORIZON_OUT_OF_RANGE/);
  assert.throws(() => renderProceduralScene({ scene, style: 'not-a-style' as never }), /STYLE_UNSUPPORTED/);
});

test('continuous scene renderer keeps non-pixel profiles independent from pixel quantization', async () => {
  const { renderProceduralScene } = await import('./artStyleFilter.ts');
  const scene = { subject: 'beach' as const, seed: 77, mood: 'cool' as const };
  const pixel = renderProceduralScene({ scene, style: 'pixel', width: 72, height: 72 });
  for (const style of ['vector', 'painterly', 'watercolor', 'realistic-nature'] as const) {
    const output = renderProceduralScene({ scene, style, width: 72, height: 72 });
    assert.notDeepEqual(output.rgba, pixel.rgba, style + ' must not fall back to the pixel renderer');
    assert.equal(output.rgba[3], 255);
  }
});
