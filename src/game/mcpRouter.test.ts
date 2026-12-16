import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dispatchMcpToolCall,
  handleMcpJsonRpc,
  MCP_MAX_TOOL_OUTPUT_BYTES,
  MCP_TOOL_CATALOG,
  serializeBoundedMcpToolOutput,
} from '../engine/mcpRouter';

const physics = {
  preset: 'Default', shape: 'aabb', width: 32, height: 32, radius: 16, mass: 1,
  restitution: 0.1, friction: 0.55, gravityScale: 1, isTrigger: false, linearDamping: 0.12,
};
const entity = (id: string, x: number) => ({
  id, name: id, kind: 'prop', x, y: 0, scale: 1, rotationDeg: 0, visible: true, physics: { ...physics },
});

test('JSON-RPC rejects malformed envelopes and invalid identifiers', () => {
  assert.deepEqual(handleMcpJsonRpc(null), {
    jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' },
  });
  assert.equal((handleMcpJsonRpc([]) as { error: { code: number } }).error.code, -32600);
  assert.equal((handleMcpJsonRpc({ jsonrpc: '1.0', id: 1, method: 'ping' }) as { error: { code: number } }).error.code, -32600);
  for (const id of [Number.NaN, Number.POSITIVE_INFINITY, 1.5, Number.MAX_SAFE_INTEGER + 1, null]) {
    assert.equal((handleMcpJsonRpc({ jsonrpc: '2.0', id, method: 'ping' }) as { error: { code: number } }).error.code, -32600);
  }
  assert.equal((handleMcpJsonRpc({ jsonrpc: '2.0', id: 1, method: '' }) as { error: { code: number } }).error.code, -32600);
});

