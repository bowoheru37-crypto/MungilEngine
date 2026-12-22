import test from 'node:test';
import assert from 'node:assert/strict';
import { LIVE_DIRECTIONAL_SPRITE_ORDER } from './liveAssetBridge.ts';
import { generateHumanoidAsset } from './humanoidGenerator.ts';
import {
  verifyHumanoidMultiViewRig,
  verifyMultiViewRgbaConsistency,
  type MultiViewDirection,
  type MultiViewRgbaFrame,
} from './multiViewConsistency.ts';

function paintSilhouetteFrame(
  direction: MultiViewDirection,
  opts: {
    width?: number;
    height?: number;
    top?: number;
    bottom?: number;
    left?: number;
    right?: number;
    rgb?: readonly [number, number, number];
    stripeRgb?: readonly [number, number, number];
  } = {},
): MultiViewRgbaFrame {
  const width = opts.width ?? 32;
  const height = opts.height ?? 32;
  const top = opts.top ?? 4;
  const bottom = opts.bottom ?? 27;
  const left = opts.left ?? 10;
  const right = opts.right ?? 21;
  const [r, g, b] = opts.rgb ?? [96, 132, 168];
  const [sr, sg, sb] = opts.stripeRgb ?? [210, 180, 110];
  const rgba = new Uint8ClampedArray(width * height * 4);
  const midY = Math.floor((top + bottom) / 2);

  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const idx = (y * width + x) * 4;
      const isHighlight = y < midY;
      rgba[idx] = isHighlight ? sr : r;
      rgba[idx + 1] = isHighlight ? sg : g;
      rgba[idx + 2] = isHighlight ? sb : b;
      rgba[idx + 3] = 255;
    }
  }
  return { direction, width, height, rgba };
}

test('verifyMultiViewRgbaConsistency passes all 5 checks for a consistent 8-direction turnaround', () => {
  const frames = LIVE_DIRECTIONAL_SPRITE_ORDER.map((direction) =>
    paintSilhouetteFrame(direction, {
      left: direction === 'left' || direction === 'right' ? 11 : 10,
      right: direction === 'left' || direction === 'right' ? 20 : 21,
    }),
  );
  const report = verifyMultiViewRgbaConsistency(frames);
  assert.equal(report.passed, true, JSON.stringify(report.checks, null, 2));
  assert.equal(report.coverageCount, 8);
  assert.equal(report.expectedCount, 8);
  assert.deepEqual(report.missingDirections, []);
  assert.deepEqual(
    report.checks.map((c) => c.category),
    ['identity', 'anatomy', 'clothing', 'proportions', 'lighting'],
  );
});

test('verifyMultiViewRgbaConsistency flags missing views, palette drift, lighting drift, and proportion drift', () => {
  // Missing direction fails coverage across checks
  const partial = LIVE_DIRECTIONAL_SPRITE_ORDER.slice(0, 6).map((dir) =>
    paintSilhouetteFrame(dir),
  );
  const partialReport = verifyMultiViewRgbaConsistency(partial);
  assert.equal(partialReport.passed, false);
  assert.equal(partialReport.missingDirections.length, 2);

  // Palette drift fails identity check
  const paletteBad = LIVE_DIRECTIONAL_SPRITE_ORDER.map((dir) =>
    paintSilhouetteFrame(dir, {
      rgb: dir === 'back' ? [250, 20, 20] : [60, 120, 180],
      stripeRgb: dir === 'back' ? [255, 40, 40] : [180, 200, 220],
    }),
  );
  const paletteReport = verifyMultiViewRgbaConsistency(paletteBad);
  assert.equal(paletteReport.checks.find((c) => c.category === 'identity')?.passed, false);

  // Extreme lighting/Notan shift fails lighting check
  const lightingBad = LIVE_DIRECTIONAL_SPRITE_ORDER.map((dir) =>
    paintSilhouetteFrame(dir, {
      rgb: dir === 'back' ? [10, 10, 12] : [230, 230, 225],
      stripeRgb: dir === 'back' ? [18, 18, 22] : [245, 245, 240],
    }),
  );
  const lightingReport = verifyMultiViewRgbaConsistency(lightingBad);
  assert.equal(lightingReport.checks.find((c) => c.category === 'lighting')?.passed, false);

  // Proportion height jump fails proportions & clothing symmetry checks
  const propBad = LIVE_DIRECTIONAL_SPRITE_ORDER.map((dir) =>
    paintSilhouetteFrame(dir, {
      top: dir === 'back' ? 14 : 3,
      bottom: dir === 'back' ? 28 : 28,
    }),
  );
  const propReport = verifyMultiViewRgbaConsistency(propBad);
  assert.equal(propReport.checks.find((c) => c.category === 'proportions')?.passed, false);
  assert.equal(propReport.checks.find((c) => c.category === 'clothing')?.passed, false);
});

test('verifyHumanoidMultiViewRig passes bilateral symmetry, bone count, and Loomis metrics on generated humanoid', () => {
  const asset = generateHumanoidAsset({
    prompt: 'adult lantern guardian knight in bronze armor',
    seed: 2026,
  });
  const rigReport = verifyHumanoidMultiViewRig(asset);
  assert.equal(rigReport.passed, true, JSON.stringify(rigReport.checks, null, 2));
  assert.ok(rigReport.boneCount >= 20);
  assert.ok(rigReport.maxSymmetryErrorMeters <= 0.015);
  asset.dispose();
});
