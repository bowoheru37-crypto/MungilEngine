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
  redirectUri: string;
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

interface GlobalOAuthBackingStore {
  pendingGoogleStates: Map<string, PendingGoogleStateEntry>;
  clients: Map<string, RegisteredOAuthClient>;
  authCodes: Map<string, AuthorizationCodeRecord>;
  refreshTokens: Map<string, RefreshTokenRecord>;
  sessions: Map<string, OAuthSessionRecord>;
  revokedJtis: Map<string, number>;
  revokedFamilies: Map<string, number>;
  signingKeys: SigningKeyEntry[];
  activeKeyIndex: number;
  googleJwkCache?: GoogleJwkCacheEntry;
}

const globalOAuthRoot = globalThis as typeof globalThis & {
  __mungilMcpOAuthStore?: GlobalOAuthBackingStore;
};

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

function getGlobalStore(): GlobalOAuthBackingStore {
  if (!globalOAuthRoot.__mungilMcpOAuthStore) {
    const initialKey = createEs256SigningKey();
    globalOAuthRoot.__mungilMcpOAuthStore = {
      pendingGoogleStates: new Map(),
      clients: new Map(),
      authCodes: new Map(),
      refreshTokens: new Map(),
      sessions: new Map(),
      revokedJtis: new Map(),
      revokedFamilies: new Map(),
      signingKeys: [initialKey],
      activeKeyIndex: 0,
    };
  }
  return globalOAuthRoot.__mungilMcpOAuthStore;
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

export interface McpOAuthStore {
  putPendingGoogleState(state: string, entry: PendingGoogleStateEntry, ttlMs: number): Promise<void>;
  consumePendingGoogleState(state: string, nonceHash: string): Promise<PendingGoogleStateEntry | null>;
}

export class McpOAuthStoreUnavailableError extends Error {
  constructor() {
    super('OAuth state storage is temporarily unavailable.');
    this.name = 'McpOAuthStoreUnavailableError';
  }
}

interface UpstashMcpOAuthStoreOptions {
  url: string;
  token: string;
  encryptionKey: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const CONSUME_GOOGLE_STATE_SCRIPT = `
local raw = redis.call('GET', KEYS[1])
if not raw then return {0} end
local ok, record = pcall(cjson.decode, raw)
if not ok or type(record) ~= 'table' then return {-1} end
if record.nonceHash ~= ARGV[1] then return {0} end
redis.call('DEL', KEYS[1])
return {1, raw}
`;

function decodeOAuthEncryptionKey(raw: string): Buffer {
  const value = raw.trim();
  const key = /^[a-f0-9]{64}$/i.test(value)
    ? Buffer.from(value, 'hex')
    : Buffer.from(value, 'base64url');
  if (key.length !== 32) throw new TypeError('MUNGIL_OAUTH_ENCRYPTION_KEY must encode exactly 32 bytes.');
  return key;
}

/** Dedicated durable Google-state slice of the canonical OAuth store. */
export class UpstashMcpOAuthStore implements McpOAuthStore {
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

  private key(state: string): string {
    if (!/^[a-f0-9]{64}$/i.test(state)) throw new TypeError('Invalid OAuth state identifier.');
    return `mungil:oauth:v1:google-state:${sha256Hex(state)}`;
  }

  private async command<T>(command: unknown[]): Promise<T> {
    try {
      const response = await this.fetchImpl(this.url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(command),
        signal: AbortSignal.timeout(this.timeoutMs),
        cache: 'no-store',
      });
      if (!response.ok) throw new Error('Redis HTTP failure');
      const raw = (await readBoundedResponseText(response, 64 * 1024, {
        checkContentLength: true,
        emptyIfNoBody: true,
        onExceedError: () => new Error('OAuth Redis response exceeded 64 KiB.'),
      })) ?? '';
      let payload: unknown;
      try { payload = JSON.parse(raw); } catch { throw new Error('Redis returned invalid JSON'); }
      if (!payload || typeof payload !== 'object' || !('result' in payload) ||
          ('error' in payload && typeof payload.error === 'string')) {
        throw new Error('Redis returned an invalid command response');
      }
      return (payload as { result: T }).result;
    } catch {
      throw new McpOAuthStoreUnavailableError();
    }
  }

  async putPendingGoogleState(state: string, entry: PendingGoogleStateEntry, ttlMs: number): Promise<void> {
    if (!Number.isSafeInteger(ttlMs) || ttlMs < 1_000 || ttlMs > OAUTH_STATE_TTL_MS) {
      throw new RangeError('Google OAuth state TTL is outside the allowed bound.');
    }
    if (!/^[a-f0-9]{64}$/i.test(entry.nonceHash) ||
        typeof entry.oidcNonce !== 'string' || typeof entry.codeVerifier !== 'string') {
      throw new TypeError('Google OAuth state record is invalid.');
    }
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.encryptionKey, iv);
    const plaintext = JSON.stringify({
      oidcNonce: entry.oidcNonce,
      codeVerifier: entry.codeVerifier,
      expiresAtMs: entry.expiresAtMs,
      pendingMcpAuth: entry.pendingMcpAuth,
    });
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const stored = JSON.stringify({
      v: 1,
      nonceHash: entry.nonceHash,
      iv: iv.toString('base64url'),
      tag: cipher.getAuthTag().toString('base64url'),
      ciphertext: ciphertext.toString('base64url'),
    });
    const result = await this.command<string>(['SET', this.key(state), stored, 'PX', String(ttlMs), 'NX']);
    if (result !== 'OK') throw new McpOAuthStoreUnavailableError();
  }

  async consumePendingGoogleState(state: string, nonceHash: string): Promise<PendingGoogleStateEntry | null> {
    if (!/^[a-f0-9]{64}$/i.test(nonceHash)) return null;
    const result = await this.command<unknown>([
      'EVAL', CONSUME_GOOGLE_STATE_SCRIPT, '1', this.key(state), nonceHash,
    ]);
    if (!Array.isArray(result) || result.length < 1) throw new McpOAuthStoreUnavailableError();
    const status = Number(result[0]);
    if (status === 0) return null;
    if (status !== 1 || typeof result[1] !== 'string') throw new McpOAuthStoreUnavailableError();
    try {
      const stored = JSON.parse(result[1]) as Record<string, unknown>;
      if (stored.v !== 1 || typeof stored.iv !== 'string' || typeof stored.tag !== 'string' ||
          typeof stored.ciphertext !== 'string' || typeof stored.nonceHash !== 'string' ||
          !/^[a-f0-9]{64}$/i.test(stored.nonceHash)) {
        throw new Error('Invalid encrypted state envelope');
      }
      const decipher = crypto.createDecipheriv('aes-256-gcm', this.encryptionKey, Buffer.from(stored.iv, 'base64url'));
      decipher.setAuthTag(Buffer.from(stored.tag, 'base64url'));
      const plaintext = Buffer.concat([
        decipher.update(Buffer.from(stored.ciphertext, 'base64url')),
        decipher.final(),
      ]).toString('utf8');
      const entry = JSON.parse(plaintext) as Record<string, unknown>;
      if (typeof entry.oidcNonce !== 'string' || typeof entry.codeVerifier !== 'string' ||
          typeof entry.expiresAtMs !== 'number' || !Number.isFinite(entry.expiresAtMs)) {
        throw new Error('Invalid decrypted state payload');
      }
      return {
        nonceHash: stored.nonceHash,
        oidcNonce: entry.oidcNonce,
        codeVerifier: entry.codeVerifier,
        expiresAtMs: entry.expiresAtMs,
        ...(entry.pendingMcpAuth && typeof entry.pendingMcpAuth === 'object'
          ? { pendingMcpAuth: entry.pendingMcpAuth as PendingMcpAuthorization }
          : {}),
      };
    } catch {
      throw new McpOAuthStoreUnavailableError();
    }
  }
}

