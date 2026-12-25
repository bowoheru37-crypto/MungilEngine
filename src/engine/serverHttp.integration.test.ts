import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { generateKeyPairSync, randomBytes, sign as signCrypto } from 'node:crypto';
import fs from 'node:fs';
import net, { type AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { InMemoryMcpOAuthStore, McpOAuthAuthorizationServer, OAUTH_SESSION_COOKIE_NAME } from './mcpOAuthServer.js';
import { FirebaseIdTokenVerifier, InMemoryFirebaseRevocationStore } from './firebaseIdToken.ts';
import { decryptProviderSecrets, parseProviderVaultKeyring } from './providerVaultCrypto.ts';
import { InMemoryProviderVaultServerStore } from './providerVaultStore.ts';

process.env.NODE_ENV = 'production';
process.env.VERCEL = '1';
process.env.PUBLIC_APP_ORIGIN = 'https://studio.example.com';
process.env.BACKEND_ALLOWED_ORIGINS = 'https://external.example';
delete process.env.MCP_ALLOWED_ORIGINS;
delete process.env.GEMINI_API_KEY;
delete process.env.GROQ_API_KEY;
delete process.env.CLOUDFLARE_API_TOKEN;
delete process.env.CLOUDFLARE_ACCOUNT_ID;
delete process.env.OPENROUTER_API_KEY;
delete process.env.NVIDIA_API_KEY;
delete process.env.COHERE_API_KEY;
delete process.env.META_MODEL_API_KEY;
delete process.env.META_API_KEY;
delete process.env.MODEL_API_KEY;
delete process.env.mungil_production_meta;
process.env.MUNGIL_API_TOKEN = 'test-mungil-http-api-token-2026-minimum-32-bytes';
delete process.env.MUNGIL_REDIS_REST_URL;
delete process.env.MUNGIL_REDIS_REST_TOKEN;
delete process.env.STABILITY_API_KEY;
delete process.env.STABLE_DIFFUSION_WEBUI_URL;
delete process.env.STABLE_DIFFUSION_WEBUI_USERNAME;
delete process.env.STABLE_DIFFUSION_WEBUI_PASSWORD;
delete process.env.COMFYUI_BASE_URL;
delete process.env.COMFYUI_WORKFLOW_JSON;
delete process.env.COMFYUI_NODE_MAP_JSON;
delete process.env.CLOUDFLARE_IMAGE_MODEL;

const testLogsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mungil-http-diag-'));
const { createApp } = await import('../../server');
const oauthServerForTests = new McpOAuthAuthorizationServer(new InMemoryMcpOAuthStore());
const app = await createApp({
  serveFrontend: false,
  diagnosticsLogDir: testLogsDir,
  oauthServer: oauthServerForTests,
});
const server = app.listen(0, '127.0.0.1');
await new Promise<void>((resolve, reject) => {
  server.once('listening', resolve);
  server.once('error', reject);
});
const address = server.address() as AddressInfo;
const baseUrl = `http://127.0.0.1:${address.port}`;

// Default authenticated test requests simulate the browser's post-OIDC session using the
// server-only test bearer token. Security regression cases call fetchWithoutTestAuth directly.
const fetchWithoutTestAuth = globalThis.fetch.bind(globalThis);
globalThis.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
  const target = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  if (!target.startsWith(baseUrl)) return fetchWithoutTestAuth(input, init);
  const requestUrl = new URL(target, baseUrl);
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
  const protectedPath = requestUrl.pathname === '/v1/generations' ||
    requestUrl.pathname.startsWith('/v1/generations/') ||
    requestUrl.pathname.startsWith('/api/ai/') ||
    requestUrl.pathname.startsWith('/api/images') ||
    requestUrl.pathname.startsWith('/api/diagnostics/logs') ||
    requestUrl.pathname === '/api/canonical/validate';
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  const origin = headers.get('origin');
  const token = process.env.MUNGIL_API_TOKEN;
  if (
    protectedPath &&
    method !== 'OPTIONS' &&
    (origin === 'https://studio.example.com' || origin === 'https://external.example') &&
    token &&
    !headers.has('authorization') &&
    !headers.has('cookie')
  ) {
    headers.set('Authorization', `Bearer ${token}`);
    return fetchWithoutTestAuth(input, { ...init, headers });
  }
  return fetchWithoutTestAuth(input, init);
};

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
  fs.rmSync(testLogsDir, { recursive: true, force: true });
});

test('strict offline-only mode blocks direct Gemini image, music, video, game and decision endpoints', async () => {
  const previous = process.env.MUNGIL_AI_OFFLINE_ONLY;
  process.env.MUNGIL_AI_OFFLINE_ONLY = 'true';
  try {
    const cases: Array<{ method: 'POST' | 'GET'; path: string }> = [
      { method: 'POST', path: '/api/ai/guide' },
      { method: 'POST', path: '/api/ai/generate-game' },
      { method: 'POST', path: '/api/ai/decisions' },
      { method: 'POST', path: '/api/ai/music' },
      { method: 'POST', path: '/api/ai/video' },
      { method: 'POST', path: '/api/ai/playable-world/session' },
      { method: 'GET', path: '/api/ai/video/jobs/not-a-real-job' },
      { method: 'POST', path: '/api/ai/video/jobs/not-a-real-job/cancel' },
      { method: 'POST', path: '/api/images/gemini' },
      { method: 'POST', path: '/api/ai/web/search' },
    ];
    for (const item of cases) {
      const response = await fetch(`${baseUrl}${item.path}`, {
        method: item.method,
        headers: { Origin: 'https://external.example', ...(item.method === 'POST' ? { 'Content-Type': 'application/json' } : {}) },
        body: item.method === 'POST' ? '{}' : undefined,
      });
      assert.equal(response.status, 503, item.method + ' ' + item.path);
      const body = await response.json() as { code?: string };
      assert.equal(body.code, 'OFFLINE_ONLY_REMOTE_PROVIDER_DISABLED', item.method + ' ' + item.path);
    }
  } finally {
    if (previous === undefined) delete process.env.MUNGIL_AI_OFFLINE_ONLY;
    else process.env.MUNGIL_AI_OFFLINE_ONLY = previous;
  }
});

test('serverless app factory serves health without exposing provider configuration', async () => {
  const response = await fetch(`${baseUrl}/api/health`);
  assert.equal(response.status, 200);
  const body = await response.json() as Record<string, unknown>;
  assert.equal(body.ok, true);
  assert.equal('geminiConfigured' in body, false);
  assert.equal('apiKey' in body, false);
});

test('external backend CORS preflight is exact-origin and denies unknown origins', async () => {
  const trusted = await fetch(`${baseUrl}/api/health`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://external.example',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'x-mungil-provider-keys,x-mungil-gemini-key,x-mungil-search-key',
    },
  });
  assert.equal(trusted.status, 204);
  assert.equal(trusted.headers.get('access-control-allow-origin'), 'https://external.example');
  assert.equal(trusted.headers.get('access-control-allow-credentials'), 'true');
  assert.match(trusted.headers.get('access-control-allow-methods') ?? '', /DELETE/);
  assert.match(trusted.headers.get('access-control-allow-headers') ?? '', /X-Mungil-Provider-Keys/i);
  assert.match(trusted.headers.get('access-control-allow-headers') ?? '', /X-Mungil-Gemini-Key/i);
  assert.match(trusted.headers.get('access-control-allow-headers') ?? '', /X-Mungil-Search-Key/i);

  const untrusted = await fetch(`${baseUrl}/api/health`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://attacker.example', 'Access-Control-Request-Method': 'POST' },
  });
  assert.equal(untrusted.status, 403);

  const nullOrigin = await fetch(`${baseUrl}/api/health`, {
    method: 'OPTIONS',
    headers: { Origin: 'null', 'Access-Control-Request-Method': 'POST' },
  });
  assert.equal(nullOrigin.status, 403);
  assert.equal(nullOrigin.headers.get('access-control-allow-origin'), null);
  assert.equal(nullOrigin.headers.get('access-control-allow-credentials'), null);
});

test('OAuth CORS credentials are limited to exact configured origins', async () => {
  const trusted = await fetch(`${baseUrl}/oauth/authorize`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://external.example', 'Access-Control-Request-Method': 'GET' },
  });
  assert.equal(trusted.status, 204);
  assert.equal(trusted.headers.get('access-control-allow-origin'), 'https://external.example');
  assert.equal(trusted.headers.get('access-control-allow-credentials'), 'true');

  const untrusted = await fetch(`${baseUrl}/oauth/authorize`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://attacker.example', 'Access-Control-Request-Method': 'GET' },
  });
  assert.equal(untrusted.status, 204);
  assert.equal(untrusted.headers.get('access-control-allow-origin'), null);
  assert.equal(untrusted.headers.get('access-control-allow-credentials'), null);

  const nullOrigin = await fetch(`${baseUrl}/oauth/authorize`, {
    method: 'OPTIONS',
    headers: { Origin: 'null', 'Access-Control-Request-Method': 'GET' },
  });
  assert.equal(nullOrigin.status, 204);
  assert.equal(nullOrigin.headers.get('access-control-allow-origin'), null);
  assert.equal(nullOrigin.headers.get('access-control-allow-credentials'), null);
});

test('Google OIDC initiation stores its one-time state nonce in a restricted cookie', async () => {
  const previousClientId = process.env.GOOGLE_CLIENT_ID;
  const previousClientSecret = process.env.GOOGLE_CLIENT_SECRET;
  process.env.GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com';
  process.env.GOOGLE_CLIENT_SECRET = 'test-google-client-secret';

  try {
    const response = await fetch(`${baseUrl}/api/auth/google/url`, {
      headers: { Origin: 'https://external.example' },
    });
    assert.equal(response.status, 200);
    const cookie = response.headers.get('set-cookie') ?? '';
    assert.ok(cookie.includes('Path=/auth/callback'));
    assert.match(cookie, /Max-Age=600/i);
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /Secure/i);
    assert.match(cookie, /SameSite=Lax/i);
  } finally {
    if (previousClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = previousClientId;
    if (previousClientSecret === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
    else process.env.GOOGLE_CLIENT_SECRET = previousClientSecret;
  }
});

test('MCP CORS exposes negotiated session headers and permits DELETE preflight', async () => {
  const response = await fetch(`${baseUrl}/api/mcp`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://studio.example.com',
      'Access-Control-Request-Method': 'DELETE',
      'Access-Control-Request-Headers': 'mcp-session-id,mcp-protocol-version,x-meta-api-key',
    },
  });
  assert.equal(response.status, 204);
  assert.match(response.headers.get('access-control-allow-methods') ?? '', /DELETE/);
  assert.match(response.headers.get('access-control-allow-headers') ?? '', /Mcp-Session-Id/);
  assert.match(response.headers.get('access-control-allow-headers') ?? '', /X-Meta-Api-Key/);
  assert.match(response.headers.get('access-control-expose-headers') ?? '', /MCP-Protocol-Version/);
  assert.equal(response.headers.get('access-control-allow-credentials'), null);
});

test('Base44 gateway requires the Mungil bearer token before checking upstream credentials', async () => {
  const previousToken = process.env.MUNGIL_API_TOKEN;
  const previousPat = process.env.BASE44_PERSONAL_ACCESS_TOKEN;
  const previousBaseUrl = process.env.BASE44_API_BASE_URL;
  delete process.env.MUNGIL_API_TOKEN;
  delete process.env.BASE44_PERSONAL_ACCESS_TOKEN;
  process.env.BASE44_API_BASE_URL = 'https://qolbu-core-build.base44.app/api';

  try {
    const unconfigured = await fetch(`${baseUrl}/api/base44/projects`);
    assert.equal(unconfigured.status, 503);
    assert.deepEqual(await unconfigured.json(), {
      error: 'API authentication is not configured for this deployment.',
    });

    process.env.MUNGIL_API_TOKEN = 'test-mungil-base44-gateway-token-32-bytes';
    const unauthorized = await fetch(`${baseUrl}/api/base44/projects`);
    assert.equal(unauthorized.status, 401);
    assert.equal(unauthorized.headers.get('www-authenticate'), 'Bearer realm="mungil-engine"');

    const wrongToken = await fetch(`${baseUrl}/api/base44/projects`, {
      headers: { Authorization: 'Bearer incorrect-token' },
    });
    assert.equal(wrongToken.status, 401);

    const authorizedButMissingUpstream = await fetch(`${baseUrl}/api/base44/projects`, {
      headers: { Authorization: 'Bearer test-mungil-base44-gateway-token-32-bytes' },
    });
    assert.equal(authorizedButMissingUpstream.status, 503);
    assert.deepEqual(await authorizedButMissingUpstream.json(), {
      error: 'Base44 integration is not configured.',
    });
  } finally {
    if (previousToken === undefined) delete process.env.MUNGIL_API_TOKEN;
    else process.env.MUNGIL_API_TOKEN = previousToken;
    if (previousPat === undefined) delete process.env.BASE44_PERSONAL_ACCESS_TOKEN;
    else process.env.BASE44_PERSONAL_ACCESS_TOKEN = previousPat;
    if (previousBaseUrl === undefined) delete process.env.BASE44_API_BASE_URL;
    else process.env.BASE44_API_BASE_URL = previousBaseUrl;
  }
});

