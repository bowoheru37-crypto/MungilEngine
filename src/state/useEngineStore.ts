import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  engineMessageBus,
  probeHardwareCapabilities,
  resourceRegistry,
} from '../engine/architectureCore';
import { IMPLEMENTED_MCP_TOOL_IDS, LOCAL_MCP_TOOLS } from '../engine/aiMcpAgent';
import {
  AiPlayMode,
  AnalyticsSummary,
  ArenaMode,
  ArtStyleId,
  AssetProvenanceEntry,
  AuthProfile,
  Camera3DPresetId,
  CapabilityTierNumber,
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
  HardwareCapabilityReport,
  HudSnapshot,
  HybridRender5Mode,
  LanguageCode,
  MultiAgentPipelineRun,
  PerspectiveConnectorId,
  PhysicsMode,
  RenderMode,
  RendererBackendId,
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
  isAllowedSaveSlot,
} from '../engine/storage';

export interface ProjectSnapshotSlice {
  gameName: string;
  activeLevel: number;
  activeGenreId: string;
  styleId: ArtStyleId;
  customPalettes: Partial<Record<ArtStyleId, string[]>>;
  styleOverrides: StyleOverrides;
  renderMode: RenderMode;
  physicsMode: PhysicsMode;
  weather: WeatherKind;
  sceneEntities: SceneEntityNode[];
  eventRules: EventRuleSpec[];
}

export interface AppUiState {
  shellState: GameShellState;
  studioTab: StudioTab;
  gameName: string;
  activeLevel: number;
  requestedTier: DeviceTierId;
  powerSaveAuto: boolean;
  deviceProfile: DeviceProfile;
  capabilityReport: HardwareCapabilityReport;
  rendererBackend: RendererBackendId;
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
  provenanceRegistry: AssetProvenanceEntry[];
  lastPipelineRun: MultiAgentPipelineRun | null;
  autosaveRecovered: boolean;
  saveSummaries: SaveSlotSummary[];
  latestSave: SaveSlotSummary | null;
  hud: HudSnapshot;
  statusBanner: string | null;
  mcpLogs: string[];
  pixelGrid: number[];
  tilemap: number[];
}

const STUDIO_AUTOSAVE_KEY = 'mungil_v7_studio_autosave';

function snapshotFromState(s: AppUiState): ProjectSnapshotSlice {
  return {
    gameName: s.gameName,
    activeLevel: s.activeLevel,
    activeGenreId: s.activeGenreId,
    styleId: s.styleId,
    customPalettes: s.customPalettes,
    styleOverrides: s.styleOverrides,
    renderMode: s.renderMode,
    physicsMode: s.physicsMode,
    weather: s.weather,
    sceneEntities: s.sceneEntities,
    eventRules: s.eventRules,
  };
}

function isSnapshotChanged(a: ProjectSnapshotSlice, b: ProjectSnapshotSlice): boolean {
  return (
    a.gameName !== b.gameName ||
    a.activeLevel !== b.activeLevel ||
    a.activeGenreId !== b.activeGenreId ||
    a.styleId !== b.styleId ||
    a.renderMode !== b.renderMode ||
    a.physicsMode !== b.physicsMode ||
    a.weather !== b.weather ||
    a.sceneEntities !== b.sceneEntities ||
    a.eventRules !== b.eventRules ||
    a.styleOverrides !== b.styleOverrides ||
    a.customPalettes !== b.customPalettes
  );
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const AUTOSAVE_MAX_CHARS = 262144;
const VALID_AUTOSAVE_STYLES = new Set<ArtStyleId>([
  'pixel',
  'anime',
  'cartoon',
  'minimal',
  'retro',
  'cyberpunk',
  'lowpoly',
  'watercolor',
  'chibi',
  'isometric',
  'silhouette',
  'voxel',
]);
const VALID_LUT_IDS = new Set(['neutral', 'dawn_warm', 'storm_cool', 'obsidian_noir', 'arcade_crt']);

export function sanitizeDownloadFilename(filename: string): string {
  const base = String(filename ?? '')
    .split(/[\\/]/)
    .pop() ?? '';
  const cleaned = base.replace(/\.\./g, '').replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '');
  return cleaned.slice(0, 80) || 'mungil_export.dat';
}