export function createProductionMcpOAuthStore(env: NodeJS.ProcessEnv = process.env): McpOAuthStore | undefined {
  const googleId = env['GOOGLE_CLIENT_ID']?.trim();
  const googleSecret = env['GOOGLE_CLIENT_SECRET']?.trim();
  if (!googleId && !googleSecret) return undefined;
  if (!googleId || !googleSecret) throw new Error('Both Google OIDC credentials must be configured together.');
  const url = env['MUNGIL_REDIS_REST_URL']?.trim();
  const token = env['MUNGIL_REDIS_REST_TOKEN']?.trim();
  const encryptionKey = env['MUNGIL_OAUTH_ENCRYPTION_KEY']?.trim();
  if (!url && !token && !encryptionKey && env['NODE_ENV'] !== 'production') return undefined;
  if (!url || !token || !encryptionKey) {
    throw new Error('Google OIDC requires MUNGIL_REDIS_REST_URL, MUNGIL_REDIS_REST_TOKEN and MUNGIL_OAUTH_ENCRYPTION_KEY.');
  }
  return new UpstashMcpOAuthStore({ url, token, encryptionKey });
}

export class McpOAuthAuthorizationServer {
  private readonly store: GlobalOAuthBackingStore;
  private readonly oauthStore?: McpOAuthStore;

