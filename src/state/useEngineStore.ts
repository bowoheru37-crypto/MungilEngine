import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IMPLEMENTED_MCP_TOOL_IDS, LOCAL_MCP_TOOLS } from '../engine/aiMcpAgent';
import {
  AiPlayMode,
  AnalyticsSummary,
  ArenaMode,
  ArtStyleId,
  AuthProfile,
  Camera3DPresetId,
  DEFAULT_STYLE_OVERRIDES,
  DeviceProfile,
  DeviceTierId,
  EventRuleSpec,
  GameShellState,
  GeneratedCharacterSpec,
  GeneratedGameBlueprintSpec,
  GenreTemplate,
  GitHubRepoCategory,
  GitHubRepoPlugin,
  HudSnapshot,
  HybridRender5Mode,
  LanguageCode,
  PerspectiveConnectorId,
  PhysicsMode,
  RenderMode,
  SaveSlotSummary,
  SceneEntityNode,
  StudioTab,
  StyleOverrides,
  TouchControlConfig,
  VisualQualityPresetId,
  WeatherKind,
  WizardGameSpec,
  createDeviceProfile,
  createUniqueId,
} from '../engine/models';
import { runQolbu8StageAudit } from '../engine/qolbuCore';
import { appendEntity, createDefaultSceneEntities, createSceneEntity } from '../engine/sceneHierarchy';
import {
  GameWorld,
  createLevelWorld,
  extractWorldSaveProgress,
  restoreWorldFromSave,
  selectVisualNovelChoice,
  toHudSnapshot,
  usePotion,
} from '../engine/simulation';
import { SimEvent } from '../engine/simulationData';
import { soundEngine } from '../engine/soundEngine';
import {
  AssetManager,
  buildSavePayload,
  deleteSlotLocal,
  exportSlotJson,
  getLatestSaveSlot,
  listSaveSummaries,
  loadAnalytics,
  loadAuthProfile,
  loadEventRules,
  loadPixelGrid,
  loadTilemap,
  loadTouchConfig,
  loadWizardGames,
  parseAndMigrateSave,
  saveAnalytics,
  saveAuthProfile,
  saveEventRules,
  savePixelGrid,
  saveSlotLocal,
  saveTilemap,
  saveTouchConfig,
  saveWizardGames,
  loadSlotLocal,
} from '../engine/storage';

export interface AppUiState {
  shellState: GameShellState;
  studioTab: StudioTab;
  gameName: string;
  activeLevel: number;
  requestedTier: DeviceTierId;
  powerSaveAuto: boolean;
  deviceProfile: DeviceProfile;
  styleId: ArtStyleId;
  customPalettes: Partial<Record<ArtStyleId, string[]>>;
  styleOverrides: StyleOverrides;
  renderMode: RenderMode;
  physicsMode: PhysicsMode;
  weather: WeatherKind;
  practiceMode: boolean;
  physicsDebug: boolean;
  activeGenreId: string;
  aiMode: AiPlayMode;
  perspectiveConnector: PerspectiveConnectorId;
  cameraPreset: Camera3DPresetId;
  hybridMode: HybridRender5Mode;
  activeGitHubRepoId: string;
  visualQuality: VisualQualityPresetId;
  sceneEntities: SceneEntityNode[];
  speedMul: number;
  gravityMul: number;
  touchConfig: TouchControlConfig;
  darkTheme: boolean;
  lang: LanguageCode;
  fontSizePx: number;
  highContrast: boolean;
  reduceShake: boolean;
  muted: boolean;
  isOnline: boolean;
  auth: AuthProfile;
  analyticsEnabled: boolean;
  analytics: AnalyticsSummary;
  customCharacter: GeneratedCharacterSpec | null;
  eventRules: EventRuleSpec[];
  myWizardGames: WizardGameSpec[];
  activeArenaSpec: WizardGameSpec | null;
  forcedArenaMode: ArenaMode | null;
  saveSummaries: SaveSlotSummary[];
  latestSave: SaveSlotSummary | null;
  hud: HudSnapshot;
  statusBanner: string | null;
  mcpLogs: string[];
  pixelGrid: number[];
  tilemap: number[];
}

