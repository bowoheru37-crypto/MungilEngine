import test from 'node:test';
import assert from 'node:assert/strict';
import {
  handleModernMcpHttpRequest,
  isModernMcpCandidate,
  MCP_MODERN_PROTOCOL_VERSION,
} from './mcpModernProtocol.ts';

const protocolKey = 'io.modelcontextprotocol/protocolVersion';
const capabilitiesKey = 'io.modelcontextprotocol/clientCapabilities';
const serverInfoKey = 'io.modelcontextprotocol/serverInfo';

function request(method: string, params: Record<string, unknown> = {}, id: string | number = 1) {
  return {
    jsonrpc: '2.0',
    id,
    method,
    params: {
      ...params,
      _meta: {
        [protocolKey]: MCP_MODERN_PROTOCOL_VERSION,
        [capabilitiesKey]: {},
        'io.modelcontextprotocol/clientInfo': { name: 'test-client', version: '1.0.0' },
      },
    },
  };
}

function headers(method: string, name?: string) {
  return {
    accept: 'application/json, text/event-stream',
    protocolVersion: MCP_MODERN_PROTOCOL_VERSION,
    method,
    ...(name === undefined ? {} : { name }),
  };
}

test('modern MCP discovery is stateless and advertises the implemented version and tools capability', () => {
  const message = request('server/discover');
  assert.equal(isModernMcpCandidate(message), true);
  const response = handleModernMcpHttpRequest(message, headers('server/discover'));
  assert.equal(response.status, 200, JSON.stringify(response.body));
  const result = response.body?.result as Record<string, unknown>;
  assert.equal(result.resultType, 'complete');
  assert.deepEqual(result.supportedVersions, [
    '2026-07-28', '2025-11-25', '2025-03-26', '2024-11-05',
  ]);
  assert.deepEqual(result.capabilities, { tools: {} });
  assert.equal(result.ttlMs, 0);
  assert.equal(result.cacheScope, 'private');
  assert.deepEqual((result._meta as Record<string, unknown>)[serverInfoKey], {
    name: 'mungil-engine-mcp',
    version: '7.1.0',
  });
});

test('modern MCP requires both JSON and event-stream in Accept', () => {
  const message = request('server/discover');
  const response = handleModernMcpHttpRequest(message, {
    ...headers('server/discover'),
    accept: 'application/json',
  });
  assert.equal(response.status, 406);
});

test('modern MCP requires the version metadata and matching protocol header', () => {
  const message = request('server/discover');
  const missing = handleModernMcpHttpRequest(message, { ...headers('server/discover'), protocolVersion: undefined });
  assert.equal(missing.status, 400);
  assert.equal((missing.body?.error as { code: number }).code, -32020);

  const mismatch = handleModernMcpHttpRequest(message, { ...headers('server/discover'), protocolVersion: '2025-11-25' });
  assert.equal((mismatch.body?.error as { code: number }).code, -32020);
});

test('modern MCP rejects unsupported versions with the supported version list', () => {
  const message = request('server/discover');
  const params = message.params as Record<string, unknown>;
  const meta = params._meta as Record<string, unknown>;
  meta[protocolKey] = '2027-01-01';
  const response = handleModernMcpHttpRequest(message, {
    ...headers('server/discover'),
    protocolVersion: '2027-01-01',
  });
  assert.equal(response.status, 400);
  const error = response.body?.error as { code: number; data: { supported: string[]; requested: string } };
  assert.equal(error.code, -32022);
  assert.deepEqual(error.data.supported, [MCP_MODERN_PROTOCOL_VERSION]);
  assert.equal(error.data.requested, '2027-01-01');
});

test('modern MCP validates required routing headers against body fields', () => {
  const message = request('tools/call', { name: 'mungil.explain_engine', arguments: { topic: 'physics' } });
  const missingMethod = handleModernMcpHttpRequest(message, { ...headers('tools/call'), method: undefined });
  assert.equal((missingMethod.body?.error as { code: number }).code, -32020);
  const methodMismatch = handleModernMcpHttpRequest(message, headers('tools/list', 'mungil.explain_engine'));
  assert.equal((methodMismatch.body?.error as { code: number }).code, -32020);
  const missingName = handleModernMcpHttpRequest(message, headers('tools/call'));
  assert.equal((missingName.body?.error as { code: number }).code, -32020);
  const nameMismatch = handleModernMcpHttpRequest(message, headers('tools/call', 'mungil.other'));
  assert.equal((nameMismatch.body?.error as { code: number }).code, -32020);
});

test('modern MCP accepts canonical Base64 sentinel for a non-ASCII tool name then compares decoded value', () => {
  const message = request('tools/call', { name: 'mungil.explain_engine', arguments: { topic: 'physics' } });
  const encoded = '=?base64?bXVuZ2lsLmV4cGxhaW5fZW5naW5l?=';
  const response = handleModernMcpHttpRequest(message, headers('tools/call', encoded));
  assert.equal(response.status, 200);
  const result = response.body?.result as Record<string, unknown>;
  assert.equal(result.resultType, 'complete');
});

test('modern MCP tools/list and tools/call stamp complete results and server identity', () => {
  const list = handleModernMcpHttpRequest(request('tools/list'), headers('tools/list'));
  assert.equal(list.status, 200, JSON.stringify(list.body));
  const listResult = list.body?.result as Record<string, unknown>;
  assert.equal(listResult.resultType, 'complete');
  assert.ok(Array.isArray(listResult.tools));
  assert.equal(listResult.ttlMs, 0);
  assert.equal(listResult.cacheScope, 'private');

  const callMessage = request('tools/call', {
    name: 'mungil.explain_engine',
    arguments: { topic: 'physics' },
  });
  const call = handleModernMcpHttpRequest(callMessage, headers('tools/call', 'mungil.explain_engine'));
  assert.equal(call.status, 200, JSON.stringify(call.body));
  const callResult = call.body?.result as Record<string, unknown>;
  assert.equal(callResult.resultType, 'complete');
  assert.equal(callResult.isError, false);
});

test('modern MCP never accepts protocol session ids', () => {
  const message = request('tools/list');
  const response = handleModernMcpHttpRequest(message, { ...headers('tools/list'), sessionId: 'legacy-session-id-1234' });
  assert.equal(response.status, 400);
  assert.equal((response.body?.error as { code: number }).code, -32020);
});

test('modern MCP legacy ping and initialize remain unsupported on modern requests', () => {
  for (const method of ['initialize', 'ping']) {
    const message = request(method);
    const response = handleModernMcpHttpRequest(message, headers(method));
    assert.equal(response.status, 404);
    assert.equal((response.body?.error as { code: number }).code, -32601);
  }
});
