import crypto from 'node:crypto';
import { readBoundedResponseText } from './runtime/core.ts';

export const FIREBASE_ID_TOKEN_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
export const FIREBASE_ID_TOKEN_MAX_JWKS_BYTES = 64 * 1024;
export const FIREBASE_ID_TOKEN_MAX_JWKS_KEYS = 32;
export const FIREBASE_ID_TOKEN_MAX_TTL_MS = 60 * 60 * 1000;
export const FIREBASE_ID_TOKEN_JWKS_REFRESH_COOLDOWN_MS = 15_000;
export const FIREBASE_ID_TOKEN_CLOCK_SKEW_SEC = 60;

export interface FirebaseIdentityToken {
  uid: string;
  email: string;
  emailVerified: true;
  authTime: number;
  issuedAt: number;
  expiresAt: number;
  signInProvider?: string;
}

export interface FirebaseJwksCacheEntry {
  keys: Array<Record<string, unknown>>;
  expiresAtMs: number;
}

export interface VerifyFirebaseIdTokenOptions {
  projectId: string;
  nowMs?: number;
  fetchImpl?: typeof fetch;
  jwksOverride?: Array<Record<string, unknown>>;
}

const jwksCache = new Map<string, FirebaseJwksCacheEntry>();
const jwksFetchInFlight = new Map<string, Promise<Array<Record<string, unknown>>>>();
const jwksForcedRefreshAtMs = new Map<string, number>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function decodeJwtSegment(segment: string): Record<string, unknown> | null {
  if (!segment || segment.length > 16_384 || !/^[A-Za-z0-9_-]+$/.test(segment)) return null;
  try {
    const decoded = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed: unknown = JSON.parse(decoded);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function parseBearerJwt(token: string): {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signingInput: string;
  signature: Buffer;
} | null {
  if (typeof token !== 'string' || token.length > 16_384) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const header = decodeJwtSegment(parts[0]!);
  const payload = decodeJwtSegment(parts[1]!);
  const signaturePart = parts[2]!;
  if (!header || !payload || !/^[A-Za-z0-9_-]+$/.test(signaturePart)) return null;
  const signature = Buffer.from(signaturePart, 'base64url');
  if (signature.length !== 256 && signature.length !== 384 && signature.length !== 512) return null;
  return { header, payload, signingInput: parts.slice(0, 2).join('.'), signature };
}

function safeProjectId(projectId: string): string {
  if (typeof projectId !== 'string' || !/^[a-z][a-z0-9-]{4,62}$/.test(projectId)) {
    throw new TypeError('Firebase project ID is invalid or missing.');
  }
  return projectId;
}

async function fetchFirebaseJwks(
  fetchImpl: typeof fetch,
  projectId: string,
  nowMs: number,
  forceRefresh = false,
): Promise<Array<Record<string, unknown>>> {
  const cached = jwksCache.get(projectId);
  if (!forceRefresh && cached && cached.expiresAtMs > nowMs) return cached.keys;

  // Coalesce both normal cache misses and forced unknown-kid refreshes. Check
  // the in-flight request before the cooldown so concurrent callers share it.
  const inFlight = jwksFetchInFlight.get(projectId);
  if (inFlight) return inFlight;

  if (forceRefresh) {
    const lastForcedRefresh = jwksForcedRefreshAtMs.get(projectId);
    if (lastForcedRefresh !== undefined &&
        nowMs - lastForcedRefresh < FIREBASE_ID_TOKEN_JWKS_REFRESH_COOLDOWN_MS) {
      // Reuse the last known key set during the cooldown. An unknown kid will
      // still fail verification, but cannot force another outbound request.
      if (cached) return cached.keys;
      throw new Error('Firebase signing-key refresh is temporarily rate limited.');
    }
    // Set before starting I/O so failures are also covered by the cooldown.
    jwksForcedRefreshAtMs.set(projectId, nowMs);
  }

  const fetchPromise = (async (): Promise<Array<Record<string, unknown>>> => {
    const response = await fetchImpl(FIREBASE_ID_TOKEN_JWKS_URL, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) throw new Error(`Firebase signing-key endpoint returned HTTP ${response.status}.`);
    const bodyText = await readBoundedResponseText(response, FIREBASE_ID_TOKEN_MAX_JWKS_BYTES, {
      checkContentLength: true,
      emptyIfNoBody: false,
      onExceedError: () => new Error('Firebase signing-key response exceeded its size limit.'),
    });
    let body: unknown;
    try {
      body = JSON.parse(bodyText ?? '{}');
    } catch {
      throw new Error('Firebase signing-key response is malformed.');
    }
    if (!isRecord(body) || !Array.isArray(body.keys) || body.keys.length < 1 ||
        body.keys.length > FIREBASE_ID_TOKEN_MAX_JWKS_KEYS) {
      throw new Error('Firebase signing-key response has an invalid key set.');
    }
    const keys = body.keys.filter((key): key is Record<string, unknown> =>
      isRecord(key) && key.kty === 'RSA' && key.use === 'sig' &&
      key.alg === 'RS256' && typeof key.kid === 'string' &&
      /^[A-Za-z0-9_-]{1,128}$/.test(key.kid),
    );
    if (keys.length < 1) throw new Error('Firebase signing-key response has no usable RSA signing keys.');

    let ttlMs = 5 * 60 * 1000;
    const maxAge = response.headers.get('cache-control')?.match(/(?:^|,)\\s*max-age=(\\d+)/i);
    if (maxAge?.[1]) ttlMs = Math.max(30_000, Math.min(FIREBASE_ID_TOKEN_MAX_TTL_MS, Number(maxAge[1]) * 1000));
    jwksCache.set(projectId, { keys, expiresAtMs: nowMs + ttlMs });
    while (jwksCache.size > 8) {
      const oldest = jwksCache.keys().next();
      if (oldest.done) break;
      jwksCache.delete(oldest.value);
    }
    return keys;
  })();

  jwksFetchInFlight.set(projectId, fetchPromise);
  try {
    return await fetchPromise;
  } finally {
    if (jwksFetchInFlight.get(projectId) === fetchPromise) jwksFetchInFlight.delete(projectId);
  }
}

export function clearFirebaseIdTokenJwksCacheForTests(): void {
  jwksCache.clear();
  jwksFetchInFlight.clear();
  jwksForcedRefreshAtMs.clear();
}

export async function verifyFirebaseIdToken(
  token: string,
  options: VerifyFirebaseIdTokenOptions,
): Promise<FirebaseIdentityToken> {
  const projectId = safeProjectId(options.projectId);
  const nowMs = options.nowMs ?? Date.now();
  if (!Number.isFinite(nowMs) || nowMs <= 0) throw new TypeError('Firebase token verification time is invalid.');

  const decoded = parseBearerJwt(token);
  if (!decoded) throw new Error('Firebase ID token is malformed.');
  const { header, payload, signingInput, signature } = decoded;
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(header.kid) ||
      header.typ !== 'JWT' ||
      Object.keys(header).some((key) => !['alg', 'kid', 'typ'].includes(key))) {
    throw new Error('Firebase ID token header is invalid.');
  }

  let keys = options.jwksOverride ?? await fetchFirebaseJwks(options.fetchImpl ?? fetch, projectId, nowMs);
  let matchingKey = keys.find((key) => key.kid === header.kid);
  if (!matchingKey && !options.jwksOverride) {
    keys = await fetchFirebaseJwks(options.fetchImpl ?? fetch, projectId, nowMs, true);
    matchingKey = keys.find((key) => key.kid === header.kid);
  }
  if (!matchingKey) throw new Error('Firebase ID token signing key was not found.');

  let signatureValid = false;
  try {
    const publicKey = crypto.createPublicKey({ key: matchingKey as crypto.JsonWebKey, format: 'jwk' });
    signatureValid = crypto.verify('RSA-SHA256', Buffer.from(signingInput, 'utf8'), publicKey, signature);
  } catch {
    throw new Error('Firebase ID token signing key is invalid.');
  }
  if (!signatureValid) throw new Error('Firebase ID token signature is invalid.');

  const nowSec = Math.floor(nowMs / 1000);
  const skew = FIREBASE_ID_TOKEN_CLOCK_SKEW_SEC;
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Firebase ID token issuer does not match the configured project.');
  }
  if (payload.aud !== projectId) throw new Error('Firebase ID token audience does not match the configured project.');
  if (typeof payload.sub !== 'string' || payload.sub.length < 1 || payload.sub.length > 128 ||
      !/^[^\u0000-\u001f\u007f]+$/.test(payload.sub)) {
    throw new Error('Firebase ID token subject is invalid.');
  }
  if (!Number.isInteger(payload.iat) || !Number.isInteger(payload.exp) ||
      !Number.isInteger(payload.auth_time)) {
    throw new Error('Firebase ID token time claims are invalid.');
  }
  const issuedAt = payload.iat as number;
  const expiresAt = payload.exp as number;
  const authTime = payload.auth_time as number;
  if (issuedAt < 1 || authTime < 1 ||
      issuedAt > nowSec + skew || authTime > nowSec + skew ||
      authTime > issuedAt ||
      expiresAt <= nowSec - skew || expiresAt <= issuedAt ||
      expiresAt - issuedAt > 3600 + skew || authTime > expiresAt) {
    throw new Error('Firebase ID token is expired or has invalid time bounds.');
  }
  if (payload.email_verified !== true) {
    throw new Error('Firebase account email must be verified.');
  }
  if (payload.firebase !== undefined) {
    if (!isRecord(payload.firebase) ||
        (payload.firebase.sign_in_provider !== undefined &&
          (typeof payload.firebase.sign_in_provider !== 'string' ||
           payload.firebase.sign_in_provider.length > 128))) {
      throw new Error('Firebase ID token authentication metadata is invalid.');
    }
  }

  const email = typeof payload.email === 'string' && payload.email.length <= 320 ? payload.email : '';
  const signInProvider = isRecord(payload.firebase) && typeof payload.firebase.sign_in_provider === 'string'
    ? payload.firebase.sign_in_provider
    : undefined;
  return {
    uid: payload.sub,
    email,
    emailVerified: true,
    authTime,
    issuedAt,
    expiresAt,
    ...(signInProvider ? { signInProvider } : {}),
  };
}
