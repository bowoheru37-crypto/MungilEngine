import assert from 'node:assert/strict';
import test from 'node:test';
import * as imageCompilerModule from './imageAssetCompiler.ts';
import {
  buildImageAssetAtlas,
  compileImageAsset,
  MOVEMENT_ANIMATION_STATES,
} from './imageAssetCompiler.ts';

function png(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  bytes.set([0, 0, 0, 13], 8);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return bytes;
}

function webpVp8x(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(30);
  bytes.set([...new TextEncoder().encode('RIFF')], 0);
  bytes.set([22, 0, 0, 0], 4);
  bytes.set([...new TextEncoder().encode('WEBPVP8X')], 8);
  bytes.set([10, 0, 0, 0], 16);
  bytes[24] = 0;
  const write24 = (offset: number, value: number) => {
    bytes[offset] = (value - 1) & 255;
    bytes[offset + 1] = ((value - 1) >>> 8) & 255;
    bytes[offset + 2] = ((value - 1) >>> 16) & 255;
  };
  write24(24, width);
  write24(27, height);
  return bytes;
}

const source = (id: string, fileName: string, bytes: Uint8Array) => ({ id, fileName, bytes });

test('compiles PNG dimensions and deterministic metadata without allocating decoded pixels', () => {
  const result = compileImageAsset(source('hero', 'hero.png', png(128, 64)), { kind: 'character' });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.asset.width, 128);
  assert.equal(result.asset.height, 64);
  assert.equal(result.asset.frames.length, 1);
  assert.equal(result.asset.byteLength, 24);
  assert.equal(result.asset.suggestedStates.length, MOVEMENT_ANIMATION_STATES.length);
  assert.match(result.asset.checksum, /^[a-f0-9]{8}$/);
});

test('compiles WebP VP8X canvas dimensions', () => {
  const result = compileImageAsset(source('npc', 'npc.webp', webpVp8x(96, 144)), { kind: 'npc' });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.asset.format, 'webp');
    assert.deepEqual([result.asset.width, result.asset.height], [96, 144]);
  }
});

test('sanitizes safe SVG and rejects active content and external references', () => {
  const safe = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="24"><rect width="32" height="24" fill="#fff"/></svg>');
  const accepted = compileImageAsset(source('icon', 'icon.svg', safe), { kind: 'hud' });
  assert.equal(accepted.ok, true);
  if (accepted.ok) assert.ok(accepted.asset.sanitizedSvg?.includes('<rect'));

  for (const svg of [
    '<svg width="10" height="10"><script>alert(1)</script></svg>',
    '<svg width="10" height="10"><image href="https://evil.example/x.png"/></svg>',
    '<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><svg width="10" height="10"/>',
    '<svg width="10" height="10" onload="alert(1)"/>',
    '<svg width="10" height="10"><style>rect{fill:url(https://evil.example)}</style></svg>',
  ]) {
    const rejected = compileImageAsset(source('bad', 'bad.svg', new TextEncoder().encode(svg)), { kind: 'prop' });
    assert.equal(rejected.ok, false, svg);
  }
});

test('slices sprite grids and validates movement state frame ranges', () => {
  const result = compileImageAsset(source('runner', 'runner.png', png(128, 96)), {
    kind: 'character',
    grid: { columns: 4, rows: 3 },
    animations: [
      { state: 'idle', startFrame: 0, endFrame: 3, fps: 6 },
      { state: 'walk', startFrame: 4, endFrame: 7, fps: 10 },
      { state: 'death', startFrame: 8, endFrame: 11, fps: 8 },
    ],
  });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.asset.frames.length, 12);
    assert.deepEqual([result.asset.frames[5]?.x, result.asset.frames[5]?.y], [32, 32]);
    assert.equal(result.asset.animations[2]?.loop, false);
  }

  const invalid = compileImageAsset(source('runner', 'runner.png', png(128, 96)), {
    kind: 'character',
    grid: { columns: 4, rows: 3 },
    animations: [{ state: 'walk', startFrame: 0, endFrame: 12 }],
  });
  assert.equal(invalid.ok, false);
});