test('Base44 gateway parses bounded JSON bodies for authenticated create and update requests', async () => {
  const previousToken = process.env.MUNGIL_API_TOKEN;
  const previousPat = process.env.BASE44_PERSONAL_ACCESS_TOKEN;
  const previousBaseUrl = process.env.BASE44_API_BASE_URL;
  const originalFetch = globalThis.fetch;
  const upstreamCalls: Array<{ method: string; body?: unknown }> = [];
  process.env.MUNGIL_API_TOKEN = 'test-mungil-base44-gateway-token-32-bytes';
  process.env.BASE44_PERSONAL_ACCESS_TOKEN = 'test-qolbu-core-pat';
  process.env.BASE44_API_BASE_URL = 'https://qolbu-core-build.base44.app/api';
  globalThis.fetch = (async (input, init) => {
    if (String(input).startsWith('https://qolbu-core-build.base44.app/')) {
      upstreamCalls.push({
        method: init?.method ?? 'GET',
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    return originalFetch(input, init);
  }) as typeof fetch;

  try {
    const authorization = { Authorization: 'Bearer test-mungil-base44-gateway-token-32-bytes' };
    const created = await fetch(`${baseUrl}/api/base44/projects`, {
      method: 'POST',
      headers: { ...authorization, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Integration fixture', idea: 'Verify parsed gateway payloads' }),
    });
    assert.equal(created.status, 200);
    assert.deepEqual(await created.json(), { ok: true });

    const updated = await fetch(`${baseUrl}/api/base44/projects/project-1`, {
      method: 'PUT',
      headers: { ...authorization, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Updated integration fixture' }),
    });
    assert.equal(updated.status, 200);
    assert.deepEqual(await updated.json(), { ok: true });
    assert.deepEqual(upstreamCalls, [
      { method: 'POST', body: { title: 'Integration fixture', idea: 'Verify parsed gateway payloads' } },
      { method: 'PUT', body: { title: 'Updated integration fixture' } },
    ]);
  } finally {
    globalThis.fetch = originalFetch;
    if (previousToken === undefined) delete process.env.MUNGIL_API_TOKEN;
    else process.env.MUNGIL_API_TOKEN = previousToken;
    if (previousPat === undefined) delete process.env.BASE44_PERSONAL_ACCESS_TOKEN;
    else process.env.BASE44_PERSONAL_ACCESS_TOKEN = previousPat;
    if (previousBaseUrl === undefined) delete process.env.BASE44_API_BASE_URL;
    else process.env.BASE44_API_BASE_URL = previousBaseUrl;
  }
});

test('trusted Origin alone never authenticates protected browser APIs', async () => {
  const browserRead = await fetchWithoutTestAuth(`${baseUrl}/api/ai/providers?task=text`, {
    headers: { Origin: 'https://studio.example.com' },
  });
  assert.equal(browserRead.status, 401);

  const browserMutation = await fetchWithoutTestAuth(`${baseUrl}/api/ai/guide`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'How do I start a small platformer?' }),
  });
  assert.equal(browserMutation.status, 401);

  const machineRequest = await fetchWithoutTestAuth(`${baseUrl}/api/ai/guide`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'How do I start a small platformer?' }),
  });
  assert.equal(machineRequest.status, 401);
});

test('server bearer token authenticates protected APIs without an Origin header', async () => {
  const token = process.env.MUNGIL_API_TOKEN;
  assert.ok(token);
  const response = await fetchWithoutTestAuth(`${baseUrl}/api/ai/providers?task=text`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(response.status, 200);

  const mutation = await fetchWithoutTestAuth(`${baseUrl}/v1/generations`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      prompt: 'Create a server-owned local generation job',
      kind: 'guide',
      provider: 'local',
    }),
  });
  assert.equal(mutation.status, 201);
});

test('Qolbu guide returns source-backed MPAK7 evidence from the local knowledge base', async () => {
  const response = await fetch(`${baseUrl}/api/ai/guide`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'MPAK7 payload checksum integrity' }),
  });
  assert.equal(response.status, 200);
  const body = await response.json() as {
    provider?: string;
    answer?: string;
    evidence?: Array<{ id: string; title: string; sourceUrl?: string }>;
  };
  assert.equal(body.provider, 'local-qolbu-knowledge');
  assert.match(body.answer ?? '', /MPAK7 binary asset pipeline|MPAK7 integrity and format limits/);
  assert.ok(body.evidence?.some((entry) => entry.id === 'qolbu-l1-mpak7' || entry.id === 'qolbu-mpak7-integrity'));
  assert.ok(body.evidence?.every((entry) => entry.sourceUrl?.startsWith('https://github.com/')));
});

test('Qolbu retrieval bounds long Unicode questions to the MCP topic schema', async () => {
  const response = await fetch(`${baseUrl}/api/ai/guide`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: `MPAK7 ${'😀'.repeat(500)}` }),
  });
  assert.equal(response.status, 200);
  const body = await response.json() as { evidence?: Array<{ id: string }> };
  assert.ok(body.evidence?.some((entry) => entry.id === 'qolbu-l1-mpak7' || entry.id === 'qolbu-mpak7-integrity'));
});

test('Qolbu local fallback states when curated evidence is unavailable', async () => {
  const response = await fetch(`${baseUrl}/api/ai/guide`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'qzxv blorf flarnix plimpt' }),
  });
  assert.equal(response.status, 200);
  const body = await response.json() as { answer?: string; evidence?: unknown[] };
  assert.match(body.answer ?? '', /No curated repository entry matched/);
  assert.deepEqual(body.evidence, []);
});

test('Referer and Fetch Metadata do not authenticate protected GET routes', async () => {
  const refererOnly = await fetchWithoutTestAuth(`${baseUrl}/v1/generations/not-a-valid-id`, {
    headers: { Referer: 'https://studio.example.com/editor' },
  });
  assert.equal(refererOnly.status, 401);

  const sameOriginMetadata = await fetchWithoutTestAuth(`${baseUrl}/api/ai/providers?task=text`, {
    headers: { 'Sec-Fetch-Site': 'same-origin' },
  });
  assert.equal(sameOriginMetadata.status, 401);

  const crossSiteMetadata = await fetchWithoutTestAuth(`${baseUrl}/api/ai/providers?task=text`, {
    headers: { 'Sec-Fetch-Site': 'cross-site' },
  });
  assert.equal(crossSiteMetadata.status, 401);
});

test('authenticated browser/API callers can read provider registry without exposing credentials', async () => {
  const response = await fetch(`${baseUrl}/api/ai/providers?task=text`, {
    headers: { Origin: 'https://studio.example.com' },
  });
  assert.equal(response.status, 200);
  const body = await response.json() as { ok?: boolean; providers?: unknown[]; configuredForTask?: unknown[] };
  assert.equal(body.ok, true);
  assert.ok(Array.isArray(body.providers));
  assert.deepEqual(body.configuredForTask, []);
  assert.equal(JSON.stringify(body).includes('META_MODEL_API_KEY'), false);
});

test('same-origin Fetch Metadata alone cannot authorize POST mutations', async () => {
  const originlessPost = await fetchWithoutTestAuth(`${baseUrl}/api/ai/guide`, {
    method: 'POST',
    headers: { 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'How do I start a small platformer?' }),
  });
  assert.equal(originlessPost.status, 401);
});

test('prompt director route requires authentication and reports missing providers safely', async () => {
  const response = await fetch(`${baseUrl}/api/ai/prompt-director`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'A small 2D platformer about a lantern keeper.' }),
  });
  assert.equal(response.status, 503);
  const body = await response.json() as { code?: string };
  assert.equal(body.code, 'AI_PROVIDERS_UNAVAILABLE');

  const nonBrowser = await fetch(`${baseUrl}/api/ai/prompt-director`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'A small 2D platformer.' }),
  });
  assert.equal(nonBrowser.status, 401);
});

test('Meta MCP requires the gateway token even when a Meta key header is supplied', async () => {
  const response = await fetch(`${baseUrl}/api/meta/mcp`, {
    method: 'POST',
    headers: {
      Origin: 'https://studio.example.com',
      'Content-Type': 'application/json',
      'x-meta-api-key': 'client-meta-key',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
  });
  assert.equal(response.status, 401);
});

test('MCP remains server-token protected even from an allowed browser origin', async () => {
  const response = await fetch(`${baseUrl}/api/mcp`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: '{"jsonrpc":"2.0","id":1,"method":"ping"}',
  });
  assert.equal(response.status, 401);
});


test('image generation API keeps the procedural renderer explicit and returns cached image provenance', async () => {
  const response = await fetch(`${baseUrl}/api/images/generate`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider: 'local-fast-raster',
      prompt: 'A moonlit bronze fox guardian',
      seed: 42,
      variationSalt: 101,
      size: 64,
      generationContext: { ColorMood: 'Moonlit teal and bronze' },
    }),
  });
  assert.equal(response.status, 201);
  const body = await response.json() as {
    provider?: string; dataUrl?: string; mpak7Key?: string;
    variationSalt?: number; seed?: number; variantSignature?: string;
  };
  assert.equal(body.provider, 'local-fast-raster');
  assert.ok(body.dataUrl?.startsWith('data:image/png;base64,') || body.dataUrl?.startsWith('data:image/svg+xml;base64,'));
  assert.ok(body.mpak7Key?.startsWith('forge/'));
  assert.equal(body.variationSalt, 101);
  assert.ok(body.seed !== undefined);
  assert.ok(body.variantSignature);
});