  constructor(store?: GlobalOAuthBackingStore, oauthStore?: McpOAuthStore) {
    this.store = store ?? getGlobalStore();
    this.oauthStore = oauthStore;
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

  getActiveSigningKey(): SigningKeyEntry {
    return this.store.signingKeys[this.store.activeKeyIndex] ?? this.store.signingKeys[0]!;
  }

  getJwks(nowMs = Date.now()): { keys: Array<Record<string, unknown>> } {
    this.pruneRetiredKeys(nowMs);
    return {
      keys: this.store.signingKeys.map((entry) => entry.publicJwk),
    };
  }

  private pruneRetiredKeys(nowMs = Date.now()): void {
    const active = this.getActiveSigningKey();
    const kept = this.store.signingKeys.filter(
      (entry) => entry.kid === active.kid || entry.expiresAtMs === undefined || entry.expiresAtMs > nowMs,
    );
    // Never evict a still-valid verification key: access tokens signed by a
    // retired key remain valid until their expiry, including across rotations.
    this.store.signingKeys = kept;
    this.store.activeKeyIndex = Math.max(0, kept.findIndex((k) => k.kid === active.kid));
  }

  /**
   * Rotate the ES256 asymmetric signing keypair.
   * Retains prior keys during `graceWindowMs` (default 15 minutes) so valid active
   * access tokens remain verifiable until natural expiration.
   */
  rotateSigningKeys(graceWindowMs = OAUTH_ACCESS_TOKEN_TTL_SEC * 1000, nowMs = Date.now()): {
    activeKid: string;
    retainedKids: string[];
  } {
    // Prune only expired keys. If the bounded key ring is full, reject
    // rotation rather than invalidating tokens that are still within their lifetime.
    this.pruneRetiredKeys(nowMs);
    if (this.store.signingKeys.length >= MAX_RETAINED_SIGNING_KEYS) {
      throw new Error('Signing-key rotation is temporarily unavailable: retained key limit reached.');
    }
    const current = this.getActiveSigningKey();
    current.retiredAtMs = nowMs;
    current.expiresAtMs = graceWindowMs > 0 ? nowMs + graceWindowMs : nowMs;
    const next = createEs256SigningKey(nowMs);
    this.store.signingKeys.push(next);
    this.store.activeKeyIndex = this.store.signingKeys.length - 1;
    this.pruneRetiredKeys(nowMs);
    return {
      activeKid: next.kid,
      retainedKids: this.store.signingKeys.map((k) => k.kid),
    };
  }

  registerClient(input: {
    clientName?: unknown;
    redirectUris?: unknown;
    tokenEndpointAuthMethod?: unknown;
    scope?: unknown;
  }, nowMs = Date.now()):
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
    | { ok: false; error: string; errorDescription: string } {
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

    while (this.store.clients.size >= MAX_REGISTERED_CLIENTS) {
      const oldest = this.store.clients.keys().next();
      if (oldest.done) break;
      this.store.clients.delete(oldest.value);
    }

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

    const record: RegisteredOAuthClient = {
      clientId,
      clientName,
      redirectUris,
      tokenEndpointAuthMethod: rawAuthMethod,
      scope: scopeNorm.scope,
      isPublic,
      createdAtMs: nowMs,
      rotatedAtMs: nowMs,
      secretSalt,
      secretHash,
    };
    this.store.clients.set(clientId, record);

    return {
      ok: true,
      client: {
        client_id: clientId,
        ...(plainSecret ? { client_secret: plainSecret } : {}),
        client_name: clientName,
        redirect_uris: redirectUris,
        token_endpoint_auth_method: rawAuthMethod,
        scope: scopeNorm.scope,
        client_id_issued_at: Math.floor(nowMs / 1000),
      },
    };
  }

  getClient(clientId: string): RegisteredOAuthClient | null {
    return this.store.clients.get(clientId) ?? null;
  }

  rotateClientCredentials(
    clientId: string,
    options: { graceWindowMs?: number; nowMs?: number } = {},
  ): { ok: true; clientId: string; clientSecret: string; rotatedAtMs: number } | { ok: false; error: string } {
    const client = this.store.clients.get(clientId);
    if (!client) return { ok: false, error: 'client_not_found' };
    if (client.isPublic) return { ok: false, error: 'public_client_has_no_secret' };

    const nowMs = options.nowMs ?? Date.now();
    const graceMs = Math.max(0, Math.min(3600_000, options.graceWindowMs ?? 0));
    const nextSecret = `mungil_sec_${crypto.randomBytes(24).toString('base64url')}`;
    const nextSalt = crypto.randomBytes(16).toString('hex');
    const nextHash = hashClientSecret(nextSecret, nextSalt);

    if (graceMs > 0 && client.secretHash && client.secretSalt) {
      client.previousSecretHash = `${client.secretSalt}:${client.secretHash}`;
      client.previousSecretExpiresAtMs = nowMs + graceMs;
    } else {
      client.previousSecretHash = undefined;
      client.previousSecretExpiresAtMs = undefined;
    }

    client.secretSalt = nextSalt;
    client.secretHash = nextHash;
    client.rotatedAtMs = nowMs;

    return { ok: true, clientId: client.clientId, clientSecret: nextSecret, rotatedAtMs: nowMs };
  }

  authenticateClient(
    clientId: string,
    clientSecret: string | undefined,
    nowMs = Date.now(),
  ): { ok: true; client: RegisteredOAuthClient } | { ok: false; error: string } {
    const client = this.store.clients.get(clientId);
    if (!client) return { ok: false, error: 'invalid_client' };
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
      client.previousSecretExpiresAtMs > nowMs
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

  validateAuthorizeRequest(params: {
    responseType?: unknown;
    clientId?: unknown;
    redirectUri?: unknown;
    codeChallenge?: unknown;
    codeChallengeMethod?: unknown;
    state?: unknown;
    scope?: unknown;
    nonce?: unknown;
    resource?: unknown;
  }, expectedIssuer: string):
    | { ok: true; auth: PendingMcpAuthorization & { resource: string } }
    | { ok: false; error: string; errorDescription: string } {
    if (params.responseType !== 'code') {
      return { ok: false, error: 'unsupported_response_type', errorDescription: 'Only response_type=code is supported.' };
    }
    if (typeof params.clientId !== 'string' || !params.clientId.trim()) {
      return { ok: false, error: 'invalid_request', errorDescription: 'client_id is required.' };
    }
    const client = this.store.clients.get(params.clientId.trim());
    if (!client) {
      return { ok: false, error: 'invalid_client', errorDescription: 'Unknown OAuth client_id.' };
    }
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

  issueAuthorizationCode(
    auth: PendingMcpAuthorization & { resource?: string },
    user: OAuthUserIdentity,
    issuer: string,
    nowMs = Date.now(),
  ): string {
    pruneMapByTtlAndCap(this.store.authCodes, MAX_AUTH_CODES, nowMs);
    const rawCode = `mgac_${crypto.randomBytes(32).toString('base64url')}`;
    const codeHash = sha256Hex(rawCode);
    const tokenFamilyId = `fam_${crypto.randomBytes(16).toString('hex')}`;
    this.store.authCodes.set(codeHash, {
      codeHash,
      clientId: auth.clientId,
      redirectUri: auth.redirectUri,
      codeChallenge: auth.codeChallenge,
      scope: auth.scope,
      subject: user.sub,
      email: user.email,
      name: user.name,
      nonce: auth.nonce,
      resource: auth.resource || `${issuer.replace(/\/+$/, '')}/api/mcp`,
      tokenFamilyId,
      expiresAtMs: nowMs + OAUTH_CODE_TTL_MS,
      consumed: false,
    });
    return rawCode;
  }

  private issueTokenPair(params: {
    issuer: string;
    clientId: string;
    subject: string;
    email: string;
    name: string;
    scope: string;
    resource: string;
    tokenFamilyId: string;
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
    const signingKey = this.getActiveSigningKey();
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
      signingKey,
      'at+jwt',
    );

    pruneMapByTtlAndCap(this.store.refreshTokens, MAX_REFRESH_TOKENS, params.nowMs);
    const rawRefreshToken = `mgrt_${crypto.randomBytes(32).toString('base64url')}`;
    const refreshHash = sha256Hex(rawRefreshToken);
    this.store.refreshTokens.set(refreshHash, {
      tokenHash: refreshHash,
      clientId: params.clientId,
      tokenFamilyId: params.tokenFamilyId,
      scope: params.scope,
      subject: params.subject,
      email: params.email,
      name: params.name,
      nonce: params.nonce,
      resource: params.resource,
      expiresAtMs: params.nowMs + OAUTH_REFRESH_TOKEN_TTL_MS,
      consumed: false,
    });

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
        signingKey,
        'JWT',
      );
    }

    return {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: OAUTH_ACCESS_TOKEN_TTL_SEC,
      refresh_token: rawRefreshToken,
      scope: params.scope,
      ...(idToken ? { id_token: idToken } : {}),
    };
  }

  exchangeAuthorizationCode(params: {
    code: string;
    clientId: string;
    clientSecret?: string;
    redirectUri: string;
    codeVerifier: string;
    issuer: string;
    nowMs?: number;
  }):
    | { ok: true; tokens: ReturnType<McpOAuthAuthorizationServer['issueTokenPair']> }
    | { ok: false; error: string; errorDescription: string; status: 400 | 401 } {
    const nowMs = params.nowMs ?? Date.now();
    const clientAuth = this.authenticateClient(params.clientId, params.clientSecret, nowMs);
    if (!clientAuth.ok) {
      return { ok: false, status: 401, error: 'invalid_client', errorDescription: 'Client authentication failed.' };
    }
    const codeHash = sha256Hex(params.code);
    const record = this.store.authCodes.get(codeHash);
    if (!record) {
      return { ok: false, status: 400, error: 'invalid_grant', errorDescription: 'Authorization code is invalid.' };
    }
    if (record.consumed) {
      // RFC 6749 §4.1.2 / OAuth 2.1 replay defense: revoke entire token family!
      this.revokeTokenFamily(record.tokenFamilyId, nowMs);
      this.store.authCodes.delete(codeHash);
      return {
        ok: false,
        status: 400,
        error: 'invalid_grant',
        errorDescription: 'Authorization code replay detected; associated tokens revoked.',
      };
    }
    if (record.expiresAtMs <= nowMs) {
      this.store.authCodes.delete(codeHash);
      return { ok: false, status: 400, error: 'invalid_grant', errorDescription: 'Authorization code expired.' };
    }
    if (record.clientId !== clientAuth.client.clientId || record.redirectUri !== params.redirectUri) {
      return {
        ok: false,
        status: 400,
        error: 'invalid_grant',
        errorDescription: 'Authorization code client or redirect_uri mismatch.',
      };
    }
    if (!verifyPkceS256(params.codeVerifier, record.codeChallenge)) {
      return { ok: false, status: 400, error: 'invalid_grant', errorDescription: 'PKCE code_verifier mismatch.' };
    }

    // Consume only after all request bindings validate; successful exchange remains single-use.
    record.consumed = true;
    const tokens = this.issueTokenPair({
      issuer: params.issuer,
      clientId: record.clientId,
      subject: record.subject,
      email: record.email,
      name: record.name,
      scope: record.scope,
      resource: record.resource,
      tokenFamilyId: record.tokenFamilyId,
      nonce: record.nonce,
      nowMs,
    });
    return { ok: true, tokens };
  }

  refreshAccessToken(params: {
    refreshToken: string;
    clientId: string;
    clientSecret?: string;
    scope?: string;
    issuer: string;
    nowMs?: number;
  }):
    | { ok: true; tokens: ReturnType<McpOAuthAuthorizationServer['issueTokenPair']> }
    | { ok: false; error: string; errorDescription: string; status: 400 | 401 } {
    const nowMs = params.nowMs ?? Date.now();
    const clientAuth = this.authenticateClient(params.clientId, params.clientSecret, nowMs);
    if (!clientAuth.ok) {
      return { ok: false, status: 401, error: 'invalid_client', errorDescription: 'Client authentication failed.' };
    }
    const tokenHash = sha256Hex(params.refreshToken);
    const record = this.store.refreshTokens.get(tokenHash);
    if (!record) {
      return { ok: false, status: 400, error: 'invalid_grant', errorDescription: 'Refresh token is invalid.' };
    }
    if (record.consumed || this.isFamilyRevoked(record.tokenFamilyId, nowMs)) {
      // Refresh token rotation replay detection: revoke the whole token family immediately.
      this.revokeTokenFamily(record.tokenFamilyId, nowMs);
      this.store.refreshTokens.delete(tokenHash);
      return {
        ok: false,
        status: 400,
        error: 'invalid_grant',
        errorDescription: 'Refresh token reuse or revocation detected; family invalidated.',
      };
    }
    if (record.clientId !== clientAuth.client.clientId) {
      return { ok: false, status: 400, error: 'invalid_grant', errorDescription: 'Refresh token client mismatch.' };
    }
    if (record.expiresAtMs <= nowMs) {
      this.store.refreshTokens.delete(tokenHash);
      return { ok: false, status: 400, error: 'invalid_grant', errorDescription: 'Refresh token expired.' };
    }

    let effectiveScope = record.scope;
    if (params.scope !== undefined && params.scope.trim()) {
      const grantedSet = new Set(record.scope.split(/\s+/));
      const requested = Array.from(new Set(params.scope.trim().split(/\s+/)));
      if (requested.some((s) => !grantedSet.has(s))) {
        return {
          ok: false,
          status: 400,
          error: 'invalid_scope',
          errorDescription: 'Requested scope exceeds originally granted scope.',
        };
      }
      effectiveScope = requested.join(' ');
    }

    // Consume the old refresh token and rotate a fresh token pair
    record.consumed = true;
    const tokens = this.issueTokenPair({
      issuer: params.issuer,
      clientId: record.clientId,
      subject: record.subject,
      email: record.email,
      name: record.name,
      scope: effectiveScope,
      resource: record.resource,
      tokenFamilyId: record.tokenFamilyId,
      nonce: record.nonce,
      nowMs,
    });
    return { ok: true, tokens };
  }

  verifyAccessToken(
    token: string,
    options: { expectedIssuer?: string; expectedAudience?: string; requiredScope?: string; nowMs?: number } = {},
  ): { ok: true; claims: VerifiedMcpAccessToken } | { ok: false; error: string; status: 401 | 403 } {
    const nowMs = options.nowMs ?? Date.now();
    const decoded = decodeJwtParts(token);
    if (!decoded) return { ok: false, status: 401, error: 'invalid_token' };

    const { header, payload, signingInput, signature } = decoded;
    if (header.alg !== 'ES256' || typeof header.kid !== 'string') {
      return { ok: false, status: 401, error: 'invalid_token' };
    }
    this.pruneRetiredKeys(nowMs);
    const keyEntry = this.store.signingKeys.find((entry) => entry.kid === header.kid);
    if (!keyEntry) return { ok: false, status: 401, error: 'invalid_token' };

    const sigValid = crypto.verify(
      'sha256',
      Buffer.from(signingInput, 'utf8'),
      { key: keyEntry.publicKey, dsaEncoding: 'ieee-p1363' },
      signature,
    );
    if (!sigValid) return { ok: false, status: 401, error: 'invalid_token' };

    const nowSec = Math.floor(nowMs / 1000);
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
    const jti = typeof payload.jti === 'string' ? payload.jti : '';
    const familyId = typeof payload.fam === 'string' ? payload.fam : '';
    if (!jti || this.isJtiRevoked(jti, nowMs) || (familyId && this.isFamilyRevoked(familyId, nowMs))) {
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

  revokeTokenFamily(familyId: string, nowMs = Date.now()): void {
    pruneExpiryMap(this.store.revokedFamilies, MAX_REVOKED_JTIS, nowMs);
    this.store.revokedFamilies.set(familyId, nowMs + OAUTH_REFRESH_TOKEN_TTL_MS);
    for (const [k, rec] of this.store.refreshTokens.entries()) {
      if (rec.tokenFamilyId === familyId) {
        this.store.refreshTokens.delete(k);
      }
    }
  }

  private isFamilyRevoked(familyId: string, nowMs: number): boolean {
    const exp = this.store.revokedFamilies.get(familyId);
    if (!exp) return false;
    if (exp <= nowMs) {
      this.store.revokedFamilies.delete(familyId);
      return false;
    }
    return true;
  }

  private isJtiRevoked(jti: string, nowMs: number): boolean {
    const exp = this.store.revokedJtis.get(jti);
    if (!exp) return false;
    if (exp <= nowMs) {
      this.store.revokedJtis.delete(jti);
      return false;
    }
    return true;
  }

  revokeToken(token: string, nowMs = Date.now()): boolean {
    const hash = sha256Hex(token);
    const refresh = this.store.refreshTokens.get(hash);
    if (refresh) {
      this.revokeTokenFamily(refresh.tokenFamilyId, nowMs);
      return true;
    }
    const verified = this.verifyAccessToken(token, { nowMs });
    if (verified.ok) {
      pruneExpiryMap(this.store.revokedJtis, MAX_REVOKED_JTIS, nowMs);
      this.store.revokedJtis.set(verified.claims.jti, verified.claims.exp * 1000);
      return true;
    }
    return false;
  }

  introspectToken(token: string, issuer?: string, nowMs = Date.now()): Record<string, unknown> {
    const verified = this.verifyAccessToken(token, { expectedIssuer: issuer, nowMs });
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
    const refresh = this.store.refreshTokens.get(sha256Hex(token));
    if (refresh && !refresh.consumed && refresh.expiresAtMs > nowMs && !this.isFamilyRevoked(refresh.tokenFamilyId, nowMs)) {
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
    | { ok: false; error: string }> {
    const clientId = process.env['GOOGLE_CLIENT_ID']?.trim();
    if (!clientId) {
      return { ok: false, error: 'GOOGLE_CLIENT_ID is not configured on the server.' };
    }
    const nowMs = options.nowMs ?? Date.now();
    pruneMapByTtlAndCap(this.store.pendingGoogleStates, MAX_PENDING_GOOGLE_STATES, nowMs);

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
    if (this.oauthStore) {
      await this.oauthStore.putPendingGoogleState(state, pendingState, OAUTH_STATE_TTL_MS);
    } else {
      this.store.pendingGoogleStates.set(state, pendingState);
    }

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
    nowMs = Date.now(),
  ): Promise<PendingGoogleStateEntry | null> {
    if (!incomingState || !cookieNonce || !/^[a-f0-9]{64}$/i.test(incomingState)) return null;
    if (this.oauthStore) {
      return this.oauthStore.consumePendingGoogleState(incomingState, sha256Hex(cookieNonce));
    }
    const entry = this.store.pendingGoogleStates.get(incomingState);
    if (!entry) return null;
    if (entry.expiresAtMs <= nowMs) {
      this.store.pendingGoogleStates.delete(incomingState);
      return null;
    }
    if (!constantTimeEqualUtf8(entry.nonceHash, sha256Hex(cookieNonce))) return null;
    // Consume only after expiry and browser-cookie binding have both validated.
    this.store.pendingGoogleStates.delete(incomingState);
    return entry;
  }

  private async fetchGoogleJwks(
    fetchImpl: typeof fetch,
    jwksOverride?: Array<Record<string, unknown>>,
    nowMs = Date.now(),
  ): Promise<Array<Record<string, unknown>>> {
    if (jwksOverride) return jwksOverride;
    const cached = this.store.googleJwkCache;
    if (cached && cached.expiresAtMs > nowMs && cached.keys.length > 0) {
      return cached.keys;
    }
    const resp = await fetchImpl('https://www.googleapis.com/oauth2/v3/certs', {
      signal: AbortSignal.timeout(5_000),
    });
    if (!resp.ok) throw new Error(`Google JWKS HTTP ${resp.status}`);
    const body = (await resp.json()) as { keys?: unknown };
    if (!Array.isArray(body.keys)) throw new Error('Invalid Google JWKS payload');
    const keys = body.keys.filter((k): k is Record<string, unknown> => Boolean(k) && typeof k === 'object');
    let ttlMs = 300_000;
    const cc = resp.headers.get('cache-control');
    const maxAgeMatch = cc?.match(/max-age=(\d+)/i);
    if (maxAgeMatch?.[1]) {
      ttlMs = Math.max(30_000, Math.min(3600_000, Number(maxAgeMatch[1]) * 1000));
    }
    this.store.googleJwkCache = { keys, expiresAtMs: nowMs + ttlMs };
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
    if (
      payload.iss !== 'https://accounts.google.com' &&
      payload.iss !== 'accounts.google.com'
    ) {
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
    const nowMs = params.nowMs ?? Date.now();
    const pending = await this.consumePendingGoogleState(params.state, params.cookieNonce, nowMs);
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
      nowMs,
    });
    if (!verified.ok) {
      return { ok: false, error: `OpenID Connect token validation failed (${verified.error}).` };
    }

    const session = this.createSession(verified.user, nowMs);
    return {
      ok: true,
      sessionId: session.sessionId,
      user: verified.user,
      pendingMcpAuth: pending.pendingMcpAuth,
    };
  }

  createSession(user: OAuthUserIdentity, nowMs = Date.now()): OAuthSessionRecord {
    pruneMapByTtlAndCap(this.store.sessions, MAX_OAUTH_SESSIONS, nowMs);
    const sessionId = `mgs_${crypto.randomBytes(32).toString('base64url')}`;
    const record: OAuthSessionRecord = {
      sessionId,
      user,
      createdAtMs: nowMs,
      expiresAtMs: nowMs + OAUTH_SESSION_TTL_MS,
      linkedFamilies: [],
    };
    this.store.sessions.set(sessionId, record);
    return record;
  }

  getSession(sessionId: string | undefined, nowMs = Date.now()): OAuthSessionRecord | null {
    if (!sessionId) return null;
    const rec = this.store.sessions.get(sessionId);
    if (!rec) return null;
    if (rec.expiresAtMs <= nowMs) {
      this.store.sessions.delete(sessionId);
      return null;
    }
    return rec;
  }

  linkFamilyToSession(sessionId: string | undefined, familyId: string): void {
    if (!sessionId || !familyId) return;
    const rec = this.store.sessions.get(sessionId);
    if (!rec) return;
    if (rec.linkedFamilies.length < 32 && !rec.linkedFamilies.includes(familyId)) {
      rec.linkedFamilies.push(familyId);
    }
  }

  deleteSession(sessionId: string | undefined, nowMs = Date.now()): void {
    if (!sessionId) return;
    const rec = this.store.sessions.get(sessionId);
    if (rec) {
      for (const fam of rec.linkedFamilies) {
        this.revokeTokenFamily(fam, nowMs);
      }
      this.store.sessions.delete(sessionId);
    }
  }
}

export function resetMcpOAuthStoreForTests(): void {
  const initialKey = createEs256SigningKey();
  globalOAuthRoot.__mungilMcpOAuthStore = {
    pendingGoogleStates: new Map(),
    clients: new Map(),
    authCodes: new Map(),
    refreshTokens: new Map(),
    sessions: new Map(),
    revokedJtis: new Map(),
    revokedFamilies: new Map(),
    signingKeys: [initialKey],
    activeKeyIndex: 0,
  };
}
