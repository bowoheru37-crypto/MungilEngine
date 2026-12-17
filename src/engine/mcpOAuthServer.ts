import crypto from 'node:crypto';
import { readBoundedResponseText } from './runtime/core.ts';

export const OAUTH_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const OAUTH_CODE_TTL_MS = 120 * 1000; // 2 minutes (OAuth 2.1 short-lived single-use auth code)
export const OAUTH_ACCESS_TOKEN_TTL_SEC = 15 * 60; // 15 minutes
export const OAUTH_REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const OAUTH_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const MAX_PENDING_GOOGLE_STATES = 1000;
export const MAX_REGISTERED_CLIENTS = 256;
export const MAX_AUTH_CODES = 1000;
export const MAX_REFRESH_TOKENS = 5000;
export const MAX_OAUTH_SESSIONS = 5000;
export const MAX_REVOKED_JTIS = 10000;
export const MAX_RETAINED_SIGNING_KEYS = 4;
export const MAX_REDIS_RECORD_BYTES = 32 * 1024;
export const MAX_REDIS_RESPONSE_BYTES = 128 * 1024;
export const MAX_LOCAL_JWK_CACHE_ENTRIES = 16;
export const LOCAL_JWK_CACHE_TTL_MS = 15_000;
export const MAX_GOOGLE_JWKS_KEYS = 32;

export const OAUTH_STATE_COOKIE_NAME = 'oauth_state_nonce';
export const OAUTH_SESSION_COOKIE_NAME = 'oauth_session';

export const MCP_SUPPORTED_SCOPES = [
  'openid',
  'email',
  'profile',
  'mcp:tools',
  'mcp:resources',
  'mcp:prompts',
] as const;

export type McpScope = (typeof MCP_SUPPORTED_SCOPES)[number];
const ALLOWED_SCOPE_SET = new Set<string>(MCP_SUPPORTED_SCOPES);

export type McpOAuthStoreMode = 'upstash-redis' | 'in-memory' | 'fail-closed';

export interface OAuthUserIdentity {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
  picture?: string;
  provider: 'google-oidc';
  authenticatedAtMs: number;
}

export interface PendingMcpAuthorization {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod: 'S256';
  scope: string;
  state: string;
  nonce?: string;
  resource?: string;
}

export interface PendingGoogleStateEntry {
  nonceHash: string;
  oidcNonce: string;
  codeVerifier: string;
  expiresAtMs: number;
  pendingMcpAuth?: PendingMcpAuthorization;
}

export type ClientAuthMethod = 'none' | 'client_secret_post' | 'client_secret_basic';

export interface RegisteredOAuthClient {
  clientId: string;
  clientName: string;
  redirectUris: string[];
  tokenEndpointAuthMethod: ClientAuthMethod;
  scope: string;
  isPublic: boolean;
  createdAtMs: number;
  rotatedAtMs: number;
  secretSalt?: string;
  secretHash?: string;
  previousSecretHash?: string;
  previousSecretExpiresAtMs?: number;
}

interface AuthorizationCodeRecord {
  codeHash: string;
  clientId: string;
  redirectUriHash: string;
  codeChallenge: string;
  scope: string;
  subject: string;
  email: string;
  name: string;
  nonce?: string;
  resource: string;
  tokenFamilyId: string;
  expiresAtMs: number;
  consumed: boolean;
}

interface RefreshTokenRecord {
  tokenHash: string;
  clientId: string;
  tokenFamilyId: string;
  scope: string;
  subject: string;
  email: string;
  name: string;
  nonce?: string;
  resource: string;
  expiresAtMs: number;
  consumed: boolean;
}

export interface OAuthSessionRecord {
  sessionId: string;
  user: OAuthUserIdentity;
  createdAtMs: number;
  expiresAtMs: number;
  linkedFamilies: string[];
}

export interface SigningKeyEntry {
  kid: string;
  privateKey: crypto.KeyObject;
  publicKey: crypto.KeyObject;
  publicJwk: Record<string, unknown>;
  createdAtMs: number;
  retiredAtMs?: number;
  expiresAtMs?: number;
}

export interface VerifiedMcpAccessToken {
  active: true;
  sub: string;
  email: string;
  name: string;
  clientId: string;
  scope: string;
  scopes: string[];
  iss: string;
  aud: string;
  jti: string;
  kid: string;
  familyId: string;
  nonce?: string;
  iat: number;
  exp: number;
}

export interface GoogleJwkCacheEntry {
  keys: Array<Record<string, unknown>>;
  expiresAtMs: number;
}

export interface SigningKeyRingSnapshot {
  activeKid: string;
  keys: SigningKeyEntry[];
  serverNowMs: number;
}

export type ExchangeAuthCodeResult =
  | {
      ok: true;
      clientId: string;
      subject: string;
      email: string;
      name: string;
      nonce?: string;
      scope: string;
      resource: string;
      tokenFamilyId: string;
      serverNowMs: number;
    }
  | {
      ok: false;
      reason:
        | 'not_found'
        | 'replayed'
        | 'family_revoked'
        | 'expired'
        | 'client_or_redirect_mismatch'
        | 'pkce_mismatch';
      tokenFamilyId?: string;
    };

export type RotateRefreshTokenResult =
  | {
      ok: true;
      clientId: string;
      subject: string;
      email: string;
      name: string;
      nonce?: string;
      scope: string;
      resource: string;
      tokenFamilyId: string;
      serverNowMs: number;
    }
  | {
      ok: false;
      reason:
        | 'not_found'
        | 'replayed_or_revoked'
        | 'expired'
        | 'client_mismatch'
        | 'invalid_scope';
      tokenFamilyId?: string;
    };

export interface RefreshTokenMetadata {
  clientId: string;
  tokenFamilyId: string;
  scope: string;
  subject: string;
  email: string;
  expiresAtMs: number;
}

export interface McpOAuthStore {
  readonly mode: McpOAuthStoreMode;
  ping(): Promise<boolean>;

  getSigningKeyRing(nowMs?: number): Promise<SigningKeyRingSnapshot>;
  ensureSigningKeyRing(nowMs?: number): Promise<SigningKeyRingSnapshot>;
  rotateSigningKeyRing(
    graceWindowMs: number,
    nowMs?: number,
  ): Promise<
    | { ok: true; activeKid: string; retainedKids: string[]; keys: SigningKeyEntry[]; serverNowMs: number }
    | { ok: false; error: string }
  >;

  registerClient(
    client: RegisteredOAuthClient,
    nowMs?: number,
  ): Promise<{ createdAtMs: number; rotatedAtMs: number }>;
  getClient(clientId: string, nowMs?: number): Promise<{ client: RegisteredOAuthClient; serverNowMs: number } | null>;
  rotateClientCredentials(params: {
    clientId: string;
    graceWindowMs: number;
    nextSecretSalt: string;
    nextSecretHash: string;
    nowMs?: number;
  }): Promise<
    | { ok: true; rotatedAtMs: number }
    | { ok: false; error: 'client_not_found' | 'public_client_has_no_secret' }
  >;

  putPendingGoogleState(state: string, entry: PendingGoogleStateEntry, ttlMs: number, nowMs?: number): Promise<void>;
  consumePendingGoogleState(state: string, nonceHash: string, nowMs?: number): Promise<PendingGoogleStateEntry | null>;

  putAuthCode(
    input: {
      codeHash: string;
      clientId: string;
      redirectUriHash: string;
      codeChallenge: string;
      scope: string;
      subject: string;
      email: string;
      name: string;
      nonce?: string;
      resource: string;
      tokenFamilyId: string;
      ttlMs: number;
    },
    nowMs?: number,
  ): Promise<{ expiresAtMs: number }>;

  exchangeAuthCode(
    input: {
      codeHash: string;
      clientId: string;
      redirectUriHash: string;
      verifierDigest: string;
      newRefreshHash: string;
      refreshTtlMs: number;
    },
    nowMs?: number,
  ): Promise<ExchangeAuthCodeResult>;

  consumeAndRotateRefreshToken(
    input: {
      tokenHash: string;
      clientId: string;
      requestedScope?: string;
      newRefreshHash: string;
      refreshTtlMs: number;
    },
    nowMs?: number,
  ): Promise<RotateRefreshTokenResult>;

  getRefreshTokenMetadata(tokenHash: string, nowMs?: number): Promise<RefreshTokenMetadata | null>;
  revokeRefreshTokenByHash(tokenHash: string, revokeTtlMs: number, nowMs?: number): Promise<boolean>;

  createSession(
    sessionId: string,
    user: OAuthUserIdentity,
    ttlMs: number,
    nowMs?: number,
  ): Promise<OAuthSessionRecord>;
  getSession(sessionId: string, nowMs?: number): Promise<OAuthSessionRecord | null>;
  linkFamilyToSession(
    sessionId: string,
    familyId: string,
    revokeTtlMs: number,
    nowMs?: number,
  ): Promise<boolean>;
  deleteSession(sessionId: string, revokeTtlMs: number, nowMs?: number): Promise<void>;

  revokeTokenFamily(familyId: string, ttlMs: number, nowMs?: number): Promise<void>;
  revokeJti(jti: string, ttlMs: number, nowMs?: number): Promise<void>;
  isRevoked(jti: string, familyId: string, nowMs?: number): Promise<boolean>;
  checkRevocationWithTime?(
    jti: string,
    familyId: string,
    nowMs?: number,
  ): Promise<{ revoked: boolean; serverNowMs: number }>;

  getGoogleJwks(nowMs?: number): Promise<GoogleJwkCacheEntry | null>;
  setGoogleJwks(keys: Array<Record<string, unknown>>, ttlMs: number, nowMs?: number): Promise<void>;
}

export class McpOAuthStoreUnavailableError extends Error {
  constructor(message = 'OAuth state storage is temporarily unavailable.') {
    super(message);
    this.name = 'McpOAuthStoreUnavailableError';
  }
}

interface EncryptedEnvelope {
  v: 1;
  keyId: 'v1';
  iv: string;
  tag: string;
  ciphertext: string;
}

interface PersistedSigningKeyRecord {
  kid: string;
  createdAtMs: number;
  retiredAtMs?: number;
  expiresAtMs?: number;
  publicJwk: Record<string, unknown>;
  encryptedPrivateKey: EncryptedEnvelope;
}

interface PersistedSigningKeyRing {
  v: 1;
  activeKid: string;
  keys: PersistedSigningKeyRecord[];
}

function createEs256SigningKey(nowMs = Date.now()): SigningKeyEntry {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'P-256',
  });
  const kid = `mungil_es256_${nowMs.toString(36)}_${crypto.randomBytes(6).toString('hex')}`;
  const rawJwk = publicKey.export({ format: 'jwk' }) as Record<string, unknown>;
  const publicJwk = {
    ...rawJwk,
    kid,
    use: 'sig',
    alg: 'ES256',
  };
  return {
    kid,
    privateKey,
    publicKey,
    publicJwk,
    createdAtMs: nowMs,
  };
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function sha256Base64Url(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('base64url');
}

function constantTimeEqualUtf8(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

function hashClientSecret(secret: string, salt: string): string {
  return crypto.scryptSync(secret, salt, 32).toString('hex');
}

function assertSha256Hex(value: string, label: string): string {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) {
    throw new TypeError(`Invalid ${label}: expected 64 hex characters.`);
  }
  return value.toLowerCase();
}

function assertSafeId(value: string, label: string): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_.-]{4,128}$/.test(value) || value.includes('..')) {
    throw new TypeError(`Invalid ${label}.`);
  }
  return value;
}

function isSafeId(value: string): boolean {
  return typeof value === 'string' && /^[A-Za-z0-9_.-]{4,128}$/.test(value) && !value.includes('..');
}

function normalizeScopeSubset(requestedScope: string | undefined, grantedScope: string): string | null {
  if (requestedScope === undefined || !requestedScope.trim()) return grantedScope;
  if (requestedScope.length > 256) return null;
  const grantedSet = new Set(grantedScope.split(/\s+/).filter(Boolean));
  const requested = Array.from(new Set(requestedScope.trim().split(/\s+/).filter(Boolean)));
  if (requested.length === 0 || requested.some((s) => !grantedSet.has(s))) return null;
  return requested.join(' ');
}

function pruneMapByTtlAndCap<T extends { expiresAtMs: number }>(
  map: Map<string, T>,
  maxSize: number,
  nowMs: number,
): void {
  for (const [k, v] of map.entries()) {
    if (v.expiresAtMs <= nowMs) map.delete(k);
  }
  while (map.size >= maxSize) {
    const oldest = map.keys().next();
    if (oldest.done) break;
    map.delete(oldest.value);
  }
}

function pruneExpiryMap(map: Map<string, number>, maxSize: number, nowMs: number): void {
  for (const [k, expMs] of map.entries()) {
    if (expMs <= nowMs) map.delete(k);
  }
  while (map.size >= maxSize) {
    const oldest = map.keys().next();
    if (oldest.done) break;
    map.delete(oldest.value);
  }
}

export function getAppUrl(fallbackPort = 3000): string {
  const raw = process.env['APP_URL']?.trim();
  if (raw) {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return raw.replace(/\/+$/, '');
      }
    } catch {
      // ignore invalid APP_URL and fall back cleanly
    }
  }
  return `http://localhost:${fallbackPort}`;
}

export function getExpectedAppOrigin(fallbackPort = 3000): string {
  return new URL(getAppUrl(fallbackPort)).origin;
}

export function getGoogleOidcRedirectUri(fallbackPort = 3000): string {
  return `${getAppUrl(fallbackPort)}/auth/callback`;
}

export function isAllowedCookieMutationOrigin(originHeader: string | undefined, fallbackPort = 3000): boolean {
  if (!originHeader) return false;
  if (originHeader === getExpectedAppOrigin(fallbackPort)) return true;
  if (process.env['NODE_ENV'] !== 'production') {
    try {
      const parsed = new URL(originHeader);
      return (
        parsed.protocol === 'http:' &&
        parsed.origin === originHeader &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '[::1]')
      );
    } catch {
      return false;
    }
  }
  return false;
}

/** Dependency-free RFC 6265 Cookie header parser. */
export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof header !== 'string' || !header.trim() || header.length > 16_384) return out;
  for (const segment of header.split(';')) {
    const eq = segment.indexOf('=');
    if (eq <= 0) continue;
    const key = segment.slice(0, eq).trim();
    const rawVal = segment.slice(eq + 1).trim();
    if (!key || !/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(key)) continue;
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

export function isValidRedirectUri(uri: string): boolean {
  if (typeof uri !== 'string' || uri.length < 8 || uri.length > 512) return false;
  if (uri.includes('*') || uri.includes('#')) return false;
  let parsed: URL;
  try {
    parsed = new URL(uri);
  } catch {
    return false;
  }
  if (parsed.username !== '' || parsed.password !== '') return false;
  if (parsed.protocol === 'https:') return true;
  if (parsed.protocol === 'http:') {
    return (
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === '[::1]'
    );
  }
  return false;
}

export function isValidPkceCodeChallenge(
  challenge: unknown,
  method: unknown,
): challenge is string {
  if (method !== 'S256') return false; // OAuth 2.1 forbids 'plain' PKCE
  return typeof challenge === 'string' && /^[A-Za-z0-9_-]{43,128}$/.test(challenge);
}

export function isValidPkceCodeVerifier(verifier: unknown): verifier is string {
  return typeof verifier === 'string' && /^[A-Za-z0-9\-._~]{43,128}$/.test(verifier);
}

export function verifyPkceS256(verifier: string, expectedChallenge: string): boolean {
  if (!isValidPkceCodeVerifier(verifier) || !/^[A-Za-z0-9_-]{43,128}$/.test(expectedChallenge)) {
    return false;
  }
  const actual = sha256Base64Url(verifier);
  return constantTimeEqualUtf8(actual, expectedChallenge);
}

export function normalizeScopes(rawScope: unknown, defaultScopes = 'openid email profile mcp:tools mcp:resources mcp:prompts'): {
  ok: boolean;
  scope: string;
  scopes: string[];
} {
  const input = typeof rawScope === 'string' && rawScope.trim() ? rawScope.trim() : defaultScopes;
  if (input.length > 256) return { ok: false, scope: '', scopes: [] };
  const parts = Array.from(new Set(input.split(/\s+/).filter(Boolean)));
  if (parts.length === 0 || parts.some((s) => !ALLOWED_SCOPE_SET.has(s))) {
    return { ok: false, scope: '', scopes: [] };
  }
  return { ok: true, scope: parts.join(' '), scopes: parts };
}

export function renderOAuthCallbackHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Authentication successful. This window will close automatically.'
    : 'Authentication failed. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>MungilEngine OAuth Callback</title></head>
  <body>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}

export function decodeJwtParts(jwt: string): {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signingInput: string;
  signature: Buffer;
} | null {
  if (typeof jwt !== 'string' || jwt.length < 16 || jwt.length > 16_384) return null;
  const parts = jwt.split('.');
  if (parts.length !== 3) return null;
  const [hB64, pB64, sB64] = parts as [string, string, string];
  if (!hB64 || !pB64 || !sB64) return null;
  try {
    const header = JSON.parse(Buffer.from(hB64, 'base64url').toString('utf8')) as unknown;
    const payload = JSON.parse(Buffer.from(pB64, 'base64url').toString('utf8')) as unknown;
    if (!header || typeof header !== 'object' || Array.isArray(header)) return null;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
    const signature = Buffer.from(sB64, 'base64url');
    return {
      header: header as Record<string, unknown>,
      payload: payload as Record<string, unknown>,
      signingInput: `${hB64}.${pB64}`,
      signature,
    };
  } catch {
    return null;
  }
}