test('JSON-RPC supports legacy initialize, ping, tools/list and notification suppression', () => {
  const initialized = handleMcpJsonRpc({ jsonrpc: '2.0', id: 'init', method: 'initialize' });
  assert.equal((initialized as { result: { protocolVersion: string } }).result.protocolVersion, '2024-11-05');
  assert.deepEqual(handleMcpJsonRpc({ jsonrpc: '2.0', id: 2, method: 'ping' }), { jsonrpc: '2.0', id: 2, result: {} });
  const listed = handleMcpJsonRpc({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
  assert.deepEqual((listed as { result: { tools: unknown[] } }).result.tools.map((tool: any) => tool.name), MCP_TOOL_CATALOG.map((tool) => tool.name));
  assert.equal(handleMcpJsonRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  assert.equal(handleMcpJsonRpc({ jsonrpc: '2.0', method: 'ping' }), null);
});

test('runtime schemas reject missing, unknown, oversized and wrongly typed arguments', () => {
  const cases = [
    { name: 'mungil.world_rebase', arguments: { x: '1', y: 2, z: 3 } },
    { name: 'mungil.world_rebase', arguments: { x: Number.NaN, y: 2, z: 3 } },
    { name: 'mungil.world_rebase', arguments: { x: 1, y: 2, z: 3, extra: true } },
    { name: 'mungil.optimize_asset', arguments: { sourceClass: 'invalid' } },
    { name: 'mungil.optimize_asset', arguments: { sourceClass: 'pixel_sprite', width: 0 } },
    { name: 'mungil.physics_preset', arguments: { entity: entity('a', 0), preset: 'unknown' } },
    { name: 'mungil.explain_engine', arguments: { topic: 'x'.repeat(257) } },
    { name: 'mungil.explain_engine', arguments: { topic: '   ' } },
    { name: 'mungil.forge_game_blueprint', arguments: { prompt: '  ' } },
    { name: 'mungil.forge_game_blueprint', arguments: { prompt: 'x', seed: 1.5 } },
  ];
  for (const params of cases) {
    const response = handleMcpJsonRpc({ jsonrpc: '2.0', id: 10, method: 'tools/call', params });
    assert.equal((response as { result: { isError: boolean } }).result.isError, true);
  }
  const huge = handleMcpJsonRpc({
    jsonrpc: '2.0', id: 11, method: 'tools/call',
    params: { name: 'mungil.explain_engine', arguments: { topic: 'x'.repeat(70 * 1024) } },
  });
  assert.equal((huge as { result: { isError: boolean } }).result.isError, true);
});

test('tool schemas validate nested scene entities before physics and collision operations', () => {
  const malformed = entity('bad', 0);
  (malformed.physics as { mass: number }).mass = Number.POSITIVE_INFINITY;
  const invalid = handleMcpJsonRpc({
    jsonrpc: '2.0', id: 12, method: 'tools/call',
    params: { name: 'mungil.physics_preset', arguments: { entity: malformed, preset: 'Default' } },
  });
  assert.equal((invalid as { result: { isError: boolean } }).result.isError, true);

  const valid = handleMcpJsonRpc({
    jsonrpc: '2.0', id: 13, method: 'tools/call',
    params: { name: 'mungil.check_collision_overlap', arguments: { a: entity('a', 0), b: entity('b', 10) } },
  });
  assert.equal((valid as { result: { isError: boolean } }).result.isError, false);
  const capsule = entity('capsule', 5);
  capsule.physics.shape = 'capsule';
  assert.throws(() => dispatchMcpToolCall('mungil.check_collision_overlap', {
    a: capsule, b: entity('b', 10),
  }), /capsule overlap is not supported/);
});

test('nested accessors are rejected before serialization without executing getters', () => {
  let getterCalls = 0;
  const unsafe = entity('unsafe', 0);
  Object.defineProperty(unsafe.physics, 'mass', {
    enumerable: true,
    get() { getterCalls += 1; return 1; },
  });
  const response = handleMcpJsonRpc({
    jsonrpc: '2.0', id: 18, method: 'tools/call',
    params: { name: 'mungil.physics_preset', arguments: { entity: unsafe, preset: 'Default' } },
  });
  assert.equal((response as { result: { isError: boolean } }).result.isError, true);
  assert.equal(getterCalls, 0);
});

test('group_entities is bounded, rejects coercion and produces deterministic IDs', () => {
  const entities = [entity('a', 0), entity('b', 10)];
  const args = { entities, selectedIds: ['a', 'b'] };
  const first = dispatchMcpToolCall('mungil.group_entities', args) as { container: { id: string } };
  const second = dispatchMcpToolCall('mungil.group_entities', args) as { container: { id: string } };
  assert.equal(first.container.id, second.container.id);
  assert.throws(() => dispatchMcpToolCall('mungil.group_entities', {
    entities, selectedIds: [1, 'b'],
  }), /expected string/);
  assert.throws(() => dispatchMcpToolCall('mungil.group_entities', {
    entities, selectedIds: ['a', 'a'],
  }), /duplicate IDs/);
  assert.throws(() => dispatchMcpToolCall('mungil.group_entities', {
    entities, selectedIds: ['a', 'b'], containerId: '../escape',
  }), /invalid format/);
});

test('gameplay board is strictly 7x7 and rejects object, oversized string and non-finite cells', () => {
  const invalidBoards = [
    Array.from({ length: 6 }, () => Array(7).fill(null)),
    Array.from({ length: 7 }, () => Array(6).fill(null)),
    Array.from({ length: 7 }, () => Array(7).fill({})),
    Array.from({ length: 7 }, () => Array(7).fill('x'.repeat(17))),
    Array.from({ length: 7 }, () => Array(7).fill(Number.POSITIVE_INFINITY)),
  ];
  for (const board of invalidBoards) {
    const response = handleMcpJsonRpc({
      jsonrpc: '2.0', id: 14, method: 'tools/call',
      params: { name: 'mungil.gameplay_ai_action', arguments: { board } },
    });
    assert.equal((response as { result: { isError: boolean } }).result.isError, true);
  }
});

test('valid tool calls preserve structured success and tool execution errors', () => {
  const success = handleMcpJsonRpc({
    jsonrpc: '2.0', id: 15, method: 'tools/call',
    params: { name: 'mungil.world_rebase', arguments: { x: 1, y: 2, z: 3 } },
  });
  assert.equal((success as { result: { isError: boolean } }).result.isError, false);
  const failure = handleMcpJsonRpc({
    jsonrpc: '2.0', id: 16, method: 'tools/call',
    params: { name: 'mungil.gameplay_ai_action', arguments: { board: [] } },
  });
  assert.equal((failure as { result: { isError: boolean } }).result.isError, true);
  const unknown = handleMcpJsonRpc({
    jsonrpc: '2.0', id: 17, method: 'tools/call',
    params: { name: 'unknown/tool', arguments: {} },
  });
  assert.equal((unknown as { result: { isError: boolean } }).result.isError, true);
});

function validToolFixtures(): Record<string, () => Record<string, unknown>> {
  const fullBoard = () => Array.from({ length: 7 }, () => Array(7).fill(null));
  return {
    'mungil.explain_engine': () => ({ topic: 'physics' }),
    'mungil.physics_preset': () => ({ entity: entity('physics', 0), preset: 'Default' }),
    'mungil.group_entities': () => ({ entities: [entity('a', 0), entity('b', 10)], selectedIds: ['a', 'b'] }),
    'mungil.check_collision_overlap': () => ({ a: entity('a', 0), b: entity('b', 10) }),
    'mungil.optimize_asset': () => ({ sourceClass: 'pixel_sprite' }),
    'mungil.forge_game_blueprint': () => ({ prompt: 'A small offline puzzle platformer', seed: 7 }),
    'mungil.world_rebase': () => ({ x: 1, y: 2, z: 3 }),
    'mungil.gameplay_ai_action': () => ({ board: fullBoard() }),
    'mungil.verify_canonical_contract': () => ({
      fixedStepHz: 30,
      drawCalls: 18,
      triangles: 22_000,
      audioVoices: 6,
      audioSampleRateHz: 44100,
      sceneNodes: 12,
      mbin2Words: 40,
      ramWordsUsed: 4,
    }),
    'mungil.compile_and_run_mungil': () => ({
      source: 'module test.mcp\ncapability emit\nfn main() -> void {\n  emit(7)\n}',
      optimize: true,
      maxSteps: 128,
      allowedCapabilities: ['emit'],
    }),
    'mungil.profile_mungil_targets': () => ({
      source: 'module test.profile\ncapability emit\nfn main() -> void {\n  let x: i32 = 9\n  emit(x << 2)\n}',
      optimize: true,
      maxSteps: 128,
      allowedCapabilities: ['emit'],
    }),
  };
}

function invalidValueForSchema(schema: Record<string, unknown>): unknown {
  switch (schema.type) {
    case 'object': return [];
    case 'array': return {};
    case 'string': return 42;
    case 'number': return Number.POSITIVE_INFINITY;
    case 'integer': return 1.5;
    case 'boolean': return 'true';
    default: return Symbol('invalid');
  }
}

test('MCP catalog and executable fixtures stay in exact parity', () => {
  const fixtures = validToolFixtures();
  assert.deepEqual(
    [...Object.keys(fixtures)].sort(),
    MCP_TOOL_CATALOG.map((tool) => tool.name).sort(),
  );
  for (const tool of MCP_TOOL_CATALOG) {
    const output = dispatchMcpToolCall(tool.name, fixtures[tool.name]!());
    assert.doesNotThrow(() => serializeBoundedMcpToolOutput(output), tool.name);
  }
});

test('every declared MCP tool property rejects a type-confused hostile value', () => {
  const fixtures = validToolFixtures();
  for (const tool of MCP_TOOL_CATALOG) {
    const properties = tool.inputSchema.properties as Record<string, Record<string, unknown>>;
    for (const [property, schema] of Object.entries(properties)) {
      const args = fixtures[tool.name]!();
      args[property] = invalidValueForSchema(schema);
      assert.throws(
        () => dispatchMcpToolCall(tool.name, args),
        TypeError,
        tool.name + '.' + property,
      );
    }
  }
});

test('nested physics numeric bounds reject non-finite, unsafe and out-of-domain values without mutating input', () => {
  const numericFields = ['width', 'height', 'radius', 'mass', 'restitution', 'friction', 'gravityScale', 'linearDamping'] as const;
  const hostileValues = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1, -1];
  for (const field of numericFields) {
    for (const value of hostileValues) {
      const candidate = entity('nested', 0);
      const before = structuredClone(candidate);
      (candidate.physics as unknown as Record<string, unknown>)[field] = value;
      const invalidSnapshot = structuredClone(candidate);
      assert.throws(() => dispatchMcpToolCall('mungil.physics_preset', { entity: candidate, preset: 'Default' }), TypeError);
      assert.deepEqual(candidate, invalidSnapshot);
      assert.notDeepEqual(candidate, before);
    }
  }
});

test('MCP tool output serializer accepts the exact byte limit and rejects overflow', () => {
  const exact = 'x'.repeat(MCP_MAX_TOOL_OUTPUT_BYTES - 2);
  const encoded = serializeBoundedMcpToolOutput(exact);
  assert.equal(new TextEncoder().encode(encoded).byteLength, MCP_MAX_TOOL_OUTPUT_BYTES);
  assert.throws(
    () => serializeBoundedMcpToolOutput('x'.repeat(MCP_MAX_TOOL_OUTPUT_BYTES - 1)),
    /256 KiB limit/,
  );
  const cyclic: Record<string, unknown> = {};
  cyclic.self = cyclic;
  assert.throws(() => serializeBoundedMcpToolOutput(cyclic), TypeError);
});

function schemaAtPath(
  root: Record<string, unknown>,
  path: Array<string | number>,
): Record<string, unknown> {
  let schema = root;
  for (const part of path) {
    if (typeof part === 'number') {
      schema = schema.items as Record<string, unknown>;
    } else {
      schema = (schema.properties as Record<string, Record<string, unknown>>)[part]!;
    }
  }
  return schema;
}


function collectSchemaLeafPaths(
  schema: Record<string, unknown>,
  path: Array<string | number> = [],
): Array<Array<string | number>> {
  if (schema.type === 'object') {
    const properties = schema.properties as Record<string, Record<string, unknown>> | undefined;
    return Object.entries(properties ?? {}).flatMap(([key, child]) =>
      collectSchemaLeafPaths(child, [...path, key]),
    );
  }
  if (schema.type === 'array' && schema.items && typeof schema.items === 'object') {
    return collectSchemaLeafPaths(schema.items as Record<string, unknown>, [...path, 0]);
  }
  return [path];
}

function setNestedValue(
  target: Record<string, unknown>,
  path: Array<string | number>,
  value: unknown,
): void {
  let current: Record<string, unknown> | unknown[] = target;
  for (let index = 0; index < path.length - 1; index += 1) {
    const key = path[index]!;
    const nextKey = path[index + 1]!;
    let next = (current as Record<string | number, unknown>)[key];
    if (next === undefined) {
      next = typeof nextKey === 'number' ? [] : {};
      (current as Record<string | number, unknown>)[key] = next;
    }
    current = next as Record<string, unknown> | unknown[];
  }
  const last = path[path.length - 1];
  if (last !== undefined) (current as Record<string | number, unknown>)[last] = value;
}

function hostileValueForLeaf(schema: Record<string, unknown>): unknown {
  switch (schema.type) {
    case 'object': return [];
    case 'array': return {};
    case 'string': return 42;
    case 'number': return Number.POSITIVE_INFINITY;
    case 'integer': return Number.MAX_SAFE_INTEGER + 1;
    case 'boolean': return 'false';
    default: return undefined;
  }
}

test('every nested and optional MCP schema leaf rejects deterministic type-confusion mutations', () => {
  const fixtures = validToolFixtures();
  let mutationCount = 0;

  for (const tool of MCP_TOOL_CATALOG) {
    const schema = tool.inputSchema;
    for (const path of collectSchemaLeafPaths(schema)) {
      const args = structuredClone(fixtures[tool.name]!());
      setNestedValue(args, path, hostileValueForLeaf(
        schemaAtPath(schema, path),
      ));
      const snapshot = structuredClone(args);
      assert.throws(
        () => dispatchMcpToolCall(tool.name, args),
        TypeError,
        tool.name + '.' + path.map(String).join('.'),
      );
      assert.deepEqual(args, snapshot, tool.name + ' must not mutate rejected input');
      mutationCount += 1;
    }
  }

  assert.ok(mutationCount >= 40, 'expected adversarial coverage across nested schema properties');
});


function nextDeterministicValue(state: { value: number }): number {
  let value = state.value >>> 0;
  value ^= value << 13;
  value ^= value >>> 17;
  value ^= value << 5;
  state.value = value >>> 0;
  return state.value / 0x1_0000_0000;
}

function collectSchemaMutationTargets(
  schema: Record<string, unknown>,
  path: Array<string | number> = [],
): Array<{ path: Array<string | number>; schema: Record<string, unknown> }> {
  if (Array.isArray(schema.anyOf)) {
    // Mutate against the complete union contract, not one branch in isolation.
    return [{ path, schema }];
  }
  if (schema.type === 'object') {
    const properties = schema.properties as Record<string, Record<string, unknown>> | undefined;
    return Object.entries(properties ?? {}).flatMap(([key, child]) =>
      collectSchemaMutationTargets(child, [...path, key]),
    );
  }
  if (schema.type === 'array' && schema.items && typeof schema.items === 'object') {
    return collectSchemaMutationTargets(schema.items as Record<string, unknown>, [...path, 0]);
  }
  return [{ path, schema }];
}

function seededInvalidValue(schema: Record<string, unknown>, random: number): unknown {
  const index = Math.floor(random * 5);
  if (Array.isArray(schema.anyOf)) return [undefined, {}, true, 1.5, []][index];
  switch (schema.type) {
    case 'null': return false;
    case 'string': return [null, 42, false, [], {}][index];
    case 'number': return [null, 'Infinity', Number.NaN, [], {}][index];
    case 'integer': return [null, 1.5, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1, '1'][index];
    case 'boolean': return [null, 0, 'true', [], {}][index];
    case 'array': return [null, {}, '[]', 1, false][index];
    case 'object': return [null, [], '{}', 1, false][index];
    default: return null;
  }
}

test('seeded adversarial mutation fuzz rejects malformed fields across the complete MCP catalog', () => {
  const fixtures = validToolFixtures();
  const targets = MCP_TOOL_CATALOG.flatMap((tool) =>
    collectSchemaMutationTargets(tool.inputSchema).map((target) => ({
      tool,
      path: target.path,
      schema: target.schema,
    })),
  );
  assert.ok(targets.length >= 40);
  const randomState = { value: 0x6d756e67 };
  const iterations = Math.max(320, targets.length * 8);

  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const targetIndex = Math.floor(nextDeterministicValue(randomState) * targets.length);
    const target = targets[targetIndex]!;
    const args = structuredClone(fixtures[target.tool.name]!());
    setNestedValue(args, target.path, seededInvalidValue(
      target.schema,
      nextDeterministicValue(randomState),
    ));
    const snapshot = structuredClone(args);

    assert.throws(
      () => dispatchMcpToolCall(target.tool.name, args),
      TypeError,
      `seed=0x6d756e67 iteration=${iteration} tool=${target.tool.name} path=${target.path.map(String).join('.')}`,
    );
    assert.deepEqual(args, snapshot, 'invalid fuzz input must not be mutated');
  }
});

test('mungil.verify_canonical_contract and mungil.compile_and_run_mungil enforce budgets, gas limits, and capabilities', () => {
  const budgetFail = dispatchMcpToolCall('mungil.verify_canonical_contract', {
    fixedStepHz: 60,
    drawCalls: 48,
    triangles: 60_000,
    sceneNodes: 200,
    mbin2Words: 4096,
    ramWordsUsed: 99,
  }) as { ok: boolean; violations: string[] };
  assert.equal(budgetFail.ok, false);
  assert.ok(budgetFail.violations.some((v) => v.includes('SIMULATION_STEP_CADENCE_MISMATCH')));
  assert.ok(budgetFail.violations.some((v) => v.includes('SCENE_NODE_COUNT_EXCEEDS_MOBILE_BUDGET')));
  assert.ok(budgetFail.violations.some((v) => v.includes('MBIN2_PROGRAM_EXCEEDS_WORD_CAP')));

  const runOk = dispatchMcpToolCall('mungil.compile_and_run_mungil', {
    source: [
      'module mcp.enum_loop',
      'capability emit, mem',
      'enum Mode { A = 2, B = 4 }',
      'fn main() -> void {',
      '  let acc: i32 = 0',
      '  for k in Mode.A..=Mode.B {',
      '    acc += k',
      '  }',
      '  mem_store(0, acc)',
      '  emit(acc)',
      '}',
    ].join('\n'),
    optimize: true,
    maxSteps: 256,
  }) as {
    ok: boolean;
    irVmParity: boolean;
    vm: { trap: string; memoryNonZero: Array<{ slot: number; value: number }> };
  };
  assert.equal(runOk.ok, true);
  assert.equal(runOk.irVmParity, true);
  assert.equal(runOk.vm.trap, 'OK');
  assert.deepEqual(runOk.vm.memoryNonZero, [{ slot: 0, value: 9 }]);

  const capDenied = dispatchMcpToolCall('mungil.compile_and_run_mungil', {
    source: 'module cap.test\ncapability spawn3d\nfn main() -> void { spawn3d(1, 2, 3) }',
    allowedCapabilities: ['emit'],
  }) as { ok: boolean; diagnostics: Array<{ code: string }> };
  assert.equal(capDenied.ok, false);
  assert.ok(capDenied.diagnostics.some((d) => d.code === 'MGL042'));

  const gasTrap = dispatchMcpToolCall('mungil.compile_and_run_mungil', {
    source: 'module gas.test\nfn main() -> void { loop { } }',
    maxSteps: 32,
  }) as { ok: boolean; vm: { trap: string } };
  assert.equal(gasTrap.ok, true);
  assert.equal(gasTrap.vm.trap, 'GAS_LIMIT');
});

test('MCP exposes 11 annotated tools, canonical resources (512 MBIN2 limit), prompts, completions, and multi-target profiling', () => {
  assert.equal(MCP_TOOL_CATALOG.length, 11);
  for (const tool of MCP_TOOL_CATALOG) {
    assert.equal(tool.annotations?.readOnlyHint, true);
    assert.equal(tool.annotations?.destructiveHint, false);
  }

  const init = handleMcpJsonRpc({ jsonrpc: '2.0', id: 100, method: 'initialize' }) as {
    result: { capabilities: Record<string, unknown> };
  };
  assert.ok(init.result.capabilities.resources);
  assert.ok(init.result.capabilities.prompts);
  assert.ok(init.result.capabilities.completions);

  const specRes = handleMcpJsonRpc({
    jsonrpc: '2.0',
    id: 101,
    method: 'resources/read',
    params: { uri: 'mungil://engine/mungil-lang-spec' },
  }) as { result: { contents: Array<{ text: string }> } };
  const spec = JSON.parse(specRes.result.contents[0]!.text) as { sandboxLimits: { mbin2ProgramMaxWords: number } };
  assert.equal(spec.sandboxLimits.mbin2ProgramMaxWords, 512);

  const compRes = handleMcpJsonRpc({
    jsonrpc: '2.0',
    id: 102,
    method: 'completion/complete',
    params: { ref: { type: 'ref/prompt', name: 'game_production_brief' }, argument: { name: 'targetPlatform', value: 'and' } },
  }) as { result: { completion: { values: string[] } } };
  assert.deepEqual(compRes.result.completion.values, ['android']);

  const singleProfile = dispatchMcpToolCall('mungil.profile_mungil_targets', {
    source: 'module prof.single\ncapability emit\nfn main() -> void {\n  let x: i32 = 9\n  emit(x << 2)\n}',
    optimize: true,
    maxSteps: 128,
    allowedCapabilities: ['emit'],
  }) as {
    ok: boolean;
    mode: string;
    irVmParity: boolean;
    sizes: { mbin2Words: number; mgc1Bytes: number; watBytes: number; c99Bytes: number };
    vm: { log: string[]; trap: string };
  };
  assert.equal(singleProfile.ok, true);
  assert.equal(singleProfile.mode, 'single-module');
  assert.equal(singleProfile.irVmParity, true);
  assert.equal(singleProfile.vm.trap, 'OK');
  assert.ok(singleProfile.vm.log.some((entry) => entry.includes('=36')));
  assert.ok(singleProfile.sizes.mbin2Words > 0);
  assert.ok(singleProfile.sizes.mgc1Bytes > 0);
  assert.ok(singleProfile.sizes.watBytes > 0);
  assert.ok(singleProfile.sizes.c99Bytes > 0);

  const multiProfile = dispatchMcpToolCall('mungil.profile_mungil_targets', {
    entryModule: 'game.main',
    modules: [
      { moduleName: 'game.math', source: 'module game.math\nconst SCALE: i32 = 4' },
      { moduleName: 'game.main', source: 'module game.main\ncapability emit\nimport game.math\nfn main() -> void { emit(7 * SCALE) }' },
    ],
    optimize: true,
    maxSteps: 128,
  }) as { ok: boolean; mode: string; irVmParity: boolean; vm: { log: string[] }; moduleCount: number; wasmCompatible: boolean; c99Compatible: boolean };
  assert.equal(multiProfile.ok, true);
  assert.equal(multiProfile.mode, 'multi-module');
  assert.equal(multiProfile.moduleCount, 2);
  assert.equal(multiProfile.irVmParity, true);
  assert.equal(multiProfile.wasmCompatible, true);
  assert.equal(multiProfile.c99Compatible, true);
  assert.ok(multiProfile.vm.log.some((entry) => entry.includes('=28')));

  const multiFnProfile = dispatchMcpToolCall('mungil.profile_mungil_targets', {
    entryModule: 'game.main',
    modules: [
      { moduleName: 'game.math', source: 'module game.math\nfn step(x: i32) -> i32 { return x + x }' },
      { moduleName: 'game.main', source: 'module game.main\ncapability emit\nimport game.math\nfn main() -> void { emit(step(14)) }' },
    ],
    optimize: true,
    maxSteps: 128,
  }) as { ok: boolean; mbin2Compatible: boolean; wasmCompatible: boolean; c99Compatible: boolean; irOracleLog: string[] };
  assert.equal(multiFnProfile.ok, true);
  assert.equal(multiFnProfile.mbin2Compatible, false);
  assert.equal(multiFnProfile.wasmCompatible, true);
  assert.equal(multiFnProfile.c99Compatible, true);
  assert.ok(multiFnProfile.irOracleLog.some((entry) => entry.includes('=28')));

  assert.throws(() => dispatchMcpToolCall('mungil.profile_mungil_targets', {}), TypeError);
});

