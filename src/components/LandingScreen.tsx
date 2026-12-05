import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Cpu,
  FlaskConical,
  HardDrive,
  Home,
  Languages,
  Layers,
  Moon,
  Play,
  Sliders,
  Sparkles,
  Sun,
  Upload,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { drawBowoCharacter, drawGroundTile, drawMode7Horizon } from '../canvas/gameRenderer';
import { getStyleSpec } from '../engine/artStyles';
import { translate } from '../engine/i18n';
import { CharacterAnimState, LANGUAGE_CODES, LanguageCode, StudioTab } from '../engine/models';
import { LEVEL_DEFINITIONS } from '../engine/simulationData';
import { soundEngine } from '../engine/soundEngine';
import { AppUiState } from '../state/useEngineStore';

const DEMO_POSES: CharacterAnimState[] = ['idle', 'walk', 'jump', 'attack', 'dash'];

interface LandingScreenProps {
  state: AppUiState;
  onSelectLevel: (level: number) => void;
  onStartPlay: () => void;
  onContinueSaved: () => void;
  onOpenTitleStage: () => void;
  onOpenStudioTab: (tab: StudioTab) => void;
  onChangeLanguage: (lang: LanguageCode) => void;
  onToggleTheme: () => void;
  onToggleMute: () => void;
}

