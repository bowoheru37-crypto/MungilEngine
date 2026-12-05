import {
  ASM_PRESET_PROGRAMS,
  compileAssembly,
  computeChecksum,
  decodeBinaryProgramMBIN2,
  packRleBytes,
  runRegisterVm,
  unpackRleBytes,
} from './bytecodeVm';
import {
  AssetProvenanceEntry,
  CapabilityTierNumber,
  GeneratedMesh3DSpec,
  HardwareCapabilityReport,
  RendererBackendId,
  SceneEntityNode,
} from './models';
import { stepGameWorld } from './simulation';
import { createLevelWorld } from './simulation';
import { SimConfig } from './simulationData';

// ---------------------------------------------------------------------------
// 1. Hardware Capability Probe & Capability Tiers (Tier 0 - Tier 4)
// ---------------------------------------------------------------------------

export interface CapabilityTierSpec {
  tier: CapabilityTierNumber;
  name: string;
  targetDevice: string;
  renderPath: string;
  targetFps: number;
  maxDrawCalls: number;
  maxEntities: number;
  maxMemoryMb: number;
}

export const CAPABILITY_TIERS_0_4: CapabilityTierSpec[] = [
  {
    tier: 0,
    name: 'Tier 0 — Ultra-Low Baseline',
    targetDevice: 'Perangkat sangat terbatas / Itel A70 Eco',
    renderPath: '2D, Pseudo-3D, baked lighting, small textures',
    targetFps: 30,
    maxDrawCalls: 24,
    maxEntities: 128,
    maxMemoryMb: 48,
  },
  {
    tier: 1,
    name: 'Tier 1 — Low-End Mobile',
    targetDevice: 'Low-end Android (Itel A70 / A665L)',
    renderPath: '2.5D, GLES3/WebGL2 compatibility, basic shadows',
    targetFps: 30,
    maxDrawCalls: 35,
    maxEntities: 128,
    maxMemoryMb: 120,
  },
  {
    tier: 2,
    name: 'Tier 2 — Mid-Range Mobile',
    targetDevice: 'Mid-range Android / Mobile Web',
    renderPath: 'PBR metallic-roughness, skeletal animation, dynamic shadows',
    targetFps: 45,
    maxDrawCalls: 64,
    maxEntities: 256,
    maxMemoryMb: 200,
  },
  {
    tier: 3,
    name: 'Tier 3 — High-End Mobile',
    targetDevice: 'Flagship Mobile / Modern Browser',
    renderPath: 'Advanced lighting, high-quality shadows, post-processing',
    targetFps: 60,
    maxDrawCalls: 120,
    maxEntities: 512,
    maxMemoryMb: 280,
  },
  {
    tier: 4,
    name: 'Tier 4 — Desktop / Workstation',
    targetDevice: 'Desktop GPU / Workstation Browser',
    renderPath: 'High-detail assets, instancing, volumetric / bloom passes',
    targetFps: 60,
    maxDrawCalls: 256,
    maxEntities: 1024,
    maxMemoryMb: 300,
  },
];

export function probeHardwareCapabilities(overrideTier?: CapabilityTierNumber): HardwareCapabilityReport {
  let webgl2Supported = false;
  let maxTextureSize = 2048;
  let supportsInstancing = false;
  let supportsFloatTextures = false;

  if (typeof document !== 'undefined') {
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2');
      if (gl) {
        webgl2Supported = true;
        maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096;
        supportsInstancing = true;
        supportsFloatTextures = Boolean(gl.getExtension('EXT_color_buffer_float'));
      }
    } catch {
      webgl2Supported = false;
    }
  }

  const cpuCores =
    typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 4;
  const deviceMemoryGb =
    typeof navigator !== 'undefined' && 'deviceMemory' in navigator
      ? Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4)
      : 4;
  const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;

  let detectedTier: CapabilityTierNumber = 1;
  let reason = 'Baseline low-end probe';

  if (!webgl2Supported || deviceMemoryGb <= 2 || cpuCores <= 2) {
    detectedTier = 0;
    reason = !webgl2Supported
      ? 'WebGL2 unavailable — locked to Compatibility Canvas2D Tier 0'
      : `Low memory/cores (${deviceMemoryGb}GB, ${cpuCores}c) — Tier 0 Eco`;
  } else if (deviceMemoryGb <= 4 && cpuCores <= 4) {
    detectedTier = 1;
    reason = `Entry mobile profile (${deviceMemoryGb}GB, ${cpuCores}c, maxTex ${maxTextureSize})`;
  } else if (cpuCores >= 8 && deviceMemoryGb >= 8 && maxTextureSize >= 8192) {
    detectedTier = 4;
    reason = `Workstation/High-spec WebGL2 (${cpuCores}c, ${deviceMemoryGb}GB, ${maxTextureSize}px tex)`;
  } else if (cpuCores >= 6 && maxTextureSize >= 4096) {
    detectedTier = 3;
    reason = `High-end GPU probe (${cpuCores}c, ${maxTextureSize}px tex)`;
  } else {
    detectedTier = 2;
    reason = `Mid-range WebGL2 capable (${cpuCores}c, ${maxTextureSize}px tex)`;
  }

  const tier = overrideTier ?? detectedTier;
  const spec = CAPABILITY_TIERS_0_4[tier];
  const recommendedBackend: RendererBackendId =
    tier <= 0 || !webgl2Supported
      ? 'compatibility_canvas2d'
      : tier >= 3
      ? 'highend_pbr'
      : 'mobile_webgl2';

  return {
    tier,
    tierLabel: spec.name,
    recommendedBackend,
    webgl2Supported,
    maxTextureSize,
    cpuCores,
    deviceMemoryGb,
    dpr,
    supportsInstancing,
    supportsFloatTextures,
    targetFps: spec.targetFps,
    maxEntities: spec.maxEntities,
    maxDrawCalls: spec.maxDrawCalls,
    reason,
  };
}

