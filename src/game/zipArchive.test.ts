import assert from 'node:assert/strict';
import test from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { createZipArchive, crc32, parseZipArchive } from '../engine/zipArchive';

type Entry = {
  name: string;
  bytes: Uint8Array;
  method?: number;
  flags?: number;
  crc?: number;
  externalAttributes?: number;
  descriptorSignature?: boolean;
};

function makeArchive(entries: Entry[]): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = new TextEncoder().encode(entry.name);
    const method = entry.method ?? 0;
    const flags = entry.flags ?? 0x0800;
    const compressed = method === 8 ? new Uint8Array(deflateRawSync(entry.bytes)) : entry.bytes;
    const crc = entry.crc ?? crc32(entry.bytes);
    const hasDescriptor = (flags & 0x0008) !== 0;
    const descriptor = hasDescriptor ? (entry.descriptorSignature === false ? 12 : 16) : 0;
    const local = new Uint8Array(30 + name.length + compressed.length + descriptor);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, flags, true);
    lv.setUint16(8, method, true);
    lv.setUint32(14, descriptor ? 0 : crc, true);
    lv.setUint32(18, descriptor ? 0 : compressed.length, true);
    lv.setUint32(22, descriptor ? 0 : entry.bytes.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    local.set(compressed, 30 + name.length);
    if (descriptor) {
      const dv = new DataView(local.buffer);
      const start = 30 + name.length + compressed.length;
      const descriptorStart = entry.descriptorSignature === false ? start : start + 4;
      if (entry.descriptorSignature !== false) dv.setUint32(start, 0x08074b50, true);
      dv.setUint32(descriptorStart, crc, true);
      dv.setUint32(descriptorStart + 4, compressed.length, true);
      dv.setUint32(descriptorStart + 8, entry.bytes.length, true);
    }
    localParts.push(local);

    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 0x0314, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, flags, true);
    cv.setUint16(10, method, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, compressed.length, true);
    cv.setUint32(24, entry.bytes.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(38, entry.externalAttributes ?? 0, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);
    centralParts.push(central);
    offset += local.length;
  }
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const result = new Uint8Array(offset + centralSize + end.length);
  let cursor = 0;
  for (const part of localParts) { result.set(part, cursor); cursor += part.length; }
  for (const part of centralParts) { result.set(part, cursor); cursor += part.length; }
  result.set(end, cursor);
  return result;
}

test('ZIP STORE round-trip is deterministic and preserves selected game assets', async () => {
  const input = [
    { path: 'models/hero.glb', bytes: new Uint8Array([1, 2, 3, 4]) },
    { path: 'audio/bgm.wav', bytes: new Uint8Array([5, 6, 7]) },
  ];
  const first = createZipArchive(input);
  const second = createZipArchive(input);
  assert.deepEqual(first, second);
  const restored = await parseZipArchive(first);
  assert.deepEqual(restored.map((file) => file.path), ['audio/bgm.wav', 'models/hero.glb']);
  assert.deepEqual(restored[1]!.bytes, input[0]!.bytes);
});

test('ZIP DEFLATE and data descriptors are decompressed with declared-size bounds and CRC verification', async () => {
  const data = new TextEncoder().encode('MungilEngine asset archive '.repeat(80));
  const restored = await parseZipArchive(makeArchive([
    { name: 'models/readme.txt', bytes: data, method: 8 },
    { name: 'audio/voice.wav', bytes: new Uint8Array([2, 4, 6]), flags: 0x0808 },
  ]));
  assert.deepEqual(restored[0]!.bytes, data);
  assert.deepEqual(restored[1]!.bytes, new Uint8Array([2, 4, 6]));
  assert.equal(restored[0]!.crc32, crc32(data));
});

test('ZIP accepts an unsigned data descriptor when its CRC equals the optional descriptor signature', async () => {
  // CRC-32 for these four bytes is exactly 0x08074b50, the optional descriptor
  // signature. An unsigned descriptor must interpret this word as its CRC.
  const bytes = new Uint8Array([0xac, 0x0a, 0x7a, 0xd5]);
  assert.equal(crc32(bytes), 0x08074b50);
  const restored = await parseZipArchive(makeArchive([{
    name: 'models/crc-signature-collision.bin',
    bytes,
    flags: 0x0808,
    descriptorSignature: false,
  }]));
  assert.equal(restored.length, 1);
  assert.deepEqual(restored[0]!.bytes, bytes);
  assert.equal(restored[0]!.crc32, 0x08074b50);
});

test('ZIP rejects traversal, absolute paths, encoded traversal and duplicate case-folded names', async () => {
  for (const name of ['../escape.glb', '/absolute.glb', 'models/%252e%252e/escape.glb']) {
    await assert.rejects(parseZipArchive(makeArchive([{ name, bytes: new Uint8Array([1]) }])));
  }
  await assert.rejects(parseZipArchive(makeArchive([
    { name: 'Models/Hero.glb', bytes: new Uint8Array([1]) },
    { name: 'models/hero.glb', bytes: new Uint8Array([2]) },
  ])), /ZIP_DUPLICATE_PATH|DUPLICATE_OR_CASE_COLLIDING_PATH/);
});

