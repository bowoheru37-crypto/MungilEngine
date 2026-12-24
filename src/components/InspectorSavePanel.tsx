import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Circle,
  CheckCircle2,
  Cloud,
  CloudOff,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderGit2,
  Grid,
  HardDrive,
  Layers,
  LogIn,
  LogOut,
  Magnet,
  PaintBucket,
  Paintbrush,
  Play,
  Redo2,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sliders,
  Smartphone,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  Volume2,
} from 'lucide-react';
import { AccountAiKeysCard } from './AccountAiKeysCard';
import {
  GRID_PRESET_SIZES,
  WORLD_SNAP_BOUNDS,
  alignEntitiesToSelectedAxis,
  alignEntityToStage,
  distributeEntitiesHorizontally,
  snapAllEntitiesToGrid,
  snapEntityToGrid,
  snapScalarToGrid,
  type StageAlignmentAnchor,
} from '../game/inspectorGrid';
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
import { triggerBlobDownload } from '../engine/runtime/domUtils';
import {
  LEVEL_TILE_BRUSHES,
  createLevelHistory,
  createPresetLevelTilemap,
  floodFillTiles,
  paintTileCell,
  pushLevelHistory,
  redoLevelHistory,
  summarizeLevelTilemap,
  toggleLayerVisibility,
  undoLevelHistory,
  type LevelEditorHistory,
  type LevelLayerId,
  type LevelPresetId,
  type LevelRuntimeBindResult,
} from '../engine/runtime/levelEditor';
import type { Tilemap2D } from '../engine/runtime/tilemap2d';
import {
  cloudSaveManager,
  type CloudSaveSettings,
  type CloudSaveSyncSnapshot,
} from '../engine/cloudSaveSync';
import { signInWithGoogleForCloudSave, signOutFromCloudSave } from '../engine/firebaseClient';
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
  ArtStyleId,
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
  onUpdateEntities?: (updated: SceneEntityNode[]) => void;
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
  onImportEngineProject?: (result: Extract<EngineImportResult, { ok: true }>, switchToPlay?: boolean) => void | Promise<void>;
  playerSettings?: CloudSaveSettings;
  onUpdatePlayerSettings?: (partial: Partial<CloudSaveSettings>) => void;
  levelTilemap?: Tilemap2D;
  onChangeLevelTilemap?: (map: Tilemap2D) => void;
  onBindTilemapToRuntime?: (map: Tilemap2D, switchToPlay?: boolean) => LevelRuntimeBindResult;
}

type InspectorSubTab = 'scene' | 'level' | 'saves' | 'import';

const PRESET_LIST: PhysicsPresetId[] = ['Default', 'Bouncy', 'Heavy', 'Ghost', 'Slippery'];
const SHAPE_LIST: Array<{ id: CollisionShapeKind; label: string }> = [
  { id: 'aabb', label: 'AABB Box' },
  { id: 'circle', label: 'Circle' },
  { id: 'capsule', label: 'Capsule' },
];

