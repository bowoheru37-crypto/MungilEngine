import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveTrustedMungilVideoRedirect as resolveLegacyTrustedMungilVideoRedirect } from './mungilVideoRedirect.ts';
import {
  resolveTrustedMungilVideoRedirect,
  signMungilVideoFileId,
  verifyMungilVideoFileSignature,
  signMungilVideoJobId,
  verifyMungilVideoJobSignature,
} from './mungilVideoProxy.ts';

test('video file references are signed, bounded and expire after 24 hours', () => {
  const secret = 'a-test-secret-with-sufficient-entropy';
  const nowMs = 1_800_000_000_000;
  const signed = signMungilVideoFileId('file-123', secret, 'user:google:test-subject', nowMs);
  assert.ok(signed);
  assert.equal(verifyMungilVideoFileSignature('file-123', signed!.signature, secret, signed!.expiresAt, 'user:google:test-subject', nowMs), true);
  assert.equal(verifyMungilVideoFileSignature('file-123', '00'.repeat(32), secret, signed!.expiresAt, 'user:google:test-subject', nowMs), false);
  assert.equal(verifyMungilVideoFileSignature('file-123', signed!.signature, secret, signed!.expiresAt, 'user:google:other-subject', nowMs), false);
  assert.equal(verifyMungilVideoFileSignature('file-999', signed!.signature, secret, signed!.expiresAt, 'user:google:test-subject', nowMs), false);
  assert.equal(verifyMungilVideoFileSignature('file-123', signed!.signature, secret, signed!.expiresAt, 'user:google:test-subject', nowMs + 25 * 60 * 60 * 1000), false);
  assert.equal(signMungilVideoFileId('https://example.com/file', secret, 'user:google:test-subject', nowMs), null);
  assert.equal(signMungilVideoFileId('file-123', 'short', 'user:google:test-subject', nowMs), null);
});

test('video job references use an independent time-limited HMAC namespace', () => {
  const secret = 'a-test-secret-with-sufficient-entropy';
  const nowMs = 1_800_000_000_000;
  const signed = signMungilVideoJobId('interaction_123', secret, 'user:google:test-subject', nowMs);
  assert.ok(signed);
  assert.equal(verifyMungilVideoJobSignature('interaction_123', signed!.signature, secret, signed!.expiresAt, 'user:google:test-subject', nowMs), true);
  assert.equal(verifyMungilVideoJobSignature('interaction_123', signed!.signature, secret, signed!.expiresAt, 'user:google:other-subject', nowMs), false);
  assert.equal(verifyMungilVideoJobSignature('interaction_other', signed!.signature, secret, signed!.expiresAt, 'user:google:test-subject', nowMs), false);
  assert.equal(verifyMungilVideoJobSignature('interaction_123', signed!.signature, secret, signed!.expiresAt, 'user:google:test-subject', nowMs + 25 * 60 * 60 * 1000), false);
  assert.equal(signMungilVideoJobId('interaction_123', 'short', 'user:google:test-subject', nowMs), null);
});

test('video proxy redirect accepts only HTTPS Google API/media hosts', () => {
  assert.equal(resolveLegacyTrustedMungilVideoRedirect, resolveTrustedMungilVideoRedirect);
  const base = 'https://generativelanguage.googleapis.com/v1beta/files/file-123:download?alt=media';
  assert.equal(
    resolveTrustedMungilVideoRedirect('https://storage.googleapis.com/bucket/video.mp4', base)?.hostname,
    'storage.googleapis.com',
  );
  assert.equal(
    resolveTrustedMungilVideoRedirect('https://r2.googleusercontent.com/video.mp4', base)?.hostname,
    'r2.googleusercontent.com',
  );
  assert.equal(resolveTrustedMungilVideoRedirect('https://attacker.example/video.mp4', base), null);
  assert.equal(resolveTrustedMungilVideoRedirect('http://storage.googleapis.com/video.mp4', base), null);
  assert.equal(resolveTrustedMungilVideoRedirect('//attacker.example/video.mp4', base), null);
  assert.equal(resolveTrustedMungilVideoRedirect('https://user:pass@storage.googleapis.com/video.mp4', base), null);
  assert.equal(resolveTrustedMungilVideoRedirect('https://storage.googleapis.com:8443/video.mp4', base), null);
  assert.equal(resolveTrustedMungilVideoRedirect('javascript:alert(1)', base), null);
  assert.equal(resolveTrustedMungilVideoRedirect('https://storage.googleapis.com/' + 'x'.repeat(4_100), base), null);
});

test('video proxy redirect resolves relative locations against a trusted provider URL', () => {
  const base = 'https://generativelanguage.googleapis.com/v1beta/files/file-123:download';
  const redirect = resolveTrustedMungilVideoRedirect('/v1beta/files/file-123:download?alt=media', base);
  assert.equal(redirect?.origin, 'https://generativelanguage.googleapis.com');
  assert.equal(redirect?.hash, '');
});
