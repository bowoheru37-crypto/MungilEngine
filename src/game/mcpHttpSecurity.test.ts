import test from 'node:test';
import assert from 'node:assert/strict';
import { isMcpOriginAllowed } from '../engine/mcpHttpSecurity';

test('MCP Origin policy allows requests without a browser Origin header', () => {
  assert.equal(isMcpOriginAllowed(undefined, undefined), true);
});

test('MCP Origin policy requires an explicit allow-list for browser origins', () => {
  assert.equal(isMcpOriginAllowed('https://studio.example.com', undefined), false);
  assert.equal(isMcpOriginAllowed('https://studio.example.com', ''), false);
  assert.equal(
    isMcpOriginAllowed('https://studio.example.com', 'https://studio.example.com'),
    true
  );
});

test('MCP Origin policy rejects null, malformed, opaque and non-web origins', () => {
  for (const origin of ['null', '', 'not-a-url', 'file:///', 'javascript:alert(1)']) {
    assert.equal(isMcpOriginAllowed(origin, 'https://studio.example.com'), false, origin);
  }
});

test('MCP Origin policy requires exact origins and rejects URL components', () => {
  const allowed = 'https://studio.example.com, http://localhost:5173';
  assert.equal(isMcpOriginAllowed('https://studio.example.com', allowed), true);
  assert.equal(isMcpOriginAllowed('http://localhost:5173', allowed), true);
  assert.equal(isMcpOriginAllowed('https://studio.example.com.evil.test', allowed), false);
  assert.equal(isMcpOriginAllowed('https://studio.example.com:444', allowed), false);
  assert.equal(isMcpOriginAllowed('https://studio.example.com/path', allowed), false);
  assert.equal(isMcpOriginAllowed('https://user@studio.example.com', allowed), false);
});

test('MCP Origin policy ignores malformed allow-list entries', () => {
  assert.equal(
    isMcpOriginAllowed('https://studio.example.com', 'not-a-url, https://studio.example.com/path'),
    false
  );
});
