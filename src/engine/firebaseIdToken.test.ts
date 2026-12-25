import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import test from 'node:test';
import {
  FirebaseIdTokenVerifier,
  FirebaseTokenVerificationError,
  InMemoryFirebaseRevocationStore,
  UpstashFirebaseRevocationStore,
  lookupFirebaseAccountStatus,
  type FirebaseAccountStatus,
} from './firebaseIdToken.ts';

function toBase64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function createSignedFirebaseJwt(input: {
  privateKey: ReturnType<typeof generateKeyPairSync>['privateKey'];
  kid: string;
  alg?: string;
  payload: Record<string, unknown>;
}): string {
  const header = toBase64Url(JSON.stringify({ alg: input.alg ?? 'RS256', kid: input.kid, typ: 'JWT' }));
  const payload = toBase64Url(JSON.stringify(input.payload));
  const signingInput = Buffer.from(`${header}.${payload}`, 'ascii');
  const signature = sign('RSA-SHA256', signingInput, input.privateKey);
  return `${header}.${payload}.${toBase64Url(signature)}`;
}

function makeTestRsaKeypair(kid: string) {
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = pair.publicKey.export({ format: 'jwk' });
  return {
    privateKey: pair.privateKey,
    jwk: { ...jwk, kid, alg: 'RS256', use: 'sig' },
  };
}

