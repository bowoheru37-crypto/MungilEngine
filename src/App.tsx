import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Compass, FolderKanban, Gamepad2, Monitor, Moon, Smartphone, Sun, Wand2 } from 'lucide-react';
const AssetWorkshopPanel = React.lazy(() => import('./components/AssetWorkshopPanel').then((m) => ({ default: m.AssetWorkshopPanel })));
const GameViewport = React.lazy(() => import('./components/GameViewport').then((m) => ({ default: m.GameViewport })));
const ExploreDashboardPanel = React.lazy(() => import('./components/ExploreDashboardPanel').then((m) => ({ default: m.ExploreDashboardPanel })));
const UnifiedMediaStudio = React.lazy(() => import('./components/UnifiedMediaStudio').then((m) => ({ default: m.UnifiedMediaStudio })));
const DeveloperToolsPanel = React.lazy(() => import('./components/DeveloperToolsPanel').then((m) => ({ default: m.DeveloperToolsPanel })));
const InspectorSavePanel = React.lazy(() => import('./components/InspectorSavePanel').then((m) => ({ default: m.InspectorSavePanel })));
const LibraryDashboardPanel = React.lazy(() => import('./components/LibraryDashboardPanel').then((m) => ({ default: m.LibraryDashboardPanel })));
const SandboxViewport = React.lazy(() => import('./components/SandboxViewport').then((m) => ({ default: m.SandboxViewport })));
const AiGamePlayer = React.lazy(() => import('./components/AiGamePlayer').then((m) => ({ default: m.AiGamePlayer })));
import type { AiGeneratedGamePackage } from './engine/aiGameGenerator';
import { assetManager } from './engine/assetManager';
import { liveAssetBridge } from './engine/liveAssetBridge';
import { cloudSaveManager } from './engine/cloudSaveSync';
import { initializePersistentDiagnostics, mungilDiagnostics } from './engine/diagnostics/logStorage';
import { commitImportedProjectArchive, type EngineImportResult } from './engine/projectImporters';
import {
  createProjectDocument,
  loadProjectDocumentLocal,
  saveProjectDocumentLocal,
  clearProjectDocumentLocal,
  saveProjectToLibraryLocal,
  type MungilProjectDocument,
} from './engine/runtime/projectDocument';
import {
  bindLevelTilemapToWorld,
  createPresetLevelTilemap,
  type LevelRuntimeBindResult,
} from './engine/runtime/levelEditor';
import type { Tilemap2D } from './engine/runtime/tilemap2d';
import { safeJsonStorageWrite } from './engine/runtime/core';
import type {
  ArtStyleId,
  GameBlueprint,
  PhysicsPresetId,
  SceneEntityNode,
} from './engine/types';
import {
  applyPresetToWorldEntity,
  buildSceneNodesFromWorld,
  createInitialBowoWorld,
  type BowoWorldState,
} from './game/bowoSim';
import { createPlayableWorldFromBlueprint } from './game/blueprintRuntimeAdapter';

type WorkspaceMode = 'explore' | 'play' | 'studio' | 'vault';
type VaultSection = 'assets' | 'projects' | 'scene' | 'tools';

