import assert from 'node:assert/strict';
import test from 'node:test';
import { base64ToUint8, formatBytes } from './domUtils';

test('shared base64 decoder returns exact bytes and preserves invalid-input errors', () => {
  assert.deepEqual(Array.from(base64ToUint8('AAECA/8=')), [0, 1, 2, 3, 255]);
  assert.throws(() => base64ToUint8('not base64!'));
});

test('shared byte formatter retains the established display units', () => {
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(1_572_864), '1.50 MB');
});
