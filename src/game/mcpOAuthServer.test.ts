import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  InMemoryMcpOAuthStore,
  McpOAuthAuthorizationServer,
  UpstashMcpOAuthStore,
  parseCookieHeader,
  renderOAuthCallbackHtml,
  verifyPkceS256,
} from '../engine/mcpOAuthServer.ts';

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function makePkcePair(verifier: string) {
  return {
    verifier,
    challenge: crypto.createHash('sha256').update(verifier, 'utf8').digest('base64url'),
  };
}

test('McpOAuthAuthorizationServer publishes RFC 9728 / RFC 8414 metadata and registers public/confidential clients', async () => {
  const server = new McpOAuthAuthorizationServer(new InMemoryMcpOAuthStore());
  const issuer = 'https://studio.example.com';

  const prm = server.getProtectedResourceMetadata(issuer);
  assert.equal(prm.resource, 'https://studio.example.com/api/mcp');
  assert.deepEqual(prm.authorization_servers, ['https://studio.example.com']);

  const asm = server.getAuthorizationServerMetadata(issuer);
  assert.equal(asm.issuer, issuer);
  assert.deepEqual(asm.code_challenge_methods_supported, ['S256']);
  assert.equal(asm.jwks_uri, 'https://studio.example.com/oauth/jwks');

  // Reject wildcard / non-loopback http redirect URIs
  const badReg = await server.registerClient({ redirectUris: ['http://evil.example.com/cb'] });
  assert.equal(badReg.ok, false);

  const pubReg = await server.registerClient({
    clientName: 'MCP Test CLI',
    redirectUris: ['http://127.0.0.1:4100/callback'],
    tokenEndpointAuthMethod: 'none',
    scope: 'openid mcp:tools',
  });
  assert.equal(pubReg.ok, true);
  if (pubReg.ok) {
    assert.equal(pubReg.client.client_secret, undefined);
    assert.equal(pubReg.client.token_endpoint_auth_method, 'none');
  }

  const confReg = await server.registerClient({
    clientName: 'Confidential MCP Bridge',
    redirectUris: ['https://bridge.example.com/cb'],
    tokenEndpointAuthMethod: 'client_secret_basic',
  });
  assert.equal(confReg.ok, true);
  if (confReg.ok) {
    assert.ok(confReg.client.client_secret?.startsWith('mungil_sec_'));
  }
});

