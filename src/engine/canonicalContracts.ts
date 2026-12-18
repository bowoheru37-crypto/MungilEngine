/**
 * Mungil Engine V7.1 — Canonical Engine Contracts & Cross-Target Interop (Issue #113).
 * Single source of truth linking:
 * - Fixed-step scheduler invariants (TS FixedStepClock <-> C99 MungilFixedLoop <-> Kotlin loop)
 * - Itel A70 hardware caps & MPAK7 LRU budgets
 * - C99 `MNG1` v2 full-slot binary save codec (`portable-core/src/mungil.c` parity)
 */

import { FixedStepClock, isInt32 } from './runtime/core.ts';
import {
  computeCrc32,
  MNG1_MAGIC,
  MNG1_MAX_ENTITIES,
  MNG1_RECORD_BYTES,
  MPAK7_EVICT_THRESHOLD_BYTES,
  MPAK7_HARD_LIMIT_BYTES,
} from './storage.ts';
import { MCP_TOOL_CATALOG } from './mcpRouter.ts';

export const CANONICAL_CONTRACT_VERSION = '7.1.0' as const;
export const CANONICAL_FIXED_STEP_HZ = 30;
export const CANONICAL_FIXED_STEP_SEC = 1 / CANONICAL_FIXED_STEP_HZ;
export const CANONICAL_MAX_SUBSTEPS = 3;
export const CANONICAL_MAX_DELTA_SEC = 0.25;

export const CANONICAL_MOBILE_BUDGETS = Object.freeze({
  contractVersion: CANONICAL_CONTRACT_VERSION,
  targetDevice: 'Itel A70 (3GB RAM / Forward-Mobile)',
  fixedStepHz: CANONICAL_FIXED_STEP_HZ,
  maxSubsteps: CANONICAL_MAX_SUBSTEPS,
  maxDrawCalls: 35,
  maxTrianglesPerFrame: 44_000,
  maxManagedHeapMb: 300,
  mpak7EvictBytes: MPAK7_EVICT_THRESHOLD_BYTES,
  mpak7HardLimitBytes: MPAK7_HARD_LIMIT_BYTES,
  maxPortableEntities: MNG1_MAX_ENTITIES,
  maxImportEntities: 128,
  maxSaveSlotBytes: 1024 * 1024,
  mcpToolCount: 11,
});

// C99 `portable-core/include/mungil/mungil.h` MNG1 v2 constants:
// 20-byte header + 256 * 24-byte full-slot records = 6164 bytes
export const C99_SAVE_VERSION = 2;
export const C99_SAVE_HEADER_BYTES = 20;
export const C99_SAVE_RECORD_BYTES = MNG1_RECORD_BYTES;
export const C99_SAVE_TOTAL_BYTES = C99_SAVE_HEADER_BYTES + MNG1_MAX_ENTITIES * C99_SAVE_RECORD_BYTES;

