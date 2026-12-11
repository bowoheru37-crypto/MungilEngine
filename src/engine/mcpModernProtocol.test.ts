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
  assert.deepEqual(result.supportedVersions, ['2026-07-28']);
  assert.deepEqual(result.capabilities, { tools: {}, resources: {}, prompts: {}, completions: {} });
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

test('modern MCP accepts canonical Base64 sentinel for a tool-name header value', () => {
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


test('modern MCP exposes bounded read-only engine, canonical-contract, and language-spec resources', () => {
  const list = handleModernMcpHttpRequest(request('resources/list'), headers('resources/list'));
  assert.equal(list.status, 200, JSON.stringify(list.body));
  const listed = list.body?.result as Record<string, unknown>;
  assert.equal(listed.resultType, 'complete');
  assert.equal(listed.ttlMs, 300000);
  assert.equal(listed.cacheScope, 'public');
  const resources = listed.resources as Array<Record<string, unknown>>;
  assert.equal(resources.length, 3);
  assert.equal(resources[0]?.uri, 'mungil://engine/capabilities');
  assert.equal(resources[1]?.uri, 'mungil://engine/canonical-contracts');
  assert.equal(resources[2]?.uri, 'mungil://engine/mungil-lang-spec');

  const readMessage = request('resources/read', { uri: 'mungil://engine/capabilities' });
  const read = handleModernMcpHttpRequest(readMessage, headers('resources/read', 'mungil://engine/capabilities'));
  assert.equal(read.status, 200, JSON.stringify(read.body));
  const readResult = read.body?.result as Record<string, unknown>;
  assert.equal(readResult.resultType, 'complete');
  const contents = readResult.contents as Array<Record<string, unknown>>;
  assert.equal(contents.length, 1);
  assert.equal(contents[0]?.mimeType, 'application/json');
  const capabilityText = JSON.parse(String(contents[0]?.text)) as Record<string, unknown>;
  assert.equal(capabilityText.protocolVersion, '2026-07-28');
  assert.ok(Array.isArray(capabilityText.tools));
  assert.equal((capabilityText.tools as unknown[]).length, 11);

  const readContracts = handleModernMcpHttpRequest(
    request('resources/read', { uri: 'mungil://engine/canonical-contracts' }),
    headers('resources/read', 'mungil://engine/canonical-contracts'),
  );
  assert.equal(readContracts.status, 200);
  const contractPayload = JSON.parse(
    String(((readContracts.body?.result as { contents: Array<{ text: string }> }).contents[0])?.text),
  ) as { contractVersion: string; mobileBudgets: { fixedStepHz: number } };
  assert.equal(contractPayload.contractVersion, '7.1.0');
  assert.equal(contractPayload.mobileBudgets.fixedStepHz, 30);

  const readLang = handleModernMcpHttpRequest(
    request('resources/read', { uri: 'mungil://engine/mungil-lang-spec' }),
    headers('resources/read', 'mungil://engine/mungil-lang-spec'),
  );
  assert.equal(readLang.status, 200);
  const langPayload = JSON.parse(
    String(((readLang.body?.result as { contents: Array<{ text: string }> }).contents[0])?.text),
  ) as { keywords: string[]; intrinsics: string[]; sandboxLimits: { mbin2ProgramMaxWords: number } };
  assert.ok(langPayload.keywords.includes('enum'));
  assert.ok(langPayload.keywords.includes('for'));
  assert.ok(langPayload.intrinsics.includes('sign'));
  assert.equal(langPayload.sandboxLimits.mbin2ProgramMaxWords, 512);

  const missing = handleModernMcpHttpRequest(
    request('resources/read', { uri: 'file:///etc/passwd' }),
    headers('resources/read', 'file:///etc/passwd'),
  );
  assert.equal((missing.body?.error as { code: number }).code, -32602);
});

test('modern MCP exposes validated game production and mungil_script_authoring prompt templates', () => {
  const list = handleModernMcpHttpRequest(request('prompts/list'), headers('prompts/list'));
  assert.equal(list.status, 200, JSON.stringify(list.body));
  const listResult = list.body?.result as Record<string, unknown>;
  assert.equal(listResult.resultType, 'complete');
  assert.equal(listResult.ttlMs, 300000);
  assert.equal(listResult.cacheScope, 'public');
  const prompts = listResult.prompts as Array<Record<string, unknown>>;
  assert.equal(prompts.length, 2);
  assert.equal(prompts[0]?.name, 'game_production_brief');
  assert.equal(prompts[1]?.name, 'mungil_script_authoring');

  const getMessage = request('prompts/get', {
    name: 'game_production_brief',
    arguments: { brief: '2D platformer about a small robot exploring a forest', targetPlatform: 'android' },
  });
  const get = handleModernMcpHttpRequest(getMessage, headers('prompts/get', 'game_production_brief'));
  assert.equal(get.status, 200, JSON.stringify(get.body));
  const result = get.body?.result as Record<string, unknown>;
  assert.equal(result.resultType, 'complete');
  const messages = result.messages as Array<{ role: string; content: { type: string; text: string } }>;
  assert.equal(messages[0]?.role, 'user');
  assert.match(messages[0]?.content.text ?? '', /Target platform: android/);

  const scriptPrompt = handleModernMcpHttpRequest(
    request('prompts/get', {
      name: 'mungil_script_authoring',
      arguments: { goal: 'Patrol waypoints 1..4 in Q8.8', profile: '3d' },
    }),
    headers('prompts/get', 'mungil_script_authoring'),
  );
  assert.equal(scriptPrompt.status, 200);
  const scriptMessages = (scriptPrompt.body?.result as { messages: Array<{ content: { text: string } }> }).messages;
  assert.match(scriptMessages[0]?.content.text ?? '', /spawn3d/);

  const oversized = handleModernMcpHttpRequest(
    request('prompts/get', { name: 'game_production_brief', arguments: { brief: 'x'.repeat(3001) } }),
    headers('prompts/get', 'game_production_brief'),
  );
  assert.equal((oversized.body?.error as { code: number }).code, -32602);

  const unknownArgument = handleModernMcpHttpRequest(
    request('prompts/get', { name: 'game_production_brief', arguments: { brief: 'ok', filePath: '/etc/passwd' } }),
    headers('prompts/get', 'game_production_brief'),
  );
  assert.equal((unknownArgument.body?.error as { code: number }).code, -32602);

  // Reject excessive nesting depth or accessor properties on modern requests
  let deep: Record<string, unknown> = { leaf: 1 };
  for (let i = 0; i < 16; i += 1) deep = { child: deep };
  const deepRes = handleModernMcpHttpRequest(
    request('server/discover', { extra: deep }),
    headers('server/discover'),
  );
  assert.equal(deepRes.status, 400);
  assert.equal((deepRes.body?.error as { code: number }).code, -32600);
});

test('modern MCP negotiates Accept quality values and specificity safely', () => {
  const message = request('server/discover');
  const responseFor = (accept: string) => handleModernMcpHttpRequest(message, {
    ...headers('server/discover'),
    accept,
  }).status;

  assert.equal(responseFor('Application/JSON; charset=utf-8, TEXT/EVENT-STREAM; q=1'), 200);
  assert.equal(responseFor('application/json;q=0.5, text/event-stream;q=0.2'), 200);
  assert.equal(responseFor('application/json; profile="mcp;json", text/event-stream'), 200);
  assert.equal(responseFor('application/json;q=0, text/event-stream'), 406);
  assert.equal(responseFor('application/json, text/event-stream;q=0'), 406);
  assert.equal(responseFor('application/json;q=0, */*;q=1, text/event-stream'), 406);
  assert.equal(responseFor('application/json, text/event-stream;q=0, */*;q=1'), 406);
  assert.equal(responseFor('application/json;q=1.001, text/event-stream'), 406);
  assert.equal(responseFor('application/json;q=0.1234, text/event-stream'), 406);
  assert.equal(responseFor('application/json;q=0.5;q=1, text/event-stream'), 406);
  assert.equal(responseFor('application/json, text/event-stream,'), 406);
  assert.equal(responseFor('application/jsonp, text/event-stream'), 406);
  assert.equal(responseFor('application/json; profile="unterminated, text/event-stream'), 406);
});

test('modern MCP supports completion/complete for prompts and resource URIs', () => {
  const promptCompletion = handleModernMcpHttpRequest(
    request('completion/complete', {
      ref: { type: 'ref/prompt', name: 'mungil_script_authoring' },
      argument: { name: 'profile', value: 'p' },
    }),
    headers('completion/complete'),
  );
  assert.equal(promptCompletion.status, 200, JSON.stringify(promptCompletion.body));
  const compResult = promptCompletion.body?.result as { completion: { values: string[]; total: number } };
  assert.deepEqual(compResult.completion.values, ['pure']);
  assert.equal(compResult.completion.total, 1);

  const resourceCompletion = handleModernMcpHttpRequest(
    request('completion/complete', {
      ref: { type: 'ref/resource', uri: 'mungil://engine/capabilities' },
      argument: { name: 'uri', value: 'mungil://engine/m' },
    }),
    headers('completion/complete'),
  );
  assert.equal(resourceCompletion.status, 200);
  const resComp = resourceCompletion.body?.result as { completion: { values: string[] } };
  assert.deepEqual(resComp.completion.values, ['mungil://engine/mungil-lang-spec']);
});
