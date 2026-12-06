import test from 'node:test';
import assert from 'node:assert/strict';
import { handleMcpJsonRpc } from '../engine/mcpRouter';

test('JSON-RPC rejects malformed envelopes and invalid identifiers', () => {
  assert.deepEqual(handleMcpJsonRpc(null), {
    jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' },
  });
  const invalidArray = handleMcpJsonRpc([]);
  assert.equal((invalidArray as { error: { code: number } }).error.code, -32600);
  const invalidVersion = handleMcpJsonRpc({ jsonrpc: '1.0', id: 1, method: 'ping' });
  assert.equal((invalidVersion as { error: { code: number } }).error.code, -32600);
  const invalidId = handleMcpJsonRpc({ jsonrpc: '2.0', id: Number.NaN, method: 'ping' });
  assert.equal((invalidId as { error: { code: number } }).error.code, -32600);
  const fractionalId = handleMcpJsonRpc({ jsonrpc: '2.0', id: 1.5, method: 'ping' });
  assert.equal((fractionalId as { error: { code: number } }).error.code, -32600);
  const unsafeIntegerId = handleMcpJsonRpc({ jsonrpc: '2.0', id: Number.MAX_SAFE_INTEGER + 1, method: 'ping' });
  assert.equal((unsafeIntegerId as { error: { code: number } }).error.code, -32600);
  const nullId = handleMcpJsonRpc({ jsonrpc: '2.0', id: null, method: 'ping' });
  assert.equal((nullId as { error: { code: number } }).error.code, -32600);
  const invalidMethod = handleMcpJsonRpc({ jsonrpc: '2.0', id: 1, method: '' });
  assert.equal((invalidMethod as { error: { code: number } }).error.code, -32600);
});

test('JSON-RPC supports initialize, ping, tools/list, and suppresses notification responses', () => {
  const initialized = handleMcpJsonRpc({ jsonrpc: '2.0', id: 'init', method: 'initialize' });
  assert.equal((initialized as { result: { protocolVersion: string } }).result.protocolVersion, '2024-11-05');

  assert.deepEqual(handleMcpJsonRpc({ jsonrpc: '2.0', id: 2, method: 'ping' }), {
    jsonrpc: '2.0', id: 2, result: {},
  });

  const listed = handleMcpJsonRpc({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
  assert.ok(Array.isArray((listed as { result: { tools: unknown[] } }).result.tools));

  assert.equal(handleMcpJsonRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  assert.equal(handleMcpJsonRpc({ jsonrpc: '2.0', method: 'ping' }), null);
});

test('JSON-RPC validates method params and tool arguments before dispatch', () => {
  const invalidParams = handleMcpJsonRpc({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: [] });
  assert.equal((invalidParams as { error: { code: number } }).error.code, -32602);

  const missingName = handleMcpJsonRpc({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: {} });
  assert.equal((missingName as { error: { code: number } }).error.code, -32602);

  const invalidArgs = handleMcpJsonRpc({
    jsonrpc: '2.0', id: 6, method: 'tools/call',
    params: { name: 'mungil.world_rebase', arguments: [] },
  });
  assert.equal((invalidArgs as { error: { code: number } }).error.code, -32602);

  const unknown = handleMcpJsonRpc({ jsonrpc: '2.0', id: 7, method: 'unknown/method' });
  assert.equal((unknown as { error: { code: number } }).error.code, -32601);
});

test('JSON-RPC tool calls retain structured success and tool-error results', () => {
  const success = handleMcpJsonRpc({
    jsonrpc: '2.0', id: 8, method: 'tools/call',
    params: { name: 'mungil.world_rebase', arguments: { x: 1, y: 2, z: 3 } },
  });
  assert.equal((success as { result: { isError: boolean } }).result.isError, false);

  const failure = handleMcpJsonRpc({
    jsonrpc: '2.0', id: 9, method: 'tools/call',
    params: { name: 'mungil.gameplay_ai_action', arguments: { board: [] } },
  });
  assert.equal((failure as { result: { isError: boolean } }).result.isError, true);
});