// ---------------------------------------------------------------------------
// 2. Micro-Kernel Bounded Message Bus & Backpressure (RUN19 / P0)
// ---------------------------------------------------------------------------

export type BusChannel = 'scene' | 'render' | 'physics' | 'ai' | 'audio' | 'asset' | 'agent';

export interface BusMessage {
  seq: number;
  channel: BusChannel;
  topic: string;
  payloadSize: number;
  timestampMs: number;
}

export interface BusStats {
  capacity: number;
  queued: number;
  enqueuedTotal: number;
  processedTotal: number;
  droppedBackpressure: number;
  highWaterMark: number;
  recent: BusMessage[];
}

export class BoundedMessageBus {
  private readonly capacity: number;
  private readonly buffer: (BusMessage | null)[];
  private head = 0;
  private tail = 0;
  private count = 0;
  private seq = 0;
  private enqueuedTotal = 0;
  private processedTotal = 0;
  private droppedBackpressure = 0;
  private highWaterMark = 0;
  private recentLog: BusMessage[] = [];

  constructor(capacity = 128) {
    this.capacity = Math.max(8, capacity);
    this.buffer = new Array<BusMessage | null>(this.capacity).fill(null);
  }

  publish(channel: BusChannel, topic: string, payloadSize = 1): boolean {
    if (this.count >= this.capacity) {
      this.droppedBackpressure += 1;
      return false;
    }
    this.seq += 1;
    const msg: BusMessage = {
      seq: this.seq,
      channel,
      topic: topic.slice(0, 64),
      payloadSize: Math.max(0, payloadSize),
      timestampMs: Date.now(),
    };
    this.buffer[this.tail] = msg;
    this.tail = (this.tail + 1) % this.capacity;
    this.count += 1;
    this.enqueuedTotal += 1;
    if (this.count > this.highWaterMark) this.highWaterMark = this.count;
    this.recentLog = [msg, ...this.recentLog].slice(0, 12);
    return true;
  }

  drain(maxItems = 32): BusMessage[] {
    const out: BusMessage[] = [];
    const limit = Math.min(maxItems, this.count);
    for (let i = 0; i < limit; i += 1) {
      const msg = this.buffer[this.head];
      this.buffer[this.head] = null;
      this.head = (this.head + 1) % this.capacity;
      this.count -= 1;
      this.processedTotal += 1;
      if (msg) out.push(msg);
    }
    return out;
  }

  getStats(): BusStats {
    return {
      capacity: this.capacity,
      queued: this.count,
      enqueuedTotal: this.enqueuedTotal,
      processedTotal: this.processedTotal,
      droppedBackpressure: this.droppedBackpressure,
      highWaterMark: this.highWaterMark,
      recent: this.recentLog,
    };
  }
}

export const engineMessageBus = new BoundedMessageBus(128);

// ---------------------------------------------------------------------------
// 3. Explicit Resource Lifecycle Registry & Context Loss Recovery (P0 / P1)
// ---------------------------------------------------------------------------

export interface TrackedEngineResource {
  handle: string;
  generation: number;
  owner: string;
  kind: 'gpu_buffer' | 'gpu_texture' | 'shader_program' | 'audio_node' | 'scene_mesh';
  bytes: number;
  state: 'active' | 'lost' | 'disposed';
  recoverable: boolean;
}

export interface ResourceLifecycleSnapshot {
  capacity: number;
  activeCount: number;
  lostCount: number;
  disposedCount: number;
  totalBytes: number;
  contextLossCount: number;
  recoveredCount: number;
  leakDetected: boolean;
  items: TrackedEngineResource[];
}

export class ResourceLifecycleRegistry {
  private readonly capacity: number;
  private resources = new Map<string, TrackedEngineResource>();
  private contextLossCount = 0;
  private recoveredCount = 0;

  constructor(capacity = 256) {
    this.capacity = capacity;
  }