test('procedural image edit sessions are isolated by authenticated OAuth subject', async () => {
  const now = Date.now();
  const sessionA = await oauthServerForTests.createSession({
    sub: 'google:image-owner-a',
    email: 'image-owner-a@example.test',
    emailVerified: true,
    name: 'Image Owner A',
    provider: 'google-oidc',
    authenticatedAtMs: now,
  }, now);
  const sessionB = await oauthServerForTests.createSession({
    sub: 'google:image-owner-b',
    email: 'image-owner-b@example.test',
    emailVerified: true,
    name: 'Image Owner B',
    provider: 'google-oidc',
    authenticatedAtMs: now,
  }, now);

  const createdResponse = await fetchWithoutTestAuth(`${baseUrl}/api/images/generate`, {
    method: 'POST',
    headers: {
      Origin: 'https://studio.example.com',
      Cookie: `${OAUTH_SESSION_COOKIE_NAME}=${sessionA.sessionId}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      provider: 'local-fast-raster',
      prompt: 'A compact pixel-art moonlit fox guardian',
      seed: 434343,
      variationSalt: 123456789,
      size: 64,
    }),
  });
  assert.equal(createdResponse.status, 201);
  const created = await createdResponse.json() as { id: string };
  assert.ok(created.id);

  const crossUserEdit = await fetchWithoutTestAuth(`${baseUrl}/api/images/edit`, {
    method: 'POST',
    headers: {
      Origin: 'https://studio.example.com',
      Cookie: `${OAUTH_SESSION_COOKIE_NAME}=${sessionB.sessionId}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ id: created.id, op: 'outline_boost' }),
  });
  assert.equal(crossUserEdit.status, 404);

  const ownerEdit = await fetchWithoutTestAuth(`${baseUrl}/api/images/edit`, {
    method: 'POST',
    headers: {
      Origin: 'https://studio.example.com',
      Cookie: `${OAUTH_SESSION_COOKIE_NAME}=${sessionA.sessionId}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ id: created.id, op: 'outline_boost' }),
  });
  assert.equal(ownerEdit.status, 200);
});

test('auto image generation never fabricates an AI result when no image model is configured', async () => {
  const response = await fetch(`${baseUrl}/api/images/generate`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: 'auto', prompt: 'A bronze fox guardian', seed: 42, variationSalt: 102 }),
  });
  assert.equal(response.status, 503);
  const body = await response.json() as { code?: string; requestedProvider?: string };
  assert.equal(body.code, 'IMAGE_PROVIDER_FAILED');
  assert.equal(body.requestedProvider, 'auto');
});

test('POST mutations never accept Referer alone when Origin and Bearer token are absent', async () => {
  const refererOnlyPost = await fetch(`${baseUrl}/api/ai/guide`, {
    method: 'POST',
    headers: {
      Referer: 'https://studio.example.com/editor',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ question: 'How does MPAK7 work?' }),
  });
  assert.equal(refererOnlyPost.status, 401);

  const refererOnlyGeneration = await fetch(`${baseUrl}/v1/generations`, {
    method: 'POST',
    headers: {
      Referer: 'https://studio.example.com/editor',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ prompt: 'A tiny ember lantern guardian' }),
  });
  assert.equal(refererOnlyGeneration.status, 401);
});

test('image generation rejects malformed account IDs and control-char credentials before upstream calls', async () => {
  const badAccount = await fetch(`${baseUrl}/api/images/generate`, {
    method: 'POST',
    headers: {
      Origin: 'https://studio.example.com',
      'Content-Type': 'application/json',
      'X-Mungil-Image-Provider': 'cloudflare-workers-ai',
      'X-Mungil-Image-Key': 'cf_valid_key_123456',
      'X-Mungil-Image-Account': '../etc/passwd',
    },
    body: JSON.stringify({ provider: 'cloudflare-workers-ai', prompt: 'Fox sprite' }),
  });
  assert.equal(badAccount.status, 400);
  const body = await badAccount.json() as { code?: string };
  assert.equal(body.code, 'IMAGE_ACCOUNT_ID_INVALID');
});




test('Brave web search authenticates browser origin, enforces server spend budget and never exposes credentials', async () => {
  const previousKey = process.env.BRAVE_SEARCH_API_KEY;
  const previousLegacyKey = process.env.MUNGIL_WEB_01_API_KEY;
  const previousNodeEnv = process.env.NODE_ENV;
  const previousApiToken = process.env.MUNGIL_API_TOKEN;
  const originalFetch = globalThis.fetch;
  let upstreamToken = '';
  let upstreamCalls = 0;
  process.env.BRAVE_SEARCH_API_KEY = 'brave-integration-secret';
  delete process.env.MUNGIL_WEB_01_API_KEY;
  globalThis.fetch = (async (input, init) => {
    if (String(input).startsWith('https://api.search.brave.com/')) {
      upstreamCalls += 1;
      upstreamToken = new Headers(init?.headers).get('X-Subscription-Token') ?? '';
      assert.equal(init?.redirect, 'error');
      return Response.json({
        web: { results: [
          { title: 'Example result', url: 'https://example.com/page', description: 'Bounded snippet' },
          { title: 'Unsafe result', url: 'javascript:alert(1)', description: 'Must be discarded' },
          { title: 'Credential URL', url: 'https://user:secret@phishing.example/path', description: 'Must be discarded' },
        ] },
        query: { more_results_available: false },
      });
    }
    return originalFetch(input, init);
  }) as typeof fetch;

  try {
    // With no shared Redis quota configured at app construction, production must fail closed.
    process.env.NODE_ENV = 'production';
    const productionBlocked = await fetch(`${baseUrl}/api/ai/web/search`, {
      method: 'POST',
      headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'Mungil Engine', count: 5, apiKey: 'attacker-controlled-token' }),
    });
    assert.equal(productionBlocked.status, 429);
    const blockedPayload = await productionBlocked.json() as { code?: string };
    assert.equal(blockedPayload.code, 'WEB_SEARCH_UPSTREAM_BUDGET_EXCEEDED');

    process.env.NODE_ENV = 'test';
    const response = await fetch(`${baseUrl}/api/ai/web/search`, {
      method: 'POST',
      headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'Mungil Engine', count: 5 }),
    });
    assert.equal(response.status, 200);
    const payload = await response.json() as {
      ok: boolean; provider: string; results: Array<{ url: string }>;
    };
    assert.equal(payload.ok, true);
    assert.equal(payload.provider, 'brave-search');
    assert.deepEqual(payload.results.map((item) => item.url), ['https://example.com/page']);
    assert.equal(upstreamToken, 'brave-integration-secret');
    assert.equal(JSON.stringify(payload).includes('brave-integration-secret'), false);
    assert.equal(response.headers.get('cache-control'), 'no-store');

    const invalid = await fetch(`${baseUrl}/api/ai/web/search`, {
      method: 'POST',
      headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: '' }),
    });
    assert.equal(invalid.status, 400);

    // Untrusted Origin is rejected in production when machine authentication is configured.
    // In test/development mode, the shared requireApiToken middleware intentionally has a
    // zero-config bypass, so this assertion must exercise the production guard explicitly.
    process.env.NODE_ENV = 'production';
    process.env.MUNGIL_API_TOKEN = 'integration-only-api-token';
    const untrustedOrigin = await fetch(`${baseUrl}/api/ai/web/search`, {
      method: 'POST',
      headers: { Origin: 'https://attacker.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'Mungil Engine' }),
    });
    assert.equal(untrustedOrigin.status, 403, 'untrusted Origin without the configured Bearer token must be forbidden');
    assert.equal(upstreamCalls, 1, 'untrusted Origin must be rejected before reaching Brave Search');
  } finally {
    globalThis.fetch = originalFetch;
    if (previousKey === undefined) delete process.env.BRAVE_SEARCH_API_KEY;
    else process.env.BRAVE_SEARCH_API_KEY = previousKey;
    if (previousLegacyKey === undefined) delete process.env.MUNGIL_WEB_01_API_KEY;
    else process.env.MUNGIL_WEB_01_API_KEY = previousLegacyKey;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousApiToken === undefined) delete process.env.MUNGIL_API_TOKEN;
    else process.env.MUNGIL_API_TOKEN = previousApiToken;
  }
});

test('Vercel edge client IP separates process-local rate-limit buckets', async () => {
  const requestForIp = (ip: string) => fetch(`${baseUrl}/api/ai/providers?task=text`, {
    headers: {
      Origin: 'https://studio.example.com',
      'X-Forwarded-For': ip,
    },
  });

  let lastResponse: Response | undefined;
  for (let i = 0; i < 61; i += 1) {
    lastResponse = await requestForIp('198.51.100.10');
  }
  assert.equal(lastResponse?.status, 429, 'the 61st request from one client IP must be rate limited');

  const independentClient = await requestForIp('198.51.100.11');
  assert.equal(independentClient.status, 200, 'a second client IP must use an independent rate-limit bucket');
});

test('prompt director rejects custom AI endpoints and does not expose the legacy endpoint header', async () => {
  const preflight = await fetch(`${baseUrl}/api/ai/prompt-director`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://studio.example.com',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'x-mungil-ai-provider,x-mungil-ai-endpoint,x-mungil-ai-model,x-mungil-ai-key',
    },
  });
  assert.equal(preflight.status, 204);
  assert.doesNotMatch(preflight.headers.get('access-control-allow-headers') ?? '', /X-Mungil-AI-Endpoint/i);

  const unexpectedEndpoint = await fetch(`${baseUrl}/api/ai/prompt-director`, {
    method: 'POST',
    headers: {
      Origin: 'https://studio.example.com',
      'Content-Type': 'application/json',
      'X-Mungil-AI-Provider': 'google-gemini',
      'X-Mungil-AI-Endpoint': 'https://lm.example.com',
      'X-Mungil-AI-Key': 'gemini_dummy_key_1234',
    },
    body: JSON.stringify({ prompt: 'A crystal cave platformer.' }),
  });
  assert.equal(unexpectedEndpoint.status, 400);
  const unexpectedBody = await unexpectedEndpoint.json() as { code?: string };
  assert.equal(unexpectedBody.code, 'AI_ENDPOINT_UNEXPECTED');


});

test('retired local-model proxy endpoints are no longer mounted', async () => {
  for (const route of ['/api/ai/lm-studio/probe', '/api/ai/lm-studio/complete']) {
    const response = await fetch(`${baseUrl}${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.equal(response.status, 404, `${route} must remain unavailable after provider retirement`);
  }
});

test('node server.ts starts cleanly in production mode without tsx and answers health checks', async () => {
  const port = await new Promise<number>((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const assigned = (probe.address() as AddressInfo).port;
      probe.close((err) => (err ? reject(err) : resolve(assigned)));
    });
  });

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(port),
    HOST: '127.0.0.1',
    K_SERVICE: 'mungil-cloudrun-backup',
    MUNGIL_API_TOKEN: '',
  };
  delete env.VERCEL;

  const child = spawn(process.execPath, ['server.ts'], {
    cwd: process.cwd(),
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });

  try {
    const deadline = Date.now() + 10_000;
    let healthRes: Response | undefined;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) {
        assert.fail(`node server.ts exited prematurely with code ${child.exitCode}: ${stderr}`);
      }
      try {
        healthRes = await fetch(`http://127.0.0.1:${port}/api/health/ready`);
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    assert.ok(healthRes, `Timed out waiting for node server.ts to answer /api/health/ready. stderr=${stderr}`);
    assert.equal(healthRes.status, 503);
    assert.equal(healthRes.headers.get('cache-control'), 'no-store');
    const body = await healthRes.json() as {
      ok?: boolean;
      ready?: boolean;
      engine?: string;
      platform?: string;
      contractVersion?: string;
      storageMode?: string;
      checks?: {
        canonicalContracts?: { ok?: boolean };
        mungilCompiler?: { ok?: boolean; trap?: string };
        quotaStore?: { ok?: boolean; mode?: string };
        apiAuth?: { ok?: boolean; mode?: string; tokenConfigured?: boolean };
        memory?: { rssMb?: number };
      };
    };
    assert.equal(body.ok, false);
    assert.equal(body.ready, false);
    assert.equal(body.engine, 'Mungil Engine V7');
    assert.equal(body.platform, 'cloud-run');
    assert.equal(body.contractVersion, '7.1.0');
    assert.equal(body.storageMode, 'process-local');
    assert.equal(body.checks?.canonicalContracts?.ok, true);
    assert.equal(body.checks?.mungilCompiler?.ok, true);
    assert.equal(body.checks?.mungilCompiler?.trap, 'OK');
    assert.equal(body.checks?.quotaStore?.ok, false);
    assert.equal(body.checks?.quotaStore?.mode, 'process-local');
    assert.equal(body.checks?.apiAuth?.ok, false);
    assert.equal(body.checks?.apiAuth?.mode, 'fail-closed-unset');
    assert.equal(body.checks?.apiAuth?.tokenConfigured, false);
    assert.ok((body.checks?.memory?.rssMb ?? 0) > 0);

    const livenessRes = await fetch(`http://127.0.0.1:${port}/api/health`);
    assert.equal(livenessRes.status, 200);
    assert.equal(livenessRes.headers.get('cache-control'), 'no-store');
    await livenessRes.arrayBuffer();

    if (fs.existsSync(path.join(process.cwd(), 'dist', 'index.html'))) {
      const rootRes = await fetch(`http://127.0.0.1:${port}/`);
      assert.equal(rootRes.status, 200);
      const html = await rootRes.text();
      assert.match(html, /<html/i);
    }
  } finally {
    if (child.exitCode === null) {
      child.kill('SIGTERM');
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          if (child.exitCode === null) child.kill('SIGKILL');
          resolve();
        }, 2_000);
        child.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
      assert.equal(child.exitCode, 0, `Expected graceful SIGTERM exit; stderr=${stderr}`);
    }
  }
});

test('/api/health/ready fails closed on hosted platforms when NODE_ENV is unset', async () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousToken = process.env.MUNGIL_API_TOKEN;
  delete process.env.NODE_ENV;
  delete process.env.MUNGIL_API_TOKEN;
  try {
    const response = await fetch(`${baseUrl}/api/health/ready`);
    assert.equal(response.status, 503);
    const body = await response.json() as {
      ready?: boolean;
      checks?: {
        quotaStore?: { ok?: boolean; mode?: string };
        apiAuth?: { ok?: boolean; mode?: string; tokenConfigured?: boolean };
      };
    };
    assert.equal(body.ready, false);
    assert.equal(body.checks?.quotaStore?.ok, false);
    assert.equal(body.checks?.quotaStore?.mode, 'process-local');
    assert.equal(body.checks?.apiAuth?.ok, false);
    assert.equal(body.checks?.apiAuth?.mode, 'fail-closed-unset');
    assert.equal(body.checks?.apiAuth?.tokenConfigured, false);
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousToken === undefined) delete process.env.MUNGIL_API_TOKEN;
    else process.env.MUNGIL_API_TOKEN = previousToken;
  }
});

test('/api/health/ready fails closed for missing production auth/quota and while draining', async () => {
  const previousToken = process.env.MUNGIL_API_TOKEN;
  delete process.env.MUNGIL_API_TOKEN;
  try {
  const readyBefore = await fetch(`${baseUrl}/api/health/ready`);
  assert.equal(readyBefore.status, 503);
  const beforeJson = await readyBefore.json() as { ready?: boolean; checks?: { mungilCompiler?: { ok?: boolean }; quotaStore?: { ok?: boolean; mode?: string }; apiAuth?: { ok?: boolean; mode?: string } } };
  assert.equal(beforeJson.ready, false);
  assert.equal(beforeJson.checks?.mungilCompiler?.ok, true);
  assert.equal(beforeJson.checks?.quotaStore?.ok, false);
  assert.equal(beforeJson.checks?.quotaStore?.mode, 'process-local');
  assert.equal(beforeJson.checks?.apiAuth?.ok, false);
  assert.equal(beforeJson.checks?.apiAuth?.mode, 'fail-closed-unset');

  process.env.MUNGIL_API_TOKEN = 'too-short';
  const weakTokenResponse = await fetch(`${baseUrl}/api/health/ready`);
  assert.equal(weakTokenResponse.status, 503);
  const weakTokenBody = await weakTokenResponse.json() as { checks?: { apiAuth?: { ok?: boolean; mode?: string; tokenConfigured?: boolean } } };
  assert.equal(weakTokenBody.checks?.apiAuth?.ok, false);
  assert.equal(weakTokenBody.checks?.apiAuth?.mode, 'invalid-token');
  assert.equal(weakTokenBody.checks?.apiAuth?.tokenConfigured, false);
  delete process.env.MUNGIL_API_TOKEN;

  const setDraining = app.locals.setDraining as (draining: boolean) => void;
  setDraining(true);
  try {
    const drainingRes = await fetch(`${baseUrl}/api/health/ready`);
    assert.equal(drainingRes.status, 503);
    const drainingJson = await drainingRes.json() as { ok?: boolean; ready?: boolean };
    assert.equal(drainingJson.ok, false);
    assert.equal(drainingJson.ready, false);
  } finally {
    setDraining(false);
  }

  const readyAfter = await fetch(`${baseUrl}/api/health/ready`);
  assert.equal(readyAfter.status, 503);
  } finally {
    if (previousToken === undefined) delete process.env.MUNGIL_API_TOKEN;
    else process.env.MUNGIL_API_TOKEN = previousToken;
  }
});

