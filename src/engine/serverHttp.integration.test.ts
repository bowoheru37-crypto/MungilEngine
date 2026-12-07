import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';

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
delete process.env.META_MODEL_API_KEY;
delete process.env.META_API_KEY;
delete process.env.MODEL_API_KEY;
delete process.env.mungil_production_meta;
delete process.env.MUNGIL_API_TOKEN;
delete process.env.STABILITY_API_KEY;
delete process.env.STABLE_DIFFUSION_WEBUI_URL;
delete process.env.STABLE_DIFFUSION_WEBUI_USERNAME;
delete process.env.STABLE_DIFFUSION_WEBUI_PASSWORD;
delete process.env.COMFYUI_BASE_URL;
delete process.env.COMFYUI_WORKFLOW_JSON;
delete process.env.COMFYUI_NODE_MAP_JSON;
delete process.env.CLOUDFLARE_IMAGE_MODEL;

const { createApp } = await import('../../server');
const app = await createApp({ serveFrontend: false });
const server = app.listen(0, '127.0.0.1');
await new Promise<void>((resolve, reject) => {
  server.once('listening', resolve);
  server.once('error', reject);
});
const address = server.address() as AddressInfo;
const baseUrl = `http://127.0.0.1:${address.port}`;

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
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
    headers: { Origin: 'https://external.example', 'Access-Control-Request-Method': 'POST' },
  });
  assert.equal(trusted.status, 204);
  assert.equal(trusted.headers.get('access-control-allow-origin'), 'https://external.example');
  assert.match(trusted.headers.get('access-control-allow-methods') ?? '', /DELETE/);

  const untrusted = await fetch(`${baseUrl}/api/health`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://attacker.example', 'Access-Control-Request-Method': 'POST' },
  });
  assert.equal(untrusted.status, 403);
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
});

test('trusted browser origin can use public app routes without exposing the server gateway token', async () => {
  const browserRequest = await fetch(`${baseUrl}/api/ai/guide`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'How do I start a small platformer?' }),
  });
  assert.equal(browserRequest.status, 200);

  const generationBrowserRequest = await fetch(`${baseUrl}/v1/generations`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(generationBrowserRequest.status, 400);

  const nonBrowserRequest = await fetch(`${baseUrl}/api/ai/guide`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'How do I start a small platformer?' }),
  });
  assert.equal(nonBrowserRequest.status, 503);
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

test('same-origin browser GETs use the exact Referer origin when Origin is omitted', async () => {
  const browserRead = await fetch(`${baseUrl}/v1/generations/not-a-valid-id`, {
    headers: { Referer: 'https://studio.example.com/editor' },
  });
  assert.equal(browserRead.status, 400);

  const machineRead = await fetch(`${baseUrl}/v1/generations/not-a-valid-id`);
  assert.equal(machineRead.status, 503);
});

test('provider registry is browser-readable but never returns provider credentials', async () => {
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

test('prompt director browser route is origin-protected and reports missing providers safely', async () => {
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
  assert.equal(nonBrowser.status, 503);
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
  assert.equal(response.status, 503);
});

test('MCP remains server-token protected even from an allowed browser origin', async () => {
  const response = await fetch(`${baseUrl}/api/mcp`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: '{"jsonrpc":"2.0","id":1,"method":"ping"}',
  });
  assert.equal(response.status, 503);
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
  assert.equal(refererOnlyPost.status, 503);

  const refererOnlyGeneration = await fetch(`${baseUrl}/v1/generations`, {
    method: 'POST',
    headers: {
      Referer: 'https://studio.example.com/editor',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ prompt: 'A tiny ember lantern guardian' }),
  });
  assert.equal(refererOnlyGeneration.status, 503);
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
