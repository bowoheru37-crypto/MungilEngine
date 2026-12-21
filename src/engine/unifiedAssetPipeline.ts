/**
 * Mungil Engine V7 — Unified Asset Compilation, Production Graph & Runtime Bundle Bridge
 *
 * Connects:
 *   Image-to-Asset Compiler (`mungilImageCompiler.ts`)
 *   + Shelf Texture Atlas (`spriteAtlas.ts`)
 *   + Executable Asset Graph (`gameProductionCompiler.ts`)
 *   + Canonical Contract (`canonicalContracts.ts`)
 *   + Universal Movement State Machine (`universalMovementSystem.ts`)
 *   + Tier-0..4 Lazy Asset Manager & Refcounts (`assetManager.ts`)
 *   + GPU Resource Lifecycle Registry (`runtime/lifecycle.ts`)
 *
 * Preserves single-source ownership: extends existing subsystems without duplicating caches or state.
 */

import {
  assetManager as defaultAssetManager,
  type MungilAssetManager,
} from './assetManager.ts';
import {
  buildUnifiedAssetContract,
  validateUnifiedAssetContract,
  type UnifiedAssetContract,
} from './canonicalContracts.ts';
import {
  validateExecutableAssetGraph,
  validateProductionAssetBinding,
  type ExecutableAssetGraph,
  type ProductionGraphNode,
} from './gameProductionCompiler.ts';
import type {
  MungilAnimationKeyframe,
  MungilCompiledImagePackage,
  MungilMovementAnimationClip,
} from './mungilImageCompiler.ts';
import type {
  ResourceHandle,
  ResourceLifecycleRegistry,
} from './runtime/lifecycle.ts';
import type { SpriteAtlasFrame } from './spriteAtlas.ts';
import type { Mpak7AssetKind } from './storage.ts';
import { UNIVERSAL_STATE_TABLE, type UniversalStateName } from './universalMovementSystem.ts';

export interface ProductionSliceReadiness {
  status: 'design_ready' | 'assets_pending' | 'slice_buildable' | 'blocked';
  requiredCount: number;
  validatedCount: number;
  pendingNodeIds: string[];
}

export interface RegisteredImageAssetBundle {
  readonly assetId: string;
  readonly assetKey: string;
  readonly pkg: MungilCompiledImagePackage;
  readonly contract: UnifiedAssetContract;
  readonly clipMap: ReadonlyMap<UniversalStateName, MungilMovementAnimationClip>;
  readonly atlasFrames: ReadonlyMap<string, SpriteAtlasFrame>;
  readonly resourceId: string | null;
  readonly resourceHandle: ResourceHandle | null;
  readonly boundGraphNodeId: string | null;
  readonly manager: MungilAssetManager;
  readonly resourceRegistry: ResourceLifecycleRegistry | null;
  released: boolean;
}

export interface RegisterCompiledImageOptions {
  assetManager?: MungilAssetManager;
  resourceRegistry?: ResourceLifecycleRegistry;
  graph?: ExecutableAssetGraph;
  graphNodeId?: string;
  materializeImmediately?: boolean;
  pinned?: boolean;
  keyPrefix?: string;
}

export interface ResolvedCompiledFramePose {
  state: UniversalStateName;
  clip: MungilMovementAnimationClip | null;
  keyframe: MungilAnimationKeyframe;
  sourceRect: Readonly<{ x: number; y: number; width: number; height: number }>;
  atlasFrame: SpriteAtlasFrame | null;
  sliceIndex: number;
}

function mapRoleToMpakKind(role: MungilCompiledImagePackage['role']): Mpak7AssetKind {
  return role === 'tile' || role === 'prop' || role === 'background' ? 'texture' : 'sprite';
}

function buildStableBundleKey(pkg: MungilCompiledImagePackage, prefix = 'compiled'): string {
  const safeId = pkg.assetId.replace(/[^A-Za-z0-9_.-]/g, '_');
  return `${prefix}/${pkg.role}/${safeId}`;
}