export const LandingScreen: React.FC<LandingScreenProps> = ({
  state,
  onSelectLevel,
  onStartPlay,
  onContinueSaved,
  onOpenTitleStage,
  onOpenStudioTab,
  onChangeLanguage,
  onToggleTheme,
  onToggleMute,
}) => {
  const tr = translate(state.lang);
  const [preview3D, setPreview3D] = useState(true);
  const [poseIdx, setPoseIdx] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animTimeRef = useRef(0);

  const style = getStyleSpec(state.styleId, state.customPalettes);

  useEffect(() => {
    let rafId = 0;
    let lastMs = performance.now();

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.008, (now - lastMs) / 1000));
      lastMs = now;
      animTimeRef.current += dt;
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.fillStyle = style.palette[0];
          ctx.fillRect(0, 0, w, h);
          drawMode7Horizon(ctx, w, h * 0.44, h * 0.78, animTimeRef.current * 45, style, state.activeLevel, state.styleOverrides);
          drawGroundTile(ctx, 0, h * 0.78, w, h * 0.22, style, state.activeLevel, state.styleOverrides);
          drawBowoCharacter(
            ctx,
            w * 0.5,
            h * 0.63,
            34,
            style,
            DEMO_POSES[poseIdx],
            1,
            animTimeRef.current,
            preview3D,
            Math.sin(animTimeRef.current * 1.8) * 0.65,
            -0.25,
            state.styleOverrides,
            state.customCharacter
          );
        }
      }
      rafId = requestAnimationFrame(renderFrame);
    };
    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [style, state.activeLevel, state.styleOverrides, state.customCharacter, poseIdx, preview3D]);

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text)]">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur px-4 py-2.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[var(--primary)]/15 border border-[var(--primary)]/40 flex items-center justify-center text-[var(--primary)]">
            <Home className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display font-bold text-base leading-tight truncate">Mungil Engine</h1>
            <p className="text-xs text-[var(--text-muted)] truncate">
              {state.isOnline ? tr.onlineBadge : tr.offlineBadge} · {state.deviceProfile.activeTier.toUpperCase()} ({state.deviceProfile.targetFps} FPS)
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              soundEngine.playSfx('ui_toggle');
              onToggleMute();
            }}
            aria-label="Toggle Sound"
            className="min-h-11 min-w-11 px-3 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] hover:border-[var(--primary)] flex items-center justify-center"
          >
            {state.muted ? <VolumeX className="w-4 h-4 text-[var(--danger)]" /> : <Volume2 className="w-4 h-4 text-[var(--primary)]" />}
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playSfx('ui_click');
              onStartPlay();
            }}
            className="min-h-11 px-4 rounded-xl bg-[var(--primary)] text-[var(--on-primary)] font-semibold text-sm flex items-center gap-1.5 shadow-sm hover:opacity-95"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>{tr.playGame}</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto p-4 space-y-4">
        {/* Hero Card */}
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden shadow-lg">
          <div className="relative h-44 sm:h-52 w-full">
            <img
              src="/assets/img_hero_stage.jpg"
              alt="Mungil Engine Hero Stage"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[var(--surface)] via-[var(--surface)]/65 to-transparent" />
            <div className="absolute bottom-3 left-4 right-4">
              <h2 className="font-display text-xl sm:text-2xl font-bold text-[var(--text)]">
                {tr.appSubtitle} · Pseudo-3D &amp; 2D Studio
              </h2>
              <p className="text-xs sm:text-sm text-[var(--primary)] font-medium mt-0.5">
                Zero-GC SoA ECS · Adaptive Performance · 12 Art Styles · 16 Genres
              </p>
            </div>
          </div>

          <div className="p-4 space-y-3">
            <p className="text-sm text-[var(--text-muted)]">
              Lightweight 2D, 2.5D, and Fake-3D game engine for web &amp; mobile. Play all 3 chapters or generate characters, music, SFX, cutscenes, and terrains offline.
            </p>

            {/* Level Quick Picker */}
            <div className="grid grid-cols-3 gap-2">
              {[1, 2, 3].map((lvl) => {
                const selected = state.activeLevel === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => {
                      soundEngine.playSfx('ui_click');
                      onSelectLevel(lvl);
                    }}
                    className={`min-h-11 rounded-xl text-sm font-semibold border transition ${
                      selected
                        ? 'bg-[var(--primary)] text-[var(--on-primary)] border-[var(--primary)]'
                        : 'bg-[var(--surface-variant)] text-[var(--text)] border-[var(--border)] hover:border-[var(--primary)]'
                    }`}
                  >
                    {tr.levelLabel} {lvl}
                  </button>
                );
              })}
            </div>

            {/* Primary CTAs */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_click');
                  onStartPlay();
                }}
                className="min-h-11 rounded-xl bg-[var(--primary)] text-[var(--on-primary)] font-bold text-sm flex items-center justify-center gap-2 hover:opacity-95"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>{tr.playGame}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_tab');
                  onOpenStudioTab('generators');
                }}
                className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] hover:border-[var(--primary)] text-sm font-semibold flex items-center justify-center gap-2"
              >
                <Sparkles className="w-4 h-4 text-[var(--tertiary)]" />
                <span>Generators</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_tab');
                  onOpenStudioTab('play');
                }}
                className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] hover:border-[var(--primary)] text-sm font-semibold flex items-center justify-center gap-2"
              >
                <Wrench className="w-4 h-4 text-[var(--secondary)]" />
                <span>{tr.openStudio}</span>
              </button>
            </div>

            {state.latestSave && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_click');
                  onContinueSaved();
                }}
                className="w-full min-h-11 rounded-xl bg-[var(--secondary)]/15 border border-[var(--secondary)]/50 text-[var(--secondary)] text-sm font-semibold px-4 py-2 flex items-center justify-between hover:bg-[var(--secondary)]/25"
              >
                <span>
                  {tr.continueSaved}: Slot {state.latestSave.id.toUpperCase()} · Lv.{state.latestSave.level}
                </span>
                <span className="font-mono text-xs">{state.latestSave.score} pts</span>
              </button>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_tab');
                  onOpenTitleStage();
                }}
                className="px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-medium hover:border-[var(--primary)]"
              >
                Title Screen Stage
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_tab');
                  onOpenStudioTab('controls');
                }}
                className="px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-medium hover:border-[var(--primary)] flex items-center gap-1"
              >
                <Sliders className="w-3.5 h-3.5" /> Touch Controls
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_tab');
                  onOpenStudioTab('agent');
                }}
                className="px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-medium hover:border-[var(--primary)] flex items-center gap-1"
              >
                <Cpu className="w-3.5 h-3.5" /> AI &amp; MCP Hub
              </button>
            </div>
          </div>
        </section>

        {/* Live Interactive Engine Preview */}
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-base">Live Engine Preview · {style.name}</h3>
              <p className="text-xs text-[var(--text-muted)]">
                Pose: {DEMO_POSES[poseIdx].toUpperCase()} · Mode: {preview3D ? '3D-Stack (5-slice + Cloak Spring)' : '2D Sprite'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_toggle');
                  setPreview3D((p) => !p);
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--border)] bg-[var(--surface-variant)] hover:border-[var(--primary)]"
              >
                Rig: {preview3D ? '3D-Stack' : '2D'}
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_click');
                  setPoseIdx((i) => (i + 1) % DEMO_POSES.length);
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--border)] bg-[var(--surface-variant)] hover:border-[var(--primary)]"
              >
                Next Pose
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_toggle');
                  onToggleTheme();
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[var(--border)] bg-[var(--surface-variant)] hover:border-[var(--primary)] flex items-center gap-1"
              >
                {state.darkTheme ? <Sun className="w-3.5 h-3.5 text-[var(--tertiary)]" /> : <Moon className="w-3.5 h-3.5" />}
                <span>{state.darkTheme ? 'Dark' : 'Light'}</span>
              </button>
            </div>
          </div>

          <canvas
            ref={canvasRef}
            width={640}
            height={210}
            className="w-full h-48 rounded-xl border border-[var(--border)] block"
          />

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-[var(--text-muted)] flex items-center gap-1 mr-1">
              <Languages className="w-3.5 h-3.5" /> Language:
            </span>
            {LANGUAGE_CODES.map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_toggle');
                  onChangeLanguage(l.code);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                  state.lang === l.code
                    ? 'bg-[var(--primary)] text-[var(--on-primary)] border-[var(--primary)]'
                    : 'bg-[var(--surface-variant)] text-[var(--text-muted)] border-[var(--border)]'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
        </section>

        {/* Chapters 1-3 */}
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
          <h3 className="font-display font-bold text-base">3-Chapter Campaign · Bowo: Penjaga Cahaya</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[1, 2, 3].map((lvl) => {
              const def = LEVEL_DEFINITIONS[lvl];
              const isActive = state.activeLevel === lvl;
              return (
                <div
                  key={lvl}
                  className={`rounded-xl p-3 border flex flex-col justify-between gap-2 ${
                    isActive ? 'border-[var(--primary)] bg-[var(--primary)]/10' : 'border-[var(--border)] bg-[var(--surface-variant)]/50'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono text-[var(--primary)] font-bold">CHAPTER {lvl}</span>
                      {def.hasBoss && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[var(--danger)]/20 text-[var(--danger)]">
                          BOSS KALA
                        </span>
                      )}
                    </div>
                    <h4 className="font-display font-bold text-sm mt-1">{def.name}</h4>
                    <p className="text-xs text-[var(--text-muted)] mt-1">
                      {def.requiredShards} Shards · {def.requiredSwitches} Switches · {def.enemies.length} Enemies
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playSfx('ui_click');
                      onSelectLevel(lvl);
                      onStartPlay();
                    }}
                    className="w-full min-h-10 rounded-lg bg-[var(--surface)] border border-[var(--border)] hover:border-[var(--primary)] text-xs font-semibold flex items-center justify-center gap-1"
                  >
                    <Play className="w-3.5 h-3.5" /> Play Chapter {lvl}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Quick Studio Shortcuts */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            { tab: 'lab' as StudioTab, icon: FlaskConical, label: 'Lab & Validator', sub: 'Bytecode VM + 25 Checks' },
            { tab: 'skills' as StudioTab, icon: BookOpen, label: 'AI Agent Skills', sub: '5 Platform Packs' },
            { tab: 'assets' as StudioTab, icon: HardDrive, label: 'Assets & Pixel', sub: '2 MB LRU + 16x16 Editor' },
            { tab: 'export' as StudioTab, icon: Upload, label: 'Export & API', sub: 'MPAK7 .pak + JSON' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.tab}
                type="button"
                onClick={() => {
                  soundEngine.playSfx('ui_tab');
                  onOpenStudioTab(item.tab);
                }}
                className="text-left rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 hover:border-[var(--primary)] transition space-y-1"
              >
                <div className="flex items-center gap-1.5 text-[var(--primary)] font-semibold text-xs">
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">{item.sub}</p>
              </button>
            );
          })}
        </section>

        <div className="flex items-center justify-center text-[11px] text-[var(--text-muted)] pb-4">
          <Layers className="w-3.5 h-3.5 mr-1.5 text-[var(--primary)]" />
          Mungil Engine V7 · Qolbu v13.0 Final · Fixed Timestep · Zero-Allocation Canvas2D
        </div>
      </main>
    </div>
  );
};
