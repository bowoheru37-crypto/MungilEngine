import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Image as ImageIcon,
  Layers,
  LoaderCircle,
  Music,
  Play,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Square,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  buildMidiPlaybackPlan,
  createMungilAudioBus,
  formatAudioBadgeLabel,
  isMidiMime,
  type MungilAudioBus,
} from '../engine/audio';
import { ART_STYLES, getStyleSpec } from '../engine/artStyles';
import { encodeRgbaToPngBytes } from '../engine/browserMediaDecoder';
import {
  LIVE_GAMEPLAY_SLOTS,
  liveAssetBridge,
  optimizeImageFileForSlot,
  SUPPORTED_GAME_AUDIO_ACCEPT,
  SUPPORTED_GAME_IMAGE_ACCEPT,
  type LiveGameplaySlotId,
  type LiveSlotBinding,
} from '../engine/liveAssetBridge';
import { synthesizeOfflineMusicWav } from '../engine/offlineMusicSynth';
import { nextForgeSalt } from '../engine/imageForge';
import { base64ToUint8 } from '../engine/runtime/core';
import { formatBytes } from '../engine/runtime/domUtils';
import {
  buildStarterAssetSpecs,
  generateProceduralSceneAsset,
  generateProceduralSpriteAsset,
  generateProceduralTextureAsset,
  isPixelArtStyleId,
  type ImageAssetKind,
} from '../engine/studioImagePipeline';
import type { ArtStyleId } from '../engine/types';

export interface GeneratedAssetsInspectorProps {
  conceptPrompt: string;
  activeStyleId: ArtStyleId;
  dimension: '2D' | '2.5D' | '3D';
  seed: number;
  autoGenerateSignal?: number;
  onAssetApplied?: (slotId: LiveGameplaySlotId) => void;
  onOpenSlotInStudio?: (slotId: LiveGameplaySlotId, kind: ImageAssetKind) => void;
  onSelectStyle?: (styleId: ArtStyleId) => void;
  compact?: boolean;
}

const INSPECTOR_SLOT_ORDER: readonly LiveGameplaySlotId[] = [
  '2d_backdrop',
  '3d_texture',
  '2d_hero',
  '2d_enemy',
  '2d_companion',
  'ui_hud',
  'vfx_effect',
  'audio_bgm',
  'audio_sfx',
  '3d_hero',
  '3d_npc',
  '3d_prop',
  '3d_environment',
];

function acceptForSlot(slotId: LiveGameplaySlotId): string {
  if (slotId === 'audio_bgm' || slotId === 'audio_sfx') {
    return SUPPORTED_GAME_AUDIO_ACCEPT;
  }
  if (slotId === '3d_hero' || slotId === '3d_npc' || slotId === '3d_prop' || slotId === '3d_environment') {
    return '.glb,.gltf,.obj,model/gltf-binary,model/gltf+json,model/obj';
  }
  if (slotId === 'ui_hud' || slotId === 'vfx_effect') {
    return `${SUPPORTED_GAME_IMAGE_ACCEPT},application/json,.json`;
  }
  return SUPPORTED_GAME_IMAGE_ACCEPT;
}

function isSceneSlot(slotId: LiveGameplaySlotId): boolean {
  return slotId === '2d_backdrop' || slotId === '3d_texture' || slotId === '3d_environment';
}

function isAudioSlot(slotId: LiveGameplaySlotId): boolean {
  return slotId === 'audio_bgm' || slotId === 'audio_sfx';
}

function isModel3DSlot(slotId: LiveGameplaySlotId): boolean {
  return slotId === '3d_hero' || slotId === '3d_npc' || slotId === '3d_prop' || slotId === '3d_environment';
}

function isImageMime(mime: string | undefined): boolean {
  return Boolean(mime && mime.startsWith('image/'));
}