test('rejects malformed dimensions, traversal filenames, unsupported extensions and oversized source', () => {
  assert.equal(compileImageAsset(source('../hero', '../hero.png', png(16, 16)), { kind: 'character' }).ok, false);
  assert.equal(compileImageAsset(source('hero', 'hero.jpg', png(16, 16)), { kind: 'character' }).ok, false);
  assert.equal(compileImageAsset(source('hero', 'hero.png', png(0, 16)), { kind: 'character' }).ok, false);
  assert.equal(compileImageAsset(source('hero', 'hero.png', new Uint8Array(32 * 1024 * 1024 + 1)), { kind: 'character' }).ok, false);
});

test('atlas builder reuses the canonical bounded sprite atlas packer', () => {
  const a = compileImageAsset(source('hero', 'hero.png', png(32, 32)), { kind: 'character' });
  const b = compileImageAsset(source('coin', 'coin.png', png(16, 16)), { kind: 'prop' });
  assert.equal(a.ok && b.ok, true);
  if (!a.ok || !b.ok) return;
  const atlas = buildImageAssetAtlas([a.asset, b.asset], { maxSize: 64, maxPages: 1 });
  assert.equal(atlas.ok, true);
  if (atlas.ok) assert.equal(atlas.atlas.frames.length, 2);
});


test('slices decoded RGBA frames, trims transparent margins, and preserves bottom-center pivots', async () => {
  const { sliceRgbaSpriteSheet } = await import('./imageAssetCompiler.ts');
  const rgba = new Uint8Array(4 * 2 * 4);
  // Frame 0 has one opaque pixel at (1, 0); frame 1 remains fully transparent.
  rgba.set([255, 0, 0, 255], (0 * 4 + 1) * 4);
  const sliced = sliceRgbaSpriteSheet(rgba, 4, 2, { columns: 2, rows: 1 });
  assert.equal(sliced.ok, true);
  if (!sliced.ok) return;
  assert.equal(sliced.frames.length, 2);
  assert.deepEqual([sliced.frames[0]?.width, sliced.frames[0]?.height], [1, 1]);
  assert.deepEqual(sliced.frames[0]?.pivot, { x: 0, y: 2 });
  assert.equal(sliced.frames[0]?.rgba.byteLength, 4);
  assert.equal(sliced.frames[1]?.empty, true);
  assert.equal(sliced.outputBytes, 4);
});

test('RGBA slicing rejects malformed dimensions and enforces copied-output memory budget', async () => {
  const { sliceRgbaSpriteSheet } = await import('./imageAssetCompiler.ts');
  const rgba = new Uint8Array(4 * 2 * 4);
  rgba.fill(255);
  assert.equal(sliceRgbaSpriteSheet(rgba, 4, 2, { columns: 2, rows: 1 }, { trimTransparent: false, maxOutputBytes: 1 }).ok, false);
  assert.equal(sliceRgbaSpriteSheet(rgba, 4, 2, { columns: 3, rows: 1 }).ok, false);
  assert.equal(sliceRgbaSpriteSheet(new Uint8Array(3), 4, 2, { columns: 2, rows: 1 }).ok, false);
});


test('rejects MIME mismatches, truncated RIFF containers, and non-fragment SVG references', () => {
  const { compileImageAsset: compile } = requireImageCompilerForSync();
  assert.equal(compile({ id: 'asset', fileName: 'asset.png', mimeType: 'image/webp', bytes: png(8, 8) }, { kind: 'sprite' }).ok, false);
  const truncated = webpVp8x(8, 8).slice(0, 28);
  assert.equal(compile(source('asset', 'asset.webp', truncated), { kind: 'sprite' }).ok, false);
  const relativeSvg = new TextEncoder().encode('<svg width="10" height="10"><image href="../outside.png"/></svg>');
  assert.equal(compile(source('asset', 'asset.svg', relativeSvg), { kind: 'sprite' }).ok, false);
  const stylesheet = new TextEncoder().encode('<?xml version="1.0"?><?xml-stylesheet href="evil.css"?><svg width="10" height="10"/>');
  assert.equal(compile(source('asset', 'asset.svg', stylesheet), { kind: 'sprite' }).ok, false);
});

function requireImageCompilerForSync(): typeof import('./imageAssetCompiler.ts') {
  // Static module namespace is available synchronously in this ESM test file.
  return imageCompilerModule;
}
