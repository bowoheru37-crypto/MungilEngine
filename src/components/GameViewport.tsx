import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Activity, Pause, Play, RotateCcw, Shield, Sparkles, Swords, Volume2, VolumeX, Wind } from 'lucide-react';
import { getStyleSpec } from '../engine/artStyles';
import {
  createArenaWorld,
  stepArenaWorld,
  triggerArenaPlayerAction,
  type ArenaWorld,
} from '../engine/aiArena';
import { createMungilAudioBus, dispatchBowoAudioEvents, type MungilAudioBus } from '../engine/audio';
import { mungilDiagnostics } from '../engine/diagnostics/logStorage';
import { captureArenaAudioSnapshot, dispatchArenaAudioEvents } from '../engine/sfxManager';
import { cloudSaveManager } from '../engine/cloudSaveSync';
import { attachLiveAudioSlots, liveAssetBridge, resolveLiveDirectionalSpriteFrame } from '../engine/liveAssetBridge';
import { renderPixelSpriteSheetFromPrompt } from '../engine/pixelSpriteEngine';
import { BatterySaverUtility, type PowerModeState, type PowerScheduleDecision } from '../engine/powerScaler';
import {
  FramePerfOverlay,
  createFramePerfBuffers,
  pushFramePerfSample,
} from './FramePerfOverlay';
import { ResolutionScaler, type ResolutionScalerHandle } from './ResolutionScaler';
import { FixedStepClock, FramePacingProbe } from '../engine/runtime/core';
import { readStandardGamepadInput } from '../engine/runtime/deviceInput';
import type {
  ArenaCoachDirective,
  ArenaCompanionOrder,
  ArenaMode,
  ArtStyleId,
} from '../engine/types';
import {
  BOWO_ENEMY_TELEGRAPH_SECONDS,
  MAX_POOLED_POPUPS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  clearBowoEvents,
  createInitialBowoWorld,
  getBowoActionAnimationElapsedMs,
  stepBowoWorld,
  type BowoInputState,
  type BowoWorldState,
} from '../game/bowoSim';
const Bowo3DViewport = React.lazy(() =>
  import('./Bowo3DViewport').then((m) => ({ default: m.Bowo3DViewport }))
);

export type PlayExperienceMode = 'story' | 'solo' | 'coplay' | 'vs' | 'arena3d';

function getLiveBindingElapsedMs(assignedAt: string | undefined, nowMs: number): number {
  const assignedAtMs = typeof assignedAt === 'string' ? Date.parse(assignedAt) : Number.NaN;
  return Number.isFinite(assignedAtMs) ? Math.max(0, nowMs - assignedAtMs) : 0;
}

interface GameViewportProps {
  worldRef: React.MutableRefObject<BowoWorldState>;
  styleId: ArtStyleId;
  gameTitle: string;
  eco30Fps: boolean;
  onToggleEco30Fps: () => void;
  onSyncHud: () => void;
  autoStart: boolean;
  preferredDimension?: '2D' | '2.5D' | '3D';
}

