import { preflightGltf } from './gltfPreflight';
import { convertObjToGlb } from './objToGlb';
import { safeJsonStorageRead, safeJsonStorageWrite } from './runtime/core';
import {
  inspectAssetFile,
  inspectAssetBytes,
  localAssetVault,
  mpak7AssetCache,
  type InspectedAssetMeta,
} from './storage';

export type LiveGameplaySlotId =
  | '2d_hero'
  | '2d_enemy'
  | '2d_companion'
  | '2d_backdrop'
  | '3d_hero'
  | '3d_npc'
  | '3d_prop'
  | '3d_texture'
  | 'audio_bgm'
  | 'audio_sfx';

export interface LiveSlotDescriptor {
  id: LiveGameplaySlotId;
  label: string;
  category: '2d' | '3d' | 'audio';
  accepts: string;
  hint: string;
}

export const LIVE_GAMEPLAY_SLOTS: readonly LiveSlotDescriptor[] = [
  { id: '2d_hero', label: '2D Hero Sprite', category: '2d', accepts: 'PNG / SVG / WEBP', hint: 'Replaces player character in 2D Story & Arena' },
  { id: '2d_enemy', label: '2D Enemy Sprite', category: '2d', accepts: 'PNG / SVG / WEBP', hint: 'Replaces enemies in 2D Story & Arena' },
  { id: '2d_companion', label: '2D Companion Sprite', category: '2d', accepts: 'PNG / SVG / WEBP', hint: 'Replaces AI Companion Qolbu in Co-Play' },
  { id: '2d_backdrop', label: '2D Arena Backdrop', category: '2d', accepts: 'PNG / SVG / WEBP', hint: 'Replaces floor/arena background layer in 2D' },
  { id: '3d_hero', label: '3D Hero Model', category: '3d', accepts: 'GLB / GLTF 2.0', hint: 'Replaces player 3D rig in Sandbox & 3D Sanctum' },
  { id: '3d_npc', label: '3D NPC / Boss Model', category: '3d', accepts: 'GLB / GLTF 2.0', hint: 'Replaces Villager Kael (Sandbox) & Keeper (3D Arena)' },
  { id: '3d_prop', label: '3D World Prop', category: '3d', accepts: 'GLB / GLTF 2.0', hint: 'Spawns standardized 3D landmark/prop near plaza' },
  { id: '3d_texture', label: '3D Surface Texture', category: '3d', accepts: 'PNG / SVG / WEBP', hint: 'Applies repeating terrain/plaza surface texture' },
  { id: 'audio_bgm', label: 'Music Track (BGM)', category: 'audio', accepts: 'OGG / WEBM / WAV / MP3', hint: 'Replaces looping BGM across 2D, 3D & Sandbox' },
  { id: 'audio_sfx', label: 'Action SFX', category: 'audio', accepts: 'OGG / WEBM / WAV / MP3', hint: 'Plays on attack, harvest, & interaction events' },
];

export interface LiveSlotBinding {
  slotId: LiveGameplaySlotId;
  assetId: string;
  path: string;
  mime: string;
  bytes: number;
  checksum: string;
  width?: number;
  height?: number;
  triangleCount?: number;
  assignedAt: string;
}

const SLOT_STORAGE_KEY = 'mungil_live_asset_slots_v1';

export function isAssetCompatibleWithSlot(
  asset: Pick<InspectedAssetMeta, 'kind' | 'mime'>,
  slotId: LiveGameplaySlotId
): boolean {
  if (slotId === '2d_hero' || slotId === '2d_enemy' || slotId === '2d_companion' || slotId === '2d_backdrop') {
    return asset.kind === 'image';
  }
  if (slotId === '3d_hero' || slotId === '3d_npc' || slotId === '3d_prop') {
    return asset.kind === 'model';
  }
  if (slotId === '3d_texture') {
    return asset.kind === 'image' || asset.kind === 'texture';
  }
  if (slotId === 'audio_bgm' || slotId === 'audio_sfx') {
    return asset.kind === 'audio';
  }
  return false;
}

