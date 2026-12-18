import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  clearFirebaseIdTokenJwksCacheForTests,
  verifyFirebaseIdToken,
  type VerifyFirebaseIdTokenOptions,
} from './firebaseIdToken.ts';

const PROJECT_ID = 'mungil-engine-prod';
const NOW_MS = 1_800_000_000_000;
const NOW_SEC = Math.floor(NOW_MS / 1000);
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = {
  ...(publicKey.export({ format: 'jwk' }) as Record<string, unknown>),
  kid: 'firebase-test-key',
  use: 'sig',
  alg: 'RS256',
};

function makeToken(overrides: Record<string, unknown> = {}, headerOverrides: Record<string, unknown> = {}): string {
  const header = { alg: 'RS256', kid: 'firebase-test-key', typ: 'JWT', ...headerOverrides };
  const payload = {
    iss: `https://securetoken.google.com/${PROJECT_ID}`,
    aud: PROJECT_ID,
    sub: 'firebase-user-123',
    iat: NOW_SEC - 60,
    exp: NOW_SEC + 3300,
    auth_time: NOW_SEC - 120,
    email: 'user@example.test',
    email_verified: true,
    firebase: { sign_in_provider: 'google.com' },
    ...overrides,
  };
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const signingInput = `${encode(header)}.${encode(payload)}`;
  const signature = crypto.sign('RSA-SHA256', Buffer.from(signingInput), privateKey).toString('base64url');
  return `${signingInput}.${signature}`;
}

const options: VerifyFirebaseIdTokenOptions = { projectId: PROJECT_ID, nowMs: NOW_MS, jwksOverride: [jwk] };

test('Firebase ID token verifies signature, project claims and returns minimal identity', async () => {
  const identity = await verifyFirebaseIdToken(makeToken(), options);
  assert.deepEqual(identity, {
    uid: 'firebase-user-123',
    email: 'user@example.test',
    emailVerified: true,
    authTime: NOW_SEC - 120,
    issuedAt: NOW_SEC - 60,
    expiresAt: NOW_SEC + 3300,
    signInProvider: 'google.com',
  });
});

test('Firebase ID token rejects invalid signatures', async () => {
  const token = makeToken();
  const parts = token.split('.');
  const tampered = `${parts[0]}.${parts[1]}.${Buffer.alloc(256, 1).toString('base64url')}`;
  await assert.rejects(() => verifyFirebaseIdToken(tampered, options), /signature is invalid/);
});

test('Firebase ID token rejects issuer and audience substitution', async () => {
  await assert.rejects(() => verifyFirebaseIdToken(makeToken({ iss: 'https://securetoken.google.com/other-project' }), options), /issuer/);
  await assert.rejects(() => verifyFirebaseIdToken(makeToken({ aud: 'other-project' }), options), /audience/);
});

test('Firebase ID token rejects expired, future-issued and overlong tokens', async () => {
  await assert.rejects(() => verifyFirebaseIdToken(makeToken({ exp: NOW_SEC - 120 }), options), /expired/);
  await assert.rejects(() => verifyFirebaseIdToken(makeToken({ iat: NOW_SEC + 300 }), options), /time bounds/);
  await assert.rejects(() => verifyFirebaseIdToken(makeToken({ exp: NOW_SEC + 7200 }), options), /time bounds/);
});

test('Firebase ID token rejects unverified email and invalid subject', async () => {
  await assert.rejects(() => verifyFirebaseIdToken(makeToken({ email_verified: false }), options), /verified/);
  await assert.rejects(() => verifyFirebaseIdToken(makeToken({ sub: '' }), options), /subject/);
  await assert.rejects(() => verifyFirebaseIdToken(makeToken({ sub: 'x'.repeat(129) }), options), /subject/);
});

test('Firebase ID token rejects authentication time after token issuance', async () => {
  await assert.rejects(
    () => verifyFirebaseIdToken(makeToken({ auth_time: NOW_SEC }), options),
    /time bounds/,
  );
  await assert.rejects(
    () => verifyFirebaseIdToken(makeToken({ auth_time: 0 }), options),
    /time bounds/,
  );
});

test('Firebase ID token rejects unsupported algorithms and unexpected header claims', async () => {
  await assert.rejects(() => verifyFirebaseIdToken(makeToken({}, { alg: 'HS256' }), options), /header/);
  await assert.rejects(() => verifyFirebaseIdToken(makeToken({}, { crit: ['b64'] }), options), /header/);
});

