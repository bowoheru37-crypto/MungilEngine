/** Signed, short-scope references for proxying provider-owned media without exposing API keys. */
import { createHmac, timingSafeEqual } from 'node:crypto';

const FILE_ID_PATTERN = /^[A-Za-z0-9_-]{1,160}$/;

export function signMungilVideoFileId(fileId: string, secret: string): string | null {
  if (!FILE_ID_PATTERN.test(fileId) || typeof secret !== 'string' || secret.length < 16) return null;
  return createHmac('sha256', secret).update('mungil-video-file:v1:').update(fileId).digest('hex');
}

export function verifyMungilVideoFileSignature(fileId: string, signature: string, secret: string): boolean {
  const expected = signMungilVideoFileId(fileId, secret);
  if (!expected || typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expectedBytes = Buffer.from(expected, 'hex');
  const suppliedBytes = Buffer.from(signature, 'hex');
  return expectedBytes.length === suppliedBytes.length && timingSafeEqual(expectedBytes, suppliedBytes);
}

export function isValidMungilVideoFileId(fileId: string): boolean {
  return FILE_ID_PATTERN.test(fileId);
}
