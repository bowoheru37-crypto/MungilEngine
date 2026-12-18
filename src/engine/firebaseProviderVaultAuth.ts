import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { readBoundedResponseText } from './runtime/core.ts';
import { FirebaseIdTokenVerifier, type VerifiedFirebaseIdToken } from './firebaseIdToken.ts';

const FIREBASE_ACCOUNT_LOOKUP_URL = 'https://identitytoolkit.googleapis.com/v1/accounts:lookup';
const MAX_FIREBASE_ACCOUNT_RESPONSE_BYTES = 32 * 1024;
const MAX_FIREBASE_ID_TOKEN_CHARS = 16_384;

export interface FirebaseAccountStatus {
  uid: string;
  disabled: boolean;
  emailVerified: boolean;
  validSince: number;
}

export interface FirebaseProviderVaultPrincipal {
  kind: 'firebase-user';
  uid: string;
  email: string | null;
  authTime: number;
  tokenExpiresAt: number;
}

export interface FirebaseProviderVaultAuthOptions {
  projectId?: string;
  webApiKey?: string;
  fetchImpl?: typeof fetch;
  verifyToken?: (token: string, options: { projectId: string; fetchImpl?: typeof fetch }) => Promise<VerifiedFirebaseIdToken>;
  lookupAccount?: (token: string, options: { webApiKey: string; fetchImpl?: typeof fetch }) => Promise<FirebaseAccountStatus>;
  now?: () => number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isRejectedFirebaseIdToken(error: unknown): boolean {
  const message = error instanceof Error ? error.message : '';
  return [
    'Firebase ID token is malformed.',
    'Firebase ID token header is invalid.',
    'Firebase ID token signing key was not found.',
    'Firebase ID token signature is invalid.',
    'Firebase ID token issuer does not match',
    'Firebase ID token audience does not match',
    'Firebase ID token subject is invalid.',
    'Firebase ID token time claims are invalid.',
    'Firebase ID token is expired or has invalid time bounds.',
    'Firebase ID token signing key is invalid.',
    'Firebase account email must be verified.',
  ].some((prefix) => message.startsWith(prefix));
}

function parseBearer(req: Request): string | null {
  const value = req.get('authorization') ?? '';
  if (value.length > MAX_FIREBASE_ID_TOKEN_CHARS + 16) return null;
  const match = /^Bearer ([A-Za-z0-9._~-]+)$/.exec(value);
  const token = match?.[1];
  if (!token || token.length > MAX_FIREBASE_ID_TOKEN_CHARS) return null;

  // Firebase ID tokens are RS256 JWTs. Validate their bounded wire shape before
  // checking server configuration, so opaque service/API tokens are always 401.
  const segments = token.split('.');
  if (segments.length !== 3 || segments.some((segment) => !/^[A-Za-z0-9_-]+$/.test(segment))) return null;
  try {
    const header: unknown = JSON.parse(Buffer.from(segments[0]!, 'base64url').toString('utf8'));
    const payload: unknown = JSON.parse(Buffer.from(segments[1]!, 'base64url').toString('utf8'));
    const signature = Buffer.from(segments[2]!, 'base64url');
    if (!isRecord(header) || header.alg !== 'RS256' || header.typ !== 'JWT' ||
        typeof header.kid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(header.kid) ||
        !isRecord(payload) || signature.length !== 256) return null;
  } catch {
    return null;
  }
  return token;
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
        if (isRecord(errorBody) && isRecord(errorBody.error) && typeof errorBody.error.message === 'string') {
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
  if (!isRecord(body) || !Array.isArray(body.users) || body.users.length !== 1) {
    throw new Error('Firebase account response is invalid.');
  }
  const user = body.users[0];
  if (!isRecord(user) || typeof user.localId !== 'string' ||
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

export function createFirebaseProviderVaultAuth(
  options: FirebaseProviderVaultAuthOptions = {},
): RequestHandler {
  // Server configuration is explicit: do not import browser applet JSON into the
  // Node server module graph. This keeps Node ESM startup deterministic and avoids
  // coupling server authentication to a client build artifact.
  const projectId = options.projectId ?? process.env.FIREBASE_PROJECT_ID?.trim() ?? '';
  // Firebase Web API keys are public client identifiers, not service credentials.
  const webApiKey = options.webApiKey ?? process.env.FIREBASE_WEB_API_KEY?.trim() ?? '';
  const fetchImpl = options.fetchImpl ?? fetch;
  const verifier = options.verifyToken ? null : new FirebaseIdTokenVerifier({ projectId, fetchImpl });
  const verifyToken = options.verifyToken ?? ((token: string) => verifier!.verifyIdToken(token));
  const lookupAccount = options.lookupAccount ?? lookupFirebaseAccountStatus;

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const token = parseBearer(req);
    if (!token) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      res.status(401).json({ error: 'A valid Firebase ID token is required.' });
      return;
    }
    if (!projectId || !webApiKey) {
      res.status(503).json({ error: 'Firebase Provider Vault authentication is not configured.' });
      return;
    }

    try {
      const identity = await verifyToken(token, { projectId, fetchImpl });
      const account = await lookupAccount(token, { webApiKey, fetchImpl });
      const email = typeof identity.email === 'string' ? identity.email.trim() : '';
      if (!email || account.uid !== identity.uid || account.disabled || !account.emailVerified ||
          identity.authTimeSec < account.validSince) {
        res.status(401).json({ error: 'Firebase session is invalid, revoked, or disabled.' });
        return;
      }
      res.locals.firebaseProviderVaultPrincipal = {
        kind: 'firebase-user',
        uid: identity.uid,
        email,
        authTime: identity.authTimeSec,
        tokenExpiresAt: identity.expiresAtSec,
      } satisfies FirebaseProviderVaultPrincipal;
      next();
    } catch (error) {
      const code = isRecord(error) ? error.code : undefined;
      if (code === 'INVALID_ACCOUNT_TOKEN' || isRejectedFirebaseIdToken(error)) {
        res.status(401).json({ error: 'Firebase session is invalid or expired.' });
        return;
      }
      // JWKS/account-service, configuration, parsing and network failures fail closed.
      res.status(503).json({ error: 'Firebase session validation is temporarily unavailable.' });
    }
  };
}
