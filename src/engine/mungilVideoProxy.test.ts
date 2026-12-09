import assert from 'node:assert/strict';
import test from 'node:test';
import {
  signMungilVideoFileId,
  verifyMungilVideoFileSignature,
  signMungilVideoJobId,
  verifyMungilVideoJobSignature,
} from './mungilVideoProxy.ts';

test('video file references are signed, bounded and expire after 24 hours', () => {
  const secret = 'a-test-secret-with-sufficient-entropy';
  const nowMs = 1_800_000_000_000;
  const signed = signMungilVideoFileId('file-123', secret, nowMs);
  assert.ok(signed);
  assert.equal(verifyMungilVideoFileSignature('file-123', signed!.signature, secret, signed!.expiresAt, nowMs), true);
  assert.equal(verifyMungilVideoFileSignature('file-999', signed!.signature, secret, signed!.expiresAt, nowMs), false);
  assert.equal(verifyMungilVideoFileSignature('file-123', signed!.signature, secret, signed!.expiresAt, nowMs + 25 * 60 * 60 * 1000), false);
  assert.equal(signMungilVideoFileId('https://example.com/file', secret, nowMs), null);
  assert.equal(signMungilVideoFileId('file-123', 'short', nowMs), null);
});

test('video job references use an independent time-limited HMAC namespace', () => {
  const secret = 'a-test-secret-with-sufficient-entropy';
  const nowMs = 1_800_000_000_000;
  const signed = signMungilVideoJobId('interaction_123', secret, nowMs);
  assert.ok(signed);
  assert.equal(verifyMungilVideoJobSignature('interaction_123', signed!.signature, secret, signed!.expiresAt, nowMs), true);
  assert.equal(verifyMungilVideoJobSignature('interaction_other', signed!.signature, secret, signed!.expiresAt, nowMs), false);
  assert.equal(verifyMungilVideoJobSignature('interaction_123', signed!.signature, secret, signed!.expiresAt, nowMs + 25 * 60 * 60 * 1000), false);
  assert.equal(signMungilVideoJobId('interaction_123', 'short', nowMs), null);
});