export function suggestGameplaySlot(
  asset: Pick<InspectedAssetMeta, 'id' | 'kind' | 'mime'>
): LiveGameplaySlotId | null {
  const name = asset.id.toLowerCase();
  if (asset.kind === 'audio') {
    if (/(sfx|hit|slash|click|ui|jump|coin|beep|pickup|swing|fx)/i.test(name)) {
      return 'audio_sfx';
    }
    return 'audio_bgm';
  }
  if (asset.kind === 'model') {
    if (/(npc|kael|keeper|boss|villager|guard|enemy)/i.test(name)) return '3d_npc';
    if (/(prop|rock|tree|crate|chest|table|house|pillar|barrel|lamp|statue)/i.test(name)) return '3d_prop';
    return '3d_hero';
  }
  if (asset.kind === 'texture') {
    return '3d_texture';
  }
  if (asset.kind === 'image') {
    if (/(backdrop|background|\bbg\b|sky|arena_bg|scene_bg)/i.test(name)) return '2d_backdrop';
    if (/(tex|tile|floor|terrain|grass|stone|brick|sand|uv)/i.test(name)) return '3d_texture';
    if (/(enemy|boss|monster|slime|sentinel|goblin)/i.test(name)) return '2d_enemy';
    if (/(companion|ally|pet|qolbu|fairy|helper)/i.test(name)) return '2d_companion';
    return '2d_hero';
  }
  return null;
}

class LiveAssetBridge {
  private bindings: Partial<Record<LiveGameplaySlotId, LiveSlotBinding>> = {};
  private readonly listeners = new Set<() => void>();
  private readonly bytesCache = new Map<string, Uint8Array>();
  private readonly image2dCache = new Map<string, HTMLImageElement>();
  private readonly loadingImages = new Set<string>();
  private hydrated = false;

  constructor() {
    this.loadBindingsFromStorage();
  }

  private loadBindingsFromStorage(): void {
    const saved = safeJsonStorageRead<Partial<Record<LiveGameplaySlotId, LiveSlotBinding>>>(SLOT_STORAGE_KEY);
    if (saved && typeof saved === 'object') {
      this.bindings = { ...saved };
    }
  }

  private persistBindings(): void {
    safeJsonStorageWrite(SLOT_STORAGE_KEY, this.bindings);
  }

  private notify(): void {
    for (const cb of this.listeners) {
      try {
        cb();
      } catch {
        // isolate subscriber errors
      }
    }
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    if (!this.hydrated) {
      this.hydrated = true;
      void this.hydrateBoundImages();
    }
    return () => {
      this.listeners.delete(cb);
    };
  }

  private async hydrateBoundImages(): Promise<void> {
    const slots: Array<'2d_hero' | '2d_enemy' | '2d_companion' | '2d_backdrop'> = [
      '2d_hero',
      '2d_enemy',
      '2d_companion',
      '2d_backdrop',
    ];
    for (const s of slots) {
      const b = this.bindings[s];
      if (b) {
        await this.ensureImageLoaded(b.assetId, b.mime);
      }
    }
  }

  getBindings(): Partial<Record<LiveGameplaySlotId, LiveSlotBinding>> {
    return { ...this.bindings };
  }

  getBinding(slotId: LiveGameplaySlotId): LiveSlotBinding | null {
    return this.bindings[slotId] ?? null;
  }

  private async ensureBytes(assetId: string): Promise<{ bytes: Uint8Array; meta?: InspectedAssetMeta } | null> {
    const cached = this.bytesCache.get(assetId);
    if (cached) return { bytes: cached };
    const entry = await localAssetVault.getEntry(assetId);
    if (!entry || !(entry.bytesData instanceof Uint8Array)) return null;
    this.bytesCache.set(assetId, entry.bytesData);
    return { bytes: entry.bytesData, meta: entry };
  }