export function evaluateProductionGraphReadiness(
  graph: ExecutableAssetGraph,
  contractsByNodeOrAssetId: ReadonlyMap<string, UnifiedAssetContract> = new Map()
): ProductionSliceReadiness {
  const graphErrors = validateExecutableAssetGraph(graph);
  if (graphErrors.length > 0) {
    return {
      status: 'blocked',
      requiredCount: 0,
      validatedCount: 0,
      pendingNodeIds: [],
    };
  }

  const assetNodes = graph.nodes.filter((n) => n.kind === 'asset' && n.targetSlot !== undefined);
  if (assetNodes.length === 0) {
    return {
      status: 'design_ready',
      requiredCount: 0,
      validatedCount: 0,
      pendingNodeIds: [],
    };
  }

  const requiredNodes = assetNodes;

  const pendingNodeIds: string[] = [];
  let validatedCount = 0;

  for (const node of requiredNodes) {
    const supplied = contractsByNodeOrAssetId.get(node.id);
    const isValidated =
      node.status === 'validated' ||
      (supplied !== undefined && validateProductionAssetBinding(graph, supplied).ok);
    if (isValidated) {
      validatedCount += 1;
    } else {
      pendingNodeIds.push(node.id);
    }
  }

  return {
    status: pendingNodeIds.length === 0 ? 'slice_buildable' : 'assets_pending',
    requiredCount: requiredNodes.length,
    validatedCount,
    pendingNodeIds,
  };
}

/**
 * Registers a validated compiled image package into:
 * 1) `MungilAssetManager` lazy registry + refcount (zero upfront binary copy unless requested),
 * 2) optional `ResourceLifecycleRegistry` for VRAM/decoded-RGBA tracking,
 * 3) optional `ExecutableAssetGraph` node binding + status promotion (`planned` -> `validated`).
 */
export function registerCompiledImagePackage(
  pkg: MungilCompiledImagePackage,
  options: RegisterCompiledImageOptions = {}
): {
  ok: true;
  bundle: RegisteredImageAssetBundle;
  updatedGraph?: ExecutableAssetGraph;
  readiness?: ProductionSliceReadiness;
} | { ok: false; error: string } {
  if (!pkg || !pkg.ok) {
    return { ok: false, error: 'INVALID_COMPILED_IMAGE_PACKAGE' };
  }
  const contractCheck = validateUnifiedAssetContract(pkg.unifiedContract);
  if (!contractCheck.ok) {
    return { ok: false, error: contractCheck.reason };
  }

  let updatedGraph: ExecutableAssetGraph | undefined;
  let candidateNode: ProductionGraphNode | undefined;
  if (options.graph) {
    const graphErrors = validateExecutableAssetGraph(options.graph);
    if (graphErrors.length > 0) {
      return { ok: false, error: `INVALID_PRODUCTION_GRAPH:${graphErrors[0]}` };
    }
    candidateNode = options.graphNodeId
      ? options.graph.nodes.find((n) => n.id === options.graphNodeId && n.kind === 'asset')
      : options.graph.nodes.find(
          (n) =>
            n.kind === 'asset' &&
            n.targetSlot === pkg.recommendedSlot &&
            (!n.assetClass || n.assetClass === pkg.unifiedContract.assetClass)
        );
  }

  const manager = options.assetManager ?? defaultAssetManager;
  const assetKey = buildStableBundleKey(pkg, options.keyPrefix);
  const mpakKind = mapRoleToMpakKind(pkg.role);

  manager.registerLazyAsset({
    key: assetKey,
    kind: mpakKind,
    width: pkg.targetDimensions.width,
    height: pkg.targetDimensions.height,
    declaredSizeBytes: pkg.sourceAsset.bytes,
    pinned: options.pinned ?? false,
    syncLoad: () => pkg.sourceBytes,
  });
  manager.retainAsset(assetKey);

  if (options.materializeImmediately) {
    manager.getBinaryAsset(assetKey);
  }

  let resourceId: string | null = null;
  let resourceHandle: ResourceHandle | null = null;
  const registry = options.resourceRegistry ?? null;
  if (registry) {
    resourceId = `compiled_tex_${pkg.assetId}_${pkg.packageChecksum}`.slice(0, 80);
    const rawPixels = pkg.targetDimensions.width * pkg.targetDimensions.height * 4;
    const decodedBytes =
      Number.isFinite(rawPixels) && rawPixels > 0
        ? Math.max(256, Math.min(64 * 1024 * 1024, Math.floor(rawPixels)))
        : 256;
    resourceHandle = registry.acquire(resourceId, 'compiled_image', 'gpu_texture', decodedBytes, true);
  }

  const clipMap = new Map<UniversalStateName, MungilMovementAnimationClip>();
  for (const clip of pkg.movementAnimations) {
    clipMap.set(clip.state, clip);
  }

  const atlasFrames = new Map<string, SpriteAtlasFrame>();
  if (pkg.atlas) {
    for (const frame of pkg.atlas.frames) {
      atlasFrames.set(frame.id, frame);
    }
  }

  let boundGraphNodeId: string | null = null;
  let boundContract: UnifiedAssetContract | null = null;
  let readiness: ProductionSliceReadiness | undefined;

  if (options.graph) {
    if (candidateNode && candidateNode.targetSlot) {
      const candidateContract = buildUnifiedAssetContract({
        ...pkg.unifiedContract,
        assetId: candidateNode.id,
        slotId: candidateNode.targetSlot,
      });
      const validBinding = validateProductionAssetBinding(options.graph, candidateContract);
      if (validBinding.ok) {
        boundGraphNodeId = candidateNode.id;
        boundContract = candidateContract;
        const nextNodes = options.graph.nodes.map((node) =>
          node.id === candidateNode!.id ? { ...node, status: 'validated' as const } : node
        );
        updatedGraph = {
          ...options.graph,
          nodes: nextNodes,
        };
        readiness = evaluateProductionGraphReadiness(
          updatedGraph,
          new Map([[candidateNode.id, candidateContract]])
        );
      }
    }
    if (!updatedGraph) {
      updatedGraph = options.graph;
      readiness = evaluateProductionGraphReadiness(options.graph);
    }
  }

  const bundle: RegisteredImageAssetBundle = {
    assetId: pkg.assetId,
    assetKey,
    pkg,
    contract: boundContract ?? pkg.unifiedContract,
    clipMap,
    atlasFrames,
    resourceId,
    resourceHandle,
    boundGraphNodeId,
    manager,
    resourceRegistry: registry,
    released: false,
  };

  return {
    ok: true,
    bundle,
    ...(updatedGraph ? { updatedGraph } : {}),
    ...(readiness ? { readiness } : {}),
  };
}

