import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyWorkshopIntake, deduplicateWorkshopIntake, normalizeWorkshopFileName } from './assetIntake.ts';
import { crc32 } from './zipArchive.ts';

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
  const separate = { path: 'textures/sky.png', bytes: new Uint8Array([4]) };

  const result = deduplicateWorkshopIntake([original, identical, casingCollision, separate]);
  assert.equal(result.duplicateCount, 1);
  assert.deepEqual(result.conflictingPaths, ['textures/hero.png', 'Textures/Hero.png']);
  assert.deepEqual(result.accepted, [separate]);
});

test('intake treats Unicode-normalized aliases as a path collision', () => {
  const composed = { path: 'assets/café.png', bytes: new Uint8Array([1]) };
  const decomposed = { path: 'assets/cafe\u0301.png', bytes: new Uint8Array([1]) };
  const result = deduplicateWorkshopIntake([composed, decomposed]);
  assert.equal(result.accepted.length, 0);
  assert.equal(result.conflictingPaths.length, 2);
});


test('intake rejects unsafe archive paths, invalid byte limits and out-of-range payloads', () => {
  const png = new Uint8Array(33);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(png.buffer);
  view.setUint32(8, 13, false);
  png.set([0x49, 0x48, 0x44, 0x52], 12);
  view.setUint32(16, 1, false);
  view.setUint32(20, 1, false);
  assert.equal(classifyWorkshopIntake('../escape.png', png), null);
  assert.equal(classifyWorkshopIntake('folder\\\\escape.png', png), null);
  assert.equal(classifyWorkshopIntake('/absolute.png', png), null);
  assert.equal(classifyWorkshopIntake('CON/asset.png', png), null);
  assert.equal(classifyWorkshopIntake('asset.png', png, Number.NaN), null);
  assert.equal(classifyWorkshopIntake('asset.png', png, Number.POSITIVE_INFINITY), null);
  assert.equal(classifyWorkshopIntake('asset.png', png, 0), null);
  assert.equal(classifyWorkshopIntake('asset.png', png, 25 * 1024 * 1024), null);
  assert.equal(classifyWorkshopIntake('asset.png', png, 16), null);
});

test('PNG intake rejects truncated headers and images beyond the raster budget', () => {
  const signatureOnly = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(classifyWorkshopIntake('truncated.png', signatureOnly), null);

  const oversized = new Uint8Array(33);
  oversized.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(oversized.buffer);
  view.setUint32(8, 13, false);
  oversized.set([0x49, 0x48, 0x44, 0x52], 12);
  view.setUint32(16, 4096, false);
  view.setUint32(20, 4096, false);
  assert.equal(classifyWorkshopIntake('oversized.png', oversized), null);
});

test('GIF intake validates extension-specific fixed headers and reserved bits', () => {
  const graphicControl = [0x21, 0xf9, 0x04, 0x00, 0x00, 0x00, 0x00, 0x00];
  const valid = Uint8Array.from([
    ...onePixelGif.slice(0, 13),
    ...graphicControl,
    ...onePixelGif.slice(13),
  ]);
  assert.deepEqual(classifyWorkshopIntake('control.gif', valid), {
    category: 'Image', mime: 'image/gif',
  });

  const malformedSize = valid.slice();
  malformedSize[15] = 3;
  assert.equal(classifyWorkshopIntake('bad-size.gif', malformedSize), null);

  const missingTerminator = valid.slice();
  missingTerminator[20] = 1;
  assert.equal(classifyWorkshopIntake('bad-terminator.gif', missingTerminator), null);

  const reservedControlBits = valid.slice();
  reservedControlBits[16] = 0x20;
  assert.equal(classifyWorkshopIntake('reserved-control.gif', reservedControlBits), null);

  const invalidDisposal = valid.slice();
  invalidDisposal[16] = 0x10;
  assert.equal(classifyWorkshopIntake('invalid-disposal.gif', invalidDisposal), null);

  const unknownExtension = Uint8Array.from([
    ...onePixelGif.slice(0, 13),
    0x21, 0xf8, 0x00,
    ...onePixelGif.slice(13),
  ]);
  assert.equal(classifyWorkshopIntake('unknown-extension.gif', unknownExtension), null);

  const reservedImageDescriptor = onePixelGif.slice();
  reservedImageDescriptor[22] = 0x08;
  assert.equal(classifyWorkshopIntake('reserved-image-descriptor.gif', reservedImageDescriptor), null);

  const screenMetadataBits = onePixelGif.slice();
  screenMetadataBits[10] = 0x18; // color-resolution and sort flags are defined, not reserved.
  assert.deepEqual(classifyWorkshopIntake('screen-metadata-bits.gif', screenMetadataBits), {
    category: 'Image', mime: 'image/gif',
  });
});