export function triggerFileDownload(filename: string, content: string | Uint8Array, mime = 'text/plain'): void {
  const blob =
    content instanceof Uint8Array
      ? new Blob([content.buffer as ArrayBuffer], { type: mime })
      : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback
  }
  return false;
}

export function useEngineStore() {
  const worldRef = useRef<GameWorld>(createLevelWorld(1));
  const assetManagerRef = useRef<AssetManager>(new AssetManager());

  const [state, setState] = useState<AppUiState>(() => {
    const profile = createDeviceProfile('auto', true);
    const touchConfig = loadTouchConfig();
    const auth = loadAuthProfile();
    const analytics = loadAnalytics();
    const eventRules = loadEventRules();
    const myWizardGames = loadWizardGames();
    const saveSummaries = listSaveSummaries();
    const latestSave = getLatestSaveSlot();
    const pixelGrid = loadPixelGrid(16);
    const tilemap = loadTilemap();

    return {
      shellState: 'LANDING',
      studioTab: 'play',
      gameName: 'Bowo: Penjaga Cahaya',
      activeLevel: 1,
      requestedTier: 'auto',
      powerSaveAuto: true,
      deviceProfile: profile,
      styleId: 'pixel',
      customPalettes: {},
      styleOverrides: { ...DEFAULT_STYLE_OVERRIDES },
      renderMode: '2.5D',
      physicsMode: 'Arcade',
      weather: 'Cerah',
      practiceMode: false,
      physicsDebug: false,
      activeGenreId: 'platformer',
      aiMode: 'off',
      perspectiveConnector: '2_5d_parallax',
      cameraPreset: 'follow_3_4',
      hybridMode: 'hybrid_2_5d_billboard',
      activeGitHubRepoId: 'gh_axmol',
      visualQuality: 'mobile_eco',
      sceneEntities: createDefaultSceneEntities(1),
      speedMul: 1,
      gravityMul: 1,
      touchConfig,
      darkTheme: true,
      lang: 'id',
      fontSizePx: 14,
      highContrast: false,
      reduceShake: false,
      muted: false,
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
      auth,
      analyticsEnabled: true,
      analytics,
      customCharacter: null,
      eventRules,
      myWizardGames,
      activeArenaSpec: null,
      forcedArenaMode: null,
      saveSummaries,
      latestSave,
      hud: toHudSnapshot(worldRef.current, profile.targetFps, profile.dynamicScale, 'off'),
      statusBanner: null,
      mcpLogs: [`[MCP] ${IMPLEMENTED_MCP_TOOL_IDS.size}/${LOCAL_MCP_TOOLS.length} tools implemented; remaining tools are planned.`],
      pixelGrid,
      tilemap,
    };
  });

  useEffect(() => {
    const onOnline = () => setState((s) => ({ ...s, isOnline: true }));
    const onOffline = () => setState((s) => ({ ...s, isOnline: false }));
    const onVisibility = () => {
      if (document.hidden) soundEngine.suspend();
      else soundEngine.resume();
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibility);
      soundEngine.stopTracker();
    };
  }, []);

  const showBanner = useCallback((msg: string) => {
    setState((s) => ({ ...s, statusBanner: msg }));
  }, []);

  const clearBanner = useCallback(() => {
    setState((s) => ({ ...s, statusBanner: null }));
  }, []);

  const openStudioTab = useCallback((tab: StudioTab) => {
    soundEngine.stopTracker();
    setState((s) => ({ ...s, shellState: 'STUDIO', studioTab: tab }));
  }, []);

  const backToLanding = useCallback(() => {
    soundEngine.stopTracker();
    setState((s) => ({ ...s, shellState: 'LANDING' }));
  }, []);

  const openTitleStage = useCallback(() => {
    soundEngine.stopTracker();
    setState((s) => ({ ...s, shellState: 'TITLE' }));
  }, []);

  const startOrRestartLevel = useCallback(
    (level?: number, genre?: GenreTemplate, aiOverride?: AiPlayMode) => {
      setState((prev) => {
        const lvl = Math.min(3, Math.max(1, level ?? prev.activeLevel));
        const nextGenreId = genre?.id ?? prev.activeGenreId;
        const nextAi = aiOverride ?? prev.aiMode;
        const nextRender = genre?.renderMode ?? prev.renderMode;
        const nextPhysics = genre?.physicsMode ?? prev.physicsMode;
        const nextStyle = genre?.styleId ?? prev.styleId;
        const nextWeather = genre?.weather ?? prev.weather;
        const nextGrav = genre?.gravityMul ?? prev.gravityMul;
        const nextSpd = genre?.speedMul ?? prev.speedMul;

        assetManagerRef.current.loadLevelBundle(lvl);
        worldRef.current = createLevelWorld(lvl, prev.customCharacter, nextGenreId);
        const nextAnalytics = prev.analyticsEnabled
          ? { ...prev.analytics, sessions: prev.analytics.sessions + 1 }
          : prev.analytics;
        if (prev.analyticsEnabled) saveAnalytics(nextAnalytics);
        soundEngine.startTracker(lvl);

        return {
          ...prev,
          shellState: 'PLAYING',
          activeLevel: lvl,
          activeGenreId: nextGenreId,
          aiMode: nextAi,
          renderMode: nextRender,
          physicsMode: nextPhysics,
          styleId: nextStyle,
          weather: nextWeather,
          gravityMul: nextGrav,
          speedMul: nextSpd,
          sceneEntities: createDefaultSceneEntities(lvl),
          analytics: nextAnalytics,
          hud: toHudSnapshot(worldRef.current, prev.deviceProfile.targetFps, prev.deviceProfile.dynamicScale, nextAi),
        };
      });
    },
    []
  );

  const launchBlueprint = useCallback((bp: GeneratedGameBlueprintSpec) => {
    assetManagerRef.current.loadLevelBundle(1);
    setState((prev) => {
      worldRef.current = createLevelWorld(1, prev.customCharacter, bp.genreId);
      const mergedRules = [...bp.rules, ...prev.eventRules].slice(0, 64);
      saveEventRules(mergedRules);
      soundEngine.startTracker(1);
      return {
        ...prev,
        shellState: 'PLAYING',
        gameName: bp.title,
        activeLevel: 1,
        activeGenreId: bp.genreId,
        perspectiveConnector: bp.perspective,
        cameraPreset: bp.cameraPreset,
        hybridMode: bp.hybridMode,
        physicsMode: bp.physicsMode,
        renderMode: bp.renderMode,
        styleId: bp.styleId,
        weather: bp.weather,
        aiMode: bp.aiMode,
        eventRules: mergedRules,
        hud: toHudSnapshot(worldRef.current, prev.deviceProfile.targetFps, prev.deviceProfile.dynamicScale, bp.aiMode),
      };
    });
  }, []);

  const pauseGame = useCallback(() => {
    setState((prev) => {
      if (prev.shellState !== 'PLAYING') return prev;
      soundEngine.stopTracker();
      return { ...prev, shellState: 'PAUSED' };
    });
  }, []);

  const resumeGame = useCallback(() => {
    setState((prev) => {
      if (prev.shellState !== 'PAUSED') return prev;
      soundEngine.startTracker(prev.activeLevel);
      return { ...prev, shellState: 'PLAYING' };
    });
  }, []);

  const saveProgress = useCallback((slotId: string): { ok: boolean; bytes: number } => {
    let result = { ok: false, bytes: 0 };
    setState((prev) => {
      const ws = extractWorldSaveProgress(worldRef.current);
      const payload = buildSavePayload({
        slotId,
        gameTitle: prev.gameName,
        level: worldRef.current.level,
        hp: worldRef.current.player.hp,
        energy: Math.round(worldRef.current.player.energy),
        coins: worldRef.current.coinsTotal,
        shards: worldRef.current.shardsTotal,
        score: worldRef.current.score,
        kills: worldRef.current.kills,
        potions: worldRef.current.potions,
        styleId: prev.styleId,
        worldState: ws,
      });
      result = saveSlotLocal(slotId, payload);
      return {
        ...prev,
        saveSummaries: listSaveSummaries(),
        latestSave: getLatestSaveSlot(),
      };
    });
    return result;
  }, []);

  const syncWorldEventsAndHud = useCallback(
    (events: SimEvent[], fps: number) => {
      for (const ev of events) {
        soundEngine.playSfx(ev.type, ev.panX);
      }
      const w = worldRef.current;
      if (w.status === 'level_clear') {
        const nextLvl = Math.min(3, w.level + 1);
        saveProgress('auto');
        startOrRestartLevel(nextLvl);
        return;
      }
      if (w.status === 'victory') {
        soundEngine.stopTracker();
        saveProgress('auto');
        setState((prev) => ({
          ...prev,
          shellState: 'VICTORY',
          hud: toHudSnapshot(w, fps, prev.deviceProfile.dynamicScale, prev.aiMode),
        }));
        return;
      }
      if (w.status === 'gameover') {
        soundEngine.stopTracker();
        setState((prev) => {
          const nextAn = prev.analyticsEnabled
            ? { ...prev.analytics, deaths: prev.analytics.deaths + 1 }
            : prev.analytics;
          if (prev.analyticsEnabled) saveAnalytics(nextAn);
          return {
            ...prev,
            shellState: 'GAMEOVER',
            analytics: nextAn,
            hud: toHudSnapshot(w, fps, prev.deviceProfile.dynamicScale, prev.aiMode),
          };
        });
        return;
      }

      setState((prev) => ({
        ...prev,
        hud: toHudSnapshot(w, fps, prev.deviceProfile.dynamicScale, prev.aiMode),
      }));
    },
    [saveProgress, startOrRestartLevel]
  );

  const triggerPotion = useCallback(() => {
    if (usePotion(worldRef.current)) {
      soundEngine.playSfx('potion');
      setState((prev) => ({
        ...prev,
        hud: toHudSnapshot(worldRef.current, prev.hud.fps, prev.deviceProfile.dynamicScale, prev.aiMode),
      }));
    }
  }, []);

  const chooseVnOption = useCallback((index: number) => {
    if (selectVisualNovelChoice(worldRef.current, index)) {
      soundEngine.playSfx('shard');
      setState((prev) => ({
        ...prev,
        hud: toHudSnapshot(worldRef.current, prev.hud.fps, prev.deviceProfile.dynamicScale, prev.aiMode),
      }));
    }
  }, []);

  const loadProgress = useCallback((slotId: string, launchImmediately: boolean): boolean => {
    const parsed = loadSlotLocal(slotId);
    if (!parsed) return false;
    const d = parsed.data;
    assetManagerRef.current.loadLevelBundle(d.level);
    setState((prev) => {
      worldRef.current = restoreWorldFromSave(d, prev.customCharacter);
      if (launchImmediately) soundEngine.startTracker(d.level);
      return {
        ...prev,
        activeLevel: d.level,
        activeGenreId: worldRef.current.genreId,
        styleId: (d.styleId as ArtStyleId) || prev.styleId,
        shellState: launchImmediately ? 'PLAYING' : prev.shellState,
        hud: toHudSnapshot(worldRef.current, prev.deviceProfile.targetFps, prev.deviceProfile.dynamicScale, prev.aiMode),
      };
    });
    return true;
  }, []);

  const importSaveJson = useCallback((rawJson: string): string => {
    try {
      const parsed = parseAndMigrateSave(rawJson, '1');
      if (!parsed.checksumValid) {
        return 'Import rejected: checksum mismatch. Existing saves were not changed.';
      }
      saveSlotLocal('1', parsed.data);
      setState((prev) => ({
        ...prev,
        saveSummaries: listSaveSummaries(),
        latestSave: getLatestSaveSlot(),
      }));
      return `Imported to Slot 1 (Migrated=${parsed.migrated}, Checksum=${parsed.checksumValid})`;
    } catch (err) {
      return `Import failed: ${err instanceof Error ? err.message : 'Invalid JSON'}`;
    }
  }, []);

  const deleteSave = useCallback((slotId: string) => {
    deleteSlotLocal(slotId);
    setState((prev) => ({
      ...prev,
      saveSummaries: listSaveSummaries(),
      latestSave: getLatestSaveSlot(),
    }));
  }, []);

  const exportSave = useCallback((slotId: string) => exportSlotJson(slotId), []);

  const addBonusCoinsPotions = useCallback((coins: number, potions: number) => {
    worldRef.current.coinsTotal += coins;
    worldRef.current.potions += potions;
    setState((prev) => ({
      ...prev,
      hud: toHudSnapshot(worldRef.current, prev.hud.fps, prev.deviceProfile.dynamicScale, prev.aiMode),
    }));
  }, []);

  const setDeviceTier = useCallback((tier: DeviceTierId, powerSave?: boolean) => {
    setState((prev) => {
      const ps = powerSave ?? prev.powerSaveAuto;
      const nextProfile = createDeviceProfile(tier, ps);
      return { ...prev, requestedTier: tier, powerSaveAuto: ps, deviceProfile: nextProfile };
    });
  }, []);

  const updateSettings = useCallback((updater: (prev: AppUiState) => AppUiState) => {
    setState((prev) => {
      const next = updater(prev);
      if (next.touchConfig !== prev.touchConfig) saveTouchConfig(next.touchConfig);
      if (next.auth !== prev.auth) saveAuthProfile(next.auth);
      if (next.eventRules !== prev.eventRules) saveEventRules(next.eventRules);
      if (next.myWizardGames !== prev.myWizardGames) saveWizardGames(next.myWizardGames);
      if (next.pixelGrid !== prev.pixelGrid) savePixelGrid(next.pixelGrid);
      if (next.tilemap !== prev.tilemap) saveTilemap(next.tilemap);
      if (next.muted !== prev.muted) soundEngine.setMuted(next.muted);
      return next;
    });
  }, []);

  const executeLocalMcpTool = useCallback((toolId: string) => {
    setState((prev) => {
      let logLine = `[MCP] Tool '${toolId}' is planned (no handler yet).`;
      let next = prev;

      if (toolId === 'list_tools') {
        logLine = `[MCP] ${IMPLEMENTED_MCP_TOOL_IDS.size}/${LOCAL_MCP_TOOLS.length} tools active: ${Array.from(IMPLEMENTED_MCP_TOOL_IDS).join(', ')}`;
      } else if (toolId === 'validate_game') {
        const report = runQolbu8StageAudit(prev.hud.drawCalls, prev.hud.heapMb);
        logLine = `[MCP] Qolbu 8-Stage Audit: passed=${report.allPassed} (${report.fuzzBlockedCount}/${report.fuzzEventsTested} fuzz blocked)`;
      } else if (toolId === 'spawn_entity') {
        const added = createSceneEntity({
          id: createUniqueId('ent_mcp', prev.sceneEntities.map((e) => e.id)),
          name: 'MCP Slime',
          kind: 'enemy',
          x: 200,
          y: 120,
        });
        const nextEntities = appendEntity(prev.sceneEntities, added);
        if (nextEntities) {
          next = { ...prev, sceneEntities: nextEntities };
          logLine = '[MCP] Spawned MCP Slime into Scene Hierarchy.';
        } else {
          logLine = '[MCP] Scene capacity reached or validation failed.';
        }
      } else if (toolId === 'play_ai') {
        next = { ...prev, studioTab: 'arena', forcedArenaMode: 'solo' };
        logLine = '[MCP] Launched Qolbu Arena in Solo AI mode.';
      } else if (toolId === 'co_play_ai') {
        next = { ...prev, studioTab: 'arena', forcedArenaMode: 'coplay' };
        logLine = '[MCP] Launched Qolbu Arena in Co-Play mode.';
      } else if (toolId === 'vs_ai') {
        next = { ...prev, studioTab: 'arena', forcedArenaMode: 'vs' };
        logLine = '[MCP] Launched Qolbu Arena in VS Boss Kala mode.';
      } else if (toolId === 'export_game') {
        next = { ...prev, studioTab: 'export' };
        logLine = '[MCP] Switched to Export & Build Pack tab.';
      }

      return { ...next, mcpLogs: [logLine, ...prev.mcpLogs].slice(0, 14) };
    });
  }, []);

  const playWizardGame = useCallback((spec: WizardGameSpec) => {
    const forcedArenaMode: ArenaMode =
      spec.aiMode === 'Sendiri' ? 'solo' : spec.aiMode === 'Lawan' ? 'vs' : 'coplay';
    setState((prev) => ({
      ...prev,
      shellState: 'STUDIO',
      studioTab: 'arena',
      activeArenaSpec: spec,
      forcedArenaMode,
    }));
  }, []);

  const searchGitHubReposLive = useCallback(
    async (
      query: string,
      category: GitHubRepoCategory,
      localFallback: GitHubRepoPlugin[]
    ): Promise<{ results: GitHubRepoPlugin[]; mode: string; note: string }> => {
      const cleanQuery = query.trim() || 'lightweight game engine raycaster';
      try {
        const res = await fetch(
          `https://api.github.com/search/repositories?q=${encodeURIComponent(cleanQuery + ' in:name,description')}&sort=stars&order=desc&per_page=6`,
          { headers: { Accept: 'application/vnd.github+json' } }
        );
        if (!res.ok) {
          return {
            results: localFallback,
            mode: 'curated-offline',
            note: `GitHub API returned ${res.status} — using curated offline patterns.`,
          };
        }
        const json = (await res.json()) as {
          items?: Array<{ id: number; full_name: string; html_url: string; stargazers_count: number; description?: string }>;
        };
        const liveItems: GitHubRepoPlugin[] = (json.items ?? []).map((item) => {
          const lower = `${item.full_name} ${item.description ?? ''}`.toLowerCase();
          const cat: GitHubRepoCategory = lower.includes('raycast')
            ? 'fake_3d_raycast'
            : lower.includes('iso')
            ? 'isometric_2_5d'
            : lower.includes('3d') || lower.includes('mesh') || lower.includes('rive')
            ? '3d_mesh_generators'
            : lower.includes('mcp') || lower.includes('ai')
            ? 'ai_game_generators'
            : 'web_mobile_lightweight';
          const starsLabel = item.stargazers_count >= 1000 ? `${(item.stargazers_count / 1000).toFixed(1)}k★` : `${item.stargazers_count}★`;
          return {
            id: `gh_live_${item.id}`,
            repo: item.full_name,
            url: item.html_url,
            category: cat,
            license: 'OSS',
            starsLabel,
            dnaPattern: (item.description ?? 'Lightweight game repository pattern.').slice(0, 120),
            supportedPerspectives: ['2d_side_h', '2_5d_parallax', 'third_person'],
            recommendedHybridMode: cat === 'fake_3d_raycast' ? 'raycast_pseudo3d' : 'hybrid_2_5d_billboard',
            recommendedCamera: cat === 'fake_3d_raycast' ? 'fps_raycast' : 'follow_3_4',
            maxDrawCallsBudget: 24,
            maxTrisBudget: cat === '3d_mesh_generators' ? 800 : 12000,
            source: 'live-github',
          };
        });
        const seen = new Set(localFallback.map((l) => l.repo.toLowerCase()));
        const merged = [...localFallback, ...liveItems.filter((l) => !seen.has(l.repo.toLowerCase()))];
        return {
          results: merged,
          mode: liveItems.length > 0 ? 'live-github' : 'curated-offline',
          note: liveItems.length > 0 ? `Synced ${liveItems.length} live GitHub repos + curated patterns.` : 'Loaded curated offline patterns.',
        };
      } catch {
        return {
          results: localFallback,
          mode: 'curated-offline',
          note: 'Offline / CORS fallback — loaded curated cleanroom GitHub patterns.',
        };
      }
    },
    []
  );

  return useMemo(
    () => ({
      state,
      worldRef,
      assetManager: assetManagerRef.current,
      showBanner,
      clearBanner,
      openStudioTab,
      backToLanding,
      openTitleStage,
      startOrRestartLevel,
      launchBlueprint,
      pauseGame,
      resumeGame,
      syncWorldEventsAndHud,
      triggerPotion,
      chooseVnOption,
      saveProgress,
      loadProgress,
      importSaveJson,
      deleteSave,
      exportSave,
      addBonusCoinsPotions,
      setDeviceTier,
      updateSettings,
      executeLocalMcpTool,
      playWizardGame,
      searchGitHubReposLive,
    }),
    [
      state,
      showBanner,
      clearBanner,
      openStudioTab,
      backToLanding,
      openTitleStage,
      startOrRestartLevel,
      launchBlueprint,
      pauseGame,
      resumeGame,
      syncWorldEventsAndHud,
      triggerPotion,
      chooseVnOption,
      saveProgress,
      loadProgress,
      importSaveJson,
      deleteSave,
      exportSave,
      addBonusCoinsPotions,
      setDeviceTier,
      updateSettings,
      executeLocalMcpTool,
      playWizardGame,
      searchGitHubReposLive,
    ]
  );
}