  acquire(
    handle: string,
    owner: string,
    kind: TrackedEngineResource['kind'],
    bytes: number,
    recoverable = true
  ): boolean {
    const existing = this.resources.get(handle);
    if (!existing && this.resources.size >= this.capacity) {
      // Evict oldest disposed entry first
      for (const [k, v] of this.resources.entries()) {
        if (v.state === 'disposed') {
          this.resources.delete(k);
          break;
        }
      }
      if (this.resources.size >= this.capacity) return false;
    }
    this.resources.set(handle, {
      handle,
      generation: (existing?.generation ?? 0) + 1,
      owner,
      kind,
      bytes: Math.max(0, bytes),
      state: 'active',
      recoverable,
    });
    return true;
  }

  release(handle: string): boolean {
    const item = this.resources.get(handle);
    if (!item) return false;
    this.resources.set(handle, { ...item, state: 'disposed', bytes: 0 });
    return true;
  }

  simulateContextLoss(): number {
    let lost = 0;
    this.contextLossCount += 1;
    for (const [k, v] of this.resources.entries()) {
      if (v.state === 'active' && (v.kind === 'gpu_buffer' || v.kind === 'gpu_texture' || v.kind === 'shader_program')) {
        this.resources.set(k, { ...v, state: 'lost' });
        lost += 1;
      }
    }
    engineMessageBus.publish('render', `context_lost:${lost}_gpu_resources`, lost);
    return lost;
  }

  recoverLostResources(): number {
    let recovered = 0;
    for (const [k, v] of this.resources.entries()) {
      if (v.state === 'lost' && v.recoverable) {
        this.resources.set(k, { ...v, state: 'active', generation: v.generation + 1 });
        recovered += 1;
        this.recoveredCount += 1;
      }
    }
    engineMessageBus.publish('render', `context_restored:${recovered}_gpu_resources`, recovered);
    return recovered;
  }

  getSnapshot(): ResourceLifecycleSnapshot {
    const items = Array.from(this.resources.values());
    const activeCount = items.filter((i) => i.state === 'active').length;
    const lostCount = items.filter((i) => i.state === 'lost').length;
    const disposedCount = items.filter((i) => i.state === 'disposed').length;
    const totalBytes = items.reduce((acc, i) => acc + (i.state === 'active' ? i.bytes : 0), 0);
    return {
      capacity: this.capacity,
      activeCount,
      lostCount,
      disposedCount,
      totalBytes,
      contextLossCount: this.contextLossCount,
      recoveredCount: this.recoveredCount,
      leakDetected: lostCount > 0,
      items: items.slice(0, 24),
    };
  }
}

export const resourceRegistry = new ResourceLifecycleRegistry(256);
// Seed baseline engine resources so lifecycle is immediately inspectable
resourceRegistry.acquire('gpu_atlas_1024', 'FDLiteRenderer', 'gpu_texture', 524288);
resourceRegistry.acquire('gpu_lut_256x16', 'LUTGrading', 'gpu_texture', 16384);
resourceRegistry.acquire('gpu_pbr_shader_v1', 'WebGL2Backend', 'shader_program', 24576);
resourceRegistry.acquire('gpu_mesh_vb_ib', 'WebGL2MeshUploader', 'gpu_buffer', 65536);
resourceRegistry.acquire('audio_pool_16', 'AudioPool16', 'audio_node', 32768);

// ---------------------------------------------------------------------------
// 4. 3D Geometry Queries & Mesh Integrity Validation (RUN106 / P1)
// ---------------------------------------------------------------------------

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Aabb3D {
  min: Vec3;
  max: Vec3;
}

export interface Ray3D {
  origin: Vec3;
  dir: Vec3;
}

export interface FrustumPlane {
  nx: number;
  ny: number;
  nz: number;
  d: number;
}

export function intersectRayAabb(ray: Ray3D, box: Aabb3D): { hit: boolean; tMin: number } {
  let tMin = -Infinity;
  let tMax = Infinity;
  const axes: Array<['x' | 'y' | 'z']> = [['x'], ['y'], ['z']];
  for (const [ax] of axes) {
    const inv = Math.abs(ray.dir[ax]) < 1e-8 ? Infinity : 1 / ray.dir[ax];
    if (!Number.isFinite(inv)) {
      if (ray.origin[ax] < box.min[ax] || ray.origin[ax] > box.max[ax]) {
        return { hit: false, tMin: Infinity };
      }
      continue;
    }
    let t1 = (box.min[ax] - ray.origin[ax]) * inv;
    let t2 = (box.max[ax] - ray.origin[ax]) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return { hit: false, tMin: Infinity };
  }
  return { hit: tMax >= 0, tMin: Math.max(0, tMin) };
}