function signEs256Jwt(
  claims: Record<string, unknown>,
  signingKey: SigningKeyEntry,
  typ: 'JWT' | 'at+jwt' = 'JWT',
): string {
  const headerB64 = Buffer.from(
    JSON.stringify({ alg: 'ES256', typ, kid: signingKey.kid }),
    'utf8',
  ).toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const signingInput = `${headerB64}.${payloadB64}`;
  const sig = crypto.sign('sha256', Buffer.from(signingInput, 'utf8'), {
    key: signingKey.privateKey,
    dsaEncoding: 'ieee-p1363',
  });
  return `${signingInput}.${sig.toString('base64url')}`;
}

export function decodeOAuthEncryptionKey(raw: string): Buffer {
  if (typeof raw !== 'string') {
    throw new TypeError('MUNGIL_OAUTH_ENCRYPTION_KEY must be a 32-byte key.');
  }
  const value = raw.trim();
  if (/^[a-f0-9]{64}$/i.test(value)) {
    return Buffer.from(value, 'hex');
  }
  if (/^[A-Za-z0-9_-]{43}=?$/.test(value)) {
    const key = Buffer.from(value, 'base64url');
    if (key.length === 32) return key;
  }
  if (/^[A-Za-z0-9+/]{42,44}={0,2}$/.test(value)) {
    const key = Buffer.from(value, 'base64');
    if (key.length === 32) return key;
  }
  throw new TypeError('MUNGIL_OAUTH_ENCRYPTION_KEY must encode exactly 32 bytes (64 hex chars or 32-byte base64url).');
}

function encryptEnvelope(key: Buffer, aad: string, plaintext: string): EncryptedEnvelope {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return {
    v: 1,
    keyId: 'v1',
    iv: iv.toString('base64url'),
    tag: cipher.getAuthTag().toString('base64url'),
    ciphertext: ciphertext.toString('base64url'),
  };
}

function decryptEnvelope(key: Buffer, expectedAad: string, rawEnvelope: unknown): string {
  if (!rawEnvelope || typeof rawEnvelope !== 'object' || Array.isArray(rawEnvelope)) {
    throw new McpOAuthStoreUnavailableError('Encrypted OAuth envelope is malformed.');
  }
  const env = rawEnvelope as Record<string, unknown>;
  if (
    env.v !== 1 ||
    env.keyId !== 'v1' ||
    typeof env.iv !== 'string' ||
    typeof env.tag !== 'string' ||
    typeof env.ciphertext !== 'string'
  ) {
    throw new McpOAuthStoreUnavailableError('Encrypted OAuth envelope metadata is invalid.');
  }
  const iv = Buffer.from(env.iv, 'base64url');
  const tag = Buffer.from(env.tag, 'base64url');
  const ciphertext = Buffer.from(env.ciphertext, 'base64url');
  if (iv.length !== 12 || tag.length !== 16) {
    throw new McpOAuthStoreUnavailableError('Encrypted OAuth envelope cryptographic parameters are invalid.');
  }
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(expectedAad, 'utf8'));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

function redisNowMsLua(): string {
  return `
local t = redis.call('TIME')
local nowMs = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
`;
}

const PUT_GOOGLE_STATE_SCRIPT = `${redisNowMsLua()}
local ok, doc = pcall(cjson.decode, ARGV[1])
if not ok or type(doc) ~= 'table' then return nil end
local ttlMs = tonumber(ARGV[2])
if not ttlMs or ttlMs < 1000 then return nil end
doc.expiresAtMs = nowMs + ttlMs
local encoded = cjson.encode(doc)
return redis.call('SET', KEYS[1], encoded, 'PX', tostring(ttlMs), 'NX')
`;

const CONSUME_GOOGLE_STATE_SCRIPT = `${redisNowMsLua()}
local raw = redis.call('GET', KEYS[1])
if not raw then return {0} end
local ok, record = pcall(cjson.decode, raw)
if not ok or type(record) ~= 'table' then return {-1} end
if tonumber(record.expiresAtMs) and tonumber(record.expiresAtMs) <= nowMs then
  redis.call('DEL', KEYS[1])
  return {0}
end
if record.nonceHash ~= ARGV[1] then return {0} end
redis.call('DEL', KEYS[1])
return {1, raw}
`;

const REGISTER_CLIENT_SCRIPT = `${redisNowMsLua()}
local clientId = ARGV[1]
local maxClients = tonumber(ARGV[3]) or 256
local prefix = ARGV[4]
local ok, client = pcall(cjson.decode, ARGV[2])
if not ok or type(client) ~= 'table' then return {-1} end
client.createdAtMs = nowMs
client.rotatedAtMs = nowMs

local idxRaw = redis.call('GET', KEYS[1])
local idx = {}
if idxRaw then
  local iok, parsed = pcall(cjson.decode, idxRaw)
  if iok and type(parsed) == 'table' then
    for _, v in ipairs(parsed) do
      if type(v) == 'string' and v ~= clientId then
        table.insert(idx, v)
      end
    end
  end
end
while #idx >= maxClients do
  local evicted = table.remove(idx, 1)
  if evicted then
    redis.call('DEL', prefix .. evicted)
  end
end
table.insert(idx, clientId)
redis.call('SET', KEYS[1], cjson.encode(idx))
redis.call('SET', KEYS[2], cjson.encode(client))
return {1, nowMs}
`;

const GET_CLIENT_SCRIPT = `${redisNowMsLua()}
local raw = redis.call('GET', KEYS[1])
if not raw then return {nowMs, ''} end
return {nowMs, raw}
`;

const ROTATE_CLIENT_SECRET_SCRIPT = `${redisNowMsLua()}
local raw = redis.call('GET', KEYS[1])
if not raw then return {-1, 'client_not_found'} end
local ok, client = pcall(cjson.decode, raw)
if not ok or type(client) ~= 'table' then return {-2, 'corrupt'} end
if client.isPublic == true then return {-3, 'public_client_has_no_secret'} end
local graceMs = tonumber(ARGV[1]) or 0
if graceMs > 0 and type(client.secretHash) == 'string' and type(client.secretSalt) == 'string' then
  client.previousSecretHash = client.secretSalt .. ':' .. client.secretHash
  client.previousSecretExpiresAtMs = nowMs + graceMs
else
  client.previousSecretHash = nil
  client.previousSecretExpiresAtMs = nil
end
client.secretSalt = ARGV[2]
client.secretHash = ARGV[3]
client.rotatedAtMs = nowMs
redis.call('SET', KEYS[1], cjson.encode(client))
return {1, nowMs}
`;

const PUT_AUTH_CODE_SCRIPT = `${redisNowMsLua()}
local ok, doc = pcall(cjson.decode, ARGV[1])
if not ok or type(doc) ~= 'table' then return {-1} end
local ttlMs = tonumber(ARGV[2])
if not ttlMs or ttlMs < 1000 then return {-1} end
local expMs = nowMs + ttlMs
doc.expiresAtMs = expMs
local res = redis.call('SET', KEYS[1], cjson.encode(doc), 'PX', tostring(ttlMs), 'NX')
if not res then return {-2} end
return {1, expMs}
`;

const EXCHANGE_AUTH_CODE_SCRIPT = `${redisNowMsLua()}
local raw = redis.call('GET', KEYS[1])
if not raw then return {-1, 'not_found'} end
local ok, record = pcall(cjson.decode, raw)
if not ok or type(record) ~= 'table' then return {-9, 'corrupt'} end
local refreshTtlMs = tonumber(ARGV[4])
if not refreshTtlMs or refreshTtlMs < 1000 then return {-9, 'bad_ttl'} end
if record.consumed == true then
  redis.call('SET', record.revokedFamilyKey, string.format('%.0f', nowMs + refreshTtlMs), 'PX', tostring(refreshTtlMs))
  redis.call('DEL', KEYS[1])
  return {-2, 'replayed', tostring(record.tokenFamilyId or '')}
end
if redis.call('EXISTS', record.revokedFamilyKey) == 1 then
  redis.call('DEL', KEYS[1])
  return {-3, 'family_revoked', tostring(record.tokenFamilyId or '')}
end
if not tonumber(record.expiresAtMs) or tonumber(record.expiresAtMs) <= nowMs then
  redis.call('DEL', KEYS[1])
  return {-4, 'expired'}
end
if record.clientId ~= ARGV[1] or record.redirectUriHash ~= ARGV[2] then
  return {-5, 'client_or_redirect_mismatch'}
end
if record.codeChallenge ~= ARGV[3] then
  return {-6, 'pkce_mismatch'}
end

record.consumed = true
local remTtl = math.max(1000, math.floor(tonumber(record.expiresAtMs) - nowMs))
redis.call('SET', KEYS[1], cjson.encode(record), 'PX', tostring(remTtl))

local refreshRecord = {
  tokenHash = ARGV[5],
  clientId = record.clientId,
  tokenFamilyId = record.tokenFamilyId,
  revokedFamilyKey = record.revokedFamilyKey,
  scope = record.scope,
  resource = record.resource,
  expiresAtMs = nowMs + refreshTtlMs,
  consumed = false,
  subjectEnvelope = record.subjectEnvelope
}
local setRes = redis.call('SET', KEYS[2], cjson.encode(refreshRecord), 'PX', tostring(refreshTtlMs), 'NX')
if not setRes then return {-9, 'refresh_collision'} end

local payload = cjson.encode({
  clientId = record.clientId,
  tokenFamilyId = record.tokenFamilyId,
  scope = record.scope,
  resource = record.resource,
  subjectEnvelope = record.subjectEnvelope
})
return {1, payload, nowMs}
`;

const CONSUME_AND_ROTATE_REFRESH_SCRIPT = `${redisNowMsLua()}
local raw = redis.call('GET', KEYS[1])
if not raw then return {-1, 'not_found'} end
local ok, record = pcall(cjson.decode, raw)
if not ok or type(record) ~= 'table' then return {-9, 'corrupt'} end
local refreshTtlMs = tonumber(ARGV[3])
if not refreshTtlMs or refreshTtlMs < 1000 then return {-9, 'bad_ttl'} end

if record.consumed == true or redis.call('EXISTS', record.revokedFamilyKey) == 1 then
  redis.call('SET', record.revokedFamilyKey, string.format('%.0f', nowMs + refreshTtlMs), 'PX', tostring(refreshTtlMs))
  redis.call('DEL', KEYS[1])
  return {-2, 'replayed_or_revoked', tostring(record.tokenFamilyId or '')}
end
if not tonumber(record.expiresAtMs) or tonumber(record.expiresAtMs) <= nowMs then
  redis.call('DEL', KEYS[1])
  return {-4, 'expired'}
end
if record.clientId ~= ARGV[1] then
  return {-5, 'client_mismatch'}
end

local effectiveScope = record.scope
local reqScope = ARGV[2]
if type(reqScope) == 'string' and reqScope ~= '' then
  local granted = {}
  for w in string.gmatch(tostring(record.scope or ''), '%S+') do
    granted[w] = true
  end
  local chosen = {}
  local seen = {}
  for w in string.gmatch(reqScope, '%S+') do
    if not granted[w] then
      return {-6, 'invalid_scope'}
    end
    if not seen[w] then
      seen[w] = true
      table.insert(chosen, w)
    end
  end
  if #chosen == 0 then
    return {-6, 'invalid_scope'}
  end
  effectiveScope = table.concat(chosen, ' ')
end

record.consumed = true
local remTtl = math.max(1000, math.floor(tonumber(record.expiresAtMs) - nowMs))
redis.call('SET', KEYS[1], cjson.encode(record), 'PX', tostring(remTtl))

local nextRecord = {
  tokenHash = ARGV[4],
  clientId = record.clientId,
  tokenFamilyId = record.tokenFamilyId,
  revokedFamilyKey = record.revokedFamilyKey,
  scope = effectiveScope,
  resource = record.resource,
  expiresAtMs = nowMs + refreshTtlMs,
  consumed = false,
  subjectEnvelope = record.subjectEnvelope
}
local setRes = redis.call('SET', KEYS[2], cjson.encode(nextRecord), 'PX', tostring(refreshTtlMs), 'NX')
if not setRes then return {-9, 'refresh_collision'} end

local payload = cjson.encode({
  clientId = record.clientId,
  tokenFamilyId = record.tokenFamilyId,
  scope = effectiveScope,
  resource = record.resource,
  subjectEnvelope = record.subjectEnvelope
})
return {1, payload, nowMs}
`;

const GET_REFRESH_METADATA_SCRIPT = `${redisNowMsLua()}
local raw = redis.call('GET', KEYS[1])
if not raw then return {0} end
local ok, record = pcall(cjson.decode, raw)
if not ok or type(record) ~= 'table' then return {-1} end
if record.consumed == true or redis.call('EXISTS', record.revokedFamilyKey) == 1 then
  return {0}
end
if not tonumber(record.expiresAtMs) or tonumber(record.expiresAtMs) <= nowMs then
  redis.call('DEL', KEYS[1])
  return {0}
end
return {1, raw}
`;

const REVOKE_REFRESH_BY_HASH_SCRIPT = `${redisNowMsLua()}
local raw = redis.call('GET', KEYS[1])
if not raw then return {0} end
local ok, record = pcall(cjson.decode, raw)
if not ok or type(record) ~= 'table' then return {-1} end
local ttlMs = tonumber(ARGV[1])
if not ttlMs or ttlMs < 1000 then return {-1} end
if type(record.revokedFamilyKey) == 'string' and record.revokedFamilyKey ~= '' then
  redis.call('SET', record.revokedFamilyKey, string.format('%.0f', nowMs + ttlMs), 'PX', tostring(ttlMs))
end
redis.call('DEL', KEYS[1])
return {1}
`;

const CREATE_SESSION_SCRIPT = `${redisNowMsLua()}
local ok, doc = pcall(cjson.decode, ARGV[1])
if not ok or type(doc) ~= 'table' then return {-1} end
local ttlMs = tonumber(ARGV[2])
if not ttlMs or ttlMs < 1000 then return {-1} end
doc.createdAtMs = nowMs
doc.expiresAtMs = nowMs + ttlMs
local res = redis.call('SET', KEYS[1], cjson.encode(doc), 'PX', tostring(ttlMs), 'NX')
if not res then return {-2} end
return {1, nowMs, doc.expiresAtMs}
`;

const GET_SESSION_SCRIPT = `${redisNowMsLua()}
local raw = redis.call('GET', KEYS[1])
if not raw then return {0} end
local ok, doc = pcall(cjson.decode, raw)
if not ok or type(doc) ~= 'table' then return {-1} end
if not tonumber(doc.expiresAtMs) or tonumber(doc.expiresAtMs) <= nowMs then
  redis.call('DEL', KEYS[1])
  return {0}
end
return {1, raw}
`;

const LINK_FAMILY_TO_SESSION_SCRIPT = `${redisNowMsLua()}
local raw = redis.call('GET', KEYS[1])
local revokeTtlMs = tonumber(ARGV[2])
if not revokeTtlMs or revokeTtlMs < 1000 then return {-1} end
if not raw then
  redis.call('SET', KEYS[2], string.format('%.0f', nowMs + revokeTtlMs), 'PX', tostring(revokeTtlMs))
  return {0}
end
local ok, doc = pcall(cjson.decode, raw)
if not ok or type(doc) ~= 'table' then return {-1} end
if not tonumber(doc.expiresAtMs) or tonumber(doc.expiresAtMs) <= nowMs then
  redis.call('DEL', KEYS[1])
  redis.call('SET', KEYS[2], string.format('%.0f', nowMs + revokeTtlMs), 'PX', tostring(revokeTtlMs))
  return {0}
end
local fams = doc.linkedFamilies
if type(fams) ~= 'table' then fams = {} end
local target = ARGV[1]
local exists = false
for _, v in ipairs(fams) do
  if v == target then
    exists = true
    break
  end
end
if not exists and #fams < 32 then
  table.insert(fams, target)
  doc.linkedFamilies = fams
  local remTtl = math.max(1000, math.floor(tonumber(doc.expiresAtMs) - nowMs))
  redis.call('SET', KEYS[1], cjson.encode(doc), 'PX', tostring(remTtl))
end
return {1}
`;

const DELETE_SESSION_SCRIPT = `${redisNowMsLua()}
local raw = redis.call('GET', KEYS[1])
if not raw then return {0} end
local ok, doc = pcall(cjson.decode, raw)
if ok and type(doc) == 'table' and type(doc.linkedFamilies) == 'table' then
  local prefix = ARGV[1]
  local ttlMs = tonumber(ARGV[2]) or 604800000
  local expStr = string.format('%.0f', nowMs + ttlMs)
  for _, famHash in ipairs(doc.linkedFamilies) do
    if type(famHash) == 'string' and famHash ~= '' then
      redis.call('SET', prefix .. famHash, expStr, 'PX', tostring(ttlMs))
    end
  end
end
redis.call('DEL', KEYS[1])
return {1}
`;

const SET_REVOKED_KEY_SCRIPT = `${redisNowMsLua()}
local ttlMs = tonumber(ARGV[1])
if not ttlMs or ttlMs < 1000 then return {0} end
redis.call('SET', KEYS[1], string.format('%.0f', nowMs + ttlMs), 'PX', tostring(ttlMs))
return {1}
`;

const IS_REVOKED_SCRIPT = `${redisNowMsLua()}
local jtiVal = redis.call('GET', KEYS[1])
if jtiVal and tonumber(jtiVal) and tonumber(jtiVal) > nowMs then
  return {1, nowMs}
end
if ARGV[1] == '1' then
  local famVal = redis.call('GET', KEYS[2])
  if famVal and tonumber(famVal) and tonumber(famVal) > nowMs then
    return {1, nowMs}
  end
end
return {0, nowMs}
`;