export interface PortableC99EntitySlot {
  slot: number;
  generation: number;
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface PortableC99WorldSnapshot {
  tick: number;
  slots: PortableC99EntitySlot[];
}

/**
 * Encodes a 256-slot world into the exact byte-for-byte binary layout read/written
 * by C99 `mungil_world_serialize` / `mungil_world_deserialize`.
 */
export function encodePortableC99WorldSave(snapshot: {
  tick: number;
  activeEntities: ReadonlyArray<{ slot: number; generation?: number; x: number; y: number; vx?: number; vy?: number }>;
  inactiveGenerations?: ReadonlyMap<number, number>;
}): { ok: true; bytes: Uint8Array } | { ok: false; error: string } {
  if (!Number.isInteger(snapshot.tick) || snapshot.tick < 0 || snapshot.tick > 0xffffffff) {
    return { ok: false, error: 'INVALID_PORTABLE_TICK' };
  }

  const slotTable: PortableC99EntitySlot[] = Array.from({ length: MNG1_MAX_ENTITIES }, (_, idx) => {
    const customGen = snapshot.inactiveGenerations?.get(idx);
    return {
      slot: idx,
      generation:
        typeof customGen === 'number' && Number.isInteger(customGen) && customGen >= 1 && customGen <= 0xffff
          ? customGen
          : 1,
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
    };
  });

  const seenSlots = new Set<number>();
  for (const ent of snapshot.activeEntities) {
    if (!Number.isInteger(ent.slot) || ent.slot < 0 || ent.slot >= MNG1_MAX_ENTITIES || seenSlots.has(ent.slot)) {
      return { ok: false, error: 'INVALID_OR_DUPLICATE_PORTABLE_SLOT' };
    }
    const gen = ent.generation ?? 1;
    if (!Number.isInteger(gen) || gen < 1 || gen > 0xffff) {
      return { ok: false, error: 'INVALID_PORTABLE_GENERATION' };
    }
    const vx = ent.vx ?? 0;
    const vy = ent.vy ?? 0;
    if (!isInt32(ent.x) || !isInt32(ent.y) || !isInt32(vx) || !isInt32(vy)) {
      return { ok: false, error: 'PORTABLE_COORD_OUT_OF_INT32_RANGE' };
    }
    seenSlots.add(ent.slot);
    slotTable[ent.slot] = {
      slot: ent.slot,
      generation: gen,
      active: true,
      x: ent.x,
      y: ent.y,
      vx,
      vy,
    };
  }

  const bytes = new Uint8Array(C99_SAVE_TOTAL_BYTES);
  const view = new DataView(bytes.buffer);
  const payloadBytes = MNG1_MAX_ENTITIES * C99_SAVE_RECORD_BYTES;

  view.setUint32(0, MNG1_MAGIC, false);
  view.setUint16(4, C99_SAVE_VERSION, true);
  view.setUint16(6, MNG1_MAX_ENTITIES, true);
  view.setUint32(8, payloadBytes, true);
  view.setUint32(12, snapshot.tick >>> 0, true);

  for (let i = 0; i < MNG1_MAX_ENTITIES; i++) {
    const rec = slotTable[i]!;
    const off = C99_SAVE_HEADER_BYTES + i * C99_SAVE_RECORD_BYTES;
    view.setUint16(off + 0, i, true);
    view.setUint16(off + 2, rec.generation, true);
    view.setInt32(off + 4, rec.active ? rec.x : 0, true);
    view.setInt32(off + 8, rec.active ? rec.y : 0, true);
    view.setInt32(off + 12, rec.active ? rec.vx : 0, true);
    view.setInt32(off + 16, rec.active ? rec.vy : 0, true);
    view.setUint32(off + 20, rec.active ? 1 : 0, true);
  }

  const crc = computeCrc32(bytes, C99_SAVE_HEADER_BYTES, C99_SAVE_TOTAL_BYTES);
  view.setUint32(16, crc >>> 0, true);
  return { ok: true, bytes };
}

/**
 * Atomic decoder for C99 `MNG1` v2 full-slot world binaries (`portable-core/src/mungil.c`).
 */
export function decodePortableC99WorldSave(
  bytes: Uint8Array
): { ok: true; snapshot: PortableC99WorldSnapshot } | { ok: false; error: string } {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength !== C99_SAVE_TOTAL_BYTES) {
    return { ok: false, error: 'PORTABLE_SAVE_LENGTH_MISMATCH' };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, false) !== MNG1_MAGIC) {
    return { ok: false, error: 'INVALID_MNG1_MAGIC' };
  }
  if (view.getUint16(4, true) !== C99_SAVE_VERSION) {
    return { ok: false, error: 'UNSUPPORTED_PORTABLE_VERSION' };
  }
  if (view.getUint16(6, true) !== MNG1_MAX_ENTITIES || view.getUint32(8, true) !== MNG1_MAX_ENTITIES * C99_SAVE_RECORD_BYTES) {
    return { ok: false, error: 'PORTABLE_CAPACITY_MISMATCH' };
  }
  const storedCrc = view.getUint32(16, true);
  const actualCrc = computeCrc32(bytes, C99_SAVE_HEADER_BYTES, bytes.byteLength);
  if (storedCrc !== actualCrc) {
    return { ok: false, error: 'PORTABLE_PAYLOAD_CRC32_MISMATCH' };
  }

  const seen = new Uint8Array(MNG1_MAX_ENTITIES);
  const slots: PortableC99EntitySlot[] = new Array(MNG1_MAX_ENTITIES);
  for (let i = 0; i < MNG1_MAX_ENTITIES; i++) {
    const off = C99_SAVE_HEADER_BYTES + i * C99_SAVE_RECORD_BYTES;
    const idx = view.getUint16(off + 0, true);
    const generation = view.getUint16(off + 2, true);
    const x = view.getInt32(off + 4, true);
    const y = view.getInt32(off + 8, true);
    const vx = view.getInt32(off + 12, true);
    const vy = view.getInt32(off + 16, true);
    const activeRaw = view.getUint32(off + 20, true);
    if (idx >= MNG1_MAX_ENTITIES || seen[idx] !== 0 || generation === 0 || activeRaw > 1) {
      return { ok: false, error: 'INVALID_PORTABLE_SLOT_RECORD' };
    }
    if (activeRaw === 0 && (x !== 0 || y !== 0 || vx !== 0 || vy !== 0)) {
      return { ok: false, error: 'NONZERO_INACTIVE_SLOT_FIELDS' };
    }
    seen[idx] = 1;
    slots[idx] = {
      slot: idx,
      generation,
      active: activeRaw === 1,
      x,
      y,
      vx,
      vy,
    };
  }

  return {
    ok: true,
    snapshot: {
      tick: view.getUint32(12, true),
      slots,
    },
  };
}