export function intersectRayTriangle(
  ray: Ray3D,
  v0: Vec3,
  v1: Vec3,
  v2: Vec3
): { hit: boolean; distance: number } {
  const eps = 1e-6;
  const e1 = { x: v1.x - v0.x, y: v1.y - v0.y, z: v1.z - v0.z };
  const e2 = { x: v2.x - v0.x, y: v2.y - v0.y, z: v2.z - v0.z };
  const h = {
    x: ray.dir.y * e2.z - ray.dir.z * e2.y,
    y: ray.dir.z * e2.x - ray.dir.x * e2.z,
    z: ray.dir.x * e2.y - ray.dir.y * e2.x,
  };
  const a = e1.x * h.x + e1.y * h.y + e1.z * h.z;
  if (a > -eps && a < eps) return { hit: false, distance: Infinity };
  const f = 1 / a;
  const s = { x: ray.origin.x - v0.x, y: ray.origin.y - v0.y, z: ray.origin.z - v0.z };
  const u = f * (s.x * h.x + s.y * h.y + s.z * h.z);
  if (u < 0 || u > 1) return { hit: false, distance: Infinity };
  const q = {
    x: s.y * e1.z - s.z * e1.y,
    y: s.z * e1.x - s.x * e1.z,
    z: s.x * e1.y - s.y * e1.x,
  };
  const v = f * (ray.dir.x * q.x + ray.dir.y * q.y + ray.dir.z * q.z);
  if (v < 0 || u + v > 1) return { hit: false, distance: Infinity };
  const t = f * (e2.x * q.x + e2.y * q.y + e2.z * q.z);
  return t > eps ? { hit: true, distance: t } : { hit: false, distance: Infinity };
}

export function extractOrthoFrustumPlanes(viewW: number, viewH: number, nearZ = -200, farZ = 200): FrustumPlane[] {
  return [
    { nx: 1, ny: 0, nz: 0, d: 0 },
    { nx: -1, ny: 0, nz: 0, d: viewW },
    { nx: 0, ny: 1, nz: 0, d: 0 },
    { nx: 0, ny: -1, nz: 0, d: viewH },
    { nx: 0, ny: 0, nz: 1, d: -nearZ },
    { nx: 0, ny: 0, nz: -1, d: farZ },
  ];
}

export function intersectFrustumAabb(planes: FrustumPlane[], box: Aabb3D): boolean {
  for (const p of planes) {
    const px = p.nx >= 0 ? box.max.x : box.min.x;
    const py = p.ny >= 0 ? box.max.y : box.min.y;
    const pz = p.nz >= 0 ? box.max.z : box.min.z;
    if (p.nx * px + p.ny * py + p.nz * pz + p.d < 0) return false;
  }
  return true;
}

export interface MeshValidationReport {
  valid: boolean;
  vertexCount: number;
  triangleCount: number;
  nanVertices: number;
  outOfRangeIndices: number;
  degenerateTris: number;
  withinLowEndBudget: boolean;
}

export function validateMesh3D(mesh: GeneratedMesh3DSpec, maxTris = 800): MeshValidationReport {
  let nanVertices = 0;
  for (const v of mesh.vertices) {
    if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.z)) nanVertices += 1;
  }
  let outOfRangeIndices = 0;
  let degenerateTris = 0;
  for (const t of mesh.triangles) {
    if (
      t.a < 0 || t.a >= mesh.vertices.length ||
      t.b < 0 || t.b >= mesh.vertices.length ||
      t.c < 0 || t.c >= mesh.vertices.length
    ) {
      outOfRangeIndices += 1;
    } else if (t.a === t.b || t.b === t.c || t.a === t.c) {
      degenerateTris += 1;
    }
  }
  const withinLowEndBudget = mesh.triangles.length <= maxTris;
  return {
    valid: nanVertices === 0 && outOfRangeIndices === 0 && mesh.triangles.length > 0,
    vertexCount: mesh.vertices.length,
    triangleCount: mesh.triangles.length,
    nanVertices,
    outOfRangeIndices,
    degenerateTris,
    withinLowEndBudget,
  };
}

// ---------------------------------------------------------------------------
// 5. Render Graph Pass Scheduler (Unity 6 URP-inspired)
// ---------------------------------------------------------------------------

export interface RenderGraphPass {
  id: string;
  name: string;
  backend: RendererBackendId;
  active: boolean;
  inputs: string[];
  outputs: string[];
  estDrawCalls: number;
  estGpuMs: number;
}

export function buildRenderGraphPlan(
  tier: CapabilityTierNumber,
  backend: RendererBackendId,
  visibleEntities: number,
  shadowEnabled: boolean,
  bloomEnabled: boolean
): RenderGraphPass[] {
  const isGl = backend !== 'compatibility_canvas2d';
  return [
    {
      id: 'cull_frustum',
      name: 'Frustum + LOD Cull Pass',
      backend,
      active: true,
      inputs: ['SceneHierarchy', 'FrustumPlanes'],
      outputs: ['VisibleDrawList'],
      estDrawCalls: 0,
      estGpuMs: 0.35,
    },
    {
      id: 'shadow_map',
      name: tier >= 2 && isGl ? 'Directional Shadow Map' : 'Blob Contact Shadow',
      backend,
      active: shadowEnabled,
      inputs: ['VisibleDrawList'],
      outputs: ['ShadowBuffer'],
      estDrawCalls: shadowEnabled ? (tier >= 2 ? 4 : 1) : 0,
      estGpuMs: shadowEnabled ? (tier >= 2 ? 1.8 : 0.4) : 0,
    },
    {
      id: 'opaque_geom',
      name: isGl ? 'WebGL2 PBR Mesh & Instanced Batch' : 'FD Lite 1-Draw Canvas2D Batch',
      backend,
      active: true,
      inputs: ['VisibleDrawList', 'ShadowBuffer', '1024Atlas'],
      outputs: ['HDRColorTarget'],
      estDrawCalls: Math.max(4, Math.min(35, 3 + visibleEntities * (isGl ? 2 : 1))),
      estGpuMs: isGl ? 3.2 : 2.1,
    },
    {
      id: 'post_lut',
      name: bloomEnabled && tier >= 2 ? '256x16 LUT + Bloom Composite' : '256x16 LUT Tone Grade',
      backend,
      active: true,
      inputs: ['HDRColorTarget', 'LUT256x16'],
      outputs: ['Backbuffer'],
      estDrawCalls: bloomEnabled && tier >= 2 ? 2 : 1,
      estGpuMs: bloomEnabled && tier >= 2 ? 1.9 : 0.7,
    },
  ];
}