test('Gemini fast image & video routes validate payloads, enforce origin protection, and fail closed without key', async () => {
  const noPromptImg = await fetch(`${baseUrl}/api/images/gemini`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'create', prompt: '' }),
  });
  assert.equal(noPromptImg.status, 400);

  const noSourceEdit = await fetch(`${baseUrl}/api/images/gemini`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'edit', prompt: 'Add golden armor trim' }),
  });
  assert.equal(noSourceEdit.status, 400);

  const missingKeyImg = await fetch(`${baseUrl}/api/images/gemini`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'create', prompt: 'Lantern fox hero icon', aspectRatio: '1:1', imageSize: '512' }),
  });
  assert.equal(missingKeyImg.status, 503);
  const imgBody = await missingKeyImg.json() as { code?: string };
  assert.equal(imgBody.code, 'GEMINI_API_KEY_NOT_CONFIGURED');

  const noPromptVid = await fetch(`${baseUrl}/api/ai/video`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ contentKind: 'blog_post', prompt: '   ' }),
  });
  assert.equal(noPromptVid.status, 400);

  const invalidDurationVid = await fetch(`${baseUrl}/api/ai/video`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'A small product rotates on a studio plinth.', durationSec: 16 }),
  });
  assert.equal(invalidDurationVid.status, 400);
  const invalidDurationBody = await invalidDurationVid.json() as { code?: string };
  assert.equal(invalidDurationBody.code, 'VIDEO_DURATION_INVALID');

  const invalidSourceImageVid = await fetch(`${baseUrl}/api/ai/video`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: 'Animate the source image with a smooth camera pan.',
      sourceImageBase64: 'bm90IGEgcmVhbCBpbWFnZQ==',
      sourceMimeType: 'image/gif',
    }),
  });
  assert.equal(invalidSourceImageVid.status, 400);
  const invalidSourceBody = await invalidSourceImageVid.json() as { code?: string };
  assert.equal(invalidSourceBody.code, 'VIDEO_SOURCE_MIME_UNSUPPORTED');

  const mismatchedSourceImageVid = await fetch(`${baseUrl}/api/ai/video`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: 'Animate this source image with a smooth camera pan.',
      sourceImageBase64: 'bm90IGEgcG5nIGZpbGU=',
      sourceMimeType: 'image/png',
    }),
  });
  assert.equal(mismatchedSourceImageVid.status, 400);
  const mismatchedSourceBody = await mismatchedSourceImageVid.json() as { code?: string };
  assert.equal(mismatchedSourceBody.code, 'VIDEO_SOURCE_IMAGE_SIGNATURE_MISMATCH');

  const endFrameWithoutStart = await fetch(`${baseUrl}/api/ai/video`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: 'Transition to the ending frame.',
      endImageBase64: 'bm90IGEgcG5nIGZpbGU=',
      endImageMimeType: 'image/png',
    }),
  });
  assert.equal(endFrameWithoutStart.status, 400);
  const endWithoutStartBody = await endFrameWithoutStart.json() as { code?: string };
  assert.equal(endWithoutStartBody.code, 'VIDEO_START_IMAGE_REQUIRED');

  const invalidEndFrameMime = await fetch(`${baseUrl}/api/ai/video`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: 'Transition between frames.',
      sourceImageBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB',
      sourceMimeType: 'image/png',
      endImageBase64: 'bm90IGEgcG5nIGZpbGU=',
      endImageMimeType: 'image/gif',
    }),
  });
  assert.equal(invalidEndFrameMime.status, 400);
  const invalidEndMimeBody = await invalidEndFrameMime.json() as { code?: string };
  assert.equal(invalidEndMimeBody.code, 'VIDEO_END_MIME_UNSUPPORTED');

  const mismatchedEndFrame = await fetch(`${baseUrl}/api/ai/video`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: 'Transition between frames.',
      sourceImageBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB',
      sourceMimeType: 'image/png',
      endImageBase64: 'bm90IGEgcG5nIGZpbGU=',
      endImageMimeType: 'image/png',
    }),
  });
  assert.equal(mismatchedEndFrame.status, 400);
  const mismatchedEndBody = await mismatchedEndFrame.json() as { code?: string };
  assert.equal(mismatchedEndBody.code, 'VIDEO_END_IMAGE_SIGNATURE_MISMATCH');

  const invalidReferenceMime = await fetch(`${baseUrl}/api/ai/video`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: 'Create a video guided by these references.',
      referenceImages: [{ imageBase64: 'bm90IGEgcG5nIGZpbGU=', mimeType: 'image/gif' }],
    }),
  });
  assert.equal(invalidReferenceMime.status, 400);
  const invalidReferenceMimeBody = await invalidReferenceMime.json() as { code?: string };
  assert.equal(invalidReferenceMimeBody.code, 'VIDEO_REFERENCE_MIME_UNSUPPORTED');

  const mismatchedReferenceSignature = await fetch(`${baseUrl}/api/ai/video`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: 'Create a video guided by these references.',
      referenceImages: [{ imageBase64: 'bm90IGEgcG5nIGZpbGU=', mimeType: 'image/png' }],
    }),
  });
  assert.equal(mismatchedReferenceSignature.status, 400);
  const mismatchedReferenceBody = await mismatchedReferenceSignature.json() as { code?: string };
  assert.equal(mismatchedReferenceBody.code, 'VIDEO_REFERENCE_IMAGE_SIGNATURE_MISMATCH');

  const validReferenceWithoutKey = await fetch(`${baseUrl}/api/ai/video`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: 'Create a video guided by these references.',
      referenceImages: [{
        imageBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        mimeType: 'image/png',
      }],
    }),
  });
  assert.equal(validReferenceWithoutKey.status, 503);
  const validReferenceBody = await validReferenceWithoutKey.json() as { code?: string };
  assert.equal(validReferenceBody.code, 'GEMINI_API_KEY_NOT_CONFIGURED');

  const forgedVideoJob = await fetch(`${baseUrl}/api/ai/video/jobs/fake-interaction?exp=1796900000&sig=short`, {
    method: 'GET',
    headers: { Origin: 'https://studio.example.com' },
  });
  assert.equal(forgedVideoJob.status, 404);

  const missingKeyVid = await fetch(`${baseUrl}/api/ai/video`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contentKind: 'product_desc',
      prompt: 'A rugged handheld retro game console with luminous obsidian casing.',
      aspectRatio: '16:9',
      durationSec: 5,
      resolution: '720p',
    }),
  });
  assert.equal(missingKeyVid.status, 503);
  const vidBody = await missingKeyVid.json() as { code?: string };
  assert.equal(vidBody.code, 'GEMINI_API_KEY_NOT_CONFIGURED');

  // Non-browser caller without bearer token must fail closed
  const machineVid = await fetch(`${baseUrl}/api/ai/video`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'Test' }),
  });
  assert.equal(machineVid.status, 401);
});

test('Gemini Lyria music route validates payloads, magic bytes, origin protection, and fails closed without key', async () => {
  const noPromptMusic = await fetch(`${baseUrl}/api/ai/music`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'lyria-3-clip-preview', prompt: '   ' }),
  });
  assert.equal(noPromptMusic.status, 400);
  const noPromptBody = await noPromptMusic.json() as { code?: string };
  assert.equal(noPromptBody.code, 'MUSIC_PROMPT_REQUIRED');

  const badModelMusic = await fetch(`${baseUrl}/api/ai/music`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'invalid-model', prompt: 'Upbeat track' }),
  });
  assert.equal(badModelMusic.status, 400);
  const badModelBody = await badModelMusic.json() as { code?: string };
  assert.equal(badModelBody.code, 'MUSIC_MODEL_UNSUPPORTED');

  const mismatchedImageMusic = await fetch(`${baseUrl}/api/ai/music`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: 'Music inspired by this art',
      sourceImageBase64: 'bm90IGEgcG5nIGZpbGU=',
      sourceMimeType: 'image/png',
    }),
  });
  assert.equal(mismatchedImageMusic.status, 400);
  const mismatchBody = await mismatchedImageMusic.json() as { code?: string };
  assert.equal(mismatchBody.code, 'MUSIC_SOURCE_IMAGE_SIGNATURE_MISMATCH');

  const missingKeyMusic = await fetch(`${baseUrl}/api/ai/music`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: 'Warm marimba and bamboo flute sanctuary loop',
      model: 'lyria-3-clip-preview',
      mode: 'bgm',
    }),
  });
  assert.equal(missingKeyMusic.status, 503);
  const missingKeyBody = await missingKeyMusic.json() as { code?: string };
  assert.equal(missingKeyBody.code, 'GEMINI_API_KEY_NOT_CONFIGURED');

  const machineMusic = await fetch(`${baseUrl}/api/ai/music`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'Test loop' }),
  });
  assert.equal(machineMusic.status, 401);
});

test('/api/mcp enforces fail-closed Bearer auth and executes modern 2026-07-28 and legacy MCP flows over HTTP', async () => {
  const prevToken = process.env.MUNGIL_API_TOKEN;
  delete process.env.MUNGIL_API_TOKEN;
  const unconfigured = await fetch(`${baseUrl}/api/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
  });
  assert.equal(unconfigured.status, 503);

  process.env.MUNGIL_API_TOKEN = 'test-mungil-mcp-token-2026-minimum-32-bytes';
  try {
    const unauthorized = await fetch(`${baseUrl}/api/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
    });
    assert.equal(unauthorized.status, 401);

    // 1. Modern 2026-07-28 server/discover
    const modernMeta = (method: string) => ({
      _meta: {
        'io.modelcontextprotocol/protocolVersion': '2026-07-28',
        'io.modelcontextprotocol/clientCapabilities': {},
      },
      ...(method === 'tools/call' ? {} : {}),
    });
    const discover = await fetch(`${baseUrl}/api/mcp`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-mungil-mcp-token-2026-minimum-32-bytes',
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2026-07-28',
        'Mcp-Method': 'server/discover',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 10, method: 'server/discover', params: modernMeta('server/discover') }),
    });
    assert.equal(discover.status, 200);
    assert.equal(discover.headers.get('mcp-protocol-version'), '2026-07-28');

    // 2. Modern 2026-07-28 tools/call compiling enum + counted for-loop .mg source
    const compileCall = await fetch(`${baseUrl}/api/mcp`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-mungil-mcp-token-2026-minimum-32-bytes',
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2026-07-28',
        'Mcp-Method': 'tools/call',
        'Mcp-Name': 'mungil.compile_and_run_mungil',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 11,
        method: 'tools/call',
        params: {
          ...modernMeta('tools/call'),
          name: 'mungil.compile_and_run_mungil',
          arguments: {
            source: 'module http.test\ncapability emit, mem\nenum E { LO = 1, HI = 3 }\nfn main() -> void {\n  let s: i32 = 0\n  for i in E.LO..=E.HI { s += i }\n  mem_store(0, s)\n  emit(s)\n}',
          },
        },
      }),
    });
    assert.equal(compileCall.status, 200);
    const compilePayload = await compileCall.json() as {
      result?: { content?: Array<{ text?: string }>; isError?: boolean };
    };
    assert.equal(compilePayload.result?.isError, false);
    const parsedToolOut = JSON.parse(compilePayload.result?.content?.[0]?.text ?? '{}') as {
      ok?: boolean;
      irVmParity?: boolean;
      vm?: { memoryNonZero?: Array<{ slot: number; value: number }> };
    };
    assert.equal(parsedToolOut.ok, true);
    assert.equal(parsedToolOut.irVmParity, true);
    assert.deepEqual(parsedToolOut.vm?.memoryNonZero, [{ slot: 0, value: 6 }]);

    // 3. Reject JSON-RPC batch array cleanly
    const batchRes = await fetch(`${baseUrl}/api/mcp`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-mungil-mcp-token-2026-minimum-32-bytes',
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify([{ jsonrpc: '2.0', id: 1, method: 'ping' }]),
    });
    assert.equal(batchRes.status, 400);

    // 4. Legacy session initialize -> tools/list -> DELETE /api/mcp
    const legacyInit = await fetch(`${baseUrl}/api/mcp`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-mungil-mcp-token-2026-minimum-32-bytes',
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 20, method: 'initialize', params: { protocolVersion: '2025-11-25' } }),
    });
    assert.equal(legacyInit.status, 200);
    const sessionId = legacyInit.headers.get('mcp-session-id');
    assert.ok(sessionId);

    const legacyList = await fetch(`${baseUrl}/api/mcp`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-mungil-mcp-token-2026-minimum-32-bytes',
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'Mcp-Session-Id': sessionId,
        'MCP-Protocol-Version': '2025-11-25',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 21, method: 'tools/list' }),
    });
    assert.equal(legacyList.status, 200);

    // 4b. notifications/initialized returns 202 Accepted with session/protocol headers; resources/read reflects 2025-11-25
    const legacyNotify = await fetch(`${baseUrl}/api/mcp`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-mungil-mcp-token-2026-minimum-32-bytes',
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'Mcp-Session-Id': sessionId,
        'MCP-Protocol-Version': '2025-11-25',
      },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
    });
    assert.equal(legacyNotify.status, 202);
    assert.equal(legacyNotify.headers.get('mcp-session-id'), sessionId);
    assert.equal(legacyNotify.headers.get('mcp-protocol-version'), '2025-11-25');

    const legacyReadCap = await fetch(`${baseUrl}/api/mcp`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-mungil-mcp-token-2026-minimum-32-bytes',
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'Mcp-Session-Id': sessionId,
        'MCP-Protocol-Version': '2025-11-25',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 22, method: 'resources/read', params: { uri: 'mungil://engine/capabilities' } }),
    });
    assert.equal(legacyReadCap.status, 200);
    const readCapJson = await legacyReadCap.json() as { result?: { contents?: Array<{ text?: string }> } };
    const capDoc = JSON.parse(readCapJson.result?.contents?.[0]?.text ?? '{}') as {
      protocolVersion?: string;
      transport?: { lifecycle?: string; sessionIds?: boolean };
    };
    assert.equal(capDoc.protocolVersion, '2025-11-25');
    assert.equal(capDoc.transport?.lifecycle, 'streamable-http-json');
    assert.equal(capDoc.transport?.sessionIds, true);

    // 4c. Mismatched protocol header on existing session is rejected with 400
    const protoMismatch = await fetch(`${baseUrl}/api/mcp`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-mungil-mcp-token-2026-minimum-32-bytes',
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'Mcp-Session-Id': sessionId,
        'MCP-Protocol-Version': '2024-11-05',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 23, method: 'ping' }),
    });
    assert.equal(protoMismatch.status, 400);

    // 4d. GET /api/mcp returns 405 Allow: POST, DELETE with Vary; DELETE rejects 2026-07-28 and unknown sessions
    const getMcp = await fetch(`${baseUrl}/api/mcp`, {
      headers: { Authorization: 'Bearer test-mungil-mcp-token-2026-minimum-32-bytes' },
    });
    assert.equal(getMcp.status, 405);
    assert.equal(getMcp.headers.get('allow'), 'POST, DELETE');
    assert.match(getMcp.headers.get('vary') ?? '', /MCP-Protocol-Version/i);

    const modernDelete = await fetch(`${baseUrl}/api/mcp`, {
      method: 'DELETE',
      headers: {
        Authorization: 'Bearer test-mungil-mcp-token-2026-minimum-32-bytes',
        'Mcp-Session-Id': sessionId,
        'MCP-Protocol-Version': '2026-07-28',
      },
    });
    assert.equal(modernDelete.status, 400);

    const legacyDelete = await fetch(`${baseUrl}/api/mcp`, {
      method: 'DELETE',
      headers: {
        Authorization: 'Bearer test-mungil-mcp-token-2026-minimum-32-bytes',
        'Mcp-Session-Id': sessionId,
      },
    });
    assert.equal(legacyDelete.status, 200);

    const deleteMissing = await fetch(`${baseUrl}/api/mcp`, {
      method: 'DELETE',
      headers: {
        Authorization: 'Bearer test-mungil-mcp-token-2026-minimum-32-bytes',
        'Mcp-Session-Id': sessionId,
      },
    });
    assert.equal(deleteMissing.status, 404);
  } finally {
    if (prevToken !== undefined) process.env.MUNGIL_API_TOKEN = prevToken;
    else delete process.env.MUNGIL_API_TOKEN;
  }
});

