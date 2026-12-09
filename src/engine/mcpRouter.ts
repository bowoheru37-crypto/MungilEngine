/**
 * Unified JSON-RPC 2.0 MCP Server & In-App Tool Router (Mungil Engine V7).
 * Runtime validation is enforced here; advertised JSON Schemas are never trusted client-side.
 */
import { computeChecksum, computeWordsChecksumHex } from './bytecode.ts';
import {
  CANONICAL_CONTRACT_VERSION,
  CANONICAL_MOBILE_BUDGETS,
  CANONICAL_SIMULATION_PHASES,
  verifyCrossSubsystemConformance,
} from './canonicalContracts.ts';
import { validateCanonicalV1Envelope } from './canonicalContractV1.ts';
import { optimizeAssetForMobileHardware } from './engineFusion.ts';
import { applyPhysicsPreset, checkEntityOverlap, createPhysicsConfig, groupHierarchyEntities } from './engineCore.ts';
import { generateCompleteGameBlueprint } from './generators.ts';
import { createSeededAgentKnowledgeBase } from './knowledgeBase.ts';
import { negotiateMcpProtocolVersion } from './mcpHttpSecurity.ts';
import {
  ALL_MUNGIL_CAPABILITIES,
  compileAndRunMungilSource,
  type MungilCapability,
} from './mungilLang.ts';
import { translateWorldPoint, worldPointFromMeters } from './worldScale.ts';
import type { PhysicsPresetId, SceneEntityNode } from './types.ts';

export interface McpToolSpec { name: string; description: string; inputSchema: Record<string, unknown> }

const kb = createSeededAgentKnowledgeBase();
const PHYSICS_PRESETS = ['Default', 'Bouncy', 'Heavy', 'Ghost', 'Slippery'] as const;
const COLLISION_SHAPES = ['aabb', 'circle', 'capsule'] as const;
const SOURCE_CLASSES = ['pixel_sprite', 'image_png_webp', 'unreal_3d_model'] as const;
const OBJECT_SCHEMA = (properties: Record<string, unknown>, required: string[]): Record<string, unknown> =>
  ({ type: 'object', additionalProperties: false, maxProperties: 16, properties, required });

const PHYSICS_SCHEMA: Record<string, unknown> = {
  type: 'object', additionalProperties: false,
  required: ['preset', 'shape', 'width', 'height', 'radius', 'mass', 'restitution', 'friction', 'gravityScale', 'isTrigger', 'linearDamping'],
  properties: {
    preset: { type: 'string', enum: PHYSICS_PRESETS }, shape: { type: 'string', enum: COLLISION_SHAPES },
    width: { type: 'number', minimum: 0, maximum: 100000 }, height: { type: 'number', minimum: 0, maximum: 100000 },
    radius: { type: 'number', minimum: 0, maximum: 100000 }, mass: { type: 'number', minimum: 0, maximum: 1000000 },
    restitution: { type: 'number', minimum: 0, maximum: 1 }, friction: { type: 'number', minimum: 0, maximum: 1 },
    gravityScale: { type: 'number', minimum: 0, maximum: 100 }, isTrigger: { type: 'boolean' },
    linearDamping: { type: 'number', minimum: 0, maximum: 100 },
  },
};
const ENTITY_SCHEMA: Record<string, unknown> = {
  type: 'object', additionalProperties: false,
  required: ['id', 'name', 'kind', 'x', 'y', 'scale', 'rotationDeg', 'visible', 'physics'],
  properties: {
    id: { type: 'string', minLength: 1, maxLength: 96, pattern: '^[a-zA-Z0-9_-]+$' },
    name: { type: 'string', minLength: 1, maxLength: 120 },
    kind: { type: 'string', enum: ['player', 'enemy', 'prop', 'trigger', 'light', 'platform'] },
    x: { type: 'number', minimum: -10000000, maximum: 10000000 },
    y: { type: 'number', minimum: -10000000, maximum: 10000000 },
    z: { type: 'number', minimum: -10000000, maximum: 10000000 },
    scale: { type: 'number', minimum: 0.01, maximum: 100 },
    rotationDeg: { type: 'number', minimum: -360000, maximum: 360000 },
    visible: { type: 'boolean' }, physics: PHYSICS_SCHEMA, tag: { type: 'string', maxLength: 64 },
  },
};

