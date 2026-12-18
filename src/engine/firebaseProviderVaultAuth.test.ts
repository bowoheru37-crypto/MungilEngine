import assert from 'node:assert/strict';
import test from 'node:test';
import type { Request, Response, NextFunction } from 'express';
import { createFirebaseProviderVaultAuth, type FirebaseAccountStatus } from './firebaseProviderVaultAuth.ts';
import { lookupFirebaseAccountStatus } from './firebaseIdToken.ts';

function request(authorization?: string): Request {
  return { get: (name: string) => name.toLowerCase() === 'authorization' ? authorization : undefined } as unknown as Request;
}

function response() {
  const state: { status?: number; body?: unknown; headers: Record<string, string>; locals: Record<string, unknown> } = {
    headers: {}, locals: {},
  };
  const res = {
    locals: state.locals,
    setHeader(name: string, value: string) { state.headers[name] = value; return this; },
    status(value: number) { state.status = value; return this; },
    json(value: unknown) { state.body = value; return this; },
  } as unknown as Response;
  return { res, state };
}

const MOCK_FIREBASE_ID_TOKEN = [
  Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'test-key', typ: 'JWT' })).toString('base64url'),
  Buffer.from(JSON.stringify({ sub: 'firebase-user-123' })).toString('base64url'),
  Buffer.alloc(256, 1).toString('base64url'),
].join('.');

const identity = {
  uid: 'firebase-user-123',
  email: 'user@example.test',
  emailVerified: true as const,
  authTimeSec: 1_800_000_000,
  issuedAtSec: 1_800_000_010,
  expiresAtSec: 1_800_003_600,
  signInProvider: 'google.com',
  issuer: 'https://securetoken.google.com/mungil-engine-prod',
  audience: 'mungil-engine-prod',
};
const activeAccount: FirebaseAccountStatus = {
  uid: identity.uid, disabled: false, emailVerified: true, validSince: 1_799_999_000,
};

async function runMiddleware(
  authorization: string | undefined,
  overrides: {
    projectId?: string;
    webApiKey?: string;
    account?: FirebaseAccountStatus;
    verifyError?: Error;
    lookupError?: Error;
  } = {},
) {
  const { res, state } = response();
  let nextCalled = false;
  const middleware = createFirebaseProviderVaultAuth({
    projectId: overrides.projectId ?? 'mungil-engine-prod',
    webApiKey: overrides.webApiKey ?? 'public-test-api-key',
    verifyToken: async () => {
      if (overrides.verifyError) throw overrides.verifyError;
      return identity;
    },
    lookupAccount: async () => {
      if (overrides.lookupError) throw overrides.lookupError;
      return overrides.account ?? activeAccount;
    },
    now: () => 1_800_000_100_000,
  });
  await middleware(request(authorization), res, (() => { nextCalled = true; }) as NextFunction);
  return { state, nextCalled };
}

test('Firebase Provider Vault middleware accepts only verified, active, non-revoked Firebase users', async () => {
  const result = await runMiddleware(`Bearer ${MOCK_FIREBASE_ID_TOKEN}`);
  assert.equal(result.nextCalled, true);
  assert.deepEqual(result.state.locals.firebaseProviderVaultPrincipal, {
    kind: 'firebase-user',
    uid: identity.uid,
    email: identity.email,
    authTime: identity.authTimeSec,
    tokenExpiresAt: identity.expiresAtSec,
  });
});

test('Firebase Provider Vault middleware rejects missing, malformed and oversized bearer tokens', async () => {
  for (const header of [undefined, 'Basic abc', 'Bearer abc extra', 'Bearer test-mungil-service-token', `Bearer ${'a'.repeat(16_385)}`]) {
    const result = await runMiddleware(header);
    assert.equal(result.nextCalled, false);
    assert.equal(result.state.status, 401);
  }
});

test('Firebase Provider Vault middleware rejects a different account, disabled user and unverified email', async () => {
  for (const account of [
    { ...activeAccount, uid: 'other-user' },
    { ...activeAccount, disabled: true },
    { ...activeAccount, emailVerified: false },
  ]) {
    const result = await runMiddleware(`Bearer ${MOCK_FIREBASE_ID_TOKEN}`, { account });
    assert.equal(result.nextCalled, false);
    assert.equal(result.state.status, 401);
  }
});

test('Firebase Provider Vault middleware rejects revoked sessions at validSince boundary', async () => {
  const result = await runMiddleware(`Bearer ${MOCK_FIREBASE_ID_TOKEN}`, {
    account: { ...activeAccount, validSince: identity.authTimeSec + 1 },
  });
  assert.equal(result.nextCalled, false);
  assert.equal(result.state.status, 401);
});

test('Firebase Provider Vault middleware distinguishes invalid bearer tokens from JWKS outages', async () => {
  const invalid = await runMiddleware('Bearer test-mungil-service-token', {
    verifyError: new Error('Firebase ID token is malformed.'),
  });
  assert.equal(invalid.nextCalled, false);
  assert.equal(invalid.state.status, 401);
  const outage = await runMiddleware(`Bearer ${MOCK_FIREBASE_ID_TOKEN}`, {
    verifyError: new Error('Firebase signing-key endpoint returned HTTP 503.'),
  });
  assert.equal(outage.nextCalled, false);
  assert.equal(outage.state.status, 503);
});

test('Firebase Provider Vault middleware fails closed for missing config and validation outages', async () => {
  const missing = await runMiddleware(`Bearer ${MOCK_FIREBASE_ID_TOKEN}`, { webApiKey: '' });
  assert.equal(missing.nextCalled, false);
  assert.equal(missing.state.status, 503);
  const verifierOutage = await runMiddleware(`Bearer ${MOCK_FIREBASE_ID_TOKEN}`, { verifyError: new Error('JWKS offline') });
  assert.equal(verifierOutage.nextCalled, false);
  assert.equal(verifierOutage.state.status, 503);
  const lookupOutage = await runMiddleware(`Bearer ${MOCK_FIREBASE_ID_TOKEN}`, { lookupError: new Error('Auth lookup offline') });
  assert.equal(lookupOutage.nextCalled, false);
  assert.equal(lookupOutage.state.status, 503);
});

test('Firebase account lookup rejects malformed account status and bounds response size', async () => {
  const malformedFetch: typeof fetch = async () => new Response(JSON.stringify({
    users: [{ localId: identity.uid, disabled: false, emailVerified: true }],
  }));
  await assert.rejects(
    () => lookupFirebaseAccountStatus('token', { webApiKey: 'test-key', fetchImpl: malformedFetch }),
    /incomplete/,
  );
  const oversizedFetch: typeof fetch = async () => new Response('x'.repeat(40_000));
  await assert.rejects(
    () => lookupFirebaseAccountStatus('token', { webApiKey: 'test-key', fetchImpl: oversizedFetch }),
    /size limit/,
  );
});

test('Firebase account lookup returns only the minimal status needed for revocation checks', async () => {
  const fetchImpl: typeof fetch = async (_input, init) => {
    assert.equal(init?.method, 'POST');
    const body = JSON.parse(String(init?.body)) as { idToken: string };
    assert.equal(body.idToken, 'sensitive-token');
    return new Response(JSON.stringify({
      users: [{
        localId: identity.uid,
        disabled: false,
        emailVerified: true,
        validSince: String(activeAccount.validSince),
        email: identity.email,
        passwordHash: 'must-not-escape',
      }],
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const result = await lookupFirebaseAccountStatus('sensitive-token', { webApiKey: 'test-key', fetchImpl });
  assert.deepEqual(result, activeAccount);
});