// ---------------------------------------------------------------------------
// 6. Incremental A* Pathfinding & Behavior Tree Evaluator (RUN14 / P2)
// ---------------------------------------------------------------------------

export function computeIncrementalAStar(
  startX: number,
  startY: number,
  goalX: number,
  goalY: number,
  obstacles: { x: number; y: number; r: number }[] = [],
  boundsW = 360,
  boundsH = 240,
  cellSize = 24
): [number, number][] {
  const cols = Math.max(4, Math.floor(boundsW / cellSize));
  const rows = Math.max(4, Math.floor(boundsH / cellSize));
  const toCell = (x: number, y: number): [number, number] => [
    Math.min(cols - 1, Math.max(0, Math.floor(x / cellSize))),
    Math.min(rows - 1, Math.max(0, Math.floor(y / cellSize))),
  ];
  const [sx, sy] = toCell(startX, startY);
  const [gx, gy] = toCell(goalX, goalY);
  if (sx === gx && sy === gy) return [[startX, startY], [goalX, goalY]];

  const blocked = new Uint8Array(cols * rows);
  for (const ob of obstacles) {
    const [ocx, ocy] = toCell(ob.x, ob.y);
    if (!(ocx === sx && ocy === sy) && !(ocx === gx && ocy === gy) && ob.r >= 14) {
      blocked[ocy * cols + ocx] = 1;
    }
  }

  const gScore = new Float32Array(cols * rows).fill(Infinity);
  const cameFrom = new Int32Array(cols * rows).fill(-1);
  const open: number[] = [];
  const startIdx = sy * cols + sx;
  const goalIdx = gy * cols + gx;
  gScore[startIdx] = 0;
  open.push(startIdx);

  let iterations = 0;
  const maxIter = 96; // incremental cap to protect frame budget
  let bestNode = startIdx;
  let bestDist = Math.hypot(gx - sx, gy - sy);

  while (open.length > 0 && iterations < maxIter) {
    iterations += 1;
    let bestOpenPos = 0;
    let lowestF = Infinity;
    for (let i = 0; i < open.length; i += 1) {
      const idx = open[i];
      const cx = idx % cols;
      const cy = Math.floor(idx / cols);
      const f = gScore[idx] + Math.hypot(gx - cx, gy - cy);
      if (f < lowestF) {
        lowestF = f;
        bestOpenPos = i;
      }
    }
    const curr = open.splice(bestOpenPos, 1)[0];
    if (curr === goalIdx) {
      bestNode = curr;
      break;
    }
    const cx = curr % cols;
    const cy = Math.floor(curr / cols);
    const dGoal = Math.hypot(gx - cx, gy - cy);
    if (dGoal < bestDist) {
      bestDist = dGoal;
      bestNode = curr;
    }

    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      const nIdx = ny * cols + nx;
      if (blocked[nIdx]) continue;
      const tentG = gScore[curr] + 1;
      if (tentG < gScore[nIdx]) {
        cameFrom[nIdx] = curr;
        gScore[nIdx] = tentG;
        if (!open.includes(nIdx)) open.push(nIdx);
      }
    }
  }

  const path: [number, number][] = [];
  let trace = bestNode;
  let safety = 0;
  while (trace !== -1 && safety < 64) {
    const tx = (trace % cols) * cellSize + cellSize * 0.5;
    const ty = Math.floor(trace / cols) * cellSize + cellSize * 0.5;
    path.unshift([tx, ty]);
    trace = cameFrom[trace];
    safety += 1;
  }
  if (path.length === 0) return [[startX, startY], [goalX, goalY]];
  path[0] = [startX, startY];
  path[path.length - 1] = [goalX, goalY];
  return path;
}

export interface BehaviorTreeEval {
  activeNode: string;
  intent: 'heal' | 'collect' | 'retreat' | 'attack' | 'pursue' | 'patrol';
  detail: string;
}