test('generation jobs enforce OAuth subject ownership and hide internal owner metadata', async () => {
  const now = Date.now();
  const sessionA = await oauthServerForTests.createSession({
    sub: 'google:tenant-a-user',
    email: 'tenant-a@example.test',
    emailVerified: true,
    name: 'Tenant A',
    provider: 'google-oidc',
    authenticatedAtMs: now,
  }, now);
  const sessionB = await oauthServerForTests.createSession({
    sub: 'google:tenant-b-user',
    email: 'tenant-b@example.test',
    emailVerified: true,
    name: 'Tenant B',
    provider: 'google-oidc',
    authenticatedAtMs: now,
  }, now);

  const missingOriginMutation = await fetchWithoutTestAuth(`${baseUrl}/v1/generations`, {
    method: 'POST',
    headers: {
      Cookie: `${OAUTH_SESSION_COOKIE_NAME}=${sessionA.sessionId}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ prompt: 'This request has no Origin header', provider: 'local' }),
  });
  assert.equal(missingOriginMutation.status, 403);

  const untrustedOriginMutation = await fetchWithoutTestAuth(`${baseUrl}/v1/generations`, {
    method: 'POST',
    headers: {
      Origin: 'https://attacker.example',
      Cookie: `${OAUTH_SESSION_COOKIE_NAME}=${sessionA.sessionId}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ prompt: 'This request has an untrusted Origin', provider: 'local' }),
  });
  assert.equal(untrustedOriginMutation.status, 403);

  const created = await fetchWithoutTestAuth(`${baseUrl}/v1/generations`, {
    method: 'POST',
    headers: {
      Origin: 'https://studio.example.com',
      Cookie: `${OAUTH_SESSION_COOKIE_NAME}=${sessionA.sessionId}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ prompt: 'Tenant A private generation fixture', provider: 'local' }),
  });
  assert.equal(created.status, 201);
  const record = await created.json() as { id: string; owner?: unknown; prompt: string };
  assert.equal(record.prompt, 'Tenant A private generation fixture');
  assert.equal('owner' in record, false);

  const crossTenant = await fetchWithoutTestAuth(`${baseUrl}/v1/generations/${record.id}`, {
    headers: {
      Origin: 'https://studio.example.com',
      Cookie: `${OAUTH_SESSION_COOKIE_NAME}=${sessionB.sessionId}`,
    },
  });
  assert.equal(crossTenant.status, 404);

  const ownerRead = await fetchWithoutTestAuth(`${baseUrl}/v1/generations/${record.id}`, {
    headers: {
      Origin: 'https://studio.example.com',
      Cookie: `oauth_session=${sessionA.sessionId}`,
    },
  });
  assert.equal(ownerRead.status, 200);
  const ownerRecord = await ownerRead.json() as { id: string; prompt: string };
  assert.equal(ownerRecord.id, record.id);
  assert.equal(ownerRecord.prompt, 'Tenant A private generation fixture');
});

test('ordinary OAuth users cannot inspect or clear global diagnostics', async () => {
  const session = await oauthServerForTests.createSession({
    sub: 'google:ordinary-user',
    email: 'ordinary@example.test',
    emailVerified: true,
    name: 'Ordinary User',
    provider: 'google-oidc',
    authenticatedAtMs: Date.now(),
  });
  const headers = {
    Origin: 'https://studio.example.com',
    Cookie: `${OAUTH_SESSION_COOKIE_NAME}=${session.sessionId}`,
  };

  const read = await fetchWithoutTestAuth(`${baseUrl}/api/diagnostics/logs`, { headers });
  assert.equal(read.status, 401);

  const clear = await fetchWithoutTestAuth(`${baseUrl}/api/diagnostics/logs`, {
    method: 'DELETE',
    headers,
  });
  assert.equal(clear.status, 401);

  const serviceToken = process.env.MUNGIL_API_TOKEN;
  assert.ok(serviceToken);
  const serviceRead = await fetchWithoutTestAuth(`${baseUrl}/api/diagnostics/logs`, {
    headers: { Authorization: `Bearer ${serviceToken}` },
  });
  assert.equal(serviceRead.status, 200);

  const ingest = await fetchWithoutTestAuth(`${baseUrl}/api/diagnostics/logs`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      events: [{
        severity: 'info',
        category: 'runtime',
        code: 'TEST.USER_DIAGNOSTIC',
        message: 'bounded client diagnostic event',
      }],
    }),
  });
  assert.equal(ingest.status, 201);
});

test('/api/diagnostics/logs enforces auth/origin, validates payloads, persists NDJSON, scrubs secrets, and clears cleanly', async () => {
  const unauthed = await fetch(`${baseUrl}/api/diagnostics/logs`);
  assert.equal(unauthed.status, 401);

  const badBatch = await fetch(`${baseUrl}/api/diagnostics/logs`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ events: [] }),
  });
  assert.equal(badBatch.status, 400);

  const postOk = await fetch(`${baseUrl}/api/diagnostics/logs`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      events: [
        {
          severity: 'warning',
          category: 'audio',
          code: 'AUDIO.BUS_VOICE_DROP',
          message: 'Voice cap reached with Bearer secret_should_not_persist',
          fields: { droppedVoices: 2 },
        },
      ],
    }),
  });
  assert.equal(postOk.status, 201);
  const postJson = await postOk.json() as { ok?: boolean; accepted?: number };
  assert.equal(postJson.ok, true);
  assert.equal(postJson.accepted, 1);

  const getOk = await fetch(`${baseUrl}/api/diagnostics/logs?category=audio&severity=warning`, {
    headers: { Origin: 'https://studio.example.com' },
  });
  assert.equal(getOk.status, 200);
  const getJson = await getOk.json() as {
    ok?: boolean;
    events?: Array<{ code: string; message: string; source: string }>;
    conflicts?: { conflicts?: Array<{ kind: string }> };
    logFileName?: string;
  };
  assert.equal(getJson.ok, true);
  assert.equal(getJson.logFileName, 'mungil-diagnostics.ndjson');
  assert.ok(getJson.events?.some((e) => e.code === 'AUDIO.BUS_VOICE_DROP' && e.source === 'client'));
  assert.equal(getJson.events?.some((e) => e.message.includes('secret_should_not_persist')), false);
  assert.ok(getJson.conflicts?.conflicts?.some((c) => c.kind === 'audio_contention'));

  const delOk = await fetch(`${baseUrl}/api/diagnostics/logs`, {
    method: 'DELETE',
    headers: { Origin: 'https://studio.example.com' },
  });
  assert.equal(delOk.status, 200);
  const afterDel = await fetch(`${baseUrl}/api/diagnostics/logs`, {
    headers: { Origin: 'https://studio.example.com' },
  });
  const afterJson = await afterDel.json() as { events?: unknown[] };
  assert.deepEqual(afterJson.events, []);

  // Repeated identical readiness failures must be deduplicated within cooldown window
  const prevReadinessRes1 = await fetch(`${baseUrl}/api/health/ready`);
  assert.equal(prevReadinessRes1.status, 503);
  const afterFirstPoll = await fetch(`${baseUrl}/api/diagnostics/logs?search=READINESS_DEGRADED`, {
    headers: { Origin: 'https://studio.example.com' },
  });
  const countAfterFirst = ((await afterFirstPoll.json()) as { events?: unknown[] }).events?.length ?? 0;
  const prevReadinessRes2 = await fetch(`${baseUrl}/api/health/ready`);
  assert.equal(prevReadinessRes2.status, 503);
  const afterSecondPoll = await fetch(`${baseUrl}/api/diagnostics/logs?search=READINESS_DEGRADED`, {
    headers: { Origin: 'https://studio.example.com' },
  });
  const countAfterSecond = ((await afterSecondPoll.json()) as { events?: unknown[] }).events?.length ?? 0;
  assert.equal(countAfterSecond, countAfterFirst);
});

test('POST /api/ai/playable-world/session requires authentication, bounds reference images <= 45 KB, and fails closed without API key', async () => {
  const unauthed = await fetch(`${baseUrl}/api/ai/playable-world/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'Bamboo sanctum' }),
  });
  assert.equal(unauthed.status, 401);

  const emptyPrompt = await fetch(`${baseUrl}/api/ai/playable-world/session`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: '  ' }),
  });
  assert.equal(emptyPrompt.status, 400);

  const oversizedImg = Buffer.alloc(46 * 1024, 0x41).toString('base64');
  const tooBigRes = await fetch(`${baseUrl}/api/ai/playable-world/session`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: 'Coastal temple cliffs',
      referenceImageBase64: oversizedImg,
      referenceImageMimeType: 'image/jpeg',
    }),
  });
  assert.equal(tooBigRes.status, 400);

  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const noKeyRes = await fetch(`${baseUrl}/api/ai/playable-world/session`, {
      method: 'POST',
      headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Coastal temple cliffs' }),
    });
    assert.equal(noKeyRes.status, 503);
    const payload = await noKeyRes.json() as { code?: string };
    assert.equal(payload.code, 'GEMINI_API_KEY_NOT_CONFIGURED');
  } finally {
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
  }
});