export const MCP_TOOL_CATALOG: readonly McpToolSpec[] = [
  { name: 'mungil.explain_engine', description: 'Search the consolidated Mungil Engine knowledge base.',
    inputSchema: OBJECT_SCHEMA({ topic: { type: 'string', minLength: 1, maxLength: 256 } }, ['topic']) },
  { name: 'mungil.physics_preset', description: 'Apply a validated physics preset to a complete scene entity.',
    inputSchema: OBJECT_SCHEMA({ entity: ENTITY_SCHEMA, preset: { type: 'string', enum: PHYSICS_PRESETS } }, ['entity', 'preset']) },
  { name: 'mungil.group_entities', description: 'Group selected scene entities. Omitted containerId is generated deterministically.',
    inputSchema: OBJECT_SCHEMA({
      entities: { type: 'array', minItems: 2, maxItems: 256, items: ENTITY_SCHEMA },
      selectedIds: { type: 'array', minItems: 2, maxItems: 256, items: { type: 'string', minLength: 1, maxLength: 96, pattern: '^[a-zA-Z0-9_-]+$' } },
      containerName: { type: 'string', minLength: 1, maxLength: 80 },
      containerId: { type: 'string', minLength: 1, maxLength: 96, pattern: '^[a-zA-Z0-9_-]+$' },
    }, ['entities', 'selectedIds']) },
  { name: 'mungil.check_collision_overlap', description: 'Check overlap between two complete scene entities.',
    inputSchema: OBJECT_SCHEMA({ a: ENTITY_SCHEMA, b: ENTITY_SCHEMA }, ['a', 'b']) },
  { name: 'mungil.optimize_asset', description: 'Compute a bounded mobile optimization plan for a 2D or 3D asset.',
    inputSchema: OBJECT_SCHEMA({
      sourceClass: { type: 'string', enum: SOURCE_CLASSES },
      rawTriangles: { type: 'integer', minimum: 0, maximum: 10000000 },
      width: { type: 'number', minimum: 1, maximum: 16384 }, height: { type: 'number', minimum: 1, maximum: 16384 },
      instanceCount: { type: 'integer', minimum: 1, maximum: 100000 },
      archetype: { type: 'string', enum: ['character', 'prop', 'citadel', 'vehicle', 'crystal'] },
    }, ['sourceClass']) },
  { name: 'mungil.forge_game_blueprint', description: 'Generate a bounded GameBlueprint with an optional deterministic seed.',
    inputSchema: OBJECT_SCHEMA({ prompt: { type: 'string', minLength: 1, maxLength: 4000 }, seed: { type: 'integer', minimum: 0, maximum: 4294967295 } }, ['prompt']) },
  { name: 'mungil.world_rebase', description: 'Compute bounded world coordinates translated in 1km chunks.',
    inputSchema: OBJECT_SCHEMA({
      x: { type: 'number', minimum: -1000000000000, maximum: 1000000000000 },
      y: { type: 'number', minimum: -1000000000000, maximum: 1000000000000 },
      z: { type: 'number', minimum: -1000000000000, maximum: 1000000000000 },
      dx: { type: 'number', minimum: -1000000000, maximum: 1000000000 },
      dy: { type: 'number', minimum: -1000000000, maximum: 1000000000 },
      dz: { type: 'number', minimum: -1000000000, maximum: 1000000000 },
    }, ['x', 'y', 'z']) },
  { name: 'mungil.gameplay_ai_action', description: 'Return a deterministic tactical move on a 7x7 arena grid.',
    inputSchema: OBJECT_SCHEMA({
      board: { type: 'array', minItems: 7, maxItems: 7, items: { type: 'array', minItems: 7, maxItems: 7, items: { anyOf: [{ type: 'null' }, { type: 'string', maxLength: 16 }, { type: 'integer' }] } } },
      player: { type: 'string', maxLength: 32 },
    }, ['board']) },
  { name: 'mungil.verify_canonical_contract', description: 'Validate simulation, scene, audio, or Mungil VM budgets against canonical mobile contracts.',
    inputSchema: OBJECT_SCHEMA({
      fixedStepHz: { type: 'integer', minimum: 1, maximum: 240 },
      drawCalls: { type: 'integer', minimum: 0, maximum: 10000 },
      triangles: { type: 'integer', minimum: 0, maximum: 10000000 },
      audioVoices: { type: 'integer', minimum: 0, maximum: 128 },
      audioSampleRateHz: { type: 'integer', enum: [22050, 44100, 48000] },
      sceneNodes: { type: 'integer', minimum: 0, maximum: 10000 },
      mbin2Words: { type: 'integer', minimum: 0, maximum: 65536 },
      ramWordsUsed: { type: 'integer', minimum: 0, maximum: 1024 },
      envelope: { type: 'object' },
    }, []) },
  { name: 'mungil.compile_and_run_mungil', description: 'Compile and execute bounded .mg source through Typed IR verifier, optimizer, MBIN2 assembler, and Register VM.',
    inputSchema: OBJECT_SCHEMA({
      source: { type: 'string', minLength: 1, maxLength: 8192 },
      optimize: { type: 'boolean' },
      maxSteps: { type: 'integer', minimum: 1, maximum: 1024 },
      allowedCapabilities: {
        type: 'array',
        minItems: 0,
        maxItems: 4,
        items: { type: 'string', enum: ALL_MUNGIL_CAPABILITIES },
      },
    }, ['source']) },
];