/** Verifies cross-subsystem fixed-step and capacity invariants at startup or test time. */
export function verifyCanonicalContractInvariants(): {
  ok: boolean;
  clockStepSec: number;
  budgets: typeof CANONICAL_MOBILE_BUDGETS;
} {
  const clock = new FixedStepClock({
    stepSec: CANONICAL_FIXED_STEP_SEC,
    maxSubsteps: CANONICAL_MAX_SUBSTEPS,
    maxDeltaSec: CANONICAL_MAX_DELTA_SEC,
  });
  const ok =
    Math.abs(clock.stepSec - CANONICAL_FIXED_STEP_SEC) < 1e-6 &&
    clock.maxSubsteps === CANONICAL_MAX_SUBSTEPS &&
    CANONICAL_MOBILE_BUDGETS.mpak7EvictBytes < CANONICAL_MOBILE_BUDGETS.mpak7HardLimitBytes &&
    CANONICAL_MOBILE_BUDGETS.mcpToolCount === MCP_TOOL_CATALOG.length &&
    CANONICAL_MOBILE_BUDGETS.mcpToolCount >= 8;

  return {
    ok,
    clockStepSec: clock.stepSec,
    budgets: CANONICAL_MOBILE_BUDGETS,
  };
}

export type UnifiedAssetClass =
  | 'image'
  | 'sprite'
  | 'glb'
  | 'humanoid'
  | 'hud'
  | 'audio'
  | 'vfx';

export const UNIFIED_ASSET_CLASSES: readonly UnifiedAssetClass[] = [
  'image',
  'sprite',
  'glb',
  'humanoid',
  'hud',
  'audio',
  'vfx',
] as const;

export const UNIFIED_ASSET_BYTE_CEILINGS: Readonly<Record<UnifiedAssetClass, number>> = Object.freeze({
  image: 4 * 1024 * 1024,
  sprite: 512 * 1024,
  glb: 8 * 1024 * 1024,
  humanoid: 8 * 1024 * 1024,
  hud: 256 * 1024,
  audio: 8 * 1024 * 1024,
  vfx: 256 * 1024,
});

export interface UnifiedAssetContract {
  contractVersion: typeof CANONICAL_CONTRACT_VERSION;
  assetClass: UnifiedAssetClass;
  assetId: string;
  slotId: string;
  mime: string;
  bytes: number;
  checksum: string;
  width?: number;
  height?: number;
  triangleCount?: number;
  boneCount?: number;
  maxParticles?: number;
  accentHex?: string;
  passesMobileBudget: boolean;
}

const SAFE_UNIFIED_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const SAFE_UNIFIED_HEX_RE = /^#[0-9a-fA-F]{6}$/;

