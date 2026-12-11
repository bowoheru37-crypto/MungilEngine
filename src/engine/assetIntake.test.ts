import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyWorkshopIntake, deduplicateWorkshopIntake, normalizeWorkshopFileName } from './assetIntake.ts';
import { getAssetRegistryPathCollisionKey } from './runtime/assetRegistry.ts';

const enc = new TextEncoder();

const onePixelGif = Uint8Array.from([
  0x47, 0x49, 0x46, 0x38, 0x39, 0x61, // GIF89a
  0x01, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, // 1x1 logical screen
  0x2c, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, // image descriptor
  0x02, 0x02, 0x44, 0x01, 0x00, 0x3b, // LZW data, terminator
]);


test('intake rejects extension spoofing and malformed media headers', () => {
  assert.equal(classifyWorkshopIntake('fake.png', enc.encode('<html>')), null);
  assert.equal(classifyWorkshopIntake('fake.gif', enc.encode('GIF89a')), null);
  assert.equal(classifyWorkshopIntake('fake.mp4', enc.encode('not a video file')), null);
  assert.equal(classifyWorkshopIntake('fake.webm', enc.encode('not a video file')), null);
  assert.equal(classifyWorkshopIntake('fake.glb', enc.encode('not glb')), null);
  assert.equal(classifyWorkshopIntake('fake.svg', enc.encode('<svg><script/></svg>')), null);
});

test('intake recognizes GIF and WebM signatures', () => {
  assert.deepEqual(classifyWorkshopIntake('loop.gif', onePixelGif), {
    category: 'Image', mime: 'image/gif',
  });
  assert.deepEqual(classifyWorkshopIntake('clip.webm', new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0])), {
    category: 'Video', mime: 'video/webm',
  });
});

test('single-file names reject path separators and control characters', () => {
  assert.equal(normalizeWorkshopFileName('../escape.png'), null);
  assert.equal(normalizeWorkshopFileName('folder\\asset.png'), null);
  assert.equal(normalizeWorkshopFileName('bad\nname.png'), null);
  assert.equal(normalizeWorkshopFileName('cafe\u0301.png'), 'café.png');
});

test('archive-relative model and SVG paths validate using their safe basename', () => {
  const glb = new Uint8Array(20);
  glb.set([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 20, 0, 0, 0]);
  assert.deepEqual(classifyWorkshopIntake('models/hero.glb', glb), {
    category: '3D', mime: 'model/gltf-binary',
  });
  const svg = enc.encode('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>');
  assert.deepEqual(classifyWorkshopIntake('ui/icon.svg', svg), {
    category: 'Image', mime: 'image/svg+xml',
  });
});

test('single-file names reject non-portable Windows paths and device names', () => {
  for (const name of ['CON', 'con.txt', 'PRN.png', 'AUX', 'NUL.dat', 'COM1.bin', 'LPT9.log', 'asset:.png', 'trailing.', 'trailing ']) {
    assert.equal(normalizeWorkshopFileName(name), null, name);
  }
  assert.equal(normalizeWorkshopFileName('normal.asset.glb'), 'normal.asset.glb');
});

test('single-file name validation applies the length limit after Unicode normalization', () => {
  const atLimit = normalizeWorkshopFileName('e'.repeat(160) + '\u0301');
  assert.equal(atLimit, 'e'.repeat(159) + 'é');
  assert.equal(atLimit?.length, 160);
  assert.equal(normalizeWorkshopFileName('e'.repeat(161) + '\u0301'), null);
  assert.equal(normalizeWorkshopFileName('safe-name.png'), 'safe-name.png');
});

test('GIF intake rejects oversized canvases, excessive frames and truncated blocks before preview', () => {
  const oversizedCanvas = onePixelGif.slice();
  oversizedCanvas[6] = 0x00;
  oversizedCanvas[7] = 0x10; // 4096
  oversizedCanvas[8] = 0x00;
  oversizedCanvas[9] = 0x10; // 4096; exceeds the decoded-pixel budget
  assert.equal(classifyWorkshopIntake('oversized.gif', oversizedCanvas), null);

  const frame = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 0x01, 0];
  const manyFrames = Uint8Array.from([
    ...onePixelGif.slice(0, 13),
    ...Array.from({ length: 121 }, () => frame).flat(),
    0x3b,
  ]);
  assert.equal(classifyWorkshopIntake('many-frames.gif', manyFrames), null);

  assert.equal(classifyWorkshopIntake('truncated.gif', onePixelGif.slice(0, -2)), null);
});

test('intake deduplicates identical paths and rejects case-fold path collisions without overwriting', () => {
  const original = { path: 'textures/hero.png', bytes: new Uint8Array([1, 2, 3]) };
  const identical = { path: 'textures/hero.png', bytes: new Uint8Array([1, 2, 3]) };
  const casingCollision = { path: 'Textures/Hero.png', bytes: new Uint8Array([9, 9, 9]) };
  const thirdCollision = { path: 'TEXTURES/HERO.PNG', bytes: new Uint8Array([5, 5, 5]) };
  const separate = { path: 'textures/sky.png', bytes: new Uint8Array([4]) };

  const result = deduplicateWorkshopIntake([original, identical, casingCollision, thirdCollision, separate]);
  assert.equal(result.duplicateCount, 1);
  assert.deepEqual(result.conflictingPaths, [
    'textures/hero.png',
    'Textures/Hero.png',
    'TEXTURES/HERO.PNG',
  ]);
  assert.deepEqual(result.accepted, [separate]);
});

test('intake treats Unicode-normalized aliases as a path collision', () => {
  const composed = { path: 'assets/café.png', bytes: new Uint8Array([1]) };
  const decomposed = { path: 'assets/cafe\u0301.png', bytes: new Uint8Array([1]) };
  const result = deduplicateWorkshopIntake([composed, decomposed]);
  assert.equal(result.accepted.length, 0);
  assert.equal(result.conflictingPaths.length, 2);
});


test('asset registry path keys detect case and Unicode normalization collisions', () => {
  assert.equal(
    getAssetRegistryPathCollisionKey('Textures/Café.png'),
    getAssetRegistryPathCollisionKey('textures/café.PNG')
  );
  assert.equal(
    getAssetRegistryPathCollisionKey('Models/SHIP.glb'),
    getAssetRegistryPathCollisionKey('models/ship.GLB')
  );
});