const MAX_TOOL_ARGUMENT_BYTES = 64 * 1024;
export const MCP_MAX_TOOL_OUTPUT_BYTES = 256 * 1024;
const MAX_SCHEMA_DEPTH = 12;

/** Serialize a tool result only when it stays within the protocol response budget. */
export function serializeBoundedMcpToolOutput(value: unknown): string {
  const encoded = JSON.stringify(value);
  if (typeof encoded !== 'string') throw new TypeError('Tool output is not JSON-serializable');
  if (new TextEncoder().encode(encoded).byteLength > MCP_MAX_TOOL_OUTPUT_BYTES) {
    throw new RangeError('Tool output exceeds the 256 KiB limit');
  }
  return encoded;
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
export function hasOnlyDataProperties(value: Record<string, unknown>): boolean {
  const descriptors = Object.getOwnPropertyDescriptors(value);
  return Reflect.ownKeys(value).every((key) =>
    typeof key === 'string' && Object.prototype.hasOwnProperty.call(descriptors, key) && 'value' in descriptors[key]!
  );
}
function validateAgainstSchema(value: unknown, schema: Record<string, unknown>, path: string, depth = 0): string | null {
  if (depth > MAX_SCHEMA_DEPTH) return path + ': maximum nesting depth exceeded';
  if (Array.isArray(schema.anyOf)) {
    for (const candidate of schema.anyOf) {
      if (isPlainRecord(candidate) && validateAgainstSchema(value, candidate, path, depth + 1) === null) return null;
    }
    return path + ': no allowed schema matched';
  }
  const type = schema.type;
  if (type === 'null') return value === null ? null : path + ': expected null';
  if (type === 'object') {
    if (!isPlainRecord(value) || !hasOnlyDataProperties(value)) return path + ': expected object';
    const properties = (schema.properties ?? {}) as Record<string, Record<string, unknown>>;
    const keys = Object.keys(value);
    if (typeof schema.maxProperties === 'number' && keys.length > schema.maxProperties) return path + ': too many properties';
    const required = Array.isArray(schema.required) ? schema.required as string[] : [];
    for (const key of required) if (!Object.prototype.hasOwnProperty.call(value, key)) return path + '.' + key + ': required';
    if (schema.additionalProperties === false) {
      for (const key of keys) if (!Object.prototype.hasOwnProperty.call(properties, key)) return path + '.' + key + ': unknown property';
    }
    for (const key of keys) {
      const child = properties[key];
      if (child) {
        const error = validateAgainstSchema(value[key], child, path + '.' + key, depth + 1);
        if (error) return error;
      }
    }
    return null;
  }
  if (type === 'array') {
    if (!Array.isArray(value)) return path + ': expected array';
    if (typeof schema.minItems === 'number' && value.length < schema.minItems) return path + ': too few items';
    if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) return path + ': too many items';
    if (schema.items && isPlainRecord(schema.items)) {
      for (let i = 0; i < value.length; i += 1) {
        const error = validateAgainstSchema(value[i], schema.items, path + '[' + i + ']', depth + 1);
        if (error) return error;
      }
    }
    return null;
  }
  if (type === 'string') {
    if (typeof value !== 'string') return path + ': expected string';
    if (typeof schema.minLength === 'number' && value.length < schema.minLength) return path + ': string too short';
    if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) return path + ': string too long';
    if (typeof schema.pattern === 'string' && !new RegExp(schema.pattern).test(value)) return path + ': invalid format';
  } else if (type === 'number' || type === 'integer') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return path + ': expected finite number';
    if (type === 'integer' && !Number.isSafeInteger(value)) return path + ': expected safe integer';
    if (typeof schema.minimum === 'number' && value < schema.minimum) return path + ': below minimum';
    if (typeof schema.maximum === 'number' && value > schema.maximum) return path + ': above maximum';
  } else if (type === 'boolean' && typeof value !== 'boolean') return path + ': expected boolean';
  if (Array.isArray(schema.enum) && !schema.enum.some((entry) => entry === value)) return path + ': unsupported value';
  return null;
}
export function isBoundedJsonData(value: unknown, depth = 0, ancestors = new Set<object>(), budget = { nodes: 0 }): boolean {
  budget.nodes += 1;
  if (budget.nodes > 20000 || depth > MAX_SCHEMA_DEPTH) return false;
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'object') return false;
  if (ancestors.has(value)) return false;
  ancestors.add(value);
  let valid = true;
  if (Array.isArray(value)) {
    if (value.length > 10000) valid = false;
    const keys = Reflect.ownKeys(value);
    if (keys.some((key) => key !== 'length' && (typeof key !== 'string' || !/^(0|[1-9][0-9]*)$/.test(key)))) valid = false;
    for (let i = 0; valid && i < value.length; i += 1) {
      const descriptor = Object.getOwnPropertyDescriptor(value, String(i));
      if (!descriptor || !('value' in descriptor) || !isBoundedJsonData(descriptor.value, depth + 1, ancestors, budget)) valid = false;
    }
  } else if (isPlainRecord(value) && hasOnlyDataProperties(value)) {
    const keys = Object.keys(value);
    if (keys.length > 256) valid = false;
    for (const key of keys) {
      if (!isBoundedJsonData(value[key], depth + 1, ancestors, budget)) { valid = false; break; }
    }
  } else {
    valid = false;
  }
  ancestors.delete(value);
  return valid;
}