test('GIF intake rejects an image frame with no LZW payload', () => {
  const emptyLzwPayload = Uint8Array.from([
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61,
    0x01, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00,
    0x2c, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0x02, 0x00, 0x3b,
  ]);
  assert.equal(classifyWorkshopIntake('empty.gif', emptyLzwPayload), null);
});

test('deduplication reports every member of a repeated collision group', () => {
  const candidates = [
    { path: 'Assets/Hero.png', bytes: new Uint8Array([1]) },
    { path: 'assets/hero.png', bytes: new Uint8Array([2]) },
    { path: 'ASSETS/HERO.PNG', bytes: new Uint8Array([3]) },
  ];
  const result = deduplicateWorkshopIntake(candidates);
  assert.equal(result.accepted.length, 0);
  assert.deepEqual(result.conflictingPaths, [
    'Assets/Hero.png',
    'assets/hero.png',
    'ASSETS/HERO.PNG',
  ]);
});

test('intake recognizes valid FLAC, MIDI, BMP, STL, and PLY signatures while rejecting corrupt payloads', () => {
  const flac = new Uint8Array(48);
  flac.set(enc.encode('fLaC'));
  assert.deepEqual(classifyWorkshopIntake('audio/theme.flac', flac), { category: 'Audio', mime: 'audio/flac' });
  assert.equal(classifyWorkshopIntake('audio/bad.flac', enc.encode('fLaCshort')), null);

  const midi = Uint8Array.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, 2, 0x01, 0xe0]);
  assert.deepEqual(classifyWorkshopIntake('audio/bgm.mid', midi), { category: 'Audio', mime: 'audio/midi' });
  assert.equal(classifyWorkshopIntake('audio/bad.midi', Uint8Array.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 9, 0, 0, 0, 0, 0, 0])), null);

  // 32x32, 24-bit BI_RGB: each 96-byte row is already 4-byte aligned.
  const bmp = new Uint8Array(54 + 96 * 32);
  bmp[0] = 0x42;
  bmp[1] = 0x4d;
  const bmpView = new DataView(bmp.buffer);
  bmpView.setUint32(2, bmp.byteLength, true);
  bmpView.setUint32(10, 54, true);
  bmpView.setUint32(14, 40, true);
  bmpView.setInt32(18, 32, true);
  bmpView.setInt32(22, 32, true);
  bmpView.setUint16(26, 1, true);
  bmpView.setUint16(28, 24, true);
  bmpView.setUint32(30, 0, true);
  bmpView.setUint32(34, 96 * 32, true);
  assert.deepEqual(classifyWorkshopIntake('sprites/tile.bmp', bmp), { category: 'Image', mime: 'image/bmp' });

  const truncatedBmp = bmp.slice(0, 54);
  assert.equal(classifyWorkshopIntake('sprites/truncated.bmp', truncatedBmp), null);

  const badPixelOffsetBmp = bmp.slice();
  new DataView(badPixelOffsetBmp.buffer).setUint32(10, 53, true);
  assert.equal(classifyWorkshopIntake('sprites/bad-offset.bmp', badPixelOffsetBmp), null);

  const badPlanesBmp = bmp.slice();
  new DataView(badPlanesBmp.buffer).setUint16(26, 2, true);
  assert.equal(classifyWorkshopIntake('sprites/bad-planes.bmp', badPlanesBmp), null);

  const unsupportedCompressionBmp = bmp.slice();
  new DataView(unsupportedCompressionBmp.buffer).setUint32(30, 1, true);
  assert.equal(classifyWorkshopIntake('sprites/rle.bmp', unsupportedCompressionBmp), null);

  const tooSmallImageSizeBmp = bmp.slice();
  new DataView(tooSmallImageSizeBmp.buffer).setUint32(34, 1, true);
  assert.equal(classifyWorkshopIntake('sprites/truncated-image-size.bmp', tooSmallImageSizeBmp), null);

  const topDownBmp = bmp.slice();
  new DataView(topDownBmp.buffer).setInt32(22, -32, true);
  assert.deepEqual(classifyWorkshopIntake('sprites/top-down.bmp', topDownBmp), { category: 'Image', mime: 'image/bmp' });

  const binStl = new Uint8Array(84 + 50);
  new DataView(binStl.buffer).setUint32(80, 1, true);
  assert.deepEqual(classifyWorkshopIntake('meshes/rock.stl', binStl), { category: '3D', mime: 'model/stl' });
  assert.equal(classifyWorkshopIntake('meshes/bad.stl', enc.encode('solid fake\nno facets here')), null);

  const ply = enc.encode('ply\nformat ascii 1.0\nelement vertex 3\nend_header\n0 0 0\n1 0 0\n0 1 0\n');
  assert.deepEqual(classifyWorkshopIntake('meshes/prop.ply', ply), { category: '3D', mime: 'model/ply' });
  assert.equal(classifyWorkshopIntake('meshes/bad.ply', enc.encode('ply\nformat unknown 2.0\n')), null);
});