export function validateGitHubRepoUrl(rawUrl: unknown): string {
  try {
    const parsed = new URL(String(rawUrl ?? ''));
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'github.com' || parsed.hostname.endsWith('.github.com'))
    ) {
      return parsed.toString();
    }
  } catch {
    // fallback below
  }
  return 'https://github.com';
}

export function sanitizeAutosaveSlice(raw: string): Partial<ProjectSnapshotSlice> | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > AUTOSAVE_MAX_CHARS) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.sceneEntities) || obj.sceneEntities.length === 0) return null;

  const clampNum = (v: unknown, def: number, lo: number, hi: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
  };
  const safeStr = (v: unknown, def: string, maxLen: number) => {
    if (typeof v !== 'string') return def;
    let out = '';
    for (let i = 0; i < v.length; i += 1) {
      const code = v.charCodeAt(i);
      if (code >= 0x20 && code !== 0x7f) out += v[i];
    }
    return out.trim().slice(0, maxLen) || def;
  };

  const entities: SceneEntityNode[] = [];
  for (let i = 0; i < obj.sceneEntities.length && entities.length < 256; i += 1) {
    const item = obj.sceneEntities[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const id = safeStr(rec.id, '', 48);
    const name = safeStr(rec.name, '', 64);
    if (!id || !name) continue;
    const rawMat = rec.material && typeof rec.material === 'object' && !Array.isArray(rec.material)
      ? (rec.material as Record<string, unknown>)
      : {};
    const albedo = typeof rawMat.albedoHex === 'string' && HEX_COLOR_RE.test(rawMat.albedoHex) ? rawMat.albedoHex : '#38bdf8';
    const lodRaw = Number(rawMat.lodTier);
    const base = createSceneEntity({
      id,
      name,
      kind:
        rec.kind === 'player' ||
        rec.kind === 'companion' ||
        rec.kind === 'enemy' ||
        rec.kind === 'pickup' ||
        rec.kind === 'platform' ||
        rec.kind === 'switch' ||
        rec.kind === 'gate'
          ? rec.kind
          : 'prop',
      x: clampNum(rec.x, 120, -2400, 4800),
      y: clampNum(rec.y, 120, -1200, 2400),
      scaleX: clampNum(rec.scaleX, 1, 0.2, 5),
      scaleY: clampNum(rec.scaleY, 1, 0.2, 5),
      rotationDeg: clampNum(rec.rotationDeg, 0, -360, 360),
      material: {
        albedoHex: albedo,
        metallic: clampNum(rawMat.metallic, 0.15, 0, 1),
        roughness: clampNum(rawMat.roughness, 0.65, 0.05, 1),
        emissive: clampNum(rawMat.emissive, 0, 0, 1),
        normalStrength: clampNum(rawMat.normalStrength, 0.5, 0, 1),
        lodTier: lodRaw === 1 || lodRaw === 2 ? lodRaw : 0,
      },
    });
    entities.push(base);
  }
  if (entities.length === 0) return null;

  const customPalettes: Partial<Record<ArtStyleId, string[]>> = {};
  if (obj.customPalettes && typeof obj.customPalettes === 'object' && !Array.isArray(obj.customPalettes)) {
    for (const [key, colors] of Object.entries(obj.customPalettes as Record<string, unknown>)) {
      if (VALID_AUTOSAVE_STYLES.has(key as ArtStyleId) && Array.isArray(colors)) {
        const cleanHex = colors
          .filter((c): c is string => typeof c === 'string' && HEX_COLOR_RE.test(c))
          .slice(0, 12);
        if (cleanHex.length > 0) {
          customPalettes[key as ArtStyleId] = cleanHex;
        }
      }
    }
  }

  const ovRaw = obj.styleOverrides && typeof obj.styleOverrides === 'object' && !Array.isArray(obj.styleOverrides)
    ? (obj.styleOverrides as Record<string, unknown>)
    : {};
  const styleOverrides: StyleOverrides = {
    outline: typeof ovRaw.outline === 'boolean' ? ovRaw.outline : DEFAULT_STYLE_OVERRIDES.outline,
    shadow: typeof ovRaw.shadow === 'boolean' ? ovRaw.shadow : DEFAULT_STYLE_OVERRIDES.shadow,
    glow: typeof ovRaw.glow === 'boolean' ? ovRaw.glow : DEFAULT_STYLE_OVERRIDES.glow,
    scanline: typeof ovRaw.scanline === 'boolean' ? ovRaw.scanline : DEFAULT_STYLE_OVERRIDES.scanline,
    sdfOutline: typeof ovRaw.sdfOutline === 'boolean' ? ovRaw.sdfOutline : DEFAULT_STYLE_OVERRIDES.sdfOutline,
    lutPreset:
      typeof ovRaw.lutPreset === 'string' && VALID_LUT_IDS.has(ovRaw.lutPreset)
        ? (ovRaw.lutPreset as StyleOverrides['lutPreset'])
        : DEFAULT_STYLE_OVERRIDES.lutPreset,
    strokeWidth: clampNum(ovRaw.strokeWidth, DEFAULT_STYLE_OVERRIDES.strokeWidth, 0.5, 6),
    brightness: clampNum(ovRaw.brightness, DEFAULT_STYLE_OVERRIDES.brightness, 0.4, 1.8),
    contrast: clampNum(ovRaw.contrast, DEFAULT_STYLE_OVERRIDES.contrast, 0.4, 1.8),
  };

  let eventRules: EventRuleSpec[] | undefined;
  if (Array.isArray(obj.eventRules)) {
    const cleanRules: EventRuleSpec[] = [];
    for (let i = 0; i < obj.eventRules.length && cleanRules.length < 64; i += 1) {
      const r = obj.eventRules[i];
      if (!r || typeof r !== 'object' || Array.isArray(r)) continue;
      const rr = r as Record<string, unknown>;
      const id = safeStr(rr.id, '', 32);
      const condition = safeStr(rr.condition, '', 48);
      const action = safeStr(rr.action, '', 48);
      if (id && condition && action) {
        cleanRules.push({
          id,
          condition,
          action,
          enabled: typeof rr.enabled === 'boolean' ? rr.enabled : true,
        });
      }
    }
    eventRules = cleanRules;
  }

  return {
    gameName: safeStr(obj.gameName, 'Bowo: Penjaga Cahaya', 64),
    activeLevel: Math.round(clampNum(obj.activeLevel, 1, 1, 3)),
    activeGenreId: safeStr(obj.activeGenreId, 'platformer', 32),
    styleId: VALID_AUTOSAVE_STYLES.has(obj.styleId as ArtStyleId) ? (obj.styleId as ArtStyleId) : 'pixel',
    customPalettes,
    styleOverrides,
    renderMode: obj.renderMode === '2D' || obj.renderMode === '3D-Stack' ? obj.renderMode : '2.5D',
    physicsMode: obj.physicsMode === 'Realistic' || obj.physicsMode === 'Zero-G' ? obj.physicsMode : 'Arcade',
    weather: obj.weather === 'Hujan' || obj.weather === 'Salju' ? obj.weather : 'Cerah',
    sceneEntities: entities,
    eventRules,
  };
}

