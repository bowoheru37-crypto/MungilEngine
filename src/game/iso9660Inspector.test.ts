import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ISO9660_LOGICAL_BLOCK_SIZE,
  inspectIso9660,
} from '../engine/iso9660Inspector.ts';

const BLOCK = ISO9660_LOGICAL_BLOCK_SIZE;
const encoder = new TextEncoder();

function writeBothU16(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 8) & 0xff;
  bytes[offset + 3] = value & 0xff;
}

function writeBothU32(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 16) & 0xff;
  bytes[offset + 3] = (value >>> 24) & 0xff;
  bytes[offset + 4] = (value >>> 24) & 0xff;
  bytes[offset + 5] = (value >>> 16) & 0xff;
  bytes[offset + 6] = (value >>> 8) & 0xff;
  bytes[offset + 7] = value & 0xff;
}

function makeDirectoryRecord(
  identifier: Uint8Array,
  extentLba: number,
  byteLength: number,
  directory: boolean,
): Uint8Array {
  const padding = identifier.length % 2 === 0 ? 1 : 0;
  const length = 33 + identifier.length + padding;
  const record = new Uint8Array(length);
  record[0] = length;
  record[1] = 0;
  writeBothU32(record, 2, extentLba);
  writeBothU32(record, 10, byteLength);
  // Recording date is intentionally a fixed, non-interpreted test value.
  record.set([126, 1, 1, 0, 0, 0, 0], 18);
  record[25] = directory ? 0x02 : 0;
  record[26] = 0;
  record[27] = 0;
  writeBothU16(record, 28, 1);
  record[32] = identifier.length;
  record.set(identifier, 33);
  return record;
}

function writeDirectory(bytes: Uint8Array, lba: number, records: Uint8Array[]): void {
  let offset = lba * BLOCK;
  for (const record of records) {
    bytes.set(record, offset);
    offset += record.length;
  }
}

function createMinimalIso(): Uint8Array {
  const image = new Uint8Array(32 * BLOCK);
  const pvd = 16 * BLOCK;
  image[pvd] = 1;
  image.set(encoder.encode('CD001'), pvd + 1);
  image[pvd + 6] = 1;
  image.set(encoder.encode('MUNGIL_TEST_ISO'), pvd + 40);
  writeBothU32(image, pvd + 80, 32);
  writeBothU16(image, pvd + 128, BLOCK);
  image.set(makeDirectoryRecord(new Uint8Array([0]), 20, BLOCK, true), pvd + 156);

  const terminator = 17 * BLOCK;
  image[terminator] = 255;
  image.set(encoder.encode('CD001'), terminator + 1);
  image[terminator + 6] = 1;

  const rootDot = makeDirectoryRecord(new Uint8Array([0]), 20, BLOCK, true);
  const rootParent = makeDirectoryRecord(new Uint8Array([1]), 20, BLOCK, true);
  const readme = makeDirectoryRecord(encoder.encode('README.TXT;1'), 21, 5, false);
  const assets = makeDirectoryRecord(encoder.encode('ASSETS'), 22, BLOCK, true);
  writeDirectory(image, 20, [rootDot, rootParent, readme, assets]);

  const assetsDot = makeDirectoryRecord(new Uint8Array([0]), 22, BLOCK, true);
  const assetsParent = makeDirectoryRecord(new Uint8Array([1]), 20, BLOCK, true);
  const mesh = makeDirectoryRecord(encoder.encode('SCENE.GLB;1'), 23, 4, false);
  const deep = makeDirectoryRecord(encoder.encode('DEEP'), 24, BLOCK, true);
  writeDirectory(image, 22, [assetsDot, assetsParent, mesh, deep]);

  const deepDot = makeDirectoryRecord(new Uint8Array([0]), 24, BLOCK, true);
  const deepParent = makeDirectoryRecord(new Uint8Array([1]), 22, BLOCK, true);
  const deepFile = makeDirectoryRecord(encoder.encode('DEEP.BIN;1'), 25, 3, false);
  writeDirectory(image, 24, [deepDot, deepParent, deepFile]);

  image.set(encoder.encode('hello'), 21 * BLOCK);
  image.set(encoder.encode('glTF'), 23 * BLOCK);
  image.set(encoder.encode('bin'), 25 * BLOCK);
  return image;
}

test('ISO-9660 inspector reads a bounded PVD and directory tree without extracting contents', () => {
  const image = createMinimalIso();
  const result = inspectIso9660(image);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.report.format, 'ISO-9660');
  assert.equal(result.report.readOnly, true);
  assert.equal(result.report.executableContentRun, false);
  assert.equal(result.report.volumeIdentifier, 'MUNGIL_TEST_ISO');
  assert.equal(result.report.volumeBlocks, 32);
  assert.equal(result.report.logicalBlockSize, BLOCK);
  assert.deepEqual(result.report.entries.map((entry) => entry.path).sort(), [
    'ASSETS',
    'ASSETS/DEEP',
    'ASSETS/DEEP/DEEP.BIN',
    'ASSETS/SCENE.GLB',
    'README.TXT',
  ]);
  assert.equal(result.report.entries.find((entry) => entry.path === 'ASSETS')?.type, 'directory');
  assert.equal(result.report.entries.find((entry) => entry.path === 'ASSETS/SCENE.GLB')?.byteLength, 4);
  assert.equal(result.report.entries.some((entry) => 'contents' in entry), false);
  assert.equal(result.report.truncated, false);
});