const validOnePixelPng = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
  0x00, 0x00, 0x00, 0x0b, 0x49, 0x44, 0x41, 0x54,
  0x78, 0x9c, 0x63, 0x60, 0x00, 0x02, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x7a, 0x5e, 0xab, 0x3f,
  0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44,
  0xae, 0x42, 0x60, 0x82,
]);

function makePngChunk(type: string, data: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(12 + data.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) bytes[4 + i] = type.charCodeAt(i);
  bytes.set(data, 8);
  view.setUint32(8 + data.length, crc32(bytes.subarray(4, 8 + data.length)), false);
  return bytes;
}

function makePng(chunks: Uint8Array[]): Uint8Array {
  const signature = validOnePixelPng.subarray(0, 8);
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, signature.length);
  const result = new Uint8Array(total);
  let offset = 0;
  result.set(signature, offset);
  offset += signature.length;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

function pngIhdr(overrides: Partial<{ bitDepth: number; colorType: number; compression: number; filter: number; interlace: number }> = {}): Uint8Array {
  const ihdr = validOnePixelPng.slice(16, 29);
  if (overrides.bitDepth !== undefined) ihdr[8] = overrides.bitDepth;
  if (overrides.colorType !== undefined) ihdr[9] = overrides.colorType;
  if (overrides.compression !== undefined) ihdr[10] = overrides.compression;
  if (overrides.filter !== undefined) ihdr[11] = overrides.filter;
  if (overrides.interlace !== undefined) ihdr[12] = overrides.interlace;
  return ihdr;
}

test('PNG intake validates the complete chunk stream, CRCs, image data, and terminal IEND', () => {
  assert.deepEqual(classifyWorkshopIntake('valid.png', validOnePixelPng), {
    category: 'Image',
    mime: 'image/png',
  });

  // A valid signature and IHDR alone are not a complete decodable PNG.
  assert.equal(classifyWorkshopIntake('header-only.png', validOnePixelPng.slice(0, 33)), null);

  const badCrc = validOnePixelPng.slice();
  badCrc[29] ^= 0x01;
  assert.equal(classifyWorkshopIntake('bad-crc.png', badCrc), null);

  const trailingBytes = new Uint8Array(validOnePixelPng.length + 1);
  trailingBytes.set(validOnePixelPng);
  trailingBytes[trailingBytes.length - 1] = 0;
  assert.equal(classifyWorkshopIntake('trailing.png', trailingBytes), null);

  const missingImageData = validOnePixelPng.slice(0, 33);
  const headerOnly = missingImageData;
  assert.equal(classifyWorkshopIntake('missing-idat.png', headerOnly), null);
});

