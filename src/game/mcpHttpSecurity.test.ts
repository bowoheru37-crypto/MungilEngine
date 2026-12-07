import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isMcpOriginAllowed,
  MCP_LATEST_PROTOCOL_VERSION,
  MCP_SUPPORTED_PROTOCOL_VERSIONS,
  negotiateMcpProtocolVersion,
  validateMcpProtocolHeader,
} from '../engine/mcpHttpSecurity';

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


test('MCP legacy negotiation does not advertise the 2026 stateless protocol', () => {
  assert.equal(MCP_LATEST_PROTOCOL_VERSION, '2025-11-25');
  assert.deepEqual(MCP_SUPPORTED_PROTOCOL_VERSIONS, ['2024-11-05', '2025-03-26', '2025-11-25']);
  assert.deepEqual(negotiateMcpProtocolVersion(undefined), { ok: true, version: '2024-11-05' });
  assert.deepEqual(negotiateMcpProtocolVersion('2026-07-28'), {
    ok: false,
    reason: 'MCP 2026-07-28 is stateless and has no initialize/session handshake; it is not supported by this legacy endpoint.',
  });
  assert.equal(validateMcpProtocolHeader('2026-07-28').ok, false);
  assert.deepEqual(validateMcpProtocolHeader('2025-11-25'), { ok: true, version: '2025-11-25' });
});

test('unknown valid MCP revisions propose the latest implemented legacy version', () => {
  assert.deepEqual(negotiateMcpProtocolVersion('2099-01-01'), { ok: true, version: '2025-11-25' });
});