const ENSURE_SIGNING_KEYS_SCRIPT = `${redisNowMsLua()}
local raw = redis.call('GET', KEYS[1])
if raw then
  local ok, ring = pcall(cjson.decode, raw)
  if not ok or type(ring) ~= 'table' or type(ring.keys) ~= 'table' then
    return {-1}
  end
  local kept = {}
  local changed = false
  for _, k in ipairs(ring.keys) do
    if k.kid == ring.activeKid or k.expiresAtMs == nil or tonumber(k.expiresAtMs) > nowMs then
      table.insert(kept, k)
    else
      changed = true
    end
  end
  if #kept == 0 then
    return {-1}
  end
  if changed then
    ring.keys = kept
    raw = cjson.encode(ring)
    redis.call('SET', KEYS[1], raw)
  end
  return {1, raw, nowMs}
end

local cok, candidate = pcall(cjson.decode, ARGV[1])
if not cok or type(candidate) ~= 'table' then return {-1} end
candidate.createdAtMs = nowMs
local newRing = { v = 1, activeKid = candidate.kid, keys = { candidate } }
local encoded = cjson.encode(newRing)
local setOk = redis.call('SET', KEYS[1], encoded, 'NX')
if setOk then
  return {1, encoded, nowMs}
end
local raced = redis.call('GET', KEYS[1])
if not raced then return {-1} end
return {1, raced, nowMs}
`;

const ROTATE_SIGNING_KEYS_SCRIPT = `${redisNowMsLua()}
local graceMs = tonumber(ARGV[2]) or 0
local maxKeys = tonumber(ARGV[3]) or 4
local cok, candidate = pcall(cjson.decode, ARGV[1])
if not cok or type(candidate) ~= 'table' then return {-2, 'invalid_candidate'} end

local raw = redis.call('GET', KEYS[1])
local ring
if raw then
  local ok, parsed = pcall(cjson.decode, raw)
  if not ok or type(parsed) ~= 'table' or type(parsed.keys) ~= 'table' then
    return {-2, 'corrupt_ring'}
  end
  ring = parsed
else
  candidate.createdAtMs = nowMs
  ring = { v = 1, activeKid = candidate.kid, keys = { candidate } }
  local encodedInit = cjson.encode(ring)
  redis.call('SET', KEYS[1], encodedInit)
  return {1, encodedInit, nowMs}
end

local kept = {}
local activeFound = false
local pruned = false
for _, k in ipairs(ring.keys) do
  if k.kid == ring.activeKid then
    activeFound = true
    table.insert(kept, k)
  elseif k.expiresAtMs == nil or tonumber(k.expiresAtMs) > nowMs then
    table.insert(kept, k)
  else
    pruned = true
  end
end
if not activeFound and #kept > 0 then
  ring.activeKid = kept[1].kid
end
if #kept >= maxKeys then
  if pruned then
    ring.keys = kept
    redis.call('SET', KEYS[1], cjson.encode(ring))
  end
  return {-1, 'Signing-key rotation is temporarily unavailable: retained key limit reached.'}
end

for _, k in ipairs(kept) do
  if k.kid == ring.activeKid then
    k.retiredAtMs = nowMs
    k.expiresAtMs = (graceMs > 0) and (nowMs + graceMs) or nowMs
  end
end
candidate.createdAtMs = nowMs
table.insert(kept, candidate)
local finalKeys = {}
for _, k in ipairs(kept) do
  if k.kid == candidate.kid or k.expiresAtMs == nil or tonumber(k.expiresAtMs) > nowMs then
    table.insert(finalKeys, k)
  end
end
ring.activeKid = candidate.kid
ring.keys = finalKeys
local encoded = cjson.encode(ring)
redis.call('SET', KEYS[1], encoded)
return {1, encoded, nowMs}
`;

const SET_GOOGLE_JWKS_SCRIPT = `${redisNowMsLua()}
local ttlMs = tonumber(ARGV[2])
if not ttlMs or ttlMs < 1000 then return {0} end
local ok, doc = pcall(cjson.decode, ARGV[1])
if not ok or type(doc) ~= 'table' then return {0} end
doc.expiresAtMs = nowMs + ttlMs
redis.call('SET', KEYS[1], cjson.encode(doc), 'PX', tostring(ttlMs))
return {1}
`;

const GET_GOOGLE_JWKS_SCRIPT = `${redisNowMsLua()}
local raw = redis.call('GET', KEYS[1])
if not raw then return {0} end
local ok, doc = pcall(cjson.decode, raw)
if not ok or type(doc) ~= 'table' then return {-1} end
if not tonumber(doc.expiresAtMs) or tonumber(doc.expiresAtMs) <= nowMs then
  redis.call('DEL', KEYS[1])
  return {0}
end
return {1, raw}
`;

export interface UpstashMcpOAuthStoreOptions {
  url: string;
  token: string;
  encryptionKey: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const KEY_PREFIX = 'mungil:oauth:v1:';

export class UpstashMcpOAuthStore implements McpOAuthStore {
  readonly mode: McpOAuthStoreMode = 'upstash-redis';
  private readonly url: string;
  private readonly token: string;
  private readonly encryptionKey: Buffer;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: UpstashMcpOAuthStoreOptions) {
    const parsed = new URL(options.url);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash) {
      throw new TypeError('OAuth Redis REST URL must be HTTPS without credentials, query or fragment.');
    }
    if (typeof options.token !== 'string' || options.token.trim().length < 16 || /[\r\n]/.test(options.token)) {
      throw new TypeError('OAuth Redis REST token is invalid.');
    }
    this.timeoutMs = options.timeoutMs ?? 1_500;
    if (!Number.isSafeInteger(this.timeoutMs) || this.timeoutMs < 100 || this.timeoutMs > 10_000) {
      throw new RangeError('OAuth Redis timeout must be between 100 and 10000ms.');
    }
    this.url = parsed.toString().replace(/\/$/, '');
    this.token = options.token.trim();
    this.encryptionKey = decodeOAuthEncryptionKey(options.encryptionKey);
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private assertPayloadSize(serialized: string): string {
    if (Buffer.byteLength(serialized, 'utf8') > MAX_REDIS_RECORD_BYTES) {
      throw new McpOAuthStoreUnavailableError('OAuth storage record exceeded bounded payload limit.');
    }
    return serialized;
  }

