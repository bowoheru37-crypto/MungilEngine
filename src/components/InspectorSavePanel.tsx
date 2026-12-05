import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  CheckCircle2,
  Circle,
  Database,
  Download,
  ExternalLink,
  Eye,
  FolderGit2,
  HardDrive,
  Play,
  RotateCcw,
  Save,
  Search,
  Sliders,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { assetManager } from '../engine/assetManager';
import {
  OPEN_CC0_REFERENCE_HUBS,
  getReferencePreviewSvgDataUrl,
  searchAssetReferences,
  synthesizeAndApplyReferenceAsset,
  type AssetReferenceCategory,
} from '../engine/assetReferences';
import { PHYSICS_PRESETS, applyPhysicsPreset } from '../engine/engineCore';
import {
  LIVE_GAMEPLAY_SLOTS,
  isAssetCompatibleWithSlot,
  liveAssetBridge,
  type LiveGameplaySlotId,
  type LiveSlotBinding,
} from '../engine/liveAssetBridge';
import {
  OPTIMIZED_ARCHIVE_CATALOG,
  OPTIMIZED_ARCHIVE_REPORT_SUMMARY,
  fetchAndApplyOptimizedArchiveItem,
} from '../engine/optimizedAssetRuntime';
import {
  SAMPLE_ENGINE_PROJECT_TEMPLATES,
  SUPPORTED_ENGINE_FORMATS,
  importExternalEngineProjectBytes,
  importExternalEngineProjectFile,
  type EngineImportResult,
} from '../engine/projectImporters';
import { createProjectDocument } from '../engine/runtime/projectDocument';
import {
  Mpak7BinaryAssetCache,
  buildPlayableHtml5Export,
  deleteGameSlot,
  inspectAssetFile,
  listGameSlots,
  loadGameSlot,
  localAssetVault,
  rleEncode,
  saveGameSlot,
  type InspectedAssetMeta,
} from '../engine/storage';
import type {
  CollisionShapeKind,
  PhysicsPresetId,
  SceneEntityNode,
} from '../engine/types';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface InspectorSavePanelProps {
  entities: SceneEntityNode[];
  selectedEntityId: string;
  onSelectEntity: (id: string) => void;
  onUpdateEntity: (updated: SceneEntityNode) => void;
  onApplyPreset: (entityId: string, preset: PhysicsPresetId) => void;
  currentSnapshot: {
    title: string;
    level: number;
    score: number;
    hp: number;
    maxHp: number;
    shards: number;
    styleId: string;
    payload: Record<string, unknown>;
  };
  onLoadSnapshot: (payload: Record<string, unknown>) => void;
  onImportEngineProject?: (result: Extract<EngineImportResult, { ok: true }>, switchToPlay?: boolean) => void;
}

const PRESET_LIST: PhysicsPresetId[] = ['Default', 'Bouncy', 'Heavy', 'Ghost', 'Slippery'];
const SHAPE_LIST: Array<{ id: CollisionShapeKind; label: string }> = [
  { id: 'aabb', label: 'AABB Box' },
  { id: 'circle', label: 'Circle' },
  { id: 'capsule', label: 'Capsule' },
];

