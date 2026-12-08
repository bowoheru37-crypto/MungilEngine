import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Code2, FolderOpen, Gamepad2, Home, Monitor, Moon, Play, Sliders, Sun, Wand2 } from 'lucide-react';
const AssetWorkshopPanel = React.lazy(() => import('./components/AssetWorkshopPanel').then((m) => ({ default: m.AssetWorkshopPanel })));
const GameViewport = React.lazy(() => import('./components/GameViewport').then((m) => ({ default: m.GameViewport })));
const GeneratorStudioPanel = React.lazy(() => import('./components/GeneratorStudioPanel').then((m) => ({ default: m.GeneratorStudioPanel })));
const DeveloperToolsPanel = React.lazy(() => import('./components/DeveloperToolsPanel').then((m) => ({ default: m.DeveloperToolsPanel })));
const InspectorSavePanel = React.lazy(() => import('./components/InspectorSavePanel').then((m) => ({ default: m.InspectorSavePanel })));
const LibraryDashboardPanel = React.lazy(() => import('./components/LibraryDashboardPanel').then((m) => ({ default: m.LibraryDashboardPanel })));
const SandboxViewport = React.lazy(() => import('./components/SandboxViewport').then((m) => ({ default: m.SandboxViewport })));
import { assetManager } from './engine/assetManager';
import type { EngineImportResult } from './engine/projectImporters';
import { createProjectDocument, saveProjectDocumentLocal, type MungilProjectDocument } from './engine/runtime/projectDocument';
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

type WorkspaceTab = 'home' | 'assets' | 'play' | 'forge' | 'inspector' | 'developer';