test('Firebase ID token rejects malformed tokens and project configuration', async () => {
  await assert.rejects(() => verifyFirebaseIdToken('not-a-jwt', options), /malformed/);
  await assert.rejects(() => verifyFirebaseIdToken(makeToken(), { ...options, projectId: 'invalid project' }), /project ID/);
});

test('Firebase ID token rejects unknown signing keys instead of falling back', async () => {
  const token = makeToken({}, { kid: 'unknown-key' });
  await assert.rejects(() => verifyFirebaseIdToken(token, options), /signing key was not found/);
});

test('Firebase ID token fetches bounded JWKS and caches signing keys', async () => {
  clearFirebaseIdTokenJwksCacheForTests();
  let calls = 0;
  const fetchImpl: typeof fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({ keys: [jwk] }), {
      status: 200,
      headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' },
    });
  };
  const fetchOptions = { projectId: PROJECT_ID, nowMs: NOW_MS, fetchImpl };
  await verifyFirebaseIdToken(makeToken(), fetchOptions);
  await verifyFirebaseIdToken(makeToken(), fetchOptions);
  assert.equal(calls, 1);
  clearFirebaseIdTokenJwksCacheForTests();
});

test('Firebase ID token fails closed when the signing-key endpoint is unavailable', async () => {
  clearFirebaseIdTokenJwksCacheForTests();
  const fetchImpl: typeof fetch = async () => new Response('unavailable', { status: 503 });
  await assert.rejects(
    () => verifyFirebaseIdToken(makeToken(), { projectId: PROJECT_ID, nowMs: NOW_MS, fetchImpl }),
    /HTTP 503/,
  );
  clearFirebaseIdTokenJwksCacheForTests();
});

test('Firebase JWKS unknown-kid refresh is single-flight and cooldown bounded', async () => {
  clearFirebaseIdTokenJwksCacheForTests();
  let calls = 0;
  const fetchImpl: typeof fetch = async () => {
    calls += 1;
    // Yield once so concurrent verifications overlap the same network request.
    await new Promise((resolve) => setTimeout(resolve, 10));
    return new Response(JSON.stringify({ keys: [jwk] }), {
      status: 200,
      headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' },
    });
  };
  const fetchOptions = { projectId: PROJECT_ID, nowMs: NOW_MS, fetchImpl };
  const unknownKidToken = makeToken({}, { kid: 'attacker-controlled-unknown-kid' });

  const concurrent = await Promise.allSettled(
    Array.from({ length: 20 }, () => verifyFirebaseIdToken(unknownKidToken, fetchOptions)),
  );
  assert.equal(concurrent.length, 20);
  assert.ok(concurrent.every((result) => result.status === 'rejected'));
  assert.equal(calls, 2, 'one initial fetch and one shared forced refresh');

  await assert.rejects(
    () => verifyFirebaseIdToken(unknownKidToken, fetchOptions),
    /signing key was not found/,
  );
  assert.equal(calls, 2, 'unknown kids during cooldown must not trigger another fetch');
  clearFirebaseIdTokenJwksCacheForTests();
});

test('Firebase JWKS forced-refresh failure is covered by cooldown', async () => {
  clearFirebaseIdTokenJwksCacheForTests();
  let calls = 0;
  const fetchImpl: typeof fetch = async () => {
    calls += 1;
    if (calls === 1) {
      return new Response(JSON.stringify({ keys: [jwk] }), {
        status: 200,
        headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' },
      });
    }
    return new Response('temporarily unavailable', { status: 503 });
  };
  const fetchOptions = { projectId: PROJECT_ID, nowMs: NOW_MS, fetchImpl };
  const unknownKidToken = makeToken({}, { kid: 'rotated-or-unknown-key' });

  await assert.rejects(
    () => verifyFirebaseIdToken(unknownKidToken, fetchOptions),
    /HTTP 503/,
  );
  await assert.rejects(
    () => verifyFirebaseIdToken(unknownKidToken, fetchOptions),
    /signing key was not found/,
  );
  assert.equal(calls, 2, 'failed forced refresh must not be retried during cooldown');
  clearFirebaseIdTokenJwksCacheForTests();
});