function validateToolArguments(name: string, args: Record<string, unknown>): string | null {
  const tool = MCP_TOOL_CATALOG.find((entry) => entry.name === name);
  if (!tool) return 'Unknown tool';
  if (!isBoundedJsonData(args)) return 'Arguments must contain only bounded, finite JSON data';
  const error = validateAgainstSchema(args, tool.inputSchema, 'arguments');
  if (error) return error;
  if (name === 'mungil.explain_engine' && !(args.topic as string).trim()) return 'arguments.topic: must not be empty';
  if (name === 'mungil.forge_game_blueprint' && !(args.prompt as string).trim()) return 'arguments.prompt: must not be empty';
  if (name === 'mungil.compile_and_run_mungil') {
    if (!(args.source as string).trim()) return 'arguments.source: must not be empty';
    if (Array.isArray(args.allowedCapabilities)) {
      const caps = args.allowedCapabilities as string[];
      if (new Set(caps).size !== caps.length) return 'arguments.allowedCapabilities: duplicate capabilities are not allowed';
    }
  }
  let encoded: string;
  try { encoded = JSON.stringify(args); } catch { return 'Arguments must be JSON-serializable'; }
  if (typeof encoded !== 'string' || new TextEncoder().encode(encoded).byteLength > MAX_TOOL_ARGUMENT_BYTES) return 'Arguments exceed the 64 KiB limit';
  if (name === 'mungil.group_entities') {
    const ids = args.selectedIds as string[];
    if (new Set(ids).size !== ids.length) return 'arguments.selectedIds: duplicate IDs are not allowed';
  }
  if (name === 'mungil.check_collision_overlap') {
    const a = args.a as { physics: { shape: string } };
    const b = args.b as { physics: { shape: string } };
    if (a.physics.shape === 'capsule' || b.physics.shape === 'capsule') return 'arguments: capsule overlap is not supported by this operation';
  }
  if (name === 'mungil.gameplay_ai_action') {
    const board = args.board as unknown[][];
    for (let y = 0; y < 7; y += 1) for (let x = 0; x < 7; x += 1) {
      const cell = board[y]![x];
      if (!(cell === null || (typeof cell === 'string' && cell.length <= 16) ||
        (typeof cell === 'number' && Number.isSafeInteger(cell)))) return 'arguments.board: invalid cell';
    }
  }
  return null;
}