  private async ensureImageLoaded(assetId: string, mime: string): Promise<HTMLImageElement | null> {
    const existing = this.image2dCache.get(assetId);
    if (existing && existing.complete && existing.naturalWidth > 0) return existing;
    if (typeof document === 'undefined' || typeof URL === 'undefined') return null;
    if (this.loadingImages.has(assetId)) return null;
    this.loadingImages.add(assetId);

    try {
      const loaded = await this.ensureBytes(assetId);
      if (!loaded) return null;
      const blob = new Blob([new Uint8Array(loaded.bytes)], { type: mime || 'image/png' });
      const url = URL.createObjectURL(blob);
      const img = await new Promise<HTMLImageElement | null>((resolve) => {
        const el = new Image();
        el.onload = () => {
          URL.revokeObjectURL(url);
          resolve(el);
        };
        el.onerror = () => {
          URL.revokeObjectURL(url);
          resolve(null);
        };
        el.src = url;
      });
      if (img) {
        this.image2dCache.set(assetId, img);
        this.notify();
        return img;
      }
      return null;
    } finally {
      this.loadingImages.delete(assetId);
    }
  }

  /**
   * Synchronous image getter for 60fps Canvas2D gameplay loops. Lazily triggers hydration if uncached.
   */
  getLive2DImage(slotId: '2d_hero' | '2d_enemy' | '2d_companion' | '2d_backdrop'): HTMLImageElement | null {
    const binding = this.bindings[slotId];
    if (!binding) return null;
    const cached = this.image2dCache.get(binding.assetId);
    if (cached && cached.complete && cached.naturalWidth > 0) {
      return cached;
    }
    void this.ensureImageLoaded(binding.assetId, binding.mime);
    return null;
  }

  async getSlotBytes(
    slotId: LiveGameplaySlotId
  ): Promise<{ binding: LiveSlotBinding; bytes: Uint8Array } | null> {
    const binding = this.bindings[slotId];
    if (!binding) return null;
    const data = await this.ensureBytes(binding.assetId);
    if (!data) return null;
    return { binding, bytes: data.bytes };
  }

  async importAndBindFile(
    file: File,
    targetSlot: LiveGameplaySlotId | 'auto' | 'none' = 'auto'
  ): Promise<
    | {
        ok: true;
        asset: InspectedAssetMeta;
        bytes: Uint8Array;
        slotApplied: LiveGameplaySlotId | null;
        triangleCount?: number;
      }
    | { ok: false; error: string }
  > {
    const inspected = await inspectAssetFile(file);
    if (!inspected.ok) return inspected;

    let triangleCount: number | undefined;
    let assetMeta = inspected.asset;
    let runtimeBytes = inspected.bytes;
    if (inspected.asset.kind === 'model') {
      if (inspected.asset.mime === 'model/obj') {
        try {
          runtimeBytes = convertObjToGlb(inspected.bytes, file.name);
          const normalized = inspectAssetBytes(runtimeBytes, `${inspected.asset.id}.glb`);
          if (!normalized.ok) return { ok: false, error: normalized.error };
          assetMeta = normalized.asset;
        } catch (error) {
          return { ok: false, error: error instanceof Error ? error.message : 'OBJ_CONVERSION_FAILED' };
        }
      }
      const preflight = preflightGltf(runtimeBytes);
      if (!preflight.ok) {
        const issue = preflight.issues[0];
        return { ok: false, error: issue ? `${issue.code}: ${issue.message}` : 'INVALID_GLTF_MODEL' };
      }
      triangleCount = preflight.stats.estimatedTriangles;
    }

    this.bytesCache.set(assetMeta.id, runtimeBytes);
    await localAssetVault.put(assetMeta, runtimeBytes, false);

    // Mirror into MPAK7 cache so mobile pool stats stay accurate
    if (inspected.asset.kind === 'image' || inspected.asset.kind === 'texture') {
      mpak7AssetCache.put(
        `vault/${inspected.asset.id}`,
        assetMeta.kind === 'texture' ? 'texture' : 'sprite',
        runtimeBytes.subarray(0, Math.min(runtimeBytes.byteLength, 32768)),
        {
          width: assetMeta.width ?? 128,
          height: assetMeta.height ?? 128,
          declaredSizeBytes: assetMeta.bytes,
        }
      );
    } else if (assetMeta.kind === 'audio') {
      mpak7AssetCache.put(
        `vault/${inspected.asset.id}`,
        'audio_pcm',
        inspected.bytes.subarray(0, Math.min(inspected.bytes.byteLength, 32768)),
        { declaredSizeBytes: inspected.asset.bytes }
      );
    }

    let resolvedSlot: LiveGameplaySlotId | null = null;
    if (targetSlot === 'auto') {
      resolvedSlot = suggestGameplaySlot(inspected.asset);
    } else if (targetSlot !== 'none') {
      if (!isAssetCompatibleWithSlot(inspected.asset, targetSlot)) {
        return { ok: false, error: `INCOMPATIBLE_SLOT_${targetSlot.toUpperCase()}` };
      }
      resolvedSlot = targetSlot;
    }

    if (resolvedSlot) {
      this.bindings[resolvedSlot] = {
        slotId: resolvedSlot,
        assetId: inspected.asset.id,
        path: inspected.asset.path,
        mime: inspected.asset.mime,
        bytes: inspected.asset.bytes,
        checksum: inspected.asset.checksum,
        width: inspected.asset.width,
        height: inspected.asset.height,
        ...(typeof triangleCount === 'number' ? { triangleCount } : {}),
        assignedAt: new Date().toISOString(),
      };
      this.persistBindings();
      if (resolvedSlot.startsWith('2d_')) {
        await this.ensureImageLoaded(inspected.asset.id, inspected.asset.mime);
      }
      this.notify();
    }

    return {
      ok: true,
      asset: assetMeta,
      bytes: runtimeBytes,
      slotApplied: resolvedSlot,
      triangleCount,
    };
  }

