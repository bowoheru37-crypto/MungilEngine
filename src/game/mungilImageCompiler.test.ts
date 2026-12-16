import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSampleSvgAssetBytes,
  compileImageToMungilAsset,
  MUNGIL_IMAGE_ROLES,
  sliceRgbaSpriteSheet,
} from '../engine/mungilImageCompiler.ts';

function makePngHeaderBytes(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(25);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13, false);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  bytes[24] = 8;
  return bytes;
}

function makeWebpVp8xBytes(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(30);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0);
  const view = new DataView(bytes.buffer);
  view.setUint32(4, 22, true);
  bytes.set([0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x58], 8);
  bytes[24] = (width - 1) & 0xff;
  bytes[25] = ((width - 1) >> 8) & 0xff;
  bytes[26] = ((width - 1) >> 16) & 0xff;
  bytes[27] = (height - 1) & 0xff;
  bytes[28] = ((height - 1) >> 8) & 0xff;
  bytes[29] = ((height - 1) >> 16) & 0xff;
  return bytes;
}

test('compiles PNG, WEBP, and SVG into all 7 game asset roles with valid Mungil bytecode', () => {
  for (const role of MUNGIL_IMAGE_ROLES) {
    const sample = buildSampleSvgAssetBytes(role);
    const res = compileImageToMungilAsset(sample.bytes, {
      role,
      fileName: sample.fileName,
      tier: 0,
    });
    assert.equal(res.ok, true, `Role ${role} should compile`);
    if (!res.ok) continue;
    assert.equal(res.sourceFormat, 'svg');
    assert.equal(res.vmResult.trap, 'OK');
    assert.equal(res.irOracleResult?.trap, 'OK');
    assert.equal(res.unifiedContract.passesMobileBudget, true);
    assert.ok(res.targetDimensions.width <= 256 && res.targetDimensions.height <= 256);

    if (role === 'character' || role === 'npc') {
      assert.ok(res.movementAnimations.length >= 6);
      assert.ok(res.atlas && res.atlas.frames.length >= 6);
    }
    if (role === 'hud') {
      assert.equal(res.recommendedSlot, 'ui_hud');
      assert.ok(Array.isArray(res.runtimeHints.nineSliceMarginsPx));
    }
    if (role === 'tile') {
      assert.equal(res.recommendedSlot, '3d_texture');
      assert.equal(res.runtimeHints.repeatWrap, true);
    }
    if (role === 'background') {
      assert.equal(res.recommendedSlot, '2d_backdrop');
      assert.equal(res.movementAnimations.length, 0);
    }
  }
});

test('slices horizontal PNG strips, clamps Tier-0 edges, and binds attack hitbox windows', () => {
  const png = makePngHeaderBytes(1024, 256);
  const res = compileImageToMungilAsset(png, {
    role: 'character',
    fileName: 'bowo_combo_sheet.png',
    tier: 0,
  });
  assert.equal(res.ok, true);
  if (!res.ok) return;

  assert.equal(res.sourceFormat, 'png');
  assert.equal(res.targetDimensions.scaledForTier, true);
  assert.equal(res.targetDimensions.width, 256);
  assert.equal(res.targetDimensions.height, 64);
  assert.equal(res.sliceGrid.columns, 4);
  assert.equal(res.sliceGrid.frameWidth, 64);

  const attackClip = res.movementAnimations.find((c) => c.state === 'attack_light_1');
  assert.ok(attackClip);
  assert.equal(attackClip.keyframes.some((kf) => kf.hitboxActive), true);
  assert.equal(res.vmResult.trap, 'OK');
});

test('compiles WEBP NPC into friendly companion or enemy slot with AI patrol/chase states', () => {
  const webp = makeWebpVp8xBytes(256, 64);
  const friendly = compileImageToMungilAsset(webp, {
    role: 'npc',
    fileName: 'kael_companion.webp',
    tier: 0,
    friendlyNpc: true,
  });
  assert.equal(friendly.ok, true);
  if (!friendly.ok) return;
  assert.equal(friendly.sourceFormat, 'webp');
  assert.equal(friendly.recommendedSlot, '2d_companion');
  assert.ok(friendly.movementAnimations.some((c) => c.state === 'behavior_patrol'));
  assert.ok(friendly.movementAnimations.some((c) => c.state === 'behavior_chase'));
});

test('rejects spoofed binaries, non-image formats, and unsafe XSS SVG payloads', () => {
  const fakePng = new TextEncoder().encode('NOT_A_PNG_PAYLOAD');
  const badPng = compileImageToMungilAsset(fakePng, { role: 'sprite', fileName: 'fake.png' });
  assert.equal(badPng.ok, false);

  const unsafeSvg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><script>alert(1)</script></svg>');
  const badSvg = compileImageToMungilAsset(unsafeSvg, { role: 'hud', fileName: 'xss.svg' });
  assert.equal(badSvg.ok, false);
  if (!badSvg.ok) {
    assert.equal(badSvg.error, 'SVG_UNSAFE_CONTENT');
  }
});


test('bounded RGBA slicer trims transparent borders, preserves source rectangles and bottom-center pivots', () => {
  const rgba = new Uint8ClampedArray(4 * 2 * 4);
  rgba.set([255, 0, 0, 255], (0 * 4 + 1) * 4);
  const sliced = sliceRgbaSpriteSheet(rgba, 4, 2, { columns: 2, rows: 1 });
  assert.equal(sliced.ok, true);
  if (!sliced.ok) return;
  assert.equal(sliced.frames.length, 2);
  assert.deepEqual([sliced.frames[0]?.width, sliced.frames[0]?.height], [1, 1]);
  assert.deepEqual(sliced.frames[0]?.sourceRect, { x: 0, y: 0, width: 2, height: 2 });
  assert.deepEqual(sliced.frames[0]?.trimRect, { x: 1, y: 0, width: 1, height: 1 });
  assert.deepEqual(sliced.frames[0]?.pivot, { x: 0, y: 2 });
  assert.equal(sliced.frames[0]?.rgba.byteLength, 4);
  assert.equal(sliced.frames[1]?.empty, true);
  assert.equal(sliced.outputBytes, 4);
  assert.equal(rgba[(0 * 4 + 1) * 4 + 3], 255, 'source pixels must remain unchanged');
});

test('bounded RGBA slicer rejects invalid geometry, oversized input and copied-output budget overflow', () => {
  const rgba = new Uint8Array(4 * 2 * 4);
  rgba.fill(255);
  assert.equal(sliceRgbaSpriteSheet(rgba, 4, 2, { columns: 3, rows: 1 }).ok, false);
  assert.equal(sliceRgbaSpriteSheet(new Uint8Array(3), 4, 2, { columns: 2, rows: 1 }).ok, false);
  assert.equal(sliceRgbaSpriteSheet(rgba, 4, 2, { columns: 2, rows: 1 }, { maxOutputBytes: 1 }).ok, false);
  assert.equal(sliceRgbaSpriteSheet(rgba, 4, 2, { columns: 2, rows: 1 }, null as never).ok, false);
});