  private async command<T>(command: unknown[]): Promise<T> {
    try {
      const serialized = JSON.stringify(command);
      if (Buffer.byteLength(serialized, 'utf8') > MAX_REDIS_RECORD_BYTES * 2) {
        throw new Error('Command payload exceeded limit');
      }
      const response = await this.fetchImpl(this.url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
        body: serialized,
        signal: AbortSignal.timeout(this.timeoutMs),
        cache: 'no-store',
      });
      if (!response.ok) throw new Error('Redis HTTP failure');
      const raw =
        (await readBoundedResponseText(response, MAX_REDIS_RESPONSE_BYTES, {
          checkContentLength: true,
          emptyIfNoBody: true,
          onExceedError: () => new Error('OAuth Redis response exceeded limit.'),
        })) ?? '';
      let payload: unknown;
      try {
        payload = JSON.parse(raw);
      } catch {
        throw new Error('Redis returned invalid JSON');
      }
      if (
        !payload ||
        typeof payload !== 'object' ||
        Array.isArray(payload) ||
        !('result' in payload) ||
        ('error' in payload && typeof (payload as { error?: unknown }).error === 'string')
      ) {
        throw new Error('Redis returned an invalid command response');
      }
      return (payload as { result: T }).result;
    } catch (error) {
      if (error instanceof McpOAuthStoreUnavailableError) throw error;
      throw new McpOAuthStoreUnavailableError();
    }
  }

  private encodePersistedSigningKey(entry: SigningKeyEntry): PersistedSigningKeyRecord {
    const pkcs8Der = entry.privateKey.export({ format: 'der', type: 'pkcs8' }) as Buffer;
    const aad = `${KEY_PREFIX}signing-key:${entry.kid}:v1`;
    return {
      kid: entry.kid,
      createdAtMs: entry.createdAtMs,
      ...(entry.retiredAtMs !== undefined ? { retiredAtMs: entry.retiredAtMs } : {}),
      ...(entry.expiresAtMs !== undefined ? { expiresAtMs: entry.expiresAtMs } : {}),
      publicJwk: entry.publicJwk,
      encryptedPrivateKey: encryptEnvelope(this.encryptionKey, aad, pkcs8Der.toString('base64url')),
    };
  }

  private decodePersistedSigningKeyRing(rawJson: string, serverNowMs: number): SigningKeyRingSnapshot {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new McpOAuthStoreUnavailableError('Persisted OAuth signing-key ring JSON is malformed.');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new McpOAuthStoreUnavailableError('Persisted OAuth signing-key ring is malformed.');
    }
    const ring = parsed as Partial<PersistedSigningKeyRing>;
    if (ring.v !== 1 || typeof ring.activeKid !== 'string' || !Array.isArray(ring.keys) || ring.keys.length === 0) {
      throw new McpOAuthStoreUnavailableError('Persisted OAuth signing-key ring schema is invalid.');
    }
    const entries: SigningKeyEntry[] = [];
    for (const rawKey of ring.keys) {
      if (!rawKey || typeof rawKey !== 'object' || Array.isArray(rawKey)) {
        throw new McpOAuthStoreUnavailableError('Persisted OAuth signing key entry is invalid.');
      }
      const record = rawKey as unknown as Record<string, unknown>;
      // Explicit prohibition against plaintext private keys anywhere in persisted payloads.
      if ('privateKey' in record || 'privateKeyPem' in record || 'privateJwk' in record || 'd' in record) {
        throw new McpOAuthStoreUnavailableError('Plaintext private key material is prohibited in OAuth storage.');
      }
      if (
        typeof record.kid !== 'string' ||
        !isSafeId(record.kid) ||
        typeof record.createdAtMs !== 'number' ||
        !Number.isFinite(record.createdAtMs) ||
        !record.publicJwk ||
        typeof record.publicJwk !== 'object' ||
        Array.isArray(record.publicJwk)
      ) {
        throw new McpOAuthStoreUnavailableError('Persisted OAuth signing key metadata is invalid.');
      }
      const pubJwkObj = record.publicJwk as Record<string, unknown>;
      if ('d' in pubJwkObj) {
        throw new McpOAuthStoreUnavailableError('Private JWK parameter is prohibited in OAuth publicJwk.');
      }
      const aad = `${KEY_PREFIX}signing-key:${record.kid}:v1`;
      let pkcs8Base64Url: string;
      try {
        pkcs8Base64Url = decryptEnvelope(this.encryptionKey, aad, record.encryptedPrivateKey);
      } catch {
        throw new McpOAuthStoreUnavailableError('OAuth signing key decryption failed authentication.');
      }
      let privateKey: crypto.KeyObject;
      let publicKey: crypto.KeyObject;
      try {
        privateKey = crypto.createPrivateKey({
          key: Buffer.from(pkcs8Base64Url, 'base64url'),
          format: 'der',
          type: 'pkcs8',
        });
        publicKey = crypto.createPublicKey({ key: pubJwkObj as crypto.JsonWebKey, format: 'jwk' });
      } catch {
        throw new McpOAuthStoreUnavailableError('Decrypted OAuth signing key material is invalid.');
      }
      entries.push({
        kid: record.kid,
        privateKey,
        publicKey,
        publicJwk: pubJwkObj,
        createdAtMs: record.createdAtMs,
        ...(typeof record.retiredAtMs === 'number' && Number.isFinite(record.retiredAtMs)
          ? { retiredAtMs: record.retiredAtMs }
          : {}),
        ...(typeof record.expiresAtMs === 'number' && Number.isFinite(record.expiresAtMs)
          ? { expiresAtMs: record.expiresAtMs }
          : {}),
      });
    }
    if (!entries.some((e) => e.kid === ring.activeKid)) {
      throw new McpOAuthStoreUnavailableError('Active signing key missing from persisted key ring.');
    }
    return {
      activeKid: ring.activeKid,
      keys: entries,
      serverNowMs,
    };
  }

  async ping(): Promise<boolean> {
    try {
      const pong = await this.command<string>(['PING']);
      return String(pong).toUpperCase() === 'PONG';
    } catch {
      return false;
    }
  }

  async getSigningKeyRing(): Promise<SigningKeyRingSnapshot> {
    return this.ensureSigningKeyRing();
  }

  async ensureSigningKeyRing(): Promise<SigningKeyRingSnapshot> {
    const candidate = this.encodePersistedSigningKey(createEs256SigningKey(Date.now()));
    const result = await this.command<unknown>([
      'EVAL',
      ENSURE_SIGNING_KEYS_SCRIPT,
      '1',
      `${KEY_PREFIX}signing-keys`,
      this.assertPayloadSize(JSON.stringify(candidate)),
    ]);
    if (!Array.isArray(result) || result.length < 3 || Number(result[0]) !== 1 || typeof result[1] !== 'string') {
      throw new McpOAuthStoreUnavailableError('Failed to resolve durable OAuth signing key ring.');
    }
    const serverNowMs = Number(result[2]);
    if (!Number.isFinite(serverNowMs)) {
      throw new McpOAuthStoreUnavailableError('Invalid Redis server time on signing key ring.');
    }
    return this.decodePersistedSigningKeyRing(result[1], serverNowMs);
  }

  async rotateSigningKeyRing(
    graceWindowMs: number,
  ): Promise<
    | { ok: true; activeKid: string; retainedKids: string[]; keys: SigningKeyEntry[]; serverNowMs: number }
    | { ok: false; error: string }
  > {
    const boundedGrace = Math.max(0, Math.min(3_600_000, Math.floor(graceWindowMs)));
    const candidate = this.encodePersistedSigningKey(createEs256SigningKey(Date.now()));
    const result = await this.command<unknown>([
      'EVAL',
      ROTATE_SIGNING_KEYS_SCRIPT,
      '1',
      `${KEY_PREFIX}signing-keys`,
      this.assertPayloadSize(JSON.stringify(candidate)),
      String(boundedGrace),
      String(MAX_RETAINED_SIGNING_KEYS),
    ]);
    if (!Array.isArray(result) || result.length < 2) {
      throw new McpOAuthStoreUnavailableError('Signing-key rotation returned malformed storage response.');
    }
    const status = Number(result[0]);
    if (status === -1) {
      return {
        ok: false,
        error: typeof result[1] === 'string'
          ? result[1]
          : 'Signing-key rotation is temporarily unavailable: retained key limit reached.',
      };
    }
    if (status !== 1 || result.length < 3 || typeof result[1] !== 'string') {
      throw new McpOAuthStoreUnavailableError('Signing-key rotation failed.');
    }
    const serverNowMs = Number(result[2]);
    const ring = this.decodePersistedSigningKeyRing(result[1], Number.isFinite(serverNowMs) ? serverNowMs : Date.now());
    return {
      ok: true,
      activeKid: ring.activeKid,
      retainedKids: ring.keys.map((k) => k.kid),
      keys: ring.keys,
      serverNowMs: ring.serverNowMs,
    };
  }

  async registerClient(client: RegisteredOAuthClient): Promise<{ createdAtMs: number; rotatedAtMs: number }> {
    const clientId = assertSafeId(client.clientId, 'clientId');
    const serialized = this.assertPayloadSize(JSON.stringify(client));
    const result = await this.command<unknown>([
      'EVAL',
      REGISTER_CLIENT_SCRIPT,
      '2',
      `${KEY_PREFIX}client-index`,
      `${KEY_PREFIX}client:${clientId}`,
      clientId,
      serialized,
      String(MAX_REGISTERED_CLIENTS),
      `${KEY_PREFIX}client:`,
    ]);
    if (!Array.isArray(result) || Number(result[0]) !== 1 || !Number.isFinite(Number(result[1]))) {
      throw new McpOAuthStoreUnavailableError('Failed to register OAuth client.');
    }
    const nowMs = Number(result[1]);
    return { createdAtMs: nowMs, rotatedAtMs: nowMs };
  }

  async getClient(clientId: string): Promise<{ client: RegisteredOAuthClient; serverNowMs: number } | null> {
    if (!isSafeId(clientId)) return null;
    const result = await this.command<unknown>([
      'EVAL',
      GET_CLIENT_SCRIPT,
      '1',
      `${KEY_PREFIX}client:${clientId}`,
    ]);
    if (!Array.isArray(result) || result.length < 2 || !Number.isFinite(Number(result[0]))) {
      throw new McpOAuthStoreUnavailableError('Failed to query OAuth client.');
    }
    const serverNowMs = Number(result[0]);
    const raw = result[1];
    if (typeof raw !== 'string' || !raw) return null;
    try {
      const parsed = JSON.parse(raw) as RegisteredOAuthClient;
      if (!parsed || typeof parsed.clientId !== 'string' || !Array.isArray(parsed.redirectUris)) {
        throw new Error('Invalid client record');
      }
      return { client: parsed, serverNowMs };
    } catch {
      throw new McpOAuthStoreUnavailableError('Stored OAuth client record is corrupted.');
    }
  }

  async rotateClientCredentials(params: {
    clientId: string;
    graceWindowMs: number;
    nextSecretSalt: string;
    nextSecretHash: string;
  }): Promise<
    | { ok: true; rotatedAtMs: number }
    | { ok: false; error: 'client_not_found' | 'public_client_has_no_secret' }
  > {
    if (!isSafeId(params.clientId)) return { ok: false, error: 'client_not_found' };
    const graceMs = Math.max(0, Math.min(3_600_000, Math.floor(params.graceWindowMs)));
    const result = await this.command<unknown>([
      'EVAL',
      ROTATE_CLIENT_SECRET_SCRIPT,
      '1',
      `${KEY_PREFIX}client:${params.clientId}`,
      String(graceMs),
      params.nextSecretSalt,
      params.nextSecretHash,
    ]);
    if (!Array.isArray(result) || result.length < 2) {
      throw new McpOAuthStoreUnavailableError('Client credential rotation failed.');
    }
    const code = Number(result[0]);
    if (code === -1) return { ok: false, error: 'client_not_found' };
    if (code === -3) return { ok: false, error: 'public_client_has_no_secret' };
    if (code !== 1 || !Number.isFinite(Number(result[1]))) {
      throw new McpOAuthStoreUnavailableError('Client credential rotation failed.');
    }
    return { ok: true, rotatedAtMs: Number(result[1]) };
  }

  async putPendingGoogleState(state: string, entry: PendingGoogleStateEntry, ttlMs: number): Promise<void> {
    if (!Number.isSafeInteger(ttlMs) || ttlMs < 1_000 || ttlMs > OAUTH_STATE_TTL_MS) {
      throw new RangeError('Google OAuth state TTL is outside the allowed bound.');
    }
    const stateHash = sha256Hex(assertSha256Hex(state, 'Google OAuth state'));
    const nonceHash = assertSha256Hex(entry.nonceHash, 'nonceHash');
    if (typeof entry.oidcNonce !== 'string' || typeof entry.codeVerifier !== 'string') {
      throw new TypeError('Google OAuth state record is invalid.');
    }
    const aad = `${KEY_PREFIX}google-state:${stateHash}:v1`;
    const envelope = encryptEnvelope(
      this.encryptionKey,
      aad,
      JSON.stringify({
        oidcNonce: entry.oidcNonce,
        codeVerifier: entry.codeVerifier,
        pendingMcpAuth: entry.pendingMcpAuth,
      }),
    );
    const stored = this.assertPayloadSize(
      JSON.stringify({
        v: 1,
        keyId: 'v1',
        nonceHash,
        envelope,
      }),
    );
    const result = await this.command<unknown>([
      'EVAL',
      PUT_GOOGLE_STATE_SCRIPT,
      '1',
      `${KEY_PREFIX}google-state:${stateHash}`,
      stored,
      String(ttlMs),
    ]);
    if (result !== 'OK') throw new McpOAuthStoreUnavailableError();
  }

  async consumePendingGoogleState(state: string, nonceHash: string): Promise<PendingGoogleStateEntry | null> {
    if (!/^[a-f0-9]{64}$/i.test(state) || !/^[a-f0-9]{64}$/i.test(nonceHash)) return null;
    const stateHash = sha256Hex(state.toLowerCase());
    const result = await this.command<unknown>([
      'EVAL',
      CONSUME_GOOGLE_STATE_SCRIPT,
      '1',
      `${KEY_PREFIX}google-state:${stateHash}`,
      nonceHash.toLowerCase(),
    ]);
    if (!Array.isArray(result) || result.length < 1) throw new McpOAuthStoreUnavailableError();
    const status = Number(result[0]);
    if (status === 0) return null;
    if (status !== 1 || typeof result[1] !== 'string') throw new McpOAuthStoreUnavailableError();
    try {
      const stored = JSON.parse(result[1]) as Record<string, unknown>;
      if (
        stored.v !== 1 ||
        stored.keyId !== 'v1' ||
        typeof stored.nonceHash !== 'string' ||
        !/^[a-f0-9]{64}$/i.test(stored.nonceHash) ||
        typeof stored.expiresAtMs !== 'number' ||
        !Number.isFinite(stored.expiresAtMs)
      ) {
        throw new Error('Invalid encrypted state envelope');
      }
      const aad = `${KEY_PREFIX}google-state:${stateHash}:v1`;
      const plaintext = decryptEnvelope(this.encryptionKey, aad, stored.envelope);
      const entry = JSON.parse(plaintext) as Record<string, unknown>;
      if (typeof entry.oidcNonce !== 'string' || typeof entry.codeVerifier !== 'string') {
        throw new Error('Invalid decrypted state payload');
      }
      return {
        nonceHash: stored.nonceHash,
        oidcNonce: entry.oidcNonce,
        codeVerifier: entry.codeVerifier,
        expiresAtMs: stored.expiresAtMs,
        ...(entry.pendingMcpAuth && typeof entry.pendingMcpAuth === 'object'
          ? { pendingMcpAuth: entry.pendingMcpAuth as PendingMcpAuthorization }
          : {}),
      };
    } catch {
      throw new McpOAuthStoreUnavailableError();
    }
  }

  async putAuthCode(input: {
    codeHash: string;
    clientId: string;
    redirectUriHash: string;
    codeChallenge: string;
    scope: string;
    subject: string;
    email: string;
    name: string;
    nonce?: string;
    resource: string;
    tokenFamilyId: string;
    ttlMs: number;
  }): Promise<{ expiresAtMs: number }> {
    const codeHash = assertSha256Hex(input.codeHash, 'codeHash');
    const clientId = assertSafeId(input.clientId, 'clientId');
    const redirectUriHash = assertSha256Hex(input.redirectUriHash, 'redirectUriHash');
    const familyId = assertSafeId(input.tokenFamilyId, 'tokenFamilyId');
    const familyHash = sha256Hex(familyId);
    if (!Number.isSafeInteger(input.ttlMs) || input.ttlMs < 1_000 || input.ttlMs > OAUTH_CODE_TTL_MS) {
      throw new RangeError('Authorization code TTL is outside the allowed bound.');
    }
    const subjectEnvelope = encryptEnvelope(
      this.encryptionKey,
      `${KEY_PREFIX}family:${familyHash}:v1`,
      JSON.stringify({
        subject: input.subject,
        email: input.email,
        name: input.name,
        ...(input.nonce ? { nonce: input.nonce } : {}),
      }),
    );
    const stored = this.assertPayloadSize(
      JSON.stringify({
        v: 1,
        codeHash,
        clientId,
        redirectUriHash,
        codeChallenge: input.codeChallenge,
        scope: input.scope,
        resource: input.resource,
        tokenFamilyId: familyId,
        revokedFamilyKey: `${KEY_PREFIX}revoked-family:${familyHash}`,
        consumed: false,
        subjectEnvelope,
      }),
    );
    const result = await this.command<unknown>([
      'EVAL',
      PUT_AUTH_CODE_SCRIPT,
      '1',
      `${KEY_PREFIX}code:${codeHash}`,
      stored,
      String(input.ttlMs),
    ]);
    if (!Array.isArray(result) || Number(result[0]) !== 1 || !Number.isFinite(Number(result[1]))) {
      throw new McpOAuthStoreUnavailableError('Failed to persist authorization code.');
    }
    return { expiresAtMs: Number(result[1]) };
  }

  private decryptFamilySubject(familyId: string, envelope: unknown): {
    subject: string;
    email: string;
    name: string;
    nonce?: string;
  } {
    const familyHash = sha256Hex(familyId);
    const plaintext = decryptEnvelope(this.encryptionKey, `${KEY_PREFIX}family:${familyHash}:v1`, envelope);
    const parsed = JSON.parse(plaintext) as Record<string, unknown>;
    if (
      typeof parsed.subject !== 'string' ||
      typeof parsed.email !== 'string' ||
      typeof parsed.name !== 'string'
    ) {
      throw new McpOAuthStoreUnavailableError('Encrypted OAuth subject envelope is incomplete.');
    }
    return {
      subject: parsed.subject,
      email: parsed.email,
      name: parsed.name,
      ...(typeof parsed.nonce === 'string' ? { nonce: parsed.nonce } : {}),
    };
  }

  async exchangeAuthCode(input: {
    codeHash: string;
    clientId: string;
    redirectUriHash: string;
    verifierDigest: string;
    newRefreshHash: string;
    refreshTtlMs: number;
  }): Promise<ExchangeAuthCodeResult> {
    if (!/^[a-f0-9]{64}$/i.test(input.codeHash)) return { ok: false, reason: 'not_found' };
    if (!isSafeId(input.clientId)) return { ok: false, reason: 'client_or_redirect_mismatch' };
    const codeHash = input.codeHash.toLowerCase();
    const redirectUriHash = assertSha256Hex(input.redirectUriHash, 'redirectUriHash');
    const newRefreshHash = assertSha256Hex(input.newRefreshHash, 'newRefreshHash');
    const result = await this.command<unknown>([
      'EVAL',
      EXCHANGE_AUTH_CODE_SCRIPT,
      '2',
      `${KEY_PREFIX}code:${codeHash}`,
      `${KEY_PREFIX}refresh:${newRefreshHash}`,
      input.clientId,
      redirectUriHash,
      input.verifierDigest,
      String(input.refreshTtlMs),
      newRefreshHash,
    ]);
    if (!Array.isArray(result) || result.length < 2) {
      throw new McpOAuthStoreUnavailableError('Authorization code exchange failed.');
    }
    const status = Number(result[0]);
    if (status < 0) {
      const reason = String(result[1]);
      if (reason === 'not_found') return { ok: false, reason: 'not_found' };
      if (reason === 'replayed') return { ok: false, reason: 'replayed', tokenFamilyId: String(result[2] ?? '') };
      if (reason === 'family_revoked') return { ok: false, reason: 'family_revoked', tokenFamilyId: String(result[2] ?? '') };
      if (reason === 'expired') return { ok: false, reason: 'expired' };
      if (reason === 'client_or_redirect_mismatch') return { ok: false, reason: 'client_or_redirect_mismatch' };
      if (reason === 'pkce_mismatch') return { ok: false, reason: 'pkce_mismatch' };
      throw new McpOAuthStoreUnavailableError('Authorization code exchange returned invalid storage error.');
    }
    if (status !== 1 || result.length < 3 || typeof result[1] !== 'string' || !Number.isFinite(Number(result[2]))) {
      throw new McpOAuthStoreUnavailableError('Authorization code exchange returned invalid payload.');
    }
    const data = JSON.parse(result[1]) as {
      clientId: string;
      tokenFamilyId: string;
      scope: string;
      resource: string;
      subjectEnvelope: unknown;
    };
    const sub = this.decryptFamilySubject(data.tokenFamilyId, data.subjectEnvelope);
    return {
      ok: true,
      clientId: data.clientId,
      tokenFamilyId: data.tokenFamilyId,
      scope: data.scope,
      resource: data.resource,
      ...sub,
      serverNowMs: Number(result[2]),
    };
  }

  async consumeAndRotateRefreshToken(input: {
    tokenHash: string;
    clientId: string;
    requestedScope?: string;
    newRefreshHash: string;
    refreshTtlMs: number;
  }): Promise<RotateRefreshTokenResult> {
    if (!/^[a-f0-9]{64}$/i.test(input.tokenHash)) return { ok: false, reason: 'not_found' };
    if (!isSafeId(input.clientId)) return { ok: false, reason: 'client_mismatch' };
    const tokenHash = input.tokenHash.toLowerCase();
    const newRefreshHash = assertSha256Hex(input.newRefreshHash, 'newRefreshHash');
    const reqScope = typeof input.requestedScope === 'string' ? input.requestedScope.trim() : '';
    if (reqScope.length > 256) return { ok: false, reason: 'invalid_scope' };

    const result = await this.command<unknown>([
      'EVAL',
      CONSUME_AND_ROTATE_REFRESH_SCRIPT,
      '2',
      `${KEY_PREFIX}refresh:${tokenHash}`,
      `${KEY_PREFIX}refresh:${newRefreshHash}`,
      input.clientId,
      reqScope,
      String(input.refreshTtlMs),
      newRefreshHash,
    ]);
    if (!Array.isArray(result) || result.length < 2) {
      throw new McpOAuthStoreUnavailableError('Refresh token rotation failed.');
    }
    const status = Number(result[0]);
    if (status < 0) {
      const reason = String(result[1]);
      if (reason === 'not_found') return { ok: false, reason: 'not_found' };
      if (reason === 'replayed_or_revoked') {
        return { ok: false, reason: 'replayed_or_revoked', tokenFamilyId: String(result[2] ?? '') };
      }
      if (reason === 'expired') return { ok: false, reason: 'expired' };
      if (reason === 'client_mismatch') return { ok: false, reason: 'client_mismatch' };
      if (reason === 'invalid_scope') return { ok: false, reason: 'invalid_scope' };
      throw new McpOAuthStoreUnavailableError('Refresh token rotation returned storage failure.');
    }
    if (status !== 1 || result.length < 3 || typeof result[1] !== 'string' || !Number.isFinite(Number(result[2]))) {
      throw new McpOAuthStoreUnavailableError('Refresh token rotation returned invalid payload.');
    }
    const data = JSON.parse(result[1]) as {
      clientId: string;
      tokenFamilyId: string;
      scope: string;
      resource: string;
      subjectEnvelope: unknown;
    };
    const sub = this.decryptFamilySubject(data.tokenFamilyId, data.subjectEnvelope);
    return {
      ok: true,
      clientId: data.clientId,
      tokenFamilyId: data.tokenFamilyId,
      scope: data.scope,
      resource: data.resource,
      ...sub,
      serverNowMs: Number(result[2]),
    };
  }

  async getRefreshTokenMetadata(tokenHash: string): Promise<RefreshTokenMetadata | null> {
    if (!/^[a-f0-9]{64}$/i.test(tokenHash)) return null;
    const result = await this.command<unknown>([
      'EVAL',
      GET_REFRESH_METADATA_SCRIPT,
      '1',
      `${KEY_PREFIX}refresh:${tokenHash.toLowerCase()}`,
    ]);
    if (!Array.isArray(result) || result.length < 1) throw new McpOAuthStoreUnavailableError();
    const status = Number(result[0]);
    if (status === 0) return null;
    if (status !== 1 || typeof result[1] !== 'string') throw new McpOAuthStoreUnavailableError();
    const rec = JSON.parse(result[1]) as {
      clientId: string;
      tokenFamilyId: string;
      scope: string;
      expiresAtMs: number;
      subjectEnvelope: unknown;
    };
    const sub = this.decryptFamilySubject(rec.tokenFamilyId, rec.subjectEnvelope);
    return {
      clientId: rec.clientId,
      tokenFamilyId: rec.tokenFamilyId,
      scope: rec.scope,
      subject: sub.subject,
      email: sub.email,
      expiresAtMs: rec.expiresAtMs,
    };
  }

  async revokeRefreshTokenByHash(tokenHash: string, revokeTtlMs: number): Promise<boolean> {
    if (!/^[a-f0-9]{64}$/i.test(tokenHash)) return false;
    const boundedTtl = Math.max(1_000, Math.min(OAUTH_REFRESH_TOKEN_TTL_MS * 2, Math.floor(revokeTtlMs)));
    const result = await this.command<unknown>([
      'EVAL',
      REVOKE_REFRESH_BY_HASH_SCRIPT,
      '1',
      `${KEY_PREFIX}refresh:${tokenHash.toLowerCase()}`,
      String(boundedTtl),
    ]);
    if (!Array.isArray(result) || result.length < 1) throw new McpOAuthStoreUnavailableError();
    const status = Number(result[0]);
    if (status === 0) return false;
    if (status !== 1) throw new McpOAuthStoreUnavailableError();
    return true;
  }

  async createSession(
    sessionId: string,
    user: OAuthUserIdentity,
    ttlMs: number,
  ): Promise<OAuthSessionRecord> {
    assertSafeId(sessionId, 'sessionId');
    if (!Number.isSafeInteger(ttlMs) || ttlMs < 1_000 || ttlMs > OAUTH_SESSION_TTL_MS) {
      throw new RangeError('Session TTL is outside allowed bound.');
    }
    const sessionHash = sha256Hex(sessionId);
    const aad = `${KEY_PREFIX}session:${sessionHash}:v1`;
    const userEnvelope = encryptEnvelope(this.encryptionKey, aad, JSON.stringify(user));
    const stored = this.assertPayloadSize(
      JSON.stringify({
        v: 1,
        sessionHash,
        linkedFamilies: [],
        userEnvelope,
      }),
    );
    const result = await this.command<unknown>([
      'EVAL',
      CREATE_SESSION_SCRIPT,
      '1',
      `${KEY_PREFIX}session:${sessionHash}`,
      stored,
      String(ttlMs),
    ]);
    if (
      !Array.isArray(result) ||
      Number(result[0]) !== 1 ||
      !Number.isFinite(Number(result[1])) ||
      !Number.isFinite(Number(result[2]))
    ) {
      throw new McpOAuthStoreUnavailableError('Failed to persist browser OAuth session.');
    }
    return {
      sessionId,
      user,
      createdAtMs: Number(result[1]),
      expiresAtMs: Number(result[2]),
      linkedFamilies: [],
    };
  }

  async getSession(sessionId: string): Promise<OAuthSessionRecord | null> {
    if (!sessionId || !isSafeId(sessionId)) return null;
    const sessionHash = sha256Hex(sessionId);
    const result = await this.command<unknown>([
      'EVAL',
      GET_SESSION_SCRIPT,
      '1',
      `${KEY_PREFIX}session:${sessionHash}`,
    ]);
    if (!Array.isArray(result) || result.length < 1) throw new McpOAuthStoreUnavailableError();
    const status = Number(result[0]);
    if (status === 0) return null;
    if (status !== 1 || typeof result[1] !== 'string') throw new McpOAuthStoreUnavailableError();
    try {
      const doc = JSON.parse(result[1]) as {
        createdAtMs: number;
        expiresAtMs: number;
        linkedFamilies?: unknown;
        userEnvelope: unknown;
      };
      const plaintext = decryptEnvelope(this.encryptionKey, `${KEY_PREFIX}session:${sessionHash}:v1`, doc.userEnvelope);
      const user = JSON.parse(plaintext) as OAuthUserIdentity;
      if (!user || typeof user.sub !== 'string' || typeof user.email !== 'string') {
        throw new Error('Invalid decrypted user');
      }
      const linkedFamilies = Array.isArray(doc.linkedFamilies)
        ? doc.linkedFamilies.filter((f): f is string => typeof f === 'string')
        : [];
      return {
        sessionId,
        user,
        createdAtMs: doc.createdAtMs,
        expiresAtMs: doc.expiresAtMs,
        linkedFamilies,
      };
    } catch {
      throw new McpOAuthStoreUnavailableError('Failed to decrypt browser OAuth session.');
    }
  }

  async linkFamilyToSession(sessionId: string, familyId: string, revokeTtlMs: number): Promise<boolean> {
    if (!sessionId || !isSafeId(sessionId) || !isSafeId(familyId)) return false;
    const sessionHash = sha256Hex(sessionId);
    const familyHash = sha256Hex(familyId);
    const boundedTtl = Math.max(1_000, Math.min(OAUTH_REFRESH_TOKEN_TTL_MS * 2, Math.floor(revokeTtlMs)));
    const result = await this.command<unknown>([
      'EVAL',
      LINK_FAMILY_TO_SESSION_SCRIPT,
      '2',
      `${KEY_PREFIX}session:${sessionHash}`,
      `${KEY_PREFIX}revoked-family:${familyHash}`,
      familyHash,
      String(boundedTtl),
    ]);
    if (!Array.isArray(result) || result.length < 1) throw new McpOAuthStoreUnavailableError();
    const status = Number(result[0]);
    if (status === 0) return false;
    if (status === 1) return true;
    throw new McpOAuthStoreUnavailableError();
  }

  async deleteSession(sessionId: string, revokeTtlMs: number): Promise<void> {
    if (!sessionId || !isSafeId(sessionId)) return;
    const sessionHash = sha256Hex(sessionId);
    const boundedTtl = Math.max(1_000, Math.min(OAUTH_REFRESH_TOKEN_TTL_MS * 2, Math.floor(revokeTtlMs)));
    const result = await this.command<unknown>([
      'EVAL',
      DELETE_SESSION_SCRIPT,
      '1',
      `${KEY_PREFIX}session:${sessionHash}`,
      `${KEY_PREFIX}revoked-family:`,
      String(boundedTtl),
    ]);
    if (!Array.isArray(result) || result.length < 1) {
      throw new McpOAuthStoreUnavailableError('Failed to revoke OAuth session.');
    }
  }

  async revokeTokenFamily(familyId: string, ttlMs: number): Promise<void> {
    if (!isSafeId(familyId)) return;
    const familyHash = sha256Hex(familyId);
    const boundedTtl = Math.max(1_000, Math.min(OAUTH_REFRESH_TOKEN_TTL_MS * 2, Math.floor(ttlMs)));
    const result = await this.command<unknown>([
      'EVAL',
      SET_REVOKED_KEY_SCRIPT,
      '1',
      `${KEY_PREFIX}revoked-family:${familyHash}`,
      String(boundedTtl),
    ]);
    if (!Array.isArray(result) || Number(result[0]) !== 1) {
      throw new McpOAuthStoreUnavailableError('Failed to persist family revocation.');
    }
  }

  async revokeJti(jti: string, ttlMs: number): Promise<void> {
    if (!isSafeId(jti)) return;
    const jtiHash = sha256Hex(jti);
    const boundedTtl = Math.max(1_000, Math.min(OAUTH_ACCESS_TOKEN_TTL_SEC * 1000 * 2, Math.floor(ttlMs)));
    const result = await this.command<unknown>([
      'EVAL',
      SET_REVOKED_KEY_SCRIPT,
      '1',
      `${KEY_PREFIX}revoked-jti:${jtiHash}`,
      String(boundedTtl),
    ]);
    if (!Array.isArray(result) || Number(result[0]) !== 1) {
      throw new McpOAuthStoreUnavailableError('Failed to persist JWT revocation.');
    }
  }

  async isRevoked(jti: string, familyId: string): Promise<boolean> {
    const status = await this.checkRevocationWithTime(jti, familyId);
    return status.revoked;
  }

  async checkRevocationWithTime(
    jti: string,
    familyId: string,
  ): Promise<{ revoked: boolean; serverNowMs: number }> {
    if (!isSafeId(jti)) {
      return { revoked: true, serverNowMs: Date.now() };
    }
    const jtiHash = sha256Hex(jti);
    const hasFamily = Boolean(familyId && isSafeId(familyId));
    const famKey = hasFamily ? `${KEY_PREFIX}revoked-family:${sha256Hex(familyId)}` : `${KEY_PREFIX}revoked-family:none`;
    const result = await this.command<unknown>([
      'EVAL',
      IS_REVOKED_SCRIPT,
      '2',
      `${KEY_PREFIX}revoked-jti:${jtiHash}`,
      famKey,
      hasFamily ? '1' : '0',
    ]);
    if (!Array.isArray(result) || result.length < 2 || !Number.isFinite(Number(result[1]))) {
      throw new McpOAuthStoreUnavailableError('Revocation check returned malformed response.');
    }
    return {
      revoked: Number(result[0]) === 1,
      serverNowMs: Number(result[1]),
    };
  }

  async getGoogleJwks(): Promise<GoogleJwkCacheEntry | null> {
    const result = await this.command<unknown>([
      'EVAL',
      GET_GOOGLE_JWKS_SCRIPT,
      '1',
      `${KEY_PREFIX}google-jwks`,
    ]);
    if (!Array.isArray(result) || result.length < 1) throw new McpOAuthStoreUnavailableError();
    if (Number(result[0]) === 0) return null;
    if (Number(result[0]) !== 1 || typeof result[1] !== 'string') throw new McpOAuthStoreUnavailableError();
    const parsed = JSON.parse(result[1]) as { keys?: unknown; expiresAtMs?: unknown };
    if (!Array.isArray(parsed.keys) || typeof parsed.expiresAtMs !== 'number') return null;
    return {
      keys: parsed.keys.filter((k): k is Record<string, unknown> => Boolean(k) && typeof k === 'object'),
      expiresAtMs: parsed.expiresAtMs,
    };
  }

  async setGoogleJwks(keys: Array<Record<string, unknown>>, ttlMs: number): Promise<void> {
    const boundedKeys = keys.slice(0, MAX_GOOGLE_JWKS_KEYS);
    const boundedTtl = Math.max(30_000, Math.min(3_600_000, Math.floor(ttlMs)));
    const payload = this.assertPayloadSize(JSON.stringify({ keys: boundedKeys }));
    const result = await this.command<unknown>([
      'EVAL',
      SET_GOOGLE_JWKS_SCRIPT,
      '1',
      `${KEY_PREFIX}google-jwks`,
      payload,
      String(boundedTtl),
    ]);
    if (!Array.isArray(result) || Number(result[0]) !== 1) {
      throw new McpOAuthStoreUnavailableError();
    }
  }
}

