/** Time-limited HMAC references & trusted download redirects for provider-owned video files. */
import { createHmac, timingSafeEqual } from 'node:crypto';

const FILE_ID_PATTERN = /^[A-Za-z0-9_-]{1,160}$/;
export const MUNGIL_VIDEO_PROXY_TTL_SECONDS = 24 * 60 * 60;

const TRUSTED_GOOGLE_MEDIA_DOMAINS = [
  'googleapis.com',
  'googleusercontent.com',
  'googlevideo.com',
] as const;

export interface SignedMungilVideoFileReference {
  readonly expiresAt: number;
  readonly signature: string;
}

function hmacSignatureFor(namespace: string, id: string, expiresAt: number, secret: string): string {
  return createHmac('sha256', secret)
    .update(namespace)
    .update(id)
    .update(':')
    .update(String(expiresAt))
    .digest('hex');
}

function signScopedId(
  namespace: string,
  id: string,
  secret: string,
  nowMs: number,
): SignedMungilVideoFileReference | null {
  if (!FILE_ID_PATTERN.test(id) || typeof secret !== 'string' || secret.length < 16 ||
      !Number.isFinite(nowMs) || nowMs < 0) return null;
  const expiresAt = Math.floor(nowMs / 1000) + MUNGIL_VIDEO_PROXY_TTL_SECONDS;
  return { expiresAt, signature: hmacSignatureFor(namespace, id, expiresAt, secret) };
}

function verifyScopedSignature(
  namespace: string,
  id: string,
  signature: string,
  secret: string,
  expiresAt: number,
  nowMs: number,
): boolean {
  if (!FILE_ID_PATTERN.test(id) || typeof secret !== 'string' || secret.length < 16 ||
      !Number.isSafeInteger(expiresAt) || !Number.isFinite(nowMs) || nowMs < 0 ||
      typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const nowSeconds = Math.floor(nowMs / 1000);
  if (expiresAt <= nowSeconds || expiresAt > nowSeconds + MUNGIL_VIDEO_PROXY_TTL_SECONDS) return false;
  const expected = hmacSignatureFor(namespace, id, expiresAt, secret);
  const expectedBytes = Buffer.from(expected, 'hex');
  const suppliedBytes = Buffer.from(signature, 'hex');
  return expectedBytes.length === suppliedBytes.length && timingSafeEqual(expectedBytes, suppliedBytes);
}

export function signMungilVideoFileId(
  fileId: string,
  secret: string,
  nowMs = Date.now(),
): SignedMungilVideoFileReference | null {
  return signScopedId('mungil-video-file:v2:', fileId, secret, nowMs);
}

export function verifyMungilVideoFileSignature(
  fileId: string,
  signature: string,
  secret: string,
  expiresAt: number,
  nowMs = Date.now(),
): boolean {
  return verifyScopedSignature('mungil-video-file:v2:', fileId, signature, secret, expiresAt, nowMs);
}

export function isValidMungilVideoFileId(fileId: string): boolean {
  return FILE_ID_PATTERN.test(fileId);
}

export function signMungilVideoJobId(
  interactionId: string,
  secret: string,
  nowMs = Date.now(),
): SignedMungilVideoFileReference | null {
  return signScopedId('mungil-video-job:v1:', interactionId, secret, nowMs);
}

export function verifyMungilVideoJobSignature(
  interactionId: string,
  signature: string,
  secret: string,
  expiresAt: number,
  nowMs = Date.now(),
): boolean {
  return verifyScopedSignature('mungil-video-job:v1:', interactionId, signature, secret, expiresAt, nowMs);
}

export function resolveTrustedMungilVideoRedirect(
  location: string | null | undefined,
  currentUrl: string,
): URL | null {
  if (typeof location !== 'string' || location.length === 0 || location.length > 4_096) return null;

  let target: URL;
  try {
    target = new URL(location, currentUrl);
  } catch {
    return null;
  }

  const hostname = target.hostname.toLowerCase();
  const trustedHost = TRUSTED_GOOGLE_MEDIA_DOMAINS.some(
    (domain) => hostname === domain || hostname.endsWith('.' + domain),
  );
  if (
    target.protocol !== 'https:' ||
    !trustedHost ||
    target.username !== '' ||
    target.password !== '' ||
    (target.port !== '' && target.port !== '443')
  ) return null;

  target.hash = '';
  return target;
}