function chooseBoardAction(board: unknown): { type: 'MOVE' | 'WAIT'; x: number; y: number } {
  if (!Array.isArray(board) || board.length !== 7 || board.some((row) => !Array.isArray(row) || row.length !== 7)) {
    throw new Error('Board must be a 7x7 matrix');
  }
  const moves: Array<{ type: 'MOVE'; x: number; y: number }> = [];
  for (let y = 0; y < 7; y += 1) for (let x = 0; x < 7; x += 1) {
    const cell = (board[y] as unknown[])[x];
    if (cell === null || cell === 0 || cell === '') moves.push({ type: 'MOVE', x, y });
  }
  if (moves.length === 0) return { type: 'WAIT', x: 0, y: 0 };
  moves.sort((a, b) =>
    Math.abs(a.x - 3) + Math.abs(a.y - 3) - Math.abs(b.x - 3) - Math.abs(b.y - 3) || a.y - b.y || a.x - b.x
  );
  return moves[0]!;
}
function deterministicGroupId(ids: readonly string[]): string {
  return 'grp_' + computeChecksum([...ids].sort().join('\u001f'));
}

export function dispatchMcpToolCall(name: string, args: Record<string, unknown> = {}): unknown {
  if (!isPlainRecord(args) || !hasOnlyDataProperties(args)) throw new TypeError('Arguments must be a plain JSON object');
  const validationError = validateToolArguments(name, args);
  if (validationError) throw new TypeError(validationError);
  switch (name) {
    case 'mungil.explain_engine': {
      const topic = (args.topic as string).trim();
      const matches = kb.search(topic, [], 8);
      return { topic, entries: matches.map((m) => ({ id: m.id, kind: m.kind, title: m.title, content: m.content, sourceUrl: m.sourceUrl, confidence: m.confidence })) };
    }
    case 'mungil.physics_preset': {
      const entity = args.entity as SceneEntityNode;
      return { ...entity, physics: applyPhysicsPreset(entity.physics, args.preset as PhysicsPresetId) };
    }
    case 'mungil.group_entities': {
      const entities = (args.entities as SceneEntityNode[]).map((entity) => ({ ...entity, physics: { ...entity.physics } }));
      const ids = args.selectedIds as string[];
      const nameValue = typeof args.containerName === 'string' ? args.containerName.trim() : 'Group';
      const id = typeof args.containerId === 'string' ? args.containerId : deterministicGroupId(ids);
      if (entities.some((entity) => entity.id === id)) throw new Error('GROUP_ID_COLLISION');
      const grouped = groupHierarchyEntities(entities, ids, id, (cx, cy, _children, containerId): SceneEntityNode => ({
        id: containerId, name: nameValue || 'Group', kind: 'prop', x: cx, y: cy, rotationDeg: 0, scale: 1,
        visible: true, physics: createPhysicsConfig('Ghost', 'aabb'),
      }));
      return { ...grouped, entities };
    }
    case 'mungil.check_collision_overlap': {
      return { overlapping: checkEntityOverlap(args.a as SceneEntityNode, args.b as SceneEntityNode) };
    }
    case 'mungil.optimize_asset':
      return optimizeAssetForMobileHardware({
        sourceClass: args.sourceClass as typeof SOURCE_CLASSES[number],
        rawTriangles: args.rawTriangles as number | undefined, width: args.width as number | undefined,
        height: args.height as number | undefined, instanceCount: args.instanceCount as number | undefined,
        archetype: args.archetype as 'character' | 'prop' | 'citadel' | 'vehicle' | 'crystal' | undefined,
      });
    case 'mungil.forge_game_blueprint':
      return generateCompleteGameBlueprint((args.seed as number | undefined) ?? 7001, (args.prompt as string).trim());
    case 'mungil.world_rebase': {
      const point = worldPointFromMeters(args.x as number, args.y as number, args.z as number);
      return translateWorldPoint(point, (args.dx as number | undefined) ?? 0, (args.dy as number | undefined) ?? 0, (args.dz as number | undefined) ?? 0);
    }
    case 'mungil.gameplay_ai_action': return chooseBoardAction(args.board);
    case 'mungil.verify_canonical_contract': {
      const fixedStepHz = (args.fixedStepHz as number | undefined) ?? CANONICAL_MOBILE_BUDGETS.fixedStepHz;
      const drawCalls = (args.drawCalls as number | undefined) ?? 0;
      const triangles = (args.triangles as number | undefined) ?? 0;
      const audioVoices = (args.audioVoices as number | undefined) ?? 0;
      const audioSampleRateHz = (args.audioSampleRateHz as number | undefined) ?? 44100;
      const sceneNodes = (args.sceneNodes as number | undefined) ?? 0;
      const mbin2Words = (args.mbin2Words as number | undefined) ?? 0;
      const ramWordsUsed = (args.ramWordsUsed as number | undefined) ?? 0;
      const clampedNodeMetrics = sceneNodes > 128;
      const report = verifyCrossSubsystemConformance({
        simulation: {
          contractVersion: CANONICAL_CONTRACT_VERSION,
          tick: 0,
          fixedStepHz,
          maxSubsteps: CANONICAL_MOBILE_BUDGETS.maxSubsteps,
          phaseOrder: CANONICAL_SIMULATION_PHASES,
          activeEntities: Math.min(sceneNodes, CANONICAL_MOBILE_BUDGETS.maxPortableEntities),
          rollbackWindowTicks: 8,
        },
        audio: {
          contractVersion: CANONICAL_CONTRACT_VERSION,
          bgmVoices: Math.min(2, audioVoices),
          sfxVoices: Math.max(0, audioVoices - Math.min(2, audioVoices)),
          voiceOverVoices: 0,
          maxConcurrentVoices: 16,
          sampleRateHz: audioSampleRateHz,
          decodedBufferBytes: 0,
        },
        scene: {
          contractVersion: CANONICAL_CONTRACT_VERSION,
          sceneId: 'mcp_audit_scene',
          sceneType: '3d',
          nodes: Array.from({ length: Math.min(sceneNodes, 129) }, (_, idx) => ({
            id: `n_${idx}`,
            kind: 'prop' as const,
            x: 0,
            y: 0,
            z: 0,
            scale: 1,
            drawCallsEst: idx === 0 ? drawCalls : 0,
            triangleCount: idx === 0 ? triangles : 0,
          })),
        },
        mungilProgram: {
          contractVersion: CANONICAL_CONTRACT_VERSION,
          moduleName: 'mcp.audit',
          irVersion: 'mungil-ir-v1',
          capabilitiesUsed: [],
          instructionCount: Math.max(1, mbin2Words),
          tempCount: 0,
          mbin2Words,
          ramWordsUsed,
          maxGasSteps: 512,
        },
      });
      if (clampedNodeMetrics && !report.violations.includes('scene:SCENE_NODE_COUNT_EXCEEDS_MOBILE_BUDGET')) {
        report.violations.push('scene:SCENE_NODE_COUNT_EXCEEDS_MOBILE_BUDGET');
        report.ok = false;
      }
      if (sceneNodes === 0 && drawCalls > CANONICAL_MOBILE_BUDGETS.maxDrawCalls) {
        report.violations.push('scene:SCENE_EXCEEDS_MOBILE_DRAW_CALL_BUDGET');
        report.ok = false;
      }
      if (sceneNodes === 0 && triangles > CANONICAL_MOBILE_BUDGETS.maxTrianglesPerFrame) {
        report.violations.push('scene:SCENE_EXCEEDS_MOBILE_TRIANGLE_BUDGET');
        report.ok = false;
      }
      if (args.envelope !== undefined) {
        const envelopeValidation = validateCanonicalV1Envelope(args.envelope);
        if (!envelopeValidation.ok) {
          report.violations.push(...envelopeValidation.errors.map((e) => `envelope:${e}`));
          report.ok = false;
        }
        return { ...report, envelopeValidation };
      }
      return report;
    }
    case 'mungil.compile_and_run_mungil': {
      const source = args.source as string;
      const optimize = args.optimize !== false;
      const maxSteps = (args.maxSteps as number | undefined) ?? 512;
      const allowedCapabilities = Array.isArray(args.allowedCapabilities)
        ? (args.allowedCapabilities as MungilCapability[])
        : undefined;
      const run = compileAndRunMungilSource(source, { optimize, maxSteps, allowedCapabilities });
      const normLog = (entries: string[]) => entries.map((entry) => entry.replace(/^EMIT R\d+=/, 'EMIT='));
      const irVmParity =
        run.compile.ok && run.vm !== null && run.irOracle !== null
          ? run.vm.trap === run.irOracle.trap &&
            JSON.stringify(run.vm.memoryNonZero) === JSON.stringify(run.irOracle.memoryNonZero) &&
            JSON.stringify(run.vm.spawned3d) === JSON.stringify(run.irOracle.spawned3d) &&
            run.vm.yawDeg === run.irOracle.yawDeg &&
            JSON.stringify(normLog(run.vm.log)) === JSON.stringify(normLog(run.irOracle.log))
          : null;
      return {
        ok: run.compile.ok,
        irVmParity,
        diagnostics: run.compile.diagnostics.slice(0, 24),
        ir: run.compile.ir
          ? {
              moduleName: run.compile.ir.moduleName,
              irVersion: run.compile.ir.irVersion,
              capabilitiesUsed: run.compile.ir.capabilitiesUsed,
              functionCount: run.compile.ir.functions.length,
              totalInstructions: run.compile.ir.functions.reduce((sum, fn) => sum + fn.instrs.length, 0),
            }
          : null,
        mbin2: run.compile.assembly
          ? {
              wordCount: run.compile.assembly.instructions.length,
              checksum: computeWordsChecksumHex(run.compile.assembly.instructions),
            }
          : null,
        vm: run.vm
          ? {
              halted: run.vm.halted,
              trap: run.vm.trap,
              steps: run.vm.steps,
              yawDeg: run.vm.yawDeg,
              memoryNonZero: run.vm.memoryNonZero,
              spawned3d: run.vm.spawned3d,
              log: run.vm.log.slice(0, 32),
            }
          : null,
        irOracle: run.irOracle
          ? {
              halted: run.irOracle.halted,
              trap: run.irOracle.trap,
              steps: run.irOracle.steps,
              returnValue: run.irOracle.returnValue,
              yawDeg: run.irOracle.yawDeg,
              memoryNonZero: run.irOracle.memoryNonZero,
              spawned3d: run.irOracle.spawned3d,
              log: run.irOracle.log.slice(0, 32),
            }
          : null,
      };
    }
    default: throw new Error('Unknown tool');
  }
}

