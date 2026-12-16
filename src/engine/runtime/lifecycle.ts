/**
 * Mungil Engine V7 — RUN79 Resource Lifecycle Registry, Bounded Graphics Command Queue,
 * Micro-Kernel Message Bus & Hardware Capability Tier 0–4 Profiler
 */

export type CapabilityTierNumber = 0 | 1 | 2 | 3 | 4;
export type RendererBackendId = 'compatibility_canvas2d' | 'mobile_webgl2' | 'highend_pbr';

export type GpuResourceState =
  | 'UNINITIALIZED'
  | 'QUEUED'
  | 'READY'
  | 'LOST'
  | 'RELEASE_QUEUED'
  | 'RELEASED'
  | 'FAILED';

export type EngineResourceKind =
  | 'gpu_buffer'
  | 'gpu_texture'
  | 'shader_program'
  | 'audio_node'
  | 'scene_mesh'
  | 'render_target';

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

export const CAPABILITY_TIERS_0_4: readonly CapabilityTierSpec[] = [
  {
    tier: 0,
    name: 'Tier 0 — Ultra-Low Baseline',
    targetDevice: 'Entry Android / Itel A70 Eco',
    renderPath: '2D / Pseudo-3D / baked shadow / tiny textures',
    targetFps: 30,
    maxDrawCalls: 24,
    maxEntities: 128,
    maxMemoryMb: 48,
  },
  {
    tier: 1,
    name: 'Tier 1 — Low-End Mobile',
    targetDevice: 'Low-end Android (Itel A70 / A665L)',
    renderPath: '2.5D / WebGL2 Eco Lambert / basic shadows',
    targetFps: 30,
    maxDrawCalls: 35,
    maxEntities: 128,
    maxMemoryMb: 120,
  },
  {
    tier: 2,
    name: 'Tier 2 — Mid-Range Mobile',
    targetDevice: 'Mid-range Android / Mobile Web',
    renderPath: 'Mobile PBR metallic-roughness + dynamic shadows',
    targetFps: 45,
    maxDrawCalls: 64,
    maxEntities: 256,
    maxMemoryMb: 200,
  },
  {
    tier: 3,
    name: 'Tier 3 — High-End Mobile',
    targetDevice: 'Modern Mobile / Tablet WebGL2',
    renderPath: 'High-quality shadows + ACES Filmic PBR',
    targetFps: 60,
    maxDrawCalls: 120,
    maxEntities: 512,
    maxMemoryMb: 280,
  },
  {
    tier: 4,
    name: 'Tier 4 — Desktop / Workstation',
    targetDevice: 'Desktop GPU / Workstation Browser',
    renderPath: 'Instanced ACES PBR + full post-processing passes',
    targetFps: 60,
    maxDrawCalls: 256,
    maxEntities: 1024,
    maxMemoryMb: 300,
  },
];