export const GeneratedAssetsInspector: React.FC<GeneratedAssetsInspectorProps> = ({
  conceptPrompt,
  activeStyleId,
  dimension,
  seed,
  autoGenerateSignal = 0,
  onAssetApplied,
  onOpenSlotInStudio,
  onSelectStyle,
  compact = false,
}) => {
  const [bindings, setBindings] = useState<Partial<Record<LiveGameplaySlotId, LiveSlotBinding>>>(() =>
    liveAssetBridge.getBindings(),
  );
  const [previewUrls, setPreviewUrls] = useState<Partial<Record<LiveGameplaySlotId, string>>>({});
  const [hydratedHudAccent, setHydratedHudAccent] = useState<string | null>(() => liveAssetBridge.getLiveHudAccent());
  const [hydratedVfxConfig, setHydratedVfxConfig] = useState<{ primaryHex: string; secondaryHex: string; maxParticles: number } | null>(
    () => liveAssetBridge.getLiveVfxConfig(),
  );
  const [busySlot, setBusySlot] = useState<LiveGameplaySlotId | 'all' | null>(null);
  const [playingAudioSlot, setPlayingAudioSlot] = useState<LiveGameplaySlotId | null>(null);
  const [midiMetaBySlot, setMidiMetaBySlot] = useState<Partial<Record<LiveGameplaySlotId, { bpm: number; noteCount: number; durationSec: number }>>>({});
  const [statusMsg, setStatusMsg] = useState<{ tone: 'ok' | 'err' | 'info'; text: string } | null>(null);
  const fileInputsRef = useRef<Partial<Record<LiveGameplaySlotId, HTMLInputElement | null>>>({});
  const previewBusRef = useRef<MungilAudioBus | null>(null);
  const previewStopTimerRef = useRef<number>(0);
  const urlCacheRef = useRef<Map<string, string>>(new Map());
  const revokeTimersRef = useRef<Set<number>>(new Set());
  const lastAutoSignalRef = useRef<number>(autoGenerateSignal);

  const starterSpecs = useMemo(
    () => buildStarterAssetSpecs(conceptPrompt, dimension),
    [conceptPrompt, dimension],
  );
  const specMap = useMemo(() => {
    const map = new Map(starterSpecs.map((s) => [s.slotId, s]));
    return map;
  }, [starterSpecs]);

  const slotDescriptors = useMemo(() => {
    const map = new Map(LIVE_GAMEPLAY_SLOTS.map((d) => [d.id, d]));
    return INSPECTOR_SLOT_ORDER.map((id) => map.get(id)).filter((d): d is NonNullable<typeof d> => Boolean(d));
  }, []);

  useEffect(() => {
    const sync = () => setBindings(liveAssetBridge.getBindings());
    sync();
    return liveAssetBridge.subscribe(sync);
  }, []);

  // Refresh preview Blob URLs cleanly whenever bindings change, deferring stale revocations until after commit.
  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const next: Partial<Record<LiveGameplaySlotId, string>> = {};
      const activeKeys = new Set<string>();

      for (const slotId of INSPECTOR_SLOT_ORDER) {
        const b = bindings[slotId];
        if (!b) continue;
        if (!isImageMime(b.mime) && !isAudioSlot(slotId)) continue;
        const cacheKey = `${b.assetId}:${b.mime}`;
        activeKeys.add(cacheKey);
        const existing = urlCacheRef.current.get(cacheKey);
        if (existing) {
          next[slotId] = existing;
          continue;
        }
        const url = await liveAssetBridge.createPreviewBlobUrl(b.assetId, b.mime);
        if (cancelled) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        if (url) {
          urlCacheRef.current.set(cacheKey, url);
          next[slotId] = url;
        }
      }

      // Hydrate HUD/VFX visual swatch metadata even after a cold page reload.
      let nextHud = liveAssetBridge.getLiveHudAccent();
      if (!nextHud && bindings.ui_hud?.mime === 'application/json') {
        const slotData = await liveAssetBridge.getSlotBytes('ui_hud');
        if (slotData?.bytes && !cancelled) {
          try {
            const parsed = JSON.parse(new TextDecoder().decode(slotData.bytes)) as { accentHex?: unknown };
            if (typeof parsed.accentHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.accentHex)) {
              nextHud = parsed.accentHex.toLowerCase();
            }
          } catch {
            // Keep null fallback.
          }
        }
      }
      let nextVfx = liveAssetBridge.getLiveVfxConfig();
      if (!nextVfx && bindings.vfx_effect?.mime === 'application/json') {
        const slotData = await liveAssetBridge.getSlotBytes('vfx_effect');
        if (slotData?.bytes && !cancelled) {
          try {
            const parsed = JSON.parse(new TextDecoder().decode(slotData.bytes)) as {
              primaryHex?: unknown;
              secondaryHex?: unknown;
              maxParticles?: unknown;
            };
            const primaryHex = typeof parsed.primaryHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.primaryHex)
              ? parsed.primaryHex.toLowerCase()
              : '#f59e0b';
            const secondaryHex = typeof parsed.secondaryHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(parsed.secondaryHex)
              ? parsed.secondaryHex.toLowerCase()
              : '#22d3ee';
            const maxParticles = typeof parsed.maxParticles === 'number' && Number.isFinite(parsed.maxParticles)
              ? Math.max(8, Math.min(64, Math.floor(parsed.maxParticles)))
              : 24;
            nextVfx = { primaryHex, secondaryHex, maxParticles };
          } catch {
            // Keep null fallback.
          }
        }
      }

      const nextMidiMeta: Partial<Record<LiveGameplaySlotId, { bpm: number; noteCount: number; durationSec: number }>> = {};
      for (const slotId of ['audio_bgm', 'audio_sfx'] as const) {
        const b = bindings[slotId];
        if (!b || !isMidiMime(b.mime)) continue;
        const slotData = await liveAssetBridge.getSlotBytes(slotId);
        if (slotData?.bytes && !cancelled) {
          const plan = buildMidiPlaybackPlan(slotData.bytes, slotId === 'audio_sfx' ? 32 : 512);
          if (plan.noteCount > 0) {
            nextMidiMeta[slotId] = {
              bpm: plan.bpm,
              noteCount: plan.noteCount,
              durationSec: plan.totalDurationSec,
            };
          }
        }
      }

      if (cancelled) return;
      setPreviewUrls(next);
      setMidiMetaBySlot(nextMidiMeta);
      setHydratedHudAccent(nextHud);
      setHydratedVfxConfig(nextVfx);

      // Schedule delayed revocation for stale URLs so React finishes swapping <img>/<audio> src first.
      for (const [key, url] of urlCacheRef.current.entries()) {
        if (!activeKeys.has(key)) {
          urlCacheRef.current.delete(key);
          const timer = window.setTimeout(() => {
            revokeTimersRef.current.delete(timer);
            URL.revokeObjectURL(url);
          }, 1500);
          revokeTimersRef.current.add(timer);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [bindings]);

  useEffect(() => {
    return () => {
      if (previewStopTimerRef.current) {
        window.clearTimeout(previewStopTimerRef.current);
        previewStopTimerRef.current = 0;
      }
      previewBusRef.current?.dispose();
      previewBusRef.current = null;
      for (const timer of revokeTimersRef.current) {
        window.clearTimeout(timer);
      }
      revokeTimersRef.current.clear();
      for (const url of urlCacheRef.current.values()) {
        URL.revokeObjectURL(url);
      }
      urlCacheRef.current.clear();
    };
  }, []);

  const stopAudioPreview = () => {
    if (previewStopTimerRef.current) {
      window.clearTimeout(previewStopTimerRef.current);
      previewStopTimerRef.current = 0;
    }
    if (previewBusRef.current) {
      previewBusRef.current.dispose();
      previewBusRef.current = null;
    }
    setPlayingAudioSlot(null);
  };

  const handleToggleAudioPreview = async (slotId: 'audio_bgm' | 'audio_sfx') => {
    if (playingAudioSlot === slotId) {
      stopAudioPreview();
      return;
    }
    stopAudioPreview();
    const slotData = await liveAssetBridge.getSlotBytes(slotId);
    if (!slotData) return;
    const bus = createMungilAudioBus();
    previewBusRef.current = bus;
    bus.unlock();
    if (slotId === 'audio_sfx') {
      const loaded = await bus.setCustomSfxFromBytes(slotData.bytes, slotData.binding.mime);
      if (!loaded.ok) {
        stopAudioPreview();
        setStatusMsg({ tone: 'err', text: `Audio preview failed (${loaded.reason ?? 'unsupported'}).` });
        return;
      }
      setPlayingAudioSlot(slotId);
      bus.playCustomSfx();
      const durMs = Math.min(3000, Math.max(450, Math.round((loaded.durationSec ?? 0.8) * 1000) + 150));
      previewStopTimerRef.current = window.setTimeout(() => stopAudioPreview(), durMs);
      return;
    }
    const loaded = await bus.setCustomBgmFromBytes(slotData.bytes, slotData.binding.mime);
    if (!loaded.ok) {
      stopAudioPreview();
      setStatusMsg({ tone: 'err', text: `Audio preview failed (${loaded.reason ?? 'unsupported'}).` });
      return;
    }
    setPlayingAudioSlot(slotId);
  };

  const regenerateSingleSlot = async (
    slotId: LiveGameplaySlotId,
    opts?: { silent?: boolean; saltOverride?: number },
  ): Promise<boolean> => {
    const spec = specMap.get(slotId);
    const slotPrompt = spec?.prompt || conceptPrompt.trim() || 'Lantern guardian game world';
    const nextSalt = opts?.saltOverride ?? nextForgeSalt();
    const styleSpec = getStyleSpec(activeStyleId);

    try {
      if (slotId === '2d_backdrop') {
        const scene = generateProceduralSceneAsset({
          prompt: slotPrompt,
          styleId: activeStyleId,
          seed,
          salt: nextSalt,
          aspectRatio: '16:9',
          width: isPixelArtStyleId(activeStyleId) ? 320 : 512,
          height: isPixelArtStyleId(activeStyleId) ? 180 : 288,
        });
        const pngBytes = encodeRgbaToPngBytes(scene.width, scene.height, scene.rgba);
        const res = await liveAssetBridge.importBytesAndBind({
          bytes: pngBytes,
          fileName: `${slotId}_${scene.id}.png`,
          targetSlot: slotId,
        });
        if (!res.ok) throw new Error(res.error);
        onAssetApplied?.(slotId);
        if (!opts?.silent) {
          setStatusMsg({
            tone: 'ok',
            text: `Regenerated Scene Backdrop (${scene.width}x${scene.height}, ${styleSpec.label}).`,
          });
        }
        return true;
      }

      if (slotId === '3d_texture') {
        const tex = generateProceduralTextureAsset({
          prompt: slotPrompt,
          styleId: activeStyleId,
          seed,
          salt: nextSalt,
          size: isPixelArtStyleId(activeStyleId) ? 64 : 128,
        });
        const pngBytes = encodeRgbaToPngBytes(tex.width, tex.height, tex.rgba);
        const res = await liveAssetBridge.importBytesAndBind({
          bytes: pngBytes,
          fileName: `${slotId}_${tex.id}.png`,
          targetSlot: slotId,
        });
        if (!res.ok) throw new Error(res.error);
        onAssetApplied?.(slotId);
        if (!opts?.silent) {
          setStatusMsg({
            tone: 'ok',
            text: `Regenerated Ground Surface Texture (${tex.width}x${tex.height}, ${tex.profile}).`,
          });
        }
        return true;
      }

      if (slotId === '2d_hero' || slotId === '2d_enemy' || slotId === '2d_companion') {
        const sprite = generateProceduralSpriteAsset({
          prompt: slotPrompt,
          styleId: activeStyleId,
          seed,
          salt: nextSalt,
          size: isPixelArtStyleId(activeStyleId) ? 64 : 256,
          transparentBackground: true,
        });
        const pngBytes = encodeRgbaToPngBytes(sprite.width, sprite.height, sprite.rgba);
        const res = await liveAssetBridge.importBytesAndBind({
          bytes: pngBytes,
          fileName: `${slotId}_${sprite.id}.png`,
          targetSlot: slotId,
        });
        if (!res.ok) throw new Error(res.error);
        onAssetApplied?.(slotId);
        if (!opts?.silent) {
          setStatusMsg({
            tone: 'ok',
            text: `Regenerated ${slotId.replace('2d_', '')} sprite (${sprite.width}x${sprite.height}, ${sprite.renderingMode}).`,
          });
        }
        return true;
      }

      if (slotId === 'ui_hud') {
        const accentHex = styleSpec.palette[5] || styleSpec.palette[4] || '#f59e0b';
        const jsonBytes = new TextEncoder().encode(
          JSON.stringify({ accentHex, styleId: activeStyleId, label: styleSpec.label }),
        );
        const res = await liveAssetBridge.importBytesAndBind({
          bytes: jsonBytes,
          fileName: `hud_theme_${nextSalt}.json`,
          targetSlot: 'ui_hud',
        });
        if (!res.ok) throw new Error(res.error);
        onAssetApplied?.(slotId);
        if (!opts?.silent) {
          setStatusMsg({ tone: 'ok', text: `Regenerated HUD Theme (${accentHex}).` });
        }
        return true;
      }

      if (slotId === 'vfx_effect') {
        const primaryHex = styleSpec.palette[5] || '#f59e0b';
        const secondaryHex = styleSpec.palette[4] || '#22d3ee';
        const maxParticles = isPixelArtStyleId(activeStyleId) ? 20 : 32;
        const jsonBytes = new TextEncoder().encode(
          JSON.stringify({ primaryHex, secondaryHex, maxParticles, styleId: activeStyleId }),
        );
        const res = await liveAssetBridge.importBytesAndBind({
          bytes: jsonBytes,
          fileName: `vfx_spec_${nextSalt}.json`,
          targetSlot: 'vfx_effect',
        });
        if (!res.ok) throw new Error(res.error);
        onAssetApplied?.(slotId);
        if (!opts?.silent) {
          setStatusMsg({ tone: 'ok', text: `Regenerated VFX Particle Spec (${maxParticles} particles).` });
        }
        return true;
      }

      if (isAudioSlot(slotId)) {
        const audioSalt = ((Date.now() & 0xfffffff) ^ Math.imul(slotPrompt.length + 1, 2654435761)) >>> 0;
        const offline = synthesizeOfflineMusicWav({
          prompt: slotPrompt,
          mode: slotId === 'audio_bgm' ? 'bgm' : 'jingle',
          variationSeed: audioSalt || 1,
        });
        const b64 = offline.audioDataUrl.includes(',')
          ? offline.audioDataUrl.split(',')[1]!
          : offline.audioDataUrl;
        const bytes = base64ToUint8(b64);
        const res = await liveAssetBridge.importBytesAndBind({
          bytes,
          fileName: `${slotId}_${offline.id}.wav`,
          targetSlot: slotId,
        });
        if (!res.ok) throw new Error(res.error);
        onAssetApplied?.(slotId);
        if (!opts?.silent) {
          setStatusMsg({
            tone: 'ok',
            text: `Regenerated ${slotId === 'audio_bgm' ? 'Music (BGM)' : 'Action SFX'} (${offline.bpm} BPM · ${offline.keyLabel} · ${offline.timbre}).`,
          });
        }
        return true;
      }

      return false;
    } catch (err) {
      if (!opts?.silent) {
        setStatusMsg({
          tone: 'err',
          text: err instanceof Error ? err.message : `Failed to regenerate ${slotId}.`,
        });
      }
      return false;
    }
  };

  const handleGenerateAll = async (onlyMissing = false) => {
    if (busySlot) return;
    setBusySlot('all');
    const targets: LiveGameplaySlotId[] = [
      '2d_backdrop',
      '3d_texture',
      '2d_hero',
      '2d_enemy',
      '2d_companion',
      'ui_hud',
      'vfx_effect',
      'audio_bgm',
      'audio_sfx',
    ].filter((id) => !onlyMissing || !liveAssetBridge.getBinding(id as LiveGameplaySlotId)) as LiveGameplaySlotId[];

    if (targets.length === 0) {
      setBusySlot(null);
      setStatusMsg({ tone: 'info', text: 'All starter audio & visual assets are already generated.' });
      return;
    }

    setStatusMsg({ tone: 'info', text: `Generating ${targets.length} game assets (${getStyleSpec(activeStyleId).label})…` });
    let okCount = 0;
    const baseSalt = nextForgeSalt();
    for (let i = 0; i < targets.length; i += 1) {
      const ok = await regenerateSingleSlot(targets[i]!, { silent: true, saltOverride: baseSalt + i * 17 });
      if (ok) okCount += 1;
    }
    setBusySlot(null);
    setStatusMsg({
      tone: okCount === targets.length ? 'ok' : 'info',
      text: `Ready: ${okCount}/${targets.length} audio & visual assets generated and bound live.`,
    });
  };

  useEffect(() => {
    if (autoGenerateSignal > 0 && autoGenerateSignal !== lastAutoSignalRef.current) {
      lastAutoSignalRef.current = autoGenerateSignal;
      void handleGenerateAll(false);
    }
  }, [autoGenerateSignal]);

  const handleRegenerateClick = async (slotId: LiveGameplaySlotId) => {
    if (busySlot) return;
    setBusySlot(slotId);
    try {
      await regenerateSingleSlot(slotId);
    } finally {
      setBusySlot(null);
    }
  };

  const handleUploadReplace = async (slotId: LiveGameplaySlotId, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusySlot(slotId);
    setStatusMsg(null);
    if (playingAudioSlot === slotId) stopAudioPreview();
    try {
      const isImageSlot =
        !isAudioSlot(slotId) &&
        !isModel3DSlot(slotId) &&
        (file.type.startsWith('image/') || /\.(png|webp|jpe?g|svg|avif|gif)$/i.test(file.name));
      const optimized = isImageSlot ? await optimizeImageFileForSlot(file, slotId) : null;
      const uploadFile = optimized?.file ?? file;
      const res = await liveAssetBridge.importAndBindFile(uploadFile, slotId);
      if (!res.ok) {
        setStatusMsg({ tone: 'err', text: `Upload failed: ${res.error}` });
        return;
      }
      if (optimized?.extractedAccent) {
        liveAssetBridge.setImageAccent(res.asset.id, optimized.extractedAccent);
      }
      onAssetApplied?.(slotId);
      const slotLabel = LIVE_GAMEPLAY_SLOTS.find((s) => s.id === slotId)?.label ?? slotId;
      const dimLabel =
        res.asset.width && res.asset.height ? ` · ${res.asset.width}x${res.asset.height}` : '';
      const savedPct =
        optimized?.optimized && optimized.originalBytes > 0 && optimized.savedBytes > 0
          ? ` · optimized -${Math.round((optimized.savedBytes / optimized.originalBytes) * 100)}%`
          : '';
      const audioLabel = isAudioSlot(slotId) ? ` · ${formatAudioBadgeLabel(res.asset.mime)}` : '';
      setStatusMsg({
        tone: 'ok',
        text: `Replaced ${slotLabel} with ${file.name}${dimLabel}${savedPct}${audioLabel}.`,
      });
    } catch (err) {
      setStatusMsg({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not import uploaded asset.',
      });
    } finally {
      setBusySlot(null);
    }
  };

  const visibleSlots = compact
    ? slotDescriptors.filter((d) => !isModel3DSlot(d.id) || Boolean(bindings[d.id]))
    : slotDescriptors;
  const boundCount = visibleSlots.filter((d) => Boolean(bindings[d.id])).length;
  const pixelStyle = isPixelArtStyleId(activeStyleId);
  const hudAccent = hydratedHudAccent ?? liveAssetBridge.getLiveHudAccent();
  const vfxConfig = hydratedVfxConfig ?? liveAssetBridge.getLiveVfxConfig();

  return (
    <section
      aria-label="Generated Game Audio & Visual Assets"
      className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101725]"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Layers className="h-4 w-4 shrink-0 text-amber-500" />
            <h2 className="text-sm font-bold text-slate-950 dark:text-white">
              Game Assets
            </h2>
            <span className="text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
              {boundCount}/{visibleSlots.length}
            </span>
            {onSelectStyle ? (
              <select
                aria-label="Game asset art style"
                value={activeStyleId}
                onChange={(e) => onSelectStyle(e.target.value as ArtStyleId)}
                className="min-h-8 rounded-lg border border-slate-200 bg-slate-50 px-2 text-[11px] font-semibold text-slate-800 dark:border-slate-700 dark:bg-[#090d16] dark:text-slate-200"
              >
                {Object.values(ART_STYLES).map((spec) => (
                  <option key={spec.id} value={spec.id}>
                    {spec.label}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {getStyleSpec(activeStyleId).label}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={busySlot !== null}
            onClick={() => void handleGenerateAll(false)}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-amber-500 px-3 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
          >
            {busySlot === 'all' ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            <span>Generate All</span>
          </button>
          <button
            type="button"
            disabled={busySlot !== null}
            onClick={() => void handleGenerateAll(true)}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:border-amber-500 disabled:opacity-50 dark:border-slate-700 dark:bg-[#090d16] dark:text-slate-200 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Fill Missing</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          role={statusMsg.tone === 'err' ? 'alert' : 'status'}
          className={`mb-3 rounded-xl border px-3 py-2 text-xs ${
            statusMsg.tone === 'err'
              ? 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-200'
              : statusMsg.tone === 'ok'
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200'
                : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-[#090d16] dark:text-slate-300'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {visibleSlots.map((slot) => {
          const binding = bindings[slot.id];
          const previewUrl = previewUrls[slot.id];
          const isBusy = busySlot === slot.id || busySlot === 'all';
          const audioSlot = isAudioSlot(slot.id);
          const sceneSlot = isSceneSlot(slot.id);
          const modelSlot = isModel3DSlot(slot.id);
          const canRegen = !modelSlot;
          const openKind: ImageAssetKind = sceneSlot ? 'scene' : 'sprite';

          return (
            <article
              key={slot.id}
              data-testid={`asset-slot-${slot.id}`}
              className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-[#090d16]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    {audioSlot ? (
                      <Volume2 className="h-3.5 w-3.5 shrink-0 text-cyan-500" />
                    ) : modelSlot ? (
                      <Box className="h-3.5 w-3.5 shrink-0 text-violet-500" />
                    ) : (
                      <ImageIcon className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                    )}
                    <h3 className="truncate text-xs font-bold text-slate-900 dark:text-white">
                      {slot.label}
                    </h3>
                  </div>
                  <p className="mt-0.5 truncate text-[10px] text-slate-500 dark:text-slate-400">
                    {binding
                      ? `${binding.width && binding.height ? `${binding.width}x${binding.height} · ` : ''}${formatBytes(binding.bytes)} · ${
                          audioSlot
                            ? formatAudioBadgeLabel(binding.mime, midiMetaBySlot[slot.id]?.noteCount)
                            : binding.mime.split('/')[1]?.toUpperCase() ?? 'DATA'
                        }`
                      : slot.accepts}
                  </p>
                </div>
                <span
                  className={`shrink-0 text-[10px] font-semibold ${
                    binding
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {binding ? 'Live' : 'Empty'}
                </span>
              </div>

              <div className="flex min-h-[104px] items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-[repeating-conic-gradient(#1e293b_0%_25%,#0f172a_0%_50%)] bg-[length:16px_16px] p-2 dark:border-slate-800">
                {audioSlot ? (
                  binding ? (
                    <div className="flex w-full flex-col items-center gap-1.5">
                      <div className="flex w-full max-w-[230px] items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5 text-[10px] font-semibold text-cyan-200">
                          <Music className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                          <span className="truncate">
                            {formatAudioBadgeLabel(binding.mime, midiMetaBySlot[slot.id]?.noteCount)}
                          </span>
                          {isMidiMime(binding.mime) && midiMetaBySlot[slot.id] && (
                            <span className="font-mono text-[9px] text-slate-300 tabular-nums">
                              {midiMetaBySlot[slot.id]!.bpm} BPM
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleToggleAudioPreview(slot.id as 'audio_bgm' | 'audio_sfx')}
                          aria-label={playingAudioSlot === slot.id ? `Stop ${slot.label}` : `Play ${slot.label}`}
                          className={`inline-flex h-6 items-center gap-1 rounded-md px-2 text-[10px] font-bold transition cursor-pointer ${
                            playingAudioSlot === slot.id
                              ? 'bg-rose-500/25 text-rose-200 hover:bg-rose-500/35'
                              : 'bg-cyan-500/25 text-cyan-100 hover:bg-cyan-500/35'
                          }`}
                        >
                          {playingAudioSlot === slot.id ? (
                            <Square className="h-2.5 w-2.5 fill-current" />
                          ) : (
                            <Play className="h-2.5 w-2.5 fill-current" />
                          )}
                          <span>{playingAudioSlot === slot.id ? 'Stop' : 'Play'}</span>
                        </button>
                      </div>
                      {isMidiMime(binding.mime) ? (
                        <div className="flex h-7 w-full max-w-[230px] items-center justify-between gap-1 rounded-md border border-cyan-500/25 bg-slate-950/75 px-2 text-[10px] text-slate-300">
                          <span className="font-mono text-cyan-300">Web Audio Synth</span>
                          <span className="font-mono tabular-nums text-slate-400">
                            {midiMetaBySlot[slot.id]
                              ? `${midiMetaBySlot[slot.id]!.durationSec.toFixed(1)}s`
                              : 'Ready'}
                          </span>
                        </div>
                      ) : (
                        previewUrl && (
                          <audio controls preload="none" src={previewUrl} className="h-8 w-full max-w-[230px]" />
                        )
                      )}
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-400">No audio bound</span>
                  )
                ) : previewUrl && isImageMime(binding?.mime) ? (
                  <div className="flex w-full flex-col items-center gap-1.5">
                    <img
                      src={previewUrl}
                      alt={`${slot.label} preview`}
                      className={`${
                        pixelStyle && (binding?.width ?? 0) <= 384 ? 'pixel-crisp' : ''
                      } ${sceneSlot ? 'h-24 w-full rounded object-cover' : 'h-20 w-20 object-contain'}`}
                    />
                    {slot.id === 'ui_hud' && hudAccent && (
                      <div className="flex items-center gap-1 rounded bg-slate-950/80 px-1.5 py-0.5 text-[9px] font-mono text-slate-200">
                        <span className="h-2.5 w-2.5 rounded-sm border border-white/25" style={{ backgroundColor: hudAccent }} />
                        <span>HUD {hudAccent.toUpperCase()}</span>
                      </div>
                    )}
                    {slot.id === 'vfx_effect' && vfxConfig && (
                      <div className="flex items-center gap-1 rounded bg-slate-950/80 px-1.5 py-0.5 text-[9px] font-mono text-slate-200">
                        <span className="h-2.5 w-2.5 rounded-full border border-white/25" style={{ backgroundColor: vfxConfig.primaryHex }} />
                        <span className="h-2.5 w-2.5 rounded-full border border-white/25" style={{ backgroundColor: vfxConfig.secondaryHex }} />
                        <span>{vfxConfig.maxParticles} fx</span>
                      </div>
                    )}
                  </div>
                ) : binding && slot.id === 'ui_hud' && hudAccent ? (
                  <div className="flex w-full max-w-[200px] flex-col gap-2 rounded-lg border border-white/15 bg-slate-950/80 p-2.5">
                    <div className="flex items-center justify-between text-[10px] font-bold text-slate-200">
                      <span>HUD ACCENT</span>
                      <span className="font-mono text-slate-300">{hudAccent.toUpperCase()}</span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div className="h-full w-3/4 rounded-full" style={{ backgroundColor: hudAccent }} />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="h-5 w-5 rounded border border-white/25" style={{ backgroundColor: hudAccent }} />
                      <span className="rounded px-2 py-0.5 text-[10px] font-bold text-slate-950" style={{ backgroundColor: hudAccent }}>
                        PLAY
                      </span>
                    </div>
                  </div>
                ) : binding && slot.id === 'vfx_effect' && vfxConfig ? (
                  <div className="flex w-full max-w-[200px] items-center justify-center gap-3 rounded-lg border border-white/15 bg-slate-950/80 p-2.5">
                    <div
                      className="h-12 w-12 shrink-0 rounded-full border border-white/20"
                      style={{
                        background: `radial-gradient(circle at 38% 38%, ${vfxConfig.secondaryHex} 0%, ${vfxConfig.primaryHex} 55%, rgba(15,23,42,0.15) 100%)`,
                      }}
                    />
                    <div className="min-w-0 text-left text-[10px] text-slate-300">
                      <div className="font-bold text-white">Particle Burst</div>
                      <div className="font-mono tabular-nums">{vfxConfig.maxParticles} max</div>
                      <div className="mt-1 flex items-center gap-1">
                        <span className="h-3 w-3 rounded-full border border-white/25" style={{ backgroundColor: vfxConfig.primaryHex }} />
                        <span className="h-3 w-3 rounded-full border border-white/25" style={{ backgroundColor: vfxConfig.secondaryHex }} />
                      </div>
                    </div>
                  </div>
                ) : binding ? (
                  <div className="px-2 text-center">
                    <div className="text-[11px] font-semibold text-slate-200">
                      {modelSlot ? '3D GLB/GLTF Model' : 'Active Spec Asset'}
                    </div>
                    <div className="mt-0.5 break-all font-mono text-[9px] text-slate-400">
                      {binding.assetId}
                    </div>
                  </div>
                ) : (
                  <span className="text-[11px] text-slate-400">
                    Click Regenerate or Upload
                  </span>
                )}
              </div>

              <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-0.5">
                <input
                  ref={(el) => {
                    fileInputsRef.current[slot.id] = el;
                  }}
                  type="file"
                  accept={acceptForSlot(slot.id)}
                  onChange={(e) => void handleUploadReplace(slot.id, e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => fileInputsRef.current[slot.id]?.click()}
                  aria-label={`Upload replacement for ${slot.label}`}
                  className="inline-flex min-h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:border-amber-500 disabled:opacity-50 dark:border-slate-700 dark:bg-[#101725] dark:text-slate-200 cursor-pointer"
                >
                  <Upload className="h-3 w-3" />
                  <span>Upload</span>
                </button>
                {canRegen && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleRegenerateClick(slot.id)}
                    aria-label={`Regenerate ${slot.label}`}
                    className="inline-flex min-h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-amber-500/15 px-2 text-[11px] font-semibold text-amber-700 hover:bg-amber-500/25 disabled:opacity-50 dark:text-amber-300 cursor-pointer"
                  >
                    {isBusy ? <LoaderCircle className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                    <span>Regenerate</span>
                  </button>
                )}
                {onOpenSlotInStudio && !audioSlot && !modelSlot && (
                  <button
                    type="button"
                    title={`Open in ${sceneSlot ? 'Scene' : 'Sprite'} Generator`}
                    aria-label={`Open ${slot.label} in ${sceneSlot ? 'Scene' : 'Sprite'} Generator`}
                    onClick={() => onOpenSlotInStudio(slot.id, openKind)}
                    className="flex min-h-8 min-w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:border-amber-500 dark:border-slate-700 dark:bg-[#101725] dark:text-slate-300 cursor-pointer"
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