function jsonRpcError(id: string | number | null, code: number, message: string): Record<string, unknown> {
  return { jsonrpc: '2.0', id, error: { code, message } };
}
export function handleMcpJsonRpc(message: unknown): Record<string, unknown> | null {
  if (!isPlainRecord(message) || !hasOnlyDataProperties(message)) return jsonRpcError(null, -32600, 'Invalid Request');
  const hasId = Object.prototype.hasOwnProperty.call(message, 'id');
  const rawId = message.id;
  if (hasId && !(typeof rawId === 'string' || (typeof rawId === 'number' && Number.isSafeInteger(rawId)))) {
    return jsonRpcError(null, -32600, 'Invalid Request');
  }
  const id = hasId ? rawId as string | number : null;
  if (message.jsonrpc !== '2.0' || typeof message.method !== 'string' || !message.method.trim()) return jsonRpcError(id, -32600, 'Invalid Request');
  if (message.params !== undefined && (!isPlainRecord(message.params) || !hasOnlyDataProperties(message.params))) return hasId ? jsonRpcError(id, -32602, 'Invalid params') : null;
  const params = (message.params ?? {}) as Record<string, unknown>;
  const respond = (response: Record<string, unknown> | null): Record<string, unknown> | null => hasId ? response : null;
  if (message.method === 'notifications/initialized') return null;
  if (message.method === 'initialize') {
    const negotiated = negotiateMcpProtocolVersion(params.protocolVersion);
    if (!negotiated.ok) return respond(jsonRpcError(id, -32602, negotiated.reason));
    return respond({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: negotiated.version,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'mungil-engine-mcp', version: '7.1.0' },
      },
    });
  }
  if (message.method === 'ping') return respond({ jsonrpc: '2.0', id, result: {} });
  if (message.method === 'tools/list') return respond({ jsonrpc: '2.0', id, result: { tools: MCP_TOOL_CATALOG } });
  if (message.method === 'tools/call') {
    if (typeof params.name !== 'string' || !params.name.trim()) return respond(jsonRpcError(id, -32602, 'Invalid params'));
    const args = params.arguments === undefined ? {} : params.arguments;
    if (!isPlainRecord(args) || !hasOnlyDataProperties(args)) {
      return respond({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify({ error: 'Arguments must be a plain JSON object' }) }], isError: true } });
    }
    try {
      const output = serializeBoundedMcpToolOutput(dispatchMcpToolCall(params.name, args));
      return respond({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: output }], isError: false } });
    } catch (err) {
      const safeMessage = err instanceof Error ? err.message.slice(0, 256) : 'Tool error';
      return respond({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify({ error: safeMessage }) }], isError: true } });
    }
  }
  return respond(jsonRpcError(id, -32601, 'Method not found'));
}
