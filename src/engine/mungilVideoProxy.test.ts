/** Time-limited HMAC references for provider-owned video files. */
import { createHmac, timingSafeEqual } from 'node:crypto';

const FILE_ID_PATTERN = /^[A-Za-z0-9_-]{1,160}$/;
export const MUNGIL_VIDEO_PROXY_TTL_SECONDS = 24 * 60 * 60;

export interface SignedMungilVideoFileReference {
  readonly expiresAt: number;
  readonly signature: string;
}

function signatureFor(fileId: string, expiresAt: number, secret: string): string {
  return createHmac('sha256', secret)
    .update('mungil-video-file:v2:')
    .update(fileId)
    .update(':')
    .update(String(expiresAt))
    .digest('hex');
}

export function signMungilVideoFileId(
  fileId: string,
  secret: string,
  nowMs = Date.now(),
): SignedMungilVideoFileReference | null {
  if (!FILE_ID_PATTERN.test(fileId) || typeof secret !== 'string' || secret.length < 16 ||
      !Number.isFinite(nowMs) || nowMs < 0) return null;
  const issuedAt = Math.floor(nowMs / 1000);
  const expiresAt = issuedAt + MUNGIL_VIDEO_PROXY_TTL_SECONDS;
  return { expiresAt, signature: signatureFor(fileId, expiresAt, secret) };
}

export function verifyMungilVideoFileSignature(
  fileId: string,
  signature: string,
  secret: string,
  expiresAt: number,
  nowMs = Date.now(),
): boolean {
  if (!FILE_ID_PATTERN.test(fileId) || typeof secret !== 'string' || secret.length < 16 ||
      !Number.isSafeInteger(expiresAt) || !Number.isFinite(nowMs) || nowMs < 0 ||
      typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const nowSeconds = Math.floor(nowMs / 1000);
  if (expiresAt <= nowSeconds || expiresAt > nowSeconds + MUNGIL_VIDEO_PROXY_TTL_SECONDS) return false;
  const expected = signatureFor(fileId, expiresAt, secret);
  const expectedBytes = Buffer.from(expected, 'hex');
  const suppliedBytes = Buffer.from(signature, 'hex');
  return expectedBytes.length === suppliedBytes.length && timingSafeEqual(expectedBytes, suppliedBytes);
}

export function isValidMungilVideoFileId(fileId: string): boolean {
  return FILE_ID_PATTERN.test(fileId);
}

function jobSignatureFor(interactionId: string, expiresAt: number, secret: string): string {
  return createHmac('sha256', secret)
    .update('mungil-video-job:v1:')
    .update(interactionId)
    .update(':')
    .update(String(expiresAt))
    .digest('hex');
}

export function signMungilVideoJobId(
  interactionId: string,
  secret: string,
  nowMs = Date.now(),
): SignedMungilVideoFileReference | null {
  if (!FILE_ID_PATTERN.test(interactionId) || typeof secret !== 'string' || secret.length < 16 ||
      !Number.isFinite(nowMs) || nowMs < 0) return null;
  const expiresAt = Math.floor(nowMs / 1000) + MUNGIL_VIDEO_PROXY_TTL_SECONDS;
  return { expiresAt, signature: jobSignatureFor(interactionId, expiresAt, secret) };
}

export function verifyMungilVideoJobSignature(
  interactionId: string,
  signature: string,
  secret: string,
  expiresAt: number,
  nowMs = Date.now(),
): boolean {
  if (!FILE_ID_PATTERN.test(interactionId) || typeof secret !== 'string' || secret.length < 16 ||
      !Number.isSafeInteger(expiresAt) || !Number.isFinite(nowMs) || nowMs < 0 ||
      typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const nowSeconds = Math.floor(nowMs / 1000);
  if (expiresAt <= nowSeconds || expiresAt > nowSeconds + MUNGIL_VIDEO_PROXY_TTL_SECONDS) return false;
  const expected = jobSignatureFor(interactionId, expiresAt, secret);
  const expectedBytes = Buffer.from(expected, 'hex');
  const suppliedBytes = Buffer.from(signature, 'hex');
  return expectedBytes.length === suppliedBytes.length && timingSafeEqual(expectedBytes, suppliedBytes);
}

test('job references use a separate time-limited HMAC namespace', () => {
  const secret = 'a-test-secret-with-sufficient-entropy';
  const nowMs = 1_800_000_000_000;
  const signed = signMungilVideoJobId('interaction_123', secret, nowMs);
  assert.ok(signed);
  assert.equal(verifyMungilVideoJobSignature('interaction_123', signed!.signature, secret, signed!.expiresAt, nowMs), true);
  assert.equal(verifyMungilVideoJobSignature('interaction_other', signed!.signature, secret, signed!.expiresAt, nowMs), false);
  assert.equal(verifyMungilVideoJobSignature('interaction_123', signed!.signature, secret, signed!.expiresAt, nowMs + 25 * 60 * 60 * 1000), false);
  assert.equal(signMungilVideoJobId('interaction_123', 'short', nowMs), null);
});