export const InspectorSavePanel: React.FC<InspectorSavePanelProps> = ({
  entities,
  selectedEntityId,
  onSelectEntity,
  onUpdateEntity,
  onUpdateEntities,
  onApplyPreset,
  currentSnapshot,
  onLoadSnapshot,
  onImportEngineProject,
  playerSettings,
  onUpdatePlayerSettings,
  levelTilemap,
  onChangeLevelTilemap,
  onBindTilemapToRuntime,
}) => {
  const [subTab, setSubTab] = useState<InspectorSubTab>('scene');
  const [levelHistory, setLevelHistory] = useState<LevelEditorHistory>(() =>
    createLevelHistory(levelTilemap ?? createPresetLevelTilemap('courtyard'))
  );
  const [activeLayer, setActiveLayer] = useState<LevelLayerId>('solid');
  const [activeBrushId, setActiveBrushId] = useState<number>(1);
  const [levelTool, setLevelTool] = useState<'brush' | 'fill'>('brush');
  const [isPaintingGrid, setIsPaintingGrid] = useState(false);
  const [gridSnapEnabled, setGridSnapEnabled] = useState(true);
  const [showVisualGrid, setShowVisualGrid] = useState(true);
  const [gridSize, setGridSize] = useState<number>(32);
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
  const [cloudSnap, setCloudSnap] = useState<CloudSaveSyncSnapshot>(() => cloudSaveManager.getSnapshot());
  const [cloudAuthBusy, setCloudAuthBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const projectImportInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const unsubCloud = cloudSaveManager.subscribe(() => setCloudSnap(cloudSaveManager.getSnapshot()));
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
      unsubCloud();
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

  useEffect(() => {
    if (!levelTilemap) return;
    setLevelHistory((prev) => (prev.present === levelTilemap ? prev : createLevelHistory(levelTilemap)));
  }, [levelTilemap]);

  useEffect(() => {
    if (!isPaintingGrid) return;
    const stopPainting = () => setIsPaintingGrid(false);
    window.addEventListener('pointerup', stopPainting);
    window.addEventListener('pointercancel', stopPainting);
    return () => {
      window.removeEventListener('pointerup', stopPainting);
      window.removeEventListener('pointercancel', stopPainting);
    };
  }, [isPaintingGrid]);

  const currentTilemap = levelHistory.present;
  const levelSummary = useMemo(() => summarizeLevelTilemap(currentTilemap), [currentTilemap]);

  const commitLevelMap = (nextMap: Tilemap2D) => {
    setLevelHistory((prev) => pushLevelHistory(prev, nextMap));
    onChangeLevelTilemap?.(nextMap);
  };

  const applyCellAction = (col: number, row: number) => {
    const nextMap =
      levelTool === 'fill'
        ? floodFillTiles(currentTilemap, activeLayer, col, row, activeBrushId)
        : paintTileCell(currentTilemap, activeLayer, col, row, activeBrushId);
    if (nextMap !== currentTilemap) {
      commitLevelMap(nextMap);
    }
  };

  const handleSelectBrush = (brushId: number) => {
    setActiveBrushId(brushId);
    const brush = LEVEL_TILE_BRUSHES.find((b) => b.id === brushId);
    if (brush && brush.id !== 0) {
      setActiveLayer(brush.defaultLayer);
    }
  };

  const handleLoadLevelPreset = (preset: LevelPresetId) => {
    const next = createPresetLevelTilemap(preset);
    commitLevelMap(next);
    setStatusMsg(`Loaded "${preset}" level preset.`);
  };

  const handleBindCurrentTilemap = (switchToPlay = false) => {
    if (!onBindTilemapToRuntime) return;
    const res = onBindTilemapToRuntime(currentTilemap, switchToPlay);
    setStatusMsg(
      `Bound ${res.boundZones.length} runtime zones (${res.solidRuns} solid · ${res.oneWayRuns} ledge · ${res.hazardRuns} hazard)${res.truncated ? ' [capped at 48]' : ''}.`
    );
  };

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
      setStatusMsg(`Saved to ${slotId} (#${res.record.checksum})`);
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
    setStatusMsg(`Loaded ${slotId} (${rec.title})`);
  };

  const commitBatchUpdate = (updatedList: SceneEntityNode[], message: string) => {
    if (onUpdateEntities) {
      onUpdateEntities(updatedList);
    } else {
      for (const item of updatedList) {
        onUpdateEntity(item);
      }
    }
    setStatusMsg(message);
  };

  const handleCoordChange = (axis: 'x' | 'y', rawVal: string) => {
    if (!selectedEntity) return;
    const parsed = Number(rawVal);
    if (!Number.isFinite(parsed)) return;
    const min = axis === 'x' ? WORLD_SNAP_BOUNDS.minX : WORLD_SNAP_BOUNDS.minY;
    const max = axis === 'x' ? WORLD_SNAP_BOUNDS.maxX : WORLD_SNAP_BOUNDS.maxY;
    const nextVal = gridSnapEnabled
      ? snapScalarToGrid(parsed, gridSize, min, max)
      : Math.max(min, Math.min(max, Math.round(parsed)));
    onUpdateEntity({
      ...selectedEntity,
      [axis]: nextVal,
    });
  };

  const handleSnapSelected = () => {
    if (!selectedEntity) return;
    const snapped = snapEntityToGrid(selectedEntity, gridSize);
    onUpdateEntity(snapped);
    setStatusMsg(`Snapped ${selectedEntity.name} -> (${snapped.x}, ${snapped.y}) on ${gridSize}px grid`);
  };

  const handleSnapAll = () => {
    if (entities.length === 0) return;
    const snapped = snapAllEntitiesToGrid(entities, gridSize);
    commitBatchUpdate(snapped, `Snapped ${snapped.length} entities to ${gridSize}px grid`);
  };

  const handleAlignSelectedStage = (anchor: StageAlignmentAnchor, label: string) => {
    if (!selectedEntity) return;
    const aligned = alignEntityToStage(
      selectedEntity,
      anchor,
      gridSnapEnabled ? gridSize : undefined
    );
    onUpdateEntity(aligned);
    setStatusMsg(`Aligned ${selectedEntity.name} (${label}) -> (${aligned.x}, ${aligned.y})`);
  };

  const handleDistributeX = () => {
    if (entities.length < 2) return;
    const distributed = distributeEntitiesHorizontally(
      entities,
      gridSnapEnabled ? gridSize : undefined
    );
    commitBatchUpdate(distributed, `Distributed ${distributed.length} entities across stage`);
  };

  const handleAlignAllAxis = (axis: 'x' | 'y') => {
    if (!selectedEntity || entities.length < 2) return;
    const aligned = alignEntitiesToSelectedAxis(
      entities,
      selectedEntity.id,
      axis,
      gridSnapEnabled ? gridSize : undefined
    );
    commitBatchUpdate(
      aligned,
      `Aligned ${aligned.length} entities to ${axis.toUpperCase()} = ${axis === 'x' ? selectedEntity.x : selectedEntity.y}`
    );
  };

  const handleGridStageClick = (ev: React.MouseEvent<SVGSVGElement>) => {
    if (!selectedEntity) return;
    const rect = ev.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const rawX = ((ev.clientX - rect.left) / rect.width) * WORLD_SNAP_BOUNDS.maxX;
    const rawY = ((ev.clientY - rect.top) / rect.height) * WORLD_SNAP_BOUNDS.maxY;
    const nextX = gridSnapEnabled
      ? snapScalarToGrid(rawX, gridSize, WORLD_SNAP_BOUNDS.minX, WORLD_SNAP_BOUNDS.maxX)
      : Math.max(WORLD_SNAP_BOUNDS.minX, Math.min(WORLD_SNAP_BOUNDS.maxX, Math.round(rawX)));
    const nextY = gridSnapEnabled
      ? snapScalarToGrid(rawY, gridSize, WORLD_SNAP_BOUNDS.minY, WORLD_SNAP_BOUNDS.maxY)
      : Math.max(WORLD_SNAP_BOUNDS.minY, Math.min(WORLD_SNAP_BOUNDS.maxY, Math.round(rawY)));
    onUpdateEntity({ ...selectedEntity, x: nextX, y: nextY });
    setStatusMsg(
      `${gridSnapEnabled ? 'Snapped' : 'Placed'} ${selectedEntity.name} at (${nextX}, ${nextY})`
    );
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
    setStatusMsg(`Exported .mpak7 (${raw.byteLength}B -> ${packet.byteLength}B)`);
  };

  const handleExportHtml5 = () => {
    const res = buildPlayableHtml5Export({
      title: currentSnapshot.title,
      styleId: currentSnapshot.styleId as ArtStyleId,
      tilemap: levelHistory.present,
      eco30Fps: true,
      embedSprites: true,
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
    setStatusMsg(`Exported HTML5 (${(res.bytes / 1024).toFixed(1)} KB)`);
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
    setStatusMsg(`Applied "${res.item.title}" -> ${slotLabel}`);
  };

  const handleApplyOptimizedPack = async (packId: string) => {
    setApplyingRefId(packId);
    const res = await fetchAndApplyOptimizedArchiveItem(packId);
    setApplyingRefId(null);
    if (!res.ok) {
      setStatusMsg(`Pack load failed: ${res.error}`);
      return;
    }
    const updatedList = await localAssetVault.listMeta();
    setVaultAssets(updatedList);
    setCacheStats(assetManager.getStats());
    const slotLabel = LIVE_GAMEPLAY_SLOTS.find((s) => s.id === res.slotApplied)?.label ?? res.slotApplied;
    setStatusMsg(`Decoded "${res.item.title}" -> ${slotLabel}`);
  };

  const applyImportedProjectResult = async (
    result: Extract<EngineImportResult, { ok: true }>,
    switchToPlay = false,
  ): Promise<boolean> => {
    if (!onImportEngineProject) {
      setStatusMsg('Project import handler is unavailable; project was not applied.');
      return false;
    }
    try {
      await onImportEngineProject(result, switchToPlay);
      setLastImportedProject(result);
      setStatusMsg(result.summary);
      return true;
    } catch (error) {
      const reason = error instanceof Error ? error.message.slice(0, 140) : 'PROJECT_IMPORT_COMMIT_FAILED';
      setStatusMsg('Project import was not applied: ' + reason);
      return false;
    }
  };
  const handleImportExternalProject = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await importExternalEngineProjectFile(file);
    if (!res.ok) {
      setStatusMsg(`Import rejected: ${res.error}`);
      return;
    }
    await applyImportedProjectResult(res);
  };

  const handleImportSampleProject = async (sampleId: string) => {
    const tpl = SAMPLE_ENGINE_PROJECT_TEMPLATES.find((t) => t.id === sampleId);
    if (!tpl) return;
    const bytes = new TextEncoder().encode(tpl.content);
    const res = importExternalEngineProjectBytes(bytes, tpl.filename);
    if (!res.ok) {
      setStatusMsg(`Sample import failed: ${res.error}`);
      return;
    }
    await applyImportedProjectResult(res);
  };

  const handleImportFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const file = files[0];
    e.target.value = '';

    const lower = file.name.toLowerCase();
    if (lower.endsWith('.mungil-bundle.zip')) {
      const bundleRes = await importExternalEngineProjectFile(file);
      if (!bundleRes.ok) {
        setStatusMsg(`Import rejected: ${bundleRes.error}`);
        return;
      }
      await applyImportedProjectResult(bundleRes);
      return;
    }

    if (/\.(tscn|godot|unity|prefab|asset|uproject|t3d|tmj|tmx|c3proj|rpy|lua|mpak7|zip)$/.test(lower)) {
      const projRes = await importExternalEngineProjectFile(file);
      if (projRes.ok) {
        await applyImportedProjectResult(projRes);
        return;
      }
    }

    if (lower.endsWith('.json')) {
      const extRes = await importExternalEngineProjectFile(file);
      if (extRes.ok) {
        await applyImportedProjectResult(extRes);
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
            setStatusMsg(`Loaded snapshot ${inspected.asset.id}`);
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
      : 'Vault';
    setStatusMsg(`Verified ${res.asset.id} -> ${slotLabel}`);
  };

  const handleAssignSlot = async (assetId: string, slotId: LiveGameplaySlotId) => {
    const res = await liveAssetBridge.assignVaultAssetToSlot(assetId, slotId);
    if (!res.ok) {
      setStatusMsg(`Cannot apply: ${res.error}`);
      return;
    }
    const slotLabel = LIVE_GAMEPLAY_SLOTS.find((s) => s.id === slotId)?.label ?? slotId;
    setStatusMsg(`Applied ${assetId} -> ${slotLabel}`);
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
    setStatusMsg(`Removed ${assetId}`);
  };

  return (
    <div className="h-full overflow-y-auto overflow-x-hidden p-3 sm:p-5 max-w-6xl mx-auto space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
          <Sliders className="w-5 h-5 text-amber-500" />
          <span>Scene &amp; Storage</span>
        </h2>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101725] p-1" role="tablist" aria-label="Scene workspace">
            {(
              [
                { id: 'scene', label: 'Scene' },
                { id: 'level', label: 'Map / Level' },
                { id: 'saves', label: 'Saves & Export' },
                { id: 'import', label: 'Import & Assets' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={subTab === tab.id}
                onClick={() => setSubTab(tab.id)}
                className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  subTab === tab.id
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {!isInstalled && installPrompt && (
            <button
              type="button"
              onClick={() => void installPrompt.prompt()}
              className="min-h-[44px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Smartphone className="w-4 h-4" />
              <span>Install App</span>
            </button>
          )}
          {!isInstalled && !installPrompt && isIos && (
            <span className="text-[11px] text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1">
              Share → Add to Home Screen
            </span>
          )}
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
          {statusMsg}
        </div>
      )}

      {subTab === 'level' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101725]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-emerald-500" />
                <h3 className="text-sm font-bold">Tilemap Level Tools</h3>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                  {levelHistory.past.length}/{levelHistory.future.length}
                </span>
                <button
                  type="button"
                  disabled={levelHistory.past.length === 0}
                  onClick={() => {
                    const next = undoLevelHistory(levelHistory);
                    setLevelHistory(next);
                    onChangeLevelTilemap?.(next.present);
                  }}
                  aria-label="Undo tile edit"
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Undo2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={levelHistory.future.length === 0}
                  onClick={() => {
                    const next = redoLevelHistory(levelHistory);
                    setLevelHistory(next);
                    onChangeLevelTilemap?.(next.present);
                  }}
                  aria-label="Redo tile edit"
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Redo2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setLevelTool('brush')}
                className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                  levelTool === 'brush'
                    ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                    : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-300'
                }`}
              >
                <Paintbrush className="h-3.5 w-3.5" /> Brush
              </button>
              <button
                type="button"
                onClick={() => setLevelTool('fill')}
                className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                  levelTool === 'fill'
                    ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                    : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-300'
                }`}
              >
                <PaintBucket className="h-3.5 w-3.5" /> Flood Fill
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Tile Brushes</div>
              <div className="grid grid-cols-2 gap-1.5">
                {LEVEL_TILE_BRUSHES.map((brush) => (
                  <button
                    key={brush.id}
                    type="button"
                    onClick={() => handleSelectBrush(brush.id)}
                    className={`flex min-h-10 items-center gap-2 rounded-xl border px-2.5 text-left text-xs font-semibold transition cursor-pointer ${
                      activeBrushId === brush.id
                        ? 'border-amber-500 bg-amber-500/15 text-amber-900 dark:text-amber-100'
                        : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-300'
                    }`}
                  >
                    <span className={`h-3.5 w-3.5 shrink-0 rounded border ${brush.swatchClass}`} />
                    <span className="truncate">{brush.shortLabel}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Collision Layers</div>
              {(['solid', 'oneway', 'hazard'] as const).map((layerId) => {
                const layer = currentTilemap.layers.find((l) => l.id === layerId);
                const visible = layer?.visible !== false;
                return (
                  <div key={layerId} className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setActiveLayer(layerId)}
                      className={`flex min-h-10 flex-1 items-center justify-between rounded-xl border px-3 text-xs font-semibold capitalize cursor-pointer ${
                        activeLayer === layerId
                          ? 'border-cyan-500 bg-cyan-500/15 text-cyan-800 dark:text-cyan-200'
                          : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-300'
                      }`}
                    >
                      <span>{layerId === 'oneway' ? 'One-Way Ledge' : layerId}</span>
                      <span className="font-mono text-[10px] text-slate-500">
                        {layer ? layer.tiles.filter((t) => t > 0).length : 0}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Toggle ${layerId} visibility`}
                      onClick={() => commitLevelMap(toggleLayerVisibility(currentTilemap, layerId))}
                      className="flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4 opacity-50" />}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Level Presets</div>
              <div className="grid grid-cols-2 gap-1.5">
                {(['courtyard', 'gauntlet', 'arena', 'empty'] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleLoadLevelPreset(preset)}
                    className="min-h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold capitalize text-slate-700 hover:border-amber-500 dark:border-slate-800 dark:bg-[#090d16] dark:text-slate-200 cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleBindCurrentTilemap(false)}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-500 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" /> Bind to Runtime
              </button>
              <button
                type="button"
                onClick={() => handleBindCurrentTilemap(true)}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400 cursor-pointer"
              >
                <Play className="h-3.5 w-3.5 fill-current" /> Play Level
              </button>
            </div>
          </div>

          <div className="lg:col-span-8 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#101725]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-900 dark:text-white">
                Visual Map Grid ({levelSummary.cols}×{levelSummary.rows})
              </span>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                <span>Solid: {levelSummary.solidTiles}</span>
                <span>Ledge: {levelSummary.oneWayTiles}</span>
                <span>Hazard: {levelSummary.hazardTiles}</span>
              </div>
            </div>

            <div
              className="grid grid-cols-[repeat(24,minmax(0,1fr))] gap-[1px] rounded-xl border border-slate-300 bg-slate-800 p-1.5 select-none touch-none dark:border-slate-700"
              role="grid"
              aria-label="24 by 14 level tilemap editor"
            >
              {Array.from({ length: currentTilemap.width * currentTilemap.height }, (_, idx) => {
                const col = idx % currentTilemap.width;
                const row = (idx - col) / currentTilemap.width;
                const solidLayer = currentTilemap.layers.find((l) => l.id === 'solid');
                const oneWayLayer = currentTilemap.layers.find((l) => l.id === 'oneway');
                const hazardLayer = currentTilemap.layers.find((l) => l.id === 'hazard');

                const solidVal = solidLayer?.visible !== false ? (solidLayer?.tiles[idx] ?? 0) : 0;
                const oneWayVal = oneWayLayer?.visible !== false ? (oneWayLayer?.tiles[idx] ?? 0) : 0;
                const hazardVal = hazardLayer?.visible !== false ? (hazardLayer?.tiles[idx] ?? 0) : 0;

                let cellClass = 'bg-slate-950/85 hover:bg-slate-800';
                if (hazardVal > 0) cellClass = 'bg-rose-600 hover:bg-rose-500';
                else if (oneWayVal > 0) cellClass = 'bg-cyan-500 hover:bg-cyan-400';
                else if (solidVal === 4) cellClass = 'bg-sky-400 hover:bg-sky-300';
                else if (solidVal > 0) cellClass = 'bg-emerald-600 hover:bg-emerald-500';

                return (
                  <button
                    key={idx}
                    type="button"
                    aria-label={`Tile ${col},${row}`}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      setIsPaintingGrid(true);
                      applyCellAction(col, row);
                    }}
                    onPointerEnter={() => {
                      if (isPaintingGrid && levelTool === 'brush') {
                        applyCellAction(col, row);
                      }
                    }}
                    className={`aspect-square w-full rounded-[2px] transition-colors cursor-crosshair ${cellClass}`}
                  />
                );
              })}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Tap or drag to paint tiles on the active layer. Click <strong>Bind to Runtime</strong> to compile merged collision zones directly into the playable world and save to your project document.
            </p>
          </div>
        </div>
      )}

      {subTab === 'scene' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 bg-white dark:bg-[#101725] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2">
            <div className="text-xs font-bold text-slate-500 dark:text-slate-400 mb-1">
              Entities ({entities.length})
            </div>
            {entities.map((ent) => (
              <button
                key={ent.id}
                type="button"
                onClick={() => onSelectEntity(ent.id)}
                className={`w-full min-h-[44px] rounded-xl px-3 py-2 border text-left flex items-center justify-between transition cursor-pointer ${
                  selectedEntity?.id === ent.id
                    ? 'bg-amber-500/15 border-amber-500 text-amber-900 dark:text-amber-100'
                    : 'bg-slate-50 dark:bg-[#090d16] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-600'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate">{ent.name}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    {ent.physics.preset} · {ent.physics.shape.toUpperCase()}
                  </div>
                </div>
                <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                  {ent.kind}
                </span>
              </button>
            ))}
          </div>

          <div className="lg:col-span-8 bg-white dark:bg-[#101725] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-4">
            {selectedEntity && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">{selectedEntity.name}</h3>
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                      {selectedEntity.id} · {selectedEntity.physics.preset}
                    </div>
                  </div>
                  <label className="flex items-center gap-2 min-h-[44px] text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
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
                    <span>Trigger Only</span>
                  </label>
                </div>

                {/* Transform, Visual Grid Snapping & Alignment Tools */}
                <div className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-3 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={gridSnapEnabled}
                        data-testid="grid-snap-toggle"
                        onClick={() => setGridSnapEnabled((v) => !v)}
                        className={`min-h-[38px] px-3 rounded-lg border text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                          gridSnapEnabled
                            ? 'bg-amber-500 border-amber-400 text-slate-950'
                            : 'bg-white dark:bg-[#101725] border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <Magnet className="w-3.5 h-3.5" />
                        <span>Grid Snap: {gridSnapEnabled ? 'ON' : 'OFF'}</span>
                      </button>

                      <button
                        type="button"
                        aria-pressed={showVisualGrid}
                        data-testid="visual-grid-toggle"
                        onClick={() => setShowVisualGrid((v) => !v)}
                        className={`min-h-[38px] px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                          showVisualGrid
                            ? 'bg-cyan-500/15 border-cyan-500/60 text-cyan-800 dark:text-cyan-200'
                            : 'bg-white dark:bg-[#101725] border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <Grid className="w-3.5 h-3.5" />
                        <span>Visual Grid</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <label htmlFor="inspector-grid-size" className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Step
                      </label>
                      <select
                        id="inspector-grid-size"
                        aria-label="Grid spacing in pixels"
                        data-testid="grid-size-select"
                        value={gridSize}
                        onChange={(e) => setGridSize(Number(e.target.value) || 32)}
                        className="min-h-[38px] rounded-lg bg-white dark:bg-[#101725] border border-slate-300 dark:border-slate-700 px-2.5 text-xs font-mono tabular-nums text-slate-900 dark:text-white"
                      >
                        {GRID_PRESET_SIZES.map((sz) => (
                          <option key={sz} value={sz}>
                            {sz}px
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
                    <div className="xl:col-span-5 space-y-2.5">
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <label htmlFor="entity-pos-x" className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                            X (px)
                          </label>
                          <input
                            id="entity-pos-x"
                            data-testid="entity-x-input"
                            type="number"
                            min={0}
                            max={960}
                            step={gridSnapEnabled ? gridSize : 1}
                            value={selectedEntity.x}
                            onChange={(e) => handleCoordChange('x', e.target.value)}
                            className="w-full min-h-[40px] rounded-lg bg-white dark:bg-[#101725] border border-slate-300 dark:border-slate-700 px-2.5 font-mono tabular-nums text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label htmlFor="entity-pos-y" className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                            Y (px)
                          </label>
                          <input
                            id="entity-pos-y"
                            data-testid="entity-y-input"
                            type="number"
                            min={0}
                            max={540}
                            step={gridSnapEnabled ? gridSize : 1}
                            value={selectedEntity.y}
                            onChange={(e) => handleCoordChange('y', e.target.value)}
                            className="w-full min-h-[40px] rounded-lg bg-white dark:bg-[#101725] border border-slate-300 dark:border-slate-700 px-2.5 font-mono tabular-nums text-slate-900 dark:text-white"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          data-testid="snap-selected-btn"
                          onClick={handleSnapSelected}
                          className="min-h-[38px] px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                        >
                          Snap Selected
                        </button>
                        <button
                          type="button"
                          data-testid="snap-all-btn"
                          onClick={handleSnapAll}
                          className="min-h-[38px] px-2.5 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 text-xs font-semibold cursor-pointer"
                        >
                          Snap All ({entities.length})
                        </button>
                      </div>

                      <div className="space-y-1">
                        <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          Align &amp; Distribute
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              { anchor: 'left', label: 'Left', short: '← Left' },
                              { anchor: 'center-x', label: 'Center X', short: '↔ Ctr X' },
                              { anchor: 'right', label: 'Right', short: '→ Right' },
                              { anchor: 'top', label: 'Top', short: '↑ Top' },
                              { anchor: 'middle-y', label: 'Middle Y', short: '↕ Mid Y' },
                              { anchor: 'bottom', label: 'Bottom', short: '↓ Bottom' },
                            ] as const
                          ).map((item) => (
                            <button
                              key={item.anchor}
                              type="button"
                              data-testid={`align-${item.anchor}-btn`}
                              onClick={() => handleAlignSelectedStage(item.anchor, item.label)}
                              className="min-h-[34px] px-2 rounded-lg bg-white dark:bg-[#101725] border border-slate-200 dark:border-slate-700 hover:border-cyan-500 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                            >
                              {item.short}
                            </button>
                          ))}
                        </div>
                        <div className="grid grid-cols-3 gap-1.5 pt-1">
                          <button
                            type="button"
                            data-testid="align-all-x-btn"
                            onClick={() => handleAlignAllAxis('x')}
                            className="min-h-[34px] px-2 rounded-lg bg-white dark:bg-[#101725] border border-slate-200 dark:border-slate-700 hover:border-amber-500 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            All X
                          </button>
                          <button
                            type="button"
                            data-testid="align-all-y-btn"
                            onClick={() => handleAlignAllAxis('y')}
                            className="min-h-[34px] px-2 rounded-lg bg-white dark:bg-[#101725] border border-slate-200 dark:border-slate-700 hover:border-amber-500 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            All Y
                          </button>
                          <button
                            type="button"
                            data-testid="distribute-x-btn"
                            onClick={handleDistributeX}
                            className="min-h-[34px] px-2 rounded-lg bg-white dark:bg-[#101725] border border-slate-200 dark:border-slate-700 hover:border-amber-500 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            Distribute X
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="xl:col-span-7 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                        <span>Stage Grid Preview (click to place)</span>
                        <span className="font-mono tabular-nums">
                          {selectedEntity.x}, {selectedEntity.y}
                        </span>
                      </div>
                      <svg
                        viewBox="0 0 960 540"
                        data-testid="inspector-grid-canvas"
                        onClick={handleGridStageClick}
                        className="w-full aspect-video rounded-lg border border-slate-300 dark:border-slate-700 bg-[#0b1020] cursor-crosshair select-none"
                      >
                        <defs>
                          <pattern
                            id="inspector-grid-pattern"
                            width={gridSize}
                            height={gridSize}
                            patternUnits="userSpaceOnUse"
                          >
                            <path
                              d={`M ${gridSize} 0 L 0 0 0 ${gridSize}`}
                              fill="none"
                              stroke="rgba(148,163,184,0.22)"
                              strokeWidth="1"
                            />
                          </pattern>
                        </defs>
                        <rect x="0" y="0" width="960" height="540" fill="#0b1020" />
                        {showVisualGrid && (
                          <rect x="0" y="0" width="960" height="540" fill="url(#inspector-grid-pattern)" />
                        )}
                        <line x1="480" y1="0" x2="480" y2="540" stroke="rgba(56,189,248,0.24)" strokeDasharray="6 6" strokeWidth="1.5" />
                        <line x1="0" y1="270" x2="960" y2="270" stroke="rgba(56,189,248,0.24)" strokeDasharray="6 6" strokeWidth="1.5" />

                        {entities.map((ent) => {
                          const isSel = ent.id === selectedEntity.id;
                          const color = isSel
                            ? '#22d3ee'
                            : ent.kind === 'player'
                              ? '#f59e0b'
                              : ent.kind === 'enemy'
                                ? '#f43f5e'
                                : '#64748b';
                          const halfW = Math.max(12, ent.physics.width / 2);
                          const halfH = Math.max(12, ent.physics.height / 2);
                          return (
                            <g
                              key={ent.id}
                              onClick={(ev) => {
                                ev.stopPropagation();
                                onSelectEntity(ent.id);
                              }}
                              className="cursor-pointer"
                            >
                              {ent.physics.shape === 'circle' ? (
                                <circle
                                  cx={ent.x}
                                  cy={ent.y}
                                  r={Math.max(12, ent.physics.radius)}
                                  fill={isSel ? 'rgba(34,211,238,0.24)' : 'rgba(15,23,42,0.75)'}
                                  stroke={color}
                                  strokeWidth={isSel ? 3.5 : 2}
                                />
                              ) : (
                                <rect
                                  x={ent.x - halfW}
                                  y={ent.y - halfH}
                                  width={halfW * 2}
                                  height={halfH * 2}
                                  rx={ent.physics.shape === 'capsule' ? Math.min(12, halfW) : 3}
                                  fill={isSel ? 'rgba(34,211,238,0.22)' : 'rgba(15,23,42,0.72)'}
                                  stroke={color}
                                  strokeWidth={isSel ? 3.5 : 2}
                                />
                              )}
                              <circle cx={ent.x} cy={ent.y} r="3.5" fill={color} />
                              <text
                                x={ent.x}
                                y={Math.max(18, ent.y - halfH - 6)}
                                textAnchor="middle"
                                fill={isSel ? '#a5f3fc' : '#cbd5e1'}
                                fontSize="14"
                                fontFamily="monospace"
                              >
                                {ent.name.split(' ')[0]}
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">Physics Preset</div>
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
                            setStatusMsg(`Applied ${preset} to ${selectedEntity.name}`);
                          }}
                          className={`min-h-[48px] rounded-xl p-2 border text-left transition cursor-pointer ${
                            active
                              ? 'bg-amber-500/15 border-amber-500 text-amber-900 dark:text-amber-100'
                              : 'bg-slate-50 dark:bg-[#090d16] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                          }`}
                        >
                          <div className="text-xs font-bold">{info.label}</div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                            m:{info.mass} r:{info.restitution}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="md:col-span-8 space-y-3">
                    <div className="text-xs font-bold text-slate-700 dark:text-slate-300">Collision Shape</div>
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
                          className={`min-h-[44px] flex-1 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                            selectedEntity.physics.shape === sh.id
                              ? 'bg-cyan-500/15 border-cyan-500 text-cyan-800 dark:text-cyan-200'
                              : 'bg-slate-50 dark:bg-[#090d16] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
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
                          <label className="block text-slate-500 dark:text-slate-400 mb-1">Radius (px)</label>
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
                            className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 px-2.5 font-mono text-slate-900 dark:text-white"
                          />
                        </div>
                      ) : (
                        <>
                          <div>
                            <label className="block text-slate-500 dark:text-slate-400 mb-1">Width (px)</label>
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
                              className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 px-2.5 font-mono text-slate-900 dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-500 dark:text-slate-400 mb-1">Height (px)</label>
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
                              className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 px-2.5 font-mono text-slate-900 dark:text-white"
                            />
                          </div>
                        </>
                      )}
                      <div>
                        <label className="block text-slate-500 dark:text-slate-400 mb-1">Restitution</label>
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
                          className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 px-2.5 font-mono text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-500 dark:text-slate-400 mb-1">Friction</label>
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
                          className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 px-2.5 font-mono text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-500 dark:text-slate-400 mb-1">Mass</label>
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
                          className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 px-2.5 font-mono text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="md:col-span-4 rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-3 flex flex-col items-center justify-center">
                    <div className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                      Wireframe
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
            )}
          </div>
        </div>
      )}

      {subTab === 'saves' && (
        <div className="space-y-4">
          <div
            data-testid="cloud-save-card"
            className="bg-white dark:bg-[#101725] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {cloudSnap.online && cloudSnap.status !== 'error' ? (
                  <Cloud className="w-4 h-4 text-cyan-500 shrink-0" />
                ) : (
                  <CloudOff className="w-4 h-4 text-amber-500 shrink-0" />
                )}
                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  Cloud Sync
                </h3>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  · {cloudSnap.status === 'synced'
                    ? 'Synced'
                    : cloudSnap.status === 'syncing'
                      ? 'Syncing…'
                      : cloudSnap.status === 'offline_queued'
                        ? 'Offline Queued'
                        : cloudSnap.status === 'error'
                          ? 'Sync Error'
                          : 'Local Ready'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {cloudSnap.user ? (
                  <>
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate max-w-[160px]">
                      {cloudSnap.user.displayName}
                    </span>
                    <button
                      type="button"
                      disabled={cloudAuthBusy}
                      onClick={() => {
                        setCloudAuthBusy(true);
                        void signOutFromCloudSave().finally(() => setCloudAuthBusy(false));
                      }}
                      className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={cloudAuthBusy}
                    onClick={() => {
                      setCloudAuthBusy(true);
                      void signInWithGoogleForCloudSave()
                        .then((res) => {
                          if (!res.ok && res.error) setStatusMsg(res.error);
                        })
                        .finally(() => setCloudAuthBusy(false));
                    }}
                    className="min-h-[44px] px-3.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Sign In</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    cloudSaveManager.recordGameplayProgress({
                      mode: 'story',
                      title: currentSnapshot.title,
                      styleId: currentSnapshot.styleId as ArtStyleId,
                      level: currentSnapshot.level,
                      score: currentSnapshot.score,
                      hp: currentSnapshot.hp,
                      maxHp: currentSnapshot.maxHp,
                      shardsCollected: currentSnapshot.shards,
                      settings: playerSettings,
                    });
                    void cloudSaveManager.flushNow().then((res) => {
                      setStatusMsg(res.ok ? 'Cloud backup synced.' : 'Progress & settings saved locally (sign in to sync online).');
                    });
                  }}
                  className="min-h-[44px] px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Sync Now</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onLoadSnapshot({
                      level: cloudSnap.record.level,
                      score: cloudSnap.record.highScore,
                      hp: cloudSnap.record.hp,
                      shardsCollected: cloudSnap.record.shardsCollected,
                      settings: cloudSnap.record.settings,
                    });
                    setStatusMsg(`Loaded cloud checkpoint & settings (Ch.${cloudSnap.record.level})`);
                  }}
                  className="min-h-[44px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Load</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
              <span className="tabular-nums">
                {cloudSnap.lastSyncedAtIso
                  ? `Last synced ${new Date(cloudSnap.lastSyncedAtIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                  : cloudSnap.record.pendingSync
                    ? 'Changes saved locally — waiting for connection or sign-in to sync.'
                    : 'Local offline checkpoint ready.'}
                {cloudSnap.status === 'error'
                  ? ' · Cloud sync paused; local progress is safe.'
                  : ''}
              </span>
              {(cloudSnap.status === 'error' || cloudSnap.status === 'offline_queued') && cloudSnap.user && (
                <button
                  type="button"
                  onClick={() => {
                    void cloudSaveManager.flushNow().then((res) => {
                      setStatusMsg(res.ok ? 'Cloud sync recovered.' : 'Still offline; local progress remains safe.');
                    });
                  }}
                  className="text-xs font-semibold text-amber-600 hover:underline dark:text-amber-400 whitespace-nowrap cursor-pointer"
                >
                  Retry Sync
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-2.5">
                <div className="text-slate-500 dark:text-slate-400">Best Score</div>
                <div className="font-mono text-sm font-bold text-amber-600 dark:text-amber-300 tabular-nums">
                  {cloudSnap.record.highScore.toLocaleString()}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-2.5">
                <div className="text-slate-500 dark:text-slate-400">Modes (S/A/X)</div>
                <div className="font-mono text-xs font-bold text-slate-900 dark:text-white tabular-nums mt-0.5 truncate">
                  {cloudSnap.record.bestScoreStory} / {cloudSnap.record.bestScoreArena} / {cloudSnap.record.bestScoreSandbox}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-2.5">
                <div className="text-slate-500 dark:text-slate-400">Unlocked</div>
                <div className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-300 tabular-nums mt-0.5">
                  Ch.{cloudSnap.record.unlockedLevels.join(', ')}
                </div>
              </div>
            </div>

            {(() => {
              const effSettings = playerSettings ?? cloudSnap.record.settings;
              const applySetting = (partial: Partial<CloudSaveSettings>) => {
                if (onUpdatePlayerSettings) {
                  onUpdatePlayerSettings(partial);
                } else {
                  cloudSaveManager.recordSettingsUpdate(partial);
                }
              };
              return (
                <div
                  data-testid="cloud-settings-panel"
                  className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-3 space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-700 dark:text-slate-200">
                      Synced Player Settings
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      v{cloudSnap.record.syncVersion} · #{cloudSnap.record.checksum.slice(0, 8)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <label className="space-y-1">
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">Quality Tier</span>
                      <select
                        aria-label="Cloud Quality Tier"
                        value={effSettings.qualityTier}
                        onChange={(e) =>
                          applySetting({
                            qualityTier: e.target.value as CloudSaveSettings['qualityTier'],
                          })
                        }
                        className="w-full min-h-[38px] rounded-lg bg-white dark:bg-[#101725] border border-slate-300 dark:border-slate-700 px-2 text-xs text-slate-900 dark:text-white"
                      >
                        <option value="low">Low (Eco RAM)</option>
                        <option value="balanced">Balanced</option>
                        <option value="high">High Visuals</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">Dimension</span>
                      <select
                        aria-label="Cloud Preferred Dimension"
                        value={effSettings.preferredDimension}
                        onChange={(e) =>
                          applySetting({
                            preferredDimension: e.target.value as CloudSaveSettings['preferredDimension'],
                          })
                        }
                        className="w-full min-h-[38px] rounded-lg bg-white dark:bg-[#101725] border border-slate-300 dark:border-slate-700 px-2 text-xs text-slate-900 dark:text-white"
                      >
                        <option value="2D">2D</option>
                        <option value="2.5D">2.5D</option>
                        <option value="3D">3D</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                        Volume ({effSettings.audioVolume}%)
                      </span>
                      <input
                        aria-label="Cloud Audio Volume"
                        type="range"
                        min={0}
                        max={100}
                        value={effSettings.audioVolume}
                        onChange={(e) =>
                          applySetting({ audioVolume: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })
                        }
                        className="w-full h-9 accent-amber-500"
                      />
                    </label>
                    <div className="flex items-end gap-1.5">
                      <button
                        type="button"
                        aria-pressed={effSettings.muted}
                        onClick={() => applySetting({ muted: !effSettings.muted })}
                        className={`flex-1 min-h-[38px] rounded-lg border px-2 font-semibold cursor-pointer ${
                          effSettings.muted
                            ? 'bg-rose-500/15 border-rose-500/50 text-rose-700 dark:text-rose-200'
                            : 'bg-white dark:bg-[#101725] border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {effSettings.muted ? 'Muted' : 'Audio On'}
                      </button>
                      <button
                        type="button"
                        aria-pressed={effSettings.eco30Fps}
                        onClick={() => applySetting({ eco30Fps: !effSettings.eco30Fps })}
                        className={`flex-1 min-h-[38px] rounded-lg border px-2 font-semibold cursor-pointer ${
                          effSettings.eco30Fps
                            ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-700 dark:text-emerald-200'
                            : 'bg-white dark:bg-[#101725] border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {effSettings.eco30Fps ? 'Eco 30' : '60 FPS'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}

            {cloudSnap.lastError && (
              <div className="text-xs text-rose-600 dark:text-rose-300">
                {cloudSnap.lastError}
              </div>
            )}
          </div>

          <AccountAiKeysCard />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 bg-white dark:bg-[#101725] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-emerald-500" />
                <span>Save Slots</span>
              </h3>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                Ch.{currentSnapshot.level} · {currentSnapshot.score} pts
              </span>
            </div>
            <div className="space-y-2">
              {(['slot_1', 'slot_2', 'slot_3'] as const).map((slotId, idx) => {
                const rec = slots[idx];
                return (
                  <div
                    key={slotId}
                    className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        Slot {idx + 1} {rec ? `— ${rec.title}` : '— Empty'}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {rec ? `Ch.${rec.level} · HP ${rec.hp}/${rec.maxHp} · ${rec.score} pts` : 'Empty slot'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSaveSlot(slotId)}
                        className="min-h-[44px] px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>Save</span>
                      </button>
                      {rec && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleLoadSlot(slotId)}
                            className="min-h-[44px] px-3 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 font-semibold text-xs flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Load</span>
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${slotId}`}
                            onClick={() => handleDeleteSlot(slotId)}
                            className="min-w-[44px] min-h-[44px] rounded-lg bg-rose-50 dark:bg-red-950/60 hover:bg-rose-100 dark:hover:bg-red-900/70 border border-rose-200 dark:border-red-700/50 text-rose-700 dark:text-red-200 flex items-center justify-center cursor-pointer"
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

          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white dark:bg-[#101725] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Download className="w-4 h-4 text-amber-500" />
                <span>Export Build</span>
              </h3>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={handleExportHtml5}
                  className="min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Export Playable HTML5</span>
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleExportProjectJson}
                    className="min-h-[44px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportMpak7}
                    className="min-h-[44px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>.MPAK7</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-[#101725] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Database className="w-4 h-4 text-cyan-500" />
                  <span>MPAK7 & Texture Pool (T{cacheStats.tier})</span>
                </h3>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      assetManager.unloadUnused();
                      setCacheStats(assetManager.getStats());
                    }}
                    className="min-h-[36px] px-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Trim
                  </button>
                  <button
                    type="button"
                    onClick={() => setCacheStats(assetManager.getStats())}
                    className="min-h-[36px] px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Verify
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-3">
                  <div className="text-slate-500 dark:text-slate-400">Loaded / Lazy</div>
                  <div className="font-mono text-base font-bold text-slate-900 dark:text-white mt-0.5">
                    {cacheStats.totalCount} / {cacheStats.lazyRegisteredCount}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-3">
                  <div className="text-slate-500 dark:text-slate-400">Cap</div>
                  <div className="font-mono text-base font-bold text-cyan-600 dark:text-cyan-300 mt-0.5">
                    {Math.round(cacheStats.budgetBytes / (1024 * 1024))} MB
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-3">
                  <div className="text-slate-500 dark:text-slate-400">Used</div>
                  <div className="font-mono text-sm font-bold text-emerald-600 dark:text-emerald-300 mt-0.5">
                    {(cacheStats.usedBytes / 1024).toFixed(1)} KB
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-3">
                  <div className="text-slate-500 dark:text-slate-400">Tex Pool (Hits)</div>
                  <div className="font-mono text-sm font-bold text-amber-600 dark:text-amber-300 mt-0.5">
                    {(cacheStats.texturePoolUsedBytes / 1024).toFixed(0)} KB ({cacheStats.texturePoolHits})
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        </div>
      )}

      {subTab === 'import' && (
        <div className="space-y-4">
          {/* Engine Project Importer */}
          <div className="bg-white dark:bg-[#101725] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FolderGit2 className="w-4 h-4 text-amber-500 shrink-0" />
                <span>Engine Project Importer</span>
              </h3>
              <div>
                <input
                  ref={projectImportInputRef}
                  type="file"
                  data-testid="engine-project-upload"
                  accept=".json,.mpak7,.zip,.mungil-bundle.zip,.tscn,.godot,.unity,.prefab,.asset,.uproject,.t3d,.tmj,.tmx,.c3proj,.rpy,.lua"
                  onChange={(ev) => void handleImportExternalProject(ev)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => projectImportInputRef.current?.click()}
                  className="min-h-[44px] px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-4 h-4 shrink-0" />
                  <span>Import Project</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {SAMPLE_ENGINE_PROJECT_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  data-testid={`import-sample-${tpl.id}`}
                  onClick={() => handleImportSampleProject(tpl.id)}
                  className="min-h-[40px] px-3 rounded-xl bg-slate-50 dark:bg-[#090d16] hover:border-amber-500 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <span className="font-mono text-[10px] text-amber-600 dark:text-amber-300 font-bold">
                    {tpl.engineBadge}
                  </span>
                  <span>{tpl.label}</span>
                </button>
              ))}
            </div>

            {lastImportedProject && (
              <div
                data-testid="imported-project-banner"
                className="rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-300 dark:border-emerald-500/45 p-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                    {lastImportedProject.engineLabel} → &ldquo;{lastImportedProject.projectDocument.title}&rdquo;
                  </div>
                  <div className="text-[11px] font-mono text-emerald-700 dark:text-slate-300">
                    {lastImportedProject.stats.total} entities · {lastImportedProject.preferredDimension}
                  </div>
                </div>
                {onImportEngineProject && (
                  <button
                    type="button"
                    onClick={() => { void applyImportedProjectResult(lastImportedProject, true); }}
                    className="min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Play Scene</span>
                  </button>
                )}
              </div>
            )}

            <details className="text-xs text-slate-500 dark:text-slate-400">
              <summary className="cursor-pointer font-semibold hover:text-slate-800 dark:hover:text-slate-200">
                Supported Formats ({SUPPORTED_ENGINE_FORMATS.length})
              </summary>
              <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
                {SUPPORTED_ENGINE_FORMATS.map((fmt) => (
                  <div
                    key={fmt.id}
                    className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 px-2.5 py-2"
                  >
                    <div className="font-bold text-slate-800 dark:text-slate-200 truncate">{fmt.label}</div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">{fmt.extensions}</div>
                  </div>
                ))}
              </div>
            </details>
          </div>

          {/* Live Asset Upload & Active Gameplay Slots */}
          <div className="bg-white dark:bg-[#101725] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Upload className="w-4 h-4 text-emerald-500" />
                <span>Live Asset Slots</span>
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Target Gameplay Slot"
                  value={uploadTargetSlot}
                  onChange={(e) => setUploadTargetSlot(e.target.value as LiveGameplaySlotId | 'auto' | 'none')}
                  className="min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 px-3 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="auto">Auto-Apply</option>
                  {LIVE_GAMEPLAY_SLOTS.map((slot) => (
                    <option key={slot.id} value={slot.id}>
                      {slot.label}
                    </option>
                  ))}
                  <option value="none">Vault Only</option>
                </select>
                <input
                  ref={fileInputRef}
                  type="file"
                  data-testid="vault-asset-upload"
                  accept=".png,.svg,.webp,.jpg,.jpeg,.gif,.ktx2,.ogg,.webm,.wav,.mp3,.glb,.gltf,.obj,.json,.mpak7,.zip,.mungil-bundle.zip,.tscn,.godot,.unity,.prefab,.uproject,.t3d,.tmj,.tmx,.c3proj,.rpy,.lua"
                  onChange={(ev) => void handleImportFiles(ev)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>Upload Asset</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
              {LIVE_GAMEPLAY_SLOTS.map((slot) => {
                const active = liveBindings[slot.id];
                return (
                  <div
                    key={slot.id}
                    className={`rounded-xl border px-2.5 py-2 text-xs flex flex-col justify-between gap-1 min-w-0 ${
                      active
                        ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-400 dark:border-emerald-500/45'
                        : 'bg-slate-50 dark:bg-[#090d16] border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-slate-800 dark:text-slate-200 truncate">{slot.label}</span>
                      {active && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                      {active ? active.assetId : slot.accepts}
                    </div>
                    {active && (
                      <button
                        type="button"
                        onClick={() => liveAssetBridge.clearSlot(slot.id)}
                        className="mt-0.5 text-[11px] font-semibold text-rose-600 dark:text-rose-300 text-left cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {previewInfo && (
              <div className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-cyan-500/40 p-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {previewInfo.mime.startsWith('image/') ? (
                    <img src={previewInfo.url} alt={previewInfo.id} className="w-14 h-14 object-contain rounded-lg bg-slate-900 border border-slate-700 shrink-0" />
                  ) : previewInfo.mime.startsWith('audio/') ? (
                    <div className="flex items-center gap-2 min-w-0">
                      <Volume2 className="w-5 h-5 text-cyan-500 shrink-0" />
                      <audio controls src={previewInfo.url} className="h-9 w-full max-w-[210px]" />
                    </div>
                  ) : (
                    <Box className="w-9 h-9 text-amber-500 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{previewInfo.id}</div>
                    <div className="text-[11px] font-mono text-cyan-600 dark:text-cyan-300 truncate">{previewInfo.mime}</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (previewInfo.url) URL.revokeObjectURL(previewInfo.url);
                    setPreviewInfo(null);
                  }}
                  className="min-h-[38px] px-3 rounded-lg bg-slate-200 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200 cursor-pointer"
                >
                  Close
                </button>
              </div>
            )}

            {vaultAssets.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {vaultAssets.map((va) => {
                  const compatibleSlots = LIVE_GAMEPLAY_SLOTS.filter((s) => isAssetCompatibleWithSlot(va, s.id));
                  return (
                    <div
                      key={va.id}
                      className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-3 text-xs space-y-2 min-w-0"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 dark:text-slate-200 truncate">{va.id}</div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                            {va.mime} · {(va.bytes / 1024).toFixed(1)} KB
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(va.kind === 'image' || va.kind === 'audio') && (
                          <button
                            type="button"
                            onClick={() => void handlePreviewAsset(va)}
                            className="min-h-[40px] px-2.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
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
                            className="flex-1 min-w-0 max-w-full min-h-[40px] rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-500/40 px-2 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200"
                          >
                            <option value="">Apply to slot...</option>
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
                          className="min-w-[40px] min-h-[40px] rounded-lg bg-rose-50 dark:bg-red-950/60 border border-rose-200 dark:border-red-700/50 text-rose-700 dark:text-red-200 flex items-center justify-center cursor-pointer"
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

          {/* Asset Reference Library & Compiled Archive Packs */}
          <div className="bg-white dark:bg-[#101725] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Search className="w-4 h-4 text-cyan-500 shrink-0" />
                <span>Reference Assets</span>
              </h3>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                {filteredReferences.length} ready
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
                  placeholder="Search sprite, GLB, texture, audio..."
                  className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-cyan-400"
                />
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: '2d', label: '2D' },
                    { id: '3d', label: '3D' },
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
                        : 'bg-slate-50 dark:bg-[#090d16] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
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
                    className={`rounded-xl border p-3 flex flex-col justify-between gap-2 min-w-0 ${
                      isBound
                        ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-400 dark:border-emerald-500/50'
                        : 'bg-slate-50 dark:bg-[#090d16] border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <img
                        src={previewUrl}
                        alt={item.title}
                        className="w-11 h-11 rounded-lg bg-slate-900 border border-slate-700 object-contain shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{item.title}</div>
                        <div className="text-[11px] font-mono text-cyan-600 dark:text-cyan-300 truncate">
                          {item.formatLabel} → {item.slotId}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200 dark:border-slate-800/80">
                      <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">{item.polyBudgetLabel}</span>
                      <button
                        type="button"
                        data-testid={`apply-ref-${item.id}`}
                        disabled={applyingRefId === item.id}
                        onClick={() => void handleApplyReference(item.id)}
                        className={`min-h-[38px] px-3 rounded-lg text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer ${
                          isBound ? 'bg-emerald-600 text-white' : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                        }`}
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{applyingRefId === item.id ? '...' : isBound ? 'Active' : 'Apply'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Compiled Archive Packs (−{OPTIMIZED_ARCHIVE_REPORT_SUMMARY.footprintReductionPct}% RAM)
                </span>
                <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-300">
                  {(OPTIMIZED_ARCHIVE_REPORT_SUMMARY.rawBytes / (1024 * 1024)).toFixed(1)} → {(OPTIMIZED_ARCHIVE_REPORT_SUMMARY.optimizedBytes / (1024 * 1024)).toFixed(2)} MB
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
                        isBound
                          ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-400 dark:border-emerald-500/50'
                          : 'bg-slate-50 dark:bg-[#090d16] border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white truncate">{pack.title}</div>
                        <div className="text-[11px] font-mono text-amber-600 dark:text-amber-300 truncate">{pack.codecLabel}</div>
                      </div>
                      <button
                        type="button"
                        data-testid={`apply-opt-${pack.id}`}
                        disabled={applyingRefId === pack.id}
                        onClick={() => void handleApplyOptimizedPack(pack.id)}
                        className={`min-h-[38px] px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                          isBound ? 'bg-emerald-600 text-white' : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
                        }`}
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{applyingRefId === pack.id ? '...' : isBound ? 'Active' : `Apply → ${pack.slotId}`}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <details className="text-xs text-slate-500 dark:text-slate-400">
              <summary className="cursor-pointer font-semibold hover:text-slate-800 dark:hover:text-slate-200">
                External CC0 Libraries ({OPEN_CC0_REFERENCE_HUBS.length})
              </summary>
              <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                {OPEN_CC0_REFERENCE_HUBS.map((hub) => (
                  <a
                    key={hub.id}
                    href={hub.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-xl bg-slate-50 dark:bg-[#090d16] hover:border-cyan-400/60 border border-slate-200 dark:border-slate-800 p-2.5 text-xs flex flex-col justify-between gap-1 min-w-0"
                  >
                    <div className="flex items-center justify-between gap-1 font-bold text-cyan-700 dark:text-cyan-300">
                      <span className="truncate">{hub.name}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </div>
                    <div className="text-[10px] font-mono text-amber-600 dark:text-amber-300 truncate">{hub.formats}</div>
                  </a>
                ))}
              </div>
            </details>
          </div>
        </div>
      )}
    </div>
  );
};