test('OAuth 2.1 enforces S256 PKCE, revokes token family on auth-code or refresh replay, and enforces scope & key rotation', async () => {
  const now = 1_700_000_000_000;
  const server = new McpOAuthAuthorizationServer(new InMemoryMcpOAuthStore(now));
  const issuer = 'https://studio.example.com';

  const reg = await server.registerClient(
    {
      clientName: 'PKCE Client',
      redirectUris: ['https://app.example.com/oauth/cb'],
      tokenEndpointAuthMethod: 'client_secret_post',
      scope: 'openid mcp:tools mcp:resources',
    },
    now,
  );
  assert.equal(reg.ok, true);
  if (!reg.ok) return;

  const pkce = makePkcePair('verifier_secret_value_with_at_least_43_characters_12345');
  assert.equal(verifyPkceS256(pkce.verifier, pkce.challenge), true);

  // Reject plain PKCE method
  const plainRejected = await server.validateAuthorizeRequest(
    {
      responseType: 'code',
      clientId: reg.client.client_id,
      redirectUri: 'https://app.example.com/oauth/cb',
      codeChallenge: pkce.challenge,
      codeChallengeMethod: 'plain',
      state: 'state_abcdef_1234',
      scope: 'openid mcp:tools',
    },
    issuer,
  );
  assert.equal(plainRejected.ok, false);

  const authCheck = await server.validateAuthorizeRequest(
    {
      responseType: 'code',
      clientId: reg.client.client_id,
      redirectUri: 'https://app.example.com/oauth/cb',
      codeChallenge: pkce.challenge,
      codeChallengeMethod: 'S256',
      state: 'state_abcdef_1234',
      scope: 'openid mcp:tools',
      nonce: 'nonce_12345678',
      resource: `${issuer}/api/mcp///`,
    },
    issuer,
  );
  assert.equal(authCheck.ok, true);

  const oversizedResource = await server.validateAuthorizeRequest(
    {
      responseType: 'code',
      clientId: reg.client.client_id,
      redirectUri: 'https://app.example.com/oauth/cb',
      codeChallenge: pkce.challenge,
      codeChallengeMethod: 'S256',
      state: 'state_abcdef_1234',
      scope: 'openid mcp:tools',
      resource: `${issuer}/api/mcp${'/'.repeat(10_000)}`,
    },
    issuer,
  );
  assert.equal(oversizedResource.ok, false);
  if (!authCheck.ok) return;

  const authCode = await server.issueAuthorizationCode(
    authCheck.auth,
    {
      sub: 'google:12345',
      email: 'dev@example.com',
      emailVerified: true,
      name: 'Dev User',
      provider: 'google-oidc',
      authenticatedAtMs: now,
    },
    issuer,
    now,
  );

  const rejectedVerifier = await server.exchangeAuthorizationCode({
    code: authCode,
    clientId: reg.client.client_id,
    clientSecret: reg.client.client_secret,
    redirectUri: 'https://app.example.com/oauth/cb',
    codeVerifier: 'wrong_verifier_value_that_is_long_enough_to_pass_shape_check_123',
    issuer,
    nowMs: now + 900,
  });
  assert.equal(rejectedVerifier.ok, false);

  // A rejected PKCE attempt must not consume a code before its bindings validate.
  const firstExchange = await server.exchangeAuthorizationCode({
    code: authCode,
    clientId: reg.client.client_id,
    clientSecret: reg.client.client_secret,
    redirectUri: 'https://app.example.com/oauth/cb',
    codeVerifier: pkce.verifier,
    issuer,
    nowMs: now + 1000,
  });
  assert.equal(firstExchange.ok, true);
  if (!firstExchange.ok) return;
  assert.ok(firstExchange.tokens.id_token);

  // Verify ES256 access token and scope checks
  const verifiedTool = await server.verifyAccessToken(firstExchange.tokens.access_token, {
    expectedIssuer: issuer,
    expectedAudience: `${issuer}/api/mcp`,
    requiredScope: 'mcp:tools',
    nowMs: now + 2000,
  });
  assert.equal(verifiedTool.ok, true);

  const insufficientScope = await server.verifyAccessToken(firstExchange.tokens.access_token, {
    expectedIssuer: issuer,
    requiredScope: 'mcp:prompts',
    nowMs: now + 2000,
  });
  assert.equal(insufficientScope.ok, false);
  if (!insufficientScope.ok) assert.equal(insufficientScope.status, 403);

  // Rotate ES256 signing key with grace window; old token stays valid until grace expires
  const rotatedKeys = await server.rotateSigningKeys(60_000, now + 3000);
  assert.equal(rotatedKeys.retainedKids.length, 2);
  assert.equal(
    (
      await server.verifyAccessToken(firstExchange.tokens.access_token, {
        expectedIssuer: issuer,
        nowMs: now + 4000,
      })
    ).ok,
    true,
  );

  // Refresh token rotation
  const refreshed = await server.refreshAccessToken({
    refreshToken: firstExchange.tokens.refresh_token,
    clientId: reg.client.client_id,
    clientSecret: reg.client.client_secret,
    issuer,
    nowMs: now + 5000,
  });
  assert.equal(refreshed.ok, true);
  if (!refreshed.ok) return;

  // Replay consumed refresh token -> revokes entire token family
  const replayRefresh = await server.refreshAccessToken({
    refreshToken: firstExchange.tokens.refresh_token,
    clientId: reg.client.client_id,
    clientSecret: reg.client.client_secret,
    issuer,
    nowMs: now + 6000,
  });
  assert.equal(replayRefresh.ok, false);
  const revokedAfterReplay = await server.verifyAccessToken(refreshed.tokens.access_token, {
    expectedIssuer: issuer,
    nowMs: now + 7000,
  });
  assert.equal(revokedAfterReplay.ok, false);

  // Client secret rotation with grace window
  const rotSec = await server.rotateClientCredentials(reg.client.client_id, {
    graceWindowMs: 30_000,
    nowMs: now + 8000,
  });
  assert.equal(rotSec.ok, true);
  if (rotSec.ok) {
    assert.equal((await server.authenticateClient(reg.client.client_id, reg.client.client_secret, now + 9000)).ok, true);
    assert.equal((await server.authenticateClient(reg.client.client_id, rotSec.clientSecret, now + 9000)).ok, true);
    assert.equal((await server.authenticateClient(reg.client.client_id, reg.client.client_secret, now + 45_000)).ok, false);
  }
});