/**
 * Releases runtime references and optional VRAM descriptor tracked for a registered image bundle.
 * Safe to invoke multiple times (idempotent).
 */
export function releaseRegisteredImageBundle(
  bundle: RegisteredImageAssetBundle,
  options: { unloadUnused?: boolean } = {}
): { released: boolean; remainingRefs: number } {
  if (bundle.released) {
    return { released: false, remainingRefs: 0 };
  }
  bundle.released = true;
  const remainingRefs = bundle.manager.releaseAsset(bundle.assetKey);
  if (bundle.resourceRegistry) {
    if (bundle.resourceHandle) {
      bundle.resourceRegistry.release(bundle.resourceHandle);
    } else if (bundle.resourceId) {
      bundle.resourceRegistry.release(bundle.resourceId);
    }
  }
  if (options.unloadUnused) {
    bundle.manager.unloadUnused();
  }
  return { released: true, remainingRefs };
}

/**
 * Resolves the active animation clip, keyframe kinematics, and source cropping rect
 * from either packed `SpriteAtlas` coordinates or the inferred `sliceGrid`.
 */
export function resolveCompiledBundleFrame(
  bundle: RegisteredImageAssetBundle,
  state: UniversalStateName,
  normalizedTime = 0
): ResolvedCompiledFramePose {
  const pkg = bundle.pkg;
  const fallbackState: UniversalStateName = bundle.clipMap.has(state)
    ? state
    : bundle.clipMap.has('idle')
      ? 'idle'
      : pkg.movementAnimations[0]?.state ?? state;
  const clip = bundle.clipMap.get(fallbackState) ?? null;

  const t = Number.isFinite(normalizedTime)
    ? Math.max(0, Math.min(1, normalizedTime))
    : 0;

  let keyframe: MungilAnimationKeyframe = {
    frameIndex: 0,
    sliceIndex: 0,
    normalizedTime: t,
    offsetX: 0,
    offsetY: 0,
    scaleX: 1,
    scaleY: 1,
    tiltDeg: 0,
    hitboxActive: false,
    invulnerable: false,
  };

  if (clip && clip.keyframes.length > 0) {
    const idx = Math.min(
      clip.keyframes.length - 1,
      Math.max(0, Math.floor(t * clip.keyframes.length))
    );
    keyframe = clip.keyframes[idx]!;
  } else if (Object.hasOwn(UNIVERSAL_STATE_TABLE, fallbackState)) {
    const cfg = UNIVERSAL_STATE_TABLE[fallbackState];
    keyframe = {
      ...keyframe,
      hitboxActive: Boolean(
        cfg.activeHitboxWindow && t >= cfg.activeHitboxWindow[0] && t <= cfg.activeHitboxWindow[1]
      ),
      invulnerable: Boolean(
        cfg.invulnerableWindow && t >= cfg.invulnerableWindow[0] && t <= cfg.invulnerableWindow[1]
      ),
    };
  }

  const frameKey = `${pkg.assetId}_${fallbackState}`.slice(0, 80).replace(/[^A-Za-z0-9_.-]/g, '_');
  const atlasFrame = bundle.atlasFrames.get(frameKey) ?? bundle.atlasFrames.get(pkg.assetId) ?? null;

  const rawTotal = pkg.sliceGrid.totalSlices;
  const totalSlices = Number.isFinite(rawTotal) && rawTotal >= 1 ? Math.floor(rawTotal) : 1;
  const rawCols = pkg.sliceGrid.columns;
  const safeCols = Number.isFinite(rawCols) && rawCols >= 1 ? Math.floor(rawCols) : 1;
  const rawFrameW = pkg.sliceGrid.frameWidth;
  const rawFrameH = pkg.sliceGrid.frameHeight;
  const frameWidth = Number.isFinite(rawFrameW) && rawFrameW > 0 ? Math.floor(rawFrameW) : 1;
  const frameHeight = Number.isFinite(rawFrameH) && rawFrameH > 0 ? Math.floor(rawFrameH) : 1;
  const rawIdx = Number.isFinite(keyframe.sliceIndex) ? Math.floor(keyframe.sliceIndex) : 0;
  const safeSlice = ((rawIdx % totalSlices) + totalSlices) % totalSlices;
  const col = safeSlice % safeCols;
  const row = Math.floor(safeSlice / safeCols);

  const sourceRect = {
    x: col * frameWidth,
    y: row * frameHeight,
    width: frameWidth,
    height: frameHeight,
  } as const;

  return {
    state: fallbackState,
    clip,
    keyframe,
    sourceRect,
    atlasFrame,
    sliceIndex: safeSlice,
  };
}