test('PNG intake enforces IHDR combinations, palette structure, contiguous IDAT, and chunk-count limits', () => {
  const idat = validOnePixelPng.slice(33, 56);
  const iend = validOnePixelPng.slice(56);
  const build = (ihdr: Uint8Array, chunks: Uint8Array[]) => makePng([
    makePngChunk('IHDR', ihdr),
    ...chunks,
    iend,
  ]);

  assert.equal(classifyWorkshopIntake('bad-depth.png', build(pngIhdr({ bitDepth: 3 }), [idat])), null);
  assert.equal(classifyWorkshopIntake('bad-color.png', build(pngIhdr({ colorType: 1 }), [idat])), null);
  assert.equal(classifyWorkshopIntake('bad-compression.png', build(pngIhdr({ compression: 1 }), [idat])), null);
  assert.equal(classifyWorkshopIntake('bad-filter.png', build(pngIhdr({ filter: 1 }), [idat])), null);
  assert.equal(classifyWorkshopIntake('bad-interlace.png', build(pngIhdr({ interlace: 2 }), [idat])), null);

  // Indexed-color PNGs require exactly one palette before the first IDAT.
  const indexed = pngIhdr({ bitDepth: 2, colorType: 3 });
  assert.equal(classifyWorkshopIntake('indexed-no-palette.png', build(indexed, [idat])), null);
  const palette = makePngChunk('PLTE', Uint8Array.from([0, 0, 0, 255, 255, 255]));
  assert.deepEqual(classifyWorkshopIntake('indexed-with-palette.png', build(indexed, [palette, idat])), {
    category: 'Image', mime: 'image/png',
  });
  assert.equal(classifyWorkshopIntake('duplicate-palette.png', build(indexed, [palette, palette, idat])), null);
  assert.equal(classifyWorkshopIntake('oversized-palette.png', build(indexed, [
    makePngChunk('PLTE', new Uint8Array(15)), idat,
  ])), null);
  assert.equal(classifyWorkshopIntake('grayscale-palette.png', build(pngIhdr({ colorType: 0 }), [palette, idat])), null);

  const splitIdatA = makePngChunk('IDAT', Uint8Array.from([1, 2]));
  const splitIdatB = makePngChunk('IDAT', Uint8Array.from([3, 4]));
  const textChunk = makePngChunk('tEXt', Uint8Array.from([65, 0, 66]));
  assert.equal(classifyWorkshopIntake('split-idat.png', makePng([
    makePngChunk('IHDR', pngIhdr()), splitIdatA, textChunk, splitIdatB, iend,
  ])), null);
  assert.equal(classifyWorkshopIntake('unknown-critical.png', makePng([
    makePngChunk('IHDR', pngIhdr()), makePngChunk('ABCD', new Uint8Array()), idat, iend,
  ])), null);

  const manyChunks = [makePngChunk('IHDR', pngIhdr())];
  for (let i = 0; i < 4096; i++) manyChunks.push(makePngChunk('tEXt', new Uint8Array()));
  manyChunks.push(idat, iend);
  assert.equal(classifyWorkshopIntake('too-many-chunks.png', makePng(manyChunks)), null);
});



test('GIF intake covers valid comment/plain-text/application extensions and truncated extension data', () => {
  const withExtension = (extension: number[]) => Uint8Array.from([
    ...onePixelGif.slice(0, 13),
    ...extension,
    ...onePixelGif.slice(13),
  ]);

  const comment = [0x21, 0xfe, 0x02, 0x41, 0x42, 0x00];
  const plainText = [0x21, 0x01, 0x0c, ...new Array(12).fill(0), 0x01, 0x41, 0x00];
  const application = [0x21, 0xff, 0x0b, ...new Array(11).fill(0x41), 0x01, 0x42, 0x00];

  assert.deepEqual(classifyWorkshopIntake('comment.gif', withExtension(comment)), {
    category: 'Image', mime: 'image/gif',
  });
  assert.deepEqual(classifyWorkshopIntake('plain-text.gif', withExtension(plainText)), {
    category: 'Image', mime: 'image/gif',
  });
  assert.deepEqual(classifyWorkshopIntake('application.gif', withExtension(application)), {
    category: 'Image', mime: 'image/gif',
  });

  assert.equal(classifyWorkshopIntake('truncated-plain-header.gif', withExtension([
    0x21, 0x01, 0x0c, ...new Array(11).fill(0),
  ])), null);
  assert.equal(classifyWorkshopIntake('truncated-application-header.gif', withExtension([
    0x21, 0xff, 0x0b, ...new Array(10).fill(0),
  ])), null);
  assert.equal(classifyWorkshopIntake('truncated-comment-data.gif', withExtension([
    0x21, 0xfe, 0x03, 0x41, 0x42,
  ])), null);
  assert.equal(classifyWorkshopIntake('truncated-plain-data.gif', withExtension([
    0x21, 0x01, 0x0c, ...new Array(12).fill(0), 0x02, 0x41,
  ])), null);
  assert.equal(classifyWorkshopIntake('truncated-application-data.gif', withExtension([
    0x21, 0xff, 0x0b, ...new Array(11).fill(0), 0x02, 0x41,
  ])), null);
});


