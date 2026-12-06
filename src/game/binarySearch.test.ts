import assert from 'node:assert/strict';
import test from 'node:test';
import {
  findBytePattern,
  MAX_BINARY_SEARCH_PATTERN_BYTES,
  parseHexBytePattern,
} from '../engine/binarySearch';

test('hex pattern parser accepts separated and compact bytes', () => {
  assert.deepEqual(parseHexBytePattern('DE AD BE EF'), new Uint8Array([0xde, 0xad, 0xbe, 0xef]));
  assert.deepEqual(parseHexBytePattern('deadbeef'), new Uint8Array([0xde, 0xad, 0xbe, 0xef]));
});

test('hex pattern parser rejects malformed and oversized input', () => {
  for (const value of ['', '  ', 'A', 'DEG0', 'DE-AD', '0xDE', 'DE AD F', 'GG']) {
    assert.equal(parseHexBytePattern(value), null, value);
  }
  assert.equal(parseHexBytePattern('AA'.repeat(MAX_BINARY_SEARCH_PATTERN_BYTES))?.length, MAX_BINARY_SEARCH_PATTERN_BYTES);
  assert.equal(parseHexBytePattern('AA'.repeat(MAX_BINARY_SEARCH_PATTERN_BYTES + 1)), null);
  assert.equal(parseHexBytePattern(' '.repeat(2_049)), null);
});

test('KMP byte search finds matches at start, middle and end', () => {
  const data = new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0x00, 0xde, 0xad]);
  assert.equal(findBytePattern(data, new Uint8Array([0xde, 0xad])), 0);
  assert.equal(findBytePattern(data, new Uint8Array([0xbe, 0xef, 0x00])), 2);
  assert.equal(findBytePattern(data, new Uint8Array([0xde, 0xad])), 0);
  assert.equal(findBytePattern(data, new Uint8Array([0xad])), 1);
});

test('KMP handles overlapping prefixes and rejects empty/oversized needles', () => {
  assert.equal(findBytePattern(new Uint8Array([1, 1, 1, 1, 2]), new Uint8Array([1, 1, 2])), 2);
  assert.equal(findBytePattern(new Uint8Array([1, 2, 3]), new Uint8Array([])), -1);
  assert.equal(findBytePattern(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 3, 4])), -1);
  assert.equal(findBytePattern(new Uint8Array([1]), new Uint8Array(MAX_BINARY_SEARCH_PATTERN_BYTES + 1)), -1);
});
