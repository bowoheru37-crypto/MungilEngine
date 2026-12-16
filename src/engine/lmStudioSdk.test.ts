import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLmStudioBaseUrl } from './lmStudioSdk';

test('LM Studio local endpoint defaults and loopback URLs are accepted', () => {
  assert.equal(normalizeLmStudioBaseUrl('ws://127.0.0.1:1234'), 'ws://127.0.0.1:1234');
  assert.equal(normalizeLmStudioBaseUrl('ws://localhost:1234'), 'ws://localhost:1234');
  assert.equal(normalizeLmStudioBaseUrl('wss://studio.example.test:1234'), 'wss://studio.example.test:1234');
});

test('plain WebSocket connections to public hosts are rejected', () => {
  assert.throws(() => normalizeLmStudioBaseUrl('ws://example.test:1234'), /Plain ws:\/\/ is allowed only for loopback/);
});

test('private LAN and mDNS connections require explicit opt-in', () => {
  assert.throws(() => normalizeLmStudioBaseUrl('ws://192.168.1.8:1234'));
  assert.throws(() => normalizeLmStudioBaseUrl('ws://10.0.0.2:1234'));
  assert.throws(() => normalizeLmStudioBaseUrl('ws://studio.local:1234'));
  assert.equal(normalizeLmStudioBaseUrl('ws://192.168.1.8:1234', true), 'ws://192.168.1.8:1234');
  assert.equal(normalizeLmStudioBaseUrl('ws://10.0.0.2:1234', true), 'ws://10.0.0.2:1234');
  assert.equal(normalizeLmStudioBaseUrl('ws://studio.local:1234', true), 'ws://studio.local:1234');
  assert.throws(() => normalizeLmStudioBaseUrl('ws://example.test:1234', true));
});

test('rejects unsupported schemes, credentials, paths, queries and fragments', () => {
  for (const endpoint of [
    'http://127.0.0.1:1234',
    'https://127.0.0.1:1234',
    'ws://user:pass@127.0.0.1:1234',
    'ws://127.0.0.1:1234/api',
    'ws://127.0.0.1:1234?token=x',
    'ws://127.0.0.1:1234#fragment',
    'not a URL',
  ]) {
    assert.throws(() => normalizeLmStudioBaseUrl(endpoint));
  }
});

test('bounds endpoint length and rejects missing endpoints', () => {
  assert.throws(() => normalizeLmStudioBaseUrl(''));
  assert.throws(() => normalizeLmStudioBaseUrl('wss://' + 'a'.repeat(520)));
});

test('private-network opt-in never permits special, link-local, metadata, or multicast targets', () => {
  for (const endpoint of [
    'ws://0.0.0.0:1234',
    'ws://169.254.169.254:1234',
    'ws://224.0.0.1:1234',
    'ws://255.255.255.255:1234',
    'ws://100.64.0.1:1234',
    'ws://[fe80::1]:1234',
    'ws://[ff02::1]:1234',
    'ws://[::]:1234',
    'wss://169.254.169.254:1234',
  ]) {
    assert.throws(() => normalizeLmStudioBaseUrl(endpoint, true), /cannot target unspecified, link-local, metadata, or multicast/);
  }
});

test('private opt-in still permits RFC1918 and ULA addresses', () => {
  assert.equal(normalizeLmStudioBaseUrl('ws://192.168.1.8:1234', true), 'ws://192.168.1.8:1234');
  assert.equal(normalizeLmStudioBaseUrl('ws://10.0.0.2:1234', true), 'ws://10.0.0.2:1234');
  assert.equal(normalizeLmStudioBaseUrl('ws://[fd12::1]:1234', true), 'ws://[fd12::1]:1234');
});


test('official LM Studio SDK runtime entrypoint loads with its declared Zod dependency', async () => {
  const sdk = await import('@lmstudio/sdk');
  assert.equal(typeof sdk.LMStudioClient, 'function');
  assert.equal(typeof sdk.rawFunctionTool, 'function');
});