/** Explicit per-instance async in-memory OAuth store for tests and local development only. */
export class InMemoryMcpOAuthStore implements McpOAuthStore {
  readonly mode: McpOAuthStoreMode = 'in-memory';
  private readonly pendingGoogleStates = new Map<string, PendingGoogleStateEntry>();
  private readonly clients = new Map<string, RegisteredOAuthClient>();
  private readonly authCodes = new Map<string, AuthorizationCodeRecord>();
  private readonly refreshTokens = new Map<string, RefreshTokenRecord>();
  private readonly sessions = new Map<string, OAuthSessionRecord>();
  private readonly revokedJtis = new Map<string, number>();
  private readonly revokedFamilies = new Map<string, number>();
  private signingKeys: SigningKeyEntry[] = [];
  private activeKeyIndex = 0;
  private googleJwkCache?: GoogleJwkCacheEntry;

  constructor(nowMs = Date.now()) {
    this.signingKeys = [createEs256SigningKey(nowMs)];
  }

  async ping(): Promise<boolean> {
    return true;
  }

  private pruneRetiredKeys(nowMs: number): void {
    const active = this.signingKeys[this.activeKeyIndex] ?? this.signingKeys[0]!;
    const kept = this.signingKeys.filter(
      (entry) => entry.kid === active.kid || entry.expiresAtMs === undefined || entry.expiresAtMs > nowMs,
    );
    this.signingKeys = kept;
    this.activeKeyIndex = Math.max(0, kept.findIndex((k) => k.kid === active.kid));
  }

  async getSigningKeyRing(nowMs = Date.now()): Promise<SigningKeyRingSnapshot> {
    return this.ensureSigningKeyRing(nowMs);
  }

  async ensureSigningKeyRing(nowMs = Date.now()): Promise<SigningKeyRingSnapshot> {
    if (this.signingKeys.length === 0) {
      this.signingKeys = [createEs256SigningKey(nowMs)];
      this.activeKeyIndex = 0;
    }
    this.pruneRetiredKeys(nowMs);
    const active = this.signingKeys[this.activeKeyIndex] ?? this.signingKeys[0]!;
    return {
      activeKid: active.kid,
      keys: this.signingKeys.map((k) => ({ ...k })),
      serverNowMs: nowMs,
    };
  }

  async rotateSigningKeyRing(
    graceWindowMs: number,
    nowMs = Date.now(),
  ): Promise<
    | { ok: true; activeKid: string; retainedKids: string[]; keys: SigningKeyEntry[]; serverNowMs: number }
    | { ok: false; error: string }
  > {
    this.pruneRetiredKeys(nowMs);
    if (this.signingKeys.length >= MAX_RETAINED_SIGNING_KEYS) {
      return {
        ok: false,
        error: 'Signing-key rotation is temporarily unavailable: retained key limit reached.',
      };
    }
    const current = this.signingKeys[this.activeKeyIndex] ?? this.signingKeys[0]!;
    current.retiredAtMs = nowMs;
    current.expiresAtMs = graceWindowMs > 0 ? nowMs + graceWindowMs : nowMs;
    const next = createEs256SigningKey(nowMs);
    this.signingKeys.push(next);
    this.activeKeyIndex = this.signingKeys.length - 1;
    this.pruneRetiredKeys(nowMs);
    return {
      ok: true,
      activeKid: next.kid,
      retainedKids: this.signingKeys.map((k) => k.kid),
      keys: this.signingKeys.map((k) => ({ ...k })),
      serverNowMs: nowMs,
    };
  }

  async registerClient(client: RegisteredOAuthClient, nowMs = Date.now()): Promise<{ createdAtMs: number; rotatedAtMs: number }> {
    while (this.clients.size >= MAX_REGISTERED_CLIENTS) {
      const oldest = this.clients.keys().next();
      if (oldest.done) break;
      this.clients.delete(oldest.value);
    }
    const stored: RegisteredOAuthClient = {
      ...client,
      redirectUris: [...client.redirectUris],
      createdAtMs: nowMs,
      rotatedAtMs: nowMs,
    };
    this.clients.set(client.clientId, stored);
    return { createdAtMs: nowMs, rotatedAtMs: nowMs };
  }

  async getClient(clientId: string, nowMs = Date.now()): Promise<{ client: RegisteredOAuthClient; serverNowMs: number } | null> {
    const c = this.clients.get(clientId);
    return c ? { client: { ...c, redirectUris: [...c.redirectUris] }, serverNowMs: nowMs } : null;
  }

  async rotateClientCredentials(params: {
    clientId: string;
    graceWindowMs: number;
    nextSecretSalt: string;
    nextSecretHash: string;
    nowMs?: number;
  }): Promise<
    | { ok: true; rotatedAtMs: number }
    | { ok: false; error: 'client_not_found' | 'public_client_has_no_secret' }
  > {
    const client = this.clients.get(params.clientId);
    if (!client) return { ok: false, error: 'client_not_found' };
    if (client.isPublic) return { ok: false, error: 'public_client_has_no_secret' };

    const nowMs = params.nowMs ?? Date.now();
    const graceMs = Math.max(0, Math.min(3_600_000, params.graceWindowMs));
    if (graceMs > 0 && client.secretHash && client.secretSalt) {
      client.previousSecretHash = `${client.secretSalt}:${client.secretHash}`;
      client.previousSecretExpiresAtMs = nowMs + graceMs;
    } else {
      client.previousSecretHash = undefined;
      client.previousSecretExpiresAtMs = undefined;
    }
    client.secretSalt = params.nextSecretSalt;
    client.secretHash = params.nextSecretHash;
    client.rotatedAtMs = nowMs;
    return { ok: true, rotatedAtMs: nowMs };
  }

  async putPendingGoogleState(state: string, entry: PendingGoogleStateEntry, ttlMs: number, nowMs = Date.now()): Promise<void> {
    pruneMapByTtlAndCap(this.pendingGoogleStates, MAX_PENDING_GOOGLE_STATES, nowMs);
    this.pendingGoogleStates.set(sha256Hex(state), { ...entry, expiresAtMs: nowMs + ttlMs });
  }

  async consumePendingGoogleState(state: string, nonceHash: string, nowMs = Date.now()): Promise<PendingGoogleStateEntry | null> {
    const key = sha256Hex(state);
    const entry = this.pendingGoogleStates.get(key);
    if (!entry) return null;
    if (entry.expiresAtMs <= nowMs) {
      this.pendingGoogleStates.delete(key);
      return null;
    }
    if (!constantTimeEqualUtf8(entry.nonceHash, nonceHash)) return null;
    this.pendingGoogleStates.delete(key);
    return entry;
  }

  async putAuthCode(
    input: {
      codeHash: string;
      clientId: string;
      redirectUriHash: string;
      codeChallenge: string;
      scope: string;
      subject: string;
      email: string;
      name: string;
      nonce?: string;
      resource: string;
      tokenFamilyId: string;
      ttlMs: number;
    },
    nowMs = Date.now(),
  ): Promise<{ expiresAtMs: number }> {
    pruneMapByTtlAndCap(this.authCodes, MAX_AUTH_CODES, nowMs);
    const expiresAtMs = nowMs + input.ttlMs;
    this.authCodes.set(input.codeHash, {
      codeHash: input.codeHash,
      clientId: input.clientId,
      redirectUriHash: input.redirectUriHash,
      codeChallenge: input.codeChallenge,
      scope: input.scope,
      subject: input.subject,
      email: input.email,
      name: input.name,
      nonce: input.nonce,
      resource: input.resource,
      tokenFamilyId: input.tokenFamilyId,
      expiresAtMs,
      consumed: false,
    });
    return { expiresAtMs };
  }

  async exchangeAuthCode(
    input: {
      codeHash: string;
      clientId: string;
      redirectUriHash: string;
      verifierDigest: string;
      newRefreshHash: string;
      refreshTtlMs: number;
    },
    nowMs = Date.now(),
  ): Promise<ExchangeAuthCodeResult> {
    const record = this.authCodes.get(input.codeHash);
    if (!record) return { ok: false, reason: 'not_found' };
    if (record.consumed) {
      await this.revokeTokenFamily(record.tokenFamilyId, input.refreshTtlMs, nowMs);
      this.authCodes.delete(input.codeHash);
      return { ok: false, reason: 'replayed', tokenFamilyId: record.tokenFamilyId };
    }
    if (this.isFamilyRevokedSync(record.tokenFamilyId, nowMs)) {
      this.authCodes.delete(input.codeHash);
      return { ok: false, reason: 'family_revoked', tokenFamilyId: record.tokenFamilyId };
    }
    if (record.expiresAtMs <= nowMs) {
      this.authCodes.delete(input.codeHash);
      return { ok: false, reason: 'expired' };
    }
    if (record.clientId !== input.clientId || record.redirectUriHash !== input.redirectUriHash) {
      return { ok: false, reason: 'client_or_redirect_mismatch' };
    }
    if (!constantTimeEqualUtf8(input.verifierDigest, record.codeChallenge)) {
      return { ok: false, reason: 'pkce_mismatch' };
    }

    record.consumed = true;
    pruneMapByTtlAndCap(this.refreshTokens, MAX_REFRESH_TOKENS, nowMs);
    this.refreshTokens.set(input.newRefreshHash, {
      tokenHash: input.newRefreshHash,
      clientId: record.clientId,
      tokenFamilyId: record.tokenFamilyId,
      scope: record.scope,
      subject: record.subject,
      email: record.email,
      name: record.name,
      nonce: record.nonce,
      resource: record.resource,
      expiresAtMs: nowMs + input.refreshTtlMs,
      consumed: false,
    });
    return {
      ok: true,
      clientId: record.clientId,
      subject: record.subject,
      email: record.email,
      name: record.name,
      nonce: record.nonce,
      scope: record.scope,
      resource: record.resource,
      tokenFamilyId: record.tokenFamilyId,
      serverNowMs: nowMs,
    };
  }

  async consumeAndRotateRefreshToken(
    input: {
      tokenHash: string;
      clientId: string;
      requestedScope?: string;
      newRefreshHash: string;
      refreshTtlMs: number;
    },
    nowMs = Date.now(),
  ): Promise<RotateRefreshTokenResult> {
    const record = this.refreshTokens.get(input.tokenHash);
    if (!record) return { ok: false, reason: 'not_found' };
    if (record.consumed || this.isFamilyRevokedSync(record.tokenFamilyId, nowMs)) {
      await this.revokeTokenFamily(record.tokenFamilyId, input.refreshTtlMs, nowMs);
      this.refreshTokens.delete(input.tokenHash);
      return { ok: false, reason: 'replayed_or_revoked', tokenFamilyId: record.tokenFamilyId };
    }
    if (record.expiresAtMs <= nowMs) {
      this.refreshTokens.delete(input.tokenHash);
      return { ok: false, reason: 'expired' };
    }
    if (record.clientId !== input.clientId) {
      return { ok: false, reason: 'client_mismatch' };
    }
    const effectiveScope = normalizeScopeSubset(input.requestedScope, record.scope);
    if (!effectiveScope) return { ok: false, reason: 'invalid_scope' };

    record.consumed = true;
    pruneMapByTtlAndCap(this.refreshTokens, MAX_REFRESH_TOKENS, nowMs);
    this.refreshTokens.set(input.newRefreshHash, {
      tokenHash: input.newRefreshHash,
      clientId: record.clientId,
      tokenFamilyId: record.tokenFamilyId,
      scope: effectiveScope,
      subject: record.subject,
      email: record.email,
      name: record.name,
      nonce: record.nonce,
      resource: record.resource,
      expiresAtMs: nowMs + input.refreshTtlMs,
      consumed: false,
    });
    return {
      ok: true,
      clientId: record.clientId,
      subject: record.subject,
      email: record.email,
      name: record.name,
      nonce: record.nonce,
      scope: effectiveScope,
      resource: record.resource,
      tokenFamilyId: record.tokenFamilyId,
      serverNowMs: nowMs,
    };
  }

