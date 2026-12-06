import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';

process.env.VERCEL = '1';
process.env.PUBLIC_APP_ORIGIN = 'https://studio.example.com';
delete process.env.GEMINI_API_KEY;
delete process.env.BACKEND_ALLOWED_ORIGINS;
delete process.env.MCP_ALLOWED_ORIGINS;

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

test('health endpoint responds without exposing provider secrets', async () => {
  const response = await fetch(`${baseUrl}/api/health`);
  assert.equal(response.status, 200);
  const body = await response.json() as Record<string, unknown>;
  assert.equal(body.ok, true);
  assert.equal('geminiConfigured' in body, false);
  assert.equal('apiKey' in body, false);
});

test('trusted configured Origin passes preflight and receives exact CORS headers', async () => {
  const response = await fetch(`${baseUrl}/api/health`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://studio.example.com' },
  });
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('access-control-allow-origin'), 'https://studio.example.com');
  assert.equal(response.headers.get('vary'), 'Origin');
});

test('untrusted Origin is rejected even when the request Host matches it', async () => {
  const statusCode = await new Promise<number>((resolve, reject) => {
    const request = http.request({
      hostname: '127.0.0.1',
      port: address.port,
      path: '/api/mcp',
      method: 'POST',
      headers: {
        Host: 'attacker.example',
        Origin: 'https://attacker.example',
        'Content-Type': 'application/json',
      },
    }, (response) => {
      response.resume();
      response.once('end', () => resolve(response.statusCode ?? 0));
    });
    request.once('error', reject);
    request.end(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }));
  });
  assert.equal(statusCode, 403);
});


test('malformed JSON receives a stable 400 response', async () => {
  const response = await fetch(`${baseUrl}/api/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"jsonrpc":',
  });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'Request body is invalid.' });
});

test('compressed JSON is rejected with 415 on bounded API routes', async () => {
  const response = await fetch(`${baseUrl}/api/mcp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Encoding': 'gzip',
    },
    body: '{"jsonrpc":"2.0","id":1,"method":"ping"}',
  });
  assert.equal(response.status, 415);
  assert.deepEqual(await response.json(), {
    error: 'Request content encoding or media type is not supported.',
  });
});

test('oversized MCP JSON bodies fail with 413 before route execution', async () => {
  const response = await fetch(`${baseUrl}/api/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', data: 'x'.repeat(100 * 1024) }),
  });
  assert.equal(response.status, 413);
  assert.deepEqual(await response.json(), { error: 'Request body is too large.' });
});


test('image edit route rejects unknown operations, malformed tint and unsafe intensity', async () => {
  const generated = await fetch(`${baseUrl}/api/images/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'Bounded image edit integration test', seed: 42, size: 64 }),
  });
  assert.equal(generated.status, 201);
  const image = await generated.json() as { id: string };

  const invalidCases = [
    { id: image.id, op: 'constructor' },
    { id: image.id, op: 'recolor_tint', tintHex: '#xyz' },
    { id: image.id, op: 'brightness_contrast', amount: 99 },
    { id: image.id, op: 'brightness_contrast', amount: -1 },
  ];
  for (const payload of invalidCases) {
    const response = await fetch(`${baseUrl}/api/images/edit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    assert.equal(response.status, 400);
  }

  const valid = await fetch(`${baseUrl}/api/images/edit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: image.id, op: 'flip_x' }),
  });
  assert.equal(valid.status, 200);
  const edited = await valid.json() as { id: string; editsApplied: string[] };
  assert.equal(edited.id, image.id);
  assert.ok(edited.editsApplied.includes('flip_x'));
});

test('generation create and read routes share the same Express app contract', async () => {
  const created = await fetch(`${baseUrl}/v1/generations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: 'Integration test sprite' }),
  });
  assert.equal(created.status, 201);
  const record = await created.json() as { id: string; prompt: string };
  assert.ok(record.id.startsWith('gen_'));
  assert.equal(record.prompt, 'Integration test sprite');

  const fetched = await fetch(`${baseUrl}/v1/generations/${encodeURIComponent(record.id)}`);
  assert.equal(fetched.status, 200);
  const fetchedRecord = await fetched.json() as { id: string };
  assert.equal(fetchedRecord.id, record.id);
});