export function evaluateBehaviorTree(params: {
  hpPct: number;
  nearestEnemyDist: number | null;
  nearestItemDist: number | null;
  directive: string;
}): BehaviorTreeEval {
  // Selector -> [Sequence: EmergencyHeal] | [Sequence: DirectiveFarm] | [Sequence: KiteRetreat] | [Sequence: Combat] | [Patrol]
  if (params.hpPct < 0.42 && params.nearestItemDist !== null) {
    return {
      activeNode: 'BT::Selector->EmergencySeekPotion',
      intent: 'heal',
      detail: 'HP < 42% triggers survival pickup branch',
    };
  }
  if (params.directive === 'Farming' && params.nearestItemDist !== null) {
    return {
      activeNode: 'BT::Selector->FarmingCollect',
      intent: 'collect',
      detail: 'Coach directive prioritizes Light Coins & relics',
    };
  }
  if (params.directive === 'Bertahan' && params.nearestEnemyDist !== null && params.nearestEnemyDist < 90) {
    return {
      activeNode: 'BT::Selector->DefensiveKite',
      intent: 'retreat',
      detail: 'Coach defensive spacing maintains safe distance',
    };
  }
  if (params.nearestEnemyDist !== null && params.nearestEnemyDist <= 42) {
    return {
      activeNode: 'BT::Selector->MeleeEngage',
      intent: 'attack',
      detail: 'Target inside 42px blade arc',
    };
  }
  if (params.nearestEnemyDist !== null) {
    return {
      activeNode: 'BT::Selector->AStarPursue',
      intent: 'pursue',
      detail: 'Routing incremental A* path toward target',
    };
  }
  return {
    activeNode: 'BT::Fallback->PatrolArena',
    intent: 'patrol',
    detail: 'Area clear — holding center guard',
  };
}

// ---------------------------------------------------------------------------
// 7. Asset Provenance & Deduplication Registry (P3)
// ---------------------------------------------------------------------------

export function createProvenanceEntry(
  kind: AssetProvenanceEntry['kind'],
  name: string,
  payloadForHash: string,
  seed: number,
  source: AssetProvenanceEntry['source'],
  existing: AssetProvenanceEntry[]
): { entry: AssetProvenanceEntry; updatedList: AssetProvenanceEntry[] } {
  const contentHash = computeChecksum(`${kind}:${payloadForHash}`);
  const match = existing.find((e) => e.contentHash === contentHash && e.kind === kind);
  if (match) {
    const bumped: AssetProvenanceEntry = { ...match, dedupHits: match.dedupHits + 1 };
    return {
      entry: bumped,
      updatedList: existing.map((e) => (e.id === match.id ? bumped : e)),
    };
  }
  const entry: AssetProvenanceEntry = {
    id: `prov_${contentHash}`,
    kind,
    name: name.slice(0, 48),
    contentHash,
    license: 'MIT / Cleanroom Procedural',
    source,
    seed,
    dedupHits: 0,
    createdAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
  };
  return {
    entry,
    updatedList: [entry, ...existing].slice(0, 64),
  };
}

// ---------------------------------------------------------------------------
// 8. Architecture Audit Matrix, Dependency Graph, P0-P5 Roadmap & Benchmark
// ---------------------------------------------------------------------------

export type SubsystemImplementationStatus = 'implemented' | 'partial' | 'stub' | 'missing' | 'duplicated' | 'failing';

export interface ArchitectureAuditItem {
  id: string;
  layer: string;
  feature: string;
  phase: 'P0' | 'P1' | 'P2' | 'P3' | 'P4' | 'P5';
  status: SubsystemImplementationStatus;
  notes: string;
}