test('Google OIDC callback verifies state cookie binding, RS256 ID token signature, and OIDC nonce', async () => {
  const prevId = process.env['GOOGLE_CLIENT_ID'];
  const prevSec = process.env['GOOGLE_CLIENT_SECRET'];
  process.env['GOOGLE_CLIENT_ID'] = 'test-google-client-id.apps.googleusercontent.com';
  process.env['GOOGLE_CLIENT_SECRET'] = 'test-google-client-secret-value';

  try {
    const server = new McpOAuthAuthorizationServer(new InMemoryMcpOAuthStore());
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const pubJwk = { ...(publicKey.export({ format: 'jwk' }) as Record<string, unknown>), kid: 'goog_test_k1', alg: 'RS256', use: 'sig' };

    const authReq = await server.createGoogleOidcAuthRequest({ fallbackPort: 3000 });
    assert.equal(authReq.ok, true);
    if (!authReq.ok) return;

    const nowSec = Math.floor(Date.now() / 1000);
    const idPayload = {
      iss: 'https://accounts.google.com',
      aud: process.env['GOOGLE_CLIENT_ID'],
      sub: 'goog_user_999',
      email: 'player@example.com',
      email_verified: true,
      name: 'Player One',
      nonce: authReq.oidcNonce,
      iat: nowSec,
      exp: nowSec + 300,
    };
    const headerB64 = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'goog_test_k1' }));
    const payloadB64 = b64url(JSON.stringify(idPayload));
    const signingInput = `${headerB64}.${payloadB64}`;
    const sig = crypto.sign('sha256', Buffer.from(signingInput, 'utf8'), privateKey);
    const fakeIdToken = `${signingInput}.${sig.toString('base64url')}`;

    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === 'https://oauth2.googleapis.com/token') {
        return new Response(JSON.stringify({ id_token: fakeIdToken, access_token: 'goog_at' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('{}', { status: 404 });
    };

    // A wrong browser cookie must fail without consuming the valid pending state.
    const badNonce = await server.completeGoogleCallback({
      code: 'goog_auth_code_1',
      state: authReq.state,
      cookieNonce: 'wrong_cookie_nonce',
      fetchImpl: mockFetch,
      jwksOverride: [pubJwk],
    });
    assert.equal(badNonce.ok, false);

    // The legitimate callback can still consume that same state with its bound cookie.
    const validAfterRejectedCookie = await server.completeGoogleCallback({
      code: 'goog_auth_code_1_retry',
      state: authReq.state,
      cookieNonce: authReq.cookieNonce,
      fetchImpl: mockFetch,
      jwksOverride: [pubJwk],
    });
    assert.equal(validAfterRejectedCookie.ok, true);
    if (validAfterRejectedCookie.ok) await server.deleteSession(validAfterRejectedCookie.sessionId);

    // A successfully consumed state cannot be reused.
    const replayedState = await server.completeGoogleCallback({
      code: 'goog_auth_code_replay',
      state: authReq.state,
      cookieNonce: authReq.cookieNonce,
      fetchImpl: mockFetch,
      jwksOverride: [pubJwk],
    });
    assert.equal(replayedState.ok, false);

    // Issue a fresh request for the next full valid flow.
    const authReq2 = await server.createGoogleOidcAuthRequest({ fallbackPort: 3000 });
    assert.equal(authReq2.ok, true);
    if (!authReq2.ok) return;
    const header2 = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'goog_test_k1' }));
    const payload2 = b64url(JSON.stringify({ ...idPayload, nonce: authReq2.oidcNonce }));
    const input2 = `${header2}.${payload2}`;
    const idToken2 = `${input2}.${crypto.sign('sha256', Buffer.from(input2, 'utf8'), privateKey).toString('base64url')}`;

    const okCb = await server.completeGoogleCallback({
      code: 'goog_auth_code_2',
      state: authReq2.state,
      cookieNonce: authReq2.cookieNonce,
      fetchImpl: async () =>
        new Response(JSON.stringify({ id_token: idToken2 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      jwksOverride: [pubJwk],
    });
    assert.equal(okCb.ok, true);
    if (okCb.ok) {
      assert.equal(okCb.user.sub, 'google:goog_user_999');
      assert.equal(okCb.user.email, 'player@example.com');
      assert.ok(await server.getSession(okCb.sessionId));
      await server.deleteSession(okCb.sessionId);
      assert.equal(await server.getSession(okCb.sessionId), null);
    }

    assert.deepEqual(parseCookieHeader('oauth_state_nonce=abc; oauth_session=xyz%3D1'), {
      oauth_state_nonce: 'abc',
      oauth_session: 'xyz=1',
    });
    const html = renderOAuthCallbackHtml(true);
    assert.ok(html.includes('window.opener.postMessage'));
    assert.ok(html.includes('OAUTH_AUTH_SUCCESS'));
  } finally {
    if (prevId !== undefined) process.env['GOOGLE_CLIENT_ID'] = prevId;
    else delete process.env['GOOGLE_CLIENT_ID'];
    if (prevSec !== undefined) process.env['GOOGLE_CLIENT_SECRET'] = prevSec;
    else delete process.env['GOOGLE_CLIENT_SECRET'];
  }
});

