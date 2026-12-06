import React, { useEffect, useRef, useState } from 'react';
import { Bot, FolderOpen, Gamepad2, Sliders, Sun, Wand2 } from 'lucide-react';
import { AssetWorkshopPanel } from './components/AssetWorkshopPanel';
import { GameViewport } from './components/GameViewport';
import { GeneratorStudioPanel } from './components/GeneratorStudioPanel';
import { GuideMcpPanel } from './components/GuideMcpPanel';
import { InspectorSavePanel } from './components/InspectorSavePanel';
import { SandboxViewport } from './components/SandboxViewport';
import { assetManager } from './engine/assetManager';
import type { EngineImportResult } from './engine/projectImporters';
import { saveProjectDocumentLocal } from './engine/runtime/projectDocument';
import type {
  ArtStyleId,
  GameBlueprint,
  PhysicsPresetId,
  SceneEntityNode,
  StudioTab,
} from './engine/types';
import {
  applyPresetToWorldEntity,
  buildSceneNodesFromWorld,
  createInitialBowoWorld,
  type BowoWorldState,
} from './game/bowoSim';

export function App() {
  const autoStart =
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('autostart') === '1';

  const [activeTab, setActiveTab] = useState<StudioTab>('play');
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

  const worldRef = useRef<BowoWorldState>(
    createInitialBowoWorld({
      title: 'Bowo: Penjaga Cahaya',
      styleId: 'pixel',
      status: autoStart ? 'playing' : 'title',
    })
  );

  const [entities, setEntities] = useState<SceneEntityNode[]>(() => buildSceneNodesFromWorld(worldRef.current));
  const [selectedEntityId, setSelectedEntityId] = useState<string>('player_bowo');
  const [, setHudVersion] = useState(0);

  // Pre-pool core MPAK7 textures & UI primitives once at startup & sync dark/sunlight mode class
  useEffect(() => {
    assetManager.ensurePrePooled();
    if (typeof document !== 'undefined') {
      document.documentElement.classList.add('dark');
      document.documentElement.dataset.sunlight = sunlightContrast ? 'true' : 'false';
    }
  }, [sunlightContrast]);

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

  const navItems: Array<{ id: StudioTab; label: string; shortLabel: string; icon: React.ReactNode }> = [
    { id: 'play', label: 'Play & Arena', shortLabel: 'Play', icon: <Gamepad2 className="w-4 h-4 shrink-0" /> },
    { id: 'forge', label: 'Forge AI', shortLabel: 'Forge', icon: <Wand2 className="w-4 h-4 shrink-0" /> },
    { id: 'inspector', label: 'Inspector & Save', shortLabel: 'Save', icon: <Sliders className="w-4 h-4 shrink-0" /> },
    { id: 'assets', label: 'Asset Workshop', shortLabel: 'Assets', icon: <FolderOpen className="w-4 h-4 shrink-0" /> },
    { id: 'library', label: 'Guide & MCP', shortLabel: 'Guide', icon: <Bot className="w-4 h-4 shrink-0" /> },
  ];

  const w = worldRef.current;

  return (
    <div
      className={`h-dvh w-screen flex flex-col overflow-hidden ${
        sunlightContrast ? 'bg-[#05080f] text-white' : 'bg-[#080c14] text-[#eef2ff]'
      }`}
    >
      {/* Compact 52px Touch-Friendly Studio Switcher Header */}
      <header
        className={`h-[52px] shrink-0 border-b px-2 sm:px-3 flex items-center justify-between gap-2 z-30 ${
          sunlightContrast ? 'bg-[#0c1322] border-slate-500/70' : 'bg-[#0f1623] border-slate-800'
        }`}
      >
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSunlightContrast((s) => !s)}
            aria-label="Toggle Outdoor Sunlight High Contrast"
            title="Toggle Outdoor Sunlight High Contrast (Itel A70)"
            className={`min-w-[44px] min-h-[44px] px-2 rounded-lg border flex items-center justify-center gap-1 shrink-0 cursor-pointer ${
              sunlightContrast
                ? 'bg-amber-500 text-slate-950 border-amber-300'
                : 'bg-amber-500/15 border-amber-400/40 text-amber-300'
            }`}
          >
            <span className="text-xs font-extrabold">M7</span>
            <Sun className="w-3.5 h-3.5 hidden sm:inline" />
          </button>
          <span className="hidden sm:inline text-sm font-extrabold tracking-tight text-white whitespace-nowrap">
            Mungil Engine
          </span>
        </div>

        <nav className="flex items-center gap-1 min-w-0" aria-label="Primary Workspace">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-label={item.label}
                onClick={() => {
                  if (item.id === 'inspector') syncWorldToInspector();
                  setActiveTab(item.id);
                }}
                className={`min-h-[44px] px-2 sm:px-3 rounded-lg text-xs font-semibold flex items-center gap-1 sm:gap-1.5 whitespace-nowrap transition cursor-pointer ${
                  active
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'text-slate-200 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {item.icon}
                <span className="sm:hidden">{item.shortLabel}</span>
                <span className="hidden sm:inline">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Viewport Area */}
      <main className="flex-1 min-h-0 relative">
        {activeTab === 'play' && playExperience === 'sandbox' && (
          <SandboxViewport
            autoStart={autoStart}
            styleId={styleId}
            onSwitchToClassicModes={() => setPlayExperience('classic')}
          />
        )}
        {activeTab === 'play' && playExperience === 'classic' && (
          <GameViewport
            worldRef={worldRef}
            styleId={styleId}
            gameTitle={gameTitle}
            eco30Fps={eco30Fps}
            onToggleEco30Fps={() => setEco30Fps((v) => !v)}
            onSyncHud={syncWorldToInspector}
            autoStart={autoStart}
            preferredDimension={preferredDimension}
          />
        )}
        {activeTab === 'forge' && (
          <GeneratorStudioPanel
            activeStyleId={styleId}
            onApplyBlueprint={handleApplyBlueprint}
          />
        )}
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
              payload: {
                level: w.level,
                score: w.score,
                hp: w.player.hp,
                shardsCollected: w.shardsCollected,
              },
            }}
            onLoadSnapshot={handleLoadSnapshot}
            onImportEngineProject={handleImportEngineProject}
          />
        )}
        {activeTab === 'library' && <GuideMcpPanel />}
        <AssetWorkshopPanel active={activeTab === 'assets'} />
      </main>
    </div>
  );
}

export default App;