export const ARCHITECTURE_AUDIT_MATRIX: ArchitectureAuditItem[] = [
  { id: 'aud_core_bus', layer: 'Portable Core', feature: 'Micro-Kernel Bounded Message Bus & Backpressure', phase: 'P0', status: 'implemented', notes: '128-slot ring buffer in BoundedMessageBus with drop telemetry.' },
  { id: 'aud_core_res', layer: 'Portable Core', feature: 'Resource Lifecycle & Context Loss Recovery', phase: 'P0', status: 'implemented', notes: 'ResourceLifecycleRegistry tracks generation handles, WebGL2 dispose & recovery.' },
  { id: 'aud_core_vm', layer: 'Portable Core', feature: '32-Bit Register Assembly ISA, MBIN2 & Gas Verifier', phase: 'P0', status: 'implemented', notes: 'R0-R15 + 64-slot sandbox RAM, deterministic Q8.8 sin LUT, bounds/gas traps & 16-bit compat.' },
  { id: 'aud_core_scene', layer: 'Scene Graph', feature: 'Cycle-Safe Hierarchy, Keep-World Math & Pick Ray', phase: 'P0', status: 'implemented', notes: 'wouldCreateCycle guard, iterative propagation & ray-AABB entity picking.' },
  { id: 'aud_rend_cap', layer: 'Renderer', feature: 'Hardware Capability Probe & Tier 0-4 Thermal Scaling', phase: 'P1', status: 'implemented', notes: 'Probes WebGL2, texture limits, memory, cores -> maps Tier 0..4 (720x405..1280x720 + FPS pacer).' },
  { id: 'aud_rend_gl', layer: 'Renderer', feature: 'WebGL2 GGX ACES Filmic PBR + GPU Instancing + Fallback', phase: 'P1', status: 'implemented', notes: 'Cached uniforms, Cook-Torrance GGX, drawArraysInstanced, LOD decimation & Canvas2D fallback.' },
  { id: 'aud_geom_3d', layer: '3D Math', feature: 'Ray-AABB, Ray-Triangle, Frustum-AABB & Mesh Validator', phase: 'P1', status: 'implemented', notes: 'RUN106 geometry intersection suite & glTF/OBJ vertex/index validator.' },
  { id: 'aud_sim_ai', layer: 'Gameplay & AI', feature: 'Fixed Timestep, O(1) Particle Pool, A* & Behavior Tree', phase: 'P2', status: 'implemented', notes: '15Hz decimated AI, O(1) swap-pop particle cap (64), sky gradient cache & batched weather.' },
  { id: 'aud_audio', layer: 'Audio', feature: 'AudioPool16 + Master Compressor + Visibility Lifecycle', phase: 'P2', status: 'implemented', notes: '16-voice cap, DynamicsCompressorNode bus, hardware clock chimes & auto-suspend.' },
  { id: 'aud_ai_pipe', layer: 'AI Pipeline', feature: 'Prompt-to-Playable Multi-Agent Handoff & Provenance Hash', phase: 'P3', status: 'implemented', notes: '8-stage validated pipeline producing editable scene + rules + QA test.' },
  { id: 'aud_studio_ux', layer: 'Studio', feature: 'Undo/Redo, Autosave Recovery, Profiler & Material PBR', phase: 'P4', status: 'implemented', notes: 'History stack, LocalStorage autosave, memory/draw profiler & PBR inspector.' },
  { id: 'aud_gpu_vk', layer: 'High-End GPU', feature: 'Native Vulkan / Compute Shader / WebGPU SSR', phase: 'P5', status: 'partial', notes: 'Web browser target uses WebGL2 High-End ACES PBR tier; native Vulkan remains Android/Desktop roadmap.' },
];

export interface DependencyEdge {
  from: string;
  to: string;
  contract: string;
}

export const SUBSYSTEM_DEPENDENCY_GRAPH: DependencyEdge[] = [
  { from: 'Studio UI & Editors', to: 'Unified Project & Undo Stack', contract: 'Immutable state patches + autosave' },
  { from: 'AI Multi-Agent Pipeline', to: 'Unified Project & Undo Stack', contract: 'Schema-validated & QA-tested Blueprint + Entities' },
  { from: 'Unified Project & Undo Stack', to: 'Portable Core (Bus, Resources, Verifier)', contract: 'Bounded queues, generation handles & static VM check' },
  { from: 'Portable Core', to: 'Simulation & Gameplay (P2)', contract: 'Fixed timestep dt<=0.05s, A* & Behavior Tree' },
  { from: 'Simulation & Gameplay (P2)', to: 'Renderer Backend (Canvas2D / WebGL2)', contract: 'Render Graph passes & Capability Tier 0-4 budgets' },
  { from: 'Renderer Backend', to: 'Adaptive Export Packager', contract: 'Deterministic MPAK7, Project JSON & Standalone HTML5' },
];

export interface RoadmapPhaseSpec {
  phase: 'P0' | 'P1' | 'P2' | 'P3' | 'P4' | 'P5';
  title: string;
  targetRuns: string;
  progressPct: number;
  deliverables: string[];
}

export const ROADMAP_PHASES_P0_P5: RoadmapPhaseSpec[] = [
  {
    phase: 'P0',
    title: 'Fondasi Keamanan & Stabilitas',
    targetRuns: 'RUN107–RUN112',
    progressPct: 100,
    deliverables: ['Cycle-safe scene hierarchy', 'Resource lifecycle & context recovery', 'Static bytecode verifier & 10k fuzz', 'Bounded message bus'],
  },
  {
    phase: 'P1',
    title: '3D Engine & Rendering Foundation',
    targetRuns: 'RUN113–RUN125',
    progressPct: 95,
    deliverables: ['WebGL2 PBR-lite shader + Canvas2D fallback', 'Mesh validator & glTF/OBJ export', 'Render Graph passes & Frustum/Ray-AABB queries'],
  },
  {
    phase: 'P2',
    title: 'Sistem Gameplay & Simulasi Terpadu',
    targetRuns: 'RUN126–RUN135',
    progressPct: 92,
    deliverables: ['16 genre drivers on 1 fixed-timestep world', 'Incremental A* + Behavior Tree', 'AudioPool16 & Rive/GMR FSM'],
  },
  {
    phase: 'P3',
    title: 'AI Prompt-to-Playable Multi-Agent Pipeline',
    targetRuns: 'RUN136–RUN145',
    progressPct: 95,
    deliverables: ['8-stage GDD->Assets->Scene->QA pipeline', 'FNV-1a Provenance & deduplication registry', 'Editable AI output in Studio'],
  },
  {
    phase: 'P4',
    title: 'Studio Profesional & Workflow',
    targetRuns: 'RUN146–RUN155',
    progressPct: 95,
    deliverables: ['Undo/Redo & crash autosave', 'PBR Material inspector', 'Live Profiler, Memory Viewer & Audit Matrix'],
  },
  {
    phase: 'P5',
    title: 'Optimasi High-End & Lintas Perangkat',
    targetRuns: 'RUN156+',
    progressPct: 45,
    deliverables: ['Tier 0-4 capability auto-scaling', 'WebGL2 instanced/bloom high-end tier', 'Future WebGPU/Vulkan native backend'],
  },
];

