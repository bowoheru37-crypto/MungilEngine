import assert from 'node:assert/strict';
import test from 'node:test';
import { assertBrowserImageInputSize, decodeImageBytesToRgba, MAX_BROWSER_IMAGE_INPUT_BYTES, readBoundedImageFileBytes } from '../engine/browserMediaDecoder.ts';
import {
  createGifFrameDecoder,
  decodeBmpToRgba,
  inspectAndDecodeGifBytes,
  inspectVideoContainerBytes,
  parsePlyBytesToMeshData,
  parseStlBytesToMeshData,
  sanitizeSvgBytes,
} from '../engine/mediaFormatDecoders.ts';

test('rejects oversized image files before allocating their bytes', async () => {
  assert.doesNotThrow(() => assertBrowserImageInputSize(1));
  assert.doesNotThrow(() => assertBrowserImageInputSize(MAX_BROWSER_IMAGE_INPUT_BYTES));
  assert.throws(() => assertBrowserImageInputSize(0), /IMAGE_INPUT_SIZE_INVALID/);
  assert.throws(() => assertBrowserImageInputSize(-1), /IMAGE_INPUT_SIZE_INVALID/);
  assert.throws(() => assertBrowserImageInputSize(Number.MAX_SAFE_INTEGER + 1), /IMAGE_INPUT_SIZE_INVALID/);
  assert.throws(() => assertBrowserImageInputSize(MAX_BROWSER_IMAGE_INPUT_BYTES + 1), /IMAGE_INPUT_SIZE_INVALID/);

  let oversizedReadAttempted = false;
  await assert.rejects(
    readBoundedImageFileBytes({
      size: MAX_BROWSER_IMAGE_INPUT_BYTES + 1,
      arrayBuffer: async () => {
        oversizedReadAttempted = true;
        return new ArrayBuffer(0);
      },
    }),
    /IMAGE_INPUT_SIZE_INVALID/,
  );
  assert.equal(oversizedReadAttempted, false);

  const boundedBytes = await readBoundedImageFileBytes({
    size: 1,
    arrayBuffer: async () => new Uint8Array([0x89]).buffer,
  });
  assert.deepEqual(boundedBytes, new Uint8Array([0x89]));
});

function buildMinimalAnimatedGif2x1(): Uint8Array {
  // Valid 2x1 2-frame GIF89a with NETSCAPE2.0 loop=0, GCE delay=120ms & 80ms, transparent idx=1
  // Color 0 = RGB(255, 0, 0), Color 1 = RGB(0, 255, 0)
  // LZW minCodeSize=2 -> clear=4, eoi=5, codes [4, 0, 1, 5] packed LSB-first in 3-bit chunks:
  // bits: 100 | 000 | 001 | 101 => 0b01000100 (0x44), 0b00001010 (0x0a)
  return new Uint8Array([
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61, // GIF89a
    0x02, 0x00, 0x01, 0x00, // 2x1
    0x80, 0x00, 0x00, // GCT flag=1, 2 colors
    0xff, 0x00, 0x00, // color 0: red
    0x00, 0xff, 0x00, // color 1: green
    // NETSCAPE2.0 application extension (loop count = 0 -> infinite)
    0x21, 0xff, 0x0b,
    0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
    0x03, 0x01, 0x00, 0x00, 0x00,
    // Frame 1 GCE (transparent=1, delay=12cs=120ms, transparentIdx=1)
    0x21, 0xf9, 0x04, 0x01, 0x0c, 0x00, 0x01, 0x00,
    // Frame 1 Image Descriptor (0,0, 2x1)
    0x2c, 0x00, 0x00, 0x00, 0x00, 0x02, 0x00, 0x01, 0x00, 0x00,
    0x02, // LZW min code size = 2
    0x02, 0x44, 0x0a, // sub-block length 2
    0x00, // block terminator
    // Frame 2 GCE (delay=8cs=80ms)
    0x21, 0xf9, 0x04, 0x00, 0x08, 0x00, 0x00, 0x00,
    // Frame 2 Image Descriptor
    0x2c, 0x00, 0x00, 0x00, 0x00, 0x02, 0x00, 0x01, 0x00, 0x00,
    0x02, 0x02, 0x44, 0x0a, 0x00,
    0x3b, // Trailer
  ]);
}

