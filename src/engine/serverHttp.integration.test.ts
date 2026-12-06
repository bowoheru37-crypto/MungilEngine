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
delete process.env.MUNGIL_API_TOKEN;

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
      'Access-Control-Request-Headers': 'mcp-session-id,mcp-protocol-version',
    },
  });
  assert.equal(response.status, 204);
  assert.match(response.headers.get('access-control-allow-methods') ?? '', /DELETE/);
  assert.match(response.headers.get('access-control-allow-headers') ?? '', /Mcp-Session-Id/);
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

test('same-origin browser GETs use the exact Referer origin when Origin is omitted', async () => {
  const browserRead = await fetch(`${baseUrl}/v1/generations/not-a-valid-id`, {
    headers: { Referer: 'https://studio.example.com/editor' },
  });
  assert.equal(browserRead.status, 400);

  const machineRead = await fetch(`${baseUrl}/v1/generations/not-a-valid-id`);
  assert.equal(machineRead.status, 503);
});

test('MCP remains server-token protected even from an allowed browser origin', async () => {
  const response = await fetch(`${baseUrl}/api/mcp`, {
    method: 'POST',
    headers: { Origin: 'https://studio.example.com', 'Content-Type': 'application/json' },
    body: '{"jsonrpc":"2.0","id":1,"method":"ping"}',
  });
  assert.equal(response.status, 503);
});
