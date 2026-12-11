import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyWorkshopIntake, normalizeWorkshopFileName } from './assetIntake.ts';

const enc = new TextEncoder();

test('intake rejects extension spoofing and malformed media headers', () => {
  assert.equal(classifyWorkshopIntake('fake.png', enc.encode('<html>')), null);
  assert.equal(classifyWorkshopIntake('fake.gif', enc.encode('GIF89a')), null);
  assert.equal(classifyWorkshopIntake('fake.mp4', enc.encode('not a video file')), null);
  assert.equal(classifyWorkshopIntake('fake.webm', enc.encode('not a video file')), null);
  assert.equal(classifyWorkshopIntake('fake.glb', enc.encode('not glb')), null);
  assert.equal(classifyWorkshopIntake('fake.svg', enc.encode('<svg><script/></svg>')), null);
});

test('intake recognizes GIF and WebM signatures', () => {
  assert.deepEqual(classifyWorkshopIntake('loop.gif', enc.encode('GIF89a\x01\x00\x01\x00')), {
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
  assert.equal(normalizeWorkshopFileName('e'.repeat(159) + '\u0301'), null);
  assert.equal(normalizeWorkshopFileName('safe-name.png'), 'safe-name.png');
});
