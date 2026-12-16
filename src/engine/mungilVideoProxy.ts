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

function isValidOwnerScope(ownerScope: string): boolean {
  return typeof ownerScope === 'string' &&
    ownerScope.length >= 3 &&
    ownerScope.length <= 512 &&
    !/[\\r\\n\\u0000]/.test(ownerScope);
}

function hmacSignatureFor(namespace: string, id: string, expiresAt: number, secret: string, ownerScope: string): string {
  return createHmac('sha256', secret)
    .update(namespace)
    .update(ownerScope)
    .update('\\0')
    .update(id)
    .update(':')
    .update(String(expiresAt))
    .digest('hex');
}

function signScopedId(
  namespace: string,
  id: string,
  secret: string,
  ownerScope: string,
  nowMs: number,
): SignedMungilVideoFileReference | null {
  if (!FILE_ID_PATTERN.test(id) || typeof secret !== 'string' || secret.length < 16 ||
      !isValidOwnerScope(ownerScope) || !Number.isFinite(nowMs) || nowMs < 0) return null;
  const expiresAt = Math.floor(nowMs / 1000) + MUNGIL_VIDEO_PROXY_TTL_SECONDS;
  return { expiresAt, signature: hmacSignatureFor(namespace, id, expiresAt, secret, ownerScope) };
}

function verifyScopedSignature(
  namespace: string,
  id: string,
  signature: string,
  secret: string,
  expiresAt: number,
  ownerScope: string,
  nowMs: number,
): boolean {
  if (!FILE_ID_PATTERN.test(id) || typeof secret !== 'string' || secret.length < 16 ||
      !isValidOwnerScope(ownerScope) || !Number.isSafeInteger(expiresAt) || !Number.isFinite(nowMs) || nowMs < 0 ||
      typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const nowSeconds = Math.floor(nowMs / 1000);
  if (expiresAt <= nowSeconds || expiresAt > nowSeconds + MUNGIL_VIDEO_PROXY_TTL_SECONDS) return false;
  const expected = hmacSignatureFor(namespace, id, expiresAt, secret, ownerScope);
  const expectedBytes = Buffer.from(expected, 'hex');
  const suppliedBytes = Buffer.from(signature, 'hex');
  return expectedBytes.length === suppliedBytes.length && timingSafeEqual(expectedBytes, suppliedBytes);
}

export function signMungilVideoFileId(
  fileId: string,
  secret: string,
  ownerScope: string,
  nowMs = Date.now(),
): SignedMungilVideoFileReference | null {
  return signScopedId('mungil-video-file:v3:', fileId, secret, ownerScope, nowMs);
}

export function verifyMungilVideoFileSignature(
  fileId: string,
  signature: string,
  secret: string,
  expiresAt: number,
  ownerScope: string,
  nowMs = Date.now(),
): boolean {
  return verifyScopedSignature('mungil-video-file:v3:', fileId, signature, secret, expiresAt, ownerScope, nowMs);
}

export function isValidMungilVideoFileId(fileId: string): boolean {
  return FILE_ID_PATTERN.test(fileId);
}

export function signMungilVideoJobId(
  interactionId: string,
  secret: string,
  ownerScope: string,
  nowMs = Date.now(),
): SignedMungilVideoFileReference | null {
  return signScopedId('mungil-video-job:v2:', interactionId, secret, ownerScope, nowMs);
}

export function verifyMungilVideoJobSignature(
  interactionId: string,
  signature: string,
  secret: string,
  expiresAt: number,
  ownerScope: string,
  nowMs = Date.now(),
): boolean {
  return verifyScopedSignature('mungil-video-job:v2:', interactionId, signature, secret, expiresAt, ownerScope, nowMs);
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