export interface PersistedAssetRegistrySummary {
  savedToRegistry: boolean;
  path: string;
  byteLength: number;
  checksum: string;
}

/**
 * Persists a registered compiled image bundle (e.g. PNG/SVG/sprite sheet)
 * into IndexedDB `AssetRegistry` with deterministic path normalization.
 */
export async function persistCompiledBundleToAssetRegistry(
  bundle: RegisteredImageAssetBundle,
  options: {
    pathPrefix?: string;
    saveFn?: (records: Array<{
      path: string;
      category: 'Image';
      mime: string;
      size: number;
      bytes: Uint8Array;
    }>) => Promise<{ saved: number; totalBytes: number }>;
  } = {}
): Promise<PersistedAssetRegistrySummary> {
  const sanitizedSegments = (options.pathPrefix ?? 'studio/compiled')
    .replace(/\\/g, '/')
    .replace(/\u0000/g, '')
    .split('/')
    .map((seg) => seg.trim().replace(/[^A-Za-z0-9_.-]/g, '_'))
    .filter((seg) => seg.length > 0 && seg !== '.' && seg !== '..');
  const safePrefix = sanitizedSegments.length > 0 ? sanitizedSegments.join('/') : 'studio/compiled';
  const ext =
    bundle.pkg.sourceFormat === 'png'
      ? 'png'
      : bundle.pkg.sourceFormat === 'webp'
        ? 'webp'
        : 'svg';
  const safeId = bundle.assetId.replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 80);
  const path = `${safePrefix}/${bundle.pkg.role}_${safeId}.${ext}`;
  const raw = bundle.pkg.sourceBytes;

  if (options.saveFn) {
    const res = await options.saveFn([
      {
        path,
        category: 'Image',
        mime: bundle.contract.mime,
        size: raw.byteLength,
        bytes: raw,
      },
    ]);
    return {
      savedToRegistry: res.saved > 0,
      path,
      byteLength: raw.byteLength,
      checksum: bundle.pkg.packageChecksum,
    };
  }

  const { isAssetRegistryAvailable, saveRegisteredAssets } = await import('./runtime/assetRegistry.ts');
  if (!isAssetRegistryAvailable()) {
    return {
      savedToRegistry: false,
      path,
      byteLength: raw.byteLength,
      checksum: bundle.pkg.packageChecksum,
    };
  }

  const res = await saveRegisteredAssets([
    {
      path,
      category: 'Image',
      mime: bundle.contract.mime,
      size: raw.byteLength,
      bytes: raw,
    },
  ]);

  return {
    savedToRegistry: res.saved > 0,
    path,
    byteLength: raw.byteLength,
    checksum: bundle.pkg.packageChecksum,
  };
}