function buildBmp24Bit2x2(): Uint8Array {
  // 2x2 24-bit bottom-up BMP: row stride = 8 bytes (6 pixel bytes + 2 padding bytes)
  const fileSize = 54 + 16;
  const buf = new Uint8Array(fileSize);
  const view = new DataView(buf.buffer);
  buf[0] = 0x42; // B
  buf[1] = 0x4d; // M
  view.setUint32(2, fileSize, true);
  view.setUint32(10, 54, true); // pixel offset
  view.setUint32(14, 40, true); // BITMAPINFOHEADER
  view.setInt32(18, 2, true); // width
  view.setInt32(22, 2, true); // height (positive -> bottom-up)
  view.setUint16(26, 1, true); // planes
  view.setUint16(28, 24, true); // bpp
  view.setUint32(30, 0, true); // BI_RGB
  // Bottom row (y=1): pixel(0,1)=Blue(0,0,255), pixel(1,1)=White(255,255,255)
  buf.set([255, 0, 0, 255, 255, 255, 0, 0], 54);
  // Top row (y=0): pixel(0,0)=Red(255,0,0), pixel(1,0)=Green(0,255,0)
  buf.set([0, 0, 255, 0, 255, 0, 0, 0], 62);
  return buf;
}

function buildMinimalMp4Bytes(): Uint8Array {
  const box = (type: string, payload: Uint8Array): Uint8Array => {
    const out = new Uint8Array(8 + payload.length);
    const v = new DataView(out.buffer);
    v.setUint32(0, out.length, false);
    for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
    out.set(payload, 8);
    return out;
  };
  const concat = (...parts: Uint8Array[]): Uint8Array => {
    const total = parts.reduce((s, p) => s + p.length, 0);
    const out = new Uint8Array(total);
    let off = 0;
    for (const p of parts) {
      out.set(p, off);
      off += p.length;
    }
    return out;
  };

  const ftypPayload = new Uint8Array(12);
  ftypPayload.set([0x69, 0x73, 0x6f, 0x6d], 0); // isom
  const ftyp = box('ftyp', ftypPayload);

  // mvhd v0: timescale=1000, duration=4500 -> 4.5s
  const mvhdPayload = new Uint8Array(24);
  const mvhdView = new DataView(mvhdPayload.buffer);
  mvhdView.setUint32(12, 1000, false);
  mvhdView.setUint32(16, 4500, false);
  const mvhd = box('mvhd', mvhdPayload);

  // tkhd v0: width=1280, height=720 in 16.16 fixed point at offsets 76, 80
  const tkhdPayload = new Uint8Array(84);
  const tkhdView = new DataView(tkhdPayload.buffer);
  tkhdView.setUint32(76, 1280 << 16, false);
  tkhdView.setUint32(80, 720 << 16, false);
  const tkhd = box('tkhd', tkhdPayload);

  // stsd containing avc1 box
  const avc1 = box('avc1', new Uint8Array(8));
  const stsdPayload = new Uint8Array(8 + avc1.length);
  stsdPayload.set(avc1, 8);
  const stsd = box('stsd', stsdPayload);
  const trak = box('trak', concat(tkhd, box('mdia', box('minf', box('stbl', stsd)))));
  const moov = box('moov', concat(mvhd, trak));

  return concat(ftyp, moov);
}

test('decodes animated GIF89a LZW pixels, transparency, frame count, loop count, and hooks into browserMediaDecoder', async () => {
  const gifBytes = buildMinimalAnimatedGif2x1();
  const missingLzwEndCode = gifBytes.slice();
  const firstImageData = missingLzwEndCode.findIndex((value, index) =>
    value === 0x02 && missingLzwEndCode[index + 1] === 0x02 &&
    missingLzwEndCode[index + 2] === 0x44 && missingLzwEndCode[index + 3] === 0x0a
  );
  assert.ok(firstImageData >= 0);
  missingLzwEndCode[firstImageData + 3] = 0x00; // Replace the EOI code with an extra pixel code.
  const missingLzwEndCodeResult = inspectAndDecodeGifBytes(missingLzwEndCode);
  assert.equal(missingLzwEndCodeResult.ok, false);
  assert.equal(missingLzwEndCodeResult.reason, 'GIF_LZW_DECODE_FAILED');

  const res = inspectAndDecodeGifBytes(gifBytes);
  assert.equal(res.ok, true);
  assert.equal(res.version, 'GIF89a');
  assert.equal(res.width, 2);
  assert.equal(res.height, 1);
  assert.equal(res.frameCount, 2);
  assert.equal(res.totalDurationMs, 200);
  assert.deepEqual(res.frameDelaysMs, [120, 80]);
  assert.deepEqual(res.frameDisposalMethods, [0, 0]);
  assert.equal(res.loopCount, 0);
  assert.equal(res.hasTransparency, true);
  // Pixel 0 = opaque red; Pixel 1 = transparent
  assert.deepEqual(Array.from(res.rgba.slice(0, 4)), [255, 0, 0, 255]);
  assert.equal(res.rgba[7], 0);

  const viaUnified = await decodeImageBytesToRgba(gifBytes, { fileName: 'hero.gif' });
  assert.equal(viaUnified.decoder, 'gif_native');
  assert.equal(viaUnified.width, 2);
  assert.equal(viaUnified.height, 1);
});