export function validateUnifiedAssetContract(
  contract: UnifiedAssetContract
): { ok: true } | { ok: false; reason: string } {
  if (!contract || contract.contractVersion !== CANONICAL_CONTRACT_VERSION) {
    return { ok: false, reason: 'CONTRACT_VERSION_MISMATCH' };
  }
  if (!UNIFIED_ASSET_CLASSES.includes(contract.assetClass)) {
    return { ok: false, reason: 'UNSUPPORTED_ASSET_CLASS' };
  }
  if (!SAFE_UNIFIED_ID_RE.test(contract.assetId) || !SAFE_UNIFIED_ID_RE.test(contract.slotId)) {
    return { ok: false, reason: 'INVALID_ASSET_IDENTIFIER' };
  }
  if (typeof contract.mime !== 'string' || contract.mime.length < 3 || contract.mime.length > 64) {
    return { ok: false, reason: 'INVALID_ASSET_MIME' };
  }
  if (!Number.isFinite(contract.bytes) || contract.bytes < 1) {
    return { ok: false, reason: 'INVALID_ASSET_BYTE_COUNT' };
  }
  const ceiling = UNIFIED_ASSET_BYTE_CEILINGS[contract.assetClass];
  if (contract.bytes > ceiling) {
    return { ok: false, reason: 'ASSET_EXCEEDS_MOBILE_BYTE_CEILING' };
  }
  if (typeof contract.checksum !== 'string' || contract.checksum.length < 1 || contract.checksum.length > 64) {
    return { ok: false, reason: 'MISSING_ASSET_CHECKSUM' };
  }
  if (
    (contract.assetClass === 'glb' || contract.assetClass === 'humanoid') &&
    typeof contract.triangleCount === 'number' &&
    contract.triangleCount > CANONICAL_MOBILE_BUDGETS.maxTrianglesPerFrame
  ) {
    return { ok: false, reason: 'MESH_EXCEEDS_FRAME_TRIANGLE_BUDGET' };
  }
  if (
    contract.assetClass === 'vfx' &&
    typeof contract.maxParticles === 'number' &&
    (contract.maxParticles < 1 || contract.maxParticles > 64)
  ) {
    return { ok: false, reason: 'VFX_PARTICLE_CAP_OUT_OF_RANGE' };
  }
  if (contract.accentHex !== undefined && !SAFE_UNIFIED_HEX_RE.test(contract.accentHex)) {
    return { ok: false, reason: 'INVALID_ACCENT_HEX' };
  }
  return { ok: true };
}

export function buildUnifiedAssetContract(
  input: Omit<UnifiedAssetContract, 'contractVersion' | 'passesMobileBudget'>
): UnifiedAssetContract {
  const draft: UnifiedAssetContract = {
    contractVersion: CANONICAL_CONTRACT_VERSION,
    ...input,
    bytes: Number.isFinite(input.bytes) ? Math.max(0, Math.floor(input.bytes)) : 0,
    passesMobileBudget: false,
  };
  const check = validateUnifiedAssetContract(draft);
  draft.passesMobileBudget = check.ok;
  return draft;
}

export type DeploymentPlatformId = 'vercel' | 'cloud-run' | 'node';

export interface RuntimeReadinessChecks {
  frontendBundle: { ok: boolean; status: 'ready' | 'dev-middleware' | 'api-only' | 'missing' };
  canonicalContracts: { ok: boolean; clockStepSec: number };
  mungilCompiler: { ok: boolean; trap: string; steps: number };
  quotaStore: { ok: boolean; mode: 'upstash-redis' | 'process-local' };
  oauthStore: { ok: boolean; mode: 'upstash-redis' | 'in-memory' | 'fail-closed' };
  apiAuth: { ok: boolean; mode: 'bearer-configured' | 'invalid-token' | 'fail-closed-unset' | 'dev-open'; tokenConfigured: boolean };
  aiProviders: { ok: boolean; configuredCount: number; configuredIds: string[] };
  memory: { rssMb: number; heapUsedMb: number; heapTotalMb: number };
}