  async getRefreshTokenMetadata(tokenHash: string, nowMs = Date.now()): Promise<RefreshTokenMetadata | null> {
    const rec = this.refreshTokens.get(tokenHash);
    if (!rec || rec.consumed || rec.expiresAtMs <= nowMs || this.isFamilyRevokedSync(rec.tokenFamilyId, nowMs)) {
      return null;
    }
    return {
      clientId: rec.clientId,
      tokenFamilyId: rec.tokenFamilyId,
      scope: rec.scope,
      subject: rec.subject,
      email: rec.email,
      expiresAtMs: rec.expiresAtMs,
    };
  }

  async revokeRefreshTokenByHash(tokenHash: string, revokeTtlMs: number, nowMs = Date.now()): Promise<boolean> {
    const rec = this.refreshTokens.get(tokenHash);
    if (!rec) return false;
    await this.revokeTokenFamily(rec.tokenFamilyId, revokeTtlMs, nowMs);
    return true;
  }

  async createSession(sessionId: string, user: OAuthUserIdentity, ttlMs: number, nowMs = Date.now()): Promise<OAuthSessionRecord> {
    pruneMapByTtlAndCap(this.sessions, MAX_OAUTH_SESSIONS, nowMs);
    const record: OAuthSessionRecord = {
      sessionId,
      user,
      createdAtMs: nowMs,
      expiresAtMs: nowMs + ttlMs,
      linkedFamilies: [],
    };
    this.sessions.set(sha256Hex(sessionId), record);
    return { ...record, linkedFamilies: [] };
  }

  async getSession(sessionId: string, nowMs = Date.now()): Promise<OAuthSessionRecord | null> {
    if (!sessionId) return null;
    const key = sha256Hex(sessionId);
    const rec = this.sessions.get(key);
    if (!rec) return null;
    if (rec.expiresAtMs <= nowMs) {
      this.sessions.delete(key);
      return null;
    }
    return { ...rec, linkedFamilies: [...rec.linkedFamilies] };
  }

  async linkFamilyToSession(sessionId: string, familyId: string, revokeTtlMs: number, nowMs = Date.now()): Promise<boolean> {
    if (!sessionId || !familyId) return false;
    const key = sha256Hex(sessionId);
    const rec = this.sessions.get(key);
    if (!rec || rec.expiresAtMs <= nowMs) {
      if (rec) this.sessions.delete(key);
      await this.revokeTokenFamily(familyId, revokeTtlMs, nowMs);
      return false;
    }
    if (rec.linkedFamilies.length < 32 && !rec.linkedFamilies.includes(familyId)) {
      rec.linkedFamilies.push(familyId);
    }
    return true;
  }

  async deleteSession(sessionId: string, revokeTtlMs: number, nowMs = Date.now()): Promise<void> {
    if (!sessionId) return;
    const key = sha256Hex(sessionId);
    const rec = this.sessions.get(key);
    if (rec) {
      for (const fam of rec.linkedFamilies) {
        await this.revokeTokenFamily(fam, revokeTtlMs, nowMs);
      }
      this.sessions.delete(key);
    }
  }

  async revokeTokenFamily(familyId: string, ttlMs: number, nowMs = Date.now()): Promise<void> {
    pruneExpiryMap(this.revokedFamilies, MAX_REVOKED_JTIS, nowMs);
    this.revokedFamilies.set(sha256Hex(familyId), nowMs + ttlMs);
    for (const [k, rec] of this.refreshTokens.entries()) {
      if (rec.tokenFamilyId === familyId) {
        this.refreshTokens.delete(k);
      }
    }
  }

  async revokeJti(jti: string, ttlMs: number, nowMs = Date.now()): Promise<void> {
    pruneExpiryMap(this.revokedJtis, MAX_REVOKED_JTIS, nowMs);
    this.revokedJtis.set(sha256Hex(jti), nowMs + ttlMs);
  }

  private isFamilyRevokedSync(familyId: string, nowMs: number): boolean {
    const k = sha256Hex(familyId);
    const exp = this.revokedFamilies.get(k);
    if (!exp) return false;
    if (exp <= nowMs) {
      this.revokedFamilies.delete(k);
      return false;
    }
    return true;
  }

  async isRevoked(jti: string, familyId: string, nowMs = Date.now()): Promise<boolean> {
    const jtiKey = sha256Hex(jti);
    const jtiExp = this.revokedJtis.get(jtiKey);
    if (jtiExp !== undefined) {
      if (jtiExp > nowMs) return true;
      this.revokedJtis.delete(jtiKey);
    }
    if (familyId && this.isFamilyRevokedSync(familyId, nowMs)) return true;
    return false;
  }

  async getGoogleJwks(nowMs = Date.now()): Promise<GoogleJwkCacheEntry | null> {
    if (!this.googleJwkCache || this.googleJwkCache.expiresAtMs <= nowMs) {
      this.googleJwkCache = undefined;
      return null;
    }
    return this.googleJwkCache;
  }

  async setGoogleJwks(keys: Array<Record<string, unknown>>, ttlMs: number, nowMs = Date.now()): Promise<void> {
    this.googleJwkCache = {
      keys: keys.slice(0, MAX_GOOGLE_JWKS_KEYS),
      expiresAtMs: nowMs + ttlMs,
    };
  }
}

/** Fail-closed store used when production OAuth persistence is unconfigured. */
export class FailClosedMcpOAuthStore implements McpOAuthStore {
  readonly mode: McpOAuthStoreMode = 'fail-closed';
  private readonly reason: string;

  constructor(reason = 'Durable OAuth storage is not configured for production.') {
    this.reason = reason;
  }

  private fail(): never {
    throw new McpOAuthStoreUnavailableError(this.reason);
  }

  async ping(): Promise<boolean> { return false; }
  async getSigningKeyRing(): Promise<SigningKeyRingSnapshot> { return this.fail(); }
  async ensureSigningKeyRing(): Promise<SigningKeyRingSnapshot> { return this.fail(); }
  async rotateSigningKeyRing(): Promise<{ ok: false; error: string }> { return this.fail(); }
  async registerClient(): Promise<{ createdAtMs: number; rotatedAtMs: number }> { return this.fail(); }
  async getClient(): Promise<{ client: RegisteredOAuthClient; serverNowMs: number } | null> { return this.fail(); }
  async rotateClientCredentials(): Promise<{ ok: false; error: 'client_not_found' }> { return this.fail(); }
  async putPendingGoogleState(): Promise<void> { return this.fail(); }
  async consumePendingGoogleState(): Promise<PendingGoogleStateEntry | null> { return this.fail(); }
  async putAuthCode(): Promise<{ expiresAtMs: number }> { return this.fail(); }
  async exchangeAuthCode(): Promise<ExchangeAuthCodeResult> { return this.fail(); }
  async consumeAndRotateRefreshToken(): Promise<RotateRefreshTokenResult> { return this.fail(); }
  async getRefreshTokenMetadata(): Promise<RefreshTokenMetadata | null> { return this.fail(); }
  async revokeRefreshTokenByHash(): Promise<boolean> { return this.fail(); }
  async createSession(): Promise<OAuthSessionRecord> { return this.fail(); }
  async getSession(): Promise<OAuthSessionRecord | null> { return this.fail(); }
  async linkFamilyToSession(): Promise<boolean> { return this.fail(); }
  async deleteSession(): Promise<void> { return this.fail(); }
  async revokeTokenFamily(): Promise<void> { return this.fail(); }
  async revokeJti(): Promise<void> { return this.fail(); }
  async isRevoked(): Promise<boolean> { return this.fail(); }
  async getGoogleJwks(): Promise<GoogleJwkCacheEntry | null> { return this.fail(); }
  async setGoogleJwks(): Promise<void> { return this.fail(); }
}

function isProductionRuntimeEnv(env: NodeJS.ProcessEnv): boolean {
  return (
    env['NODE_ENV'] === 'production' ||
    env['VERCEL'] === '1' ||
    Boolean(env['K_SERVICE']?.trim())
  );
}

