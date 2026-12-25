import { createHash, createPublicKey, verify, type JsonWebKey, type KeyObject } from 'node:crypto';
import { isPlainRecord, readBoundedResponseText, stripUnsafeKeysDeep } from './runtime/core.ts';
import { createUpstashRestRequest, resolveUpstashRestConnection, type UpstashRestConnectionOptions } from './upstashRest.ts';

/**
 * Server-side Firebase ID Token verifier (SecureToken RS256 JWKS + session revocation watermarks).
 *
 * Uses Google's public SecureToken JWK endpoint so signature, issuer, audience,
 * expiry, `auth_time`, and email-verification checks work with zero IAM permissions.
 * Pluggable revocation watermarks / checkers enforce session invalidation fail-closed.
 */

const FIREBASE_ACCOUNT_LOOKUP_URL = 'https://identitytoolkit.googleapis.com/v1/accounts:lookup';
const MAX_FIREBASE_ACCOUNT_RESPONSE_BYTES = 32 * 1024;

export const FIREBASE_SECURE_TOKEN_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
export const MAX_FIREBASE_TOKEN_BYTES = 8_192;
export const MAX_JWKS_RESPONSE_BYTES = 128 * 1024;
export const DEFAULT_CLOCK_TOLERANCE_SEC = 5;
export const MIN_JWKS_TTL_MS = 60_000;
export const MAX_JWKS_TTL_MS = 3_600_000;

const FIREBASE_PROJECT_ID_REGEX = /^[a-z0-9-]{4,64}$/;
const FIREBASE_UID_REGEX = /^[A-Za-z0-9:_-]{1,128}$/;
const MAX_REVOCATION_ENTRIES = 4_096;

export interface VerifiedFirebaseIdToken {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  authTimeSec: number;
  issuedAtSec: number;
  expiresAtSec: number;
  signInProvider: string | null;
  issuer: string;
  audience: string;
}

export interface FirebaseAccountStatus {
  uid: string;
  disabled: boolean;
  emailVerified: boolean;
  validSince: number;
}

export class FirebaseTokenVerificationError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 401) {
    super(message);
    this.name = 'FirebaseTokenVerificationError';
    this.code = code;
    this.status = status;
  }
}