export interface RuntimeHealthContract {
  ok: true;
  ready: boolean;
  engine: 'Mungil Engine V7';
  contractVersion: typeof CANONICAL_CONTRACT_VERSION;
  platform: DeploymentPlatformId;
  storageMode: 'process-local' | 'upstash-redis';
  uptimeSec: number;
  timestamp: string;
  checks?: RuntimeReadinessChecks;
}

export function validateRuntimeHealthContract(value: unknown): value is RuntimeHealthContract {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  const validChecks =
    v.checks === undefined ||
    (typeof v.checks === 'object' &&
      v.checks !== null &&
      !Array.isArray(v.checks) &&
      typeof (v.checks as Record<string, unknown>).canonicalContracts === 'object' &&
      typeof (v.checks as Record<string, unknown>).mungilCompiler === 'object');
  return (
    v.ok === true &&
    typeof v.ready === 'boolean' &&
    v.engine === 'Mungil Engine V7' &&
    v.contractVersion === CANONICAL_CONTRACT_VERSION &&
    (v.platform === 'vercel' || v.platform === 'cloud-run' || v.platform === 'node') &&
    (v.storageMode === 'process-local' || v.storageMode === 'upstash-redis') &&
    typeof v.uptimeSec === 'number' &&
    Number.isFinite(v.uptimeSec) &&
    v.uptimeSec >= 0 &&
    typeof v.timestamp === 'string' &&
    v.timestamp.length >= 10 &&
    validChecks
  );
}

// ============================================================================
// Unified Cross-Domain Canonical Subsystem Contracts (Issue #113)
// ============================================================================

export const CANONICAL_SIMULATION_PHASES = [
  'input',
  'ai',
  'physics',
  'scripts',
  'events',
  'render',
] as const;

export type CanonicalSimulationPhase = (typeof CANONICAL_SIMULATION_PHASES)[number];

export interface CanonicalSimulationStepContract {
  contractVersion: typeof CANONICAL_CONTRACT_VERSION;
  tick: number;
  fixedStepHz: number;
  maxSubsteps: number;
  phaseOrder: readonly CanonicalSimulationPhase[];
  activeEntities: number;
  rollbackWindowTicks: number;
}

export function validateCanonicalSimulationStepContract(
  contract: CanonicalSimulationStepContract
): { ok: true } | { ok: false; reason: string } {
  if (!contract || contract.contractVersion !== CANONICAL_CONTRACT_VERSION) {
    return { ok: false, reason: 'CONTRACT_VERSION_MISMATCH' };
  }
  if (!Number.isInteger(contract.tick) || contract.tick < 0 || contract.tick > 0xffffffff) {
    return { ok: false, reason: 'INVALID_SIMULATION_TICK' };
  }
  if (contract.fixedStepHz !== CANONICAL_FIXED_STEP_HZ || contract.maxSubsteps !== CANONICAL_MAX_SUBSTEPS) {
    return { ok: false, reason: 'SIMULATION_STEP_CADENCE_MISMATCH' };
  }
  if (
    !Array.isArray(contract.phaseOrder) ||
    contract.phaseOrder.length !== CANONICAL_SIMULATION_PHASES.length ||
    CANONICAL_SIMULATION_PHASES.some((phase, idx) => contract.phaseOrder[idx] !== phase)
  ) {
    return { ok: false, reason: 'SIMULATION_PHASE_ORDER_MISMATCH' };
  }
  if (
    !Number.isInteger(contract.activeEntities) ||
    contract.activeEntities < 0 ||
    contract.activeEntities > CANONICAL_MOBILE_BUDGETS.maxPortableEntities
  ) {
    return { ok: false, reason: 'SIMULATION_ENTITY_COUNT_EXCEEDS_PORTABLE_BUDGET' };
  }
  if (!Number.isInteger(contract.rollbackWindowTicks) || contract.rollbackWindowTicks < 0 || contract.rollbackWindowTicks > 180) {
    return { ok: false, reason: 'INVALID_ROLLBACK_WINDOW_TICKS' };
  }
  return { ok: true };
}