export const GameViewport: React.FC<GameViewportProps> = ({
  worldRef,
  styleId,
  gameTitle,
  eco30Fps,
  onToggleEco30Fps,
  onSyncHud,
  autoStart,
  preferredDimension,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const resolutionScalerRef = useRef<ResolutionScalerHandle | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const touchDirRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const gamepadButtonsRef = useRef<readonly boolean[]>([]);
  const pendingActionRef = useRef<{ attack: boolean; dash: boolean; heal: boolean; jump: boolean }>({
    attack: false,
    dash: false,
    heal: false,
    jump: false,
  });
  const audioRef = useRef<MungilAudioBus | null>(null);
  const mutedRef = useRef(false);

  const [playMode, setPlayMode] = useState<PlayExperienceMode>(
    preferredDimension === '3D' ? 'arena3d' : 'story'
  );
  const [touchControlsVisible, setTouchControlsVisible] = useState(false);
  const [coachDirective, setCoachDirective] = useState<ArenaCoachDirective>('Agresif');
  const [companionOrder, setCompanionOrder] = useState<ArenaCompanionOrder>('Ikut');
  const coachDirectiveRef = useRef<ArenaCoachDirective>(coachDirective);
  const companionOrderRef = useRef<ArenaCompanionOrder>(companionOrder);

  // Touch controls are shown automatically on touch-first or touch-capable devices.
  useEffect(() => {
    const pointerQuery = typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)')
      : null;
    const updateTouchAvailability = () => {
      setTouchControlsVisible(Boolean(pointerQuery?.matches || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0)));
    };
    updateTouchAvailability();
    pointerQuery?.addEventListener?.('change', updateTouchAvailability);
    window.addEventListener('orientationchange', updateTouchAvailability);
    return () => {
      pointerQuery?.removeEventListener?.('change', updateTouchAvailability);
      window.removeEventListener('orientationchange', updateTouchAvailability);
    };
  }, []);
  coachDirectiveRef.current = coachDirective;
  companionOrderRef.current = companionOrder;
  const [isMuted, setIsMuted] = useState(false);
  const [showPerfGraph, setShowPerfGraph] = useState(false);
  const [powerMode, setPowerMode] = useState<PowerModeState>('active');
  const perfBuffersRef = useRef(createFramePerfBuffers());
  const [hudAccent, setHudAccent] = useState<string | null>(() => liveAssetBridge.getLiveHudAccent());
  const arenaRef = useRef<ArenaWorld>(createArenaWorld('coplay', { title: gameTitle, styleId }));
  const powerGovRef = useRef(
    new BatterySaverUtility({
      profile: eco30Fps ? 'battery_saver' : 'auto',
      activeFps: eco30Fps ? 30 : 60,
      idleFps: 12,
      idleThresholdMs: 9000,
    })
  );

  const [hud, setHud] = useState({
    status: worldRef.current.status,
    hp: 100,
    maxHp: 100,
    score: 0,
    level: 1,
    shardsCollected: 0,
    shardsTarget: 5,
    gateOpen: false,
    fps: 30,
    drawCalls: 14,
    renderScale: 0.85,
    aiThink: '',
    banner: worldRef.current.lastEventText,
  });

  useEffect(() => {
    if (preferredDimension === '3D') {
      setPlayMode('arena3d');
    }
  }, [preferredDimension]);

  // Audio lifecycle (StrictMode-safe) + battery monitor + visibility suspend/resume + live asset audio sync
  useEffect(() => {
    const bus = createMungilAudioBus({
      onDiagnostic: (ev) => {
        mungilDiagnostics.record({
          category: 'audio',
          severity: ev.severity,
          code: ev.code,
          message: ev.message,
          fields: ev.fields,
        });
      },
    });
    audioRef.current = bus;
    if (mutedRef.current) bus.setMuted(true);

    const onVis = () => {
      if (document.hidden) bus.suspend();
      else bus.resume();
    };
    document.addEventListener('visibilitychange', onVis);

    const detachBattery = powerGovRef.current.attachBatteryMonitor(
      navigator as unknown as Parameters<BatterySaverUtility['attachBatteryMonitor']>[0],
      document
    );
    const detachAudioSlots = attachLiveAudioSlots(bus);
    const unsubHudAccent = liveAssetBridge.subscribe(() => {
      setHudAccent(liveAssetBridge.getLiveHudAccent());
    });

    return () => {
      unsubHudAccent();
      detachAudioSlots();
      detachBattery();
      document.removeEventListener('visibilitychange', onVis);
      bus.dispose();
      if (audioRef.current === bus) {
        audioRef.current = null;
      }
    };
  }, []);

  // Keep BatterySaverUtility synced with eco30Fps toggle
  useEffect(() => {
    powerGovRef.current.setProfile(eco30Fps ? 'battery_saver' : 'auto');
    powerGovRef.current.setActiveFps(eco30Fps ? 30 : 60);
  }, [eco30Fps]);

  // Sync body state attribute for automated verification & clean HUD boundaries
  useEffect(() => {
    if (playMode !== 'arena3d') {
      document.body.dataset.state = hud.status === 'victory' ? 'gameover' : hud.status;
    }
  }, [hud.status, playMode]);

  // Keep world title / styleId synced when user forges a new game blueprint
  useEffect(() => {
    worldRef.current.title = gameTitle;
    worldRef.current.styleId = styleId;
    audioRef.current?.setStyleTheme(styleId);
  }, [gameTitle, styleId, worldRef]);

  // Persist & queue Cloud Save progress on meaningful level, status, shard, or score milestones
  const scoreBucket = Math.floor(hud.score / 25);
  useEffect(() => {
    if (playMode === 'arena3d' || hud.status === 'title') return;
    if (hud.score <= 0 && hud.level <= 1 && hud.shardsCollected <= 0) return;
    const unlockedLevel = hud.status === 'victory' ? Math.min(3, hud.level + 1) : hud.level;
    cloudSaveManager.recordGameplayProgress({
      mode: playMode === 'story' ? 'story' : 'arena',
      score: hud.score,
      level: hud.level,
      unlockedLevel,
      hp: hud.hp,
      maxHp: hud.maxHp,
      shardsCollected: hud.shardsCollected,
      title: gameTitle,
      styleId,
    });
  }, [hud.status, hud.level, hud.shardsCollected, scoreBucket, hud.hp, hud.maxHp, hud.score, playMode, gameTitle, styleId]);

  const toggleMute = () => {
    const bus = audioRef.current;
    if (!bus) return;
    bus.unlock();
    const nextMuted = bus.toggleMuted();
    mutedRef.current = nextMuted;
    setIsMuted(nextMuted);
    if (!nextMuted) bus.playUi();
  };

  const startSession = (mode: PlayExperienceMode = playMode) => {
    powerGovRef.current.recordInteraction(performance.now());
    setPlayMode(mode);
    if (mode === 'arena3d') {
      return;
    }
    if (mode === 'story') {
      const fresh = createInitialBowoWorld({ title: gameTitle, styleId, status: 'playing', level: 1 });
      worldRef.current = fresh;
    } else {
      arenaRef.current = createArenaWorld(mode as ArenaMode, { title: gameTitle, styleId });
      worldRef.current.status = 'playing';
    }
    audioRef.current?.unlock();
    audioRef.current?.setStyleTheme(styleId);
    audioRef.current?.setChapter(1);
    audioRef.current?.playUi();
    syncSnapshot();
  };

  const togglePause = () => {
    const cur = worldRef.current.status;
    if (cur === 'playing') {
      worldRef.current.status = 'paused';
      audioRef.current?.suspend();
    } else if (cur === 'paused') {
      worldRef.current.status = 'playing';
      audioRef.current?.resume();
    }
    syncSnapshot();
  };

  const syncSnapshot = () => {
    if (playMode === 'story') {
      const w = worldRef.current;
      setHud((prev) => ({
        ...prev,
        status: w.status,
        hp: Math.round(w.player.hp),
        maxHp: w.player.maxHp,
        score: w.score,
        level: w.level,
        shardsCollected: w.shardsCollected,
        shardsTarget: w.shardsTarget,
        gateOpen: w.gateOpen,
        banner: w.lastEventText,
      }));
    } else {
      const a = arenaRef.current;
      const mappedStatus = a.status === 'victory' ? 'victory' : a.status === 'gameover' ? 'gameover' : worldRef.current.status;
      setHud((prev) => ({
        ...prev,
        status: mappedStatus,
        hp: Math.round(a.player.hp),
        maxHp: a.player.maxHp,
        score: a.score,
        level: 1,
        shardsCollected: a.items.filter((i) => i.collected).length,
        shardsTarget: a.items.length,
        gateOpen: false,
        aiThink: a.aiThinkText,
        banner: a.logText,
      }));
    }
    onSyncHud();
  };

  // A generated world can arrive already in the playing state. Sync its complete
  // HUD snapshot on mount so the first frame reflects its generated objectives/HP.
  useEffect(() => {
    if (worldRef.current.status !== 'playing') return;
    syncSnapshot();
    audioRef.current?.setStyleTheme(styleId);
    audioRef.current?.setChapter(worldRef.current.level);
  }, [playMode, styleId]);

  // Optional autostart via ?autostart=1
  useEffect(() => {
    if (autoStart && worldRef.current.status === 'title') {
      startSession('story');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  // Keyboard listener
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      powerGovRef.current.recordInteraction(performance.now());

      const key = e.key.toLowerCase();
      keysRef.current.add(key);

      if (worldRef.current.status === 'title' && (key === 'enter' || key === ' ')) {
        e.preventDefault();
        startSession(playMode);
        return;
      }
      if (key === 'escape' || key === 'p') {
        if (worldRef.current.status === 'playing' || worldRef.current.status === 'paused') {
          e.preventDefault();
          togglePause();
        }
        return;
      }
      if (key === 'j') {
        pendingActionRef.current.attack = true;
      } else if (key === ' ' || key === 'c') {
        e.preventDefault();
        pendingActionRef.current.jump = true;
      } else if (key === 'k' || key === 'shift') {
        pendingActionRef.current.dash = true;
      } else if (key === 'l' || key === 'e') {
        pendingActionRef.current.heal = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };
    const onBlur = () => {
      keysRef.current.clear();
      touchDirRef.current = { x: 0, y: 0 };
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playMode]);

  interface BakedSpriteSheet {
    canvas: HTMLCanvasElement;
    frameWidth: number;
    frameHeight: number;
    frameCount: number;
  }

  const spriteBankRef = useRef<{
    styleId: ArtStyleId;
    eco30Fps: boolean;
    heroPoses: BakedSpriteSheet;
    heroWalk: BakedSpriteSheet;
    enemy: BakedSpriteSheet;
    boss: BakedSpriteSheet;
    companion: BakedSpriteSheet;
  } | null>(null);

  // Pre-bake offscreen V8 multi-frame pixel sprite sheets whenever styleId or eco30Fps changes (zero per-frame allocations)
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (spriteBankRef.current?.styleId === styleId && spriteBankRef.current?.eco30Fps === eco30Fps) return;
    const toSheetCanvas = (
      seed: number,
      promptText: string,
      overrideStyle: ArtStyleId,
      sheetOpts: Parameters<typeof renderPixelSpriteSheetFromPrompt>[3]
    ): BakedSpriteSheet => {
      const sheet = renderPixelSpriteSheetFromPrompt(seed, promptText, overrideStyle, {
        ...sheetOpts,
        lowFpsMode: eco30Fps,
      });
      const c = document.createElement('canvas');
      c.width = sheet.width;
      c.height = sheet.height;
      const cctx = c.getContext('2d');
      if (cctx) {
        cctx.putImageData(new ImageData(new Uint8ClampedArray(sheet.rgba), sheet.width, sheet.height), 0, 0);
      }
      return {
        canvas: c,
        frameWidth: sheet.frameWidth,
        frameHeight: sheet.frameHeight,
        frameCount: sheet.frameCount,
      };
    };
    spriteBankRef.current = {
      styleId,
      eco30Fps,
      heroPoses: toSheetCanvas(101, 'Bowo Lantern Guardian Ksatria Jubah Merah', styleId, {
        poses: ['idle', 'walk', 'attack', 'jump'],
      }),
      heroWalk: toSheetCanvas(101, 'Bowo Lantern Guardian Ksatria Jubah Merah', styleId, {
        poseOverride: 'walk',
      }),
      enemy: toSheetCanvas(
        207,
        'Shadow Guard Armored Sentinel Marah Fierce',
        styleId === 'dark' ? 'cyberpunk' : 'dark',
        { poseOverride: 'attack' }
      ),
      boss: toSheetCanvas(309, 'Corrupted Sanctum Colossus Knight Zirah', 'cyberpunk', {
        poseOverride: 'attack',
      }),
      companion: toSheetCanvas(405, 'Qolbu Arcane Lantern Guide', 'anime', {
        poseOverride: 'walk',
      }),
    };
  }, [styleId, eco30Fps]);

  // Decoupled RAF Loop with FixedStepClock, FramePacingProbe & QualityGovernor
  useEffect(() => {
    if (playMode === 'arena3d') return;
    const clock = new FixedStepClock({ stepSec: eco30Fps ? 1 / 30 : 1 / 60, maxDeltaSec: 0.1 });
    const pacingProbe = new FramePacingProbe({ capacity: 90, targetFps: eco30Fps ? 30 : 60, longFrameMs: 42 });
    let loopHandle = 0;
    let loopMode: 'raf' | 'timeout' | 'paused' = 'raf';
    let disposed = false;
    let lastTs = performance.now();
    let hudTimer = 0;
    let appliedScale = 0.85;
    const scheduleScratch: PowerScheduleDecision = {
      mode: 'active',
      targetFps: eco30Fps ? 30 : 60,
      shouldSimulate: true,
      shouldRender: true,
      shouldPauseLoop: false,
      useTimeout: false,
      delayMs: 0,
      recommendedMaxScale: 1,
      allowShadows: true,
      allowPostProcessing: true,
      particleCapScale: 1,
      simSubstepCap: 4,
      audioLowPower: false,
      thermalThrottled: false,
      deepIdle: false,
    };
    const inputScratch: BowoInputState = {
      moveX: 0,
      moveY: 0,
      attackPressed: false,
      dashPressed: false,
      healPressed: false,
      jumpPressed: false,
    };

    const tick = (nowArg?: number) => {
      if (disposed) return;
      const now = typeof nowArg === 'number' ? nowArg : performance.now();
      const rawDtMs = Math.min(100, Math.max(1, now - lastTs));
      lastTs = now;

      const sched = powerGovRef.current.getScheduleDecisionInto(now, scheduleScratch);
      audioRef.current?.setLowPowerMode?.(sched.audioLowPower);
      if (sched.shouldPauseLoop) {
        loopMode = 'paused';
        loopHandle = 0;
        setPowerMode('background_paused');
        return;
      }

      if (sched.shouldRender) {
        pacingProbe.push(now);
      }

      const keys = keysRef.current;
      let moveX = touchDirRef.current.x;
      let moveY = touchDirRef.current.y;
      if (keys.has('a') || keys.has('arrowleft')) moveX -= 1;
      if (keys.has('d') || keys.has('arrowright')) moveX += 1;
      if (keys.has('w') || keys.has('arrowup')) moveY -= 1;
      if (keys.has('s') || keys.has('arrowdown')) moveY += 1;

      // Browser Gamepad API is polled directly without Array.from overhead on idle frames.
      let rawGamepads: ArrayLike<Gamepad | null> | null = null;
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
          rawGamepads = navigator.getGamepads();
        }
      } catch {
        rawGamepads = null;
      }
      const gamepadInput = readStandardGamepadInput(rawGamepads, gamepadButtonsRef.current);
      gamepadButtonsRef.current = gamepadInput.pressedButtons;
      if (
        gamepadInput.moveX !== 0 ||
        gamepadInput.moveY !== 0 ||
        gamepadInput.attackPressed ||
        gamepadInput.dashPressed ||
        gamepadInput.healPressed ||
        gamepadInput.jumpPressed
      ) {
        powerGovRef.current.recordInteraction(now);
      }
      moveX += gamepadInput.moveX;
      moveY += gamepadInput.moveY;
      if (gamepadInput.attackPressed) pendingActionRef.current.attack = true;
      if (gamepadInput.dashPressed) pendingActionRef.current.dash = true;
      if (gamepadInput.healPressed) pendingActionRef.current.heal = true;
      if (gamepadInput.jumpPressed) pendingActionRef.current.jump = true;

      inputScratch.moveX = Math.max(-1, Math.min(1, moveX));
      inputScratch.moveY = Math.max(-1, Math.min(1, moveY));
      inputScratch.attackPressed = pendingActionRef.current.attack;
      inputScratch.dashPressed = pendingActionRef.current.dash;
      inputScratch.healPressed = pendingActionRef.current.heal;
      inputScratch.jumpPressed = pendingActionRef.current.jump;
      const input = inputScratch;
      pendingActionRef.current.attack = false;
      pendingActionRef.current.dash = false;
      pendingActionRef.current.heal = false;
      pendingActionRef.current.jump = false;

      if (worldRef.current.status === 'playing' && sched.shouldSimulate) {
        clock.tick(now, (dtSec) => {
          if (playMode === 'story') {
            stepBowoWorld(worldRef.current, dtSec, input);
            const ev = worldRef.current.events;
            const bus = audioRef.current;
            if (bus) {
              dispatchBowoAudioEvents(bus, ev, worldRef.current.level);
            }
            clearBowoEvents(ev);
          } else {
            const arenaSnap = captureArenaAudioSnapshot(arenaRef.current);
            if (input.jumpPressed) {
              audioRef.current?.playJump();
            }
            if (input.attackPressed && triggerArenaPlayerAction(arenaRef.current, 'attack')) {
              if (!audioRef.current?.playCustomSfx()) {
                (audioRef.current?.playAttack ?? audioRef.current?.playSlash)?.();
              }
            }
            if (input.dashPressed && triggerArenaPlayerAction(arenaRef.current, 'dash')) {
              audioRef.current?.playDash();
            }
            if (input.healPressed && triggerArenaPlayerAction(arenaRef.current, 'heal')) {
              audioRef.current?.playHeal();
            }
            stepArenaWorld(arenaRef.current, dtSec, { moveX: input.moveX, moveY: input.moveY }, {
              coachDirective: coachDirectiveRef.current,
              companionOrder: companionOrderRef.current,
              speedMul: 1,
            });
            if (audioRef.current) {
              dispatchArenaAudioEvents(audioRef.current, arenaSnap, arenaRef.current);
            }
          }
          input.attackPressed = false;
          input.dashPressed = false;
          input.healPressed = false;
          input.jumpPressed = false;
        }, undefined, sched.simSubstepCap);
      }

      const workStart = performance.now();
      const maxScaleCap = eco30Fps ? Math.min(0.9, sched.recommendedMaxScale) : sched.recommendedMaxScale;

      // Throttle Canvas2D redraw cleanly when user is idle, hidden, or unplugged battery <= 20%
      const shouldDraw = sched.shouldRender;

      // Render Canvas2D scene cleanly (<= 35 draw calls)
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      let drawCalls = 0;
      if (shouldDraw && canvas && ctx) {
        const scaleX = Math.max(0.25, canvas.width / WORLD_WIDTH);
        const scaleY = Math.max(0.25, canvas.height / WORLD_HEIGHT);
        const w = WORLD_WIDTH;
        const h = WORLD_HEIGHT;

        const styleSpec = getStyleSpec(worldRef.current.styleId);
        const pal = styleSpec.palette;

        ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

        // Clear backdrop (or render uploaded PNG/SVG/WEBP 2D Backdrop)
        const customBackdrop = liveAssetBridge.getLive2DImage('2d_backdrop');
        if (customBackdrop) {
          ctx.imageSmoothingEnabled = true;
          ctx.drawImage(customBackdrop, 0, 0, w, h);
          ctx.fillStyle = 'rgba(8, 12, 20, 0.28)';
          ctx.fillRect(0, 0, w, h);
          drawCalls++;
        } else {
          ctx.fillStyle = pal[0];
          ctx.fillRect(0, 0, w, h);
          drawCalls++;
        }

        // Subtle tile grid (batched single path = 1 draw call)
        ctx.strokeStyle = pal[2];
        ctx.globalAlpha = 0.28;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let gx = 0; gx <= w; gx += 60) {
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, h);
        }
        for (let gy = 0; gy <= h; gy += 60) {
          ctx.moveTo(0, gy);
          ctx.lineTo(w, gy);
        }
        ctx.stroke();
        ctx.globalAlpha = 1;
        drawCalls++;

        if (playMode === 'story') {
          const sim = worldRef.current;
          const shakeX = sim.shakeIntensity > 0 ? (Math.random() - 0.5) * sim.shakeIntensity : 0;
          const shakeY = sim.shakeIntensity > 0 ? (Math.random() - 0.5) * sim.shakeIntensity : 0;
          ctx.save();
          ctx.translate(shakeX, shakeY);

          // Slippery ice floor zones
          for (const z of sim.zones) {
            ctx.fillStyle = pal[8];
            ctx.globalAlpha = 0.16;
            ctx.fillRect(z.x, z.y, z.w, z.h);
            ctx.globalAlpha = 0.65;
            ctx.strokeStyle = pal[8];
            ctx.lineWidth = 2;
            ctx.strokeRect(z.x, z.y, z.w, z.h);
            ctx.globalAlpha = 1;
            drawCalls += 2;
          }

          // Subtle glowing Sanctum floor vignette
          ctx.strokeStyle = pal[3];
          ctx.globalAlpha = 0.28;
          ctx.lineWidth = 2;
          ctx.strokeRect(18, 18, w - 36, h - 36);
          ctx.globalAlpha = 1;

          // Sanctum Gate
          ctx.fillStyle = sim.gateOpen ? '#10b981' : pal[3];
          ctx.beginPath();
          ctx.arc(sim.gateX, sim.gateY, 26, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = sim.gateOpen ? '#a7f3d0' : pal[5];
          ctx.lineWidth = 3;
          ctx.stroke();
          drawCalls++;

          // Shards & Potions with crisp mobile halo
          for (const s of sim.shards) {
            if (s.collected) continue;
            ctx.fillStyle = s.kind === 'potion' ? 'rgba(52, 211, 153, 0.28)' : 'rgba(251, 191, 36, 0.28)';
            ctx.beginPath();
            ctx.arc(s.x, s.y, 15, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = s.kind === 'potion' ? '#34d399' : pal[5];
            ctx.beginPath();
            ctx.arc(s.x, s.y, 9.5, 0, Math.PI * 2);
            ctx.fill();
            drawCalls++;
          }

          // Enemies (pre-baked multi-frame V8 pixel-art sheets or live uploaded PNG/SVG/WEBP + HP bar)
          const bank = spriteBankRef.current;
          const animTick = Math.floor(sim.elapsedSec * (eco30Fps ? 5 : 8));
          const customEnemyImg = liveAssetBridge.getLive2DImage('2d_enemy');
          const customEnemyBinding = liveAssetBridge.getBinding('2d_enemy');
          const customEnemyDirectionalSheet = customEnemyBinding?.directionalSpriteSheet ?? null;
          const customEnemyElapsedMs = getLiveBindingElapsedMs(customEnemyBinding?.assignedAt, Date.now());
          const customEnemyAttackState = customEnemyDirectionalSheet?.schemaVersion === 2
            ? customEnemyDirectionalSheet.animationStates?.find((state) => state.key === 'attack')
            : undefined;
          const customEnemyAttackDurationMs = customEnemyAttackState
            ? customEnemyAttackState.frameDurationMs * customEnemyDirectionalSheet!.frameCount
            : BOWO_ENEMY_TELEGRAPH_SECONDS * 1000;
          const customHeroImg = liveAssetBridge.getLive2DImage('2d_hero');
          const customHeroBinding = liveAssetBridge.getBinding('2d_hero');
          const customHeroDirectionalSheet = customHeroBinding?.directionalSpriteSheet ?? null;
          for (let ei = 0; ei < sim.enemies.length; ei++) {
            const e = sim.enemies[ei];
            if (e.dead) continue;
            const customSprite = customEnemyImg;
            const sheet = e.kind === 'sentinel' ? bank?.boss : bank?.enemy;
            const size = e.kind === 'sentinel' ? 54 : 42;
            ctx.fillStyle = 'rgba(0,0,0,0.42)';
            ctx.beginPath();
            ctx.ellipse(e.x, e.y + size * 0.34, size * 0.3, size * 0.12, 0, 0, Math.PI * 2);
            ctx.fill();
            if (customSprite && customEnemyDirectionalSheet) {
              ctx.save();
              ctx.imageSmoothingEnabled = true;
              if (e.hurtFlash > 0 && !eco30Fps) ctx.filter = 'brightness(2.2)';
              const moving = Math.hypot(e.vx, e.vy) > 12;
              const animationKey = e.telegraph > 0 ? 'attack' : moving ? 'walk' : 'idle';
              const directionX = moving ? e.vx : sim.player.x - e.x;
              const directionY = moving ? e.vy : sim.player.y - e.y;
              const attackProgress = 1 - Math.max(0, Math.min(1, e.telegraph / BOWO_ENEMY_TELEGRAPH_SECONDS));
              const elapsedMs = animationKey === 'attack'
                ? attackProgress * customEnemyAttackDurationMs
                : customEnemyElapsedMs;
              const source = resolveLiveDirectionalSpriteFrame(
                customEnemyDirectionalSheet,
                directionX,
                directionY,
                sim.player.x < e.x ? -1 : 1,
                elapsedMs,
                animationKey,
              );
              if (source) {
                ctx.drawImage(
                  customSprite,
                  source.x, source.y, source.width, source.height,
                  e.x - size / 2, e.y - size / 2, size, size,
                );
              } else {
                ctx.drawImage(customSprite, e.x - size / 2, e.y - size / 2, size, size);
              }
              if (e.hurtFlash > 0 && eco30Fps) {
                ctx.globalAlpha = 0.45;
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(e.x - size / 2, e.y - size / 2, size, size);
              }
              ctx.restore();
            } else if (customSprite) {
              ctx.save();
              ctx.imageSmoothingEnabled = customSprite.naturalWidth > 64;
              if (e.hurtFlash > 0 && !eco30Fps) {
                ctx.filter = 'brightness(2.2)';
              }
              ctx.drawImage(customSprite, e.x - size / 2, e.y - size / 2, size, size);
              if (e.hurtFlash > 0 && eco30Fps) {
                ctx.globalAlpha = 0.45;
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(e.x - size / 2, e.y - size / 2, size, size);
              }
              ctx.restore();
            } else if (sheet) {
              ctx.save();
              ctx.imageSmoothingEnabled = false;
              if (e.hurtFlash > 0 && !eco30Fps) {
                ctx.filter = 'brightness(2.2)';
              }
              const frameIdx = (animTick + ei) % sheet.frameCount;
              ctx.drawImage(
                sheet.canvas,
                frameIdx * sheet.frameWidth,
                0,
                sheet.frameWidth,
                sheet.frameHeight,
                e.x - size / 2,
                e.y - size / 2,
                size,
                size
              );
              if (e.hurtFlash > 0 && eco30Fps) {
                ctx.globalAlpha = 0.45;
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(e.x - size / 2, e.y - size / 2, size, size);
              }
              ctx.restore();
            } else {
              ctx.fillStyle = e.hurtFlash > 0 ? '#ffffff' : e.kind === 'sentinel' ? pal[7] : pal[6];
              ctx.beginPath();
              ctx.arc(e.x, e.y, e.physics.radius, 0, Math.PI * 2);
              ctx.fill();
            }
            // Enemy HP bar
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(e.x - 18, e.y - size * 0.56, 36, 5);
            ctx.fillStyle = '#ef4444';
            ctx.fillRect(e.x - 18, e.y - size * 0.56, 36 * (e.hp / e.maxHp), 5);
            drawCalls += 3;
          }

          // Player Bowo with subtle squash/stretch juice, ground shadow & jump elevation
          const p = sim.player;
          const jumpOffset = p.jumpZ || 0;
          const shadowScale = Math.max(0.55, 1 - jumpOffset / 80);
          ctx.fillStyle = 'rgba(0,0,0,0.42)';
          ctx.beginPath();
          ctx.ellipse(p.x, p.y + 18, 16 * shadowScale, 6 * shadowScale, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = styleSpec.lightColor;
          ctx.globalAlpha = 0.18;
          ctx.beginPath();
          ctx.arc(p.x, p.y - jumpOffset, 52, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;

          if (p.slashAnimSec > 0) {
            ctx.strokeStyle = '#fef08a';
            ctx.lineWidth = 6;
            ctx.beginPath();
            const startAng = p.facing > 0 ? -0.9 : Math.PI - 0.9;
            ctx.arc(p.x, p.y - jumpOffset, 44, startAng, startAng + 1.8);
            ctx.stroke();
            drawCalls++;
          }

          ctx.save();
          ctx.translate(p.x, p.y - jumpOffset);
          // Directional atlases already contain both left- and right-facing artwork.
          // Do not mirror them: only static hero images use the legacy facing flip.
          ctx.scale((customHeroDirectionalSheet ? 1 : p.facing) * (2 - p.squash), p.squash);
          if (p.invulnSec > 0 && Math.floor(now / 70) % 2 === 0) {
            ctx.globalAlpha = 0.55;
          }
          if (customHeroImg && customHeroDirectionalSheet && customHeroBinding) {
            const bindingElapsedMs = getLiveBindingElapsedMs(customHeroBinding.assignedAt, Date.now());
            const moving = Math.abs(p.vx) + Math.abs(p.vy) > 12;
            const animationKey = p.slashAnimSec > 0
              ? 'attack'
              : !p.grounded
                ? 'jump'
                : moving
                  ? 'walk'
                  : 'idle';
            const elapsedMs = animationKey === 'attack' || animationKey === 'jump'
              ? getBowoActionAnimationElapsedMs(p, animationKey)
              : bindingElapsedMs;
            const source = resolveLiveDirectionalSpriteFrame(
              customHeroDirectionalSheet,
              p.vx,
              p.vy,
              p.facing,
              elapsedMs,
              animationKey,
            );
            ctx.imageSmoothingEnabled = true;
            if (source) {
              ctx.drawImage(
                customHeroImg,
                source.x,
                source.y,
                source.width,
                source.height,
                -26,
                -28,
                52,
                52,
              );
            } else {
              ctx.drawImage(customHeroImg, -26, -28, 52, 52);
            }
          } else if (customHeroImg) {
            ctx.imageSmoothingEnabled = customHeroImg.naturalWidth > 64;
            ctx.drawImage(customHeroImg, -26, -28, 52, 52);
          } else if (bank?.heroPoses && bank?.heroWalk) {
            ctx.imageSmoothingEnabled = false;
            const moving = Math.abs(p.vx) + Math.abs(p.vy) > 12;
            if (p.slashAnimSec > 0) {
              ctx.drawImage(bank.heroPoses.canvas, 2 * bank.heroPoses.frameWidth, 0, bank.heroPoses.frameWidth, bank.heroPoses.frameHeight, -26, -28, 52, 52);
            } else if (jumpOffset > 2) {
              ctx.drawImage(bank.heroPoses.canvas, 3 * bank.heroPoses.frameWidth, 0, bank.heroPoses.frameWidth, bank.heroPoses.frameHeight, -26, -28, 52, 52);
            } else if (moving) {
              const wf = animTick % bank.heroWalk.frameCount;
              ctx.drawImage(bank.heroWalk.canvas, wf * bank.heroWalk.frameWidth, 0, bank.heroWalk.frameWidth, bank.heroWalk.frameHeight, -26, -28, 52, 52);
            } else {
              const idleFrame = (animTick >> 1) % 2;
              ctx.drawImage(bank.heroPoses.canvas, idleFrame * bank.heroPoses.frameWidth, 0, bank.heroPoses.frameWidth, bank.heroPoses.frameHeight, -26, -28, 52, 52);
            }
          } else {
            ctx.fillStyle = pal[5];
            ctx.beginPath();
            ctx.arc(0, 0, 16, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
          drawCalls += 2;

          // Pooled particles
          const vfxConfig = liveAssetBridge.getLiveVfxConfig();
          const maxVisibleParticles = vfxConfig ? Math.min(vfxConfig.maxParticles, sim.particles.length) : sim.particles.length;
          for (let i = 0; i < maxVisibleParticles; i++) {
            const pt = sim.particles[i];
            if (!pt.active) continue;
            const lifeRatio = Math.max(0.1, pt.life / pt.maxLife);
            const col = vfxConfig ? (i % 2 === 0 ? vfxConfig.primaryHex : vfxConfig.secondaryHex) : pt.color;
            ctx.fillStyle = col;
            if (pt.size >= 5) {
              ctx.globalAlpha = lifeRatio * 0.35;
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, pt.size * 1.05, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.globalAlpha = lifeRatio;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, pt.size * 0.55, 0, Math.PI * 2);
            ctx.fill();
            drawCalls++;
          }

          // Pooled floating popups
          ctx.font = 'bold 12px monospace';
          ctx.textAlign = 'center';
          for (let i = 0; i < sim.popups.length; i++) {
            const pop = sim.popups[i];
            if (!pop.active) continue;
            ctx.globalAlpha = Math.max(0.15, pop.life / pop.maxLife);
            ctx.fillStyle = pop.color;
            ctx.fillText(pop.text, pop.x, pop.y);
            drawCalls++;
          }
          ctx.globalAlpha = 1;
          ctx.restore();
        } else {
          // AI Arena Renderer (scaled from 360x240 logical arena to 960x540 canvas)
          const arena = arenaRef.current;
          const bank = spriteBankRef.current;
          const sx = w / 360;
          const sy = h / 240;
          ctx.save();
          ctx.scale(sx, sy);
          ctx.imageSmoothingEnabled = false;

          if (arena.aiPath.length >= 2) {
            ctx.strokeStyle = pal[8];
            ctx.setLineDash([4, 4]);
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(arena.aiPath[0].x, arena.aiPath[0].y);
            ctx.lineTo(arena.aiPath[1].x, arena.aiPath[1].y);
            ctx.stroke();
            ctx.setLineDash([]);
            drawCalls++;
          }

          for (const item of arena.items) {
            if (item.collected) continue;
            ctx.fillStyle = item.kind === 'potion' ? '#34d399' : '#fbbf24';
            ctx.beginPath();
            ctx.arc(item.x, item.y, 5, 0, Math.PI * 2);
            ctx.fill();
            drawCalls++;
          }

          const customArenaHero = liveAssetBridge.getLive2DImage('2d_hero');
          const customArenaHeroBinding = liveAssetBridge.getBinding('2d_hero');
          const customArenaHeroDirectionalSheet = customArenaHeroBinding?.directionalSpriteSheet ?? null;
          const customArenaHeroElapsedMs = getLiveBindingElapsedMs(customArenaHeroBinding?.assignedAt, now);
          const customArenaEnemy = liveAssetBridge.getLive2DImage('2d_enemy');
          const customArenaEnemyBinding = liveAssetBridge.getBinding('2d_enemy');
          const customArenaEnemyDirectionalSheet = customArenaEnemyBinding?.directionalSpriteSheet ?? null;
          const customArenaEnemyElapsedMs = getLiveBindingElapsedMs(customArenaEnemyBinding?.assignedAt, now);
          const customArenaCompanion = liveAssetBridge.getLive2DImage('2d_companion');
          const customArenaCompanionBinding = liveAssetBridge.getBinding('2d_companion');
          const customArenaCompanionDirectionalSheet = customArenaCompanionBinding?.directionalSpriteSheet ?? null;
          const customArenaCompanionElapsedMs = getLiveBindingElapsedMs(customArenaCompanionBinding?.assignedAt, now);

          const arenaAnimTick = Math.floor(now / (eco30Fps ? 200 : 125));
          for (let ei = 0; ei < arena.enemies.length; ei++) {
            const e = arena.enemies[ei];
            if (e.dead) continue;
            const sheet = e.isBoss ? bank?.boss : bank?.enemy;
            const sz = e.isBoss ? 30 : 22;
            if (customArenaEnemy && customArenaEnemyDirectionalSheet) {
              ctx.imageSmoothingEnabled = true;
              const moving = Math.hypot(e.vx, e.vy) > 8;
              const directionX = moving ? e.vx : arena.player.x - e.x;
              const directionY = moving ? e.vy : arena.player.y - e.y;
              const enemyAttackThreshold = e.isBoss ? 0.9 : 1.1;
              const enemyAnimKey = e.attackCd > enemyAttackThreshold
                ? 'attack'
                : moving
                  ? 'walk'
                  : 'idle';
              const source = liveAssetBridge.resolveSlotDirectionalFrame(
                '2d_enemy',
                directionX,
                directionY,
                arena.player.x < e.x ? -1 : 1,
                customArenaEnemyElapsedMs,
                enemyAnimKey,
              );
              if (source) {
                ctx.drawImage(
                  customArenaEnemy,
                  source.x, source.y, source.width, source.height,
                  e.x - sz / 2, e.y - sz / 2, sz, sz,
                );
              } else {
                ctx.drawImage(customArenaEnemy, e.x - sz / 2, e.y - sz / 2, sz, sz);
              }
              if (e.hurtFlash > 0 && eco30Fps) {
                ctx.globalAlpha = 0.45;
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(e.x - sz / 2, e.y - sz / 2, sz, sz);
                ctx.globalAlpha = 1;
              }
            } else if (customArenaEnemy) {
              ctx.imageSmoothingEnabled = customArenaEnemy.naturalWidth > 64;
              ctx.drawImage(customArenaEnemy, e.x - sz / 2, e.y - sz / 2, sz, sz);
            } else if (sheet) {
              ctx.imageSmoothingEnabled = false;
              const fi = (arenaAnimTick + ei) % sheet.frameCount;
              ctx.drawImage(
                sheet.canvas,
                fi * sheet.frameWidth,
                0,
                sheet.frameWidth,
                sheet.frameHeight,
                e.x - sz / 2,
                e.y - sz / 2,
                sz,
                sz
              );
            } else {
              ctx.fillStyle = e.hurtFlash > 0 ? '#ffffff' : e.isBoss ? '#f43f5e' : '#fb923c';
              ctx.beginPath();
              ctx.arc(e.x, e.y, e.isBoss ? 14 : 9, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(e.x - 12, e.y - sz * 0.65, 24, 3);
            ctx.fillStyle = '#ef4444';
            ctx.fillRect(e.x - 12, e.y - sz * 0.65, 24 * (e.hp / e.maxHp), 3);
            drawCalls += 2;
          }

          if (arena.mode === 'coplay') {
            if (customArenaCompanion && customArenaCompanionDirectionalSheet) {
              ctx.imageSmoothingEnabled = true;
              const moving = Math.hypot(arena.companion.vx, arena.companion.vy) > 8;
              const directionX = moving ? arena.companion.vx : arena.player.x - arena.companion.x;
              const directionY = moving ? arena.companion.vy : arena.player.y - arena.companion.y;
              const source = liveAssetBridge.resolveSlotDirectionalFrame(
                '2d_companion',
                directionX,
                directionY,
                arena.player.facing,
                customArenaCompanionElapsedMs,
                moving ? 'walk' : 'idle',
              );
              if (source) {
                ctx.drawImage(
                  customArenaCompanion,
                  source.x, source.y, source.width, source.height,
                  arena.companion.x - 10, arena.companion.y - 10, 20, 20,
                );
              } else {
                ctx.drawImage(customArenaCompanion, arena.companion.x - 10, arena.companion.y - 10, 20, 20);
              }
            } else if (customArenaCompanion) {
              ctx.imageSmoothingEnabled = customArenaCompanion.naturalWidth > 64;
              ctx.drawImage(customArenaCompanion, arena.companion.x - 10, arena.companion.y - 10, 20, 20);
            } else if (bank?.companion) {
              ctx.imageSmoothingEnabled = false;
              const cf = arenaAnimTick % bank.companion.frameCount;
              ctx.drawImage(
                bank.companion.canvas,
                cf * bank.companion.frameWidth,
                0,
                bank.companion.frameWidth,
                bank.companion.frameHeight,
                arena.companion.x - 10,
                arena.companion.y - 10,
                20,
                20
              );
            } else {
              ctx.fillStyle = '#22d3ee';
              ctx.beginPath();
              ctx.arc(arena.companion.x, arena.companion.y, 8, 0, Math.PI * 2);
              ctx.fill();
            }
            drawCalls++;
          }

          if (customArenaHero && customArenaHeroDirectionalSheet) {
            ctx.imageSmoothingEnabled = true;
            const moving = Math.hypot(arena.player.vx, arena.player.vy) > 8;
            const heroAnimKey = arena.player.attackCd > 0.14
              ? 'attack'
              : arena.player.dashCd > 0.55
                ? 'jump'
                : moving
                  ? 'walk'
                  : 'idle';
            const source = liveAssetBridge.resolveSlotDirectionalFrame(
              '2d_hero',
              moving ? arena.player.vx : arena.player.facing,
              moving ? arena.player.vy : 0,
              arena.player.facing,
              customArenaHeroElapsedMs,
              heroAnimKey,
            );
            if (source) {
              ctx.drawImage(
                customArenaHero,
                source.x, source.y, source.width, source.height,
                arena.player.x - 12, arena.player.y - 12, 24, 24,
              );
            } else {
              ctx.drawImage(customArenaHero, arena.player.x - 12, arena.player.y - 12, 24, 24);
            }
          } else if (customArenaHero) {
            ctx.imageSmoothingEnabled = customArenaHero.naturalWidth > 64;
            ctx.drawImage(customArenaHero, arena.player.x - 12, arena.player.y - 12, 24, 24);
          } else if (bank?.heroWalk) {
            ctx.imageSmoothingEnabled = false;
            const hf = arenaAnimTick % bank.heroWalk.frameCount;
            ctx.drawImage(
              bank.heroWalk.canvas,
              hf * bank.heroWalk.frameWidth,
              0,
              bank.heroWalk.frameWidth,
              bank.heroWalk.frameHeight,
              arena.player.x - 12,
              arena.player.y - 12,
              24,
              24
            );
          } else {
            ctx.fillStyle = '#f59e0b';
            ctx.beginPath();
            ctx.arc(arena.player.x, arena.player.y, 10, 0, Math.PI * 2);
            ctx.fill();
          }
          drawCalls++;
          ctx.restore();
        }
      }

      const workMs = performance.now() - workStart;
      if (shouldDraw) {
        pushFramePerfSample(perfBuffersRef.current, rawDtMs, workMs);
        const avgFrameMs = pacingProbe.averageMs();
        const obsFps = avgFrameMs > 0 ? 1000 / avgFrameMs : undefined;
        const scaleState = resolutionScalerRef.current?.recordFrame(workMs, obsFps, maxScaleCap);
        if (scaleState) {
          appliedScale = scaleState.renderScale;
        }
      }

      hudTimer += rawDtMs;
      if (hudTimer >= 120 || sched.mode !== powerMode) {
        hudTimer = 0;
        setPowerMode(sched.mode);
        const avgMs = pacingProbe.averageMs();
        const fpsVal = avgMs > 0 ? Math.min(sched.targetFps, Math.max(1, Math.round(1000 / avgMs))) : sched.targetFps;
        setHud((prev) => {
          const w = worldRef.current;
          const a = arenaRef.current;
          const nextStatus =
            playMode === 'story'
              ? w.status
              : a.status === 'victory'
                ? 'victory'
                : a.status === 'gameover'
                  ? 'gameover'
                  : w.status;
          return {
            ...prev,
            status: nextStatus,
            hp: Math.round(playMode === 'story' ? w.player.hp : a.player.hp),
            maxHp: playMode === 'story' ? w.player.maxHp : a.player.maxHp,
            score: playMode === 'story' ? w.score : a.score,
            level: playMode === 'story' ? w.level : 1,
            shardsCollected: playMode === 'story' ? w.shardsCollected : a.items.filter((i) => i.collected).length,
            shardsTarget: playMode === 'story' ? w.shardsTarget : a.items.length,
            gateOpen: playMode === 'story' ? w.gateOpen : false,
            fps: fpsVal,
            drawCalls,
            renderScale: appliedScale > 0 ? appliedScale : 0.85,
            aiThink: playMode === 'story' ? '' : a.aiThinkText,
            banner: playMode === 'story' ? w.lastEventText : a.logText,
          };
        });
      }

      if (sched.useTimeout) {
        loopMode = 'timeout';
        loopHandle = window.setTimeout(() => tick(), sched.delayMs);
      } else {
        loopMode = 'raf';
        loopHandle = requestAnimationFrame(tick);
      }
    };

    const wakeLoop = () => {
      if (disposed) return;
      if (loopMode === 'paused') {
        lastTs = performance.now();
        loopMode = 'raf';
        loopHandle = requestAnimationFrame(tick);
      } else if (loopMode === 'timeout') {
        clearTimeout(loopHandle);
        lastTs = performance.now();
        loopMode = 'raf';
        loopHandle = requestAnimationFrame(tick);
      }
    };
    const unsubWake = powerGovRef.current.onWake(wakeLoop);

    loopMode = 'raf';
    loopHandle = requestAnimationFrame(tick);
    return () => {
      disposed = true;
      unsubWake();
      if (loopMode === 'raf') cancelAnimationFrame(loopHandle);
      else if (loopMode === 'timeout') clearTimeout(loopHandle);
    };
  }, [eco30Fps, playMode, worldRef]);

  const setTouchPad = (dx: number, dy: number) => {
    powerGovRef.current.recordInteraction(performance.now());
    touchDirRef.current = { x: dx, y: dy };
  };

  if (playMode === 'arena3d') {
    return (
      <Suspense fallback={<div className="w-full h-full flex items-center justify-center bg-[#080c14] text-slate-300 text-sm">Loading 3D Arena...</div>}>
        <Bowo3DViewport
          styleId={styleId}
          gameTitle={gameTitle}
          eco30Fps={eco30Fps}
          onToggleEco30Fps={onToggleEco30Fps}
          onSwitchTo2D={() => {
            worldRef.current.status = 'title';
            setPlayMode('story');
          }}
          autoStart={autoStart}
        />
      </Suspense>
    );
  }

  return (
    <div
      className="relative w-full h-full flex items-center justify-center bg-[#080c14] overflow-hidden select-none"
      onPointerDown={() => powerGovRef.current.recordInteraction(performance.now())}
    >
      {/* Main Responsive 16:9 Canvas Playfield managed by canonical ResolutionScaler */}
      <ResolutionScaler
        ref={resolutionScalerRef}
        canvasRef={canvasRef}
        logicalWidth={WORLD_WIDTH}
        logicalHeight={WORLD_HEIGHT}
        targetFps={eco30Fps ? 30 : 60}
        minScale={0.58}
        maxScale={1.0}
        initialScale={eco30Fps ? 0.85 : 1.0}
        maxDpr={1.5}
        batterySaver={powerGovRef.current}
        ariaLabel={`${gameTitle} interactive viewport`}
        className="w-full h-full max-w-[1440px] max-h-full flex items-center justify-center"
        canvasClassName="w-full h-full object-contain bg-[#0b1020] shadow-2xl"
      />

      {/* Unified Top HUD + Optional AI Coach Bar in one flow container (Zero overlap on 360px-1440px) */}
      {hud.status !== 'title' && (
        <div className="pointer-events-none absolute top-2 inset-x-2 sm:top-3 sm:inset-x-3 flex flex-col gap-1.5 z-10">
          <div className="flex items-start justify-between gap-1.5 sm:gap-2">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
              <div
                className="pointer-events-auto bg-[#0f1623]/94 border border-slate-700/60 rounded-xl px-2 py-1 sm:px-3 sm:py-1.5 flex items-center gap-1.5 sm:gap-3 shadow-lg"
                style={
                  hudAccent
                    ? { borderColor: hudAccent }
                    : undefined
                }
              >
                <div className="flex flex-col min-w-[54px] sm:min-w-[96px]">
                  <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-semibold text-slate-300 gap-1">
                    <span>HP</span>
                    <span className="tabular-nums text-emerald-400">
                      {hud.hp}/{hud.maxHp}
                    </span>
                  </div>
                  <div className="w-14 sm:w-24 h-1.5 rounded-full bg-slate-800 overflow-hidden mt-1">
                    <div
                      className="h-full bg-emerald-400 transition-all"
                      style={{ width: `${Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100))}%` }}
                    />
                  </div>
                </div>
                <div className="h-6 w-px bg-slate-700/70" />
                <div className="text-[10px] sm:text-xs">
                  <div className="text-[9px] sm:text-[10px] uppercase tracking-wider text-slate-400">
                    {playMode === 'story' ? `Ch.${hud.level}/3` : `AI ${playMode.toUpperCase()}`}
                  </div>
                  <div className="font-mono font-bold text-amber-300 tabular-nums whitespace-nowrap">
                    {hud.shardsCollected}/{hud.shardsTarget} · {hud.score}p
                  </div>
                </div>
              </div>
              {hud.gateOpen && (
                <div className="bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 rounded-lg px-2 py-1 text-[11px] font-semibold">
                  Gate Open →
                </div>
              )}
            </div>

            <div className="pointer-events-auto flex items-center gap-1 sm:gap-2 ml-auto shrink-0">
              <button
                type="button"
                onClick={() => setPlayMode('arena3d')}
                aria-label="Switch to 3D Arena"
                className="min-w-[44px] min-h-[44px] px-2 sm:px-3 rounded-xl bg-[#0f1623]/92 border border-cyan-500/40 text-xs font-semibold text-cyan-300 hover:border-cyan-400 transition whitespace-nowrap"
              >
                <span className="sm:hidden">3D</span>
                <span className="hidden sm:inline">3D Arena</span>
              </button>
              <button
                type="button"
                onClick={onToggleEco30Fps}
                className="min-w-[44px] min-h-[44px] px-2 sm:px-3 rounded-xl bg-[#0f1623]/92 border border-slate-700/60 text-[11px] sm:text-xs font-mono text-slate-200 hover:border-amber-400/60 transition whitespace-nowrap"
                title="Toggle Itel A70 30 FPS Eco Cap + Idle Power Governor"
              >
                {hud.fps}
                <span className="sm:hidden">Hz</span>
                <span className="hidden sm:inline"> FPS · {Math.round(hud.renderScale * 100)}%</span>
                {powerMode !== 'active' ? <span className="hidden sm:inline"> (Eco)</span> : null}
              </button>
              <button
                type="button"
                onClick={() => setShowPerfGraph((prev) => !prev)}
                aria-pressed={showPerfGraph}
                aria-label="Toggle FPS and frame-time graph"
                title="Toggle real-time FPS & frame-time graph"
                className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border transition ${
                  showPerfGraph
                    ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-300'
                    : 'bg-[#0f1623]/88 border-slate-700/60 text-slate-200 hover:border-emerald-400/60'
                }`}
              >
                <Activity className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'Unmute Audio' : 'Mute Audio'}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#0f1623]/88 border border-slate-700/60 text-slate-100 hover:border-amber-400/60 transition"
              >
                {isMuted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-amber-300" />}
              </button>
              <button
                type="button"
                onClick={togglePause}
                aria-label={hud.status === 'paused' ? 'Resume Game' : 'Pause Game'}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#0f1623]/88 border border-slate-700/60 text-slate-100 hover:border-amber-400/60 transition"
              >
                {hud.status === 'paused' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {showPerfGraph && (
            <FramePerfOverlay
              buffersRef={perfBuffersRef}
              targetFps={eco30Fps ? 30 : 60}
              renderScale={hud.renderScale}
            />
          )}

          {/* AI Companion / Coach Bar flowing cleanly under top row */}
          {hud.status === 'playing' && playMode !== 'story' && (
            <div className="pointer-events-auto md:max-w-md bg-[#0f1623]/90 border border-cyan-500/35 rounded-xl px-2.5 py-1.5 text-xs flex flex-col gap-1">
              <div className="text-cyan-300 font-medium truncate">{hud.aiThink || hud.banner}</div>
              <div className="flex flex-wrap gap-1">
                {playMode === 'solo' &&
                  (['Seimbang', 'Agresif', 'Bertahan', 'Farming'] as ArenaCoachDirective[]).map((dir) => (
                    <button
                      key={dir}
                      type="button"
                      onClick={() => setCoachDirective(dir)}
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                        coachDirective === dir
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                          : 'bg-slate-900/60 border-slate-700 text-slate-300'
                      }`}
                    >
                      {dir}
                    </button>
                  ))}
                {playMode === 'coplay' &&
                  (['Ikut', 'Serang', 'Bertahan', 'Heal', 'Ambil Item'] as ArenaCompanionOrder[]).map((ord) => (
                    <button
                      key={ord}
                      type="button"
                      onClick={() => setCompanionOrder(ord)}
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                        companionOrder === ord
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-slate-900/60 border-slate-700 text-slate-300'
                      }`}
                    >
                      {ord}
                    </button>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bottom Subtle Event Toast + Mobile Touch Controls */}
      {hud.status === 'playing' && (
        <>
          <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 hidden md:block max-w-[calc(100vw-460px)] truncate whitespace-nowrap bg-[#0f1623]/80 border border-slate-700/50 rounded-lg px-3 py-1 text-xs text-slate-300">
            {hud.banner} · <span className="text-slate-400">WASD Move · Space Jump · J Attack · K Dash · L Heal</span>
          </div>

          {/* Mobile/Touch D-Pad (bottom-left) */}
          <div data-testid="touch-movement-controls" aria-hidden={!touchControlsVisible} className="absolute bottom-2.5 left-2.5 sm:bottom-3 sm:left-3 grid grid-cols-3 gap-1 w-[140px] z-10 md:opacity-75 hover:opacity-100 transition" style={{ display: touchControlsVisible ? 'grid' : 'none' }}>
            <div />
            <button
              type="button"
              aria-label="Move Up"
              onPointerDown={() => setTouchPad(0, -1)}
              onPointerUp={() => setTouchPad(0, 0)}
              onPointerLeave={() => setTouchPad(0, 0)}
              onPointerCancel={() => setTouchPad(0, 0)}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-[#0f1623]/85 border border-slate-700 text-slate-200 text-xs font-bold active:bg-amber-500/30"
            >
              ▲
            </button>
            <div />
            <button
              type="button"
              aria-label="Move Left"
              onPointerDown={() => setTouchPad(-1, 0)}
              onPointerUp={() => setTouchPad(0, 0)}
              onPointerLeave={() => setTouchPad(0, 0)}
              onPointerCancel={() => setTouchPad(0, 0)}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-[#0f1623]/85 border border-slate-700 text-slate-200 text-xs font-bold active:bg-amber-500/30"
            >
              ◀
            </button>
            <button
              type="button"
              aria-label="Move Down"
              onPointerDown={() => setTouchPad(0, 1)}
              onPointerUp={() => setTouchPad(0, 0)}
              onPointerLeave={() => setTouchPad(0, 0)}
              onPointerCancel={() => setTouchPad(0, 0)}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-[#0f1623]/85 border border-slate-700 text-slate-200 text-xs font-bold active:bg-amber-500/30"
            >
              ▼
            </button>
            <button
              type="button"
              aria-label="Move Right"
              onPointerDown={() => setTouchPad(1, 0)}
              onPointerUp={() => setTouchPad(0, 0)}
              onPointerLeave={() => setTouchPad(0, 0)}
              onPointerCancel={() => setTouchPad(0, 0)}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-[#0f1623]/85 border border-slate-700 text-slate-200 text-xs font-bold active:bg-amber-500/30"
            >
              ▶
            </button>
          </div>

          {/* Mobile/Touch Action Cluster (bottom-right) */}
          <div data-testid="touch-action-controls" aria-hidden={!touchControlsVisible} className="absolute bottom-2.5 right-2.5 sm:bottom-3 sm:right-3 flex items-center gap-1.5 sm:gap-2 z-10" style={{ display: touchControlsVisible ? 'flex' : 'none' }}>
            <button
              type="button"
              aria-label="Heal"
              onClick={() => {
                audioRef.current?.unlock();
                pendingActionRef.current.heal = true;
              }}
              className="min-w-[44px] min-h-[44px] sm:min-w-[48px] sm:min-h-[48px] flex flex-col items-center justify-center rounded-2xl bg-emerald-950/85 border border-emerald-500/50 text-emerald-200 text-[10px] sm:text-[11px] font-bold active:scale-95"
            >
              <Shield className="w-4 h-4" />
              <span>Heal</span>
            </button>
            <button
              type="button"
              aria-label="Jump"
              onClick={() => {
                audioRef.current?.unlock();
                pendingActionRef.current.jump = true;
              }}
              className="min-w-[44px] min-h-[44px] sm:min-w-[48px] sm:min-h-[48px] flex flex-col items-center justify-center rounded-2xl bg-indigo-950/85 border border-indigo-400/50 text-indigo-200 text-[10px] sm:text-[11px] font-bold active:scale-95"
            >
              <span className="text-xs leading-none font-extrabold">▲</span>
              <span>Jump</span>
            </button>
            <button
              type="button"
              aria-label="Dash"
              onClick={() => {
                audioRef.current?.unlock();
                pendingActionRef.current.dash = true;
              }}
              className="min-w-[44px] min-h-[44px] sm:min-w-[48px] sm:min-h-[48px] flex flex-col items-center justify-center rounded-2xl bg-cyan-950/85 border border-cyan-500/50 text-cyan-200 text-[10px] sm:text-[11px] font-bold active:scale-95"
            >
              <Wind className="w-4 h-4" />
              <span>Dash</span>
            </button>
            <button
              type="button"
              aria-label="Attack"
              onClick={() => {
                audioRef.current?.unlock();
                pendingActionRef.current.attack = true;
              }}
              className="min-w-[54px] min-h-[54px] sm:min-w-[58px] sm:min-h-[58px] flex flex-col items-center justify-center rounded-2xl bg-amber-500 text-slate-950 text-xs font-extrabold shadow-lg shadow-amber-500/30 active:scale-95"
            >
              <Swords className="w-5 h-5" />
              <span>Attack</span>
            </button>
          </div>
        </>
      )}

      {/* Title Screen Overlay (scrollable on short 720x360 mobile landscape) */}
      {hud.status === 'title' && (
        <div className="absolute inset-0 z-20 overflow-y-auto flex items-center justify-center bg-[#080c14]/88 p-3 sm:p-4">
          <div className="w-full max-w-md my-auto rounded-2xl bg-[#0f1623] border border-slate-700/70 p-4 sm:p-6 shadow-2xl text-center">
            <div className="mx-auto mb-2 sm:mb-3 w-12 h-12 sm:w-16 sm:h-16 rounded-2xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center">
              <svg viewBox="0 0 64 64" className="w-9 h-9 sm:w-11 sm:h-11" aria-hidden="true">
                <defs>
                  <linearGradient id="lanternGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#fde68a" />
                    <stop offset="100%" stopColor="#f59e0b" />
                  </linearGradient>
                </defs>
                <path d="M32 6 L40 16 H24 Z" fill="#94a3b8" />
                <rect x="20" y="16" width="24" height="30" rx="6" fill="url(#lanternGrad)" />
                <circle cx="32" cy="31" r="7" fill="#fffbeb" />
                <path d="M22 48 H42 L38 56 H26 Z" fill="#475569" />
              </svg>
            </div>
            <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight text-white">
              {gameTitle}
            </h1>

            {/* Play Mode Selector */}
            <div className="mt-3 sm:mt-4 grid grid-cols-2 gap-1.5 sm:gap-2 text-left">
              {(
                [
                  { id: 'story', title: 'Story 3-Chapter', sub: 'Playable 2D Action-RPG' },
                  { id: 'arena3d', title: '3D Sanctum Arena', sub: 'Playable Three.js WebGL' },
                  { id: 'coplay', title: 'AI Co-Play', sub: 'Fight beside Qolbu AI' },
                  { id: 'vs', title: 'VS Adaptive Boss', sub: 'Boss learns your moves' },
                  { id: 'solo', title: 'Watch AI Solo', sub: 'Coach Utility AI' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPlayMode(m.id)}
                  className={`min-h-[44px] sm:min-h-[48px] rounded-xl p-2 sm:p-2.5 border transition text-left ${
                    m.id === 'solo' ? 'col-span-2' : ''
                  } ${
                    playMode === m.id
                      ? 'bg-amber-500/15 border-amber-400 text-amber-100'
                      : 'bg-slate-900/70 border-slate-700/70 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <div className="text-xs font-bold">{m.title}</div>
                  <div className="text-[11px] text-slate-400">{m.sub}</div>
                </button>
              ))}
            </div>

            <button
              type="button"
              data-start="true"
              onClick={() => startSession(playMode)}
              className="mt-3.5 sm:mt-5 w-full min-h-[46px] sm:min-h-[48px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm tracking-wide flex items-center justify-center gap-2 shadow-lg shadow-amber-500/25 transition cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>Start Adventure</span>
            </button>
          </div>
        </div>
      )}

      {/* Pause / Victory / Game Over Modal */}
      {(hud.status === 'paused' || hud.status === 'victory' || hud.status === 'gameover') && (
        <div className="absolute inset-0 z-20 overflow-y-auto flex items-center justify-center bg-[#080c14]/82 p-4">
          <div className="w-full max-w-sm my-auto rounded-2xl bg-[#0f1623] border border-slate-700 p-5 sm:p-6 text-center shadow-2xl">
            <h2 className="text-xl font-extrabold text-white">
              {hud.status === 'paused'
                ? 'Game Paused'
                : hud.status === 'victory'
                  ? 'Sanctum Restored!'
                  : 'Lantern Extinguished'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-300">
              Score: <span className="font-mono font-bold text-amber-300">{hud.score}</span> · Chapter {hud.level}
            </p>
            <div className="mt-5 flex flex-col gap-2">
              {hud.status === 'paused' && (
                <button
                  type="button"
                  onClick={togglePause}
                  className="min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm"
                >
                  Resume
                </button>
              )}
              <button
                type="button"
                onClick={() => startSession(playMode)}
                className="min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-semibold text-sm flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Play Again</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  worldRef.current.status = 'title';
                  syncSnapshot();
                }}
                className="min-h-[44px] rounded-xl bg-transparent hover:bg-slate-800/70 text-slate-400 text-xs font-medium"
              >
                Back to Title Screen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