test('FirebaseIdTokenVerifier validates valid RS256 token against project JWKS', async () => {
  const key1 = makeTestRsaKeypair('kid-1');
  let nowSec = 1_800_000_000;
  let jwksFetches = 0;

  const verifier = new FirebaseIdTokenVerifier({
    projectId: 'ace-catcher-n9brs',
    nowMs: () => nowSec * 1000,
    fetchImpl: async () => {
      jwksFetches += 1;
      return new Response(JSON.stringify({ keys: [key1.jwk] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' },
      });
    },
  });

  const token = createSignedFirebaseJwt({
    privateKey: key1.privateKey,
    kid: 'kid-1',
    payload: {
      iss: 'https://securetoken.google.com/ace-catcher-n9brs',
      aud: 'ace-catcher-n9brs',
      sub: 'alice_uid_01',
      user_id: 'alice_uid_01',
      email: 'alice@example.com',
      email_verified: true,
      iat: nowSec - 10,
      auth_time: nowSec - 10,
      exp: nowSec + 3600,
      firebase: { sign_in_provider: 'google.com' },
    },
  });

  const verified = await verifier.verifyIdToken(token);
  assert.equal(verified.uid, 'alice_uid_01');
  assert.equal(verified.email, 'alice@example.com');
  assert.equal(verified.emailVerified, true);
  assert.equal(verified.signInProvider, 'google.com');
  assert.equal(jwksFetches, 1);

  // Subsequent verification hits cached JWKS without refetching.
  const verifiedCached = await verifier.verifyIdToken(token);
  assert.equal(verifiedCached.uid, 'alice_uid_01');
  assert.equal(jwksFetches, 1);
});

test('FirebaseIdTokenVerifier rejects expired, wrong-project, wrong-alg, unverified email, and bad signature tokens', async () => {
  const key1 = makeTestRsaKeypair('kid-1');
  const otherKey = makeTestRsaKeypair('kid-1');
  const nowSec = 1_800_000_000;

  const verifier = new FirebaseIdTokenVerifier({
    projectId: 'ace-catcher-n9brs',
    nowMs: () => nowSec * 1000,
    fetchImpl: async () => new Response(JSON.stringify({ keys: [key1.jwk] }), { status: 200 }),
  });

  const validClaims = {
    iss: 'https://securetoken.google.com/ace-catcher-n9brs',
    aud: 'ace-catcher-n9brs',
    sub: 'alice_uid_01',
    email_verified: true,
    iat: nowSec - 20,
    auth_time: nowSec - 20,
    exp: nowSec + 600,
  };

  // Expired
  await assert.rejects(
    () => verifier.verifyIdToken(createSignedFirebaseJwt({
      privateKey: key1.privateKey,
      kid: 'kid-1',
      payload: { ...validClaims, exp: nowSec - 30 },
    })),
    (err) => err instanceof FirebaseTokenVerificationError && err.code === 'FIREBASE_TOKEN_EXPIRED' && err.status === 401,
  );

  // Wrong project audience
  await assert.rejects(
    () => verifier.verifyIdToken(createSignedFirebaseJwt({
      privateKey: key1.privateKey,
      kid: 'kid-1',
      payload: { ...validClaims, aud: 'other-project' },
    })),
    (err) => err instanceof FirebaseTokenVerificationError && err.code === 'FIREBASE_TOKEN_WRONG_AUDIENCE' && err.status === 401,
  );

  // Wrong issuer
  await assert.rejects(
    () => verifier.verifyIdToken(createSignedFirebaseJwt({
      privateKey: key1.privateKey,
      kid: 'kid-1',
      payload: { ...validClaims, iss: 'https://accounts.google.com' },
    })),
    (err) => err instanceof FirebaseTokenVerificationError && err.code === 'FIREBASE_TOKEN_WRONG_ISSUER' && err.status === 401,
  );

  // Signed by wrong private key
  await assert.rejects(
    () => verifier.verifyIdToken(createSignedFirebaseJwt({
      privateKey: otherKey.privateKey,
      kid: 'kid-1',
      payload: validClaims,
    })),
    (err) => err instanceof FirebaseTokenVerificationError && err.code === 'FIREBASE_TOKEN_INVALID_SIGNATURE' && err.status === 401,
  );

  // Algorithm confusion blocked
  await assert.rejects(
    () => verifier.verifyIdToken(createSignedFirebaseJwt({
      privateKey: key1.privateKey,
      kid: 'kid-1',
      alg: 'none',
      payload: validClaims,
    })),
    (err) => err instanceof FirebaseTokenVerificationError && err.code === 'FIREBASE_TOKEN_INVALID_ALG',
  );

  // Unverified email rejected with 403
  await assert.rejects(
    () => verifier.verifyIdToken(createSignedFirebaseJwt({
      privateKey: key1.privateKey,
      kid: 'kid-1',
      payload: { ...validClaims, email_verified: false },
    })),
    (err) => err instanceof FirebaseTokenVerificationError && err.code === 'FIREBASE_EMAIL_UNVERIFIED' && err.status === 403,
  );
});

test('FirebaseIdTokenVerifier enforces revocation watermarks and fails closed on revocation outage', async () => {
  const key1 = makeTestRsaKeypair('kid-rev');
  let nowSec = 1_800_000_100;
  const revocationStore = new InMemoryFirebaseRevocationStore();

  const verifier = new FirebaseIdTokenVerifier({
    projectId: 'ace-catcher-n9brs',
    nowMs: () => nowSec * 1000,
    revocationStore,
    fetchImpl: async () => new Response(JSON.stringify({ keys: [key1.jwk] }), { status: 200 }),
  });

  const oldToken = createSignedFirebaseJwt({
    privateKey: key1.privateKey,
    kid: 'kid-rev',
    payload: {
      iss: 'https://securetoken.google.com/ace-catcher-n9brs',
      aud: 'ace-catcher-n9brs',
      sub: 'alice_uid_rev',
      email_verified: true,
      iat: nowSec - 50,
      auth_time: nowSec - 50,
      exp: nowSec + 1800,
    },
  });

  // Valid initially.
  await verifier.verifyIdToken(oldToken);

  // Revoke sessions at current timestamp.
  await revocationStore.revokeSessionsAtSec('alice_uid_rev', nowSec);

  // Token issued before/at revocation is rejected cleanly.
  await assert.rejects(
    () => verifier.verifyIdToken(oldToken),
    (err) => err instanceof FirebaseTokenVerificationError && err.code === 'FIREBASE_TOKEN_REVOKED' && err.status === 401,
  );

  // Freshly re-authenticated token after revocation watermark succeeds.
  nowSec += 5;
  const freshToken = createSignedFirebaseJwt({
    privateKey: key1.privateKey,
    kid: 'kid-rev',
    payload: {
      iss: 'https://securetoken.google.com/ace-catcher-n9brs',
      aud: 'ace-catcher-n9brs',
      sub: 'alice_uid_rev',
      email_verified: true,
      iat: nowSec,
      auth_time: nowSec,
      exp: nowSec + 1800,
    },
  });
  const freshVerified = await verifier.verifyIdToken(freshToken);
  assert.equal(freshVerified.uid, 'alice_uid_rev');

  // External revocation checker outage must fail closed with 503.
  const brokenVerifier = new FirebaseIdTokenVerifier({
    projectId: 'ace-catcher-n9brs',
    nowMs: () => nowSec * 1000,
    fetchImpl: async () => new Response(JSON.stringify({ keys: [key1.jwk] }), { status: 200 }),
    externalRevocationChecker: async () => {
      throw new Error('upstream auth unreachable');
    },
  });
  await assert.rejects(
    () => brokenVerifier.verifyIdToken(freshToken),
    (err) => err instanceof FirebaseTokenVerificationError && err.code === 'FIREBASE_REVOCATION_UNAVAILABLE' && err.status === 503,
  );
});


test('Firebase account lookup rejects malformed status, oversized bodies and inactive-token errors', async () => {
  const malformedFetch: typeof fetch = async () => new Response(JSON.stringify({
    users: [{ localId: 'firebase-user-123', disabled: false, emailVerified: true }],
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

  const disabledFetch: typeof fetch = async () => new Response(JSON.stringify({
    error: { message: 'USER_DISABLED' },
  }), { status: 400 });
  await assert.rejects(
    () => lookupFirebaseAccountStatus('token', { webApiKey: 'test-key', fetchImpl: disabledFetch }),
    (error) => Boolean(error && typeof error === 'object' && 'code' in error &&
      (error as { code?: unknown }).code === 'INVALID_ACCOUNT_TOKEN'),
  );
});

test('Firebase account lookup returns only bounded account status fields for revocation checks', async () => {
  const expected: FirebaseAccountStatus = {
    uid: 'firebase-user-123',
    disabled: false,
    emailVerified: true,
    validSince: 1_799_999_000,
  };
  const fetchImpl: typeof fetch = async (_input, init) => {
    assert.equal(init?.method, 'POST');
    const body = JSON.parse(String(init?.body)) as { idToken: string };
    assert.equal(body.idToken, 'sensitive-token');
    return new Response(JSON.stringify({
      users: [{
        localId: expected.uid,
        disabled: expected.disabled,
        emailVerified: expected.emailVerified,
        validSince: String(expected.validSince),
        email: 'private@example.test',
        passwordHash: 'must-not-escape',
      }],
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const result = await lookupFirebaseAccountStatus('sensitive-token', { webApiKey: 'test-key', fetchImpl });
  assert.deepEqual(result, expected);
});


test('Upstash Firebase revocation watermark advances atomically under concurrent writes', async () => {
  const values = new Map<string, string>();
  const commands: string[][] = [];
  const fetchImpl: typeof fetch = async (_input, init) => {
    const command = JSON.parse(String(init?.body ?? '[]')) as string[];
    commands.push(command);
    const op = String(command[0] ?? '').toUpperCase();
    if (op === 'EVAL') {
      const key = command[3] ?? '';
      const requested = Number(command[4]);
      const current = values.has(key) ? Number(values.get(key)) : null;
      const next = current === null ? requested : Math.max(current, requested);
      values.set(key, String(next));
      return new Response(JSON.stringify({ result: next }), { status: 200 });
    }
    if (op === 'GET') {
      return new Response(JSON.stringify({ result: values.get(command[1] ?? '') ?? null }), { status: 200 });
    }
    if (op === 'PING') {
      return new Response(JSON.stringify({ result: 'PONG' }), { status: 200 });
    }
    return new Response(JSON.stringify({ error: 'unsupported command' }), { status: 400 });
  };

  const store = new UpstashFirebaseRevocationStore({
    url: 'https://redis.example.com',
    token: 'redis_test_token_0123456789',
    fetchImpl,
  });

  await Promise.all([
    store.revokeSessionsAtSec('firebase_uid_race', 1_800_000_200),
    store.revokeSessionsAtSec('firebase_uid_race', 1_800_000_100),
    store.revokeSessionsAtSec('firebase_uid_race', 1_800_000_300),
  ]);

  assert.equal(await store.getRevokedBeforeSec('firebase_uid_race'), 1_800_000_300);
  assert.equal(commands.filter((command) => command[0] === 'EVAL').length, 3);
  assert.equal(commands.filter((command) => command[0] === 'SET').length, 0);

  // Corrupt persisted state must not be interpreted as "no revocation".
  const storedKey = [...values.keys()][0]!;
  values.set(storedKey, 'not-a-timestamp');
  await assert.rejects(
    () => store.getRevokedBeforeSec('firebase_uid_race'),
    (error) => error instanceof FirebaseTokenVerificationError &&
      error.code === 'FIREBASE_REVOCATION_UNAVAILABLE' && error.status === 503,
  );
});