export const CANONICAL_AUDIO_SAMPLE_RATES = [22050, 44100, 48000] as const;
export const CANONICAL_MAX_AUDIO_BUFFER_BYTES = 16 * 1024 * 1024;
export const CANONICAL_MAX_CONCURRENT_AUDIO_VOICES = 16;

export interface CanonicalAudioBusContract {
  contractVersion: typeof CANONICAL_CONTRACT_VERSION;
  bgmVoices: number;
  sfxVoices: number;
  voiceOverVoices: number;
  maxConcurrentVoices: number;
  sampleRateHz: number;
  decodedBufferBytes: number;
}

export function validateCanonicalAudioBusContract(
  contract: CanonicalAudioBusContract
): { ok: true } | { ok: false; reason: string } {
  if (!contract || contract.contractVersion !== CANONICAL_CONTRACT_VERSION) {
    return { ok: false, reason: 'CONTRACT_VERSION_MISMATCH' };
  }
  if (
    !Number.isInteger(contract.bgmVoices) ||
    !Number.isInteger(contract.sfxVoices) ||
    !Number.isInteger(contract.voiceOverVoices) ||
    contract.bgmVoices < 0 ||
    contract.sfxVoices < 0 ||
    contract.voiceOverVoices < 0
  ) {
    return { ok: false, reason: 'INVALID_AUDIO_VOICE_COUNTS' };
  }
  if (contract.bgmVoices > 2 || contract.sfxVoices > 12 || contract.voiceOverVoices > 2) {
    return { ok: false, reason: 'AUDIO_BUS_VOICE_CAP_EXCEEDED' };
  }
  if (
    !Number.isInteger(contract.maxConcurrentVoices) ||
    contract.maxConcurrentVoices < 1 ||
    contract.maxConcurrentVoices > CANONICAL_MAX_CONCURRENT_AUDIO_VOICES
  ) {
    return { ok: false, reason: 'INVALID_MAX_CONCURRENT_AUDIO_VOICES' };
  }
  if (contract.bgmVoices + contract.sfxVoices + contract.voiceOverVoices > contract.maxConcurrentVoices) {
    return { ok: false, reason: 'AUDIO_TOTAL_VOICES_EXCEED_CAP' };
  }
  if (!CANONICAL_AUDIO_SAMPLE_RATES.includes(contract.sampleRateHz as (typeof CANONICAL_AUDIO_SAMPLE_RATES)[number])) {
    return { ok: false, reason: 'UNSUPPORTED_AUDIO_SAMPLE_RATE' };
  }
  if (
    !Number.isFinite(contract.decodedBufferBytes) ||
    contract.decodedBufferBytes < 0 ||
    contract.decodedBufferBytes > CANONICAL_MAX_AUDIO_BUFFER_BYTES
  ) {
    return { ok: false, reason: 'AUDIO_DECODED_MEMORY_EXCEEDS_MOBILE_CAP' };
  }
  return { ok: true };
}

export const CANONICAL_MAX_SCENE_NODES = 128;

export interface CanonicalSceneEntityContract {
  id: string;
  kind: 'player' | 'npc' | 'enemy' | 'prop' | 'terrain' | 'trigger' | 'light' | 'camera';
  x: number;
  y: number;
  z: number;
  scale: number;
  parentId?: string;
  drawCallsEst: number;
  triangleCount: number;
}

export interface CanonicalSceneGraphContract {
  contractVersion: typeof CANONICAL_CONTRACT_VERSION;
  sceneId: string;
  sceneType: '2d' | '3d' | 'hybrid';
  nodes: readonly CanonicalSceneEntityContract[];
}

