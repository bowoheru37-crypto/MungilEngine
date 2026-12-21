import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OFFLINE_VIDEO_FPS,
  computeFrameKinematics,
  computeOfflineVideoPlan,
  renderOfflineVideoFrameRgba,
  resolveOfflineRenderDimensions,
} from './offlineVideoAnimator.ts';

test('offline video plan resolves bounded dimensions and detects Product Ad vs Living Portrait modes', () => {
  assert.deepEqual(resolveOfflineRenderDimensions('16:9', '360p'), { width: 640, height: 360 });
  assert.deepEqual(resolveOfflineRenderDimensions('9:16', '360p'), { width: 360, height: 640 });
  assert.deepEqual(resolveOfflineRenderDimensions('16:9', '4k'), { width: 854, height: 480 });

  const productPlan = computeOfflineVideoPlan({
    prompt: 'Dynamic studio product commercial with smooth turntable orbit',
    contentKind: 'product_desc',
    aspectRatio: '16:9',
    durationSec: 5,
    resolution: '360p',
    hasSourceImage: true,
  });
  assert.equal(productPlan.motionMode, 'product_ad');
  assert.equal(productPlan.fps, OFFLINE_VIDEO_FPS);

  const portraitPlan = computeOfflineVideoPlan({
    prompt: 'Bring this character portrait to life with gentle breathing and cloak sway',
    contentKind: 'prompt',
    aspectRatio: '9:16',
    durationSec: 5,
    resolution: '720p',
    hasSourceImage: true,
  });
  assert.equal(portraitPlan.motionMode, 'living_portrait');
  assert.equal(portraitPlan.width, 480);
  assert.equal(portraitPlan.height, 854);
});

test('headless RGBA frame kernel produces distinct finite animated frames for image and text-only modes', () => {
  const plan = computeOfflineVideoPlan({
    prompt: 'Studio product turntable commercial for golden lantern relic',
    contentKind: 'product_desc',
    aspectRatio: '16:9',
    durationSec: 4,
    resolution: '360p',
    hasSourceImage: true,
  });

  // Compact test canvas dimensions sharing identical plan motion
  const compactPlan = { ...plan, width: 160, height: 90 };
  const sprite = new Uint8ClampedArray(16 * 16 * 4);
  for (let i = 0; i < 16 * 16; i += 1) {
    sprite[i * 4] = 240;
    sprite[i * 4 + 1] = 175;
    sprite[i * 4 + 2] = 45;
    sprite[i * 4 + 3] = 255;
  }

  const frameStart = renderOfflineVideoFrameRgba(compactPlan, 0.05, { width: 16, height: 16, rgba: sprite });
  const frameMid = renderOfflineVideoFrameRgba(compactPlan, 0.5, { width: 16, height: 16, rgba: sprite });
  assert.equal(frameStart.length, 160 * 90 * 4);
  assert.equal(frameMid.length, 160 * 90 * 4);

  let diffCount = 0;
  for (let i = 0; i < frameStart.length; i += 4) {
    assert.equal(frameStart[i + 3], 255);
    if (frameStart[i] !== frameMid[i] || frameStart[i + 1] !== frameMid[i + 1]) {
      diffCount += 1;
    }
  }
  assert.ok(diffCount > 100, 'animated frames must visibly evolve over time');

  const kStart = computeFrameKinematics(compactPlan, 0);
  const kMid = computeFrameKinematics(compactPlan, 0.5);
  assert.ok(Number.isFinite(kStart.scaleX) && Number.isFinite(kMid.scaleY));

  const storyPlan = {
    ...computeOfflineVideoPlan({
      prompt: 'Misty mountain sunrise devlog clip',
      contentKind: 'blog_post',
      aspectRatio: '16:9',
      durationSec: 3,
      resolution: '360p',
      hasSourceImage: false,
    }),
    width: 120,
    height: 68,
  };
  const storyFrame = renderOfflineVideoFrameRgba(storyPlan, 0.35, null);
  assert.equal(storyFrame.length, 120 * 68 * 4);
});

test('headline extraction preserves emoji surrogate pairs and frame kernel ignores truncated source rasters', async () => {
  const { extractVideoHeadlineAndSubline } = await import('./offlineVideoAnimator.ts');
  const { headline, subline } = extractVideoHeadlineAndSubline('🎮'.repeat(80));
  assert.equal(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(headline), false);
  assert.equal(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(subline), false);

  const plan = {
    ...computeOfflineVideoPlan({
      prompt: 'Safe bounds test',
      contentKind: 'prompt',
      aspectRatio: '16:9',
      durationSec: 3,
      resolution: '360p',
      hasSourceImage: true,
    }),
    width: 64,
    height: 36,
  };
  const truncated = renderOfflineVideoFrameRgba(plan, 0.25, {
    width: 16,
    height: 16,
    rgba: new Uint8ClampedArray(8), // far shorter than 16 * 16 * 4
  });
  assert.equal(truncated.length, 64 * 36 * 4);
  for (let i = 0; i < truncated.length; i += 4) {
    assert.equal(truncated[i + 3], 255);
  }
});