export function createProductionMcpOAuthStore(
  env: NodeJS.ProcessEnv = process.env,
  options: { allowFailClosedInProduction?: boolean; fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): McpOAuthStore {
  const googleId = env['GOOGLE_CLIENT_ID']?.trim() ?? '';
  const googleSecret = env['GOOGLE_CLIENT_SECRET']?.trim() ?? '';
  if (Boolean(googleId) !== Boolean(googleSecret)) {
    throw new Error('Both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be configured together.');
  }

  const url = env['MUNGIL_REDIS_REST_URL']?.trim() ?? '';
  const token = env['MUNGIL_REDIS_REST_TOKEN']?.trim() ?? '';
  const encryptionKey = env['MUNGIL_OAUTH_ENCRYPTION_KEY']?.trim() ?? '';
  const isProd = isProductionRuntimeEnv(env);
  const googleConfigured = Boolean(googleId && googleSecret);

  if (Boolean(url) !== Boolean(token)) {
    throw new Error('Both MUNGIL_REDIS_REST_URL and MUNGIL_REDIS_REST_TOKEN must be configured together.');
  }
  const hasRedis = Boolean(url && token);
  const hasKey = Boolean(encryptionKey);

  if (hasKey && !hasRedis) {
    throw new Error('MUNGIL_OAUTH_ENCRYPTION_KEY requires MUNGIL_REDIS_REST_URL and MUNGIL_REDIS_REST_TOKEN.');
  }
  if (hasRedis && hasKey) {
    return new UpstashMcpOAuthStore({
      url,
      token,
      encryptionKey,
      ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
      ...(options.timeoutMs ? { timeoutMs: options.timeoutMs } : {}),
    });
  }

  if (googleConfigured && isProd) {
    throw new Error(
      'Google OIDC in production requires MUNGIL_REDIS_REST_URL, MUNGIL_REDIS_REST_TOKEN, and MUNGIL_OAUTH_ENCRYPTION_KEY.',
    );
  }
  if (googleConfigured && !isProd && (hasRedis || hasKey)) {
    throw new Error(
      'Partial durable OAuth configuration: Google OIDC with Redis requires MUNGIL_REDIS_REST_URL, MUNGIL_REDIS_REST_TOKEN, and MUNGIL_OAUTH_ENCRYPTION_KEY.',
    );
  }

  if (isProd) {
    if (options.allowFailClosedInProduction) {
      return new FailClosedMcpOAuthStore(
        'Production OAuth storage requires MUNGIL_REDIS_REST_URL, MUNGIL_REDIS_REST_TOKEN, and MUNGIL_OAUTH_ENCRYPTION_KEY.',
      );
    }
    throw new McpOAuthStoreUnavailableError(
      'Production OAuth storage requires MUNGIL_REDIS_REST_URL, MUNGIL_REDIS_REST_TOKEN, and MUNGIL_OAUTH_ENCRYPTION_KEY.',
    );
  }

  return new InMemoryMcpOAuthStore();
}

interface CachedPublicVerificationKey {
  kid: string;
  publicKey: crypto.KeyObject;
  expiresAtMs?: number;
  cachedAtMs: number;
  cachedServerNowMs: number;
}

export class McpOAuthAuthorizationServer {
  private readonly oauthStore: McpOAuthStore;
  private readonly publicKeyCache = new Map<string, CachedPublicVerificationKey>();

  constructor(store?: McpOAuthStore) {
    if (store) {
      this.oauthStore = store;
    } else if (isProductionRuntimeEnv(process.env)) {
      this.oauthStore = new FailClosedMcpOAuthStore(
        'Explicit durable McpOAuthStore is required in production.',
      );
    } else {
      this.oauthStore = new InMemoryMcpOAuthStore();
    }
  }

  getStoreMode(): McpOAuthStoreMode {
    return this.oauthStore.mode;
  }

  async pingStore(): Promise<boolean> {
    return this.oauthStore.ping();
  }

  getProtectedResourceMetadata(issuer: string): Record<string, unknown> {
    const base = issuer.replace(/\/+$/, '');
    return {
      resource: `${base}/api/mcp`,
      authorization_servers: [base],
      scopes_supported: ['openid', 'email', 'profile', 'mcp:tools', 'mcp:resources', 'mcp:prompts'],
      bearer_methods_supported: ['header'],
      resource_name: 'Mungil Engine MCP Server',
      resource_documentation: `${base}/`,
    };
  }

  getAuthorizationServerMetadata(issuer: string): Record<string, unknown> {
    const base = issuer.replace(/\/+$/, '');
    return {
      issuer: base,
      authorization_endpoint: `${base}/oauth/authorize`,
      token_endpoint: `${base}/oauth/token`,
      revocation_endpoint: `${base}/oauth/revoke`,
      introspection_endpoint: `${base}/oauth/introspect`,
      registration_endpoint: `${base}/oauth/register`,
      jwks_uri: `${base}/oauth/jwks`,
      userinfo_endpoint: `${base}/oauth/userinfo`,
      response_types_supported: ['code'],
      response_modes_supported: ['query'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
      scopes_supported: [...MCP_SUPPORTED_SCOPES],
      subject_types_supported: ['public'],
      id_token_signing_alg_values_supported: ['ES256'],
      claims_supported: ['sub', 'email', 'email_verified', 'name', 'picture', 'nonce', 'iss', 'aud', 'exp', 'iat'],
      google_oidc_login_supported: Boolean(
        process.env['GOOGLE_CLIENT_ID']?.trim() && process.env['GOOGLE_CLIENT_SECRET']?.trim(),
      ),
    };
  }

  buildWwwAuthenticateHeader(
    issuer: string,
    options: { error?: string; errorDescription?: string; scope?: string } = {},
  ): string {
    const base = issuer.replace(/\/+$/, '');
    const parts = [
      'Bearer realm="mungil-engine"',
      `resource_metadata="${base}/.well-known/oauth-protected-resource"`,
    ];
    if (options.scope) parts.push(`scope="${options.scope.replace(/"/g, '')}"`);
    if (options.error) parts.push(`error="${options.error.replace(/"/g, '')}"`);
    if (options.errorDescription) {
      parts.push(`error_description="${options.errorDescription.replace(/"/g, '').slice(0, 120)}"`);
    }
    return parts.join(', ');
  }

  private refreshPublicKeyCache(ring: SigningKeyRingSnapshot): void {
    const cachedAtMs = Date.now();
    this.publicKeyCache.clear();
    for (const entry of ring.keys.slice(-MAX_LOCAL_JWK_CACHE_ENTRIES)) {
      this.publicKeyCache.set(entry.kid, {
        kid: entry.kid,
        publicKey: entry.publicKey,
        expiresAtMs: entry.expiresAtMs,
        cachedAtMs,
        cachedServerNowMs: ring.serverNowMs,
      });
    }
  }

  private async resolveVerificationKey(
    kid: string,
    nowMs?: number,
  ): Promise<{ publicKey: crypto.KeyObject; expiresAtMs?: number; cachedServerNowMs: number; fromCache: boolean } | null> {
    const realNow = Date.now();
    const cached = this.publicKeyCache.get(kid);
    if (
      cached &&
      realNow - cached.cachedAtMs < LOCAL_JWK_CACHE_TTL_MS &&
      (cached.expiresAtMs === undefined || (nowMs ?? cached.cachedServerNowMs) < cached.expiresAtMs)
    ) {
      return {
        publicKey: cached.publicKey,
        expiresAtMs: cached.expiresAtMs,
        cachedServerNowMs: cached.cachedServerNowMs,
        fromCache: true,
      };
    }
    const ring = await this.oauthStore.getSigningKeyRing(nowMs);
    this.refreshPublicKeyCache(ring);
    const checkNow = nowMs ?? ring.serverNowMs;
    const entry = ring.keys.find(
      (k) => k.kid === kid && (k.expiresAtMs === undefined || k.expiresAtMs > checkNow),
    );
    if (!entry) return null;
    return {
      publicKey: entry.publicKey,
      expiresAtMs: entry.expiresAtMs,
      cachedServerNowMs: ring.serverNowMs,
      fromCache: false,
    };
  }

  async getActiveSigningKey(nowMs?: number): Promise<SigningKeyEntry> {
    const ring = await this.oauthStore.ensureSigningKeyRing(nowMs);
    this.refreshPublicKeyCache(ring);
    return ring.keys.find((k) => k.kid === ring.activeKid) ?? ring.keys[0]!;
  }

  async getJwks(nowMs?: number): Promise<{ keys: Array<Record<string, unknown>> }> {
    const ring = await this.oauthStore.ensureSigningKeyRing(nowMs);
    this.refreshPublicKeyCache(ring);
    return {
      keys: ring.keys.map((entry) => entry.publicJwk),
    };
  }

  async rotateSigningKeys(
    graceWindowMs = OAUTH_ACCESS_TOKEN_TTL_SEC * 1000,
    nowMs?: number,
  ): Promise<{
    activeKid: string;
    retainedKids: string[];
  }> {
    const result = await this.oauthStore.rotateSigningKeyRing(graceWindowMs, nowMs);
    if (!result.ok) {
      throw new Error(result.error);
    }
    this.refreshPublicKeyCache({
      activeKid: result.activeKid,
      keys: result.keys,
      serverNowMs: result.serverNowMs,
    });
    return {
      activeKid: result.activeKid,
      retainedKids: result.retainedKids,
    };
  }

  async registerClient(
    input: {
      clientName?: unknown;
      redirectUris?: unknown;
      tokenEndpointAuthMethod?: unknown;
      scope?: unknown;
    },
    nowMs?: number,
  ): Promise<
    | {
        ok: true;
        client: {
          client_id: string;
          client_secret?: string;
          client_name: string;
          redirect_uris: string[];
          token_endpoint_auth_method: ClientAuthMethod;
          scope: string;
          client_id_issued_at: number;
        };
      }
    | { ok: false; error: string; errorDescription: string }
  > {
    if (!Array.isArray(input.redirectUris) || input.redirectUris.length === 0 || input.redirectUris.length > 8) {
      return {
        ok: false,
        error: 'invalid_redirect_uri',
        errorDescription: 'redirect_uris must be a non-empty array (1-8 URLs).',
      };
    }
    const redirectUris: string[] = [];
    for (const raw of input.redirectUris) {
      if (typeof raw !== 'string' || !isValidRedirectUri(raw)) {
        return {
          ok: false,
          error: 'invalid_redirect_uri',
          errorDescription: 'Every redirect_uri must use https:// or loopback http:// without wildcards or fragments.',
        };
      }
      redirectUris.push(raw);
    }

    const rawAuthMethod = input.tokenEndpointAuthMethod ?? 'none';
    if (
      rawAuthMethod !== 'none' &&
      rawAuthMethod !== 'client_secret_post' &&
      rawAuthMethod !== 'client_secret_basic'
    ) {
      return {
        ok: false,
        error: 'invalid_client_metadata',
        errorDescription: 'token_endpoint_auth_method must be none, client_secret_post, or client_secret_basic.',
      };
    }

    const scopeNorm = normalizeScopes(input.scope);
    if (!scopeNorm.ok) {
      return {
        ok: false,
        error: 'invalid_scope',
        errorDescription: 'One or more requested scopes are unsupported.',
      };
    }

    const clientName =
      typeof input.clientName === 'string' && input.clientName.trim()
        ? input.clientName.trim().slice(0, 80)
        : 'MCP OAuth Client';

    const clientId = `mcp_cli_${crypto.randomBytes(12).toString('hex')}`;
    const isPublic = rawAuthMethod === 'none';
    let plainSecret: string | undefined;
    let secretSalt: string | undefined;
    let secretHash: string | undefined;
    if (!isPublic) {
      plainSecret = `mungil_sec_${crypto.randomBytes(24).toString('base64url')}`;
      secretSalt = crypto.randomBytes(16).toString('hex');
      secretHash = hashClientSecret(plainSecret, secretSalt);
    }

    const initTs = nowMs ?? Date.now();
    const record: RegisteredOAuthClient = {
      clientId,
      clientName,
      redirectUris,
      tokenEndpointAuthMethod: rawAuthMethod,
      scope: scopeNorm.scope,
      isPublic,
      createdAtMs: initTs,
      rotatedAtMs: initTs,
      secretSalt,
      secretHash,
    };
    const storedMeta = await this.oauthStore.registerClient(record, nowMs);

    return {
      ok: true,
      client: {
        client_id: clientId,
        ...(plainSecret ? { client_secret: plainSecret } : {}),
        client_name: clientName,
        redirect_uris: redirectUris,
        token_endpoint_auth_method: rawAuthMethod,
        scope: scopeNorm.scope,
        client_id_issued_at: Math.floor(storedMeta.createdAtMs / 1000),
      },
    };
  }

  async getClient(clientId: string): Promise<RegisteredOAuthClient | null> {
    const res = await this.oauthStore.getClient(clientId);
    return res ? res.client : null;
  }

  async rotateClientCredentials(
    clientId: string,
    options: { graceWindowMs?: number; nowMs?: number } = {},
  ): Promise<{ ok: true; clientId: string; clientSecret: string; rotatedAtMs: number } | { ok: false; error: string }> {
    const graceWindowMs = Math.max(0, Math.min(3_600_000, options.graceWindowMs ?? 0));
    const nextSecret = `mungil_sec_${crypto.randomBytes(24).toString('base64url')}`;
    const nextSecretSalt = crypto.randomBytes(16).toString('hex');
    const nextSecretHash = hashClientSecret(nextSecret, nextSecretSalt);

    const rotated = await this.oauthStore.rotateClientCredentials({
      clientId,
      graceWindowMs,
      nextSecretSalt,
      nextSecretHash,
      nowMs: options.nowMs,
    });
    if (!rotated.ok) return rotated;
    return { ok: true, clientId, clientSecret: nextSecret, rotatedAtMs: rotated.rotatedAtMs };
  }

  async authenticateClient(
    clientId: string,
    clientSecret: string | undefined,
    nowMs?: number,
  ): Promise<{ ok: true; client: RegisteredOAuthClient } | { ok: false; error: string }> {
    const found = await this.oauthStore.getClient(clientId, nowMs);
    if (!found) return { ok: false, error: 'invalid_client' };
    const { client, serverNowMs } = found;
    const effectiveNowMs = nowMs ?? serverNowMs;
    if (client.isPublic) {
      if (clientSecret !== undefined && clientSecret !== '') {
        return { ok: false, error: 'invalid_client' };
      }
      return { ok: true, client };
    }
    if (!clientSecret || !client.secretSalt || !client.secretHash) {
      return { ok: false, error: 'invalid_client' };
    }
    const candidateHash = hashClientSecret(clientSecret, client.secretSalt);
    if (constantTimeEqualUtf8(candidateHash, client.secretHash)) {
      return { ok: true, client };
    }
    if (
      client.previousSecretHash &&
      client.previousSecretExpiresAtMs &&
      client.previousSecretExpiresAtMs > effectiveNowMs
    ) {
      const [prevSalt, prevHash] = client.previousSecretHash.split(':');
      if (prevSalt && prevHash) {
        const prevCandidate = hashClientSecret(clientSecret, prevSalt);
        if (constantTimeEqualUtf8(prevCandidate, prevHash)) {
          return { ok: true, client };
        }
      }
    }
    return { ok: false, error: 'invalid_client' };
  }

  async validateAuthorizeRequest(
    params: {
      responseType?: unknown;
      clientId?: unknown;
      redirectUri?: unknown;
      codeChallenge?: unknown;
      codeChallengeMethod?: unknown;
      state?: unknown;
      scope?: unknown;
      nonce?: unknown;
      resource?: unknown;
    },
    expectedIssuer: string,
  ): Promise<
    | { ok: true; auth: PendingMcpAuthorization & { resource: string } }
    | { ok: false; error: string; errorDescription: string }
  > {
    if (params.responseType !== 'code') {
      return { ok: false, error: 'unsupported_response_type', errorDescription: 'Only response_type=code is supported.' };
    }
    if (typeof params.clientId !== 'string' || !params.clientId.trim()) {
      return { ok: false, error: 'invalid_request', errorDescription: 'client_id is required.' };
    }
    const found = await this.oauthStore.getClient(params.clientId.trim());
    if (!found) {
      return { ok: false, error: 'invalid_client', errorDescription: 'Unknown OAuth client_id.' };
    }
    const { client } = found;
    if (typeof params.redirectUri !== 'string' || !client.redirectUris.includes(params.redirectUri)) {
      return {
        ok: false,
        error: 'invalid_redirect_uri',
        errorDescription: 'redirect_uri must match a pre-registered URI verbatim.',
      };
    }
    if (typeof params.state !== 'string' || params.state.trim().length < 8 || params.state.length > 256) {
      return { ok: false, error: 'invalid_request', errorDescription: 'CSRF state parameter (8-256 chars) is required.' };
    }
    if (!isValidPkceCodeChallenge(params.codeChallenge, params.codeChallengeMethod)) {
      return {
        ok: false,
        error: 'invalid_request',
        errorDescription: 'PKCE S256 code_challenge and code_challenge_method=S256 are required by OAuth 2.1.',
      };
    }
    const scopeNorm = normalizeScopes(params.scope, client.scope);
    if (!scopeNorm.ok) {
      return { ok: false, error: 'invalid_scope', errorDescription: 'Unsupported scope.' };
    }
    let issuer = expectedIssuer;
    while (issuer.endsWith('/')) issuer = issuer.slice(0, -1);
    const expectedResource = `${issuer}/api/mcp`;
    let resource = expectedResource;
    if (params.resource !== undefined && params.resource !== '') {
      if (typeof params.resource !== 'string' || params.resource.length > expectedResource.length + 8) {
        return {
          ok: false,
          error: 'invalid_target',
          errorDescription: 'RFC 8707 resource parameter does not match this MCP resource.',
        };
      }
      let normalizedResource = params.resource;
      while (normalizedResource.length > expectedResource.length && normalizedResource.endsWith('/')) {
        normalizedResource = normalizedResource.slice(0, -1);
      }
      if (normalizedResource !== expectedResource) {
        return {
          ok: false,
          error: 'invalid_target',
          errorDescription: 'RFC 8707 resource parameter does not match this MCP resource.',
        };
      }
      resource = expectedResource;
    }
    let nonce: string | undefined;
    if (params.nonce !== undefined && params.nonce !== '') {
      if (typeof params.nonce !== 'string' || params.nonce.length < 8 || params.nonce.length > 256) {
        return { ok: false, error: 'invalid_request', errorDescription: 'Invalid OIDC nonce parameter.' };
      }
      nonce = params.nonce;
    }

    return {
      ok: true,
      auth: {
        clientId: client.clientId,
        redirectUri: params.redirectUri,
        codeChallenge: params.codeChallenge,
        codeChallengeMethod: 'S256',
        scope: scopeNorm.scope,
        state: params.state,
        nonce,
        resource,
      },
    };
  }

  async issueAuthorizationCode(
    auth: PendingMcpAuthorization & { resource?: string },
    user: OAuthUserIdentity,
    issuer: string,
    nowMsOrOptions?: number | { nowMs?: number; sessionId?: string },
  ): Promise<string> {
    const opts = typeof nowMsOrOptions === 'number' ? { nowMs: nowMsOrOptions } : (nowMsOrOptions ?? {});
    const rawCode = `mgac_${crypto.randomBytes(32).toString('base64url')}`;
    const codeHash = sha256Hex(rawCode);
    const tokenFamilyId = `fam_${crypto.randomBytes(16).toString('hex')}`;
    await this.oauthStore.putAuthCode(
      {
        codeHash,
        clientId: auth.clientId,
        redirectUriHash: sha256Hex(auth.redirectUri),
        codeChallenge: auth.codeChallenge,
        scope: auth.scope,
        subject: user.sub,
        email: user.email,
        name: user.name,
        nonce: auth.nonce,
        resource: auth.resource || `${issuer.replace(/\/+$/, '')}/api/mcp`,
        tokenFamilyId,
        ttlMs: OAUTH_CODE_TTL_MS,
      },
      opts.nowMs,
    );
    if (opts.sessionId) {
      await this.oauthStore.linkFamilyToSession(
        opts.sessionId,
        tokenFamilyId,
        OAUTH_REFRESH_TOKEN_TTL_MS,
        opts.nowMs,
      );
    }
    return rawCode;
  }

  private signTokenPair(params: {
    signingKey: SigningKeyEntry;
    issuer: string;
    clientId: string;
    subject: string;
    email: string;
    name: string;
    scope: string;
    resource: string;
    tokenFamilyId: string;
    refreshToken: string;
    nonce?: string;
    nowMs: number;
  }): {
    access_token: string;
    token_type: 'Bearer';
    expires_in: number;
    refresh_token: string;
    scope: string;
    id_token?: string;
  } {
    const iatSec = Math.floor(params.nowMs / 1000);
    const expSec = iatSec + OAUTH_ACCESS_TOKEN_TTL_SEC;
    const jti = `jti_${crypto.randomBytes(16).toString('hex')}`;
    const issuerBase = params.issuer.replace(/\/+$/, '');

    const accessToken = signEs256Jwt(
      {
        iss: issuerBase,
        sub: params.subject,
        aud: params.resource,
        client_id: params.clientId,
        scope: params.scope,
        email: params.email,
        name: params.name,
        jti,
        fam: params.tokenFamilyId,
        ...(params.nonce ? { nonce: params.nonce } : {}),
        iat: iatSec,
        exp: expSec,
      },
      params.signingKey,
      'at+jwt',
    );

    const scopes = params.scope.split(/\s+/).filter(Boolean);
    let idToken: string | undefined;
    if (scopes.includes('openid')) {
      idToken = signEs256Jwt(
        {
          iss: issuerBase,
          sub: params.subject,
          aud: params.clientId,
          email: params.email,
          email_verified: true,
          name: params.name,
          ...(params.nonce ? { nonce: params.nonce } : {}),
          iat: iatSec,
          exp: expSec,
        },
        params.signingKey,
        'JWT',
      );
    }

    return {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: OAUTH_ACCESS_TOKEN_TTL_SEC,
      refresh_token: params.refreshToken,
      scope: params.scope,
      ...(idToken ? { id_token: idToken } : {}),
    };
  }

  async exchangeAuthorizationCode(params: {
    code: string;
    clientId: string;
    clientSecret?: string;
    redirectUri: string;
    codeVerifier: string;
    issuer: string;
    nowMs?: number;
  }): Promise<
    | { ok: true; tokens: ReturnType<McpOAuthAuthorizationServer['signTokenPair']> }
    | { ok: false; error: string; errorDescription: string; status: 400 | 401 }
  > {
    const clientAuth = await this.authenticateClient(params.clientId, params.clientSecret, params.nowMs);
    if (!clientAuth.ok) {
      return { ok: false, status: 401, error: 'invalid_client', errorDescription: 'Client authentication failed.' };
    }

    // Ensure durable signing key ring is initialized/readable BEFORE consuming a single-use code.
    const signingKey = await this.getActiveSigningKey(params.nowMs);

    const codeHash = sha256Hex(params.code);
    const verifierDigest = isValidPkceCodeVerifier(params.codeVerifier)
      ? sha256Base64Url(params.codeVerifier)
      : '__invalid_pkce_verifier__';
    const rawRefreshToken = `mgrt_${crypto.randomBytes(32).toString('base64url')}`;
    const newRefreshHash = sha256Hex(rawRefreshToken);

    const exchanged = await this.oauthStore.exchangeAuthCode(
      {
        codeHash,
        clientId: clientAuth.client.clientId,
        redirectUriHash: sha256Hex(params.redirectUri),
        verifierDigest,
        newRefreshHash,
        refreshTtlMs: OAUTH_REFRESH_TOKEN_TTL_MS,
      },
      params.nowMs,
    );

    if (!exchanged.ok) {
      if (exchanged.reason === 'replayed') {
        return {
          ok: false,
          status: 400,
          error: 'invalid_grant',
          errorDescription: 'Authorization code replay detected; associated tokens revoked.',
        };
      }
      if (exchanged.reason === 'family_revoked') {
        return {
          ok: false,
          status: 400,
          error: 'invalid_grant',
          errorDescription: 'Token family has been revoked.',
        };
      }
      if (exchanged.reason === 'expired') {
        return { ok: false, status: 400, error: 'invalid_grant', errorDescription: 'Authorization code expired.' };
      }
      if (exchanged.reason === 'client_or_redirect_mismatch') {
        return {
          ok: false,
          status: 400,
          error: 'invalid_grant',
          errorDescription: 'Authorization code client or redirect_uri mismatch.',
        };
      }
      if (exchanged.reason === 'pkce_mismatch') {
        return { ok: false, status: 400, error: 'invalid_grant', errorDescription: 'PKCE code_verifier mismatch.' };
      }
      return { ok: false, status: 400, error: 'invalid_grant', errorDescription: 'Authorization code is invalid.' };
    }

    const tokens = this.signTokenPair({
      signingKey,
      issuer: params.issuer,
      clientId: exchanged.clientId,
      subject: exchanged.subject,
      email: exchanged.email,
      name: exchanged.name,
      scope: exchanged.scope,
      resource: exchanged.resource,
      tokenFamilyId: exchanged.tokenFamilyId,
      refreshToken: rawRefreshToken,
      nonce: exchanged.nonce,
      nowMs: params.nowMs ?? exchanged.serverNowMs,
    });
    return { ok: true, tokens };
  }

  async refreshAccessToken(params: {
    refreshToken: string;
    clientId: string;
    clientSecret?: string;
    scope?: string;
    issuer: string;
    nowMs?: number;
  }): Promise<
    | { ok: true; tokens: ReturnType<McpOAuthAuthorizationServer['signTokenPair']> }
    | { ok: false; error: string; errorDescription: string; status: 400 | 401 }
  > {
    const clientAuth = await this.authenticateClient(params.clientId, params.clientSecret, params.nowMs);
    if (!clientAuth.ok) {
      return { ok: false, status: 401, error: 'invalid_client', errorDescription: 'Client authentication failed.' };
    }

    const signingKey = await this.getActiveSigningKey(params.nowMs);

    const tokenHash = sha256Hex(params.refreshToken);
    const rawRefreshToken = `mgrt_${crypto.randomBytes(32).toString('base64url')}`;
    const newRefreshHash = sha256Hex(rawRefreshToken);

    const rotated = await this.oauthStore.consumeAndRotateRefreshToken(
      {
        tokenHash,
        clientId: clientAuth.client.clientId,
        requestedScope: params.scope,
        newRefreshHash,
        refreshTtlMs: OAUTH_REFRESH_TOKEN_TTL_MS,
      },
      params.nowMs,
    );

    if (!rotated.ok) {
      if (rotated.reason === 'replayed_or_revoked') {
        return {
          ok: false,
          status: 400,
          error: 'invalid_grant',
          errorDescription: 'Refresh token reuse or revocation detected; family invalidated.',
        };
      }
      if (rotated.reason === 'client_mismatch') {
        return { ok: false, status: 400, error: 'invalid_grant', errorDescription: 'Refresh token client mismatch.' };
      }
      if (rotated.reason === 'expired') {
        return { ok: false, status: 400, error: 'invalid_grant', errorDescription: 'Refresh token expired.' };
      }
      if (rotated.reason === 'invalid_scope') {
        return {
          ok: false,
          status: 400,
          error: 'invalid_scope',
          errorDescription: 'Requested scope exceeds originally granted scope.',
        };
      }
      return { ok: false, status: 400, error: 'invalid_grant', errorDescription: 'Refresh token is invalid.' };
    }

    const tokens = this.signTokenPair({
      signingKey,
      issuer: params.issuer,
      clientId: rotated.clientId,
      subject: rotated.subject,
      email: rotated.email,
      name: rotated.name,
      scope: rotated.scope,
      resource: rotated.resource,
      tokenFamilyId: rotated.tokenFamilyId,
      refreshToken: rawRefreshToken,
      nonce: rotated.nonce,
      nowMs: params.nowMs ?? rotated.serverNowMs,
    });
    return { ok: true, tokens };
  }

  async verifyAccessToken(
    token: string,
    options: { expectedIssuer?: string; expectedAudience?: string; requiredScope?: string; nowMs?: number } = {},
  ): Promise<{ ok: true; claims: VerifiedMcpAccessToken } | { ok: false; error: string; status: 401 | 403 }> {
    const decoded = decodeJwtParts(token);
    if (!decoded) return { ok: false, status: 401, error: 'invalid_token' };

    const { header, payload, signingInput, signature } = decoded;
    if (header.alg !== 'ES256' || typeof header.kid !== 'string' || !isSafeId(header.kid)) {
      return { ok: false, status: 401, error: 'invalid_token' };
    }

    const resolvedKey = await this.resolveVerificationKey(header.kid, options.nowMs);
    if (!resolvedKey) return { ok: false, status: 401, error: 'invalid_token' };

    const sigValid = crypto.verify(
      'sha256',
      Buffer.from(signingInput, 'utf8'),
      { key: resolvedKey.publicKey, dsaEncoding: 'ieee-p1363' },
      signature,
    );
    if (!sigValid) return { ok: false, status: 401, error: 'invalid_token' };

    const jti = typeof payload.jti === 'string' ? payload.jti : '';
    const familyId = typeof payload.fam === 'string' ? payload.fam : '';
    if (!jti) return { ok: false, status: 401, error: 'invalid_token' };

    const revStatus = this.oauthStore.checkRevocationWithTime
      ? await this.oauthStore.checkRevocationWithTime(jti, familyId, options.nowMs)
      : {
          revoked: await this.oauthStore.isRevoked(jti, familyId, options.nowMs),
          serverNowMs: options.nowMs ?? resolvedKey.cachedServerNowMs,
        };
    if (revStatus.revoked) {
      return { ok: false, status: 401, error: 'invalid_token' };
    }

    const effectiveNowMs = options.nowMs ?? revStatus.serverNowMs;
    if (
      resolvedKey.fromCache &&
      effectiveNowMs - resolvedKey.cachedServerNowMs >= LOCAL_JWK_CACHE_TTL_MS
    ) {
      const refreshedRing = await this.oauthStore.getSigningKeyRing(options.nowMs);
      this.refreshPublicKeyCache(refreshedRing);
      const checkTime = options.nowMs ?? refreshedRing.serverNowMs;
      const freshEntry = refreshedRing.keys.find(
        (k) => k.kid === header.kid && (k.expiresAtMs === undefined || k.expiresAtMs > checkTime),
      );
      if (!freshEntry) return { ok: false, status: 401, error: 'invalid_token' };
    } else if (resolvedKey.expiresAtMs !== undefined && resolvedKey.expiresAtMs <= effectiveNowMs) {
      return { ok: false, status: 401, error: 'invalid_token' };
    }

    const nowSec = Math.floor(effectiveNowMs / 1000);
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
      return { ok: false, status: 401, error: 'invalid_token' };
    }
    if (typeof payload.nbf === 'number' && payload.nbf > nowSec + 30) {
      return { ok: false, status: 401, error: 'invalid_token' };
    }
    if (typeof payload.iss !== 'string' || typeof payload.aud !== 'string' || typeof payload.sub !== 'string') {
      return { ok: false, status: 401, error: 'invalid_token' };
    }
    if (options.expectedIssuer && payload.iss !== options.expectedIssuer.replace(/\/+$/, '')) {
      return { ok: false, status: 401, error: 'invalid_token' };
    }
    if (options.expectedAudience && payload.aud !== options.expectedAudience) {
      return { ok: false, status: 401, error: 'invalid_token' };
    }

    const scopeStr = typeof payload.scope === 'string' ? payload.scope : '';
    const scopes = scopeStr.split(/\s+/).filter(Boolean);
    if (options.requiredScope && !scopes.includes(options.requiredScope)) {
      return { ok: false, status: 403, error: 'insufficient_scope' };
    }

    return {
      ok: true,
      claims: {
        active: true,
        sub: payload.sub,
        email: typeof payload.email === 'string' ? payload.email : '',
        name: typeof payload.name === 'string' ? payload.name : '',
        clientId: typeof payload.client_id === 'string' ? payload.client_id : '',
        scope: scopeStr,
        scopes,
        iss: payload.iss,
        aud: payload.aud,
        jti,
        kid: header.kid,
        familyId,
        nonce: typeof payload.nonce === 'string' ? payload.nonce : undefined,
        iat: typeof payload.iat === 'number' ? payload.iat : nowSec,
        exp: payload.exp,
      },
    };
  }

  async revokeTokenFamily(familyId: string, nowMs?: number): Promise<void> {
    await this.oauthStore.revokeTokenFamily(familyId, OAUTH_REFRESH_TOKEN_TTL_MS, nowMs);
  }

  async revokeToken(token: string, nowMs?: number): Promise<boolean> {
    const hash = sha256Hex(token);
    if (await this.oauthStore.revokeRefreshTokenByHash(hash, OAUTH_REFRESH_TOKEN_TTL_MS, nowMs)) {
      return true;
    }
    const verified = await this.verifyAccessToken(token, { nowMs });
    if (verified.ok) {
      const refNow = nowMs ?? Date.now();
      const remainingMs = Math.max(1_000, verified.claims.exp * 1000 - refNow);
      await this.oauthStore.revokeJti(verified.claims.jti, remainingMs, nowMs);
      return true;
    }
    return false;
  }

  async introspectToken(token: string, issuer?: string, nowMs?: number): Promise<Record<string, unknown>> {
    const verified = await this.verifyAccessToken(token, { expectedIssuer: issuer, nowMs });
    if (verified.ok) {
      return {
        active: true,
        scope: verified.claims.scope,
        client_id: verified.claims.clientId,
        sub: verified.claims.sub,
        email: verified.claims.email,
        token_type: 'Bearer',
        exp: verified.claims.exp,
        iat: verified.claims.iat,
        aud: verified.claims.aud,
        iss: verified.claims.iss,
        jti: verified.claims.jti,
      };
    }
    const refresh = await this.oauthStore.getRefreshTokenMetadata(sha256Hex(token), nowMs);
    if (refresh) {
      return {
        active: true,
        scope: refresh.scope,
        client_id: refresh.clientId,
        sub: refresh.subject,
        email: refresh.email,
        token_type: 'refresh_token',
        exp: Math.floor(refresh.expiresAtMs / 1000),
      };
    }
    return { active: false };
  }

  // --- Google OpenID Connect Login Provider ---

  isGoogleOidcConfigured(): boolean {
    return Boolean(process.env['GOOGLE_CLIENT_ID']?.trim() && process.env['GOOGLE_CLIENT_SECRET']?.trim());
  }

  async createGoogleOidcAuthRequest(options: {
    fallbackPort?: number;
    pendingMcpAuth?: PendingMcpAuthorization;
    nowMs?: number;
  } = {}): Promise<
    | {
        ok: true;
        url: string;
        state: string;
        cookieNonce: string;
        oidcNonce: string;
        redirectUri: string;
      }
    | { ok: false; error: string }
  > {
    const clientId = process.env['GOOGLE_CLIENT_ID']?.trim();
    if (!clientId) {
      return { ok: false, error: 'GOOGLE_CLIENT_ID is not configured on the server.' };
    }
    const nowMs = options.nowMs ?? Date.now();
    const state = crypto.randomBytes(32).toString('hex');
    const cookieNonce = crypto.randomBytes(32).toString('hex');
    const oidcNonce = crypto.randomBytes(24).toString('base64url');
    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = sha256Base64Url(codeVerifier);
    const redirectUri = getGoogleOidcRedirectUri(options.fallbackPort);

    const pendingState: PendingGoogleStateEntry = {
      nonceHash: sha256Hex(cookieNonce),
      oidcNonce,
      codeVerifier,
      expiresAtMs: nowMs + OAUTH_STATE_TTL_MS,
      pendingMcpAuth: options.pendingMcpAuth,
    };
    await this.oauthStore.putPendingGoogleState(state, pendingState, OAUTH_STATE_TTL_MS, nowMs);

    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', 'openid email profile');
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('nonce', oidcNonce);
    authUrl.searchParams.set('code_challenge', codeChallenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');
    authUrl.searchParams.set('prompt', 'select_account');

    return {
      ok: true,
      url: authUrl.toString(),
      state,
      cookieNonce,
      oidcNonce,
      redirectUri,
    };
  }

  async consumePendingGoogleState(
    incomingState: string | undefined,
    cookieNonce: string | undefined,
    nowMs?: number,
  ): Promise<PendingGoogleStateEntry | null> {
    if (!incomingState || !cookieNonce || !/^[a-f0-9]{64}$/i.test(incomingState)) return null;
    return this.oauthStore.consumePendingGoogleState(incomingState, sha256Hex(cookieNonce), nowMs);
  }

  private async fetchGoogleJwks(
    fetchImpl: typeof fetch,
    jwksOverride?: Array<Record<string, unknown>>,
    nowMs?: number,
  ): Promise<Array<Record<string, unknown>>> {
    if (jwksOverride) return jwksOverride;
    const cached = await this.oauthStore.getGoogleJwks(nowMs);
    if (cached && cached.keys.length > 0) {
      return cached.keys;
    }
    const resp = await fetchImpl('https://www.googleapis.com/oauth2/v3/certs', {
      signal: AbortSignal.timeout(5_000),
    });
    if (!resp.ok) throw new Error(`Google JWKS HTTP ${resp.status}`);
    const bodyText = await readBoundedResponseText(resp, 64 * 1024, {
      checkContentLength: true,
      emptyIfNoBody: false,
      onExceedError: () => new Error('Google JWKS payload exceeded 64 KiB.'),
    });
    const body = JSON.parse(bodyText ?? '{}') as { keys?: unknown };
    if (!Array.isArray(body.keys)) throw new Error('Invalid Google JWKS payload');
    const keys = body.keys
      .filter((k): k is Record<string, unknown> => Boolean(k) && typeof k === 'object')
      .slice(0, MAX_GOOGLE_JWKS_KEYS);
    let ttlMs = 300_000;
    const cc = resp.headers.get('cache-control');
    const maxAgeMatch = cc?.match(/max-age=(\d+)/i);
    if (maxAgeMatch?.[1]) {
      ttlMs = Math.max(30_000, Math.min(3_600_000, Number(maxAgeMatch[1]) * 1000));
    }
    await this.oauthStore.setGoogleJwks(keys, ttlMs, nowMs);
    return keys;
  }

  async verifyGoogleIdToken(
    idToken: string,
    expectedNonce: string,
    options: {
      clientId?: string;
      fetchImpl?: typeof fetch;
      jwksOverride?: Array<Record<string, unknown>>;
      nowMs?: number;
    } = {},
  ): Promise<{ ok: true; user: OAuthUserIdentity } | { ok: false; error: string }> {
    const clientId = options.clientId ?? process.env['GOOGLE_CLIENT_ID']?.trim();
    if (!clientId) return { ok: false, error: 'GOOGLE_CLIENT_ID_NOT_CONFIGURED' };

    const decoded = decodeJwtParts(idToken);
    if (!decoded) return { ok: false, error: 'MALFORMED_GOOGLE_ID_TOKEN' };

    const { header, payload, signingInput, signature } = decoded;
    const alg = header.alg;
    const kid = header.kid;
    if ((alg !== 'RS256' && alg !== 'ES256') || typeof kid !== 'string' || !kid) {
      return { ok: false, error: 'UNSUPPORTED_GOOGLE_ID_TOKEN_ALG' };
    }

    const keys = await this.fetchGoogleJwks(options.fetchImpl ?? fetch, options.jwksOverride, options.nowMs);
    const matchingJwk = keys.find((k) => k.kid === kid);
    if (!matchingJwk) return { ok: false, error: 'GOOGLE_SIGNING_KEY_NOT_FOUND' };

    const publicKey = crypto.createPublicKey({ key: matchingJwk as crypto.JsonWebKey, format: 'jwk' });
    const sigOk = crypto.verify(
      'sha256',
      Buffer.from(signingInput, 'utf8'),
      alg === 'ES256' ? { key: publicKey, dsaEncoding: 'ieee-p1363' } : publicKey,
      signature,
    );
    if (!sigOk) return { ok: false, error: 'GOOGLE_ID_TOKEN_SIGNATURE_INVALID' };

    const nowSec = Math.floor((options.nowMs ?? Date.now()) / 1000);
    if (payload.iss !== 'https://accounts.google.com' && payload.iss !== 'accounts.google.com') {
      return { ok: false, error: 'GOOGLE_ID_TOKEN_ISSUER_MISMATCH' };
    }
    if (payload.aud !== clientId) {
      return { ok: false, error: 'GOOGLE_ID_TOKEN_AUDIENCE_MISMATCH' };
    }
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
      return { ok: false, error: 'GOOGLE_ID_TOKEN_EXPIRED' };
    }
    if (
      typeof payload.nonce !== 'string' ||
      !constantTimeEqualUtf8(sha256Hex(payload.nonce), sha256Hex(expectedNonce))
    ) {
      return { ok: false, error: 'GOOGLE_ID_TOKEN_NONCE_MISMATCH' };
    }
    if (typeof payload.sub !== 'string' || !payload.sub) {
      return { ok: false, error: 'GOOGLE_ID_TOKEN_SUBJECT_MISSING' };
    }

    const email = typeof payload.email === 'string' ? payload.email : '';
    const emailVerified = payload.email_verified === true;
    const name = typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : email || payload.sub;
    const picture = typeof payload.picture === 'string' && /^https:\/\//i.test(payload.picture) ? payload.picture : undefined;

    return {
      ok: true,
      user: {
        sub: `google:${payload.sub}`,
        email,
        emailVerified,
        name,
        ...(picture ? { picture } : {}),
        provider: 'google-oidc',
        authenticatedAtMs: options.nowMs ?? Date.now(),
      },
    };
  }

  async completeGoogleCallback(params: {
    code?: string;
    state?: string;
    cookieNonce?: string;
    fallbackPort?: number;
    fetchImpl?: typeof fetch;
    jwksOverride?: Array<Record<string, unknown>>;
    nowMs?: number;
  }): Promise<
    | {
        ok: true;
        sessionId: string;
        user: OAuthUserIdentity;
        pendingMcpAuth?: PendingMcpAuthorization;
      }
    | { ok: false; error: string }
  > {
    const pending = await this.consumePendingGoogleState(params.state, params.cookieNonce, params.nowMs);
    if (!pending) return { ok: false, error: 'Invalid or expired OAuth CSRF state or browser nonce.' };
    if (!params.code || !params.code.trim()) return { ok: false, error: 'Authorization code is missing.' };

    const clientId = process.env['GOOGLE_CLIENT_ID']?.trim();
    const clientSecret = process.env['GOOGLE_CLIENT_SECRET']?.trim();
    if (!clientId || !clientSecret) {
      return { ok: false, error: 'Google OpenID Connect credentials are not configured on the server.' };
    }

    const fetchFn = params.fetchImpl ?? fetch;
    const redirectUri = getGoogleOidcRedirectUri(params.fallbackPort);
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code: params.code.trim(),
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      code_verifier: pending.codeVerifier,
    });

    const tokenResp = await fetchFn('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: body.toString(),
      signal: AbortSignal.timeout(8_000),
    });

    const tokenJson = (await tokenResp.json().catch(() => null)) as {
      id_token?: unknown;
      error?: unknown;
      error_description?: unknown;
    } | null;

    if (!tokenResp.ok || !tokenJson || typeof tokenJson.id_token !== 'string') {
      return { ok: false, error: 'Google token exchange did not return a valid OpenID id_token.' };
    }

    const verified = await this.verifyGoogleIdToken(tokenJson.id_token, pending.oidcNonce, {
      clientId,
      fetchImpl: fetchFn,
      jwksOverride: params.jwksOverride,
      nowMs: params.nowMs,
    });
    if (!verified.ok) {
      return { ok: false, error: `OpenID Connect token validation failed (${verified.error}).` };
    }

    const session = await this.createSession(verified.user, params.nowMs);
    return {
      ok: true,
      sessionId: session.sessionId,
      user: verified.user,
      pendingMcpAuth: pending.pendingMcpAuth,
    };
  }

  async createSession(user: OAuthUserIdentity, nowMs?: number): Promise<OAuthSessionRecord> {
    const sessionId = `mgs_${crypto.randomBytes(32).toString('base64url')}`;
    return this.oauthStore.createSession(sessionId, user, OAUTH_SESSION_TTL_MS, nowMs);
  }

  async getSession(sessionId: string | undefined, nowMs?: number): Promise<OAuthSessionRecord | null> {
    if (!sessionId) return null;
    return this.oauthStore.getSession(sessionId, nowMs);
  }

  async linkFamilyToSession(sessionId: string | undefined, familyId: string, nowMs?: number): Promise<void> {
    if (!sessionId || !familyId) return;
    await this.oauthStore.linkFamilyToSession(sessionId, familyId, OAUTH_REFRESH_TOKEN_TTL_MS, nowMs);
  }

  async deleteSession(sessionId: string | undefined, nowMs?: number): Promise<void> {
    if (!sessionId) return;
    await this.oauthStore.deleteSession(sessionId, OAUTH_REFRESH_TOKEN_TTL_MS, nowMs);
  }
}

export function resetMcpOAuthStoreForTests(): InMemoryMcpOAuthStore {
  return new InMemoryMcpOAuthStore();
}