export function validateCanonicalSceneGraphContract(
  contract: CanonicalSceneGraphContract
): { ok: true; totalDrawCallsEst: number; totalTrianglesEst: number } | { ok: false; reason: string } {
  if (!contract || contract.contractVersion !== CANONICAL_CONTRACT_VERSION) {
    return { ok: false, reason: 'CONTRACT_VERSION_MISMATCH' };
  }
  if (typeof contract.sceneId !== 'string' || !SAFE_UNIFIED_ID_RE.test(contract.sceneId)) {
    return { ok: false, reason: 'INVALID_SCENE_IDENTIFIER' };
  }
  if (contract.sceneType !== '2d' && contract.sceneType !== '3d' && contract.sceneType !== 'hybrid') {
    return { ok: false, reason: 'INVALID_SCENE_TYPE' };
  }
  if (!Array.isArray(contract.nodes) || contract.nodes.length > CANONICAL_MAX_SCENE_NODES) {
    return { ok: false, reason: 'SCENE_NODE_COUNT_EXCEEDS_MOBILE_BUDGET' };
  }
  const byId = new Map<string, CanonicalSceneEntityContract>();
  let totalDrawCallsEst = 0;
  let totalTrianglesEst = 0;

  for (const node of contract.nodes) {
    if (!node || typeof node.id !== 'string' || !SAFE_UNIFIED_ID_RE.test(node.id) || byId.has(node.id)) {
      return { ok: false, reason: 'INVALID_OR_DUPLICATE_SCENE_NODE_ID' };
    }
    if (
      !Number.isFinite(node.x) ||
      !Number.isFinite(node.y) ||
      !Number.isFinite(node.z) ||
      !Number.isFinite(node.scale) ||
      node.scale <= 0 ||
      node.scale > 1024
    ) {
      return { ok: false, reason: 'INVALID_SCENE_NODE_TRANSFORM' };
    }
    if (!Number.isInteger(node.drawCallsEst) || node.drawCallsEst < 0 || !Number.isInteger(node.triangleCount) || node.triangleCount < 0) {
      return { ok: false, reason: 'INVALID_SCENE_NODE_METRICS' };
    }
    totalDrawCallsEst += node.drawCallsEst;
    totalTrianglesEst += node.triangleCount;
    byId.set(node.id, node);
  }

  // Verify parent references resolve and graph is acyclic.
  for (const node of contract.nodes) {
    if (node.parentId === undefined) continue;
    if (!byId.has(node.parentId)) {
      return { ok: false, reason: 'ORPHAN_SCENE_NODE_PARENT' };
    }
    const visited = new Set<string>([node.id]);
    let cursor: string | undefined = node.parentId;
    while (cursor !== undefined) {
      if (visited.has(cursor)) {
        return { ok: false, reason: 'CYCLIC_SCENE_GRAPH_PARENT' };
      }
      visited.add(cursor);
      cursor = byId.get(cursor)?.parentId;
    }
  }

  if (totalDrawCallsEst > CANONICAL_MOBILE_BUDGETS.maxDrawCalls) {
    return { ok: false, reason: 'SCENE_EXCEEDS_MOBILE_DRAW_CALL_BUDGET' };
  }
  if (totalTrianglesEst > CANONICAL_MOBILE_BUDGETS.maxTrianglesPerFrame) {
    return { ok: false, reason: 'SCENE_EXCEEDS_MOBILE_TRIANGLE_BUDGET' };
  }

  return { ok: true, totalDrawCallsEst, totalTrianglesEst };
}

export interface CanonicalMungilProgramContract {
  contractVersion: typeof CANONICAL_CONTRACT_VERSION;
  moduleName: string;
  irVersion: 'mungil-ir-v1';
  capabilitiesUsed: readonly ('emit' | 'spawn3d' | 'roty' | 'mem')[];
  instructionCount: number;
  tempCount: number;
  mbin2Words: number;
  ramWordsUsed: number;
  maxGasSteps: number;
}

const VALID_MUNGIL_CAPS = new Set(['emit', 'spawn3d', 'roty', 'mem']);