test('Upstash OAuth state store encrypts state payloads with AAD and atomically consumes them across instances', async () => {
  const redis = new Map<string, string>();
  const serverNow = Date.now();
  const fetchImpl: typeof fetch = async (_input, init) => {
    const command = JSON.parse(String(init?.body)) as unknown[];
    let result: unknown = null;
    if (command[0] === 'EVAL') {
      const script = String(command[1]);
      const key = String(command[3]);
      if (script.includes('doc.expiresAtMs = nowMs + ttlMs')) {
        if (redis.has(key)) result = null;
        else {
          const doc = JSON.parse(String(command[4])) as Record<string, unknown>;
          doc.expiresAtMs = serverNow + Number(command[5]);
          redis.set(key, JSON.stringify(doc));
          result = 'OK';
        }
      } else {
        const nonceHash = String(command[4]);
        const raw = redis.get(key);
        if (!raw) result = [0];
        else {
          const stored = JSON.parse(raw) as { nonceHash: string };
          if (stored.nonceHash !== nonceHash) result = [0];
          else {
            redis.delete(key);
            result = [1, raw];
          }
        }
      }
    } else {
      return new Response(JSON.stringify({ error: 'unsupported' }), { status: 400 });
    }
    return new Response(JSON.stringify({ result }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const options = {
    url: 'https://redis.example.com',
    token: 'test-upstash-token-long-enough',
    encryptionKey: 'a'.repeat(64),
    fetchImpl,
  };
  const writer = new UpstashMcpOAuthStore(options);
  const reader = new UpstashMcpOAuthStore(options);
  const state = 'b'.repeat(64);
  const cookieNonce = 'c'.repeat(64);
  const nonceHash = crypto.createHash('sha256').update(cookieNonce).digest('hex');
  const pending = {
    nonceHash,
    oidcNonce: 'private-oidc-nonce',
    codeVerifier: 'private-code-verifier',
    expiresAtMs: serverNow + 600_000,
    pendingMcpAuth: {
      clientId: 'client-test',
      redirectUri: 'https://client.example/callback',
      codeChallenge: 'd'.repeat(43),
      codeChallengeMethod: 'S256' as const,
      scope: 'openid mcp:tools',
      state: 'client-state',
    },
  };
  await writer.putPendingGoogleState(state, pending, 600_000);
  assert.equal(redis.size, 1);
  const storedValue = Array.from(redis.values())[0]!;
  assert.equal(storedValue.includes(pending.oidcNonce), false);
  assert.equal(storedValue.includes(pending.codeVerifier), false);

  assert.equal(await reader.consumePendingGoogleState(state, 'f'.repeat(64)), null);
  assert.equal(redis.size, 1, 'invalid cookie nonce must not consume state');

  const consumed = await reader.consumePendingGoogleState(state, nonceHash);
  assert.deepEqual(consumed, pending);
  assert.equal(redis.size, 0);
  assert.equal(await writer.consumePendingGoogleState(state, nonceHash), null, 'state is single-use after restart/replica handoff');

  const concurrentState = 'e'.repeat(64);
  await writer.putPendingGoogleState(concurrentState, pending, 600_000);
  const results = await Promise.all(
    Array.from({ length: 20 }, () => reader.consumePendingGoogleState(concurrentState, nonceHash)),
  );
  assert.equal(results.filter(Boolean).length, 1, 'exactly one concurrent consumer may win');
});

test('signing-key rotation never evicts an unexpired verification key', async () => {
  const now = 1_800_000_000_000;
  const server = new McpOAuthAuthorizationServer(new InMemoryMcpOAuthStore(now));
  const initialKid = (await server.getActiveSigningKey(now)).kid;

  const first = await server.rotateSigningKeys(60_000, now + 1_000);
  const second = await server.rotateSigningKeys(60_000, now + 2_000);
  const third = await server.rotateSigningKeys(60_000, now + 3_000);

  assert.equal(third.retainedKids.length, 4);
  assert.ok(third.retainedKids.includes(initialKid));
  assert.ok(first.retainedKids.every((kid) => third.retainedKids.includes(kid)));
  await assert.rejects(
    () => server.rotateSigningKeys(60_000, now + 4_000),
    /retained key limit reached/,
  );

  // A rejected rotation must not mutate the active key or unexpired JWKS set.
  assert.equal((await server.getActiveSigningKey(now + 4_000)).kid, third.activeKid);
  assert.deepEqual(
    (await server.getJwks(now + 4_000)).keys.map((key) => key['kid']).sort(),
    third.retainedKids.slice().sort(),
  );

  // After the grace period, expired keys can be pruned and rotation resumes.
  const resumed = await server.rotateSigningKeys(60_000, now + 65_000);
  assert.equal(resumed.retainedKids.length, 2);
  assert.ok(resumed.retainedKids.includes(resumed.activeKid));
  assert.ok(second.activeKid !== resumed.activeKid);
});