export function App() {
  const autoStart =
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('autostart') === '1';

  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>(() => {
    if (autoStart) return 'play';
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const requestedMode = params.get('mode');
      if (requestedMode === '2d' || requestedMode === '3d') return 'play';
      if (params.get('view') === 'explore') return 'explore';
      if (params.get('view') === 'my-games') return 'vault';
    }
    return 'studio';
  });
  const [vaultSection, setVaultSection] = useState<VaultSection>('projects');
  const [gameTitle, setGameTitle] = useState('Bowo: Penjaga Cahaya');
  const [generatedWorldSeed, setGeneratedWorldSeed] = useState(4207);
  const [generatedWorldBrief, setGeneratedWorldBrief] = useState('');
  const [studioSeedRequest, setStudioSeedRequest] = useState<{
    id: number;
    prompt: string;
    dimension: '2D' | '2.5D' | '3D';
  } | null>(null);
  const [styleId, setStyleId] = useState<ArtStyleId>('pixel');
  const [preferredDimension, setPreferredDimension] = useState<'2D' | '2.5D' | '3D'>(() =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('mode') === '3d' ? '3D' : '2.5D'
  );
  const [playExperience, setPlayExperience] = useState<'sandbox' | 'classic' | 'ai_game'>(() => {
    if (typeof window === 'undefined') return 'sandbox';
    const m = new URLSearchParams(window.location.search).get('mode');
    return m === '2d' || m === '3d' ? 'classic' : 'sandbox';
  });
  const [activeAiGame, setActiveAiGame] = useState<AiGeneratedGamePackage | null>(null);
  const [eco30Fps, setEco30Fps] = useState(true);
  const [sunlightContrast, setSunlightContrast] = useState(false);
  const [qualityTier, setQualityTier] = useState<'low' | 'balanced' | 'high'>('balanced');
  const [audioVolume, setAudioVolume] = useState<number>(85);
  const [audioMuted, setAudioMuted] = useState<boolean>(false);
  const [layoutMode, setLayoutMode] = useState<'auto' | 'portrait' | 'landscape'>(() => {
    if (typeof window === 'undefined') return 'auto';
    try {
      const saved = window.localStorage.getItem('mungil-layout-mode');
      return saved === 'portrait' || saved === 'landscape' || saved === 'auto' ? saved : 'auto';
    } catch { return 'auto'; }
  });
  const [themePreference, setThemePreference] = useState<'system' | 'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'system';
    try {
      const saved = window.localStorage.getItem('mungil-theme-preference');
      return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : 'system';
    } catch { return 'system'; }
  });
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : true
  );
  const [assetsMounted, setAssetsMounted] = useState(false);
  const assetsPrePooledRef = useRef(false);
  const settingsMountedRef = useRef(false);
  const lastRemoteSyncAtRef = useRef<string | null>(null);
  const lastAppliedSettingsChecksumRef = useRef<string>('');
  const assetBindingSyncSuppressedRef = useRef(false);
  const resolvedTheme = themePreference === 'system' ? (systemDark ? 'dark' : 'light') : themePreference;

  const worldRef = useRef<BowoWorldState>(
    createInitialBowoWorld({
      title: 'Bowo: Penjaga Cahaya',
      styleId: 'pixel',
      status: autoStart ? 'playing' : 'title',
    })
  );

  const [entities, setEntities] = useState<SceneEntityNode[]>(() => buildSceneNodesFromWorld(worldRef.current));
  const [selectedEntityId, setSelectedEntityId] = useState<string>('player_bowo');
  const [activeProjectDoc, setActiveProjectDoc] = useState<MungilProjectDocument | null>(() => loadProjectDocumentLocal());
  const [levelTilemap, setLevelTilemap] = useState<Tilemap2D>(
    () => loadProjectDocumentLocal()?.tilemap ?? createPresetLevelTilemap('courtyard')
  );
  const [, setHudVersion] = useState(0);

  const assetsActive = workspaceMode === 'vault' && vaultSection === 'assets';

  useEffect(() => {
    let active = true;
    assetBindingSyncSuppressedRef.current = true;
    const initialBindings = activeProjectDoc?.assetBindings ?? {};
    void liveAssetBridge.restoreBindings(initialBindings).then(async (result) => {
      if (active && !result.ok) {
        console.warn('Saved project asset bindings could not be restored:', result.error);
        await liveAssetBridge.restoreBindings({});
      }
    }).finally(() => {
      if (active) assetBindingSyncSuppressedRef.current = false;
    });
    return () => {
      active = false;
      assetBindingSyncSuppressedRef.current = false;
    };
  }, []);

  useEffect(() => liveAssetBridge.subscribe(() => {
    if (assetBindingSyncSuppressedRef.current) return;
    setActiveProjectDoc((current) => {
      if (!current) return current;
      const assetBindings = liveAssetBridge.getBindings();
      if (JSON.stringify(current.assetBindings ?? {}) === JSON.stringify(assetBindings)) return current;
      const updated = createProjectDocument({
        projectId: current.projectId,
        title: current.title,
        genreId: current.genreId,
        styleId: current.styleId,
        renderMode: current.renderMode,
        physicsMode: current.physicsMode,
        perspectiveConnector: current.perspectiveConnector,
        targetTier: current.targetTier,
        entities: current.entities,
        eventRules: current.eventRules,
        assetBindings,
        ...(current.tilemap ? { tilemap: current.tilemap } : {}),
        createdAt: current.createdAt,
        updatedAt: new Date().toISOString(),
      });
      const activeSaved = saveProjectDocumentLocal(updated);
      if (!activeSaved.ok) {
        console.warn('Active project asset bindings could not be persisted locally.');
        return current;
      }
      const librarySaved = current.projectId === 'proj_active_workspace'
        ? { ok: true, bytes: 0 }
        : saveProjectToLibraryLocal(updated);
      if (!librarySaved.ok) {
        console.warn('My Games asset binding index could not be updated.');
        saveProjectDocumentLocal(current);
        return current;
      }
      return updated;
    });
  }), []);

  useEffect(() => {
    if (assetsActive) {
      setAssetsMounted(true);
      if (!assetsPrePooledRef.current) {
        assetsPrePooledRef.current = true;
        assetManager.ensurePrePooled();
      }
    } else {
      assetManager.trimIdleTextures();
    }
  }, [assetsActive]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibilityChange = () => {
      if (document.hidden) {
        assetManager.trimForMemoryPressure('moderate');
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const update = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    setSystemDark(media.matches);
    media.addEventListener?.('change', update);
    return () => media.removeEventListener?.('change', update);
  }, []);

  useEffect(() => {
    void initializePersistentDiagnostics();
    assetManager.setDiagnosticSink((ev) => {
      mungilDiagnostics.record({
        category: 'asset',
        severity: ev.severity,
        code: ev.code,
        message: ev.message,
        fields: ev.fields,
      });
    });
    return () => {
      assetManager.setDiagnosticSink(undefined);
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    let unsubscribeBootstrap: (() => void) | null = null;
    const bootstrapTimer = window.setTimeout(() => {
      void import('./engine/firebaseClient').then(({ bootstrapFirebaseCloudSave }) => {
        if (disposed) return;
        unsubscribeBootstrap = bootstrapFirebaseCloudSave();
      }).catch((error: unknown) => {
        console.warn('Cloud account services could not be initialized yet.', error);
      });
    }, 1200);
    const unsubSync = cloudSaveManager.subscribe(() => {
      const snap = cloudSaveManager.getSnapshot();
      const s = snap.record.settings;
      if (!s) return;
      const syncStamp = snap.lastSyncedAtIso;
      if (snap.user && syncStamp && syncStamp !== lastRemoteSyncAtRef.current) {
        lastRemoteSyncAtRef.current = syncStamp;
        lastAppliedSettingsChecksumRef.current = snap.record.checksum;
        setEco30Fps(s.eco30Fps);
        setSunlightContrast(s.sunlightContrast);
        setLayoutMode(s.layoutMode);
        setThemePreference(s.themePreference);
        setPreferredDimension(s.preferredDimension);
        setQualityTier(s.qualityTier);
        setAudioVolume(s.audioVolume);
        setAudioMuted(s.muted);
      }
    });
    return () => {
      disposed = true;
      window.clearTimeout(bootstrapTimer);
      unsubSync();
      unsubscribeBootstrap?.();
    };
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.classList.toggle('dark', resolvedTheme === 'dark');
    root.dataset.theme = resolvedTheme;
    root.dataset.sunlight = sunlightContrast ? 'true' : 'false';
    root.dataset.layout = layoutMode;
    root.style.colorScheme = resolvedTheme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      'content',
      resolvedTheme === 'dark' ? '#090d16' : '#f8fafc',
    );
    try {
      window.localStorage.setItem('mungil-theme-preference', themePreference);
      window.localStorage.setItem('mungil-layout-mode', layoutMode);
    } catch { /* Browser storage may be unavailable. */ }
  }, [resolvedTheme, sunlightContrast, themePreference, layoutMode]);

  useEffect(() => {
    if (!settingsMountedRef.current) {
      settingsMountedRef.current = true;
      return;
    }
    const snap = cloudSaveManager.getSnapshot();
    if (lastAppliedSettingsChecksumRef.current === snap.record.checksum) {
      lastAppliedSettingsChecksumRef.current = '';
      return;
    }
    cloudSaveManager.recordSettingsUpdate({
      eco30Fps,
      sunlightContrast,
      layoutMode,
      themePreference,
      preferredDimension,
      qualityTier,
      audioVolume,
      muted: audioMuted,
    });
  }, [eco30Fps, sunlightContrast, layoutMode, themePreference, preferredDimension, qualityTier, audioVolume, audioMuted]);

  const syncWorldToInspector = () => {
    setEntities(buildSceneNodesFromWorld(worldRef.current));
    setHudVersion((v) => v + 1);
  };

  const handleApplyBlueprint = (bp: GameBlueprint, playableWorld?: BowoWorldState) => {
    setGameTitle(bp.title);
    setStyleId(bp.styleId);
    setGeneratedWorldSeed(bp.seed);
    setGeneratedWorldBrief(bp.levelQuests?.[0] ?? bp.gameSpecV2?.vision.coreFantasy ?? bp.title);
    const dim = bp.generationContext?.DimensionMode ?? '2.5D';
    setPreferredDimension(dim);

    if (dim === '3D') {
      // The 3D option currently launches the procedural sandbox template.
      // Preserve the blueprint in the inspector, but do not pretend its arbitrary
      // 2D event rules are executed by the separate 3D sandbox runtime.
      setPlayExperience('sandbox');
      if (bp.prefabs.length > 0) {
        setEntities(bp.prefabs);
        setSelectedEntityId(bp.prefabs[0].id);
      }
    } else {
      // Prompt-authored prefabs, physics, terrain and goals are materialized into
      // the actual fixed-step game world before switching to Play.
      worldRef.current = playableWorld ?? createPlayableWorldFromBlueprint(bp);
      setEntities(buildSceneNodesFromWorld(worldRef.current));
      setSelectedEntityId('player_bowo');
      setPlayExperience('classic');
      setHudVersion((value) => value + 1);
    }

    setWorkspaceMode('play');
  };

  const handleLaunchAiGame = (game: AiGeneratedGamePackage) => {
    setActiveAiGame(game);
    setGameTitle(game.title);
    setPreferredDimension(game.dimension);
    setPlayExperience('ai_game');
    setWorkspaceMode('play');
  };

  const applyEntityChangesToWorld = (updatedList: SceneEntityNode[]) => {
    const w = worldRef.current;
    for (const updated of updatedList) {
      if (updated.id === 'player_bowo') {
        w.player.x = updated.x;
        w.player.y = updated.y;
        w.player.physics = { ...updated.physics };
      } else if (updated.id.startsWith('enemy_')) {
        const target = w.enemies.find((e) => `enemy_${e.id}` === updated.id);
        if (target) {
          target.x = updated.x;
          target.y = updated.y;
          target.physics = { ...updated.physics };
        }
      } else {
        const zone = w.zones.find((z) => z.id === updated.id);
        if (zone) {
          zone.x = updated.x;
          zone.y = updated.y;
          zone.physics = { ...updated.physics };
        }
      }
    }
  };

  const handleUpdateEntities = (updatedList: SceneEntityNode[]) => {
    const byId = new Map(updatedList.map((e) => [e.id, e]));
    setEntities((prev) => prev.map((e) => byId.get(e.id) ?? e));
    setActiveProjectDoc((current) => {
      if (!current) return current;
      const next = createProjectDocument({
        ...current,
        updatedAt: new Date().toISOString(),
        entities: current.entities.map((entity) => byId.get(entity.id) ?? entity),
      });
      safeJsonStorageWrite('mungil_project_' + next.projectId, next);
      return next;
    });
    applyEntityChangesToWorld(updatedList);
  };

  const handleUpdateEntity = (updated: SceneEntityNode) => {
    handleUpdateEntities([updated]);
  };

  const handleApplyPreset = (entityId: string, preset: PhysicsPresetId) => {
    applyPresetToWorldEntity(worldRef.current, entityId, preset);
  };

  const handleLoadSnapshot = (payload: Record<string, unknown>) => {
    const w = worldRef.current;
    if (typeof payload.level === 'number') w.level = Math.max(1, Math.min(3, payload.level));
    if (typeof payload.score === 'number') w.score = Math.max(0, payload.score);
    if (typeof payload.hp === 'number') w.player.hp = Math.max(1, Math.min(w.player.maxHp, payload.hp));
    if (typeof payload.shardsCollected === 'number') w.shardsCollected = Math.max(0, payload.shardsCollected);
    if (payload.settings && typeof payload.settings === 'object' && !Array.isArray(payload.settings)) {
      const s = payload.settings as Record<string, unknown>;
      if (typeof s.eco30Fps === 'boolean') setEco30Fps(s.eco30Fps);
      if (typeof s.sunlightContrast === 'boolean') setSunlightContrast(s.sunlightContrast);
      if (s.layoutMode === 'auto' || s.layoutMode === 'portrait' || s.layoutMode === 'landscape') setLayoutMode(s.layoutMode);
      if (s.themePreference === 'system' || s.themePreference === 'light' || s.themePreference === 'dark') setThemePreference(s.themePreference);
      if (s.preferredDimension === '2D' || s.preferredDimension === '2.5D' || s.preferredDimension === '3D') setPreferredDimension(s.preferredDimension);
      if (s.qualityTier === 'low' || s.qualityTier === 'balanced' || s.qualityTier === 'high') setQualityTier(s.qualityTier);
      if (typeof s.audioVolume === 'number' && Number.isFinite(s.audioVolume)) setAudioVolume(Math.max(0, Math.min(100, Math.round(s.audioVolume))));
      if (typeof s.muted === 'boolean') setAudioMuted(s.muted);
    }
    w.status = 'playing';
    syncWorldToInspector();
    setWorkspaceMode('play');
  };

  const handleImportEngineProject = async (result: Extract<EngineImportResult, { ok: true }>, switchToPlay = false) => {
    const doc = result.projectDocument;
    if (!switchToPlay) {
      const previousBindings = liveAssetBridge.getBindings();
      const previousActiveDoc = loadProjectDocumentLocal();
      assetBindingSyncSuppressedRef.current = true;
      try {
        await commitImportedProjectArchive(
          result.importedArchiveAssets ?? [],
          async () => {
            const restored = await liveAssetBridge.restoreBindings(doc.assetBindings ?? {});
            if (!restored.ok) {
              await liveAssetBridge.restoreBindings(previousBindings);
              return { ok: false, reason: restored.error ?? 'PROJECT_ASSET_BINDINGS_RESTORE_FAILED' };
            }
            const activeSave = saveProjectDocumentLocal(doc);
            if (!activeSave.ok) {
              await liveAssetBridge.restoreBindings(previousBindings);
              return { ok: false, reason: activeSave.reason ?? 'ACTIVE_PROJECT_SAVE_FAILED' };
            }
            const librarySave = doc.projectId === 'proj_active_workspace'
              ? { ok: true, bytes: 0 }
              : saveProjectToLibraryLocal(doc);
            if (!librarySave.ok) {
              if (previousActiveDoc) saveProjectDocumentLocal(previousActiveDoc);
              else clearProjectDocumentLocal();
              await liveAssetBridge.restoreBindings(previousBindings);
              return { ok: false, reason: librarySave.reason ?? 'PROJECT_LIBRARY_SAVE_FAILED' };
            }
            return { ok: true };
          },
        );
      } finally {
        assetBindingSyncSuppressedRef.current = false;
      }
    }
    setActiveProjectDoc(doc);
    setGameTitle(doc.title);
    setStyleId(doc.styleId);
    setPreferredDimension(result.preferredDimension);

    const w = worldRef.current;
    w.title = doc.title;
    w.styleId = doc.styleId;
    if (result.snapshotOverride) {
      if (typeof result.snapshotOverride.level === 'number') {
        w.level = Math.max(1, Math.min(3, result.snapshotOverride.level));
      }
      if (typeof result.snapshotOverride.score === 'number') {
        w.score = Math.max(0, result.snapshotOverride.score);
      }
      if (typeof result.snapshotOverride.hp === 'number') {
        w.player.hp = Math.max(1, Math.min(w.player.maxHp, result.snapshotOverride.hp));
      }
      if (typeof result.snapshotOverride.shardsCollected === 'number') {
        w.shardsCollected = Math.max(0, result.snapshotOverride.shardsCollected);
      }
    }

    const playerNode = doc.entities.find((n) => n.kind === 'player');
    if (playerNode) {
      w.player.x = playerNode.x;
      w.player.y = playerNode.y;
      w.player.physics = { ...playerNode.physics };
    }

    const enemyNodes = doc.entities.filter((n) => n.kind === 'enemy').slice(0, 8);
    if (enemyNodes.length > 0) {
      w.enemies = enemyNodes.map((en, idx) => {
        const isBoss = en.physics.preset === 'Heavy' || /boss|warden|keeper/i.test(en.name);
        const isSlime = en.physics.preset === 'Bouncy' || /slime/i.test(en.name);
        const maxHp = isBoss ? 140 : isSlime ? 48 : 68;
        return {
          id: idx + 1,
          name: en.name,
          kind: isBoss ? 'sentinel' : isSlime ? 'slime' : 'wisp',
          x: en.x,
          y: en.y,
          vx: isSlime ? (idx % 2 === 0 ? 75 : -75) : 0,
          vy: isSlime ? 65 : 0,
          hp: maxHp,
          maxHp,
          hurtFlash: 0,
          telegraph: 0,
          attackCd: 0.9 + idx * 0.2,
          dead: false,
          physics: { ...en.physics },
        };
      });
    }

    const platformNodes = doc.entities.filter((n) => n.kind === 'platform').slice(0, 6);
    if (platformNodes.length > 0) {
      w.zones = platformNodes.map((pl, idx) => ({
        id: pl.id || `zone_imp_${idx + 1}`,
        name: pl.name,
        x: Math.max(40, Math.min(760, pl.x - pl.physics.width / 2)),
        y: Math.max(50, Math.min(420, pl.y - pl.physics.height / 2)),
        w: Math.max(48, Math.min(240, pl.physics.width)),
        h: Math.max(36, Math.min(180, pl.physics.height)),
        physics: { ...pl.physics },
      }));
    }

    w.lastEventText = `Imported ${result.engineLabel}: ${doc.title}`;
    setEntities(doc.entities);
    setSelectedEntityId(doc.entities[0]?.id ?? 'player_bowo');
    setHudVersion((v) => v + 1);

    if (switchToPlay) {
      w.status = 'playing';
      setPlayExperience('classic');
      setWorkspaceMode('play');
    }
  };

  const handleBindTilemapToRuntime = (nextMap: Tilemap2D, switchToPlay = false): LevelRuntimeBindResult => {
    const result = bindLevelTilemapToWorld(nextMap, worldRef.current);
    setLevelTilemap(nextMap);
    const syncedEntities = buildSceneNodesFromWorld(worldRef.current);
    setEntities(syncedEntities);
    const updatedDoc = createProjectDocument({
      projectId: activeProjectDoc?.projectId ?? 'proj_active_workspace',
      title: gameTitle,
      genreId: activeProjectDoc?.genreId ?? 'action-rpg',
      styleId,
      renderMode: preferredDimension,
      targetTier: qualityTier,
      entities: syncedEntities,
      eventRules: activeProjectDoc?.eventRules ?? [],
      assetBindings: liveAssetBridge.getBindings(),
      tilemap: nextMap,
      createdAt: activeProjectDoc?.createdAt,
    });
    const activeSave = saveProjectDocumentLocal(updatedDoc);
    let projectPersisted = activeSave.ok;
    if (projectPersisted && updatedDoc.projectId !== 'proj_active_workspace') {
      const librarySave = saveProjectToLibraryLocal(updatedDoc);
      if (!librarySave.ok) {
        projectPersisted = false;
        if (activeProjectDoc) saveProjectDocumentLocal(activeProjectDoc);
      }
    }
    if (projectPersisted) setActiveProjectDoc(updatedDoc);
    setHudVersion((v) => v + 1);
    if (switchToPlay) {
      worldRef.current.status = 'playing';
      setPlayExperience('classic');
      setWorkspaceMode('play');
    }
    return result;
  };

  const handleOpenLibraryProject = async (doc: MungilProjectDocument) => {
    const previousBindings = liveAssetBridge.getBindings();
    const previousActiveDoc = loadProjectDocumentLocal();
    assetBindingSyncSuppressedRef.current = true;
    const restored = await liveAssetBridge.restoreBindings(doc.assetBindings ?? {});
    if (!restored.ok) {
      console.warn('Project asset bindings were unavailable; opening without stale bindings:', restored.error);
      await liveAssetBridge.restoreBindings({});
    }
    const activeSave = saveProjectDocumentLocal(doc);
    const librarySave = saveProjectToLibraryLocal(doc);
    if (!activeSave.ok || !librarySave.ok) {
      if (previousActiveDoc) saveProjectDocumentLocal(previousActiveDoc);
      else clearProjectDocumentLocal();
      await liveAssetBridge.restoreBindings(previousBindings);
      assetBindingSyncSuppressedRef.current = false;
      console.warn('Project could not be opened because local persistence failed.');
      return;
    }
    assetBindingSyncSuppressedRef.current = false;
    setActiveProjectDoc(doc);
    setGameTitle(doc.title);
    setStyleId(doc.styleId);
    setPreferredDimension(doc.renderMode === '2D' || doc.renderMode === '3D' ? doc.renderMode : '2.5D');
    worldRef.current.title = doc.title;
    worldRef.current.styleId = doc.styleId;
    if (doc.tilemap) {
      setLevelTilemap(doc.tilemap);
      bindLevelTilemapToWorld(doc.tilemap, worldRef.current);
    }
    setEntities(doc.entities);
    setSelectedEntityId(doc.entities[0]?.id ?? 'player_bowo');
    setHudVersion((v) => v + 1);
    setVaultSection('scene');
    setWorkspaceMode('vault');
  };

  const handleExplorePlayStory = () => {
    const title = 'Bowo: Penjaga Cahaya';
    worldRef.current = createInitialBowoWorld({ title, styleId, status: 'title' });
    setGameTitle(title);
    setEntities(buildSceneNodesFromWorld(worldRef.current));
    setSelectedEntityId('player_bowo');
    setGeneratedWorldBrief('');
    setPlayExperience('classic');
    setWorkspaceMode('play');
  };

  const handleExplorePlaySandbox = () => {
    setGeneratedWorldBrief('');
    setPlayExperience('sandbox');
    setWorkspaceMode('play');
  };

  const handleSelectWorkspace = (mode: WorkspaceMode) => {
    if (mode === 'vault' && vaultSection === 'scene') {
      syncWorldToInspector();
    }
    setWorkspaceMode(mode);
  };

  const handlePrimaryHeaderAction = () => {
    setWorkspaceMode((current) => (current === 'studio' ? 'play' : 'studio'));
  };

  const w = worldRef.current;

  return (
    <div className="mungil-shell flex h-dvh w-screen flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#090d16] dark:text-slate-100">
      <header className="mungil-header z-30 flex h-12 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-md md:gap-8 md:px-6 dark:border-slate-800/80 dark:bg-[#0d1320]/95">
        <span className="text-sm font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
          MungilEngine
        </span>

        <nav aria-label="Primary navigation" className="hidden md:flex min-w-0 items-center gap-6">
          {(
            [
              { id: 'explore', label: 'Explore' },
              { id: 'studio', label: 'Create' },
              { id: 'play', label: 'Play' },
              { id: 'vault', label: 'My Games' },
            ] as const
          ).map((item) => {
            const active = workspaceMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => handleSelectWorkspace(item.id)}
                className={`min-h-[44px] px-1 text-sm font-medium transition whitespace-nowrap shrink-0 cursor-pointer border-b-2 text-center ${
                  active
                    ? 'border-amber-500 text-slate-950 dark:text-white font-semibold'
                    : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="layout-mode-toggle"
            onClick={() =>
              setLayoutMode((mode) => (mode === 'auto' ? 'portrait' : mode === 'portrait' ? 'landscape' : 'auto'))
            }
            aria-label={`Layout: ${layoutMode}`}
            title={`Layout: ${layoutMode}`}
            className="inline-flex min-h-[44px] min-w-[44px] md:px-3 items-center justify-center gap-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Smartphone className="h-4 w-4 shrink-0" />
            <span className="hidden md:inline capitalize">{layoutMode}</span>
          </button>
          <button
            type="button"
            onClick={handlePrimaryHeaderAction}
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-amber-500 px-3.5 text-xs font-bold text-slate-950 transition hover:bg-amber-400 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{workspaceMode === 'studio' ? 'Open Play' : 'Create Game'}</span>
          </button>
        </div>
      </header>

      <main className={`relative min-h-0 min-w-0 flex-1 flex flex-col pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0 ${workspaceMode === 'vault' ? '[@media(max-height:480px)]:overflow-y-auto' : ''}`}>
        {workspaceMode === 'vault' && (
          <div className="mungil-vault-bar flex shrink-0 items-center justify-between gap-2 overflow-x-auto border-b border-slate-200 bg-white px-3 py-1.5 sm:px-6 dark:border-slate-800/80 dark:bg-[#0d1320]">
            <div className="inline-flex shrink-0 rounded-xl bg-slate-100 p-1 dark:bg-[#090d16]" role="tablist" aria-label="Vault sections">
              {(
                [
                  { id: 'assets', label: 'Assets' },
                  { id: 'projects', label: 'My Games' },
                  { id: 'scene', label: 'Saves' },
                  { id: 'tools', label: 'Tools' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={vaultSection === tab.id}
                  onClick={() => {
                    if (tab.id === 'scene') syncWorldToInspector();
                    setVaultSection(tab.id);
                  }}
                  className={`min-h-9 rounded-lg px-2.5 sm:px-3 text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
                    vaultSection === tab.id
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-amber-500 dark:text-slate-950'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setThemePreference((value) => (value === 'system' ? 'light' : value === 'light' ? 'dark' : 'system'))}
                aria-label={`Theme: ${themePreference}`}
                title={`Theme: ${themePreference}`}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                {themePreference === 'system' ? <Monitor className="h-3.5 w-3.5" /> : resolvedTheme === 'light' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline capitalize">{themePreference}</span>
              </button>
              <button
                type="button"
                onClick={() => setSunlightContrast((value) => !value)}
                aria-pressed={sunlightContrast}
                aria-label="High contrast"
                className={`min-h-9 rounded-lg border px-2.5 text-xs font-medium transition whitespace-nowrap cursor-pointer ${
                  sunlightContrast
                    ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                Contrast
              </button>
            </div>
          </div>
        )}

        <div className="relative min-h-0 flex-1">
          <Suspense fallback={<div className="flex h-full min-h-48 items-center justify-center text-sm text-slate-500 dark:text-slate-400" role="status" aria-live="polite">Loading…</div>}>
            {workspaceMode === 'explore' && (
              <ExploreDashboardPanel
                onCreate={() => setWorkspaceMode('studio')}
                onCreateWithPrompt={(prompt, dimension) => {
                  setPreferredDimension(dimension);
                  setStudioSeedRequest({ id: Date.now(), prompt, dimension });
                  setWorkspaceMode('studio');
                }}
                onPlayStory={handleExplorePlayStory}
                onPlaySandbox={handleExplorePlaySandbox}
              />
            )}
            {workspaceMode === 'play' && playExperience === 'ai_game' && activeAiGame && (
              <AiGamePlayer
                game={activeAiGame}
                onGameUpdated={(next) => {
                  setActiveAiGame(next);
                  setGameTitle(next.title);
                }}
                onBackToCreate={() => setWorkspaceMode('studio')}
              />
            )}
            {workspaceMode === 'play' && playExperience === 'ai_game' && !activeAiGame && (
              <SandboxViewport
                autoStart={autoStart || Boolean(generatedWorldBrief)}
                styleId={styleId}
                initialSeed={generatedWorldSeed}
                initialBrief={generatedWorldBrief}
                onSwitchToClassicModes={() => setPlayExperience('classic')}
              />
            )}
            {workspaceMode === 'play' && playExperience === 'sandbox' && (
              <SandboxViewport
                autoStart={autoStart || Boolean(generatedWorldBrief)}
                styleId={styleId}
                initialSeed={generatedWorldSeed}
                initialBrief={generatedWorldBrief}
                onSwitchToClassicModes={() => setPlayExperience('classic')}
              />
            )}
            {workspaceMode === 'play' && playExperience === 'classic' && (
              <GameViewport
                worldRef={worldRef}
                styleId={styleId}
                gameTitle={gameTitle}
                eco30Fps={eco30Fps}
                onToggleEco30Fps={() => setEco30Fps((value) => !value)}
                onSyncHud={syncWorldToInspector}
                autoStart={autoStart}
                preferredDimension={preferredDimension}
              />
            )}
            {workspaceMode === 'studio' && (
              <UnifiedMediaStudio
                activeStyleId={styleId}
                preferredDimension={preferredDimension}
                initialConceptSeed={studioSeedRequest}
                onApplyBlueprint={handleApplyBlueprint}
                onLaunchAiGame={handleLaunchAiGame}
                onAssetApplied={() => setHudVersion((v) => v + 1)}
                onSelectStyle={(next) => {
                  setStyleId(next);
                  worldRef.current.styleId = next;
                  setHudVersion((v) => v + 1);
                }}
              />
            )}
            {workspaceMode === 'vault' && vaultSection === 'projects' && (
              <LibraryDashboardPanel
                view="home"
                currentProject={
                  activeProjectDoc ??
                  createProjectDocument({
                    projectId: 'proj_active_workspace',
                    title: gameTitle,
                    styleId,
                    renderMode: preferredDimension,
                    targetTier: qualityTier,
                    entities,
                    tilemap: levelTilemap,
                  })
                }
                onOpenAssets={() => setVaultSection('assets')}
                onOpenProject={handleOpenLibraryProject}
                onRestoreProject={handleImportEngineProject}
              />
            )}
            {workspaceMode === 'vault' && vaultSection === 'scene' && (
              <InspectorSavePanel
                entities={entities}
                selectedEntityId={selectedEntityId}
                onSelectEntity={setSelectedEntityId}
                onUpdateEntity={handleUpdateEntity}
                onUpdateEntities={handleUpdateEntities}
                onApplyPreset={handleApplyPreset}
                levelTilemap={levelTilemap}
                onChangeLevelTilemap={setLevelTilemap}
                onBindTilemapToRuntime={handleBindTilemapToRuntime}
                currentSnapshot={{
                  title: w.title,
                  level: w.level,
                  score: w.score,
                  hp: w.player.hp,
                  maxHp: w.player.maxHp,
                  shards: w.shardsCollected,
                  styleId: w.styleId,
                  payload: { level: w.level, score: w.score, hp: w.player.hp, shardsCollected: w.shardsCollected },
                }}
                playerSettings={{
                  eco30Fps,
                  sunlightContrast,
                  layoutMode,
                  themePreference,
                  preferredDimension,
                  qualityTier,
                  audioVolume,
                  muted: audioMuted,
                }}
                onUpdatePlayerSettings={(partial) => {
                  if (typeof partial.eco30Fps === 'boolean') setEco30Fps(partial.eco30Fps);
                  if (typeof partial.sunlightContrast === 'boolean') setSunlightContrast(partial.sunlightContrast);
                  if (partial.layoutMode) setLayoutMode(partial.layoutMode);
                  if (partial.themePreference) setThemePreference(partial.themePreference);
                  if (partial.preferredDimension) setPreferredDimension(partial.preferredDimension);
                  if (partial.qualityTier) setQualityTier(partial.qualityTier);
                  if (typeof partial.audioVolume === 'number') setAudioVolume(partial.audioVolume);
                  if (typeof partial.muted === 'boolean') setAudioMuted(partial.muted);
                }}
                onLoadSnapshot={handleLoadSnapshot}
                onImportEngineProject={handleImportEngineProject}
              />
            )}
            {workspaceMode === 'vault' && vaultSection === 'tools' && <DeveloperToolsPanel />}
            {assetsMounted && <AssetWorkshopPanel active={assetsActive} onApplyToPlay={() => setWorkspaceMode('play')} />}
          </Suspense>
        </div>
      </main>

      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 grid h-16 grid-cols-4 items-center border-t border-slate-200 bg-white/95 pb-safe backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0d1320]/95"
      >
        {(
          [
            { id: 'explore', label: 'Explore', Icon: Compass },
            { id: 'studio', label: 'Create', Icon: Wand2 },
            { id: 'play', label: 'Play', Icon: Gamepad2 },
            { id: 'vault', label: 'My Games', Icon: FolderKanban },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = workspaceMode === id;
          return (
            <button
              key={id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => handleSelectWorkspace(id)}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition active:scale-95 whitespace-nowrap cursor-pointer ${
                active
                  ? 'text-amber-600 dark:text-amber-400 font-semibold'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <Icon className="h-5 w-5 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default App;