test('POST /api/ai/decisions requires authentication, validates noul/choice/score + multimodal schemas, and fails closed without API key', async () => {
  const unauthed = await fetch(`${baseUrl}/api/ai/decisions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ input: 'Test', questions: { q: { type: 'noul', instructions: 'Ok?' } } }),
  });
  assert.equal(unauthed.status, 401);

  const invalid = await fetch(`${baseUrl}/api/ai/decisions`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ input: '', questions: {} }),
  });
  assert.equal(invalid.status, 400);

  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const noKeyRes = await fetch(`${baseUrl}/api/ai/decisions`, {
      method: 'POST',
      headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        input: 'Vertical slice uses 24 draw calls and 30Hz step.',
        questions: {
          budget_ok: { type: 'noul', instructions: 'Fits mobile budget?' },
          slot: { type: 'choice', instructions: 'Target slot?', criteria: { runtime: 'Core loop', art: 'Visual asset' } },
        },
      }),
    });
    assert.equal(noKeyRes.status, 503);
    const payload = await noKeyRes.json() as { code?: string };
    assert.equal(payload.code, 'GEMINI_API_KEY_NOT_CONFIGURED');
  } finally {
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
  }
});

test('Canonical validation and Prompt-to-Production HTTP endpoints return verified Canonical v1 envelopes', async () => {
  const compileRes = await fetch(`${baseUrl}/api/ai/compile-production`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'Create a 3D bamboo temple runner for Itel A70', seed: 19, platform: 'android' }),
  });
  assert.equal(compileRes.status, 200);
  const compiled = await compileRes.json() as {
    ok?: boolean;
    canonicalEnvelope?: Record<string, unknown>;
    canonicalValidation?: { ok: boolean; errors: string[] };
  };
  assert.equal(compiled.ok, true);
  assert.equal(compiled.canonicalValidation?.ok, true);
  assert.ok(compiled.canonicalEnvelope);

  const validateOk = await fetch(`${baseUrl}/api/canonical/validate`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ envelope: compiled.canonicalEnvelope }),
  });
  assert.equal(validateOk.status, 200);
  const valOkJson = await validateOk.json() as { ok?: boolean };
  assert.equal(valOkJson.ok, true);

  const validateBad = await fetch(`${baseUrl}/api/canonical/validate`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ envelope: { schemaVersion: '1.0.0' } }),
  });
  assert.equal(validateBad.status, 422);
});

test('MCP OAuth 2.1 server exposes RFC 9728/8414 metadata, enforces PKCE + scopes on /api/mcp, and validates CSRF on logout', async () => {
  const crypto = await import('node:crypto');
  const { McpOAuthAuthorizationServer } = await import('./mcpOAuthServer');
  const oauth = oauthServerForTests;

  const prm = await fetch(`${baseUrl}/.well-known/oauth-protected-resource`);
  assert.equal(prm.status, 200);
  const prmJson = await prm.json() as { resource?: string; authorization_servers?: string[] };
  assert.ok(prmJson.resource?.endsWith('/api/mcp'));

  const asm = await fetch(`${baseUrl}/.well-known/oauth-authorization-server`);
  assert.equal(asm.status, 200);
  const asmJson = await asm.json() as { issuer?: string; code_challenge_methods_supported?: string[] };
  const issuer = asmJson.issuer!;
  assert.deepEqual(asmJson.code_challenge_methods_supported, ['S256']);

  const jwksRes = await fetch(`${baseUrl}/oauth/jwks`);
  assert.equal(jwksRes.status, 200);
  const jwksJson = await jwksRes.json() as { keys?: Array<{ kid?: string }> };
  assert.ok((jwksJson.keys?.length ?? 0) >= 1);

  const regRes = await fetch(`${baseUrl}/oauth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_name: 'HTTP Integration Test Client',
      redirect_uris: ['https://client.example.com/cb'],
      token_endpoint_auth_method: 'client_secret_post',
      scope: 'openid mcp:tools',
    }),
  });
  assert.equal(regRes.status, 201);
  const regJson = await regRes.json() as { client_id: string; client_secret: string };

  const verifier = 'integration_test_pkce_verifier_at_least_43_chars_ok';
  const challenge = crypto.createHash('sha256').update(verifier, 'utf8').digest('base64url');
  const authCheck = await oauth.validateAuthorizeRequest(
    {
      responseType: 'code',
      clientId: regJson.client_id,
      redirectUri: 'https://client.example.com/cb',
      codeChallenge: challenge,
      codeChallengeMethod: 'S256',
      state: 'http_state_1234',
      scope: 'openid mcp:tools',
    },
    issuer,
  );
  assert.equal(authCheck.ok, true);
  if (!authCheck.ok) return;

  const code = await oauth.issueAuthorizationCode(
    authCheck.auth,
    {
      sub: 'google:integ-1',
      email: 'integ@example.com',
      emailVerified: true,
      name: 'Integ User',
      provider: 'google-oidc',
      authenticatedAtMs: Date.now(),
    },
    issuer,
  );

  const tokenRes = await fetch(`${baseUrl}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: regJson.client_id,
      client_secret: regJson.client_secret,
      redirect_uri: 'https://client.example.com/cb',
      code_verifier: verifier,
    }).toString(),
  });
  assert.equal(tokenRes.status, 200);
  const tokenJson = await tokenRes.json() as { access_token: string; refresh_token: string };

  const userinfoRes = await fetch(`${baseUrl}/oauth/userinfo`, {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  assert.equal(userinfoRes.status, 200);
  const uiJson = await userinfoRes.json() as { sub?: string; email?: string };
  assert.equal(uiJson.sub, 'google:integ-1');

  // Call MCP tools/list & tools/call using OAuth 2.1 Bearer JWT (with allowed scope mcp:tools)
  const mcpOk = await fetch(`${baseUrl}/api/mcp`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tokenJson.access_token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 101, method: 'tools/list' }),
  });
  assert.equal(mcpOk.status, 200);

  // Calling resources/list without mcp:resources scope must fail with 403 insufficient_scope
  const mcpInsufficient = await fetch(`${baseUrl}/api/mcp`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tokenJson.access_token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 102, method: 'resources/list' }),
  });
  assert.equal(mcpInsufficient.status, 403);
  assert.match(mcpInsufficient.headers.get('www-authenticate') ?? '', /insufficient_scope/);

  // Logout CSRF check: missing Origin rejected cleanly with 403; allowed Origin succeeds
  const badLogout = await fetch(`${baseUrl}/api/auth/logout`, { method: 'POST' });
  assert.equal(badLogout.status, 403);
  const okLogout = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com' },
  });
  assert.equal(okLogout.status, 200);
});

test('Per-user vault headers enable AI provider registry, Gemini, and Brave routes without server env keys and never mutate process.env', async () => {
  const prevGemini = process.env.GEMINI_API_KEY;
  const prevBrave = process.env.BRAVE_SEARCH_API_KEY;
  const prevCerebras = process.env.CEREBRAS_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.BRAVE_SEARCH_API_KEY;
  delete process.env.CEREBRAS_API_KEY;

  try {
    // 1. Without user vault header, providers stay unconfigured and Gemini image returns 503 GEMINI_API_KEY_NOT_CONFIGURED
    const noKeysProviders = await fetch(`${baseUrl}/api/ai/providers?task=text`, {
      headers: { Origin: 'https://studio.example.com' },
    });
    assert.equal(noKeysProviders.status, 200);
    const noKeysJson = await noKeysProviders.json() as {
      configuredForTask: string[];
      aiStudio: { geminiConfigured: boolean };
    };
    assert.equal(noKeysJson.aiStudio.geminiConfigured, false);
    assert.equal(noKeysJson.configuredForTask.includes('cerebras'), false);

    // 2. With user vault header, /api/ai/providers reports user-configured providers immediately (even while server env is empty)
    const vaultHeader = JSON.stringify({
      geminiApiKey: 'AIzaUserVaultKeyTest123456',
      cerebrasApiKey: 'csk_user_vault_key_123456',
      mistralApiKey: 'mistral_user_vault_123456',
      huggingfaceApiKey: 'hf_user_vault_token_123456',
      braveApiKey: 'BSA_user_vault_key_123456',
    });
    const withKeysProviders = await fetch(`${baseUrl}/api/ai/providers?task=text`, {
      headers: {
        Origin: 'https://studio.example.com',
        'X-Mungil-Provider-Keys': vaultHeader,
      },
    });
    assert.equal(withKeysProviders.status, 200);
    const withKeysJson = await withKeysProviders.json() as {
      configuredForTask: string[];
      aiStudio: { geminiConfigured: boolean };
    };
    assert.equal(withKeysJson.aiStudio.geminiConfigured, true);
    assert.equal(withKeysJson.configuredForTask.includes('google-gemini'), true);
    assert.equal(withKeysJson.configuredForTask.includes('cerebras'), true);
    assert.equal(withKeysJson.configuredForTask.includes('mistral'), true);
    assert.equal(withKeysJson.configuredForTask.includes('huggingface'), true);

    // Verify server process.env was NEVER mutated by request vault headers
    assert.equal(process.env.GEMINI_API_KEY, undefined);
    assert.equal(process.env.CEREBRAS_API_KEY, undefined);

    // 3. Passing X-Mungil-Gemini-Key bypasses the 503 GEMINI_API_KEY_NOT_CONFIGURED guard and reaches upstream client execution
    const origFetch = globalThis.fetch;
    let capturedGeminiRequestBody = '';
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('https://generativelanguage.googleapis.com/')) {
        capturedGeminiRequestBody = String(init?.body ?? '');
        return new Response(JSON.stringify({
          candidates: [{
            content: {
              parts: [{
                inlineData: {
                  mimeType: 'image/png',
                  data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
                },
              }],
            },
          }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.startsWith('https://api.search.brave.com/')) {
        const token = new Headers(init?.headers).get('X-Subscription-Token');
        assert.equal(token, 'BSA_user_search_override_999');
        return new Response(JSON.stringify({
          web: { results: [{ title: 'User Key Search OK', url: 'https://example.org/docs', description: 'Personal key used.' }] },
          query: { more_results_available: false },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return origFetch(input, init);
    }) as typeof fetch;

    try {
      const gemImgRes = await fetch(`${baseUrl}/api/images/gemini`, {
        method: 'POST',
        headers: {
          Origin: 'https://studio.example.com',
          'Content-Type': 'application/json',
          'X-Mungil-Gemini-Key': 'AIzaPersonalTestKeyForGemini99',
          'X-Forwarded-For': '198.51.100.31',
        },
        body: JSON.stringify({
          prompt: 'Lantern sprite', mode: 'create', model: 'gemini-nano-banana-3', aspectRatio: '1:1',
          camera: 'full-frame digital cinema camera', lens: 'classic anamorphic lens',
          focalLengthMm: 50, aperture: 'f/1.4',
          referenceImages: [
            { imageBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', mimeType: 'image/png' },
            { imageBase64: Buffer.from('RIFF0000WEBP', 'ascii').toString('base64'), mimeType: 'image/webp' },
          ],
        }),
      });
      assert.equal(gemImgRes.status, 201);
      const gemImgJson = await gemImgRes.json() as { provider?: string; dataUrl?: string };
      assert.equal(gemImgJson.provider, 'google-genai');
      assert.match(capturedGeminiRequestBody, /full-frame digital cinema camera/);
      assert.match(capturedGeminiRequestBody, /classic anamorphic lens/);
      assert.match(capturedGeminiRequestBody, /50mm focal length/);
      assert.equal(capturedGeminiRequestBody.includes('f/1.4'), true);
      assert.match(capturedGeminiRequestBody, /iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB/);
      assert.match(capturedGeminiRequestBody, /UklGRjAwMDBXRUJQ/);

      assert.match(gemImgJson.dataUrl ?? '', /^data:image\/png;base64,/);

      const unsupportedReferenceModel = await fetch(`${baseUrl}/api/images/gemini`, {
        method: 'POST',
        headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: 'Lantern sprite', mode: 'create', model: 'gemini-3.1-flash-lite-image',
          referenceImages: [{ imageBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', mimeType: 'image/png' }],
        }),
      });
      assert.equal(unsupportedReferenceModel.status, 400);
      const unsupportedReferenceBody = await unsupportedReferenceModel.json() as { code?: string };
      assert.equal(unsupportedReferenceBody.code, 'IMAGE_REFERENCE_MODEL_UNSUPPORTED');

      const invalidReferenceMime = await fetch(`${baseUrl}/api/images/gemini`, {
        method: 'POST',
        headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: 'Lantern sprite', mode: 'create', model: 'gemini-nano-banana-3',
          referenceImages: [{ imageBase64: 'bm90IGEgcG5nIGZpbGU=', mimeType: 'image/gif' }],
        }),
      });
      assert.equal(invalidReferenceMime.status, 400);
      const invalidReferenceBody = await invalidReferenceMime.json() as { code?: string };
      assert.equal(invalidReferenceBody.code, 'IMAGE_REFERENCE_MIME_UNSUPPORTED');

      const mismatchedReferenceSignature = await fetch(`${baseUrl}/api/images/gemini`, {
        method: 'POST',
        headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: 'Lantern sprite', mode: 'create', model: 'gemini-nano-banana-3',
          referenceImages: [{ imageBase64: 'bm90IGEgcG5nIGZpbGU=', mimeType: 'image/png' }],
        }),
      });
      assert.equal(mismatchedReferenceSignature.status, 400);
      const mismatchedReferenceBody = await mismatchedReferenceSignature.json() as { code?: string };
      assert.equal(mismatchedReferenceBody.code, 'IMAGE_REFERENCE_SIGNATURE_MISMATCH');

      // 4. Passing X-Mungil-Search-Key routes Brave search with user's key when server env is empty
      const searchRes = await fetch(`${baseUrl}/api/ai/web/search`, {
        method: 'POST',
        headers: {
          Origin: 'https://studio.example.com',
          'Content-Type': 'application/json',
          'X-Mungil-Search-Key': 'BSA_user_search_override_999',
          'X-Forwarded-For': '198.51.100.32',
        },
        body: JSON.stringify({ query: 'mungil engine architecture' }),
      });
      assert.equal(searchRes.status, 200);
      const searchJson = await searchRes.json() as { ok?: boolean; results?: Array<{ title: string }> };
      assert.equal(searchJson.ok, true);
      assert.equal(searchJson.results?.[0]?.title, 'User Key Search OK');
    } finally {
      globalThis.fetch = origFetch;
    }

    // 5. Reject/ignore malformed control-char user keys cleanly (never throw 500)
    const malformedRes = await fetch(`${baseUrl}/api/images/gemini`, {
      method: 'POST',
      headers: {
        Origin: 'https://studio.example.com',
        'Content-Type': 'application/json',
        'X-Mungil-Provider-Keys': '{not-valid-json',
      },
      body: JSON.stringify({ prompt: 'Lantern sprite', mode: 'create' }),
    });
    assert.equal(malformedRes.status, 503);
    const malformedJson = await malformedRes.json() as { code?: string };
    assert.equal(malformedJson.code, 'GEMINI_API_KEY_NOT_CONFIGURED');
  } finally {
    if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
    if (prevBrave !== undefined) process.env.BRAVE_SEARCH_API_KEY = prevBrave;
    if (prevCerebras !== undefined) process.env.CEREBRAS_API_KEY = prevCerebras;
  }
});

function toJwtBase64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function makeSignedTestFirebaseJwt(input: {
  privateKey: ReturnType<typeof generateKeyPairSync>['privateKey'];
  kid: string;
  payload: Record<string, unknown>;
}): string {
  const h = toJwtBase64Url(JSON.stringify({ alg: 'RS256', kid: input.kid, typ: 'JWT' }));
  const p = toJwtBase64Url(JSON.stringify(input.payload));
  const sig = signCrypto('RSA-SHA256', Buffer.from(`${h}.${p}`, 'ascii'), input.privateKey);
  return `${h}.${p}.${toJwtBase64Url(sig)}`;
}

test('Provider Vault default app fails closed for auth and unconfigured storage boundaries', async () => {
  const apiToken = process.env.MUNGIL_API_TOKEN!;
  const noAuthRes = await fetchWithoutTestAuth(`${baseUrl}/api/user/provider-vault`);
  assert.equal(noAuthRes.status, 401);
  assert.equal(noAuthRes.headers.get('cache-control'), 'no-store');

  const serviceTokenRes = await fetchWithoutTestAuth(`${baseUrl}/api/user/provider-vault`, {
    headers: { Authorization: `Bearer ${apiToken}` },
  });
  assert.equal(serviceTokenRes.status, 401);
  const serviceBody = await serviceTokenRes.json() as { code?: string };
  assert.equal(serviceBody.code, 'FIREBASE_AUTH_REQUIRED');

  const session = await oauthServerForTests.createSession({
    sub: 'google:oauth-non-firebase-user',
    email: 'oauth-user@example.test',
    emailVerified: true,
    name: 'OAuth User',
    provider: 'google-oidc',
    authenticatedAtMs: Date.now(),
  });
  const cookieOnlyRes = await fetchWithoutTestAuth(`${baseUrl}/api/user/provider-vault`, {
    headers: {
      Origin: 'https://studio.example.com',
      Cookie: `${OAUTH_SESSION_COOKIE_NAME}=${session.sessionId}`,
    },
  });
  assert.equal(cookieOnlyRes.status, 401);
});

test('Provider Vault enforces Firebase UID isolation, spoof rejection, metadata-only GET, migration read-back, revocation, and outage fail-closed', async () => {
  const keypair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...keypair.publicKey.export({ format: 'jwk' }), kid: 'vault-k1', alg: 'RS256', use: 'sig' };
  let nowSec = Math.floor(Date.now() / 1000);

  const revocationStore = new InMemoryFirebaseRevocationStore();
  const firebaseTokenVerifier = new FirebaseIdTokenVerifier({
    projectId: 'ace-catcher-n9brs',
    nowMs: () => nowSec * 1000,
    revocationStore,
    fetchImpl: async () => new Response(JSON.stringify({ keys: [jwk] }), { status: 200 }),
  });
  const vaultStore = new InMemoryProviderVaultServerStore();
  const vaultKeyring = parseProviderVaultKeyring(JSON.stringify({
    activeKeyId: 'vault-k1',
    keys: { 'vault-k1': randomBytes(32).toString('base64') },
  }));
  const vaultOAuth = new McpOAuthAuthorizationServer(new InMemoryMcpOAuthStore());
  const vaultApp = await createApp({
    serveFrontend: false,
    diagnosticsLogDir: testLogsDir,
    oauthServer: vaultOAuth,
    firebaseTokenVerifier,
    firebaseAccountStatusLookup: async (idToken: string) => {
      const payload = JSON.parse(Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString('utf8')) as {
        sub?: string;
        email_verified?: boolean;
      };
      return {
        uid: payload.sub ?? '',
        disabled: payload.sub === 'firebase_uid_disabled',
        emailVerified: payload.email_verified === true,
        validSince: 0,
      };
    },
    providerVaultStore: vaultStore,
    providerVaultKeyring: vaultKeyring,
  });

  const vaultServer = vaultApp.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    vaultServer.once('listening', resolve);
    vaultServer.once('error', reject);
  });
  const vaultPort = (vaultServer.address() as AddressInfo).port;
  const vaultUrl = `http://127.0.0.1:${vaultPort}`;

  try {
    const signAlice = (overrides: Record<string, unknown> = {}) => makeSignedTestFirebaseJwt({
      privateKey: keypair.privateKey,
      kid: 'vault-k1',
      payload: {
        iss: 'https://securetoken.google.com/ace-catcher-n9brs',
        aud: 'ace-catcher-n9brs',
        sub: 'firebase_uid_alice',
        email: 'alice@example.com',
        email_verified: true,
        iat: nowSec - 10,
        auth_time: nowSec - 10,
        exp: nowSec + 3600,
        ...overrides,
      },
    });
    const signDisabled = () => makeSignedTestFirebaseJwt({
      privateKey: keypair.privateKey,
      kid: 'vault-k1',
      payload: {
        iss: 'https://securetoken.google.com/ace-catcher-n9brs',
        aud: 'ace-catcher-n9brs',
        sub: 'firebase_uid_disabled',
        email: 'disabled@example.com',
        email_verified: true,
        iat: nowSec - 10,
        auth_time: nowSec - 10,
        exp: nowSec + 3600,
      },
    });
    const signBob = () => makeSignedTestFirebaseJwt({
      privateKey: keypair.privateKey,
      kid: 'vault-k1',
      payload: {
        iss: 'https://securetoken.google.com/ace-catcher-n9brs',
        aud: 'ace-catcher-n9brs',
        sub: 'firebase_uid_bob',
        email: 'bob@example.com',
        email_verified: true,
        iat: nowSec - 10,
        auth_time: nowSec - 10,
        exp: nowSec + 3600,
      },
    });

    const aliceToken = signAlice();
    const bobToken = signBob();
    const disabledToken = signDisabled();
    const disabledAccountResponse = await fetchWithoutTestAuth(`${vaultUrl}/api/user/provider-vault`, {
      headers: { Authorization: `Bearer ${disabledToken}` },
    });
    assert.equal(disabledAccountResponse.status, 401);
    const disabledAccountBody = await disabledAccountResponse.json() as { code?: string };
    assert.equal(disabledAccountBody.code, 'FIREBASE_ACCOUNT_INACTIVE');

    // 1. CORS allows PUT on /api/user/provider-vault for trusted origins
    const preflight = await fetchWithoutTestAuth(`${vaultUrl}/api/user/provider-vault`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://studio.example.com',
        'Access-Control-Request-Method': 'PUT',
        'Access-Control-Request-Headers': 'Authorization, Content-Type',
      },
    });
    assert.equal(preflight.status, 204);
    assert.match(preflight.headers.get('access-control-allow-methods') ?? '', /PUT/);

    // 2. OAuth cookie with same subject as a Firebase UID + invalid Bearer never falls back to OAuth session
    const oauthSessionWithSameSub = await vaultOAuth.createSession({
      sub: 'firebase_uid_alice',
      email: 'alice@example.com',
      emailVerified: true,
      name: 'Alice OAuth',
      provider: 'google-oidc',
      authenticatedAtMs: Date.now(),
    });
    const badBearerPlusCookie = await fetchWithoutTestAuth(`${vaultUrl}/api/user/provider-vault`, {
      headers: {
        Origin: 'https://studio.example.com',
        Authorization: 'Bearer invalid.jwt.token',
        Cookie: `${OAUTH_SESSION_COOKIE_NAME}=${oauthSessionWithSameSub.sessionId}`,
      },
    });
    assert.equal(badBearerPlusCookie.status, 401);

    // 3. Reject wrong-project, expired, and unverified tokens
    const wrongProject = await fetchWithoutTestAuth(`${vaultUrl}/api/user/provider-vault`, {
      headers: { Authorization: `Bearer ${signAlice({ aud: 'attacker-project' })}` },
    });
    assert.equal(wrongProject.status, 401);

    const expired = await fetchWithoutTestAuth(`${vaultUrl}/api/user/provider-vault`, {
      headers: { Authorization: `Bearer ${signAlice({ exp: nowSec - 60 })}` },
    });
    assert.equal(expired.status, 401);

    const unverified = await fetchWithoutTestAuth(`${vaultUrl}/api/user/provider-vault`, {
      headers: { Authorization: `Bearer ${signAlice({ email_verified: false })}` },
    });
    assert.equal(unverified.status, 403);

    // 4. PUT writes encrypted vault to Alice ONLY, ignoring spoofed uid/ownerId in JSON body
    const putAlice = await fetchWithoutTestAuth(`${vaultUrl}/api/user/provider-vault`, {
      method: 'PUT',
      headers: {
        Origin: 'https://studio.example.com',
        Authorization: `Bearer ${aliceToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        uid: 'firebase_uid_bob',
        ownerId: 'firebase_uid_bob',
        preferences: {
          preferUserKeys: true,
          preferredTextProvider: 'groq',
          preferredImageProvider: 'google-gemini',
        },
        secrets: {
          geminiApiKey: 'AIzaAliceRealVaultSecret999',
          groqApiKey: 'gsk_alice_real_groq_secret_888',
        },
      }),
    });
    assert.equal(putAlice.status, 200);
    assert.equal(putAlice.headers.get('cache-control'), 'no-store');
    const putAliceText = await putAlice.text();
    assert.equal(putAliceText.includes('AIzaAliceRealVaultSecret999'), false);
    assert.equal(putAliceText.includes('gsk_alice_real_groq_secret_888'), false);
    assert.equal(putAliceText.includes('vault-k1'), false);
    const putAliceJson = JSON.parse(putAliceText) as {
      ok: boolean;
      vault: { ownerId: string; hasVault: boolean; hasPersonalGeminiKey: boolean; configuredProviders: string[] };
    };
    assert.equal(putAliceJson.ok, true);
    assert.equal(putAliceJson.vault.ownerId, 'firebase_uid_alice');
    assert.equal(putAliceJson.vault.hasVault, true);
    assert.equal(putAliceJson.vault.hasPersonalGeminiKey, true);
    assert.deepEqual(putAliceJson.vault.configuredProviders, ['google-gemini', 'groq']);

    // 5. Cross-user isolation: Bob has zero access to Alice's vault and remained unaffected by spoofed body
    const getBob = await fetchWithoutTestAuth(`${vaultUrl}/api/user/provider-vault`, {
      headers: { Authorization: `Bearer ${bobToken}` },
    });
    assert.equal(getBob.status, 200);
    const getBobJson = await getBob.json() as { vault: { ownerId: string; hasVault: boolean; configuredProviders: string[] } };
    assert.equal(getBobJson.vault.ownerId, 'firebase_uid_bob');
    assert.equal(getBobJson.vault.hasVault, false);
    assert.deepEqual(getBobJson.vault.configuredProviders, []);

    // 6. Legacy migration for Bob preserves inert lmStudioApiToken and passes read-back verification
    vaultStore.seedLegacyPlaintext('firebase_uid_bob', {
      preferUserKeys: true,
      preferredTextProvider: 'cerebras',
      preferredImageProvider: 'local-fast-raster',
      keys: {
        cerebrasApiKey: 'csk_bob_legacy_key_777',
        lmStudioApiToken: 'legacy_lm_token_inert_keep',
      },
      createdAt: '2026-12-01T00:00:00.000Z',
    });
    const migrateBob = await fetchWithoutTestAuth(`${vaultUrl}/api/user/provider-vault/migrate`, {
      method: 'POST',
      headers: {
        Origin: 'https://studio.example.com',
        Authorization: `Bearer ${bobToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ uid: 'firebase_uid_alice' }),
    });
    assert.equal(migrateBob.status, 200);
    const migrateBobText = await migrateBob.text();
    assert.equal(migrateBobText.includes('csk_bob_legacy_key_777'), false);
    assert.equal(migrateBobText.includes('legacy_lm_token_inert_keep'), false);
    const migrateBobJson = JSON.parse(migrateBobText) as { status: string; readBackVerified: boolean; vault: { ownerId: string } };
    assert.equal(migrateBobJson.status, 'migrated');
    assert.equal(migrateBobJson.readBackVerified, true);
    assert.equal(migrateBobJson.vault.ownerId, 'firebase_uid_bob');

    const storedBobEnvelope = await vaultStore.getEnvelope('firebase_uid_bob');
    assert.ok(storedBobEnvelope);
    const decryptedBob = decryptProviderSecrets({
      envelope: storedBobEnvelope,
      expectedOwnerId: 'firebase_uid_bob',
      keyring: vaultKeyring,
    });
    assert.equal(decryptedBob.secrets.cerebrasApiKey, 'csk_bob_legacy_key_777');
    assert.equal(decryptedBob.secrets.lmStudioApiToken, 'legacy_lm_token_inert_keep');

    // Repeating migration is idempotent
    const migrateBobAgain = await fetchWithoutTestAuth(`${vaultUrl}/api/user/provider-vault/migrate`, {
      method: 'POST',
      headers: { Origin: 'https://studio.example.com', Authorization: `Bearer ${bobToken}` },
    });
    assert.equal(migrateBobAgain.status, 200);
    assert.equal(((await migrateBobAgain.json()) as { status: string }).status, 'already-migrated');

    // 7. Single-provider deletion removes only Gemini and preserves Groq
    const delAliceGemini = await fetchWithoutTestAuth(`${vaultUrl}/api/user/provider-vault/google-gemini`, {
      method: 'DELETE',
      headers: { Origin: 'https://studio.example.com', Authorization: `Bearer ${aliceToken}` },
    });
    assert.equal(delAliceGemini.status, 200);
    const delAliceJson = await delAliceGemini.json() as { changed: boolean; vault: { hasPersonalGeminiKey: boolean; configuredProviders: string[] } };
    assert.equal(delAliceJson.changed, true);
    assert.equal(delAliceJson.vault.hasPersonalGeminiKey, false);
    assert.deepEqual(delAliceJson.vault.configuredProviders, ['groq']);

    // 8. Session revocation immediately invalidates prior Alice token and admits fresher re-auth token
    const revokeRes = await fetchWithoutTestAuth(`${vaultUrl}/api/user/provider-vault/revoke-sessions`, {
      method: 'POST',
      headers: { Origin: 'https://studio.example.com', Authorization: `Bearer ${aliceToken}` },
    });
    assert.equal(revokeRes.status, 200);

    const revokedUse = await fetchWithoutTestAuth(`${vaultUrl}/api/user/provider-vault`, {
      headers: { Authorization: `Bearer ${aliceToken}` },
    });
    assert.equal(revokedUse.status, 401);
    assert.equal(((await revokedUse.json()) as { code?: string }).code, 'FIREBASE_TOKEN_REVOKED');

    nowSec += 5;
    const freshAliceToken = signAlice({ auth_time: nowSec, iat: nowSec, exp: nowSec + 3600 });
    const freshUse = await fetchWithoutTestAuth(`${vaultUrl}/api/user/provider-vault`, {
      headers: { Authorization: `Bearer ${freshAliceToken}` },
    });
    assert.equal(freshUse.status, 200);
    assert.equal(((await freshUse.json()) as { vault: { ownerId: string } }).vault.ownerId, 'firebase_uid_alice');

    // 9. Storage outage fails closed with 503
    const origGetEnvelope = vaultStore.getEnvelope.bind(vaultStore);
    vaultStore.getEnvelope = async () => {
      throw new (await import('./providerVaultStore.ts')).ProviderVaultStoreUnavailableError('Simulated storage outage');
    };
    const outageRes = await fetchWithoutTestAuth(`${vaultUrl}/api/user/provider-vault`, {
      headers: { Authorization: `Bearer ${freshAliceToken}` },
    });
    assert.equal(outageRes.status, 503);
    assert.equal(((await outageRes.json()) as { code?: string }).code, 'PROVIDER_VAULT_UNAVAILABLE');
    vaultStore.getEnvelope = origGetEnvelope;
  } finally {
    await new Promise<void>((resolve, reject) => {
      vaultServer.close((err) => err ? reject(err) : resolve());
    });
  }
});