  async assignVaultAssetToSlot(
    assetId: string,
    slotId: LiveGameplaySlotId
  ): Promise<{ ok: boolean; error?: string }> {
    const entry = await localAssetVault.getEntry(assetId);
    if (!entry) return { ok: false, error: 'ASSET_NOT_FOUND_IN_VAULT' };
    if (!isAssetCompatibleWithSlot(entry, slotId)) {
      return { ok: false, error: `INCOMPATIBLE_ASSET_FOR_${slotId.toUpperCase()}` };
    }
    this.bytesCache.set(entry.id, entry.bytesData);

    let triangleCount: number | undefined;
    if (entry.kind === 'model') {
      const preflight = preflightGltf(entry.bytesData);
      if (!preflight.ok) {
        return { ok: false, error: preflight.issues[0]?.code || 'INVALID_GLTF_MODEL' };
      }
      triangleCount = preflight.stats.estimatedTriangles;
    }

    this.bindings[slotId] = {
      slotId,
      assetId: entry.id,
      path: entry.path,
      mime: entry.mime,
      bytes: entry.bytes,
      checksum: entry.checksum,
      width: entry.width,
      height: entry.height,
      ...(typeof triangleCount === 'number' ? { triangleCount } : {}),
      assignedAt: new Date().toISOString(),
    };
    this.persistBindings();
    if (slotId.startsWith('2d_')) {
      await this.ensureImageLoaded(entry.id, entry.mime);
    }
    this.notify();
    return { ok: true };
  }

  clearSlot(slotId: LiveGameplaySlotId): void {
    if (!this.bindings[slotId]) return;
    delete this.bindings[slotId];
    this.persistBindings();
    this.notify();
  }

  async deleteAsset(assetId: string): Promise<boolean> {
    let changed = false;
    for (const slotKey of Object.keys(this.bindings) as LiveGameplaySlotId[]) {
      if (this.bindings[slotKey]?.assetId === assetId) {
        delete this.bindings[slotKey];
        changed = true;
      }
    }
    this.bytesCache.delete(assetId);
    this.image2dCache.delete(assetId);
    mpak7AssetCache.delete(`vault/${assetId}`);
    const deleted = await localAssetVault.delete(assetId);
    if (changed) {
      this.persistBindings();
      this.notify();
    }
    return deleted;
  }

  async createPreviewBlobUrl(assetId: string, mime: string): Promise<string | null> {
    if (typeof URL === 'undefined') return null;
    const loaded = await this.ensureBytes(assetId);
    if (!loaded) return null;
    return URL.createObjectURL(new Blob([new Uint8Array(loaded.bytes)], { type: mime }));
  }
}

export const liveAssetBridge = new LiveAssetBridge();