export interface HardwareCapabilityReport {
  tier: CapabilityTierNumber;
  tierLabel: string;
  recommendedBackend: RendererBackendId;
  webgl2Supported: boolean;
  maxTextureSize: number;
  cpuCores: number;
  deviceMemoryGb: number;
  dpr: number;
  supportsInstancing: boolean;
  supportsFloatTextures: boolean;
  targetFps: number;
  maxEntities: number;
  maxDrawCalls: number;
  reason: string;
}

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
      ? 'WebGL2 unavailable — Compatibility Canvas2D Tier 0'
      : `Low memory/cores (${deviceMemoryGb}GB, ${cpuCores}c) — Tier 0 Eco`;
  } else if (deviceMemoryGb <= 4 && cpuCores <= 4) {
    detectedTier = 1;
    reason = `Entry mobile profile (${deviceMemoryGb}GB, ${cpuCores}c, maxTex ${maxTextureSize})`;
  } else if (cpuCores >= 8 && deviceMemoryGb >= 8 && maxTextureSize >= 8192) {
    detectedTier = 4;
    reason = `Desktop/Workstation WebGL2 (${cpuCores}c, ${deviceMemoryGb}GB, ${maxTextureSize}px tex)`;
  } else if (cpuCores >= 6 && maxTextureSize >= 4096) {
    detectedTier = 3;
    reason = `High-end GPU probe (${cpuCores}c, ${maxTextureSize}px tex)`;
  } else {
    detectedTier = 2;
    reason = `Mid-range WebGL2 (${cpuCores}c, ${maxTextureSize}px tex)`;
  }

  const tier = overrideTier ?? detectedTier;
  const spec = CAPABILITY_TIERS_0_4[tier]!;
  const recommendedBackend: RendererBackendId =
    tier <= 0 || !webgl2Supported ? 'compatibility_canvas2d' : tier >= 3 ? 'highend_pbr' : 'mobile_webgl2';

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
// Bounded Message Bus & Backpressure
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
    this.capacity = Math.max(8, Math.floor(capacity));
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
      payloadSize: Number.isFinite(payloadSize) && payloadSize > 0 ? Math.floor(payloadSize) : 0,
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
    const limit = Math.min(Math.max(0, Math.floor(maxItems)), this.count);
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

  clear(): void {
    this.buffer.fill(null);
    this.head = 0;
    this.tail = 0;
    this.count = 0;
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
// RUN79 Resource Identity & Lifecycle Registry
// ---------------------------------------------------------------------------

export interface ResourceHandle {
  readonly id: string;
  readonly generation: number;
  readonly kind: EngineResourceKind;
}

export interface TrackedEngineResource {
  handle: string;
  generation: number;
  owner: string;
  kind: EngineResourceKind;
  bytes: number;
  state: GpuResourceState;
  recoverable: boolean;
}

export interface ResourceLifecycleSnapshot {
  capacity: number;
  byteBudget: number;
  contextGeneration: number;
  activeCount: number;
  lostCount: number;
  releasedCount: number;
  failedCount: number;
  totalBytes: number;
  contextLossCount: number;
  recoveredCount: number;
  leakDetected: boolean;
  items: TrackedEngineResource[];
}

const ALLOWED_GPU_TRANSITIONS: Readonly<Record<GpuResourceState, readonly GpuResourceState[]>> = {
  UNINITIALIZED: ['QUEUED', 'READY', 'FAILED', 'RELEASED'],
  QUEUED: ['READY', 'FAILED', 'RELEASE_QUEUED', 'LOST', 'RELEASED'],
  READY: ['LOST', 'RELEASE_QUEUED', 'RELEASED', 'FAILED'],
  LOST: ['QUEUED', 'READY', 'RELEASE_QUEUED', 'RELEASED', 'FAILED'],
  RELEASE_QUEUED: ['RELEASED'],
  RELEASED: ['QUEUED', 'READY'],
  FAILED: ['RELEASED', 'QUEUED', 'READY'],
};

export function canTransitionGpuState(from: GpuResourceState, to: GpuResourceState): boolean {
  return ALLOWED_GPU_TRANSITIONS[from]?.includes(to) ?? false;
}

export class ResourceLifecycleRegistry {
  readonly capacity: number;
  readonly byteBudget: number;
  private readonly resources = new Map<string, TrackedEngineResource>();
  private usedBytes = 0;
  private contextGeneration = 1;
  private contextLossCount = 0;
  private recoveredCount = 0;

  constructor(capacity = 256, byteBudget = 128 * 1024 * 1024) {
    this.capacity = Math.max(8, Math.floor(capacity));
    this.byteBudget = Math.max(1024, Math.floor(byteBudget));
  }

  get currentContextGeneration(): number {
    return this.contextGeneration;
  }

  acquire(
    id: string,
    owner: string,
    kind: EngineResourceKind,
    bytes: number,
    recoverable = true
  ): ResourceHandle | null {
    if (!id || !Number.isFinite(bytes) || bytes < 0 || !Number.isSafeInteger(Math.floor(bytes))) {
      return null;
    }
    const cleanBytes = Math.floor(bytes);
    const existing = this.resources.get(id);
    const prevBytes = existing && (existing.state === 'READY' || existing.state === 'QUEUED') ? existing.bytes : 0;
    if (this.usedBytes - prevBytes + cleanBytes > this.byteBudget) {
      return null;
    }

    if (!existing && this.resources.size >= this.capacity) {
      for (const [k, v] of this.resources.entries()) {
        if (v.state === 'RELEASED' || v.state === 'FAILED') {
          this.resources.delete(k);
          break;
        }
      }
      if (this.resources.size >= this.capacity) return null;
    }

    if (existing && !canTransitionGpuState(existing.state, 'READY') && existing.state !== 'READY') {
      return null;
    }

    const generation = (existing?.generation ?? 0) + 1;
    this.usedBytes = Math.max(0, this.usedBytes - prevBytes + cleanBytes);
    this.resources.set(id, {
      handle: id,
      generation,
      owner: owner.slice(0, 48),
      kind,
      bytes: cleanBytes,
      state: 'READY',
      recoverable,
    });
    return Object.freeze({ id, generation, kind });
  }

  transition(handle: ResourceHandle, nextState: GpuResourceState): boolean {
    const item = this.resources.get(handle.id);
    if (!item || item.generation !== handle.generation) return false;
    if (item.state === nextState) return nextState === 'RELEASED';
    if (!canTransitionGpuState(item.state, nextState)) return false;

    if (nextState === 'RELEASED' || nextState === 'FAILED') {
      if (item.state === 'READY' || item.state === 'QUEUED') {
        this.usedBytes = Math.max(0, this.usedBytes - item.bytes);
      }
      item.bytes = 0;
    }
    item.state = nextState;
    return true;
  }

  release(idOrHandle: string | ResourceHandle): boolean {
    const id = typeof idOrHandle === 'string' ? idOrHandle : idOrHandle.id;
    const item = this.resources.get(id);
    if (!item) return false;
    if (typeof idOrHandle !== 'string' && item.generation !== idOrHandle.generation) return false;
    if (item.state === 'RELEASED') return true;
    if (item.state === 'READY' || item.state === 'QUEUED') {
      this.usedBytes = Math.max(0, this.usedBytes - item.bytes);
    }
    item.state = 'RELEASED';
    item.bytes = 0;
    return true;
  }

  isValidHandle(handle: ResourceHandle | null | undefined): boolean {
    if (!handle) return false;
    const item = this.resources.get(handle.id);
    return Boolean(item && item.generation === handle.generation && item.state === 'READY');
  }

  simulateContextLoss(): number {
    let lost = 0;
    this.contextLossCount += 1;
    this.contextGeneration += 1;
    for (const v of this.resources.values()) {
      if (
        (v.state === 'READY' || v.state === 'QUEUED') &&
        (v.kind === 'gpu_buffer' || v.kind === 'gpu_texture' || v.kind === 'shader_program' || v.kind === 'render_target')
      ) {
        v.state = 'LOST';
        lost += 1;
      }
    }
    engineMessageBus.publish('render', `context_lost:${lost}_gpu_resources`, lost);
    return lost;
  }

  recoverLostResources(byteBudgetPerStep = Infinity): number {
    let recovered = 0;
    let spent = 0;
    for (const v of this.resources.values()) {
      if (v.state === 'LOST' && v.recoverable) {
        if (spent + v.bytes > byteBudgetPerStep && recovered > 0) break;
        v.state = 'READY';
        v.generation += 1;
        recovered += 1;
        spent += v.bytes;
        this.recoveredCount += 1;
      }
    }
    engineMessageBus.publish('render', `context_restored:${recovered}_gpu_resources`, recovered);
    return recovered;
  }

  getSnapshot(): ResourceLifecycleSnapshot {
    const items = Array.from(this.resources.values());
    let activeCount = 0;
    let lostCount = 0;
    let releasedCount = 0;
    let failedCount = 0;
    for (const i of items) {
      if (i.state === 'READY' || i.state === 'QUEUED') activeCount += 1;
      else if (i.state === 'LOST') lostCount += 1;
      else if (i.state === 'RELEASED') releasedCount += 1;
      else if (i.state === 'FAILED') failedCount += 1;
    }
    return {
      capacity: this.capacity,
      byteBudget: this.byteBudget,
      contextGeneration: this.contextGeneration,
      activeCount,
      lostCount,
      releasedCount,
      failedCount,
      totalBytes: this.usedBytes,
      contextLossCount: this.contextLossCount,
      recoveredCount: this.recoveredCount,
      leakDetected: lostCount > 0,
      items: items.slice(0, 24),
    };
  }
}

export const resourceRegistry = new ResourceLifecycleRegistry(256, 128 * 1024 * 1024);

// ---------------------------------------------------------------------------
// RUN79 Bounded Render Command Queue (Graphics-Thread Control Plane)
// ---------------------------------------------------------------------------

export type RenderCommandKind = 'CREATE' | 'UPDATE' | 'RELEASE' | 'RESTORE';

export interface RenderControlCommand {
  readonly kind: RenderCommandKind;
  readonly resourceId: string;
  readonly generation: number;
  readonly contextGeneration: number;
  readonly byteSize: number;
  readonly cancelled?: boolean;
}

export class BoundedRenderCommandQueue {
  readonly capacity: number;
  private readonly ring: Array<RenderControlCommand | null>;
  private head = 0;
  private tail = 0;
  private count = 0;
  private closed = false;
  private droppedOverflow = 0;
  private droppedStaleContext = 0;

  constructor(capacity = 64) {
    this.capacity = Math.max(4, Math.floor(capacity));
    this.ring = new Array<RenderControlCommand | null>(this.capacity).fill(null);
  }

  get size(): number {
    return this.count;
  }

  get isClosed(): boolean {
    return this.closed;
  }

  get overflowDrops(): number {
    return this.droppedOverflow;
  }

  get staleDrops(): number {
    return this.droppedStaleContext;
  }

  offer(cmd: RenderControlCommand): boolean {
    if (
      this.closed ||
      !cmd ||
      !cmd.resourceId ||
      !Number.isInteger(cmd.generation) ||
      cmd.generation < 1 ||
      !Number.isInteger(cmd.contextGeneration) ||
      cmd.contextGeneration < 1 ||
      !Number.isFinite(cmd.byteSize) ||
      cmd.byteSize < 0
    ) {
      return false;
    }
    if (this.count >= this.capacity) {
      this.droppedOverflow += 1;
      return false;
    }
    this.ring[this.tail] = Object.freeze({ ...cmd });
    this.tail = (this.tail + 1) % this.capacity;
    this.count += 1;
    return true;
  }

  drain(
    maxCommands: number,
    activeContextGeneration: number,
    handler: (cmd: RenderControlCommand) => void
  ): number {
    if (this.closed) return 0;
    const budget = Math.min(Math.max(0, Math.floor(maxCommands)), this.count);
    let executed = 0;
    for (let i = 0; i < budget; i += 1) {
      const cmd = this.ring[this.head];
      this.ring[this.head] = null;
      this.head = (this.head + 1) % this.capacity;
      this.count -= 1;
      if (!cmd || cmd.cancelled) continue;
      if (cmd.contextGeneration !== activeContextGeneration && cmd.kind !== 'RELEASE') {
        this.droppedStaleContext += 1;
        continue;
      }
      handler(cmd);
      executed += 1;
    }
    return executed;
  }

  closeAndClear(): void {
    this.closed = true;
    this.ring.fill(null);
    this.head = 0;
    this.tail = 0;
    this.count = 0;
  }
}

// ---------------------------------------------------------------------------
// Render Graph Pass Planner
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