export function triggerFileDownload(filename: string, content: string | Uint8Array, mime = 'text/plain'): void {
  const safeName = sanitizeDownloadFilename(filename);
  const blob =
    content instanceof Uint8Array
      ? new Blob([new Uint8Array(content)], { type: mime })
      : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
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
  const undoStackRef = useRef<ProjectSnapshotSlice[]>([]);
  const redoStackRef = useRef<ProjectSnapshotSlice[]>([]);
  const [historyMeta, setHistoryMeta] = useState({ canUndo: false, canRedo: false });

  const [state, setState] = useState<AppUiState>(() => {
    const profile = createDeviceProfile('auto', true);
    const capabilityReport = probeHardwareCapabilities();
    const touchConfig = loadTouchConfig();
    const auth = loadAuthProfile();
    const analytics = loadAnalytics();
    let eventRules = loadEventRules();
    const myWizardGames = loadWizardGames();
    const saveSummaries = listSaveSummaries();
    const latestSave = getLatestSaveSlot();
    const pixelGrid = loadPixelGrid(16);
    const tilemap = loadTilemap();

    let autosaveRecovered = false;
    let recoveredPatch: Partial<ProjectSnapshotSlice> = {};
    try {
      const rawAuto = localStorage.getItem(STUDIO_AUTOSAVE_KEY);
      if (rawAuto) {
        const cleanPatch = sanitizeAutosaveSlice(rawAuto);
        if (cleanPatch) {
          recoveredPatch = cleanPatch;
          if (cleanPatch.eventRules) eventRules = cleanPatch.eventRules;
          autosaveRecovered = true;
        }
      }
    } catch {
      autosaveRecovered = false;
    }

    engineMessageBus.publish('scene', 'engine_boot_tier_' + capabilityReport.tier, 1);
    engineMessageBus.drain(16);

    return {
      shellState: 'LANDING',
      studioTab: 'play',
      gameName: recoveredPatch.gameName ?? 'Bowo: Penjaga Cahaya',
      activeLevel: recoveredPatch.activeLevel ?? 1,
      requestedTier: 'auto',
      powerSaveAuto: true,
      deviceProfile: profile,
      capabilityReport,
      rendererBackend: capabilityReport.recommendedBackend,
      styleId: recoveredPatch.styleId ?? 'pixel',
      customPalettes: recoveredPatch.customPalettes ?? {},
      styleOverrides: recoveredPatch.styleOverrides ?? { ...DEFAULT_STYLE_OVERRIDES },
      renderMode: recoveredPatch.renderMode ?? '2.5D',
      physicsMode: recoveredPatch.physicsMode ?? 'Arcade',
      weather: recoveredPatch.weather ?? 'Cerah',
      practiceMode: false,
      physicsDebug: false,
      activeGenreId: recoveredPatch.activeGenreId ?? 'platformer',
      aiMode: 'off',
      perspectiveConnector: '2_5d_parallax',
      cameraPreset: 'follow_3_4',
      hybridMode: 'hybrid_2_5d_billboard',
      activeGitHubRepoId: 'gh_axmol',
      visualQuality: 'mobile_eco',
      sceneEntities: recoveredPatch.sceneEntities ?? createDefaultSceneEntities(1),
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
      provenanceRegistry: [],
      lastPipelineRun: null,
      autosaveRecovered,
      saveSummaries,
      latestSave,
      hud: toHudSnapshot(worldRef.current, profile.targetFps, profile.dynamicScale, 'off'),
      statusBanner: null,
      mcpLogs: [`[MCP] ${IMPLEMENTED_MCP_TOOL_IDS.size}/${LOCAL_MCP_TOOLS.length} tools implemented; Tier ${capabilityReport.tier} (${capabilityReport.recommendedBackend}).`],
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
    if (!isAllowedSaveSlot(slotId)) return { ok: false, bytes: 0 };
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
    if (!isAllowedSaveSlot(slotId)) return;
    deleteSlotLocal(slotId);
    setState((prev) => ({
      ...prev,
      saveSummaries: listSaveSummaries(),
      latestSave: getLatestSaveSlot(),
    }));
  }, []);

  const exportSave = useCallback((slotId: string) => (isAllowedSaveSlot(slotId) ? exportSlotJson(slotId) : null), []);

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
      const mappedTier: CapabilityTierNumber | undefined =
        tier === 'eco' ? 0 : tier === 'mid' ? 2 : tier === 'hd' ? 3 : undefined;
      const nextCap = probeHardwareCapabilities(mappedTier);
      engineMessageBus.publish('render', `tier_switch_${nextCap.tier}`, 1);
      engineMessageBus.drain(8);
      return {
        ...prev,
        requestedTier: tier,
        powerSaveAuto: ps,
        deviceProfile: nextProfile,
        capabilityReport: nextCap,
        rendererBackend: nextCap.recommendedBackend,
      };
    });
  }, []);

  const setCapabilityTierNumber = useCallback((tierNum: CapabilityTierNumber) => {
    setState((prev) => {
      const nextCap = probeHardwareCapabilities(tierNum);
      const legacyTier: DeviceTierId = tierNum <= 1 ? 'eco' : tierNum === 2 ? 'mid' : 'hd';
      const nextProfile = createDeviceProfile(legacyTier, tierNum <= 1);
      engineMessageBus.publish('render', `capability_tier_${tierNum}`, 1);
      engineMessageBus.drain(8);
      return {
        ...prev,
        requestedTier: legacyTier,
        powerSaveAuto: tierNum <= 1,
        deviceProfile: nextProfile,
        capabilityReport: nextCap,
        rendererBackend: nextCap.recommendedBackend,
      };
    });
  }, []);

  const setRendererBackend = useCallback((backend: RendererBackendId) => {
    setState((prev) => {
      engineMessageBus.publish('render', `backend_${backend}`, 1);
      engineMessageBus.drain(8);
      return { ...prev, rendererBackend: backend };
    });
  }, []);

  const persistAutosave = (next: AppUiState) => {
    try {
      localStorage.setItem(STUDIO_AUTOSAVE_KEY, JSON.stringify(snapshotFromState(next)));
    } catch {
      // quota safe
    }
  };

  const updateSettings = useCallback((updater: (prev: AppUiState) => AppUiState) => {
    setState((prev) => {
      const next = updater(prev);
      const prevSnap = snapshotFromState(prev);
      const nextSnap = snapshotFromState(next);
      if (isSnapshotChanged(prevSnap, nextSnap)) {
        undoStackRef.current = [...undoStackRef.current.slice(-24), prevSnap];
        redoStackRef.current = [];
        setHistoryMeta({ canUndo: undoStackRef.current.length > 0, canRedo: false });
        persistAutosave(next);
        engineMessageBus.publish('scene', 'studio_project_edit', 1);
        engineMessageBus.drain(8);
      }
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

  const undoProjectEdit = useCallback(() => {
    setState((prev) => {
      if (undoStackRef.current.length === 0) return prev;
      const target = undoStackRef.current[undoStackRef.current.length - 1];
      undoStackRef.current = undoStackRef.current.slice(0, -1);
      redoStackRef.current = [...redoStackRef.current.slice(-24), snapshotFromState(prev)];
      setHistoryMeta({ canUndo: undoStackRef.current.length > 0, canRedo: redoStackRef.current.length > 0 });
      const restored = { ...prev, ...target, statusBanner: 'Undo applied' };
      persistAutosave(restored);
      saveEventRules(restored.eventRules);
      return restored;
    });
  }, []);

  const redoProjectEdit = useCallback(() => {
    setState((prev) => {
      if (redoStackRef.current.length === 0) return prev;
      const target = redoStackRef.current[redoStackRef.current.length - 1];
      redoStackRef.current = redoStackRef.current.slice(0, -1);
      undoStackRef.current = [...undoStackRef.current.slice(-24), snapshotFromState(prev)];
      setHistoryMeta({ canUndo: undoStackRef.current.length > 0, canRedo: redoStackRef.current.length > 0 });
      const restored = { ...prev, ...target, statusBanner: 'Redo applied' };
      persistAutosave(restored);
      saveEventRules(restored.eventRules);
      return restored;
    });
  }, []);

  const applyPipelineRun = useCallback((run: MultiAgentPipelineRun, launchImmediately: boolean) => {
    assetManagerRef.current.loadLevelBundle(1);
    resourceRegistry.acquire(`pipe_${run.runId}`, 'MultiAgentPipeline', 'scene_mesh', 32768);
    engineMessageBus.publish('agent', `pipeline_${run.blueprint.genreId}_applied`, run.generatedEntities.length);
    engineMessageBus.drain(16);

    setState((prev) => {
      const bp = run.blueprint;
      undoStackRef.current = [...undoStackRef.current.slice(-24), snapshotFromState(prev)];
      redoStackRef.current = [];
      setHistoryMeta({ canUndo: undoStackRef.current.length > 0, canRedo: false });

      worldRef.current = createLevelWorld(1, prev.customCharacter, bp.genreId);
      const mergedRules = [...bp.rules, ...prev.eventRules.filter((r) => !r.id.startsWith('bp_'))].slice(0, 64);
      saveEventRules(mergedRules);
      if (launchImmediately) soundEngine.startTracker(1);

      const nextState: AppUiState = {
        ...prev,
        shellState: launchImmediately ? 'PLAYING' : 'STUDIO',
        studioTab: launchImmediately ? prev.studioTab : 'scene',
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
        sceneEntities: run.generatedEntities,
        eventRules: mergedRules,
        provenanceRegistry: run.provenance,
        lastPipelineRun: run,
        hud: toHudSnapshot(worldRef.current, prev.deviceProfile.targetFps, prev.deviceProfile.dynamicScale, bp.aiMode),
        statusBanner: launchImmediately
          ? `Launched AI-forged ${bp.title}`
          : `Loaded ${bp.title} into Scene Editor for live editing`,
      };
      persistAutosave(nextState);
      return nextState;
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
      _category: GitHubRepoCategory,
      localFallback: GitHubRepoPlugin[]
    ): Promise<{ results: GitHubRepoPlugin[]; mode: string; note: string }> => {
      const cleanQuery = (query.trim() || 'lightweight game engine raycaster').slice(0, 120);
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 6000);
      try {
        const res = await fetch(
          `https://api.github.com/search/repositories?q=${encodeURIComponent(cleanQuery + ' in:name,description')}&sort=stars&order=desc&per_page=6`,
          { headers: { Accept: 'application/vnd.github+json' }, signal: controller.signal }
        );
        if (!res.ok) {
          return {
            results: localFallback,
            mode: 'curated-offline',
            note: `GitHub API returned ${res.status} — using curated offline patterns.`,
          };
        }
        const json = (await res.json()) as {
          items?: Array<{ id?: number; full_name?: string; html_url?: string; stargazers_count?: number; description?: string }>;
        };
        const liveItems: GitHubRepoPlugin[] = (Array.isArray(json.items) ? json.items : [])
          .slice(0, 10)
          .map((item, idx) => {
            const safeName = String(item.full_name ?? `repo_${idx}`).slice(0, 100);
            const safeDesc = String(item.description ?? 'Lightweight game repository pattern.').slice(0, 120);
            const lower = `${safeName} ${safeDesc}`.toLowerCase();
            const cat: GitHubRepoCategory = lower.includes('raycast')
              ? 'fake_3d_raycast'
              : lower.includes('iso')
              ? 'isometric_2_5d'
              : lower.includes('3d') || lower.includes('mesh') || lower.includes('rive')
              ? '3d_mesh_generators'
              : lower.includes('mcp') || lower.includes('ai')
              ? 'ai_game_generators'
              : 'web_mobile_lightweight';
            const stars = Number.isFinite(Number(item.stargazers_count)) ? Math.max(0, Number(item.stargazers_count)) : 0;
            const starsLabel = stars >= 1000 ? `${(stars / 1000).toFixed(1)}k★` : `${stars}★`;
            return {
              id: `gh_live_${Number.isFinite(Number(item.id)) ? Number(item.id) : idx}`,
              repo: safeName,
              url: validateGitHubRepoUrl(item.html_url),
              category: cat,
              license: 'OSS',
              starsLabel,
              dnaPattern: safeDesc,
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
      } finally {
        window.clearTimeout(timeoutId);
      }
    },
    []
  );

  return useMemo(
    () => ({
      state,
      worldRef,
      assetManager: assetManagerRef.current,
      canUndo: historyMeta.canUndo,
      canRedo: historyMeta.canRedo,
      undoProjectEdit,
      redoProjectEdit,
      showBanner,
      clearBanner,
      openStudioTab,
      backToLanding,
      openTitleStage,
      startOrRestartLevel,
      launchBlueprint,
      applyPipelineRun,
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
      setCapabilityTierNumber,
      setRendererBackend,
      updateSettings,
      executeLocalMcpTool,
      playWizardGame,
      searchGitHubReposLive,
    }),
    [
      state,
      historyMeta.canUndo,
      historyMeta.canRedo,
      undoProjectEdit,
      redoProjectEdit,
      showBanner,
      clearBanner,
      openStudioTab,
      backToLanding,
      openTitleStage,
      startOrRestartLevel,
      launchBlueprint,
      applyPipelineRun,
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
      setCapabilityTierNumber,
      setRendererBackend,
      updateSettings,
      executeLocalMcpTool,
      playWizardGame,
      searchGitHubReposLive,
    ]
  );
}