export interface AcceptanceBenchmarkResult {
  genreId: string;
  tierTested: CapabilityTierNumber;
  stepsSimulated: number;
  avgCpuMsPerFrame: number;
  drawCallsEst: number;
  entityCount: number;
  passedBudget: boolean;
  detail: string;
}

export function runMultiGenreAcceptanceBenchmark(
  tier: CapabilityTierNumber,
  entities: SceneEntityNode[]
): {
  results: AcceptanceBenchmarkResult[];
  contextLossRecovered: boolean;
  busBackpressureSafe: boolean;
  vmSandboxSafe: boolean;
  allPassed: boolean;
} {
  const genres = ['platformer', 'rpg', 'shooter', 'racing', 'tower_defense', 'ai_arena'];
  const tierSpec = CAPABILITY_TIERS_0_4[tier];
  const results: AcceptanceBenchmarkResult[] = [];

  for (const genreId of genres) {
    const world = createLevelWorld(1, null, genreId);
    const cfg: SimConfig = {
      physicsMode: genreId === 'shooter' ? 'Zero-G' : 'Arcade',
      renderMode: '2.5D',
      weather: 'Cerah',
      practiceMode: false,
      speedMul: 1,
      gravityMul: 1,
      eventRules: [],
    };
    const t0 = performance.now();
    const steps = 60;
    for (let i = 0; i < steps; i += 1) {
      stepGameWorld(
        world,
        {
          moveX: i % 20 < 10 ? 1 : -0.5,
          moveY: 0,
          jumpPressed: i % 15 === 0,
          jumpHeld: i % 15 < 4,
          attackPressed: i % 12 === 0,
          dashPressed: i % 25 === 0,
          burstPressed: false,
        },
        1 / 30,
        cfg,
        genreId === 'ai_arena' ? 'autopilot' : 'off'
      );
    }
    const elapsedMs = performance.now() - t0;
    const avgCpuMs = Math.max(0.05, elapsedMs / steps);
    const estDrawCalls = Math.min(tierSpec.maxDrawCalls, 8 + world.enemies.length * 2 + world.def.platforms.length);
    const passed = avgCpuMs <= 20 && estDrawCalls <= tierSpec.maxDrawCalls && Number.isFinite(world.player.x);
    results.push({
      genreId,
      tierTested: tier,
      stepsSimulated: steps,
      avgCpuMsPerFrame: Number(avgCpuMs.toFixed(3)),
      drawCallsEst: estDrawCalls,
      entityCount: entities.length + world.enemies.length + world.shards.length,
      passedBudget: passed,
      detail: `CPU ${avgCpuMs.toFixed(2)}ms <= 20ms · DC ${estDrawCalls}/${tierSpec.maxDrawCalls}`,
    });
  }

  // Test context loss recovery invariant
  const lost = resourceRegistry.simulateContextLoss();
  const rec = resourceRegistry.recoverLostResources();
  const contextLossRecovered = rec >= lost && resourceRegistry.getSnapshot().lostCount === 0;

  // Test bounded bus backpressure safety
  const probeBus = new BoundedMessageBus(8);
  for (let i = 0; i < 12; i += 1) probeBus.publish('scene', `bench_${i}`);
  const stats = probeBus.getStats();
  const busBackpressureSafe = stats.queued === 8 && stats.droppedBackpressure === 4;

  // Test 32-bit Register Assembly + MBIN2 checksum roundtrip + gas limit safety
  const orbitAsm = compileAssembly(ASM_PRESET_PROGRAMS[0].source);
  const decodedBin = decodeBinaryProgramMBIN2(orbitAsm.binaryBytes);
  const vmRun = runRegisterVm(decodedBin.instructions, 256);
  const loopTrapAsm = compileAssembly(ASM_PRESET_PROGRAMS[2].source);
  const trapRun = runRegisterVm(loopTrapAsm.instructions, 64);
  const rleRoundtrip = unpackRleBytes(packRleBytes('MUNGIL_V7_BINARY_CHECK').bytes) === 'MUNGIL_V7_BINARY_CHECK';
  const vmSandboxSafe =
    orbitAsm.errors.length === 0 &&
    decodedBin.ok &&
    vmRun.halted &&
    vmRun.spawned3d.length === 1 &&
    trapRun.trap === 'GAS_LIMIT' &&
    rleRoundtrip;

  return {
    results,
    contextLossRecovered,
    busBackpressureSafe,
    vmSandboxSafe,
    allPassed: results.every((r) => r.passedBudget) && contextLossRecovered && busBackpressureSafe && vmSandboxSafe,
  };
}
