import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, RefreshCw, Wrench, Shield, Zap, Heart } from 'lucide-react';
import { drawGameWorld } from '../canvas/gameRenderer';
import { getStyleSpec } from '../engine/artStyles';
import { translate } from '../engine/i18n';
import { QolbuConstants } from '../engine/qolbuCore';
import { stepGameWorld } from '../engine/simulation';
import { SimConfig, SimEvent, SimInput } from '../engine/simulationData';
import { useEngineStore } from '../state/useEngineStore';

type EngineStore = ReturnType<typeof useEngineStore>;

interface GameShellScreenProps {
  store: EngineStore;
}

export const GameShellScreen: React.FC<GameShellScreenProps> = ({ store }) => {
  const { state, worldRef, pauseGame, resumeGame, triggerPotion, syncWorldEventsAndHud } = store;
  const tr = translate(state.lang);
  const style = getStyleSpec(state.styleId, state.customPalettes);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inputStateRef = useRef({
    moveX: 0,
    moveY: 0,
    jumpPressed: false,
    jumpHeld: false,
    attackPressed: false,
    dashPressed: false,
    burstPressed: false,
  });

  const liveRef = useRef({
    state,
    style,
  });
  liveRef.current = { state, style };

  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const joyActivePointerRef = useRef<number | null>(null);
  const joyOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Keyboard bindings
  useEffect(() => {
    const keys = new Set<string>();
    const recomputeAxes = () => {
      let mx = 0;
      let my = 0;
      if (keys.has('ArrowLeft') || keys.has('KeyA')) mx -= 1;
      if (keys.has('ArrowRight') || keys.has('KeyD')) mx += 1;
      if (keys.has('ArrowUp') || keys.has('KeyW')) my -= 1;
      if (keys.has('ArrowDown') || keys.has('KeyS')) my += 1;
      inputStateRef.current.moveX = mx;
      inputStateRef.current.moveY = my;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const shellState = liveRef.current.state.shellState;
      if (e.code === 'Escape') {
        if (shellState === 'PLAYING') pauseGame();
        else if (shellState === 'PAUSED') resumeGame();
        return;
      }
      if (shellState !== 'PLAYING') return;
      if (!keys.has(e.code)) {
        if (e.code === 'Space' || e.code === 'KeyW' || e.code === 'ArrowUp') {
          inputStateRef.current.jumpPressed = true;
          inputStateRef.current.jumpHeld = true;
        }
        if (e.code === 'KeyJ' || e.code === 'KeyZ') inputStateRef.current.attackPressed = true;
        if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyK' || e.code === 'KeyX') {
          inputStateRef.current.dashPressed = true;
        }
        if (e.code === 'KeyL' || e.code === 'KeyC') inputStateRef.current.burstPressed = true;
        if (e.code === 'KeyP' || e.code === 'KeyH') triggerPotion();
      }
      keys.add(e.code);
      recomputeAxes();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
      if (e.code === 'Space' || e.code === 'KeyW' || e.code === 'ArrowUp') {
        inputStateRef.current.jumpHeld = false;
      }
      recomputeAxes();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [pauseGame, resumeGame, triggerPotion]);

  const isRunningShell = state.shellState === 'PLAYING' || state.shellState === 'PAUSED';
  const tier = state.capabilityReport.tier;
  const renderWidth = tier <= 1 ? 720 : tier === 2 ? 960 : 1280;
  const renderHeight = tier <= 1 ? 405 : tier === 2 ? 540 : 720;

  // Auto-pause & prevent background thermal burn when mobile app/tab loses visibility
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && liveRef.current.state.shellState === 'PLAYING') {
        pauseGame();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [pauseGame]);

  // Fixed-timestep simulation & thermal-paced render loop
  useEffect(() => {
    if (!isRunningShell) return;

    let rafId = 0;
    let lastMs = performance.now();
    let lastRenderMs = lastMs;
    let accum = 0;
    let fpsFrames = 0;
    let fpsTimer = 0;
    let currentFps = liveRef.current.state.capabilityReport.targetFps;
    let hudTimer = 0;

    const tick = (nowMs: number) => {
      const { state: s, style: activeStyle } = liveRef.current;
      const targetFps = Math.min(s.deviceProfile.targetFps, s.capabilityReport.targetFps);
      const minFrameMs = targetFps <= 32 ? 30 : targetFps <= 48 ? 20 : 14;
      if (nowMs - lastRenderMs < minFrameMs) {
        rafId = requestAnimationFrame(tick);
        return;
      }
      lastRenderMs = nowMs;

      const fixedDt = targetFps <= 35 ? 1 / 30 : 1 / 60;
      const rawDt = Math.min(0.05, Math.max(0, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      if (s.shellState === 'PLAYING') {
        const cfg: SimConfig = {
          physicsMode: s.physicsMode,
          renderMode: s.renderMode,
          weather: s.weather,
          practiceMode: s.practiceMode,
          speedMul: s.speedMul,
          gravityMul: s.gravityMul,
          eventRules: s.eventRules,
        };
        accum += rawDt;
        fpsFrames += 1;
        fpsTimer += rawDt;
        if (fpsTimer >= 0.5) {
          currentFps = Math.min(120, Math.max(1, Math.round(fpsFrames / fpsTimer)));
          fpsFrames = 0;
          fpsTimer = 0;
        }

        const allEvents: SimEvent[] = [];
        let steps = 0;
        while (accum >= fixedDt && steps < QolbuConstants.MAX_CATCHUP_STEPS) {
          const inp: SimInput = {
            moveX: inputStateRef.current.moveX,
            moveY: inputStateRef.current.moveY,
            jumpPressed: inputStateRef.current.jumpPressed,
            jumpHeld: inputStateRef.current.jumpHeld,
            attackPressed: inputStateRef.current.attackPressed,
            dashPressed: inputStateRef.current.dashPressed,
            burstPressed: inputStateRef.current.burstPressed,
          };
          inputStateRef.current.jumpPressed = false;
          inputStateRef.current.attackPressed = false;
          inputStateRef.current.dashPressed = false;
          inputStateRef.current.burstPressed = false;

          const stepEvents = stepGameWorld(worldRef.current, inp, fixedDt, cfg, s.aiMode);
          for (const ev of stepEvents) allEvents.push(ev);
          accum -= fixedDt;
          steps += 1;
        }

        hudTimer += rawDt;
        if (allEvents.length > 0 || hudTimer >= 0.1 || worldRef.current.status !== 'playing') {
          hudTimer = 0;
          syncWorldEventsAndHud(allEvents, currentFps);
        }
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const shakeX = !s.reduceShake && worldRef.current.shakeTimer > 0 ? Math.sin(nowMs * 0.08) * 4 : 0;
          ctx.save();
          ctx.translate(shakeX, 0);
          drawGameWorld(
            ctx,
            canvas.width,
            canvas.height,
            worldRef.current,
            activeStyle,
            s.renderMode,
            s.weather,
            s.physicsDebug,
            s.styleOverrides,
            s.hybridMode,
            s.perspectiveConnector
          );
          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isRunningShell, syncWorldEventsAndHud, worldRef]);

  const { hud, touchConfig } = state;
  const maxR = touchConfig.joystickDiameter * 0.36;

  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    joyActivePointerRef.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    joyOriginRef.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    updateJoyMove(e.clientX, e.clientY);
  };

  const updateJoyMove = (cx: number, cy: number) => {
    const dx = cx - joyOriginRef.current.x;
    const dy = cy - joyOriginRef.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = dist > maxR && dist > 0 ? maxR / dist : 1;
    const kx = dx * clamped;
    const ky = dy * clamped;
    setJoyKnob({ x: kx, y: ky });
    const normX = kx / Math.max(1, maxR);
    const normY = ky / Math.max(1, maxR);
    inputStateRef.current.moveX = Math.abs(normX) < touchConfig.deadzone ? 0 : normX;
    inputStateRef.current.moveY = Math.abs(normY) < touchConfig.deadzone ? 0 : normY;
  };

  const handleJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyActivePointerRef.current === e.pointerId) {
      joyActivePointerRef.current = null;
      setJoyKnob({ x: 0, y: 0 });
      inputStateRef.current.moveX = 0;
      inputStateRef.current.moveY = 0;
    }
  };

  const joystickBlock = (
    <div
      onPointerDown={handleJoyDown}
      onPointerMove={(e) => {
        if (joyActivePointerRef.current === e.pointerId) updateJoyMove(e.clientX, e.clientY);
      }}
      onPointerUp={handleJoyUp}
      onPointerCancel={handleJoyUp}
      style={{
        width: touchConfig.joystickDiameter,
        height: touchConfig.joystickDiameter,
        opacity: touchConfig.opacity,
      }}
      className="relative rounded-full border-2 border-[var(--primary)]/60 bg-slate-950/60 backdrop-blur-sm touch-none select-none flex items-center justify-center"
    >
      <div
        style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
        className="w-11 h-11 rounded-full bg-[var(--primary)]/85 border border-white/50 shadow"
      />
    </div>
  );

  const actionPadBlock = (
    <div style={{ opacity: touchConfig.opacity }} className="flex flex-col items-end gap-2 select-none">
      <div className="flex gap-2">
        <button
          type="button"
          onPointerDown={() => {
            inputStateRef.current.burstPressed = true;
          }}
          style={{ width: touchConfig.buttonSize, height: touchConfig.buttonSize }}
          className="rounded-full bg-[var(--tertiary)]/85 text-slate-950 font-bold text-xs flex flex-col items-center justify-center shadow"
        >
          <Zap className="w-4 h-4" />
          {touchConfig.showLabels && <span className="text-[10px]">Burst</span>}
        </button>
        <button
          type="button"
          onPointerDown={() => {
            store.triggerPotion();
          }}
          style={{ width: touchConfig.buttonSize, height: touchConfig.buttonSize }}
          className="rounded-full bg-[var(--secondary)]/85 text-slate-950 font-bold text-xs flex flex-col items-center justify-center shadow"
        >
          <Heart className="w-4 h-4" />
          {touchConfig.showLabels && <span className="text-[10px]">Pot ({hud.potions})</span>}
        </button>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onPointerDown={() => {
            inputStateRef.current.dashPressed = true;
          }}
          style={{ width: touchConfig.buttonSize, height: touchConfig.buttonSize }}
          className="rounded-full bg-indigo-500/85 text-white font-bold text-xs flex flex-col items-center justify-center shadow"
        >
          <Shield className="w-4 h-4" />
          {touchConfig.showLabels && <span className="text-[10px]">Parry</span>}
        </button>
        <button
          type="button"
          onPointerDown={() => {
            inputStateRef.current.attackPressed = true;
          }}
          style={{ width: touchConfig.buttonSize, height: touchConfig.buttonSize }}
          className="rounded-full bg-[var(--danger)]/90 text-white font-bold text-xs flex items-center justify-center shadow"
        >
          {touchConfig.showLabels ? 'ATK' : '⚔'}
        </button>
        <button
          type="button"
          onPointerDown={() => {
            inputStateRef.current.jumpPressed = true;
            inputStateRef.current.jumpHeld = true;
          }}
          onPointerUp={() => {
            inputStateRef.current.jumpHeld = false;
          }}
          style={{ width: touchConfig.buttonSize, height: touchConfig.buttonSize }}
          className="rounded-full bg-[var(--primary)]/90 text-slate-950 font-bold text-xs flex items-center justify-center shadow"
        >
          {touchConfig.showLabels ? 'JUMP' : '▲'}
        </button>
      </div>
    </div>
  );

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#050a14] text-white flex flex-col">
      {/* Main Canvas Stage */}
      <canvas
        ref={canvasRef}
        width={renderWidth}
        height={renderHeight}
        className="w-full h-full object-contain block"
      />

      {/* Top HUD Bar */}
      <div className="absolute top-2 left-2 right-2 flex flex-wrap items-start justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto rounded-xl bg-slate-950/80 border border-slate-700/70 backdrop-blur px-3 py-2 space-y-1 max-w-md">
          <div className="flex items-center gap-3 text-xs font-mono">
            <span className="text-rose-400 font-bold">HP {hud.hp}/{hud.maxHp}</span>
            <span className="text-sky-400 font-bold">EN {hud.energy}%</span>
            <span className="text-amber-300 font-bold">Shard {hud.shards}/{hud.requiredShards}</span>
            <span className="text-emerald-300 font-bold">Coin {hud.coins}</span>
            <span className="text-slate-300">{hud.fps} FPS</span>
          </div>
          <div className="text-[11px] text-slate-300 flex flex-wrap items-center gap-2">
            <span className="font-semibold text-sky-300">
              Lv.{hud.level} {hud.levelName}
            </span>
            <span>· {hud.objective}</span>
            {hud.parryFlash && <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 font-bold">PARRY!</span>}
          </div>
          {hud.bossMaxHp > 0 && (
            <div className="pt-0.5">
              <div className="flex justify-between text-[10px] font-bold text-rose-300">
                <span>BOSS KALA · FASE {hud.bossPhase}</span>
                <span>{hud.bossHp}/{hud.bossMaxHp}</span>
              </div>
              <div className="w-full h-1.5 rounded bg-slate-800 overflow-hidden mt-0.5">
                <div
                  className="h-full bg-rose-500 transition-all"
                  style={{ width: `${Math.max(0, Math.min(100, (hud.bossHp / hud.bossMaxHp) * 100))}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <span className="hidden sm:inline-block px-2.5 py-1.5 rounded-lg bg-slate-950/75 border border-slate-700 text-[11px] font-mono text-slate-300">
            WASD/Arrows · Space Jump · J Atk · Shift Parry · L Burst · P Potion
          </span>
          <button
            type="button"
            onClick={() => store.openStudioTab('play')}
            className="min-h-10 px-3 rounded-xl bg-slate-900/85 border border-slate-700 hover:border-sky-400 text-xs font-semibold flex items-center gap-1"
          >
            <Wrench className="w-3.5 h-3.5" /> Studio
          </button>
          <button
            type="button"
            onClick={() => (state.shellState === 'PLAYING' ? store.pauseGame() : store.resumeGame())}
            className="min-h-10 px-3 rounded-xl bg-slate-900/85 border border-slate-700 hover:border-sky-400 text-xs font-semibold flex items-center gap-1"
          >
            {state.shellState === 'PLAYING' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{state.shellState === 'PLAYING' ? 'Pause' : 'Resume'}</span>
          </button>
        </div>
      </div>

      {/* Visual Novel Dialog Modal */}
      {state.shellState === 'PLAYING' && hud.vnDialog && (
        <div className="absolute bottom-28 left-1/2 -translate-x-1/2 w-[92%] max-w-lg rounded-2xl bg-slate-950/92 border border-sky-400/60 p-4 space-y-3 shadow-2xl">
          <div className="flex justify-between items-center text-xs font-bold text-sky-400">
            <span>{hud.vnDialog.speaker}</span>
            <span>{hud.vnDialog.step + 1}/{hud.vnDialog.totalSteps}</span>
          </div>
          <p className="text-sm text-slate-100">{hud.vnDialog.text}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {hud.vnDialog.choices.map((choice, idx) => (
              <button
                key={choice}
                type="button"
                onClick={() => store.chooseVnOption(idx)}
                className="px-3 py-2 rounded-xl bg-sky-500/20 border border-sky-400/50 hover:bg-sky-500/35 text-xs font-semibold text-left"
              >
                {choice}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Touch Overlay */}
      {state.shellState === 'PLAYING' && (
        <div
          style={{ bottom: touchConfig.joystickOffsetY, left: touchConfig.joystickOffsetX, right: touchConfig.joystickOffsetX }}
          className="absolute flex items-end justify-between pointer-events-none"
        >
          <div className="pointer-events-auto">{touchConfig.joystickSide === 'left' ? joystickBlock : actionPadBlock}</div>
          <div className="pointer-events-auto">{touchConfig.joystickSide === 'left' ? actionPadBlock : joystickBlock}</div>
        </div>
      )}

      {/* TITLE OVERLAY */}
      {state.shellState === 'TITLE' && (
        <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 z-30">
          <div className="max-w-md w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4 text-center shadow-2xl">
            <h2 className="font-display text-2xl font-bold text-[var(--primary)]">{state.gameName}</h2>
            <p className="text-sm text-[var(--text-muted)]">
              Chapter {state.activeLevel} · {hud.levelName} · Genre: {state.activeGenreId.toUpperCase()}
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => store.startOrRestartLevel(state.activeLevel)}
                className="w-full min-h-11 rounded-xl bg-[var(--primary)] text-[var(--on-primary)] font-bold text-sm"
              >
                {tr.playGame}
              </button>
              <button
                type="button"
                onClick={() => store.openStudioTab('play')}
                className="w-full min-h-11 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] font-semibold text-sm"
              >
                {tr.openStudio}
              </button>
              <button
                type="button"
                onClick={() => store.backToLanding()}
                className="w-full min-h-10 rounded-xl text-xs text-[var(--text-muted)] hover:text-white"
              >
                Back to Landing
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PAUSED OVERLAY */}
      {state.shellState === 'PAUSED' && (
        <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-30">
          <div className="max-w-md w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4 shadow-2xl">
            <h2 className="font-display text-xl font-bold text-center">{tr.pausedTitle}</h2>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => store.resumeGame()}
                className="min-h-11 rounded-xl bg-[var(--primary)] text-[var(--on-primary)] font-bold text-sm"
              >
                {tr.resumeGame}
              </button>
              <button
                type="button"
                onClick={() => store.startOrRestartLevel(state.activeLevel)}
                className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] font-semibold text-sm flex items-center justify-center gap-1"
              >
                <RefreshCw className="w-4 h-4" /> Restart
              </button>
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[var(--text-muted)]">Offline Save &amp; Load Slots</p>
              <div className="grid grid-cols-3 gap-2">
                {['1', '2', '3'].map((slot) => (
                  <div key={slot} className="space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        const res = store.saveProgress(slot);
                        store.showBanner(`Saved Slot ${slot} (${res.bytes} bytes)`);
                      }}
                      className="w-full py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-xs font-semibold text-emerald-300"
                    >
                      Save {slot}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!store.loadProgress(slot, true)) store.showBanner(`Slot ${slot} empty`);
                      }}
                      className="w-full py-1.5 rounded-lg bg-slate-800 border border-slate-600 text-xs"
                    >
                      Load {slot}
                    </button>
                  </div>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => store.openStudioTab('play')}
                className="min-h-10 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-semibold"
              >
                Open Studio
              </button>
              <button
                type="button"
                onClick={() => store.backToLanding()}
                className="min-h-10 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] text-xs font-semibold"
              >
                Home / Landing
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VICTORY / GAMEOVER OVERLAY */}
      {(state.shellState === 'VICTORY' || state.shellState === 'GAMEOVER') && (
        <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 z-30">
          <div className="max-w-md w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4 text-center shadow-2xl">
            <h2
              className={`font-display text-2xl font-bold ${
                state.shellState === 'VICTORY' ? 'text-[var(--secondary)]' : 'text-[var(--danger)]'
              }`}
            >
              {state.shellState === 'VICTORY' ? tr.victoryTitle : tr.gameoverTitle}
            </h2>
            <p className="text-sm text-[var(--text-muted)] font-mono">
              Score: {hud.score} · Kills: {hud.kills} · Shards: {hud.shards}/{hud.requiredShards}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => store.startOrRestartLevel(state.activeLevel)}
                className="min-h-11 rounded-xl bg-[var(--primary)] text-[var(--on-primary)] font-bold text-sm"
              >
                Play Again
              </button>
              <button
                type="button"
                onClick={() => store.backToLanding()}
                className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] font-semibold text-sm"
              >
                Back Home
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