export function validateCanonicalMungilProgramContract(
  contract: CanonicalMungilProgramContract
): { ok: true } | { ok: false; reason: string } {
  if (!contract || contract.contractVersion !== CANONICAL_CONTRACT_VERSION) {
    return { ok: false, reason: 'CONTRACT_VERSION_MISMATCH' };
  }
  if (
    typeof contract.moduleName !== 'string' ||
    !/^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/.test(contract.moduleName)
  ) {
    return { ok: false, reason: 'INVALID_MUNGIL_MODULE_NAME' };
  }
  if (contract.irVersion !== 'mungil-ir-v1') {
    return { ok: false, reason: 'UNSUPPORTED_MUNGIL_IR_VERSION' };
  }
  if (
    !Array.isArray(contract.capabilitiesUsed) ||
    contract.capabilitiesUsed.some((cap) => !VALID_MUNGIL_CAPS.has(cap))
  ) {
    return { ok: false, reason: 'INVALID_MUNGIL_CAPABILITY' };
  }
  if (!Number.isInteger(contract.instructionCount) || contract.instructionCount < 1 || contract.instructionCount > 4096) {
    return { ok: false, reason: 'MUNGIL_IR_INSTRUCTION_COUNT_OUT_OF_RANGE' };
  }
  if (!Number.isInteger(contract.tempCount) || contract.tempCount < 0 || contract.tempCount > 4092) {
    return { ok: false, reason: 'MUNGIL_TEMP_COUNT_OUT_OF_RANGE' };
  }
  if (!Number.isInteger(contract.mbin2Words) || contract.mbin2Words < 0 || contract.mbin2Words > 2048) {
    return { ok: false, reason: 'MBIN2_PROGRAM_EXCEEDS_WORD_CAP' };
  }
  if (!Number.isInteger(contract.ramWordsUsed) || contract.ramWordsUsed < 0 || contract.ramWordsUsed > 64) {
    return { ok: false, reason: 'MBIN2_RAM_EXCEEDS_SANDBOX_WORDS' };
  }
  if (!Number.isInteger(contract.maxGasSteps) || contract.maxGasSteps < 1 || contract.maxGasSteps > 16384) {
    return { ok: false, reason: 'MUNGIL_GAS_BUDGET_OUT_OF_RANGE' };
  }
  return { ok: true };
}

export interface CrossSubsystemConformanceInput {
  simulation?: CanonicalSimulationStepContract;
  audio?: CanonicalAudioBusContract;
  scene?: CanonicalSceneGraphContract;
  mungilProgram?: CanonicalMungilProgramContract;
  assets?: readonly UnifiedAssetContract[];
}

export interface CrossSubsystemConformanceReport {
  ok: boolean;
  contractVersion: typeof CANONICAL_CONTRACT_VERSION;
  checkedSubsystems: string[];
  violations: string[];
  budgets: typeof CANONICAL_MOBILE_BUDGETS;
}

export function verifyCrossSubsystemConformance(
  input: CrossSubsystemConformanceInput
): CrossSubsystemConformanceReport {
  const checkedSubsystems: string[] = [];
  const violations: string[] = [];

  const invariants = verifyCanonicalContractInvariants();
  checkedSubsystems.push('invariants');
  if (!invariants.ok) {
    violations.push('invariants:CANONICAL_INVARIANT_MISMATCH');
  }

  if (input.simulation) {
    checkedSubsystems.push('simulation');
    const res = validateCanonicalSimulationStepContract(input.simulation);
    if (!res.ok) violations.push(`simulation:${res.reason}`);
  }
  if (input.audio) {
    checkedSubsystems.push('audio');
    const res = validateCanonicalAudioBusContract(input.audio);
    if (!res.ok) violations.push(`audio:${res.reason}`);
  }
  if (input.scene) {
    checkedSubsystems.push('scene');
    const res = validateCanonicalSceneGraphContract(input.scene);
    if (!res.ok) violations.push(`scene:${res.reason}`);
  }
  if (input.mungilProgram) {
    checkedSubsystems.push('mungilProgram');
    const res = validateCanonicalMungilProgramContract(input.mungilProgram);
    if (!res.ok) violations.push(`mungilProgram:${res.reason}`);
  }
  if (input.assets) {
    checkedSubsystems.push('assets');
    for (let i = 0; i < input.assets.length; i += 1) {
      const check = validateUnifiedAssetContract(input.assets[i]!);
      if (!check.ok) violations.push(`assets[${i}]:${check.reason}`);
    }
  }

  return {
    ok: violations.length === 0,
    contractVersion: CANONICAL_CONTRACT_VERSION,
    checkedSubsystems,
    violations,
    budgets: CANONICAL_MOBILE_BUDGETS,
  };
}

export { SUPPORTED_ENGINE_FORMATS, type SupportedExternalEngine } from './runtime/core.ts';



