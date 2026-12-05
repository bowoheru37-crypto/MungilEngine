import React, { useEffect, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import { drawBowoCharacter } from '../../canvas/gameRenderer';
import { getStyleSpec } from '../../engine/artStyles';
import { ASSET_CATALOG, GENRE_TEMPLATES } from '../../engine/catalogs';
import {
  CHARACTER_ANIM_STATES,
  CharacterAnimState,
  DeviceTierId,
  PhysicsMode,
  RenderMode,
  WeatherKind,
} from '../../engine/models';
import { soundEngine } from '../../engine/soundEngine';
import { useEngineStore } from '../../state/useEngineStore';

type EngineStore = ReturnType<typeof useEngineStore>;

export const StudioPlayTab: React.FC<{ store: EngineStore }> = ({ store }) => {
  const { state } = store;

  return (
    <div className="space-y-4">
      {/* Project & Chapter */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <h3 className="font-display font-bold text-base">Project &amp; Chapter Launch</h3>
        <label className="block space-y-1">
          <span className="text-xs text-[var(--text-muted)]">Project Title</span>
          <input
            type="text"
            value={state.gameName}
            onChange={(e) => store.updateSettings((s) => ({ ...s, gameName: e.target.value }))}
            className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-sm"
          />
        </label>
        <div className="grid grid-cols-3 gap-2">
          {[1, 2, 3].map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => {
                soundEngine.playSfx('ui_click');
                store.startOrRestartLevel(lvl);
              }}
              className={`min-h-11 rounded-xl text-xs font-bold border ${
                state.activeLevel === lvl
                  ? 'bg-[var(--primary)] text-[var(--on-primary)] border-[var(--primary)]'
                  : 'bg-[var(--surface-variant)] border-[var(--border)]'
              }`}
            >
              Play Chapter {lvl}
            </button>
          ))}
        </div>
      </div>

      {/* Performance Tier */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-base">Device Performance Tier</h3>
          <span className="text-xs font-mono text-[var(--primary)]">
            Active: {state.deviceProfile.activeTier.toUpperCase()} · {state.deviceProfile.targetFps} FPS
          </span>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {(['auto', 'eco', 'mid', 'hd'] as DeviceTierId[]).map((tier) => (
            <button
              key={tier}
              type="button"
              onClick={() => {
                soundEngine.playSfx('ui_toggle');
                store.setDeviceTier(tier);
              }}
              className={`min-h-10 rounded-xl text-xs font-semibold border ${
                state.requestedTier === tier
                  ? 'bg-[var(--primary)] text-[var(--on-primary)] border-[var(--primary)]'
                  : 'bg-[var(--surface-variant)] border-[var(--border)]'
              }`}
            >
              {tier.toUpperCase()}
            </button>
          ))}
        </div>
        <label className="flex items-center justify-between text-sm pt-1">
          <span>Auto Power Saver (Eco 30 FPS 0.75x)</span>
          <input
            type="checkbox"
            checked={state.powerSaveAuto}
            onChange={(e) => store.setDeviceTier(state.requestedTier, e.target.checked)}
            className="w-5 h-5 accent-[var(--primary)]"
          />
        </label>
      </div>

      {/* World Mode Controls */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <h3 className="font-display font-bold text-base">Render, Physics &amp; Weather</h3>
        <div className="space-y-2">
          <p className="text-xs text-[var(--text-muted)]">Render Mode</p>
          <div className="grid grid-cols-3 gap-2">
            {(['2D', '2.5D', '3D-Stack'] as RenderMode[]).map((rm) => (
              <button
                key={rm}
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_toggle');
                  store.updateSettings((s) => ({ ...s, renderMode: rm }));
                }}
                className={`min-h-10 rounded-xl text-xs font-semibold border ${
                  state.renderMode === rm
                    ? 'bg-[var(--primary)] text-[var(--on-primary)] border-[var(--primary)]'
                    : 'bg-[var(--surface-variant)] border-[var(--border)]'
                }`}
              >
                {rm}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs text-[var(--text-muted)]">Physics Mode</p>
          <div className="grid grid-cols-3 gap-2">
            {(['Arcade', 'Realistic', 'Zero-G'] as PhysicsMode[]).map((pm) => (
              <button
                key={pm}
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_toggle');
                  store.updateSettings((s) => ({ ...s, physicsMode: pm }));
                }}
                className={`min-h-10 rounded-xl text-xs font-semibold border ${
                  state.physicsMode === pm
                    ? 'bg-[var(--secondary)] text-[var(--on-secondary)] border-[var(--secondary)]'
                    : 'bg-[var(--surface-variant)] border-[var(--border)]'
                }`}
              >
                {pm}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs text-[var(--text-muted)]">Weather</p>
          <div className="grid grid-cols-3 gap-2">
            {(['Cerah', 'Hujan', 'Salju'] as WeatherKind[]).map((wk) => (
              <button
                key={wk}
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_toggle');
                  store.updateSettings((s) => ({ ...s, weather: wk }));
                }}
                className={`min-h-10 rounded-xl text-xs font-semibold border ${
                  state.weather === wk
                    ? 'bg-[var(--tertiary)] text-slate-950 border-[var(--tertiary)]'
                    : 'bg-[var(--surface-variant)] border-[var(--border)]'
                }`}
              >
                {wk}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
          <label className="flex items-center justify-between rounded-xl bg-[var(--surface-variant)] px-3 py-2 text-xs">
            <span>Practice Mode (God Mode)</span>
            <input
              type="checkbox"
              checked={state.practiceMode}
              onChange={(e) => store.updateSettings((s) => ({ ...s, practiceMode: e.target.checked }))}
              className="w-4 h-4 accent-[var(--primary)]"
            />
          </label>
          <label className="flex items-center justify-between rounded-xl bg-[var(--surface-variant)] px-3 py-2 text-xs">
            <span>Show Collider Debug Boxes</span>
            <input
              type="checkbox"
              checked={state.physicsDebug}
              onChange={(e) => store.updateSettings((s) => ({ ...s, physicsDebug: e.target.checked }))}
              className="w-4 h-4 accent-[var(--primary)]"
            />
          </label>
        </div>
      </div>

      {/* 16 Genre Templates */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-base">16 Genre Templates (1-Tap Launch)</h3>
          <span className="text-xs font-mono text-[var(--primary)]">{state.activeGenreId}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {GENRE_TEMPLATES.map((g) => {
            const active = state.activeGenreId === g.id;
            return (
              <div
                key={g.id}
                className={`rounded-xl border p-3 flex flex-col justify-between gap-2 ${
                  active ? 'border-[var(--primary)] bg-[var(--primary)]/10' : 'border-[var(--border)] bg-[var(--surface-variant)]/40'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm">{g.name}</span>
                    <span className="text-[10px] font-mono text-[var(--primary)]">
                      {g.renderMode} · {g.physicsMode}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] mt-1">{g.desc}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playSfx('ui_click');
                    store.startOrRestartLevel(1, g);
                  }}
                  className="min-h-9 rounded-lg bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--primary)] text-xs font-semibold flex items-center justify-center gap-1"
                >
                  <Play className="w-3.5 h-3.5" /> Launch {g.name}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const StudioAssetsTab: React.FC<{ store: EngineStore }> = ({ store }) => {
  const { state, assetManager } = store;
  const style = getStyleSpec(state.styleId, state.customPalettes);
  const [pose, setPose] = useState<CharacterAnimState>('idle');
  const [, setRefreshTick] = useState(0);
  const [brushColor, setBrushColor] = useState(1);
  const [pixelUndo, setPixelUndo] = useState<number[][]>([]);
  const [tileBrush, setTileBrush] = useState(1);
  const poseCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let rafId = 0;
    let t = 0;
    const draw = () => {
      t += 0.04;
      const c = poseCanvasRef.current;
      if (c) {
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#091122';
          ctx.fillRect(0, 0, c.width, c.height);
          drawBowoCharacter(
            ctx,
            c.width * 0.5,
            c.height * 0.56,
            34,
            style,
            pose,
            1,
            t,
            state.renderMode === '3D-Stack',
            Math.sin(t) * 0.4,
            -0.2,
            state.styleOverrides,
            state.customCharacter
          );
        }
      }
      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [style, pose, state.renderMode, state.styleOverrides, state.customCharacter]);

  const stats = assetManager.getStats();
  const assets = assetManager.listAssets();
  const paletteCols = ['#0f172a', style.palette[1], style.palette[2], style.palette[3], style.palette[4]];

  return (
    <div className="space-y-4">
      {/* Pose Showcase */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <h3 className="font-display font-bold text-base">Bowo 15-Bone Pose Showcase</h3>
        <canvas ref={poseCanvasRef} width={520} height={150} className="w-full h-36 rounded-xl border border-[var(--border)]" />
        <div className="flex flex-wrap gap-1.5">
          {CHARACTER_ANIM_STATES.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPose(p)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border ${
                pose === p
                  ? 'bg-[var(--primary)] text-[var(--on-primary)] border-[var(--primary)]'
                  : 'bg-[var(--surface-variant)] border-[var(--border)]'
              }`}
            >
              {p.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {/* 2 MB LRU Asset Manager */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display font-bold text-base">AssetManager 2 MB Eco LRU Cache</h3>
            <p className="text-xs text-[var(--text-muted)] font-mono">
              Used: {Math.round(stats.usedBytes / 1024)} KB / {Math.round(stats.budgetBytes / 1024)} KB · Loaded: {stats.loadedCount} · Evictions: {stats.evictions}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[1, 2, 3].map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => {
                  assetManager.loadLevelBundle(lvl);
                  setRefreshTick((t) => t + 1);
                }}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--surface-variant)] border border-[var(--border)] hover:border-[var(--primary)]"
              >
                Load Lv.{lvl}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                assetManager.unloadUnused();
                setRefreshTick((t) => t + 1);
              }}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[var(--danger)]/15 text-[var(--danger)] border border-[var(--danger)]/40"
            >
              Prune
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          {assets.map((a) => (
            <div key={a.id} className="flex items-center justify-between rounded-xl bg-[var(--surface-variant)]/60 px-3 py-2 text-xs">
              <div>
                <p className="font-semibold">{a.name}</p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {a.biome} · {Math.round(a.bytes / 1024)} KB · {a.loaded ? 'LOADED' : 'UNLOADED'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  assetManager.setPinned(a.id, !a.pinned);
                  setRefreshTick((t) => t + 1);
                }}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                  a.pinned ? 'bg-[var(--secondary)]/20 border-[var(--secondary)] text-[var(--secondary)]' : 'border-[var(--border)]'
                }`}
              >
                {a.pinned ? 'Pinned' : 'Pin'}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Interactive 16x16 Pixel Sprite Editor */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display font-bold text-base">16x16 Pixel Sprite Editor</h3>
          <div className="flex gap-1.5">
            {paletteCols.map((hex, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setBrushColor(idx)}
                style={{ backgroundColor: hex }}
                className={`w-7 h-7 rounded-lg border-2 ${brushColor === idx ? 'border-white scale-110' : 'border-slate-700'}`}
                title={idx === 0 ? 'Eraser' : `Color ${idx}`}
              />
            ))}
            <button
              type="button"
              onClick={() => {
                if (pixelUndo.length > 0) {
                  const prev = pixelUndo[pixelUndo.length - 1];
                  setPixelUndo((u) => u.slice(0, -1));
                  store.updateSettings((s) => ({ ...s, pixelGrid: prev }));
                }
              }}
              className="px-2.5 py-1 rounded-lg text-xs border border-[var(--border)] bg-[var(--surface-variant)]"
            >
              Undo
            </button>
            <button
              type="button"
              onClick={() => {
                setPixelUndo((u) => [...u.slice(-8), state.pixelGrid]);
                store.updateSettings((s) => ({ ...s, pixelGrid: new Array(256).fill(0) }));
              }}
              className="px-2.5 py-1 rounded-lg text-xs border border-[var(--border)] bg-[var(--surface-variant)]"
            >
              Clear
            </button>
          </div>
        </div>
        <div className="grid grid-cols-16 gap-0.5 max-w-xs mx-auto bg-slate-950 p-2 rounded-xl border border-[var(--border)]">
          {state.pixelGrid.map((val, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                setPixelUndo((u) => [...u.slice(-8), state.pixelGrid]);
                const next = [...state.pixelGrid];
                next[idx] = brushColor;
                store.updateSettings((s) => ({ ...s, pixelGrid: next }));
              }}
              style={{ backgroundColor: paletteCols[val] ?? '#0f172a' }}
              className="aspect-square rounded-[2px]"
            />
          ))}
        </div>
      </div>

      {/* Interactive 12x8 Tilemap Editor */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display font-bold text-base">12x8 Tilemap Editor</h3>
          <div className="flex gap-1.5">
            {[
              { id: 0, label: 'Empty', color: '#0f172a' },
              { id: 1, label: 'Ground', color: '#34d399' },
              { id: 2, label: 'Platform', color: '#38bdf8' },
              { id: 3, label: 'Hazard', color: '#f43f5e' },
            ].map((tb) => (
              <button
                key={tb.id}
                type="button"
                onClick={() => setTileBrush(tb.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                  tileBrush === tb.id ? 'border-white bg-[var(--primary)]/20' : 'border-[var(--border)]'
                }`}
              >
                {tb.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-12 gap-1 bg-slate-950 p-2 rounded-xl border border-[var(--border)]">
          {state.tilemap.map((t, idx) => {
            const bg = t === 1 ? '#34d399' : t === 2 ? '#38bdf8' : t === 3 ? '#f43f5e' : '#1e293b';
            return (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  const next = [...state.tilemap];
                  next[idx] = tileBrush;
                  store.updateSettings((s) => ({ ...s, tilemap: next }));
                }}
                style={{ backgroundColor: bg }}
                className="h-5 rounded-sm"
              />
            );
          })}
        </div>
      </div>

      {/* Asset Catalog */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2">
        <h3 className="font-display font-bold text-base">Built-In Asset Pack Catalog (10 Packs)</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {ASSET_CATALOG.map((item) => (
            <div key={item.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface-variant)]/40 p-2.5 text-xs">
              <div className="flex justify-between font-bold">
                <span>{item.name}</span>
                <span className="font-mono text-[var(--primary)]">{item.memoryKb} KB</span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{item.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