test('ZIP rejects encrypted, symlink, special-file and unsupported compression entries', async () => {
  await assert.rejects(parseZipArchive(makeArchive([{ name: 'a.glb', bytes: new Uint8Array([1]), flags: 0x0801 }])));
  await assert.rejects(parseZipArchive(makeArchive([
    { name: 'link.glb', bytes: new Uint8Array([1]), externalAttributes: (0o120777 << 16) >>> 0 },
  ])), /ZIP_SPECIAL_FILE_REJECTED|ARCHIVE_SYMLINK_REJECTED/);
  await assert.rejects(parseZipArchive(makeArchive([
    { name: 'device.bin', bytes: new Uint8Array([1]), externalAttributes: (0o020600 << 16) >>> 0 },
  ])), /ZIP_SPECIAL_FILE_REJECTED/);
  await assert.rejects(parseZipArchive(makeArchive([{ name: 'a.glb', bytes: new Uint8Array([1]), method: 12 }])));
});

test('ZIP rejects compression bombs before allocating expanded payloads', async () => {
  const large = new TextEncoder().encode('A'.repeat(40_000));
  await assert.rejects(parseZipArchive(makeArchive([{ name: 'models/bomb.glb', bytes: large, method: 8 }])), /ARCHIVE_COMPRESSION_BOMB_DETECTED/);
});

test('ZIP rejects invalid CRC, truncated archives, local/central name mismatch and ZIP64 fields', async () => {
  const badCrc = makeArchive([{ name: 'asset.bin', bytes: new Uint8Array([1, 2, 3]), crc: 7 }]);
  await assert.rejects(parseZipArchive(badCrc), /ZIP_CRC_MISMATCH/);
  await assert.rejects(parseZipArchive(new Uint8Array([0x50, 0x4b, 0x03, 0x04])));
  const mismatch = makeArchive([{ name: 'asset.bin', bytes: new Uint8Array([1]) }]);
  mismatch[30] = 'x'.charCodeAt(0);
  await assert.rejects(parseZipArchive(mismatch), /ZIP_LOCAL_FILENAME_MISMATCH/);
  const zip64 = makeArchive([{ name: 'asset.bin', bytes: new Uint8Array([1]) }]);
  const zip64View = new DataView(zip64.buffer);
  const eocdOffset = zip64.byteLength - 22;
  zip64View.setUint16(eocdOffset + 8, 0xffff, true);
  zip64View.setUint16(eocdOffset + 10, 0xffff, true);
  await assert.rejects(parseZipArchive(zip64), /ZIP64_UNSUPPORTED/);
});

test('ZIP export rejects duplicate and unsafe paths before producing output', () => {
  assert.throws(() => createZipArchive([{ path: '../escape.txt', bytes: new Uint8Array([1]) }]), /ZIP_EXPORT_PATH_UNSAFE/);
  assert.throws(() => createZipArchive([
    { path: 'Assets/a.bin', bytes: new Uint8Array([1]) },
    { path: 'assets/A.bin', bytes: new Uint8Array([2]) },
  ]), /ZIP_EXPORT_DUPLICATE_PATH/);
});

test('ZIP rejects Windows device names, trailing dot/space segments and reparse-point attributes', async () => {
  for (const name of ['models/NUL.txt', 'models/CON.glb', 'models/trailing.', 'models/trailing ', 'models/trailing%20']) {
    await assert.rejects(parseZipArchive(makeArchive([{ name, bytes: new Uint8Array([1]) }])));
    assert.throws(() => createZipArchive([{ path: name, bytes: new Uint8Array([1]) }]));
  }
  await assert.rejects(parseZipArchive(makeArchive([
    { name: 'assets/reparse.bin', bytes: new Uint8Array([1]), externalAttributes: 0x0400 },
  ])), /ZIP_REPARSE_OR_DEVICE_ATTRIBUTE_REJECTED/);
});

test('ZIP canonical Unicode normalization prevents cross-platform duplicate path aliases', async () => {
  const composed = 'models/caf\u00e9.glb';
  const decomposed = 'models/cafe\u0301.glb';
  await assert.rejects(parseZipArchive(makeArchive([
    { name: composed, bytes: new Uint8Array([1]) },
    { name: decomposed, bytes: new Uint8Array([2]) },
  ])), /ZIP_DUPLICATE_PATH|DUPLICATE_OR_CASE_COLLIDING_PATH/);
  assert.throws(() => createZipArchive([
    { path: composed, bytes: new Uint8Array([1]) },
    { path: decomposed, bytes: new Uint8Array([2]) },
  ]), /ZIP_EXPORT_DUPLICATE_PATH/);
});

test('ZIP import budgets can only be tightened below hard defaults', async () => {
  const archive = createZipArchive([{ path: 'asset.bin', bytes: new Uint8Array([1]) }]);
  await assert.rejects(parseZipArchive(archive, { maxEntries: 257 }), /ZIP_LIMIT_OVERRIDE_CANNOT_INCREASE/);
  await assert.rejects(parseZipArchive(archive, { maxCompressionRatio: 121 }), /ZIP_LIMIT_OVERRIDE_CANNOT_INCREASE/);
  assert.equal((await parseZipArchive(archive, { maxEntries: 1, maxArchiveBytes: 1024 })).length, 1);
});