export async function lookupFirebaseAccountStatus(
  idToken: string,
  options: { webApiKey: string; fetchImpl?: typeof fetch },
): Promise<FirebaseAccountStatus> {
  const apiKey = options.webApiKey.trim();
  if (!apiKey || apiKey.length > 256 || /[\r\n]/.test(apiKey)) {
    throw new TypeError('Firebase Web API key is not configured.');
  }
  const fetchImpl = options.fetchImpl ?? fetch;
  const response = await fetchImpl(`${FIREBASE_ACCOUNT_LOOKUP_URL}?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) {
    if (response.status === 400 || response.status === 401 || response.status === 403) {
      let errorCode = '';
      try {
        const errorText = await readBoundedResponseText(response, 8 * 1024, {
          checkContentLength: true,
          emptyIfNoBody: false,
          onExceedError: () => new Error('Firebase account error response exceeded its size limit.'),
        });
        const errorBody: unknown = JSON.parse(errorText ?? '{}');
        if (isPlainRecord(errorBody) && isPlainRecord(errorBody.error) && typeof errorBody.error.message === 'string') {
          errorCode = errorBody.error.message;
        }
      } catch {
        throw new Error('Firebase account status service is unavailable.');
      }
      if (/^(INVALID_ID_TOKEN|USER_DISABLED|USER_NOT_FOUND|TOKEN_EXPIRED)$/i.test(errorCode)) {
        throw Object.assign(new Error('Firebase account token is no longer valid.'), { code: 'INVALID_ACCOUNT_TOKEN' });
      }
    }
    throw new Error('Firebase account status service is unavailable.');
  }
  const bodyText = await readBoundedResponseText(response, MAX_FIREBASE_ACCOUNT_RESPONSE_BYTES, {
    checkContentLength: true,
    emptyIfNoBody: false,
    onExceedError: () => new Error('Firebase account response exceeded its size limit.'),
  });
  let body: unknown;
  try {
    body = JSON.parse(bodyText ?? '{}');
  } catch {
    throw new Error('Firebase account response is malformed.');
  }
  if (!isPlainRecord(body) || !Array.isArray(body.users) || body.users.length !== 1) {
    throw new Error('Firebase account response is invalid.');
  }
  const user = body.users[0];
  if (!isPlainRecord(user) || typeof user.localId !== 'string' ||
      typeof user.disabled !== 'boolean' || typeof user.emailVerified !== 'boolean' ||
      typeof user.validSince !== 'string' || !/^\d{1,16}$/.test(user.validSince)) {
    throw new Error('Firebase account status claims are incomplete.');
  }
  const validSince = Number(user.validSince);
  if (!Number.isSafeInteger(validSince) || validSince < 0) {
    throw new Error('Firebase account revocation timestamp is invalid.');
  }
  return {
    uid: user.localId,
    disabled: user.disabled,
    emailVerified: user.emailVerified,
    validSince,
  };
}

export interface FirebaseRevocationWatermarkStore {
  getRevokedBeforeSec: (uid: string) => Promise<number | null>;
  revokeSessionsAtSec: (uid: string, revokedAtSec: number) => Promise<void>;
  ping?: () => Promise<boolean>;
}

/**
 * Bounded in-memory session revocation watermark store for development & unit testing.
 * Keeps up to `maxEntries` most recent revocation watermarks.
 */
export class InMemoryFirebaseRevocationStore implements FirebaseRevocationWatermarkStore {
  private readonly entries = new Map<string, number>();
  private readonly maxEntries: number;

  constructor(maxEntries = MAX_REVOCATION_ENTRIES) {
    this.maxEntries = Math.max(16, Math.min(32_768, Math.floor(maxEntries)));
  }

  async getRevokedBeforeSec(uid: string): Promise<number | null> {
    if (!FIREBASE_UID_REGEX.test(uid)) return null;
    const val = this.entries.get(uid);
    return val === undefined ? null : val;
  }

  async revokeSessionsAtSec(uid: string, revokedAtSec: number): Promise<void> {
    if (!FIREBASE_UID_REGEX.test(uid) || !Number.isSafeInteger(revokedAtSec) || revokedAtSec < 0) {
      throw new FirebaseTokenVerificationError('FIREBASE_INVALID_UID', 'Invalid Firebase UID for session revocation.', 400);
    }
    const existing = this.entries.get(uid);
    const nextWatermark = existing === undefined ? revokedAtSec : Math.max(existing, revokedAtSec);
    if (!this.entries.has(uid) && this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next();
      if (!oldest.done) this.entries.delete(oldest.value);
    }
    this.entries.delete(uid);
    this.entries.set(uid, nextWatermark);
  }

  async ping(): Promise<boolean> {
    return true;
  }
}

export interface UpstashFirebaseRevocationStoreOptions extends UpstashRestConnectionOptions {
  prefix?: string;
  timeoutMs?: number;
  ttlSeconds?: number;
  fetchImpl?: typeof fetch;
}

const REVOKE_FIREBASE_SESSIONS_ATOMIC_SCRIPT = [
  "local requested = tonumber(ARGV[1])",
  "if not requested or requested < 0 then return redis.error_reply('invalid revocation watermark') end",
  "local currentRaw = redis.call('GET', KEYS[1])",
  "if currentRaw then",
  "  local current = tonumber(currentRaw)",
  "  if not current or current < 0 then return redis.error_reply('invalid stored revocation watermark') end",
  "  if current > requested then requested = current end",
  "end",
  "redis.call('SET', KEYS[1], tostring(requested), 'EX', ARGV[2])",
  "return requested",
].join('\\n');

/**
 * Shared fail-closed Firebase session revocation store backed by Upstash Redis REST.
 */
export class UpstashFirebaseRevocationStore implements FirebaseRevocationWatermarkStore {
  private readonly url: string;
  private readonly token: string;
  private readonly prefix: string;
  private readonly timeoutMs: number;
  private readonly ttlSeconds: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: UpstashFirebaseRevocationStoreOptions) {
    const connection = resolveUpstashRestConnection(options);
    this.url = connection.url;
    this.token = connection.token;
    this.prefix = (options.prefix ?? 'mungil:fb-revoked').replace(/[^a-zA-Z0-9:_-]/g, '').slice(0, 64) || 'mungil:fb-revoked';
    this.timeoutMs = Math.max(100, Math.min(10_000, Math.floor(options.timeoutMs ?? 1_500)));
    // Retain revocation watermarks beyond standard Firebase refresh lifetime (14 days default)
    this.ttlSeconds = Math.max(3_600, Math.min(365 * 86_400, Math.floor(options.ttlSeconds ?? 14 * 86_400)));
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private storageKey(uid: string): string {
    const digest = createHash('sha256').update(uid, 'utf8').digest('hex');
    return `${this.prefix}:${digest}`;
  }

  private async execCommand<T>(command: unknown[]): Promise<T> {
    let response: Response;
    try {
      response = await this.fetchImpl(this.url, createUpstashRestRequest(command, this.token, this.timeoutMs));
    } catch {
      throw new FirebaseTokenVerificationError(
        'FIREBASE_REVOCATION_UNAVAILABLE',
        'Firebase session revocation backend is unreachable.',
        503,
      );
    }
    if (!response.ok) {
      throw new FirebaseTokenVerificationError(
        'FIREBASE_REVOCATION_UNAVAILABLE',
        'Firebase session revocation backend returned an error.',
        503,
      );
    }
    const raw = (await readBoundedResponseText(response, 32 * 1024, {
      checkContentLength: true,
      emptyIfNoBody: true,
      onExceedError: () => new FirebaseTokenVerificationError(
        'FIREBASE_REVOCATION_UNAVAILABLE',
        'Revocation response exceeded size limit.',
        503,
      ),
    })) ?? '';
    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      throw new FirebaseTokenVerificationError(
        'FIREBASE_REVOCATION_UNAVAILABLE',
        'Revocation backend returned invalid JSON.',
        503,
      );
    }
    if (!isPlainRecord(payload) || !('result' in payload) || typeof payload.error === 'string') {
      throw new FirebaseTokenVerificationError(
        'FIREBASE_REVOCATION_UNAVAILABLE',
        'Revocation backend rejected the command.',
        503,
      );
    }
    return payload.result as T;
  }

  async getRevokedBeforeSec(uid: string): Promise<number | null> {
    if (!FIREBASE_UID_REGEX.test(uid)) return null;
    const raw = await this.execCommand<string | number | null>(['GET', this.storageKey(uid)]);
    if (raw === null || raw === undefined) return null;
    const num = typeof raw === 'number' ? raw : Number(String(raw).trim());
    if (!Number.isSafeInteger(num) || num < 0) {
      throw new FirebaseTokenVerificationError(
        'FIREBASE_REVOCATION_UNAVAILABLE',
        'Firebase revocation backend returned an invalid stored watermark.',
        503,
      );
    }
    return num;
  }

  async revokeSessionsAtSec(uid: string, revokedAtSec: number): Promise<void> {
    if (!FIREBASE_UID_REGEX.test(uid) || !Number.isSafeInteger(revokedAtSec) || revokedAtSec < 0) {
      throw new FirebaseTokenVerificationError('FIREBASE_INVALID_UID', 'Invalid Firebase UID for session revocation.', 400);
    }
    // Keep the watermark monotonic across concurrent instances. A GET + SET pair
    // can race and let an older revocation overwrite a newer one.
    const result = await this.execCommand<number>([
      'EVAL',
      REVOKE_FIREBASE_SESSIONS_ATOMIC_SCRIPT,
      '1',
      this.storageKey(uid),
      String(revokedAtSec),
      String(this.ttlSeconds),
    ]);
    if (!Number.isSafeInteger(Number(result)) || Number(result) < revokedAtSec) {
      throw new FirebaseTokenVerificationError(
        'FIREBASE_REVOCATION_UNAVAILABLE',
        'Firebase revocation backend returned an invalid watermark.',
        503,
      );
    }
  }

  async ping(): Promise<boolean> {
    try {
      const pong = await this.execCommand<string>(['PING']);
      return pong === 'PONG';
    } catch {
      return false;
    }
  }
}

export interface FirebaseIdTokenVerifierOptions {
  projectId: string;
  jwksUrl?: string;
  fetchImpl?: typeof fetch;
  nowMs?: () => number;
  clockToleranceSec?: number;
  requireEmailVerified?: boolean;
  revocationStore?: FirebaseRevocationWatermarkStore;
  externalRevocationChecker?: (claims: VerifiedFirebaseIdToken) => Promise<boolean>;
}

interface CachedJwks {
  keysByKid: Map<string, KeyObject>;
  expiresAtMs: number;
  fetchedAtMs: number;
}

function decodeBase64UrlToBuffer(segment: string, label: string): Buffer {
  if (!/^[A-Za-z0-9_-]+$/.test(segment)) {
    throw new FirebaseTokenVerificationError('FIREBASE_TOKEN_MALFORMED', `Malformed ${label} encoding.`, 401);
  }
  const padLen = (4 - (segment.length % 4)) % 4;
  const standardB64 = segment.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  return Buffer.from(standardB64, 'base64');
}

function parseCacheControlMaxAgeMs(headerValue: string | null): number {
  if (!headerValue) return 300_000;
  const match = /\bmax-age=(\d{1,7})\b/i.exec(headerValue);
  if (!match) return 300_000;
  const seconds = Number(match[1]);
  if (!Number.isFinite(seconds)) return 300_000;
  return Math.max(MIN_JWKS_TTL_MS, Math.min(MAX_JWKS_TTL_MS, seconds * 1000));
}

export function isValidFirebaseProjectId(value: unknown): value is string {
  return typeof value === 'string' && FIREBASE_PROJECT_ID_REGEX.test(value.trim());
}

export class FirebaseIdTokenVerifier {
  readonly projectId: string;
  private readonly expectedIssuer: string;
  private readonly jwksUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly nowMs: () => number;
  private readonly clockToleranceSec: number;
  private readonly requireEmailVerified: boolean;
  readonly revocationStore: FirebaseRevocationWatermarkStore | null;
  private readonly externalRevocationChecker: ((claims: VerifiedFirebaseIdToken) => Promise<boolean>) | null;
  private jwksCache: CachedJwks | null = null;
  private inFlightJwksFetch: Promise<CachedJwks> | null = null;

  constructor(options: FirebaseIdTokenVerifierOptions) {
    const cleanProject = typeof options.projectId === 'string' ? options.projectId.trim() : '';
    if (!FIREBASE_PROJECT_ID_REGEX.test(cleanProject)) {
      throw new FirebaseTokenVerificationError(
        'FIREBASE_PROJECT_UNCONFIGURED',
        'A valid FIREBASE_PROJECT_ID is required for Firebase ID token verification.',
        503,
      );
    }
    const rawJwksUrl = (options.jwksUrl ?? FIREBASE_SECURE_TOKEN_JWKS_URL).trim();
    const parsedJwks = new URL(rawJwksUrl);
    if (parsedJwks.protocol !== 'https:') {
      throw new TypeError('Firebase JWKS endpoint must use HTTPS.');
    }

    this.projectId = cleanProject;
    this.expectedIssuer = `https://securetoken.google.com/${cleanProject}`;
    this.jwksUrl = parsedJwks.toString();
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.nowMs = options.nowMs ?? (() => Date.now());
    this.clockToleranceSec = Math.max(0, Math.min(60, Math.floor(options.clockToleranceSec ?? DEFAULT_CLOCK_TOLERANCE_SEC)));
    this.requireEmailVerified = options.requireEmailVerified ?? true;
    this.revocationStore = options.revocationStore ?? null;
    this.externalRevocationChecker = options.externalRevocationChecker ?? null;
  }

  private async fetchJwksKeys(): Promise<CachedJwks> {
    if (this.inFlightJwksFetch) {
      return this.inFlightJwksFetch;
    }
    const task = (async (): Promise<CachedJwks> => {
      let response: Response;
      try {
        response = await this.fetchImpl(this.jwksUrl, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          redirect: 'error',
          signal: AbortSignal.timeout(5_000),
          cache: 'no-store',
        });
      } catch {
        throw new FirebaseTokenVerificationError(
          'FIREBASE_JWKS_UNAVAILABLE',
          'Unable to fetch Firebase public signing keys.',
          503,
        );
      }
      if (!response.ok) {
        throw new FirebaseTokenVerificationError(
          'FIREBASE_JWKS_UNAVAILABLE',
          'Firebase public signing key endpoint returned an error.',
          503,
        );
      }
      const raw = (await readBoundedResponseText(response, MAX_JWKS_RESPONSE_BYTES, {
        checkContentLength: true,
        emptyIfNoBody: true,
        onExceedError: () => new FirebaseTokenVerificationError(
          'FIREBASE_JWKS_UNAVAILABLE',
          'Firebase public signing key response exceeded size cap.',
          503,
        ),
      })) ?? '';

      let parsed: unknown;
      try {
        parsed = stripUnsafeKeysDeep(JSON.parse(raw));
      } catch {
        throw new FirebaseTokenVerificationError(
          'FIREBASE_JWKS_UNAVAILABLE',
          'Firebase public signing keys response was not valid JSON.',
          503,
        );
      }
      if (!isPlainRecord(parsed) || !Array.isArray(parsed.keys) || parsed.keys.length === 0 || parsed.keys.length > 32) {
        throw new FirebaseTokenVerificationError(
          'FIREBASE_JWKS_UNAVAILABLE',
          'Firebase public signing keys response did not contain a valid key set.',
          503,
        );
      }

      const keysByKid = new Map<string, KeyObject>();
      for (const entry of parsed.keys) {
        if (!isPlainRecord(entry)) continue;
        const kid = typeof entry.kid === 'string' ? entry.kid.trim() : '';
        const kty = typeof entry.kty === 'string' ? entry.kty : '';
        const alg = typeof entry.alg === 'string' ? entry.alg : '';
        if (!kid || kid.length > 128 || kty !== 'RSA' || (alg && alg !== 'RS256')) continue;
        try {
          const publicKey = createPublicKey({
            key: entry as unknown as JsonWebKey,
            format: 'jwk',
          });
          keysByKid.set(kid, publicKey);
        } catch {
          // Ignore malformed individual key entry; fail closed if matching kid is absent.
        }
      }
      if (keysByKid.size === 0) {
        throw new FirebaseTokenVerificationError(
          'FIREBASE_JWKS_UNAVAILABLE',
          'No usable RS256 keys found in Firebase JWKS.',
          503,
        );
      }

      const now = this.nowMs();
      const ttlMs = parseCacheControlMaxAgeMs(response.headers.get('cache-control'));
      const cache: CachedJwks = {
        keysByKid,
        fetchedAtMs: now,
        expiresAtMs: now + ttlMs,
      };
      this.jwksCache = cache;
      return cache;
    })();

    this.inFlightJwksFetch = task;
    try {
      return await task;
    } finally {
      this.inFlightJwksFetch = null;
    }
  }

  private async resolveSigningKey(kid: string): Promise<KeyObject | null> {
    const now = this.nowMs();
    if (this.jwksCache && now < this.jwksCache.expiresAtMs) {
      const hit = this.jwksCache.keysByKid.get(kid);
      if (hit) return hit;
      // Throttle forced refresh on unknown kid to avoid unauthenticated JWKS fetch floods.
      if (now - this.jwksCache.fetchedAtMs < 15_000) {
        return null;
      }
    }
    const refreshed = await this.fetchJwksKeys();
    return refreshed.keysByKid.get(kid) ?? null;
  }

  async verifyIdToken(rawToken: unknown): Promise<VerifiedFirebaseIdToken> {
    if (typeof rawToken !== 'string') {
      throw new FirebaseTokenVerificationError('FIREBASE_TOKEN_MISSING', 'Firebase ID token is required.', 401);
    }
    const token = rawToken.trim();
    if (!token || Buffer.byteLength(token, 'utf8') > MAX_FIREBASE_TOKEN_BYTES) {
      throw new FirebaseTokenVerificationError('FIREBASE_TOKEN_MALFORMED', 'Firebase ID token is missing or too large.', 401);
    }

    const parts = token.split('.');
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
      throw new FirebaseTokenVerificationError('FIREBASE_TOKEN_MALFORMED', 'Firebase ID token must be a three-part JWT.', 401);
    }
    const [headerB64, payloadB64, sigB64] = parts;

    let headerJson: unknown;
    let payloadJson: unknown;
    try {
      headerJson = stripUnsafeKeysDeep(JSON.parse(decodeBase64UrlToBuffer(headerB64, 'header').toString('utf8')));
      payloadJson = stripUnsafeKeysDeep(JSON.parse(decodeBase64UrlToBuffer(payloadB64, 'payload').toString('utf8')));
    } catch (error) {
      if (error instanceof FirebaseTokenVerificationError) throw error;
      throw new FirebaseTokenVerificationError('FIREBASE_TOKEN_MALFORMED', 'Firebase ID token contains invalid JSON.', 401);
    }

    if (!isPlainRecord(headerJson) || !isPlainRecord(payloadJson)) {
      throw new FirebaseTokenVerificationError('FIREBASE_TOKEN_MALFORMED', 'Firebase ID token structure is invalid.', 401);
    }

    if (headerJson.alg !== 'RS256') {
      throw new FirebaseTokenVerificationError('FIREBASE_TOKEN_INVALID_ALG', 'Firebase ID token algorithm must be RS256.', 401);
    }
    const kid = typeof headerJson.kid === 'string' ? headerJson.kid.trim() : '';
    if (!kid || kid.length > 128) {
      throw new FirebaseTokenVerificationError('FIREBASE_TOKEN_MISSING_KID', 'Firebase ID token is missing key ID.', 401);
    }

    const signingKey = await this.resolveSigningKey(kid);
    if (!signingKey) {
      throw new FirebaseTokenVerificationError('FIREBASE_TOKEN_UNKNOWN_KID', 'Firebase ID token signing key is unknown.', 401);
    }

    const sigBytes = decodeBase64UrlToBuffer(sigB64, 'signature');
    const signedData = Buffer.from(`${headerB64}.${payloadB64}`, 'ascii');
    const signatureValid = verify('RSA-SHA256', signedData, signingKey, sigBytes);
    if (!signatureValid) {
      throw new FirebaseTokenVerificationError('FIREBASE_TOKEN_INVALID_SIGNATURE', 'Firebase ID token signature failed.', 401);
    }

    const nowSec = Math.floor(this.nowMs() / 1000);
    const exp = payloadJson.exp;
    const iat = payloadJson.iat;
    const authTime = payloadJson.auth_time;

    if (typeof exp !== 'number' || !Number.isSafeInteger(exp)) {
      throw new FirebaseTokenVerificationError('FIREBASE_TOKEN_MALFORMED', 'Firebase ID token exp claim is invalid.', 401);
    }
    if (exp <= nowSec - this.clockToleranceSec) {
      throw new FirebaseTokenVerificationError('FIREBASE_TOKEN_EXPIRED', 'Firebase ID token has expired.', 401);
    }
    if (typeof iat !== 'number' || !Number.isSafeInteger(iat) || iat > nowSec + this.clockToleranceSec) {
      throw new FirebaseTokenVerificationError('FIREBASE_TOKEN_INVALID_IAT', 'Firebase ID token iat claim is invalid.', 401);
    }
    if (typeof authTime !== 'number' || !Number.isSafeInteger(authTime) || authTime > nowSec + this.clockToleranceSec) {
      throw new FirebaseTokenVerificationError('FIREBASE_TOKEN_INVALID_AUTH_TIME', 'Firebase ID token auth_time claim is invalid.', 401);
    }

    if (payloadJson.iss !== this.expectedIssuer) {
      throw new FirebaseTokenVerificationError('FIREBASE_TOKEN_WRONG_ISSUER', 'Firebase ID token issuer mismatch.', 401);
    }
    if (payloadJson.aud !== this.projectId) {
      throw new FirebaseTokenVerificationError('FIREBASE_TOKEN_WRONG_AUDIENCE', 'Firebase ID token project mismatch.', 401);
    }

    const uid = typeof payloadJson.sub === 'string' ? payloadJson.sub : '';
    if (!FIREBASE_UID_REGEX.test(uid)) {
      throw new FirebaseTokenVerificationError('FIREBASE_TOKEN_INVALID_SUBJECT', 'Firebase ID token subject UID is invalid.', 401);
    }
    if (payloadJson.user_id !== undefined && payloadJson.user_id !== uid) {
      throw new FirebaseTokenVerificationError('FIREBASE_TOKEN_INVALID_SUBJECT', 'Firebase ID token user_id mismatch.', 401);
    }

    const emailVerified = payloadJson.email_verified === true;
    if (this.requireEmailVerified && !emailVerified) {
      throw new FirebaseTokenVerificationError(
        'FIREBASE_EMAIL_UNVERIFIED',
        'A verified email on your Firebase account is required.',
        403,
      );
    }

    const email = typeof payloadJson.email === 'string' && payloadJson.email.length <= 320 ? payloadJson.email : null;
    let signInProvider: string | null = null;
    if (isPlainRecord(payloadJson.firebase) && typeof payloadJson.firebase.sign_in_provider === 'string') {
      signInProvider = payloadJson.firebase.sign_in_provider.slice(0, 64);
    }

    const verified: VerifiedFirebaseIdToken = {
      uid,
      email,
      emailVerified,
      authTimeSec: authTime,
      issuedAtSec: iat,
      expiresAtSec: exp,
      signInProvider,
      issuer: payloadJson.iss,
      audience: payloadJson.aud,
    };

    if (this.revocationStore) {
      const revokedBeforeSec = await this.revocationStore.getRevokedBeforeSec(uid);
      if (revokedBeforeSec !== null && authTime <= revokedBeforeSec) {
        throw new FirebaseTokenVerificationError(
          'FIREBASE_TOKEN_REVOKED',
          'Firebase session has been revoked. Please sign in again.',
          401,
        );
      }
    }

    if (this.externalRevocationChecker) {
      let notRevoked = false;
      try {
        notRevoked = await this.externalRevocationChecker(verified);
      } catch (error) {
        if (error instanceof FirebaseTokenVerificationError) throw error;
        throw new FirebaseTokenVerificationError(
          'FIREBASE_REVOCATION_UNAVAILABLE',
          'Firebase token revocation status could not be verified.',
          503,
        );
      }
      if (!notRevoked) {
        throw new FirebaseTokenVerificationError(
          'FIREBASE_TOKEN_REVOKED',
          'Firebase session has been revoked by Firebase Auth.',
          401,
        );
      }
    }

    return verified;
  }
}