export function App() {
  const autoStart =
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('autostart') === '1';

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(autoStart ? 'play' : 'home');
  const [gameTitle, setGameTitle] = useState('Bowo: Penjaga Cahaya');
  const [styleId, setStyleId] = useState<ArtStyleId>('pixel');
  const [preferredDimension, setPreferredDimension] = useState<'2D' | '2.5D' | '3D'>(() =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('mode') === '3d' ? '3D' : '2.5D'
  );
  const [playExperience, setPlayExperience] = useState<'sandbox' | 'classic'>(() => {
    if (typeof window === 'undefined') return 'sandbox';
    const m = new URLSearchParams(window.location.search).get('mode');
    return m === '2d' || m === '3d' ? 'classic' : 'sandbox';
  });
  const [eco30Fps, setEco30Fps] = useState(true);
  const [sunlightContrast, setSunlightContrast] = useState(false);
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
  const [, setActiveProjectDoc] = useState<MungilProjectDocument | null>(null);
  const [, setHudVersion] = useState(0);

  useEffect(() => {
    if (activeTab === 'assets') {
      setAssetsMounted(true);
      if (!assetsPrePooledRef.current) {
        assetsPrePooledRef.current = true;
        assetManager.ensurePrePooled();
      }
    } else {
      assetManager.trimIdleTextures();
    }
  }, [activeTab]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibilityChange = () => {
      if (document.hidden) {
        assetManager.trimIdleTextures(0);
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
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.classList.toggle('dark', resolvedTheme === 'dark');
    root.dataset.theme = resolvedTheme;
    root.dataset.sunlight = sunlightContrast ? 'true' : 'false';
    root.style.colorScheme = resolvedTheme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      'content',
      resolvedTheme === 'dark' ? '#090d16' : '#f8fafc',
    );
    try {
      window.localStorage.setItem('mungil-theme-preference', themePreference);
    } catch { /* Browser storage may be unavailable. */ }
  }, [resolvedTheme, sunlightContrast, themePreference]);

  const syncWorldToInspector = () => {
    setEntities(buildSceneNodesFromWorld(worldRef.current));
    setHudVersion((v) => v + 1);
  };

  const handleApplyBlueprint = (bp: GameBlueprint) => {
    setGameTitle(bp.title);
    setStyleId(bp.styleId);
    if (bp.generationContext?.DimensionMode) {
      setPreferredDimension(bp.generationContext.DimensionMode);
    }
    worldRef.current.title = bp.title;
    worldRef.current.styleId = bp.styleId;
    if (bp.prefabs.length > 0) {
      setEntities(bp.prefabs);
      setSelectedEntityId(bp.prefabs[0].id);
    }
    setActiveTab('play');
  };

  const handleUpdateEntity = (updated: SceneEntityNode) => {
    setEntities((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
    setActiveProjectDoc((current) => {
      if (!current) return current;
      const next = createProjectDocument({
        ...current,
        updatedAt: new Date().toISOString(),
        entities: current.entities.map((entity) => entity.id === updated.id ? updated : entity),
      });
      safeJsonStorageWrite('mungil_project_' + next.projectId, next);
      return next;
    });
    const w = worldRef.current;
    if (updated.id === 'player_bowo') {
      w.player.physics = { ...updated.physics };
    } else if (updated.id.startsWith('enemy_')) {
      const target = w.enemies.find((e) => `enemy_${e.id}` === updated.id);
      if (target) target.physics = { ...updated.physics };
    } else {
      const zone = w.zones.find((z) => z.id === updated.id);
      if (zone) zone.physics = { ...updated.physics };
    }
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
    w.status = 'playing';
    syncWorldToInspector();
    setActiveTab('play');
  };

  const handleImportEngineProject = (result: Extract<EngineImportResult, { ok: true }>, switchToPlay = false) => {
    const doc = result.projectDocument;
    saveProjectDocumentLocal(doc);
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
      setActiveTab('play');
    }
  };

  const handleOpenLibraryProject = (doc: MungilProjectDocument) => {
    saveProjectDocumentLocal(doc);
    setActiveProjectDoc(doc);
    setGameTitle(doc.title);
    setStyleId(doc.styleId);
    setPreferredDimension(doc.renderMode === '2D' || doc.renderMode === '3D' ? doc.renderMode : '2.5D');
    worldRef.current.title = doc.title;
    worldRef.current.styleId = doc.styleId;
    setEntities(doc.entities);
    setSelectedEntityId(doc.entities[0]?.id ?? 'player_bowo');
    setHudVersion((v) => v + 1);
    setActiveTab('inspector');
  };

  const navItems: Array<{ id: WorkspaceTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: 'Projects', icon: <Home className="h-4 w-4" /> },
    { id: 'assets', label: 'Assets', icon: <FolderOpen className="h-4 w-4" /> },
    { id: 'play', label: 'Play', icon: <Play className="h-4 w-4" /> },
    { id: 'forge', label: 'Forge', icon: <Wand2 className="h-4 w-4" /> },
    { id: 'inspector', label: 'Scene', icon: <Sliders className="h-4 w-4" /> },
    { id: 'developer', label: 'Tools', icon: <Code2 className="h-4 w-4" /> },
  ];

  const handleSelectTab = (id: WorkspaceTab) => {
    if (id === 'inspector') syncWorldToInspector();
    setActiveTab(id);
  };

  const w = worldRef.current;

  return (
    <div className="flex h-dvh w-screen flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#090d16] dark:text-slate-100">
      <header className="z-30 flex h-12 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-3 sm:px-5 dark:border-slate-800/80 dark:bg-[#0d1320]">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-500 text-slate-950">
            <Gamepad2 className="h-4 w-4" />
          </span>
          <span className="truncate text-sm font-bold tracking-tight text-slate-900 dark:text-white">MungilEngine</span>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="hidden max-w-52 truncate text-xs font-medium text-slate-500 md:block dark:text-slate-400">
            {gameTitle}
          </span>
          <button
            type="button"
            onClick={() => setThemePreference((value) => value === 'system' ? 'light' : value === 'light' ? 'dark' : 'system')}
            aria-label={`Theme: ${themePreference}`}
            title={`Theme: ${themePreference}`}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {themePreference === 'system' ? <Monitor className="h-4 w-4" /> : resolvedTheme === 'light' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setSunlightContrast((value) => !value)}
            aria-pressed={sunlightContrast}
            aria-label="High contrast"
            title="High contrast"
            className={`flex h-9 w-9 items-center justify-center rounded-lg border transition ${
              sunlightContrast
                ? 'border-amber-500 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                : 'border-slate-200 text-slate-500 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800'
            }`}
          >
            <Sun className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-48 shrink-0 flex-col border-r border-slate-200 bg-white p-2.5 md:flex dark:border-slate-800/80 dark:bg-[#0d1320]">
          <nav aria-label="Workspace navigation" className="flex flex-col gap-1">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => handleSelectTab(item.id)}
                  className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950 font-semibold'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                  }`}
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        <main className="relative min-h-0 min-w-0 flex-1">
          <Suspense fallback={<div className="flex h-full min-h-48 items-center justify-center text-sm text-slate-500 dark:text-slate-400" role="status" aria-live="polite">Loading…</div>}>
            {activeTab === 'home' && <LibraryDashboardPanel view="home" onOpenAssets={() => setActiveTab('assets')} onOpenProject={handleOpenLibraryProject} />}
            {activeTab === 'play' && playExperience === 'sandbox' && (
              <SandboxViewport autoStart={autoStart} styleId={styleId} onSwitchToClassicModes={() => setPlayExperience('classic')} />
            )}
            {activeTab === 'play' && playExperience === 'classic' && (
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
            {activeTab === 'forge' && <GeneratorStudioPanel activeStyleId={styleId} onApplyBlueprint={handleApplyBlueprint} />}
            {activeTab === 'inspector' && (
              <InspectorSavePanel
                entities={entities}
                selectedEntityId={selectedEntityId}
                onSelectEntity={setSelectedEntityId}
                onUpdateEntity={handleUpdateEntity}
                onApplyPreset={handleApplyPreset}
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
                onLoadSnapshot={handleLoadSnapshot}
                onImportEngineProject={handleImportEngineProject}
              />
            )}
            {activeTab === 'developer' && <DeveloperToolsPanel />}
            {assetsMounted && <AssetWorkshopPanel active={activeTab === 'assets'} />}
          </Suspense>
        </main>
      </div>

      <nav
        aria-label="Mobile workspace navigation"
        className="grid h-14 shrink-0 grid-cols-6 border-t border-slate-200 bg-white px-1 md:hidden dark:border-slate-800 dark:bg-[#0d1320]"
      >
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => handleSelectTab(item.id)}
              className={`flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-medium transition ${
                active
                  ? 'text-amber-600 dark:text-amber-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {item.icon}
              <span className="truncate max-w-full px-0.5">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default App;