test('ISO-9660 rejects non-ISO signatures and missing descriptor terminators', () => {
  const badSignature = createMinimalIso();
  badSignature[16 * BLOCK + 1] = 0;
  assert.deepEqual(inspectIso9660(badSignature), {
    ok: false,
    error: 'ISO_INVALID_VOLUME_DESCRIPTOR',
  });

  // End the supplied image immediately after the PVD: the descriptor
  // sequence is incomplete, rather than containing an invalid zero-filled
  // descriptor sector.
  const missingTerminator = createMinimalIso().slice(0, 17 * BLOCK);
  assert.deepEqual(inspectIso9660(missingTerminator), {
    ok: false,
    error: 'ISO_PRIMARY_VOLUME_DESCRIPTOR_NOT_FOUND',
  });
});

test('ISO-9660 rejects images whose declared volume exceeds the supplied bytes', () => {
  const image = createMinimalIso();
  writeBothU32(image, 16 * BLOCK + 80, 33);
  const result = inspectIso9660(image);
  assert.deepEqual(result, { ok: false, error: 'ISO_VOLUME_EXCEEDS_IMAGE_BOUNDS' });
});

test('ISO-9660 rejects path separators and invalid directory record extents', () => {
  const image = createMinimalIso();
  const bad = makeDirectoryRecord(encoder.encode('../SECRET'), 21, 5, false);
  writeDirectory(image, 20, [
    makeDirectoryRecord(new Uint8Array([0]), 20, BLOCK, true),
    makeDirectoryRecord(new Uint8Array([1]), 20, BLOCK, true),
    bad,
  ]);
  const result = inspectIso9660(image);
  assert.deepEqual(result, { ok: false, error: 'ISO_INVALID_DIRECTORY_IDENTIFIER' });

  const outOfRange = createMinimalIso();
  writeDirectory(outOfRange, 20, [
    makeDirectoryRecord(new Uint8Array([0]), 20, BLOCK, true),
    makeDirectoryRecord(new Uint8Array([1]), 20, BLOCK, true),
    makeDirectoryRecord(encoder.encode('LARGE.BIN;1'), 99, 5, false),
  ]);
  assert.deepEqual(inspectIso9660(outOfRange), { ok: false, error: 'ISO_EXTENT_OUT_OF_RANGE' });
});

test('ISO-9660 inspection enforces entry, depth, directory byte and path budgets', () => {
  const manyEntries = createMinimalIso();
  writeDirectory(manyEntries, 20, [
    makeDirectoryRecord(new Uint8Array([0]), 20, BLOCK, true),
    makeDirectoryRecord(new Uint8Array([1]), 20, BLOCK, true),
    makeDirectoryRecord(encoder.encode('A.BIN;1'), 21, 1, false),
    makeDirectoryRecord(encoder.encode('B.BIN;1'), 21, 1, false),
  ]);
  const entries = inspectIso9660(manyEntries, { maxEntries: 1 });
  assert.equal(entries.ok, true);
  if (entries.ok) {
    assert.equal(entries.report.truncated, true);
    assert.ok(entries.report.warnings.includes('ISO_ENTRY_LIMIT'));
    assert.equal(entries.report.entries.length, 1);
  }

  const tooDeep = inspectIso9660(createMinimalIso(), { maxDepth: 1 });
  assert.equal(tooDeep.ok, true);
  if (tooDeep.ok) {
    assert.equal(tooDeep.report.truncated, true);
    assert.ok(tooDeep.report.warnings.some((warning) => warning.startsWith('ISO_DIRECTORY_DEPTH_LIMIT:')));
    assert.ok(tooDeep.report.entries.some((entry) => entry.path === 'ASSETS'));
  }

  const directoryBytes = inspectIso9660(createMinimalIso(), { maxDirectoryBytes: 1024 });
  assert.equal(directoryBytes.ok, true);
  if (directoryBytes.ok) {
    assert.equal(directoryBytes.report.truncated, true);
    assert.ok(directoryBytes.report.warnings.some((warning) => warning.startsWith('ISO_TOTAL_DIRECTORY_BYTE_LIMIT:')));
  }

  const longPath = inspectIso9660(createMinimalIso(), { maxPathChars: 4 });
  assert.equal(longPath.ok, true);
  if (longPath.ok) {
    assert.equal(longPath.report.truncated, true);
    assert.ok(longPath.report.warnings.some((warning) => warning.startsWith('ISO_PATH_LENGTH_LIMIT:')));
  }

  assert.deepEqual(inspectIso9660(createMinimalIso(), { maxEntries: 0 }), {
    ok: false,
    error: 'ISO_INVALID_INSPECTION_LIMIT',
  });
});
