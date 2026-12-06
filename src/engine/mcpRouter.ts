/**
 * Unified JSON-RPC 2.0 MCP Server & In-App Tool Router (Mungil Engine V7)
 * Unifies archived mungil-editor-sidecar MCP capabilities with canonical Mungil Engine operations.
 */

import { optimizeAssetForMobileHardware } from './engineFusion';
import { applyPhysicsPreset, checkEntityOverlap, createPhysicsConfig, groupHierarchyEntities } from './engineCore';
import { generateCompleteGameBlueprint } from './generators';
import { createSeededAgentKnowledgeBase } from './knowledgeBase';
import { translateWorldPoint, worldPointFromMeters } from './worldScale';
import type { PhysicsPresetId, SceneEntityNode } from './types';

export interface McpToolSpec {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

const kb = createSeededAgentKnowledgeBase();

export const MCP_TOOL_CATALOG: readonly McpToolSpec[] = [
  {
    name: 'mungil.explain_engine',
    description: 'Search the consolidated 18-archive Mungil Engine knowledge base for architectural guidance.',
    inputSchema: { type: 'object', properties: { topic: { type: 'string' } }, required: ['topic'] },
  },
  {
    name: 'mungil.physics_preset',
    description: 'Apply a validated physics preset (Default, Bouncy, Heavy, Ghost, Slippery) to an entity.',
    inputSchema: {
      type: 'object',
      properties: {
        entity: { type: 'object' },
        preset: { type: 'string', enum: ['Default', 'Bouncy', 'Heavy', 'Ghost', 'Slippery'] },
      },
      required: ['entity', 'preset'],
    },
  },
  {
    name: 'mungil.group_entities',
    description: 'Group selected scene entity nodes into a parent Container.',
    inputSchema: {
      type: 'object',
      properties: {
        entities: { type: 'array' },
        selectedIds: { type: 'array', items: { type: 'string' } },
        containerName: { type: 'string' },
      },
      required: ['entities', 'selectedIds'],
    },
  },
  {
    name: 'mungil.check_collision_overlap',
    description: 'Check AABB/Circle overlap between two scene entity nodes.',
    inputSchema: {
      type: 'object',
      properties: { a: { type: 'object' }, b: { type: 'object' } },
      required: ['a', 'b'],
    },
  },
  {
    name: 'mungil.optimize_asset',
    description: 'Compute an Itel A70 mobile optimization plan (LOD, atlas size, draw calls) for 2D or 3D assets.',
    inputSchema: {
      type: 'object',
      properties: {
        sourceClass: { type: 'string', enum: ['pixel_sprite', 'image_png_webp', 'unreal_3d_model'] },
        rawTriangles: { type: 'number' },
        width: { type: 'number' },
        height: { type: 'number' },
      },
      required: ['sourceClass'],
    },
  },
  {
    name: 'mungil.forge_game_blueprint',
    description: 'Generate a salted, non-repeating GameBlueprint from a natural language prompt.',
    inputSchema: {
      type: 'object',
      properties: { prompt: { type: 'string' }, seed: { type: 'number' } },
      required: ['prompt'],
    },
  },
  {
    name: 'mungil.world_rebase',
    description: 'Compute double-precision-safe cell coordinates translated in 1km chunks.',
    inputSchema: {
      type: 'object',
      properties: {
        x: { type: 'number' },
        y: { type: 'number' },
        z: { type: 'number' },
        dx: { type: 'number' },
        dy: { type: 'number' },
        dz: { type: 'number' },
      },
      required: ['x', 'y', 'z'],
    },
  },
  {
    name: 'mungil.gameplay_ai_action',
    description: 'Return a safe deterministic tactical move on a 7x7 arena grid.',
    inputSchema: {
      type: 'object',
      properties: { board: { type: 'array' }, player: { type: 'string' } },
      required: ['board'],
    },
  },
];

function chooseBoardAction(board: unknown): { type: 'MOVE' | 'WAIT'; x: number; y: number } {
  if (!Array.isArray(board) || board.length !== 7 || board.some((r) => !Array.isArray(r) || r.length !== 7)) {
    throw new Error('Board must be a 7x7 matrix');
  }
  const moves: Array<{ type: 'MOVE'; x: number; y: number }> = [];
  for (let y = 0; y < 7; y++) {
    for (let x = 0; x < 7; x++) {
      const cell = (board[y] as unknown[])[x];
      if (cell === null || cell === 0 || cell === '') {
        moves.push({ type: 'MOVE', x, y });
      }
    }
  }
  if (moves.length === 0) return { type: 'WAIT', x: 0, y: 0 };
  moves.sort(
    (a, b) =>
      Math.abs(a.x - 3) + Math.abs(a.y - 3) - (Math.abs(b.x - 3) + Math.abs(b.y - 3)) ||
      a.y - b.y ||
      a.x - b.x
  );
  return moves[0]!;
}

export function dispatchMcpToolCall(name: string, args: Record<string, unknown> = {}): unknown {
  switch (name) {
    case 'mungil.explain_engine': {
      const topic = String(args.topic ?? '').trim() || 'itel-a70 budget';
      const matches = kb.search(topic, [], 5);
      return {
        topic,
        entries: matches.map((m) => ({ id: m.id, kind: m.kind, title: m.title, content: m.content })),
      };
    }
    case 'mungil.physics_preset': {
      const entity = args.entity as SceneEntityNode;
      if (!entity || typeof entity !== 'object' || !entity.physics) {
        throw new Error('Entity with physics config is required');
      }
      const rawPreset = String(args.preset ?? 'Default');
      const normalized = (rawPreset.charAt(0).toUpperCase() + rawPreset.slice(1).toLowerCase()) as PhysicsPresetId;
      return {
        ...entity,
        physics: applyPhysicsPreset(entity.physics, normalized),
      };
    }
    case 'mungil.group_entities': {
      const entities = Array.isArray(args.entities) ? [...(args.entities as SceneEntityNode[])] : [];
      const selectedIds = Array.isArray(args.selectedIds) ? args.selectedIds.map(String) : [];
      const containerName = typeof args.containerName === 'string' && args.containerName.trim() ? args.containerName.trim() : 'Group';
      const containerId = `grp_${Date.now().toString(36)}`;
      const grouped = groupHierarchyEntities(
        entities,
        selectedIds,
        containerId,
        (cx, cy, _children, id): SceneEntityNode => ({
          id,
          name: containerName,
          kind: 'prop',
          x: cx,
          y: cy,
          rotationDeg: 0,
          scale: 1,
          visible: true,
          physics: createPhysicsConfig('Ghost', 'aabb'),
        })
      );
      return { ...grouped, entities };
    }
    case 'mungil.check_collision_overlap': {
      const a = args.a as SceneEntityNode;
      const b = args.b as SceneEntityNode;
      if (!a?.physics || !b?.physics) throw new Error('Both entities require physics configs');
      return { overlapping: checkEntityOverlap(a, b) };
    }
    case 'mungil.optimize_asset': {
      return optimizeAssetForMobileHardware({
        sourceClass: (args.sourceClass as 'pixel_sprite' | 'image_png_webp' | 'unreal_3d_model') ?? 'pixel_sprite',
        rawTriangles: typeof args.rawTriangles === 'number' ? args.rawTriangles : undefined,
        width: typeof args.width === 'number' ? args.width : undefined,
        height: typeof args.height === 'number' ? args.height : undefined,
      });
    }
    case 'mungil.forge_game_blueprint': {
      const prompt = String(args.prompt ?? 'Lantern Guardian');
      const seed = typeof args.seed === 'number' && Number.isFinite(args.seed) ? args.seed : 7001;
      return generateCompleteGameBlueprint(seed, prompt);
    }
    case 'mungil.world_rebase': {
      const pt = worldPointFromMeters(Number(args.x ?? 0), Number(args.y ?? 0), Number(args.z ?? 0));
      return translateWorldPoint(pt, Number(args.dx ?? 0), Number(args.dy ?? 0), Number(args.dz ?? 0));
    }
    case 'mungil.gameplay_ai_action':
      return chooseBoardAction(args.board);
    default:
      throw new Error(`Unknown MCP tool: ${name}`);
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function jsonRpcError(id: string | number | null, code: number, message: string): Record<string, unknown> {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

/**
 * Validate an untrusted JSON-RPC boundary before dispatching tools.
 * Notifications are executed without emitting a response, as required by JSON-RPC 2.0.
 */
export function handleMcpJsonRpc(message: unknown): Record<string, unknown> | null {
  if (!isPlainRecord(message)) {
    return jsonRpcError(null, -32600, 'Invalid Request');
  }

  const hasId = Object.prototype.hasOwnProperty.call(message, 'id');
  const rawId = message.id;
  if (hasId && rawId !== null && !(typeof rawId === 'string' || (typeof rawId === 'number' && Number.isFinite(rawId)))) {
    return jsonRpcError(null, -32600, 'Invalid Request');
  }
  const id = hasId ? rawId as string | number | null : null;

  if (message.jsonrpc !== '2.0' || typeof message.method !== 'string' || !message.method.trim()) {
    return jsonRpcError(id, -32600, 'Invalid Request');
  }
  if (message.params !== undefined && !isPlainRecord(message.params)) {
    return hasId ? jsonRpcError(id, -32602, 'Invalid params') : null;
  }

  const params = (message.params ?? {}) as Record<string, unknown>;
  const respond = (response: Record<string, unknown> | null): Record<string, unknown> | null =>
    hasId ? response : null;

  if (message.method === 'notifications/initialized') return null;
  if (message.method === 'initialize') {
    return respond({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'mungil-engine-mcp', version: '7.1.0' },
      },
    });
  }
  if (message.method === 'ping') return respond({ jsonrpc: '2.0', id, result: {} });
  if (message.method === 'tools/list') {
    return respond({ jsonrpc: '2.0', id, result: { tools: MCP_TOOL_CATALOG } });
  }
  if (message.method === 'tools/call') {
    if (typeof params.name !== 'string' || !params.name.trim()) {
      return respond(jsonRpcError(id, -32602, 'Invalid params'));
    }
    const args = params.arguments === undefined ? {} : params.arguments;
    if (!isPlainRecord(args)) {
      return respond(jsonRpcError(id, -32602, 'Invalid params'));
    }
    try {
      const out = dispatchMcpToolCall(params.name, args);
      return respond({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(out) }],
          isError: false,
        },
      });
    } catch (err) {
      return respond({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify({ error: err instanceof Error ? err.message : 'Tool error' }) }],
          isError: true,
        },
      });
    }
  }
  return respond(jsonRpcError(id, -32601, 'Method not found'));
}