function triggerBlobDownload(filename: string, data: BlobPart, mime: string) {
  const blob = new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const InspectorSavePanel: React.FC<InspectorSavePanelProps> = ({
  entities,
  selectedEntityId,
  onSelectEntity,
  onUpdateEntity,
  onApplyPreset,
  currentSnapshot,
  onLoadSnapshot,
  onImportEngineProject,
}) => {
  const [slotRefresh, setSlotRefresh] = useState(0);
  const [statusMsg, setStatusMsg] = useState('');
  const [cacheStats, setCacheStats] = useState(() => assetManager.getStats());
  const [vaultAssets, setVaultAssets] = useState<InspectedAssetMeta[]>([]);
  const [liveBindings, setLiveBindings] = useState<Partial<Record<LiveGameplaySlotId, LiveSlotBinding>>>(() =>
    liveAssetBridge.getBindings()
  );
  const [uploadTargetSlot, setUploadTargetSlot] = useState<LiveGameplaySlotId | 'auto' | 'none'>('auto');
  const [previewInfo, setPreviewInfo] = useState<{ id: string; mime: string; url: string } | null>(null);
  const [refQuery, setRefQuery] = useState('');
  const [refCategory, setRefCategory] = useState<AssetReferenceCategory>('all');
  const [applyingRefId, setApplyingRefId] = useState<string | null>(null);
  const [lastImportedProject, setLastImportedProject] = useState<Extract<EngineImportResult, { ok: true }> | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const projectImportInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void localAssetVault.listMeta().then(setVaultAssets);
    setLiveBindings(liveAssetBridge.getBindings());
    const unsubLive = liveAssetBridge.subscribe(() => {
      setLiveBindings(liveAssetBridge.getBindings());
      setCacheStats(assetManager.getStats());
    });
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);
    setIsIos(/iphone|ipad|ipod/i.test(window.navigator.userAgent));
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setInstallPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      unsubLive();
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (previewInfo?.url) URL.revokeObjectURL(previewInfo.url);
    };
  }, [previewInfo]);

  const selectedEntity = useMemo(
    () => entities.find((e) => e.id === selectedEntityId) ?? entities[0] ?? null,
    [entities, selectedEntityId]
  );

  const slots = useMemo(() => {
    void slotRefresh;
    return listGameSlots(['slot_1', 'slot_2', 'slot_3']);
  }, [slotRefresh]);

  const handleSaveSlot = (slotId: string) => {
    const res = saveGameSlot(slotId, currentSnapshot);
    if (res.ok && res.record) {
      setStatusMsg(`Saved to ${slotId} (FNV-1a ${res.record.checksum})`);
      setSlotRefresh((v) => v + 1);
    } else {
      setStatusMsg(`Save failed: ${res.reason || 'Unknown error'}`);
    }
  };

  const handleLoadSlot = (slotId: string) => {
    const rec = loadGameSlot(slotId);
    if (!rec) {
      setStatusMsg(`Slot ${slotId} is empty or corrupted.`);
      return;
    }
    onLoadSnapshot(rec.payload);
    setStatusMsg(`Loaded ${slotId} (${rec.title} · Ch.${rec.level})`);
  };

  const handleDeleteSlot = (slotId: string) => {
    deleteGameSlot(slotId);
    setSlotRefresh((v) => v + 1);
    setStatusMsg(`Cleared ${slotId}.`);
  };

  const handleExportProjectJson = () => {
    const doc = createProjectDocument({
      title: currentSnapshot.title,
      genreId: 'action-rpg',
      styleId: currentSnapshot.styleId as never,
      renderMode: '2.5D',
      physicsMode: 'Arcade',
      perspectiveConnector: '2_5d_parallax',
      targetTier: 'T1',
      entities,
      eventRules: [],
    });
    triggerBlobDownload('mungil-project.json', JSON.stringify(doc, null, 2), 'application/json');
    setStatusMsg(`Exported mungil-project.json (#${doc.checksum})`);
  };

  const handleExportMpak7 = () => {
    const docJson = JSON.stringify({
      title: currentSnapshot.title,
      level: currentSnapshot.level,
      score: currentSnapshot.score,
      entities,
    });
    const raw = new TextEncoder().encode(docJson);
    const compressed = rleEncode(raw);
    const packet = Mpak7BinaryAssetCache.encodePacket('blueprint', 960, 540, compressed);
    triggerBlobDownload('mungil-bundle.mpak7', new Uint8Array(packet), 'application/octet-stream');
    setStatusMsg(`Exported RLE MPAK7 (${raw.byteLength}B -> ${packet.byteLength}B)`);
  };

  const handleExportHtml5 = () => {
    const res = buildPlayableHtml5Export({
      title: currentSnapshot.title,
      nodes: entities.map((e) => ({
        id: e.id,
        name: e.name,
        kind: e.kind,
        x: e.x,
        y: e.y,
        width: e.physics.width,
        height: e.physics.height,
      })),
    });
    if (!res.ok) {
      setStatusMsg(`HTML5 export failed: ${res.error}`);
      return;
    }
    triggerBlobDownload('mungil-playable.html', res.html, 'text/html');
    setStatusMsg(`Exported standalone offline HTML5 game (${(res.bytes / 1024).toFixed(1)} KB)`);
  };

  const filteredReferences = useMemo(
    () => searchAssetReferences(refQuery, refCategory),
    [refQuery, refCategory]
  );

  const handleApplyReference = async (refId: string) => {
    setApplyingRefId(refId);
    const res = await synthesizeAndApplyReferenceAsset(refId);
    setApplyingRefId(null);
    if (!res.ok) {
      setStatusMsg(`Reference apply failed: ${res.error}`);
      return;
    }
    const updatedList = await localAssetVault.listMeta();
    setVaultAssets(updatedList);
    setCacheStats(assetManager.getStats());
    const slotLabel = LIVE_GAMEPLAY_SLOTS.find((s) => s.id === res.slotApplied)?.label ?? res.slotApplied;
    setStatusMsg(
      `Applied "${res.item.title}" (${res.asset.mime}${
        typeof res.triangleCount === 'number' ? ` · ${res.triangleCount} tris` : ''
      }) -> ${slotLabel}`
    );
  };

  const handleApplyOptimizedPack = async (packId: string) => {
    setApplyingRefId(packId);
    const res = await fetchAndApplyOptimizedArchiveItem(packId);
    setApplyingRefId(null);
    if (!res.ok) {
      setStatusMsg(`Optimized pack load failed: ${res.error}`);
      return;
    }
    const updatedList = await localAssetVault.listMeta();
    setVaultAssets(updatedList);
    setCacheStats(assetManager.getStats());
    const slotLabel = LIVE_GAMEPLAY_SLOTS.find((s) => s.id === res.slotApplied)?.label ?? res.slotApplied;
    setStatusMsg(
      `Decoded "${res.item.title}" (${res.item.codecLabel}${
        typeof res.triangleCount === 'number' ? ` · ${res.triangleCount} tris` : ''
      }) -> ${slotLabel}`
    );
  };

  const handleImportExternalProject = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await importExternalEngineProjectFile(file);
    if (!res.ok) {
      setStatusMsg(`Engine import rejected: ${res.error}`);
      return;
    }
    setLastImportedProject(res);
    onImportEngineProject?.(res, false);
    setStatusMsg(res.summary);
  };

  const handleImportSampleProject = (sampleId: string) => {
    const tpl = SAMPLE_ENGINE_PROJECT_TEMPLATES.find((t) => t.id === sampleId);
    if (!tpl) return;
    const bytes = new TextEncoder().encode(tpl.content);
    const res = importExternalEngineProjectBytes(bytes, tpl.filename);
    if (!res.ok) {
      setStatusMsg(`Sample import failed: ${res.error}`);
      return;
    }
    setLastImportedProject(res);
    onImportEngineProject?.(res, false);
    setStatusMsg(res.summary);
  };

  const handleImportFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const file = files[0];
    e.target.value = '';

    // Route external game engine project/scene files cleanly if uploaded here too
    const lower = file.name.toLowerCase();
    if (/\.(tscn|godot|unity|prefab|asset|uproject|t3d|tmj|tmx|c3proj|rpy|lua|mpak7)$/.test(lower)) {
      const projRes = await importExternalEngineProjectFile(file);
      if (projRes.ok) {
        setLastImportedProject(projRes);
        onImportEngineProject?.(projRes, false);
        setStatusMsg(projRes.summary);
        return;
      }
    }

    if (lower.endsWith('.json')) {
      const extRes = await importExternalEngineProjectFile(file);
      if (extRes.ok) {
        setLastImportedProject(extRes);
        onImportEngineProject?.(extRes, false);
        setStatusMsg(extRes.summary);
        return;
      }
      const inspected = await inspectAssetFile(file);
      if (!inspected.ok) {
        setStatusMsg(`Import rejected: ${inspected.error}`);
        return;
      }
      if (inspected.asset.kind === 'data') {
        try {
          const parsed = JSON.parse(new TextDecoder().decode(inspected.bytes)) as Record<string, unknown>;
          if (typeof parsed.level === 'number' || typeof parsed.score === 'number') {
            onLoadSnapshot(parsed);
            setStatusMsg(`Imported snapshot ${inspected.asset.id} (#${inspected.asset.checksum})`);
            return;
          }
        } catch {
          // fall through to vault save
        }
      }
    }

    const res = await liveAssetBridge.importAndBindFile(file, uploadTargetSlot);
    if (!res.ok) {
      setStatusMsg(`Import rejected: ${res.error}`);
      return;
    }
    const updatedList = await localAssetVault.listMeta();
    setVaultAssets(updatedList);
    setCacheStats(assetManager.getStats());
    const slotLabel = res.slotApplied
      ? LIVE_GAMEPLAY_SLOTS.find((s) => s.id === res.slotApplied)?.label ?? res.slotApplied
      : 'Offline Vault only';
    setStatusMsg(
      `Verified ${res.asset.mime} (${res.asset.id}${
        typeof res.triangleCount === 'number' ? ` · ${res.triangleCount} tris` : ''
      }) -> ${slotLabel}`
    );
  };

  const handleAssignSlot = async (assetId: string, slotId: LiveGameplaySlotId) => {
    const res = await liveAssetBridge.assignVaultAssetToSlot(assetId, slotId);
    if (!res.ok) {
      setStatusMsg(`Cannot apply: ${res.error}`);
      return;
    }
    const slotLabel = LIVE_GAMEPLAY_SLOTS.find((s) => s.id === slotId)?.label ?? slotId;
    setStatusMsg(`Applied ${assetId} live to ${slotLabel}`);
  };

  const handlePreviewAsset = async (va: InspectedAssetMeta) => {
    if (previewInfo?.url) URL.revokeObjectURL(previewInfo.url);
    const url = await liveAssetBridge.createPreviewBlobUrl(va.id, va.mime);
    if (!url) {
      setStatusMsg(`Preview unavailable for ${va.id}`);
      return;
    }
    setPreviewInfo({ id: va.id, mime: va.mime, url });
  };

  const handleDeleteVaultAsset = async (assetId: string) => {
    await liveAssetBridge.deleteAsset(assetId);
    const updatedList = await localAssetVault.listMeta();
    setVaultAssets(updatedList);
    if (previewInfo?.id === assetId) {
      if (previewInfo.url) URL.revokeObjectURL(previewInfo.url);
      setPreviewInfo(null);
    }
    setStatusMsg(`Removed ${assetId} from Offline Vault`);
  };

  return (
    <div className="h-full overflow-y-auto overflow-x-hidden p-3 sm:p-4 md:p-6 max-w-6xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
        <div>
          <h2 className="text-xl font-extrabold text-white flex items-center gap-2">
            <Sliders className="w-5 h-5 text-amber-400" />
            <span>Scene Inspector, Physics Presets &amp; Mobile Save Slots</span>
          </h2>
          <p className="text-sm text-slate-400">
            Configure Physics Presets (Bouncy, Heavy, Ghost, Slippery), collision shapes, and FNV-1a verified Save/Load slots
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!isInstalled && installPrompt && (
            <button
              type="button"
              onClick={() => void installPrompt.prompt()}
              className="min-h-[38px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Install PWA</span>
            </button>
          )}
          {!isInstalled && !installPrompt && isIos && (
            <span className="text-[11px] text-slate-400 border border-slate-700 rounded-lg px-2.5 py-1">
              iOS: Share → Add to Home Screen
            </span>
          )}
          {statusMsg && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-400/40 px-3 py-1.5 text-xs text-amber-200">
              {statusMsg}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Scene Hierarchy List */}
        <div className="lg:col-span-4 bg-[#0f1623] border border-slate-800 rounded-2xl p-4 space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
            Scene Entities ({entities.length})
          </div>
          {entities.map((ent) => (
            <button
              key={ent.id}
              type="button"
              onClick={() => onSelectEntity(ent.id)}
              className={`w-full min-h-[44px] rounded-xl px-3 py-2 border text-left flex items-center justify-between transition ${
                selectedEntity?.id === ent.id
                  ? 'bg-amber-500/15 border-amber-400 text-amber-100'
                  : 'bg-[#080c14] border-slate-800 text-slate-300 hover:border-slate-600'
              }`}
            >
              <div>
                <div className="text-xs font-bold">{ent.name}</div>
                <div className="text-[11px] text-slate-400 font-mono">
                  {ent.physics.preset} · {ent.physics.shape.toUpperCase()} · ({ent.x}, {ent.y})
                </div>
              </div>
              <span className="text-[10px] uppercase px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                {ent.kind}
              </span>
            </button>
          ))}
        </div>

        {/* Physics Presets & Collision Shape Editor */}
        <div className="lg:col-span-8 bg-[#0f1623] border border-slate-800 rounded-2xl p-4 space-y-4">
          {selectedEntity ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <div>
                  <h3 className="text-base font-bold text-white">{selectedEntity.name}</h3>
                  <div className="text-xs text-slate-400 font-mono">
                    ID: {selectedEntity.id} · Active Preset: {selectedEntity.physics.preset}
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedEntity.physics.isTrigger}
                    onChange={(e) =>
                      onUpdateEntity({
                        ...selectedEntity,
                        physics: { ...selectedEntity.physics, isTrigger: e.target.checked },
                      })
                    }
                    className="w-4 h-4 accent-amber-500"
                  />
                  <span>Trigger Only (Pass-Through)</span>
                </label>
              </div>

              {/* Physics Presets */}
              <div>
                <div className="text-xs font-bold text-slate-300 mb-2">Physics Presets (One-Click Apply)</div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {PRESET_LIST.map((preset) => {
                    const info = PHYSICS_PRESETS[preset];
                    const active = selectedEntity.physics.preset === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          onApplyPreset(selectedEntity.id, preset);
                          onUpdateEntity({
                            ...selectedEntity,
                            physics: applyPhysicsPreset(selectedEntity.physics, preset),
                          });
                          setStatusMsg(`Applied ${preset} physics preset to ${selectedEntity.name}`);
                        }}
                        className={`min-h-[54px] rounded-xl p-2 border text-left transition ${
                          active
                            ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                            : 'bg-[#080c14] border-slate-800 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div className="text-xs font-bold">{info.label}</div>
                        <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                          m:{info.mass} r:{info.restitution}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-xs text-slate-400">
                  {PHYSICS_PRESETS[selectedEntity.physics.preset]?.description}
                </p>
              </div>

              {/* Collision Shape Editor + Live Wireframe Preview */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-2 border-t border-slate-800">
                <div className="md:col-span-8 space-y-3">
                  <div className="text-xs font-bold text-slate-300">Collision Shape Editor</div>
                  <div className="flex gap-2">
                    {SHAPE_LIST.map((sh) => (
                      <button
                        key={sh.id}
                        type="button"
                        onClick={() =>
                          onUpdateEntity({
                            ...selectedEntity,
                            physics: { ...selectedEntity.physics, shape: sh.id },
                          })
                        }
                        className={`min-h-[44px] flex-1 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 ${
                          selectedEntity.physics.shape === sh.id
                            ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                            : 'bg-[#080c14] border-slate-800 text-slate-300'
                        }`}
                      >
                        {sh.id === 'aabb' ? <Box className="w-3.5 h-3.5" /> : <Circle className="w-3.5 h-3.5" />}
                        <span>{sh.label}</span>
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                    {selectedEntity.physics.shape === 'circle' ? (
                      <div>
                        <label className="block text-slate-400 mb-1">Radius (px)</label>
                        <input
                          type="number"
                          min={6}
                          max={96}
                          value={selectedEntity.physics.radius}
                          onChange={(e) =>
                            onUpdateEntity({
                              ...selectedEntity,
                              physics: { ...selectedEntity.physics, radius: Math.max(6, Number(e.target.value) || 16) },
                            })
                          }
                          className="w-full min-h-[40px] rounded-xl bg-[#080c14] border border-slate-700 px-2.5 font-mono text-white"
                        />
                      </div>
                    ) : (
                      <>
                        <div>
                          <label className="block text-slate-400 mb-1">Width (px)</label>
                          <input
                            type="number"
                            min={8}
                            max={240}
                            value={selectedEntity.physics.width}
                            onChange={(e) =>
                              onUpdateEntity({
                                ...selectedEntity,
                                physics: { ...selectedEntity.physics, width: Math.max(8, Number(e.target.value) || 32) },
                              })
                            }
                            className="w-full min-h-[40px] rounded-xl bg-[#080c14] border border-slate-700 px-2.5 font-mono text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">Height (px)</label>
                          <input
                            type="number"
                            min={8}
                            max={240}
                            value={selectedEntity.physics.height}
                            onChange={(e) =>
                              onUpdateEntity({
                                ...selectedEntity,
                                physics: { ...selectedEntity.physics, height: Math.max(8, Number(e.target.value) || 32) },
                              })
                            }
                            className="w-full min-h-[40px] rounded-xl bg-[#080c14] border border-slate-700 px-2.5 font-mono text-white"
                          />
                        </div>
                      </>
                    )}
                    <div>
                      <label className="block text-slate-400 mb-1">Restitution</label>
                      <input
                        type="number"
                        step={0.05}
                        min={0}
                        max={1.2}
                        value={selectedEntity.physics.restitution}
                        onChange={(e) =>
                          onUpdateEntity({
                            ...selectedEntity,
                            physics: { ...selectedEntity.physics, restitution: Number(e.target.value) || 0 },
                          })
                        }
                        className="w-full min-h-[40px] rounded-xl bg-[#080c14] border border-slate-700 px-2.5 font-mono text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Friction</label>
                      <input
                        type="number"
                        step={0.05}
                        min={0}
                        max={1}
                        value={selectedEntity.physics.friction}
                        onChange={(e) =>
                          onUpdateEntity({
                            ...selectedEntity,
                            physics: { ...selectedEntity.physics, friction: Number(e.target.value) || 0 },
                          })
                        }
                        className="w-full min-h-[40px] rounded-xl bg-[#080c14] border border-slate-700 px-2.5 font-mono text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Mass</label>
                      <input
                        type="number"
                        step={0.25}
                        min={0.1}
                        max={20}
                        value={selectedEntity.physics.mass}
                        onChange={(e) =>
                          onUpdateEntity({
                            ...selectedEntity,
                            physics: { ...selectedEntity.physics, mass: Math.max(0.1, Number(e.target.value) || 1) },
                          })
                        }
                        className="w-full min-h-[40px] rounded-xl bg-[#080c14] border border-slate-700 px-2.5 font-mono text-white"
                      />
                    </div>
                  </div>
                </div>

                {/* Live Shape Wireframe Preview */}
                <div className="md:col-span-4 rounded-xl bg-[#080c14] border border-slate-800 p-3 flex flex-col items-center justify-center">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-2">
                    Collider Wireframe
                  </div>
                  <svg viewBox="0 0 120 120" className="w-24 h-24">
                    <rect x="0" y="0" width="120" height="120" fill="#0b1020" rx="10" />
                    {selectedEntity.physics.shape === 'circle' ? (
                      <circle
                        cx="60"
                        cy="60"
                        r={Math.min(44, Math.max(12, selectedEntity.physics.radius))}
                        fill="rgba(34,211,238,0.14)"
                        stroke={selectedEntity.physics.isTrigger ? '#f59e0b' : '#22d3ee'}
                        strokeWidth="2.5"
                        strokeDasharray={selectedEntity.physics.isTrigger ? '4 4' : undefined}
                      />
                    ) : selectedEntity.physics.shape === 'capsule' ? (
                      <rect
                        x={60 - Math.min(42, selectedEntity.physics.width / 2)}
                        y={60 - Math.min(46, selectedEntity.physics.height / 2)}
                        width={Math.min(84, selectedEntity.physics.width)}
                        height={Math.min(92, selectedEntity.physics.height)}
                        rx={Math.min(42, selectedEntity.physics.width / 2)}
                        fill="rgba(34,211,238,0.14)"
                        stroke={selectedEntity.physics.isTrigger ? '#f59e0b' : '#22d3ee'}
                        strokeWidth="2.5"
                        strokeDasharray={selectedEntity.physics.isTrigger ? '4 4' : undefined}
                      />
                    ) : (
                      <rect
                        x={60 - Math.min(46, selectedEntity.physics.width / 2)}
                        y={60 - Math.min(46, selectedEntity.physics.height / 2)}
                        width={Math.min(92, selectedEntity.physics.width)}
                        height={Math.min(92, selectedEntity.physics.height)}
                        fill="rgba(34,211,238,0.14)"
                        stroke={selectedEntity.physics.isTrigger ? '#f59e0b' : '#22d3ee'}
                        strokeWidth="2.5"
                        strokeDasharray={selectedEntity.physics.isTrigger ? '4 4' : undefined}
                      />
                    )}
                  </svg>
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>

      {/* Save/Load Slots + MPAK7 Binary Cache Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-[#0f1623] border border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-emerald-400" />
              <span>Local Save / Load Slots (FNV-1a Verified)</span>
            </h3>
            <span className="font-mono text-xs text-slate-400">
              Active: Ch.{currentSnapshot.level} · {currentSnapshot.score} pts
            </span>
          </div>
          <div className="space-y-2">
            {(['slot_1', 'slot_2', 'slot_3'] as const).map((slotId, idx) => {
              const rec = slots[idx];
              return (
                <div
                  key={slotId}
                  className="rounded-xl bg-[#080c14] border border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <div className="text-xs font-bold text-white">
                      Slot {idx + 1} {rec ? `— ${rec.title}` : '— Empty'}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {rec
                        ? `Ch.${rec.level} · HP ${rec.hp}/${rec.maxHp} · ${rec.score} pts · #${rec.checksum}`
                        : 'Ready for instant mobile snapshot'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleSaveSlot(slotId)}
                      className="min-h-[40px] px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Save</span>
                    </button>
                    {rec && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleLoadSlot(slotId)}
                          className="min-h-[40px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-semibold text-xs flex items-center gap-1"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Load</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${slotId}`}
                          onClick={() => handleDeleteSlot(slotId)}
                          className="min-w-[40px] min-h-[40px] rounded-lg bg-red-950/60 hover:bg-red-900/70 border border-red-700/50 text-red-200 flex items-center justify-center"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 bg-[#0f1623] border border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Database className="w-4 h-4 text-cyan-400" />
              <span>MPAK7 Binary Asset Pool</span>
            </h3>
            <button
              type="button"
              onClick={() => setCacheStats(assetManager.getStats())}
              className="min-h-[36px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
            >
              Verify Pool
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl bg-[#080c14] border border-slate-800 p-3">
              <div className="text-slate-400">Pooled Entries</div>
              <div className="font-mono text-lg font-bold text-white mt-0.5">{cacheStats.totalCount}</div>
            </div>
            <div className="rounded-xl bg-[#080c14] border border-slate-800 p-3">
              <div className="text-slate-400">Hard Cap</div>
              <div className="font-mono text-lg font-bold text-cyan-300 mt-0.5">
                {Math.round(cacheStats.budgetBytes / (1024 * 1024))} MB
              </div>
            </div>
            <div className="rounded-xl bg-[#080c14] border border-slate-800 p-3">
              <div className="text-slate-400">Active Pool Bytes</div>
              <div className="font-mono text-sm font-bold text-emerald-300 mt-0.5">
                {(cacheStats.usedBytes / 1024).toFixed(1)} KB
              </div>
            </div>
            <div className="rounded-xl bg-[#080c14] border border-slate-800 p-3">
              <div className="text-slate-400">Pinned UI Assets</div>
              <div className="font-mono text-sm font-bold text-amber-300 mt-0.5">{cacheStats.pinnedCount}</div>
            </div>
          </div>
          <p className="text-xs text-slate-400">
            Core UI buttons, HP/XP progress bars, ground tiles, and base hero frames are pre-pooled into MPAK7 packets during boot with 280MB/300MB LRU eviction protection.
          </p>
        </div>
      </div>

      {/* Export (.json / RLE .mpak7 / Standalone HTML5) & Live Gameplay Asset Vault */}
      <div className="bg-[#0f1623] border border-slate-800 rounded-2xl p-3 sm:p-4 space-y-4 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Download className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Project Export &amp; Live Gameplay Asset Importer</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              2D Engine: PNG, SVG, WEBP · 3D Engine: GLB / GLTF 2.0 + Texture · Audio: OGG, WEBM, WAV, MP3
            </p>
          </div>
          <span className="text-xs text-slate-400 font-mono shrink-0">
            Offline Vault: {vaultAssets.length} item(s)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportProjectJson}
            className="min-h-[44px] px-3 sm:px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>Export Project JSON</span>
          </button>
          <button
            type="button"
            onClick={handleExportMpak7}
            className="min-h-[44px] px-3 sm:px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
            <span>Export RLE .MPAK7</span>
          </button>
          <button
            type="button"
            onClick={handleExportHtml5}
            className="min-h-[44px] px-3 sm:px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Export Playable HTML5</span>
          </button>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:ml-auto min-w-0">
            <select
              aria-label="Target Gameplay Slot"
              value={uploadTargetSlot}
              onChange={(e) => setUploadTargetSlot(e.target.value as LiveGameplaySlotId | 'auto' | 'none')}
              className="w-full sm:w-auto max-w-full min-w-0 min-h-[44px] rounded-xl bg-[#080c14] border border-slate-700 px-3 text-xs text-slate-100"
            >
              <option value="auto">Auto-Apply to Gameplay</option>
              {LIVE_GAMEPLAY_SLOTS.map((slot) => (
                <option key={slot.id} value={slot.id}>
                  Apply: {slot.label} ({slot.accepts})
                </option>
              ))}
              <option value="none">Store in Vault Only</option>
            </select>

            <input
              ref={fileInputRef}
              type="file"
              data-testid="vault-asset-upload"
              accept=".png,.svg,.webp,.jpg,.jpeg,.gif,.ktx2,.ogg,.webm,.wav,.mp3,.glb,.gltf,.obj,.json,.mpak7,.tscn,.godot,.unity,.prefab,.uproject,.t3d,.tmj,.tmx,.c3proj,.rpy,.lua"
              onChange={(ev) => void handleImportFiles(ev)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-emerald-950/80 hover:bg-emerald-900 border border-emerald-500/40 text-emerald-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span>Upload Game Asset</span>
            </button>
          </div>
        </div>

        {/* Active Gameplay Slot Bindings Overview */}
        <div className="rounded-xl bg-[#080c14] border border-slate-800 p-3 space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Active Live Gameplay Asset Slots
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            {LIVE_GAMEPLAY_SLOTS.map((slot) => {
              const active = liveBindings[slot.id];
              return (
                <div
                  key={slot.id}
                  className={`rounded-xl border px-2.5 py-2 text-xs flex flex-col justify-between gap-1 min-w-0 ${
                    active ? 'bg-emerald-950/35 border-emerald-500/45' : 'bg-[#0f1623] border-slate-800/90'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-bold text-slate-200 truncate">{slot.label}</span>
                    {active && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 truncate">
                    {active
                      ? `${active.assetId} (${active.mime.split('/')[1] || active.mime})`
                      : slot.accepts}
                  </div>
                  {active && (
                    <button
                      type="button"
                      onClick={() => liveAssetBridge.clearSlot(slot.id)}
                      className="mt-0.5 min-h-[28px] text-[11px] font-semibold text-rose-300 hover:text-rose-200 text-left cursor-pointer"
                    >
                      Reset to Default
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Inline Asset Preview Banner */}
        {previewInfo && (
          <div className="rounded-xl bg-[#080c14] border border-cyan-500/40 p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {previewInfo.mime.startsWith('image/') ? (
                <img
                  src={previewInfo.url}
                  alt={previewInfo.id}
                  className="w-16 h-16 object-contain rounded-lg bg-slate-900 border border-slate-700 shrink-0"
                />
              ) : previewInfo.mime.startsWith('audio/') ? (
                <div className="flex items-center gap-2 min-w-0">
                  <Volume2 className="w-5 h-5 text-cyan-300 shrink-0" />
                  <audio controls src={previewInfo.url} className="h-9 w-full max-w-[210px]" />
                </div>
              ) : (
                <Box className="w-10 h-10 text-amber-300 shrink-0" />
              )}
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">{previewInfo.id}</div>
                <div className="text-[11px] font-mono text-cyan-300 truncate">{previewInfo.mime}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (previewInfo.url) URL.revokeObjectURL(previewInfo.url);
                setPreviewInfo(null);
              }}
              className="min-h-[36px] px-3 rounded-lg bg-slate-800 text-xs text-slate-200 cursor-pointer"
            >
              Close Preview
            </button>
          </div>
        )}

        {/* Vault Asset Cards with Apply-to-Gameplay & Delete */}
        {vaultAssets.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
            {vaultAssets.map((va) => {
              const compatibleSlots = LIVE_GAMEPLAY_SLOTS.filter((s) => isAssetCompatibleWithSlot(va, s.id));
              return (
                <div
                  key={va.id}
                  className="rounded-xl bg-[#080c14] border border-slate-800 p-3 text-xs space-y-2 min-w-0"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-200 truncate">{va.id}</div>
                      <div className="text-[11px] font-mono text-slate-400 truncate">
                        {va.mime} · {(va.bytes / 1024).toFixed(1)} KB
                        {va.width && va.height ? ` · ${va.width}x${va.height}` : ''}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono text-emerald-300 shrink-0">#{va.checksum}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(va.kind === 'image' || va.kind === 'audio') && (
                      <button
                        type="button"
                        onClick={() => void handlePreviewAsset(va)}
                        className="min-h-[38px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Preview</span>
                      </button>
                    )}
                    {compatibleSlots.length > 0 && (
                      <select
                        aria-label={`Apply ${va.id} to gameplay slot`}
                        defaultValue=""
                        onChange={(ev) => {
                          const val = ev.target.value as LiveGameplaySlotId | '';
                          ev.target.value = '';
                          if (val) void handleAssignSlot(va.id, val);
                        }}
                        className="flex-1 min-w-0 max-w-full min-h-[38px] rounded-lg bg-emerald-950/60 border border-emerald-500/40 px-2 text-[11px] font-semibold text-emerald-200"
                      >
                        <option value="">Apply to Gameplay...</option>
                        {compatibleSlots.map((slot) => (
                          <option key={slot.id} value={slot.id}>
                            {slot.label}
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      aria-label={`Delete ${va.id}`}
                      onClick={() => void handleDeleteVaultAsset(va.id)}
                      className="min-w-[38px] min-h-[38px] rounded-lg bg-red-950/60 hover:bg-red-900/70 border border-red-700/50 text-red-200 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Asset Reference Search & 1-Click Live Gameplay Applier */}
      <div className="bg-[#0f1623] border border-slate-800 rounded-2xl p-3 sm:p-4 space-y-4 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Search className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>Asset Reference Library &amp; 1-Click Live Applier</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Search 2D SVG sprites, low-poly GLB 2.0 3D models, tile textures, and WAV audio — apply directly to active gameplay.
            </p>
          </div>
          <span className="font-mono text-xs text-cyan-300">
            {filteredReferences.length} / {searchAssetReferences('', 'all').length} ready
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Search Game Asset References"
              data-testid="asset-ref-search"
              value={refQuery}
              onChange={(e) => setRefQuery(e.target.value)}
              placeholder="Search knight, cyber, slime, backdrop, glb, obelisk, bgm, slash..."
              className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-[#080c14] border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
            />
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {(
              [
                { id: 'all', label: 'All' },
                { id: '2d', label: '2D Sprites' },
                { id: '3d', label: '3D GLB/Tex' },
                { id: 'audio', label: 'Audio' },
              ] as const
            ).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setRefCategory(cat.id)}
                className={`min-h-[44px] px-3 rounded-xl border text-xs font-bold whitespace-nowrap cursor-pointer ${
                  refCategory === cat.id
                    ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                    : 'bg-[#080c14] border-slate-700 text-slate-300 hover:border-slate-500'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {filteredReferences.map((item) => {
            const isBound = liveBindings[item.slotId]?.assetId === item.filename.replace(/\.[^.]+$/, '');
            const previewUrl = getReferencePreviewSvgDataUrl(item);
            return (
              <div
                key={item.id}
                className={`rounded-xl border p-3 flex flex-col justify-between gap-2.5 min-w-0 ${
                  isBound ? 'bg-emerald-950/30 border-emerald-500/50' : 'bg-[#080c14] border-slate-800'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <img
                    src={previewUrl}
                    alt={item.title}
                    className="w-12 h-12 rounded-lg bg-[#0f1623] border border-slate-700 object-contain shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-white truncate">{item.title}</div>
                    <div className="text-[11px] font-mono text-cyan-300 truncate">
                      {item.formatLabel} → {item.slotId}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">{item.description}</div>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
                  <span className="text-[10px] font-mono text-slate-400 truncate">{item.polyBudgetLabel}</span>
                  <button
                    type="button"
                    data-testid={`apply-ref-${item.id}`}
                    disabled={applyingRefId === item.id}
                    onClick={() => void handleApplyReference(item.id)}
                    className={`min-h-[38px] px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer ${
                      isBound
                        ? 'bg-emerald-600 text-white'
                        : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{applyingRefId === item.id ? 'Applying...' : isBound ? 'Active Live' : 'Apply Live'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Compiled Optimized Archive Bundles (public/assets/optimized — -88.6% mobile footprint) */}
        <div className="rounded-xl bg-[#080c14] border border-cyan-500/30 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                Compiled Archive Packs (`public/assets/optimized`)
              </div>
              <div className="text-[11px] text-slate-400">
                {OPTIMIZED_ARCHIVE_REPORT_SUMMARY.scannedFiles} raw assets packed into{' '}
                {OPTIMIZED_ARCHIVE_REPORT_SUMMARY.atlasPages} atlas pages, decimated LOD meshes &amp; 4-bit ADPCM / Note-IR (−
                {OPTIMIZED_ARCHIVE_REPORT_SUMMARY.footprintReductionPct}% RAM).
              </div>
            </div>
            <span className="font-mono text-[11px] px-2 py-1 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-emerald-300">
              {(OPTIMIZED_ARCHIVE_REPORT_SUMMARY.rawBytes / (1024 * 1024)).toFixed(1)} MB →{' '}
              {(OPTIMIZED_ARCHIVE_REPORT_SUMMARY.optimizedBytes / (1024 * 1024)).toFixed(2)} MB
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {OPTIMIZED_ARCHIVE_CATALOG.map((pack) => {
              const targetSlot = liveBindings[pack.slotId];
              const isBound = targetSlot?.assetId === pack.outputFilename.replace(/\.[^.]+$/, '');
              return (
                <div
                  key={pack.id}
                  className={`rounded-xl border p-2.5 text-xs flex flex-col justify-between gap-2 min-w-0 ${
                    isBound ? 'bg-emerald-950/30 border-emerald-500/50' : 'bg-[#0f1623] border-slate-800'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">{pack.title}</div>
                    <div className="text-[11px] font-mono text-amber-300 truncate">{pack.codecLabel}</div>
                    <div className="text-[10px] text-slate-400 truncate mt-0.5">{pack.summaryStats}</div>
                  </div>
                  <button
                    type="button"
                    data-testid={`apply-opt-${pack.id}`}
                    disabled={applyingRefId === pack.id}
                    onClick={() => void handleApplyOptimizedPack(pack.id)}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                      isBound ? 'bg-emerald-600 text-white' : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{applyingRefId === pack.id ? 'Decoding...' : isBound ? 'Active Live' : `Apply → ${pack.slotId}`}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Curated Open CC0 Asset Reference Hubs */}
        <div className="rounded-xl bg-[#080c14] border border-slate-800 p-3 space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
            External CC0 Asset Reference Libraries (Upload Downloaded PNG/SVG/WEBP/GLB/OGG/WEBM Above)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            {OPEN_CC0_REFERENCE_HUBS.map((hub) => (
              <a
                key={hub.id}
                href={hub.url}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-xl bg-[#0f1623] hover:border-cyan-400/60 border border-slate-800 p-2.5 text-xs flex flex-col justify-between gap-1 min-w-0"
              >
                <div className="flex items-center justify-between gap-1 font-bold text-cyan-300">
                  <span className="truncate">{hub.name}</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                </div>
                <div className="text-[10px] font-mono text-amber-300 truncate">{hub.formats}</div>
                <div className="text-[11px] text-slate-400 line-clamp-2">{hub.searchTip}</div>
              </a>
            ))}
          </div>
        </div>
      </div>

      {/* Universal Popular Game Engine Project Importer */}
      <div className="bg-[#0f1623] border border-slate-800 rounded-2xl p-3 sm:p-4 space-y-4 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <FolderGit2 className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Universal Game Engine Project Importer (Continue &amp; Develop Here)</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Import scenes &amp; project files from Godot, Unity, Unreal, RPG Maker, GDevelop, Construct 3, Tiled, Ren&apos;Py, LÖVE2D, Phaser, or Mungil.
            </p>
          </div>
          <div>
            <input
              ref={projectImportInputRef}
              type="file"
              data-testid="engine-project-upload"
              accept=".json,.mpak7,.tscn,.godot,.unity,.prefab,.asset,.uproject,.t3d,.tmj,.tmx,.c3proj,.rpy,.lua"
              onChange={(ev) => void handleImportExternalProject(ev)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => projectImportInputRef.current?.click()}
              className="min-h-[44px] px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span>Import Engine Project</span>
            </button>
          </div>
        </div>

        {/* Quick 1-Click Sample Engine Imports */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-400">Quick Sample Import:</span>
          {SAMPLE_ENGINE_PROJECT_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              data-testid={`import-sample-${tpl.id}`}
              onClick={() => handleImportSampleProject(tpl.id)}
              className="min-h-[40px] px-3 rounded-xl bg-[#080c14] hover:border-amber-400/60 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[10px]">
                {tpl.engineBadge}
              </span>
              <span>{tpl.label}</span>
            </button>
          ))}
        </div>

        {lastImportedProject && (
          <div
            data-testid="imported-project-banner"
            className="rounded-xl bg-emerald-950/35 border border-emerald-500/45 p-3 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="min-w-0 space-y-1">
              <div className="text-xs font-bold text-emerald-200">
                {lastImportedProject.engineLabel} ({lastImportedProject.sourceFormat}) → &ldquo;
                {lastImportedProject.projectDocument.title}&rdquo;
              </div>
              <div className="text-[11px] font-mono text-slate-300">
                {lastImportedProject.stats.total} entities ({lastImportedProject.stats.enemies} enemies,{' '}
                {lastImportedProject.stats.platforms} platforms) · Mode: {lastImportedProject.preferredDimension} · #
                {lastImportedProject.projectDocument.checksum}
              </div>
              {lastImportedProject.warnings.length > 0 && (
                <div className="text-[11px] text-amber-200">{lastImportedProject.warnings.join(' · ')}</div>
              )}
            </div>
            {onImportEngineProject && (
              <button
                type="button"
                onClick={() => onImportEngineProject(lastImportedProject, true)}
                className="min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Play Imported Scene</span>
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {SUPPORTED_ENGINE_FORMATS.map((fmt) => (
            <div
              key={fmt.id}
              className="rounded-xl bg-[#080c14] border border-slate-800 px-2.5 py-2 text-xs min-w-0"
            >
              <div className="font-bold text-slate-200 truncate">{fmt.label}</div>
              <div className="text-[11px] font-mono text-slate-400 truncate">{fmt.extensions}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