test('decodes 24-bit BMP with row padding and hooks into browserMediaDecoder', async () => {
  const bmpBytes = buildBmp24Bit2x2();
  const res = decodeBmpToRgba(bmpBytes);
  assert.equal(res.ok, true);
  assert.equal(res.width, 2);
  assert.equal(res.height, 2);
  assert.equal(res.bitsPerPixel, 24);
  // Top-left (0,0) = Red, Top-right (1,0) = Green, Bottom-left (0,1) = Blue
  assert.deepEqual(Array.from(res.rgba.slice(0, 4)), [255, 0, 0, 255]);
  assert.deepEqual(Array.from(res.rgba.slice(4, 8)), [0, 255, 0, 255]);
  assert.deepEqual(Array.from(res.rgba.slice(8, 12)), [0, 0, 255, 255]);

  const viaUnified = await decodeImageBytesToRgba(bmpBytes, { fileName: 'tile.bmp' });
  assert.equal(viaUnified.decoder, 'bmp_native');
  assert.equal(viaUnified.width, 2);
});

test('decodes BMP bitfields with channel scaling and ignores reserved BI_RGB alpha bytes', () => {
  const makeBmp = (bpp: 16 | 32, dibSize: 40 | 56, masks: number[], pixel: number, compression = 3) => {
    const pixelOffset = 14 + dibSize + (dibSize === 40 ? 12 : 0);
    const rowBytes = Math.ceil(bpp / 32) * 4;
    const bytes = new Uint8Array(pixelOffset + rowBytes);
    const view = new DataView(bytes.buffer);
    bytes[0] = 0x42;
    bytes[1] = 0x4d;
    view.setUint32(2, bytes.length, true);
    view.setUint32(10, pixelOffset, true);
    view.setUint32(14, dibSize, true);
    view.setInt32(18, 1, true);
    view.setInt32(22, 1, true);
    view.setUint16(26, 1, true);
    view.setUint16(28, bpp, true);
    view.setUint32(30, compression, true);
    masks.forEach((mask, index) => view.setUint32(54 + index * 4, mask, true));
    if (bpp === 16) view.setUint16(pixelOffset, pixel, true);
    else view.setUint32(pixelOffset, pixel >>> 0, true);
    return bytes;
  };

  const red565 = decodeBmpToRgba(makeBmp(16, 40, [0xf800, 0x07e0, 0x001f], 0xf800));
  assert.equal(red565.ok, true);
  assert.equal(red565.bitsPerPixel, 16);
  assert.deepEqual(Array.from(red565.rgba), [255, 0, 0, 255]);

  const rgba = decodeBmpToRgba(makeBmp(32, 56, [
    0x00ff0000, 0x0000ff00, 0x000000ff, 0xff000000,
  ], 0x80112233));
  assert.equal(rgba.ok, true);
  assert.deepEqual(Array.from(rgba.rgba), [17, 34, 51, 128]);

  const rgb = makeBmp(32, 40, [0x00ff0000, 0x0000ff00, 0x000000ff], 0x00112233, 0);
  const decodedRgb = decodeBmpToRgba(rgb);
  assert.equal(decodedRgb.ok, true);
  assert.deepEqual(Array.from(decodedRgb.rgba), [17, 34, 51, 255]);

  const invalidMasks = makeBmp(32, 56, [
    0x00ff0000, 0x00ff0000, 0x000000ff, 0xff000000,
  ], 0x80112233);
  const rejected = decodeBmpToRgba(invalidMasks);
  assert.equal(rejected.ok, false);
  assert.equal(rejected.reason, 'BMP_INVALID_BITFIELDS_MASKS');
});