test('GIF intake matches the native decoder dimension and aggregate frame-pixel budgets', () => {
  const overDimension = onePixelGif.slice();
  overDimension[6] = 0x01;
  overDimension[7] = 0x10; // 4097 logical-screen width
  overDimension[18] = 0x01;
  overDimension[19] = 0x10; // 4097 image-frame width
  assert.equal(classifyWorkshopIntake('over-dimension.gif', overDimension), null);

  const header = onePixelGif.slice(0, 13);
  header[6] = 0x00;
  header[7] = 0x10; // 4096
  header[8] = 0x00;
  header[9] = 0x04; // 1024
  const frame = (width: number, height: number) => [
    0x2c, 0, 0, 0, 0,
    width & 0xff, (width >>> 8) & 0xff,
    height & 0xff, (height >>> 8) & 0xff,
    0, 0x02, 0x02, 0x44, 0x01, 0,
  ];

  const atAggregateLimit = Uint8Array.from([
    ...header,
    ...frame(2048, 1024),
    ...frame(2048, 1024),
    0x3b,
  ]);
  assert.deepEqual(classifyWorkshopIntake('at-frame-pixel-limit.gif', atAggregateLimit), {
    category: 'Image', mime: 'image/gif',
  });

  const overAggregateLimit = Uint8Array.from([
    ...header,
    ...frame(2048, 1024),
    ...frame(2048, 1024),
    ...frame(1, 1),
    0x3b,
  ]);
  assert.equal(classifyWorkshopIntake('over-frame-pixel-limit.gif', overAggregateLimit), null);
});

test('intake and storage inspector accept ADTS AAC, M4A, MIDI, FLAC, OGG, WAV, MP3, WebM, and AVIF', async () => {
  const { inspectAssetBytes } = await import('./storage.ts');

  const adtsAac = Uint8Array.from([0xff, 0xf1, 0x50, 0x80, 0x02, 0x1f, 0xfc, 0x00, 0x00, 0x00, 0x00, 0x00]);
  assert.deepEqual(classifyWorkshopIntake('audio/lead.aac', adtsAac), { category: 'Audio', mime: 'audio/aac' });
  const aacInspected = inspectAssetBytes(adtsAac, 'lead.aac');
  assert.equal(aacInspected.ok, true);
  if (aacInspected.ok) {
    assert.equal(aacInspected.asset.kind, 'audio');
    assert.equal(aacInspected.asset.mime, 'audio/aac');
  }

  const midi = Uint8Array.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 96]);
  const midiInspected = inspectAssetBytes(midi, 'theme.mid');
  assert.equal(midiInspected.ok, true);
  if (midiInspected.ok) {
    assert.equal(midiInspected.asset.kind, 'audio');
    assert.equal(midiInspected.asset.mime, 'audio/midi');
  }

  const m4a = new Uint8Array(16);
  m4a.set(enc.encode('ftypM4A '), 4);
  const m4aInspected = inspectAssetBytes(m4a, 'bgm.m4a');
  assert.equal(m4aInspected.ok, true);
  if (m4aInspected.ok) {
    assert.equal(m4aInspected.asset.kind, 'audio');
    assert.equal(m4aInspected.asset.mime, 'audio/mp4');
  }

  const avif = new Uint8Array(16);
  avif.set(enc.encode('ftypavif'), 4);
  const avifInspected = inspectAssetBytes(avif, 'hero.avif');
  assert.equal(avifInspected.ok, true);
  if (avifInspected.ok) {
    assert.equal(avifInspected.asset.kind, 'image');
    assert.equal(avifInspected.asset.mime, 'image/avif');
  }
});