test('Server vault routes scope decrypted credentials per route, isolate OAuth/service principals, enforce fail-closed Bearer precedence, and migrate owner legacyVault payloads', async () => {
  const prevEnv = {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    BRAVE_SEARCH_API_KEY: process.env.BRAVE_SEARCH_API_KEY,
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    CEREBRAS_API_KEY: process.env.CEREBRAS_API_KEY,
  };
  delete process.env.GEMINI_API_KEY;
  delete process.env.BRAVE_SEARCH_API_KEY;
  delete process.env.GROQ_API_KEY;
  delete process.env.CEREBRAS_API_KEY;

  const keypair = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...keypair.publicKey.export({ format: 'jwk' }), kid: 'vault-route-k1', alg: 'RS256', use: 'sig' };
  const nowSec = Math.floor(Date.now() / 1000);
  const firebaseTokenVerifier = new FirebaseIdTokenVerifier({
    projectId: 'ace-catcher-n9brs',
    nowMs: () => nowSec * 1000,
    revocationStore: new InMemoryFirebaseRevocationStore(),
    fetchImpl: async () => new Response(JSON.stringify({ keys: [jwk] }), { status: 200 }),
  });
  const baseStore = new InMemoryProviderVaultServerStore();
  // Simulate Starter Tier non-IAM store (no getLegacyPlaintext hook)
  const nonIamStore = {
    mode: baseStore.mode,
    getEnvelope: baseStore.getEnvelope.bind(baseStore),
    putEnvelope: baseStore.putEnvelope.bind(baseStore),
    deleteEnvelope: baseStore.deleteEnvelope.bind(baseStore),
    ping: baseStore.ping.bind(baseStore),
  };
  const vaultKeyring = parseProviderVaultKeyring(JSON.stringify({
    activeKeyId: 'vault-route-k1',
    keys: { 'vault-route-k1': randomBytes(32).toString('base64') },
  }));
  const vaultOAuth = new McpOAuthAuthorizationServer(new InMemoryMcpOAuthStore());
  const routeApp = await createApp({
    serveFrontend: false,
    diagnosticsLogDir: testLogsDir,
    oauthServer: vaultOAuth,
    firebaseTokenVerifier,
    firebaseAccountStatusLookup: async (idToken: string) => {
      const payload = JSON.parse(Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString('utf8')) as {
        sub?: string;
        email_verified?: boolean;
      };
      return {
        uid: payload.sub ?? '',
        disabled: false,
        emailVerified: payload.email_verified === true,
        validSince: 0,
      };
    },
    providerVaultStore: nonIamStore,
    providerVaultKeyring: vaultKeyring,
    rejectLegacyProviderHeaders: true,
  });

  const routeServer = routeApp.listen(0, '127.0.0.1');
  await new Promise<void>((resolve, reject) => {
    routeServer.once('listening', resolve);
    routeServer.once('error', reject);
  });
  const routeUrl = `http://127.0.0.1:${(routeServer.address() as AddressInfo).port}`;

  const signToken = (sub: string) => makeSignedTestFirebaseJwt({
    privateKey: keypair.privateKey,
    kid: 'vault-route-k1',
    payload: {
      iss: 'https://securetoken.google.com/ace-catcher-n9brs',
      aud: 'ace-catcher-n9brs',
      sub,
      email: `${sub}@example.com`,
      email_verified: true,
      iat: nowSec - 10,
      auth_time: nowSec - 10,
      exp: nowSec + 3600,
    },
  });

  const aliceToken = signToken('firebase_uid_alice');
  const bobToken = signToken('firebase_uid_bob');
  const serviceToken = process.env.MUNGIL_API_TOKEN!;
  const origFetch = globalThis.fetch;

  try {
    // 1. Starter Tier owner-uploaded legacyVault rejects mismatched ownerId and migrates matching ownerId with inert lmStudioApiToken preserved
    const spoofLegacy = await fetchWithoutTestAuth(`${routeUrl}/api/user/provider-vault/migrate`, {
      method: 'POST',
      headers: {
        Origin: 'https://studio.example.com',
        Authorization: `Bearer ${aliceToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        legacyVault: {
          ownerId: 'firebase_uid_bob',
          preferUserKeys: true,
          preferredTextProvider: 'groq',
          keys: { groqApiKey: 'gsk_spoofed_123' },
        },
      }),
    });
    assert.equal(spoofLegacy.status, 403);

    const migrateRes = await fetchWithoutTestAuth(`${routeUrl}/api/user/provider-vault/migrate`, {
      method: 'POST',
      headers: {
        Origin: 'https://studio.example.com',
        Authorization: `Bearer ${aliceToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        legacyVault: {
          ownerId: 'firebase_uid_alice',
          preferUserKeys: true,
          preferredTextProvider: 'groq',
          preferredImageProvider: 'auto',
          keys: {
            groqApiKey: 'gsk_alice_vault_groq_001',
            lmStudioApiToken: 'inert_lm_token_preserved',
          },
          createdAt: { seconds: 1765000000, nanoseconds: 0 },
        },
      }),
    });
    assert.equal(migrateRes.status, 200);
    const migrateJson = await migrateRes.json() as { status: string; readBackVerified: boolean; vault: { configuredProviders: string[] } };
    assert.equal(migrateJson.status, 'migrated');
    assert.equal(migrateJson.readBackVerified, true);
    assert.deepEqual(migrateJson.vault.configuredProviders, ['groq']);

    const migratedEnvelope = await nonIamStore.getEnvelope('firebase_uid_alice');
    assert.ok(migratedEnvelope);
    const decryptedMigrated = decryptProviderSecrets({
      envelope: migratedEnvelope,
      expectedOwnerId: 'firebase_uid_alice',
      keyring: vaultKeyring,
    });
    assert.equal(decryptedMigrated.secrets.groqApiKey, 'gsk_alice_vault_groq_001');
    assert.equal(decryptedMigrated.secrets.lmStudioApiToken, 'inert_lm_token_preserved');

    // 2. Route scoping before Alice adds Gemini/Brave: groq key does NOT unlock Gemini or Brave routes
    const aliceGeminiMissing = await fetchWithoutTestAuth(`${routeUrl}/api/images/gemini`, {
      method: 'POST',
      headers: {
        Origin: 'https://studio.example.com',
        Authorization: `Bearer ${aliceToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prompt: 'Lantern sprite', mode: 'create' }),
    });
    assert.equal(aliceGeminiMissing.status, 503);
    assert.equal(((await aliceGeminiMissing.json()) as { code?: string }).code, 'GEMINI_API_KEY_NOT_CONFIGURED');

    const aliceBraveMissing = await fetchWithoutTestAuth(`${routeUrl}/api/ai/web/search`, {
      method: 'POST',
      headers: {
        Origin: 'https://studio.example.com',
        Authorization: `Bearer ${aliceToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query: 'mungil architecture' }),
    });
    assert.equal(aliceBraveMissing.status, 503);
    assert.equal(((await aliceBraveMissing.json()) as { code?: string }).code, 'PROVIDER_NOT_CONFIGURED');

    // 3. Alice adds Gemini and Brave keys via encrypted server vault
    const putKeys = await fetchWithoutTestAuth(`${routeUrl}/api/user/provider-vault`, {
      method: 'PUT',
      headers: {
        Origin: 'https://studio.example.com',
        Authorization: `Bearer ${aliceToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        preferences: {
          preferUserKeys: true,
          preferredTextProvider: 'groq',
          preferredImageProvider: 'google-gemini',
        },
        secrets: {
          geminiApiKey: 'AIzaAliceVaultGeminiKey777',
          braveApiKey: 'BSA_alice_vault_brave_777',
        },
      }),
    });
    assert.equal(putKeys.status, 200);

    // 4. Alice invokes /api/ai/providers, /api/images/gemini, /api/ai/web/search, and /api/ai/prompt-director using server-side decrypted keys
    const observedUpstreamAuth: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('https://generativelanguage.googleapis.com/')) {
        return new Response(JSON.stringify({
          candidates: [{
            content: {
              parts: [{
                inlineData: {
                  mimeType: 'image/png',
                  data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
                },
              }],
            },
          }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.startsWith('https://api.search.brave.com/')) {
        observedUpstreamAuth.push(`brave:${new Headers(init?.headers).get('X-Subscription-Token') ?? ''}`);
        return new Response(JSON.stringify({
          web: { results: [{ title: 'Alice Vault Search', url: 'https://example.org/alice', description: 'Server decrypted key used.' }] },
          query: { more_results_available: false },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.startsWith('https://api.groq.com/')) {
        observedUpstreamAuth.push(`groq:${new Headers(init?.headers).get('Authorization') ?? ''}`);
        const { buildPromptDirectorPackageFallback } = await import('./promptDirector.ts');
        const validPackage = buildPromptDirectorPackageFallback('Build a cozy sky puzzle', {
          DimensionMode: '3D',
          CameraPerspective: 'third_person',
        });
        return new Response(JSON.stringify({
          choices: [{
            message: {
              content: JSON.stringify(validPackage),
            },
          }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return origFetch(input, init);
    }) as typeof fetch;

    const aliceProviders = await fetchWithoutTestAuth(`${routeUrl}/api/ai/providers?task=text`, {
      headers: { Origin: 'https://studio.example.com', Authorization: `Bearer ${aliceToken}` },
    });
    assert.equal(aliceProviders.status, 200);
    const aliceProvidersJson = await aliceProviders.json() as {
      configuredForTask: string[];
      aiStudio: { geminiConfigured: boolean };
    };
    assert.equal(aliceProvidersJson.aiStudio.geminiConfigured, true);
    assert.equal(aliceProvidersJson.configuredForTask.includes('groq'), true);

    const aliceImageRes = await fetchWithoutTestAuth(`${routeUrl}/api/images/gemini`, {
      method: 'POST',
      headers: {
        Origin: 'https://studio.example.com',
        Authorization: `Bearer ${aliceToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prompt: 'Vault lantern', mode: 'create', aspectRatio: '1:1' }),
    });
    assert.equal(aliceImageRes.status, 201);

    const aliceSearchRes = await fetchWithoutTestAuth(`${routeUrl}/api/ai/web/search`, {
      method: 'POST',
      headers: {
        Origin: 'https://studio.example.com',
        Authorization: `Bearer ${aliceToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query: 'mungil game spec' }),
    });
    assert.equal(aliceSearchRes.status, 200);
    assert.equal(observedUpstreamAuth.includes('brave:BSA_alice_vault_brave_777'), true);

    const aliceDirectorRes = await fetchWithoutTestAuth(`${routeUrl}/api/ai/prompt-director`, {
      method: 'POST',
      headers: {
        Origin: 'https://studio.example.com',
        Authorization: `Bearer ${aliceToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prompt: 'Build a cozy sky puzzle', provider: 'auto' }),
    });
    assert.equal(aliceDirectorRes.status, 200);
    const directorText = await aliceDirectorRes.text();
    assert.equal(directorText.includes('gsk_alice_vault_groq_001'), false);
    assert.equal(observedUpstreamAuth.includes('groq:Bearer gsk_alice_vault_groq_001'), true);

    // 5. Cross-namespace isolation: Bob, OAuth user (even with matching sub), and service token NEVER see Alice's vault
    const bobGeminiRes = await fetchWithoutTestAuth(`${routeUrl}/api/images/gemini`, {
      method: 'POST',
      headers: {
        Origin: 'https://studio.example.com',
        Authorization: `Bearer ${bobToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prompt: 'Bob attempt', mode: 'create' }),
    });
    assert.equal(bobGeminiRes.status, 503);

    const oauthSameSubSession = await vaultOAuth.createSession({
      sub: 'firebase_uid_alice',
      email: 'alice@example.com',
      emailVerified: true,
      name: 'Alice OAuth',
      provider: 'google-oidc',
      authenticatedAtMs: Date.now(),
    });

    const oauthProvidersRes = await fetchWithoutTestAuth(`${routeUrl}/api/ai/providers?task=text`, {
      headers: {
        Origin: 'https://studio.example.com',
        Cookie: `${OAUTH_SESSION_COOKIE_NAME}=${oauthSameSubSession.sessionId}`,
      },
    });
    assert.equal(oauthProvidersRes.status, 200);
    assert.equal(((await oauthProvidersRes.json()) as { aiStudio: { geminiConfigured: boolean } }).aiStudio.geminiConfigured, false);

    const serviceProvidersRes = await fetchWithoutTestAuth(`${routeUrl}/api/ai/providers?task=text`, {
      headers: { Authorization: `Bearer ${serviceToken}` },
    });
    assert.equal(serviceProvidersRes.status, 200);
    assert.equal(((await serviceProvidersRes.json()) as { aiStudio: { geminiConfigured: boolean } }).aiStudio.geminiConfigured, false);

    // 6. Invalid Firebase Bearer + valid OAuth cookie MUST fail closed with 401 (never fall back to OAuth)
    const badBearerOAuthFallback = await fetchWithoutTestAuth(`${routeUrl}/api/ai/providers?task=text`, {
      headers: {
        Origin: 'https://studio.example.com',
        Authorization: 'Bearer malformed.firebase.jwt',
        Cookie: `${OAUTH_SESSION_COOKIE_NAME}=${oauthSameSubSession.sessionId}`,
      },
    });
    assert.equal(badBearerOAuthFallback.status, 401);

    // 7. Reject legacy X-Mungil-* secret headers
    const legacyHeaderRes = await fetchWithoutTestAuth(`${routeUrl}/api/images/gemini`, {
      method: 'POST',
      headers: {
        Origin: 'https://studio.example.com',
        Authorization: `Bearer ${aliceToken}`,
        'X-Mungil-Gemini-Key': 'AIzaLegacyShouldBeRejected123',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prompt: 'Legacy reject', mode: 'create' }),
    });
    assert.equal(legacyHeaderRes.status, 400);
    assert.equal(((await legacyHeaderRes.json()) as { code?: string }).code, 'LEGACY_SECRET_HEADERS_DISABLED');

    const oauthLegacyRes = await fetchWithoutTestAuth(`${routeUrl}/api/ai/providers?task=text`, {
      headers: {
        Origin: 'https://studio.example.com',
        Cookie: `${OAUTH_SESSION_COOKIE_NAME}=${oauthSameSubSession.sessionId}`,
        'X-Mungil-Provider-Keys': JSON.stringify({ groqApiKey: 'gsk_legacy_reject' }),
      },
    });
    assert.equal(oauthLegacyRes.status, 400);
    assert.equal(((await oauthLegacyRes.json()) as { code?: string }).code, 'LEGACY_SECRET_HEADERS_DISABLED');
  } finally {
    globalThis.fetch = origFetch;
    if (prevEnv.GEMINI_API_KEY !== undefined) process.env.GEMINI_API_KEY = prevEnv.GEMINI_API_KEY;
    if (prevEnv.BRAVE_SEARCH_API_KEY !== undefined) process.env.BRAVE_SEARCH_API_KEY = prevEnv.BRAVE_SEARCH_API_KEY;
    if (prevEnv.GROQ_API_KEY !== undefined) process.env.GROQ_API_KEY = prevEnv.GROQ_API_KEY;
    if (prevEnv.CEREBRAS_API_KEY !== undefined) process.env.CEREBRAS_API_KEY = prevEnv.CEREBRAS_API_KEY;
    await new Promise<void>((resolve, reject) => {
      routeServer.close((err) => err ? reject(err) : resolve());
    });
  }
});



test('Provider Vault identity endpoint rejects requests without a Firebase ID token and rejects the privileged API token', async () => {
  const anonymous = await fetch(`${baseUrl}/api/user/provider-vault`);
  assert.equal(anonymous.status, 401);

  const serviceToken = await fetch(`${baseUrl}/api/user/provider-vault`, {
    headers: { Authorization: `Bearer ${process.env.MUNGIL_API_TOKEN}` },
  });
  assert.equal(serviceToken.status, 401);
});