test('SVG sanitizer strips active script/event/external URI vectors while keeping clean geometry', () => {
  const maliciousSvg = `<!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>
<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" onload="alert(1)">
  <script>fetch('https://evil.test')</script>
  <foreignObject width="10" height="10"><div>x</div></foreignObject>
  <a href="javascript:alert(2)"><rect x="0" y="0" width="64" height="64" fill="#10b981" onclick="evil()"/></a>
  <image href="https://evil.test/track.png" width="10" height="10"/>
  <use href="#safeSymbol"/>
</svg>`;
  const res = sanitizeSvgBytes(new TextEncoder().encode(maliciousSvg));
  assert.equal(res.ok, true);
  assert.equal(res.width, 64);
  assert.equal(res.height, 64);
  assert.ok(res.strippedCount >= 5);
  assert.doesNotMatch(res.sanitizedText, /<script/i);
  assert.doesNotMatch(res.sanitizedText, /<foreignObject/i);
  assert.doesNotMatch(res.sanitizedText, /onload\s*=/i);
  assert.doesNotMatch(res.sanitizedText, /onclick\s*=/i);
  assert.doesNotMatch(res.sanitizedText, /javascript:/i);
  assert.doesNotMatch(res.sanitizedText, /https:\/\/evil\.test/i);
  assert.match(res.sanitizedText, /#safeSymbol/);
  assert.match(res.sanitizedText, /#10b981/);
});

test('SVG sanitizer removes nested script tags reconstructed by earlier replacements', () => {
  const nestedSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16">
    <scrip<script>removed nested payload</script>t>alert(1)</script>
    <rect width="16" height="16" onload="alert(2)" />
  </svg>`;
  const result = sanitizeSvgBytes(new TextEncoder().encode(nestedSvg));
  assert.equal(result.ok, true);
  assert.doesNotMatch(result.sanitizedText, /<\s*script\b/i);
  assert.doesNotMatch(result.sanitizedText, /onload\s*=/i);
  assert.doesNotMatch(result.sanitizedText, /alert\s*\(/i);
});

test('inspects MP4 ISO BMFF and WebM EBML video containers safely', () => {
  const mp4 = inspectVideoContainerBytes(buildMinimalMp4Bytes());
  assert.equal(mp4.ok, true);
  assert.equal(mp4.container, 'mp4');
  assert.equal(mp4.majorBrand, 'isom');
  assert.equal(mp4.durationSec, 4.5);
  assert.equal(mp4.width, 1280);
  assert.equal(mp4.height, 720);
  assert.ok(mp4.codecs.includes('avc1'));

  const webmHeader = new Uint8Array([
    0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x82, 0x84,
    ...new TextEncoder().encode('webm__V_VP9__A_OPUS__'),
  ]);
  const webm = inspectVideoContainerBytes(webmHeader);
  assert.equal(webm.ok, true);
  assert.equal(webm.container, 'webm');
  assert.ok(webm.codecs.includes('V_VP9'));
  assert.ok(webm.codecs.includes('A_OPUS'));
});

test('parses binary STL, ASCII STL, and ASCII PLY meshes and fails closed on corrupt bytes', () => {
  // Binary STL with 1 triangle
  const binStl = new Uint8Array(84 + 50);
  const view = new DataView(binStl.buffer);
  view.setUint32(80, 1, true);
  // vertices (0,0,0), (1,0,0), (0,1,0)
  view.setFloat32(84 + 12, 0, true);
  view.setFloat32(84 + 24, 1, true);
  view.setFloat32(84 + 40, 1, true);
  const parsedBin = parseStlBytesToMeshData(binStl);
  assert.equal(parsedBin.ok, true);
  assert.equal(parsedBin.format, 'stl_binary');
  assert.equal(parsedBin.triangleCount, 1);
  assert.equal(parsedBin.bounds.maxX, 1);
  assert.equal(parsedBin.bounds.maxY, 1);

  // ASCII STL
  const asciiStl = `solid tri
facet normal 0 0 1
  outer loop
    vertex 0 0 0
    vertex 2 0 0
    vertex 0 2 0
  endloop
endfacet
endsolid tri`;
  const parsedAscii = parseStlBytesToMeshData(new TextEncoder().encode(asciiStl));
  assert.equal(parsedAscii.ok, true);
  assert.equal(parsedAscii.format, 'stl_ascii');
  assert.equal(parsedAscii.triangleCount, 1);

  // ASCII PLY with 1 quad -> fan-triangulated into 2 triangles
  const asciiPly = `ply
format ascii 1.0
element vertex 4
property float x
property float y
property float z
element face 1
property list uchar int vertex_indices
end_header
0 0 0
1 0 0
1 1 0
0 1 0
4 0 1 2 3`;
  const parsedPly = parsePlyBytesToMeshData(new TextEncoder().encode(asciiPly));
  assert.equal(parsedPly.ok, true);
  assert.equal(parsedPly.format, 'ply_ascii');
  assert.equal(parsedPly.triangleCount, 2);
  assert.equal(parsedPly.vertexCount, 6);

  // Fail closed on corrupt input
  assert.equal(parseStlBytesToMeshData(new Uint8Array([1, 2, 3])).ok, false);
  assert.equal(parsePlyBytesToMeshData(new TextEncoder().encode('not-a-ply-file')).ok, false);
});

test('GIF decoder rejects missing trailer, unterminated image data, invalid markers, and frame-limit overflow', () => {
  const valid = buildMinimalAnimatedGif2x1();

  const missingTrailer = valid.slice(0, -1);
  const missingTrailerResult = inspectAndDecodeGifBytes(missingTrailer);
  assert.equal(missingTrailerResult.ok, false);
  assert.equal(missingTrailerResult.reason, 'GIF_MISSING_TRAILER');

  const missingImageTerminator = valid.slice(0, -2);
  const missingImageTerminatorResult = inspectAndDecodeGifBytes(missingImageTerminator);
  assert.equal(missingImageTerminatorResult.ok, false);
  assert.equal(missingImageTerminatorResult.reason, 'GIF_TRUNCATED_IMAGE_DATA');

  const invalidMarker = valid.slice();
  invalidMarker[invalidMarker.length - 1] = 0x7f;
  const invalidMarkerResult = inspectAndDecodeGifBytes(invalidMarker);
  assert.equal(invalidMarkerResult.ok, false);
  assert.equal(invalidMarkerResult.reason, 'GIF_INVALID_BLOCK_MARKER');

  // Repeated, valid 2x1 image descriptor + LZW payload. Header + global palette is 19 bytes.
  const headerAndPalette = valid.slice(0, 19);
  const oneFrame = new Uint8Array([
    0x2c, 0x00, 0x00, 0x00, 0x00, 0x02, 0x00, 0x01, 0x00, 0x00,
    0x02, 0x02, 0x44, 0x0a, 0x00,
  ]);
  const buildFrameCountGif = (count: number): Uint8Array => {
    const out = new Uint8Array(headerAndPalette.length + oneFrame.length * count + 1);
    out.set(headerAndPalette, 0);
    for (let i = 0; i < count; i += 1) {
      out.set(oneFrame, headerAndPalette.length + i * oneFrame.length);
    }
    out[out.length - 1] = 0x3b;
    return out;
  };

  const atLimit = inspectAndDecodeGifBytes(buildFrameCountGif(120));
  assert.equal(atLimit.ok, true);
  assert.equal(atLimit.frameCount, 120);

  const overLimit = inspectAndDecodeGifBytes(buildFrameCountGif(121));
  assert.equal(overLimit.ok, false);
  assert.equal(overLimit.reason, 'GIF_EXCEEDS_MAX_FRAMES');

  const oversizedFrame = valid.slice();
  const descriptor = oversizedFrame.findIndex((value, index) =>
    value === 0x2c &&
    oversizedFrame[index + 1] === 0x00 &&
    oversizedFrame[index + 2] === 0x00 &&
    oversizedFrame[index + 3] === 0x00 &&
    oversizedFrame[index + 4] === 0x00
  );
  assert.ok(descriptor >= 0);
  // Keep both dimensions within the per-axis limit (4096), while their
  // product exceeds the aggregate pixel budget (4,194,304).
  oversizedFrame[descriptor + 5] = 0x00;
  oversizedFrame[descriptor + 6] = 0x10; // width = 4096
  oversizedFrame[descriptor + 7] = 0x01;
  oversizedFrame[descriptor + 8] = 0x04; // height = 1025
  const oversizedFrameResult = inspectAndDecodeGifBytes(oversizedFrame);
  assert.equal(oversizedFrameResult.ok, false);
  assert.equal(oversizedFrameResult.reason, 'GIF_FRAME_EXCEEDS_MAX_PIXELS');
});


test('GIF decoder rejects malformed Graphic Control Extensions', () => {
  const valid = buildMinimalAnimatedGif2x1();
  const gceOffset = valid.findIndex((value, index) => value === 0x21 && valid[index + 1] === 0xf9);
  assert.ok(gceOffset >= 0);

  const invalidBlockSize = valid.slice();
  invalidBlockSize[gceOffset + 2] = 3;
  const invalidBlockSizeResult = inspectAndDecodeGifBytes(invalidBlockSize);
  assert.equal(invalidBlockSizeResult.ok, false);
  assert.equal(invalidBlockSizeResult.reason, 'GIF_INVALID_GCE_BLOCK_SIZE');

  const missingTerminator = valid.slice();
  missingTerminator[gceOffset + 7] = 0x3b;
  const missingTerminatorResult = inspectAndDecodeGifBytes(missingTerminator);
  assert.equal(missingTerminatorResult.ok, false);
  assert.equal(missingTerminatorResult.reason, 'GIF_INVALID_GCE_TERMINATOR');

  const truncatedGce = valid.slice(0, gceOffset + 7);
  const truncatedGceResult = inspectAndDecodeGifBytes(truncatedGce);
  assert.equal(truncatedGceResult.ok, false);
  assert.equal(truncatedGceResult.reason, 'GIF_TRUNCATED_GCE');
});


test('GIF decoder enforces cumulative frame pixels and canvas rectangle bounds', () => {
  const valid = buildMinimalAnimatedGif2x1();
  const header = valid.slice(0, 19);
  header[6] = 0x00;
  header[7] = 0x10; // 4096
  header[8] = 0x00;
  header[9] = 0x04; // 1024

  const smallFrame = new Uint8Array([
    0x2c, 0, 0, 0, 0, 2, 0, 1, 0, 0,
    0x02, 0x02, 0x44, 0x0a, 0,
  ]);
  const largeFrame = (w: number, h: number) => new Uint8Array([
    0x2c, 0, 0, 0, 0,
    w & 0xff, (w >>> 8) & 0xff,
    h & 0xff, (h >>> 8) & 0xff,
    0, 0x02, 0x02, 0x44, 0x0a, 0,
  ]);
  const overBudget = new Uint8Array(
    header.length + smallFrame.length + largeFrame(2048, 1024).length * 2 + 1
  );
  let offset = 0;
  for (const part of [header, smallFrame, largeFrame(2048, 1024), largeFrame(2048, 1024)]) {
    overBudget.set(part, offset);
    offset += part.length;
  }
  overBudget[offset] = 0x3b;
  const overBudgetResult = inspectAndDecodeGifBytes(overBudget);
  assert.equal(overBudgetResult.ok, false);
  assert.equal(overBudgetResult.reason, 'GIF_EXCEEDS_MAX_TOTAL_FRAME_PIXELS');

  const outOfBounds = valid.slice();
  const descriptor = outOfBounds.findIndex((value, index) =>
    value === 0x2c &&
    outOfBounds[index + 1] === 0x00 &&
    outOfBounds[index + 2] === 0x00 &&
    outOfBounds[index + 3] === 0x00 &&
    outOfBounds[index + 4] === 0x00
  );
  assert.ok(descriptor >= 0);
  outOfBounds[descriptor + 1] = 1; // left=1 with a 2px-wide frame on a 2px canvas
  const outOfBoundsResult = inspectAndDecodeGifBytes(outOfBounds);
  assert.equal(outOfBoundsResult.ok, false);
  assert.equal(outOfBoundsResult.reason, 'GIF_FRAME_OUT_OF_BOUNDS');
});


test('GIF decoder exposes frame delay and disposal metadata and rejects unsupported GCE flags', () => {
  const valid = buildMinimalAnimatedGif2x1();
  const gceOffset = valid.findIndex((value, index) => value === 0x21 && valid[index + 1] === 0xf9);
  assert.ok(gceOffset >= 0);

  const disposalBackground = valid.slice();
  disposalBackground[gceOffset + 3] = 0x09; // transparency enabled, disposal method 2
  const disposalResult = inspectAndDecodeGifBytes(disposalBackground);
  assert.equal(disposalResult.ok, true);
  assert.deepEqual(disposalResult.frameDelaysMs, [120, 80]);
  assert.deepEqual(disposalResult.frameDisposalMethods, [2, 0]);

  const reservedFlags = valid.slice();
  reservedFlags[gceOffset + 3] = 0x21;
  const reservedFlagsResult = inspectAndDecodeGifBytes(reservedFlags);
  assert.equal(reservedFlagsResult.ok, false);
  assert.equal(reservedFlagsResult.reason, 'GIF_INVALID_GCE_FLAGS');

  const unsupportedDisposal = valid.slice();
  unsupportedDisposal[gceOffset + 3] = 0x15;
  const unsupportedDisposalResult = inspectAndDecodeGifBytes(unsupportedDisposal);
  assert.equal(unsupportedDisposalResult.ok, false);
  assert.equal(unsupportedDisposalResult.reason, 'GIF_UNSUPPORTED_DISPOSAL_METHOD');

  const reservedDescriptor = valid.slice();
  const descriptorOffset = reservedDescriptor.findIndex((value, index) =>
    value === 0x2c &&
    reservedDescriptor[index + 1] === 0x00 &&
    reservedDescriptor[index + 2] === 0x00 &&
    reservedDescriptor[index + 3] === 0x00 &&
    reservedDescriptor[index + 4] === 0x00
  );
  assert.ok(descriptorOffset >= 0);
  reservedDescriptor[descriptorOffset + 9] = 0x08;
  const reservedDescriptorResult = inspectAndDecodeGifBytes(reservedDescriptor);
  assert.equal(reservedDescriptorResult.ok, false);
  assert.equal(reservedDescriptorResult.reason, 'GIF_INVALID_IMAGE_DESCRIPTOR_FLAGS');

  const invalidLzwSize = valid.slice();
  const firstImageData = invalidLzwSize.findIndex((value, index) =>
    value === 0x02 &&
    invalidLzwSize[index + 1] === 0x02 &&
    invalidLzwSize[index + 2] === 0x44 &&
    invalidLzwSize[index + 3] === 0x0a
  );
  assert.ok(firstImageData >= 0);
  invalidLzwSize[firstImageData] = 9;
  const invalidLzwSizeResult = inspectAndDecodeGifBytes(invalidLzwSize);
  assert.equal(invalidLzwSizeResult.ok, false);
  assert.equal(invalidLzwSizeResult.reason, 'GIF_INVALID_LZW_MIN_CODE_SIZE');

  const noGceFrame = new Uint8Array([
    ...valid.slice(0, 19),
    0x2c, 0, 0, 0, 0, 2, 0, 1, 0, 0,
    0x02, 0x02, 0x44, 0x0a, 0,
    0x3b,
  ]);
  const defaultTiming = inspectAndDecodeGifBytes(noGceFrame);
  assert.equal(defaultTiming.ok, true);
  assert.deepEqual(defaultTiming.frameDelaysMs, [100]);
  assert.deepEqual(defaultTiming.frameDisposalMethods, [0]);
});


function buildPartialGifWithDisposal(disposalMethod: 2 | 3): Uint8Array {
  const firstControlPacked = disposalMethod << 2;
  return new Uint8Array([
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61,
    0x02, 0x00, 0x01, 0x00,
    0x80, 0x00, 0x00,
    0xff, 0x00, 0x00,
    0x00, 0xff, 0x00,
    // Frame 1 control + full 2x1 frame (pixels red, green).
    0x21, 0xf9, 0x04, firstControlPacked, 0x01, 0x00, 0x00, 0x00,
    0x2c, 0x00, 0x00, 0x00, 0x00, 0x02, 0x00, 0x01, 0x00, 0x00,
    0x02, 0x02, 0x44, 0x0a, 0x00,
    // Frame 2 paints only x=0 with palette index 1 (green).
    0x21, 0xf9, 0x04, 0x00, 0x01, 0x00, 0x00, 0x00,
    0x2c, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0x02, 0x02, 0x4c, 0x01, 0x00,
    0x3b,
  ]);
}

test('GIF frame decoder lazily composites frames and reuses its bounded canvas', () => {
  const created = createGifFrameDecoder(buildMinimalAnimatedGif2x1());
  assert.equal(created.ok, true);
  if (!created.ok) return;

  const decoder = created.decoder;
  assert.equal(decoder.info.frameCount, 2);
  assert.deepEqual(decoder.info.frameDelaysMs, [120, 80]);
  assert.equal(decoder.info.loopCount, 0);

  const first = decoder.nextFrame();
  assert.ok(first?.ok);
  if (!first || !first.ok) return;
  assert.equal(first.frame.index, 0);
  assert.equal(first.frame.delayMs, 120);
  assert.deepEqual(Array.from(first.frame.rgba.slice(0, 4)), [255, 0, 0, 255]);
  assert.equal(first.frame.rgba[7], 0);
  const firstSnapshot = first.frame.rgba.slice();

  const second = decoder.nextFrame();
  assert.ok(second?.ok);
  if (!second || !second.ok) return;
  assert.equal(second.frame.index, 1);
  assert.equal(second.frame.delayMs, 80);
  assert.equal(second.frame.rgba, first.frame.rgba);
  assert.deepEqual(Array.from(second.frame.rgba.slice(0, 4)), [255, 0, 0, 255]);
  assert.deepEqual(Array.from(second.frame.rgba.slice(4, 8)), [0, 255, 0, 255]);
  assert.equal(firstSnapshot[7], 0);
  assert.equal(decoder.nextFrame(), null);

  assert.equal(decoder.reset(), true);
  const replayedFirst = decoder.nextFrame();
  assert.ok(replayedFirst?.ok);
  if (replayedFirst?.ok) {
    assert.equal(replayedFirst.frame.index, 0);
    assert.equal(replayedFirst.frame.rgba[7], 0);
  }

  decoder.dispose();
  assert.equal(decoder.reset(), false);
  assert.deepEqual(decoder.nextFrame(), { ok: false, reason: 'GIF_DECODER_CLOSED' });
});

test('GIF compositor applies background and previous-frame disposal to partial frames', () => {
  const backgroundDecoder = createGifFrameDecoder(buildPartialGifWithDisposal(2));
  assert.equal(backgroundDecoder.ok, true);
  if (!backgroundDecoder.ok) return;
  const backgroundFirst = backgroundDecoder.decoder.nextFrame();
  assert.ok(backgroundFirst?.ok);
  const backgroundSecond = backgroundDecoder.decoder.nextFrame();
  assert.ok(backgroundSecond?.ok);
  if (backgroundSecond?.ok) {
    // Disposal 2 restores the first frame's full rectangle to logical-screen red,
    // then frame 2 paints only the left pixel green.
    assert.deepEqual(Array.from(backgroundSecond.frame.rgba.slice(0, 4)), [0, 255, 0, 255]);
    assert.deepEqual(Array.from(backgroundSecond.frame.rgba.slice(4, 8)), [255, 0, 0, 255]);
  }
  backgroundDecoder.decoder.dispose();

  const previousDecoder = createGifFrameDecoder(buildPartialGifWithDisposal(3));
  assert.equal(previousDecoder.ok, true);
  if (!previousDecoder.ok) return;
  const previousFirst = previousDecoder.decoder.nextFrame();
  assert.ok(previousFirst?.ok);
  const previousSecond = previousDecoder.decoder.nextFrame();
  assert.ok(previousSecond?.ok);
  if (previousSecond?.ok) {
    // Disposal 3 restores the pre-frame transparent canvas before drawing frame 2.
    assert.deepEqual(Array.from(previousSecond.frame.rgba.slice(0, 4)), [0, 255, 0, 255]);
    assert.deepEqual(Array.from(previousSecond.frame.rgba.slice(4, 8)), [0, 0, 0, 0]);
  }
  previousDecoder.decoder.dispose();
});

test('GIF decoder rejects previous-disposal snapshots above the working-memory cap', () => {
  const bytes = new Uint8Array([
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61,
    0x00, 0x08, 0x00, 0x08, // logical screen 2048x2048
    0x80, 0x00, 0x00,
    0xff, 0x00, 0x00,
    0x00, 0xff, 0x00,
    0x21, 0xf9, 0x04, 0x0c, 0x01, 0x00, 0x00, 0x00, // disposal 3
    0x2c, 0x00, 0x00, 0x00, 0x00, 0x00, 0x08, 0x00, 0x08, 0x00,
  ]);
  const result = createGifFrameDecoder(bytes);
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.reason, 'GIF_PREVIOUS_DISPOSAL_EXCEEDS_MEMORY_BUDGET');
});


test('GIF frame decoding defers later-frame LZW work and reports corrupt frames on demand', () => {
  const bytes = buildMinimalAnimatedGif2x1();
  const compressedStarts: number[] = [];
  for (let index = 0; index + 3 < bytes.length; index += 1) {
    if (
      bytes[index] === 0x02 &&
      bytes[index + 1] === 0x02 &&
      bytes[index + 2] === 0x44 &&
      bytes[index + 3] === 0x0a
    ) {
      compressedStarts.push(index);
    }
  }
  assert.equal(compressedStarts.length, 2);
  bytes[compressedStarts[1]! + 3] = 0x00;

  const created = createGifFrameDecoder(bytes);
  assert.equal(created.ok, true);
  if (!created.ok) return;

  const first = created.decoder.nextFrame();
  assert.ok(first?.ok);
  const second = created.decoder.nextFrame();
  assert.deepEqual(second, { ok: false, reason: 'GIF_LZW_DECODE_FAILED' });
  created.decoder.dispose();
});
