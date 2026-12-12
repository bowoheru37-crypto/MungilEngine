import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Pause, Play, RotateCcw, Shield, Sparkles, Swords, Volume2, VolumeX, Wind } from 'lucide-react';
import { getStyleSpec } from '../engine/artStyles';
import { createMungilAudioBus, type MungilAudioBus } from '../engine/audio';
import { mungilDiagnostics } from '../engine/diagnostics/logStorage';
import {
  disposeThreeTree,
  loadStandardizedGlbFromBytes,
  loadTextureFromImageBytes,
  type StandardizedGlbModel,
} from '../engine/glbRuntime';
import { attachLiveAudioSlots, liveAssetBridge } from '../engine/liveAssetBridge';
import {
  applyAnimatedWaterShader,
  applyFoliageWindShader,
  applyPhotorealisticTerrainShader,
  createAtmosphericSkyDome,
  createDriftingCloudDeck,
  createNatureShaderUniforms,
} from '../engine/natureShaders';
import { BatterySaverUtility, DynamicResolutionScaler, type PowerModeState, type PowerScheduleDecision } from '../engine/powerScaler';
import {
  computeGroundAwareCameraPosition,
  createGroundNaturePbrTextureSet,
  type CameraTerrainGuardOutput,
} from '../engine/proceduralPbrTextures';
import { FixedStepClock } from '../engine/runtime/core';
import { readStandardGamepadInput } from '../engine/runtime/deviceInput';
import { createMovementAttackHitbox, movementHitboxIntersectsEnemy } from '../engine/gameplayMovementBridge';
import { createArenaEnemyRoster, createEnemyAiAgent, damageEnemyAi, stepEnemyAi, type EnemyAiAgent, type EnemyAiArenaRole } from '../engine/enemyAiSystem';
import { computeCrowdSteering3D, type CrowdAgentSnapshot3D } from '../engine/runtime/crowdAvoidance3d';
import { MovementModule } from '../engine/modules';
import type { EntityRuntimeController, UniversalStateName } from '../engine/modules/movement';
import {
  ConfigurableParticleEmitter,
  createParticlePresetConfig,
  createThreeParticleRig,
} from '../engine/vfxParticles';
import type { ArtStyleId } from '../engine/types';

export interface Bowo3DViewportProps {
  styleId: ArtStyleId;
  gameTitle: string;
  eco30Fps: boolean;
  onToggleEco30Fps: () => void;
  onSwitchTo2D: () => void;
  autoStart?: boolean;
}

type SimStatus = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';

interface Enemy3D {
  id: number;
  kind: EnemyAiArenaRole;
  group: THREE.Group;
  hp: number;
  maxHp: number;
  x: number;
  z: number;
  radius: number;
  hitFlash: number;
  ai: EnemyAiAgent;
  controller: EntityRuntimeController;
}

interface Shard3D {
  id: number;
  group: THREE.Group;
  x: number;
  z: number;
  collected: boolean;
}

const ARENA_RADIUS = 16;
const SANCTUM_ISLAND_RADIUS = 40;
const _tmpCamPos = new THREE.Vector3();
const _tmpLook = new THREE.Vector3();
const _camGuard: CameraTerrainGuardOutput = { x: 0, y: 0, z: 0, pulledIn: false };
const _bowoDummy = new THREE.Object3D();
const _bowoColor = new THREE.Color();

function sanctumIslandHeightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  if (r <= ARENA_RADIUS + 2.4) return -0.08;
  const coastAng = Math.atan2(z, x);
  const coastR = SANCTUM_ISLAND_RADIUS + Math.sin(coastAng * 3) * 3.8 + Math.cos(coastAng * 5) * 1.9;
  const outBlend = Math.min(1, Math.max(0, (r - (ARENA_RADIUS + 2.4)) / 6.5));
  const seaDrop = Math.min(1, Math.max(0, (r - (coastR - 7.0)) / 9.5));
  const ridge =
    1.15 +
    Math.sin(x * 0.14 + 0.5) * Math.cos(z * 0.14 - 0.3) * 1.45 +
    Math.sin(coastAng * 2.0 + 1.1) * 0.9;
  const elevated = -0.08 + outBlend * (ridge + 0.08);
  return elevated * (1 - seaDrop) - 1.5 * seaDrop;
}

const isMovementAttackState = (state: UniversalStateName): boolean =>
  state.startsWith('attack_') || state.startsWith('skill_') || state === 'aim_shoot';

function createStoneFloorTexture(primary: string, accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = primary;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 2;
    for (let x = 0; x <= 256; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
    for (let y = 0; y <= 256; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.14;
    for (let i = 0; i < 40; i++) {
      const rx = ((i * 59) % 240) + 8;
      const ry = ((i * 97) % 240) + 8;
      ctx.fillStyle = i % 2 === 0 ? accent : '#ffffff';
      ctx.fillRect(rx, ry, 4, 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.52)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildHeroGroup(
  bodyColor: string,
  accentColor: string,
  shadowTex: THREE.CanvasTexture
): {
  group: THREE.Group;
  proceduralRoot: THREE.Group;
  customMount: THREE.Group;
  bladeGroup: THREE.Group;
  lanternMat: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();

  // Ground contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 1.7),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  group.add(shadow);

  const proceduralRoot = new THREE.Group();
  group.add(proceduralRoot);

  const customMount = new THREE.Group();
  group.add(customMount);

  const clothMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.65, metalness: 0.15 });
  const armorMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.35, metalness: 0.65 });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#fde68a', roughness: 0.55, metalness: 0.05 });
  const lanternMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 1.4,
    roughness: 0.25,
    metalness: 0.2,
  });

  // Legs / cloak base grounded cleanly at y = 0
  const cloak = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.48, 0.9, 10), clothMat);
  cloak.position.y = 0.45;
  proceduralRoot.add(cloak);

  // Chest cuirass + shoulder pauldrons
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.68, 0.48), armorMat);
  torso.position.y = 1.15;
  proceduralRoot.add(torso);

  const pauldronL = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), armorMat);
  pauldronL.position.set(-0.48, 1.38, 0);
  proceduralRoot.add(pauldronL);

  const pauldronR = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), armorMat);
  pauldronR.position.set(0.48, 1.38, 0);
  proceduralRoot.add(pauldronR);

  // Head + hood visor
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 10), skinMat);
  head.position.y = 1.75;
  proceduralRoot.add(head);

  const crest = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.36, 6), clothMat);
  crest.position.set(0, 2.02, -0.05);
  crest.rotation.x = -0.25;
  proceduralRoot.add(crest);

  // Lantern core on left hip + Radiant Blade on right hand
  const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), lanternMat);
  lantern.position.set(-0.5, 0.95, 0.26);
  proceduralRoot.add(lantern);

  const bladeGroup = new THREE.Group();
  bladeGroup.position.set(0.55, 1.12, 0.12);
  const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.3, 6), armorMat);
  hilt.rotation.x = Math.PI / 2;
  bladeGroup.add(hilt);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 1.25), lanternMat);
  blade.position.z = 0.68;
  bladeGroup.add(blade);
  proceduralRoot.add(bladeGroup);

  return { group, proceduralRoot, customMount, bladeGroup, lanternMat };
}

function buildEnemyGroup(kind: EnemyAiArenaRole, shadowTex: THREE.CanvasTexture): THREE.Group {
  const group = new THREE.Group();
  const radius = kind === 'keeper' ? 1.35 : kind === 'charger' ? 0.9 : kind === 'guard' ? 0.82 : 0.72;
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2.2, radius * 2.2),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  group.add(shadow);

  if (kind === 'keeper') {
    const stone = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.75, metalness: 0.25 });
    const rune = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#ef4444',
      emissiveIntensity: 1.5,
      roughness: 0.3,
    });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.08, 1.4, 8), stone);
    base.position.y = 0.7;
    group.add(base);
    const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 0), stone);
    crown.position.y = 1.9;
    group.add(crown);
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.2, 0.22), rune);
    eye.position.set(0, 1.9, 0.52);
    group.add(eye);
    const orbit = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.06, 6, 18), rune);
    orbit.rotation.x = Math.PI / 2;
    orbit.position.y = 1.25;
    group.add(orbit);
  } else if (kind === 'charger') {
    const hull = new THREE.MeshStandardMaterial({ color: '#ea580c', roughness: 0.45, metalness: 0.45 });
    const core = new THREE.MeshStandardMaterial({ color: '#fef08a', emissive: '#f59e0b', emissiveIntensity: 1.2 });
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.65, 1.45, 6), hull);
    body.position.y = 0.75;
    group.add(body);
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), core);
    visor.position.set(0, 1.05, 0.4);
    group.add(visor);
  } else if (kind === 'guard') {
    const armor = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.62, metalness: 0.48 });
    const trim = new THREE.MeshStandardMaterial({ color: '#fbbf24', roughness: 0.38, metalness: 0.58 });
    const cloth = new THREE.MeshStandardMaterial({ color: '#1e3a8a', roughness: 0.9 });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.62, 4, 8), armor);
    torso.position.y = 1.05;
    group.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.23, 10, 8), armor);
    head.position.y = 1.72;
    group.add(head);
    const helmet = new THREE.Mesh(new THREE.ConeGeometry(0.29, 0.34, 6), trim);
    helmet.position.y = 1.98;
    group.add(helmet);
    const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.58, 7), armor);
    leftArm.position.set(-0.43, 1.08, 0);
    leftArm.rotation.z = -0.22;
    group.add(leftArm);
    const rightArm = leftArm.clone();
    rightArm.position.x = 0.43;
    rightArm.rotation.z = 0.22;
    group.add(rightArm);
    const shield = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.62, 0.12), trim);
    shield.position.set(-0.62, 0.9, 0.28);
    group.add(shield);
    const tabard = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.48, 0.16), cloth);
    tabard.position.set(0, 0.68, 0.18);
    group.add(tabard);
  } else {
    const shell = new THREE.MeshStandardMaterial({ color: '#a855f7', roughness: 0.35, metalness: 0.4 });
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), shell);
    gem.position.y = 0.72;
    group.add(gem);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.05, 6, 16),
      new THREE.MeshStandardMaterial({ color: '#e879f9', emissive: '#c026d3', emissiveIntensity: 1.1 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.72;
    group.add(ring);
  }

  return group;
}

export const Bowo3DViewport: React.FC<Bowo3DViewportProps> = ({
  styleId,
  gameTitle,
  eco30Fps,
  onToggleEco30Fps,
  onSwitchTo2D,
  autoStart = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const touchDirRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const gamepadButtonsRef = useRef<readonly boolean[]>([]);
  const actionRef = useRef<{ attack: boolean; dash: boolean; heal: boolean }>({
    attack: false,
    dash: false,
    heal: false,
  });
  const powerGovRef = useRef(
    new BatterySaverUtility({
      profile: eco30Fps ? 'battery_saver' : 'auto',
      activeFps: eco30Fps ? 30 : 60,
      idleFps: 12,
      idleThresholdMs: 9000,
    })
  );
  const audioRef = useRef<MungilAudioBus | null>(null);
  const mutedRef = useRef(false);
  const movementEngineRef = useRef<InstanceType<typeof MovementModule.UniversalMovementEngine> | null>(null);
  if (!movementEngineRef.current) movementEngineRef.current = new MovementModule.UniversalMovementEngine();
  const movementControllerRef = useRef<EntityRuntimeController | null>(null);
  if (!movementControllerRef.current) {
    movementControllerRef.current = MovementModule.createEntityRuntimeController('player', 'action_rpg', {
      position: [0, 0, 6],
      yawRad: Math.PI,
    });
  }

  const simRef = useRef({
    status: (autoStart ? 'playing' : 'title') as SimStatus,
    hp: 100,
    maxHp: 100,
    score: 0,
    wave: 1,
    shardsCollected: 0,
    shardsTotal: 5,
    playerX: 0,
    playerZ: 6,
    playerYaw: Math.PI,
    attackTimer: 0,
    attackCooldown: 0,
    dashTimer: 0,
    dashCooldown: 0,
    healCooldown: 0,
    invulnTimer: 0,
    shakeTimer: 0,
    enemies: [] as Enemy3D[],
    shards: [] as Shard3D[],
    needsReset: true,
    banner: 'Kumpulkan 5 Light Shards & Kalahkan Stone Keeper!',
  });

  const [isMuted, setIsMuted] = useState(false);
  const [touchControlsVisible, setTouchControlsVisible] = useState(false);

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
  const [hud, setHud] = useState({
    status: (autoStart ? 'playing' : 'title') as SimStatus,
    hp: 100,
    maxHp: 100,
    score: 0,
    wave: 1,
    shardsCollected: 0,
    shardsTotal: 5,
    fps: 30,
    powerMode: 'active' as PowerModeState,
    renderScale: 0.85,
    banner: 'Arena 3D WebGL Ready',
  });

  const eco30FpsRef = useRef(eco30Fps);
  const styleIdRef = useRef(styleId);
  const applyStyleRef = useRef<(sId: ArtStyleId) => void>(() => undefined);
  const applyEcoRef = useRef<(eco: boolean) => void>(() => undefined);

  // Keep BatterySaverUtility profile & live 3D scaler synced with eco30Fps toggle (without remounting WebGL)
  useEffect(() => {
    eco30FpsRef.current = eco30Fps;
    powerGovRef.current.setProfile(eco30Fps ? 'battery_saver' : 'auto');
    powerGovRef.current.setActiveFps(eco30Fps ? 30 : 60);
    applyEcoRef.current(eco30Fps);
  }, [eco30Fps]);

  // Sync body state attribute cleanly
  useEffect(() => {
    document.body.dataset.state = hud.status === 'victory' ? 'gameover' : hud.status;
  }, [hud.status]);

  // Battery status monitor + Audio visibility suspend + StrictMode-safe live audio sync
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

    return () => {
      detachAudioSlots();
      detachBattery();
      document.removeEventListener('visibilitychange', onVis);
      bus.dispose();
      if (audioRef.current === bus) {
        audioRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    styleIdRef.current = styleId;
    audioRef.current?.setStyleTheme(styleId);
    applyStyleRef.current(styleId);
  }, [styleId]);

  const wakeAndTouch = () => {
    powerGovRef.current.recordInteraction(performance.now());
  };

  const start3DRun = () => {
    wakeAndTouch();
    const s = simRef.current;
    s.status = 'playing';
    s.hp = 100;
    s.maxHp = 100;
    s.score = 0;
    s.wave = 1;
    s.shardsCollected = 0;
    s.playerX = 0;
    s.playerZ = 6;
    s.invulnTimer = 0;
    s.attackTimer = 0;
    s.attackCooldown = 0;
    s.dashTimer = 0;
    s.dashCooldown = 0;
    s.healCooldown = 0;
    const controller = movementControllerRef.current;
    if (controller) {
      controller.currentState = 'idle';
      controller.stateElapsedSec = 0;
      controller.stateDurationSec = 1;
      controller.comboStep = 0;
      controller.position = [0, 0, 6];
      controller.velocity = [0, 0, 0];
      controller.yawRad = Math.PI;
      controller.grounded = true;
      controller.hp = 100;
      controller.maxHp = 100;
      controller.stamina = 100;
      controller.mana = 100;
    }
    s.needsReset = true;
    s.banner = 'WASD Move · Space/J Slash · K Dash · L Heal';
    audioRef.current?.unlock();
    audioRef.current?.setStyleTheme(styleId);
    audioRef.current?.setChapter(2);
    audioRef.current?.playUi();
    setHud((prev) => ({
      ...prev,
      status: 'playing',
      hp: 100,
      score: 0,
      wave: 1,
      shardsCollected: 0,
      banner: s.banner,
    }));
  };

  const togglePause = () => {
    wakeAndTouch();
    const s = simRef.current;
    if (s.status === 'playing') {
      s.status = 'paused';
      audioRef.current?.suspend();
    } else if (s.status === 'paused') {
      s.status = 'playing';
      audioRef.current?.resume();
    }
    setHud((prev) => ({ ...prev, status: s.status }));
  };

  // Keyboard bindings
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      wakeAndTouch();
      const key = e.key.toLowerCase();
      keysRef.current.add(key);

      if (simRef.current.status === 'title' && (key === 'enter' || key === ' ')) {
        e.preventDefault();
        start3DRun();
        return;
      }
      if (key === 'escape' || key === 'p') {
        if (simRef.current.status === 'playing' || simRef.current.status === 'paused') {
          e.preventDefault();
          togglePause();
        }
        return;
      }
      if (key === ' ' || key === 'j') {
        e.preventDefault();
        actionRef.current.attack = true;
      } else if (key === 'shift' || key === 'k') {
        actionRef.current.dash = true;
      } else if (key === 'e' || key === 'l') {
        actionRef.current.heal = true;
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
  }, []);

  // Single-mount Three.js scene + SwiftShader pace guard + Zero-GC fixed sim loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const glProbe = canvas.getContext('webgl2') || canvas.getContext('webgl');
    let isSoftwareGl = false;
    if (glProbe) {
      const dbg = glProbe.getExtension('WEBGL_debug_renderer_info');
      const unmasked = dbg ? String(glProbe.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
      isSoftwareGl = /SwiftShader|llvmpipe|Software/i.test(unmasked);
    }

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !isSoftwareGl,
      powerPreference: isSoftwareGl || eco30FpsRef.current ? 'low-power' : 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl && !eco30FpsRef.current;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment();
    const roomEnv = pmrem.fromScene(envScene, 0.04).texture;
    envScene.dispose();

    const scene = new THREE.Scene();
    scene.environment = roomEnv;
    scene.environmentIntensity = 0.45;

    const styleSpec = getStyleSpec(styleIdRef.current);
    const coastalHorizon = new THREE.Color('#a6d8f5').lerp(
      new THREE.Color(styleSpec.palette[0] || '#0f2744'),
      0.2
    );
    scene.background = coastalHorizon.clone();
    scene.fog = new THREE.FogExp2(coastalHorizon.getHex(), 0.0048);

    const camera = new THREE.PerspectiveCamera(54, 16 / 9, 0.1, 260);
    camera.position.set(0, 6.6, 14.0);

    // Three-point outdoor lighting (warm key + cool sky hemisphere + subtle rim)
    const hemi = new THREE.HemisphereLight('#cfe8ff', '#27402a', 0.66);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff2d4', 1.56);
    sun.position.set(18, 28, 14);
    sun.castShadow = !isSoftwareGl && !eco30FpsRef.current;
    sun.shadow.mapSize.width = 1024;
    sun.shadow.mapSize.height = 1024;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 75;
    sun.shadow.camera.left = -24;
    sun.shadow.camera.right = 24;
    sun.shadow.camera.top = 24;
    sun.shadow.camera.bottom = -24;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    scene.add(sun);

    const rim = new THREE.DirectionalLight('#38bdf8', 0.55);
    rim.position.set(-12, 10, -16);
    scene.add(rim);

    // Photorealistic nature atmosphere, island terrain & animated coastal water
    const natureUniforms = createNatureShaderUniforms(SANCTUM_ISLAND_RADIUS);
    const skyDome = createAtmosphericSkyDome(natureUniforms, {
      radius: 175,
      zenithColor: '#1a56ad',
      midSkyColor: '#56a4e8',
      horizonColor: `#${coastalHorizon.getHexString()}`,
    });
    scene.add(skyDome.mesh);
    const cloudDeck = createDriftingCloudDeck(4207, 14);
    scene.add(cloudDeck.instancedMesh);

    const terrainPbr = createGroundNaturePbrTextureSet(renderer, {
      size: 128,
      repeat: 12,
      anisotropy: 4,
      normalStrength: 1.8,
      seed: 184,
      respectTierCap: eco30Fps,
    });

    // Static arena container disposed cleanly on unmount
    const arenaGroup = new THREE.Group();
    scene.add(arenaGroup);

    // Zero-GC pooled 3D particle rig (1 draw call via THREE.Points) for enemy defeats & shard pickups
    const particleMaxCap = eco30FpsRef.current ? 72 : 120;
    const particleRig = createThreeParticleRig(particleMaxCap, 0.56);
    scene.add(particleRig.points);
    const burstEmitter = new ConfigurableParticleEmitter();
    const enemyBurstCfg = createParticlePresetConfig('sparks', {
      colorHex: '#fb923c',
      secondaryColorHex: '#fef08a',
      speed: 3.3,
      spreadRadius: 0.42,
      maxParticles: particleMaxCap,
    });
    const shardBurstCfg = createParticlePresetConfig('magic_aura', {
      colorHex: '#38bdf8',
      secondaryColorHex: '#fbbf24',
      speed: 2.35,
      spreadRadius: 0.48,
      maxParticles: particleMaxCap,
    });

    // Walkable carved sanctum stone plaza with procedural normal + roughness relief
    let floorTex = createStoneFloorTexture(styleSpec.palette[1] || '#141e33', styleSpec.palette[4] || '#f59e0b');
    floorTex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      normalMap: terrainPbr.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: terrainPbr.roughnessMap,
      roughness: 0.84,
      metalness: 0.08,
    });
    const plaza = new THREE.Mesh(new THREE.CylinderGeometry(ARENA_RADIUS + 2, ARENA_RADIUS + 3.5, 0.8, 36), floorMat);
    plaza.position.y = -0.4;
    plaza.receiveShadow = true;
    arenaGroup.add(plaza);

    // Crisp outer arena ring so bounds read cleanly on small mobile LCDs
    const arenaRingGeo = new THREE.RingGeometry(ARENA_RADIUS - 0.35, ARENA_RADIUS, 36);
    arenaRingGeo.rotateX(-Math.PI / 2);
    const arenaRingMat = new THREE.MeshBasicMaterial({
      color: styleSpec.palette[5] || '#fbbf24',
      transparent: true,
      opacity: 0.55,
    });
    const arenaRingMesh = new THREE.Mesh(arenaRingGeo, arenaRingMat);
    arenaRingMesh.position.y = 0.03;
    arenaGroup.add(arenaRingMesh);

    // Sculpted surrounding coastal nature island + biome terrain shader
    const islandGeo = new THREE.PlaneGeometry(132, 132, 44, 44);
    islandGeo.rotateX(-Math.PI / 2);
    const islPos = islandGeo.attributes.position as THREE.BufferAttribute;
    const islCols = new Float32Array(islPos.count * 3);
    const islTmpCol = new THREE.Color();
    for (let i = 0; i < islPos.count; i++) {
      const ix = islPos.getX(i);
      const iz = islPos.getZ(i);
      const iy = sanctumIslandHeightAt(ix, iz);
      islPos.setY(i, iy);
      if (iy < 0.25) islTmpCol.set('#dcc595');
      else if (iy > 1.75) islTmpCol.set('#64748b');
      else islTmpCol.set('#448f56');
      islCols[i * 3] = islTmpCol.r;
      islCols[i * 3 + 1] = islTmpCol.g;
      islCols[i * 3 + 2] = islTmpCol.b;
    }
    islandGeo.setAttribute('color', new THREE.BufferAttribute(islCols, 3));
    islandGeo.computeVertexNormals();
    islandGeo.computeBoundingSphere();

    const islandTerrainMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: terrainPbr.albedoMap,
      normalMap: terrainPbr.normalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: terrainPbr.roughnessMap,
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.02,
    });
    applyPhotorealisticTerrainShader(islandTerrainMat, natureUniforms, {
      cavityStrength: 0.26,
      mossStrength: 0.44,
    });
    const islandMesh = new THREE.Mesh(islandGeo, islandTerrainMat);
    islandMesh.receiveShadow = true;
    arenaGroup.add(islandMesh);

    // Animated surrounding coastal water plane (rotated at mesh level to match world-normal shader contract)
    const waterGeo = new THREE.CircleGeometry(148, 36);
    const waterMat = new THREE.MeshStandardMaterial({
      color: '#0284c7',
      roughness: 0.2,
      metalness: 0.16,
      transparent: true,
      opacity: 0.92,
    });
    applyAnimatedWaterShader(waterMat, natureUniforms);
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.y = -0.22;
    arenaGroup.add(waterMesh);

    // Instanced perimeter coastal pines & granite outcrops (2 draw calls total, wind-swayed)
    const pineTrunkGeo = new THREE.CylinderGeometry(0.18, 0.3, 2.0, 6);
    pineTrunkGeo.translate(0, 1.0, 0);
    const pineCrownGeo = new THREE.ConeGeometry(1.35, 3.2, 6);
    pineCrownGeo.translate(0, 3.1, 0);
    const boulderGeo = new THREE.DodecahedronGeometry(0.9, 0);
    boulderGeo.translate(0, 0.55, 0);

    const pineTrunkMat = new THREE.MeshStandardMaterial({ color: '#6b3e1f', roughness: 0.88 });
    const pineCrownMat = new THREE.MeshStandardMaterial({ color: '#24793c', roughness: 0.74 });
    applyFoliageWindShader(pineCrownMat, natureUniforms, { baseHeight: 1.4, amplitude: 0.12, variant: 'sanctum-pine' });
    const boulderMat = new THREE.MeshStandardMaterial({ color: '#586578', roughness: 0.86, metalness: 0.08 });

    const treeCount = 28;
    const pineTrunks = new THREE.InstancedMesh(pineTrunkGeo, pineTrunkMat, treeCount);
    const pineCrowns = new THREE.InstancedMesh(pineCrownGeo, pineCrownMat, treeCount);
    pineTrunks.castShadow = true;
    pineCrowns.castShadow = true;
    let placedTrees = 0;
    for (let i = 0; i < 42 && placedTrees < treeCount; i++) {
      const ang = (i / 42) * Math.PI * 2 + (i % 3) * 0.07;
      const dist = 19.2 + ((i * 7) % 12);
      const tx = Math.cos(ang) * dist;
      const tz = Math.sin(ang) * dist;
      const ty = sanctumIslandHeightAt(tx, tz);
      if (ty < 0.2) continue;
      _bowoDummy.position.set(tx, ty - 0.1, tz);
      _bowoDummy.rotation.set(0, ang, 0);
      _bowoDummy.scale.setScalar(0.85 + (i % 5) * 0.11);
      _bowoDummy.updateMatrix();
      pineTrunks.setMatrixAt(placedTrees, _bowoDummy.matrix);
      pineCrowns.setMatrixAt(placedTrees, _bowoDummy.matrix);
      _bowoColor.setRGB(0.85 + ((i % 4) * 0.06), 0.92 + ((i % 3) * 0.05), 0.84);
      pineCrowns.setColorAt(placedTrees, _bowoColor);
      placedTrees++;
    }
    pineTrunks.count = placedTrees;
    pineCrowns.count = placedTrees;
    pineTrunks.instanceMatrix.needsUpdate = true;
    pineCrowns.instanceMatrix.needsUpdate = true;
    if (pineCrowns.instanceColor) pineCrowns.instanceColor.needsUpdate = true;
    pineTrunks.computeBoundingSphere();
    pineCrowns.computeBoundingSphere();
    arenaGroup.add(pineTrunks);
    arenaGroup.add(pineCrowns);

    const boulderCount = 16;
    const boulders = new THREE.InstancedMesh(boulderGeo, boulderMat, boulderCount);
    boulders.castShadow = true;
    boulders.receiveShadow = true;
    let placedBoulders = 0;
    for (let i = 0; i < 24 && placedBoulders < boulderCount; i++) {
      const ang = (i / 24) * Math.PI * 2 + 0.31;
      const dist = 20.8 + ((i * 5) % 14);
      const bx = Math.cos(ang) * dist;
      const bz = Math.sin(ang) * dist;
      const by = sanctumIslandHeightAt(bx, bz);
      if (by < 0.05) continue;
      _bowoDummy.position.set(bx, by - 0.15, bz);
      _bowoDummy.rotation.set(0.1 * (i % 3), ang, 0.08);
      _bowoDummy.scale.set(0.9 + (i % 3) * 0.25, 0.72 + (i % 2) * 0.28, 0.95);
      _bowoDummy.updateMatrix();
      boulders.setMatrixAt(placedBoulders, _bowoDummy.matrix);
      _bowoColor.setRGB(0.88 + (i % 3) * 0.05, 0.9, 0.94);
      boulders.setColorAt(placedBoulders, _bowoColor);
      placedBoulders++;
    }
    boulders.count = placedBoulders;
    boulders.instanceMatrix.needsUpdate = true;
    if (boulders.instanceColor) boulders.instanceColor.needsUpdate = true;
    boulders.computeBoundingSphere();
    arenaGroup.add(boulders);

    // Ancient stone perimeter monoliths + glowing lantern crystals (8 outer anchors)
    const pillarMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.8, metalness: 0.15 });
    const crystalMat = new THREE.MeshStandardMaterial({
      color: styleSpec.palette[5] || '#f59e0b',
      emissive: styleSpec.palette[5] || '#f59e0b',
      emissiveIntensity: 1.15,
      roughness: 0.25,
    });
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + 0.22;
      const px = Math.cos(ang) * (ARENA_RADIUS + 1.1);
      const pz = Math.sin(ang) * (ARENA_RADIUS + 1.1);
      const shaftH = 3.6 + (i % 2) * 1.0;
      const monolith = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.BoxGeometry(1.1, shaftH, 1.1), pillarMat);
      shaft.position.y = shaftH / 2;
      shaft.castShadow = true;
      monolith.add(shaft);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.28, 1.38), pillarMat);
      cap.position.y = shaftH + 0.14;
      monolith.add(cap);
      const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), crystalMat);
      beacon.position.y = shaftH + 0.72;
      monolith.add(beacon);
      monolith.position.set(px, 0, pz);
      monolith.lookAt(0, 0, 0);
      arenaGroup.add(monolith);
    }

    const shadowTex = createContactShadowTexture();
    const heroRig = buildHeroGroup(styleSpec.palette[4] || '#2563eb', styleSpec.palette[5] || '#fbbf24', shadowTex);
    heroRig.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry.type !== 'PlaneGeometry') {
        obj.castShadow = true;
      }
    });
    scene.add(heroRig.group);

    // Dynamic entity container cleanly managed inside scene
    const dynamicGroup = new THREE.Group();
    scene.add(dynamicGroup);

    // Optional uploaded 3D Prop mount
    const propMount = new THREE.Group();
    propMount.position.set(5.2, 0, -4.4);
    scene.add(propMount);

    let customHeroLoaded: StandardizedGlbModel | null = null;
    let customNpcLoaded: StandardizedGlbModel | null = null;
    let customPropLoaded: StandardizedGlbModel | null = null;
    let customFloorTex: THREE.Texture | null = null;
    let heroAnimator: InstanceType<typeof MovementModule.ThreeMovementAnimator> | null = null;
    let heroFallbackAction: THREE.AnimationAction | null = null;
    let npcMixer: THREE.AnimationMixer | null = null;
    let npcAnimator: InstanceType<typeof MovementModule.ThreeMovementAnimator> | null = null;
    let npcFallbackAction: THREE.AnimationAction | null = null;
    let lastHeroChk = '';
    let lastNpcChk = '';
    let lastPropChk = '';
    let lastTexChk = '';
    let sceneAlive = true;

    const attachNpcOverrideToKeeper = () => {
      const keeper = simRef.current.enemies.find((e) => e.kind === 'keeper');
      if (!keeper) return;
      if (customNpcLoaded) {
        for (const child of keeper.group.children) {
          child.visible = child === customNpcLoaded.group;
        }
        if (!keeper.group.children.includes(customNpcLoaded.group)) {
          keeper.group.add(customNpcLoaded.group);
        }
      } else {
        for (const child of keeper.group.children) {
          child.visible = true;
        }
      }
    };

    const syncCustom3DAssets = async () => {
      if (!sceneAlive) return;
      const heroSlot =
        (await liveAssetBridge.getSlotBytes('3d_hero')) ??
        (await liveAssetBridge.getSlotBytes('3d_humanoid'));
      if (!sceneAlive) return;
      const hChk = heroSlot?.binding.checksum ?? '';
      if (hChk !== lastHeroChk) {
        lastHeroChk = hChk;
        heroAnimator?.dispose();
        heroAnimator = null;
        heroFallbackAction = null;
        while (heroRig.customMount.children.length > 0) {
          heroRig.customMount.remove(heroRig.customMount.children[0]!);
        }
        customHeroLoaded?.dispose();
        customHeroLoaded = null;
        if (heroSlot) {
          try {
            const loaded = await loadStandardizedGlbFromBytes(heroSlot.bytes, { targetHeight: 2.0 });
            if (!sceneAlive) {
              loaded.dispose();
              return;
            }
            customHeroLoaded = loaded;
            heroRig.customMount.add(loaded.group);
            heroRig.proceduralRoot.visible = false;
            if (loaded.animations.length > 0) {
              const mixer = new THREE.AnimationMixer(loaded.group);
              heroAnimator = new MovementModule.ThreeMovementAnimator(mixer, loaded.animations);
              if (!heroAnimator.play('idle') && loaded.animations[0]) {
                heroFallbackAction = mixer.clipAction(loaded.animations[0]).play();
              }
            }
          } catch {
            heroRig.proceduralRoot.visible = true;
          }
        } else {
          heroRig.proceduralRoot.visible = true;
        }
      }

      const npcSlot = await liveAssetBridge.getSlotBytes('3d_npc');
      if (!sceneAlive) return;
      const nChk = npcSlot?.binding.checksum ?? '';
      if (nChk !== lastNpcChk) {
        lastNpcChk = nChk;
        npcAnimator?.dispose();
        npcAnimator = null;
        npcMixer = null;
        npcFallbackAction = null;
        if (customNpcLoaded) {
          customNpcLoaded.group.parent?.remove(customNpcLoaded.group);
          customNpcLoaded.dispose();
          customNpcLoaded = null;
        }
        if (npcSlot) {
          try {
            const loaded = await loadStandardizedGlbFromBytes(npcSlot.bytes, { targetHeight: 2.4 });
            if (!sceneAlive) {
              loaded.dispose();
              return;
            }
            customNpcLoaded = loaded;
            if (loaded.animations.length > 0) {
              npcMixer = new THREE.AnimationMixer(loaded.group);
              npcAnimator = new MovementModule.ThreeMovementAnimator(npcMixer, loaded.animations);
              if (!npcAnimator.play('idle') && loaded.animations[0]) {
                npcFallbackAction = npcMixer.clipAction(loaded.animations[0]).play();
              }
            }
          } catch {
            customNpcLoaded = null;
          }
        }
        attachNpcOverrideToKeeper();
      }

      const propSlot = await liveAssetBridge.getSlotBytes('3d_prop');
      if (!sceneAlive) return;
      const pChk = propSlot?.binding.checksum ?? '';
      if (pChk !== lastPropChk) {
        lastPropChk = pChk;
        while (propMount.children.length > 0) {
          propMount.remove(propMount.children[0]!);
        }
        customPropLoaded?.dispose();
        customPropLoaded = null;
        if (propSlot) {
          try {
            const loaded = await loadStandardizedGlbFromBytes(propSlot.bytes, {
              targetHeight: 2.2,
              scaleByMaxAxis: true,
            });
            if (!sceneAlive) {
              loaded.dispose();
              return;
            }
            customPropLoaded = loaded;
            propMount.add(loaded.group);
          } catch {
            customPropLoaded = null;
          }
        }
      }

      const texSlot = await liveAssetBridge.getSlotBytes('3d_texture');
      if (!sceneAlive) return;
      const tChk = texSlot?.binding.checksum ?? '';
      if (tChk !== lastTexChk) {
        lastTexChk = tChk;
        if (customFloorTex) {
          customFloorTex.dispose();
          customFloorTex = null;
        }
        if (texSlot) {
          try {
            const loadedTex = await loadTextureFromImageBytes(texSlot.bytes, texSlot.binding.mime, {
              repeat: 8,
              anisotropy: Math.min(4, renderer.capabilities.getMaxAnisotropy()),
            });
            if (!sceneAlive) {
              loadedTex.dispose();
              return;
            }
            customFloorTex = loadedTex;
            floorMat.map = loadedTex;
            floorMat.needsUpdate = true;
          } catch {
            floorMat.map = floorTex;
            floorMat.needsUpdate = true;
          }
        } else {
          floorMat.map = floorTex;
          floorMat.needsUpdate = true;
        }
      }
    };

    const populateWave = () => {
      if (customNpcLoaded?.group.parent) {
        customNpcLoaded.group.parent.remove(customNpcLoaded.group);
      }
      while (dynamicGroup.children.length > 0) {
        const child = dynamicGroup.children[0]!;
        dynamicGroup.remove(child);
        disposeThreeTree(child);
      }
      particleRig.pool.clear();
      const s = simRef.current;
      s.enemies = [];
      s.shards = [];

      const configs = createArenaEnemyRoster(s.wave);
      configs.forEach((cfg, idx) => {
        const g = buildEnemyGroup(cfg.role, shadowTex);
        g.position.set(cfg.x, 0, cfg.z);
        dynamicGroup.add(g);
        s.enemies.push({
          id: idx + 1,
          kind: cfg.role,
          group: g,
          hp: cfg.hp,
          maxHp: cfg.hp,
          x: cfg.x,
          z: cfg.z,
          radius: cfg.radius,
          hitFlash: 0,
          ai: createEnemyAiAgent(`enemy-${s.wave}-${idx + 1}`, cfg.role, cfg.hp, cfg.hp, 0.55 + idx * 0.2),
          controller: MovementModule.createEntityRuntimeController(`enemy-${s.wave}-${idx + 1}`, 'action_rpg', {
            position: [cfg.x, 0, cfg.z],
            yawRad: Math.atan2(-cfg.x, s.playerZ - cfg.z),
            hp: cfg.hp,
            maxHp: cfg.hp,
          }),
        });
      });

      const shardMat = new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#0ea5e9',
        emissiveIntensity: 1.4,
        roughness: 0.2,
      });
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2 + 0.4;
        const dist = 7 + (i % 2) * 3.5;
        const sg = new THREE.Group();
        const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), shardMat);
        gem.position.y = 0.95;
        sg.add(gem);
        const halo = new THREE.Mesh(
          new THREE.RingGeometry(0.42, 0.58, 16),
          new THREE.MeshBasicMaterial({ color: '#7dd3fc', side: THREE.DoubleSide })
        );
        halo.rotation.x = -Math.PI / 2;
        halo.position.y = 0.04;
        sg.add(halo);
        const sx = Math.cos(ang) * dist;
        const sz = Math.sin(ang) * dist;
        sg.position.set(sx, 0, sz);
        dynamicGroup.add(sg);
        s.shards.push({ id: i + 1, group: sg, x: sx, z: sz, collected: false });
      }
      s.shardsTotal = 5;
      s.shardsCollected = 0;
      s.needsReset = false;
      attachNpcOverrideToKeeper();
    };

    populateWave();
    void syncCustom3DAssets();
    const unsub3DAssets = liveAssetBridge.subscribe(() => {
      void syncCustom3DAssets();
    });

    const clock = new FixedStepClock({ stepSec: 1 / 30, maxDeltaSec: 0.1, maxSubsteps: 3 });
    const movementEngine = movementEngineRef.current!;
    const playerController = movementControllerRef.current!;
    const attackHitsThisState = new Set<number>();
    let activeAttackState: UniversalStateName | null = null;
    const scaler = new DynamicResolutionScaler({
      targetFps: eco30FpsRef.current ? 30 : 60,
      minScale: 0.58,
      maxScale: 1.0,
      initialScale: eco30FpsRef.current ? 0.82 : 0.95,
      maxDpr: 1.5,
      sampleCount: 36,
    });
    let lastWidth = 0;
    let lastHeight = 0;
    let lastDpr = -1;
    let lastFpsTick = performance.now();
    let lastFrameNow = lastFpsTick;
    let frameCounter = 0;
    let liveFps = 30;
    let hudTimer = 0;
    let loopHandle = 0;
    let loopMode: 'raf' | 'timeout' | 'paused' = 'raf';
    let contextLost = false;

    // Hot-apply style theme and Eco 30FPS toggles without recreating WebGL context
    applyStyleRef.current = (nextStyleId: ArtStyleId) => {
      if (!sceneAlive) return;
      const nextSpec = getStyleSpec(nextStyleId);
      const nextBg = new THREE.Color('#a6d8f5').lerp(
        new THREE.Color(nextSpec.palette[0] || '#0f2744'),
        0.2
      );
      scene.background = nextBg;
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.copy(nextBg);
      }
      arenaRingMat.color.set(nextSpec.palette[5] || '#fbbf24');
      crystalMat.color.set(nextSpec.palette[5] || '#f59e0b');
      crystalMat.emissive.set(nextSpec.palette[5] || '#f59e0b');
      skyDome.material.uniforms.uHorizonColor.value.copy(nextBg);
      const nextFloor = createStoneFloorTexture(
        nextSpec.palette[1] || '#141e33',
        nextSpec.palette[4] || '#f59e0b'
      );
      nextFloor.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      floorTex.dispose();
      floorTex = nextFloor;
      if (!customFloorTex) {
        floorMat.map = floorTex;
        floorMat.needsUpdate = true;
      }
    };

    applyEcoRef.current = (nextEco: boolean) => {
      if (!sceneAlive) return;
      scaler.setTargetFps(nextEco ? 30 : 60);
      const shadowAllowed = !isSoftwareGl && !nextEco;
      renderer.shadowMap.enabled = shadowAllowed;
      sun.castShadow = shadowAllowed;
      lastDpr = -1;
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
      lastDpr = -1;
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    let pendingSync: WebGLSync | null = null;
    let pendingSyncGl: WebGL2RenderingContext | null = null;
    const clearPendingSync = () => {
      if (pendingSync && pendingSyncGl) {
        pendingSyncGl.deleteSync?.(pendingSync);
      }
      pendingSync = null;
      pendingSyncGl = null;
    };

    const afterDraw = (cb: () => void) => {
      if (!sceneAlive || contextLost) return;
      const gl2 = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl2.fenceSync === 'function') {
        clearPendingSync();
        const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
        pendingSync = sync;
        pendingSyncGl = gl2;
        gl2.flush();
        const poll = () => {
          if (!sceneAlive || contextLost || pendingSync !== sync) {
            if (sync) gl2.deleteSync?.(sync);
            if (pendingSync === sync) {
              pendingSync = null;
              pendingSyncGl = null;
            }
            return;
          }
          const state = sync && gl2.getSyncParameter(sync, gl2.SYNC_STATUS);
          if (state === gl2.UNSIGNALED) {
            loopMode = 'timeout';
            loopHandle = window.setTimeout(poll, 5);
          } else {
            clearPendingSync();
            loopMode = 'timeout';
            loopHandle = window.setTimeout(cb, 80);
          }
        };
        loopMode = 'timeout';
        loopHandle = window.setTimeout(poll, 5);
      } else {
        loopMode = 'timeout';
        loopHandle = window.setTimeout(cb, 80);
      }
    };

    const resizeIfNeeded = () => {
      const parent = canvas.parentElement;
      const cw = Math.max(320, parent?.clientWidth || canvas.clientWidth || 800);
      const ch = Math.max(240, parent?.clientHeight || canvas.clientHeight || 480);
      const scaled = scaler.computeCanvasSize(cw, ch, window.devicePixelRatio || 1, isSoftwareGl);
      if (cw !== lastWidth || ch !== lastHeight || Math.abs(scaled.pixelRatio - lastDpr) > 0.01) {
        lastWidth = cw;
        lastHeight = ch;
        lastDpr = scaled.pixelRatio;
        renderer.setPixelRatio(scaled.pixelRatio);
        renderer.setSize(cw, ch, false);
        camera.aspect = cw / ch;
        camera.updateProjectionMatrix();
      }
    };

    const crowdSnapshotSlots: CrowdAgentSnapshot3D[] = [];
    const crowdPopulation: CrowdAgentSnapshot3D[] = [];
    const crowdAgentScratch: CrowdAgentSnapshot3D = {
      id: '',
      x: 0,
      z: 0,
      radius: 0.5,
      desiredX: 0,
      desiredZ: 0,
    };

    const scheduleScratch: PowerScheduleDecision = {
      mode: 'active',
      targetFps: eco30FpsRef.current ? 30 : 60,
      shouldSimulate: true,
      shouldRender: true,
      shouldPauseLoop: false,
      useTimeout: false,
      delayMs: 0,
      recommendedMaxScale: 1,
      allowShadows: true,
      allowPostProcessing: false,
      particleCapScale: 1,
      simSubstepCap: 4,
      audioLowPower: false,
      thermalThrottled: false,
      deepIdle: false,
    };

    const tick = (nowArg?: number) => {
      if (!sceneAlive) return;
      if (contextLost) {
        loopMode = 'timeout';
        loopHandle = window.setTimeout(() => tick(), 120);
        return;
      }
      const now = typeof nowArg === 'number' ? nowArg : performance.now();
      const frameDeltaSec = Math.min(0.05, Math.max(0.001, (now - lastFrameNow) / 1000));
      lastFrameNow = now;
      const sched = powerGovRef.current.getScheduleDecisionInto(now, scheduleScratch);
      audioRef.current?.setLowPowerMode?.(sched.audioLowPower);

      if (sched.shouldPauseLoop) {
        loopMode = 'paused';
        loopHandle = 0;
        setHud((prev) => (prev.powerMode === 'background_paused' ? prev : { ...prev, powerMode: 'background_paused' }));
        return;
      }

      const s = simRef.current;

      if (s.needsReset) {
        populateWave();
      }

      if (s.status === 'playing' && sched.shouldSimulate) {
        clock.tick(now, (dt) => {
          const keys = keysRef.current;
          let ix = touchDirRef.current.x;
          let iz = touchDirRef.current.y;
          if (keys.has('a') || keys.has('arrowleft')) ix -= 1;
          if (keys.has('d') || keys.has('arrowright')) ix += 1;
          if (keys.has('w') || keys.has('arrowup')) iz -= 1;
          if (keys.has('s') || keys.has('arrowdown')) iz += 1;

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
          ix += gamepadInput.moveX;
          iz += gamepadInput.moveY;
          if (gamepadInput.attackPressed) actionRef.current.attack = true;
          if (gamepadInput.dashPressed) actionRef.current.dash = true;
          if (gamepadInput.healPressed) actionRef.current.heal = true;

          playerController.hp = s.hp;
          const wantsDash = actionRef.current.dash && s.dashCooldown <= 0;
          const movementStep = movementEngine.step(playerController, dt, {
            moveX: ix,
            moveZ: iz,
            attack: actionRef.current.attack && s.attackCooldown <= 0,
            dodge: wantsDash,
          });
          actionRef.current.attack = false;
          actionRef.current.dash = false;

          s.playerX = playerController.position[0];
          s.playerZ = playerController.position[2];
          s.playerYaw = playerController.yawRad;

          // Keep the movement controller and arena bounds in the same authoritative position.
          const distFromCenter = Math.hypot(s.playerX, s.playerZ);
          if (distFromCenter > ARENA_RADIUS - 0.8) {
            const k = (ARENA_RADIUS - 0.8) / distFromCenter;
            s.playerX *= k;
            s.playerZ *= k;
            playerController.position[0] = s.playerX;
            playerController.position[2] = s.playerZ;
          }

          if (wantsDash && movementStep.stateChanged && movementStep.state === 'dodge_roll') {
            s.dashCooldown = 1.1;
            s.invulnTimer = Math.max(s.invulnTimer, 0.35);
            audioRef.current?.playDash();
          }
          if (actionRef.current.heal && s.healCooldown <= 0 && s.hp < s.maxHp) {
            s.hp = Math.min(s.maxHp, s.hp + 28);
            playerController.hp = s.hp;
            s.healCooldown = 4.0;
            audioRef.current?.playHeal();
            particleRig.pool.spawnBurst('heal', s.playerX, 0.9, s.playerZ, 10, 2.0, 0.62);
            s.banner = 'Lantern Pulse +28 HP!';
          }
          actionRef.current.heal = false;

          if (movementStep.stateChanged) {
            if (isMovementAttackState(movementStep.state)) {
              activeAttackState = movementStep.state;
              attackHitsThisState.clear();
              s.attackCooldown = 0.34;
              if (!audioRef.current?.playCustomSfx()) {
                (audioRef.current?.playAttack ?? audioRef.current?.playSlash)?.();
              }
            } else {
              activeAttackState = null;
              attackHitsThisState.clear();
            }
            if (heroAnimator?.play(movementStep.state)) {
              heroFallbackAction?.fadeOut(0.12);
              heroFallbackAction = null;
            }
          }

          const attacking = isMovementAttackState(movementStep.state);
          s.attackTimer = attacking
            ? Math.max(0, (1 - movementStep.normalizedTime) * playerController.stateDurationSec)
            : 0;
          s.dashTimer = movementStep.state === 'dodge_roll'
            ? Math.max(0, playerController.stateDurationSec - playerController.stateElapsedSec)
            : 0;

          let attackHits = 0;
          let anyEnemyDefeated = false;
          if (attacking && movementStep.hitboxActive) {
            if (activeAttackState !== movementStep.state) {
              activeAttackState = movementStep.state;
              attackHitsThisState.clear();
            }
            const hitbox = createMovementAttackHitbox(s.playerX, s.playerZ, s.playerYaw);
            for (const en of s.enemies) {
              if (en.hp <= 0 || attackHitsThisState.has(en.id)) continue;
              if (!movementHitboxIntersectsEnemy(hitbox, en.x, en.z, en.radius)) continue;
              attackHitsThisState.add(en.id);
              const dx = en.x - s.playerX;
              const dz = en.z - s.playerZ;
              const dist = Math.hypot(dx, dz);
              damageEnemyAi(en.ai, 28);
              en.hp = en.ai.hp;
              en.controller.hp = en.hp;
              en.hitFlash = 0.18;
              movementEngine.requestState(en.controller, en.hp <= 0 ? 'death' : 'stagger_hit', true);
              if (en.kind === 'keeper' && npcAnimator?.play(en.hp <= 0 ? 'death' : 'stagger_hit')) {
                npcFallbackAction?.fadeOut(0.12);
                npcFallbackAction = null;
              }
              const push = 4.2;
              en.x += (dx / Math.max(0.2, dist)) * push * 0.28;
              en.z += (dz / Math.max(0.2, dist)) * push * 0.28;
              en.controller.position[0] = en.x;
              en.controller.position[2] = en.z;
              attackHits += 1;
              if (en.hp <= 0) {
                anyEnemyDefeated = true;
                en.group.visible = false;
                const liveVfx = liveAssetBridge.getLiveVfxConfig();
                const defeatColorCfg = liveVfx
                  ? {
                      ...enemyBurstCfg,
                      colorHex: liveVfx.primaryHex,
                      secondaryColorHex: liveVfx.secondaryHex,
                    }
                  : enemyBurstCfg;
                burstEmitter.triggerBurst(
                  particleRig.pool,
                  en.x,
                  0.55,
                  en.z,
                  defeatColorCfg,
                  en.kind === 'keeper' ? 22 : 14,
                  particleRig.pool.capacity
                );
                particleRig.pool.spawnBurst('ember', en.x, 0.9, en.z, en.kind === 'keeper' ? 10 : 6, 3.0, 0.72);
                s.score += en.kind === 'keeper' ? 250 : 100;
                s.banner = `${en.kind === 'keeper' ? 'Sanctum Keeper' : 'Sentinel'} defeated!`;
              } else {
                particleRig.pool.spawnBurst('spark', en.x, 0.85, en.z, 5, 2.2, 0.42);
              }
            }
          }
          if (attackHits > 0) {
            s.shakeTimer = 0.12;
            audioRef.current?.playEnemyHit(anyEnemyDefeated || attackHits > 1);
          }

          const playerIsInvulnerable = movementStep.isInvulnerable || s.invulnTimer > 0;
          s.attackCooldown = Math.max(0, s.attackCooldown - dt);
          s.dashCooldown = Math.max(0, s.dashCooldown - dt);
          s.healCooldown = Math.max(0, s.healCooldown - dt);
          s.invulnTimer = Math.max(0, s.invulnTimer - dt);
          s.shakeTimer = Math.max(0, s.shakeTimer - dt);

          // Collect Shards
          for (const sh of s.shards) {
            if (sh.collected) continue;
            sh.group.rotation.y += dt * 1.9;
            if (Math.hypot(sh.x - s.playerX, sh.z - s.playerZ) <= 1.45) {
              sh.collected = true;
              sh.group.visible = false;
              s.shardsCollected += 1;
              s.score += 75;
              audioRef.current?.playShard(s.shardsCollected - 1);
              burstEmitter.triggerBurst(
                particleRig.pool,
                sh.x,
                0.65,
                sh.z,
                shardBurstCfg,
                16,
                particleRig.pool.capacity
              );
              particleRig.pool.spawnBurst('spark', sh.x, 0.95, sh.z, 6, 2.5, 0.58);
              s.banner = `Shard ${s.shardsCollected}/${s.shardsTotal} collected!`;
            }
          }

          // Snapshot all living agents once per fixed tick using reusable pooled structs (zero per-tick heap churn).
          crowdPopulation.length = 0;
          let slotCursor = 0;
          for (let i = 0; i < s.enemies.length; i++) {
            const enemy = s.enemies[i]!;
            if (enemy.ai.state === 'dead' || enemy.hp <= 0) continue;
            let snap = crowdSnapshotSlots[slotCursor];
            if (!snap) {
              snap = { id: '', x: 0, z: 0, radius: 0.5, desiredX: 0, desiredZ: 0 };
              crowdSnapshotSlots.push(snap);
            }
            snap.id = String(enemy.id);
            snap.x = enemy.x;
            snap.z = enemy.z;
            snap.radius = enemy.radius;
            snap.desiredX = 0;
            snap.desiredZ = 0;
            crowdPopulation.push(snap);
            slotCursor++;
          }

          // Shared deterministic enemy/NPC AI -> crowd steering -> UniversalMovementEngine.
          let aliveEnemies = 0;
          for (const en of s.enemies) {
            if (en.ai.state === 'dead' || en.hp <= 0) {
              en.hp = 0;
              en.group.visible = false;
              continue;
            }
            aliveEnemies++;
            en.hitFlash = Math.max(0, en.hitFlash - dt);
            const aiStep = stepEnemyAi(en.ai, dt, {
              x: en.x,
              z: en.z,
              targetX: s.playerX,
              targetZ: s.playerZ,
              targetAlive: s.status === 'playing' && s.hp > 0,
              targetInvulnerable: playerIsInvulnerable || s.invulnTimer > 0,
            });

            if (aiStep.stateChanged) {
              if (aiStep.state === 'telegraph') {
                audioRef.current?.playTelegraph(en.kind === 'keeper');
              }
              const animationState: UniversalStateName =
                aiStep.state === 'alert' ? 'behavior_alert' :
                aiStep.state === 'telegraph' ? 'behavior_aggro' :
                aiStep.state === 'attack' ? (en.kind === 'keeper' || en.kind === 'charger' ? 'attack_heavy' : 'attack_light_1') :
                aiStep.state === 'stagger' ? 'stagger_hit' :
                aiStep.state === 'dead' ? 'death' :
                aiStep.state === 'flee' ? 'behavior_flee' :
                aiStep.state === 'chase' ? 'behavior_chase' : 'idle';
              movementEngine.requestState(en.controller, animationState, true);
              if (en.kind === 'keeper' && npcAnimator?.play(animationState)) {
                npcFallbackAction?.fadeOut(0.12);
                npcFallbackAction = null;
              }
            }

            const previousEnemyX = en.controller.position[0];
            const previousEnemyZ = en.controller.position[2];
            let steerX = 0;
            let steerZ = 0;
            if (Math.hypot(aiStep.moveX, aiStep.moveZ) > 1e-8) {
              crowdAgentScratch.id = String(en.id);
              crowdAgentScratch.x = en.x;
              crowdAgentScratch.z = en.z;
              crowdAgentScratch.radius = en.radius;
              crowdAgentScratch.desiredX = aiStep.moveX;
              crowdAgentScratch.desiredZ = aiStep.moveZ;
              const crowdSteering = computeCrowdSteering3D(crowdAgentScratch, crowdPopulation);
              steerX = crowdSteering.moveX;
              steerZ = crowdSteering.moveZ;
            }
            const movementMagnitude = aiStep.moveSpeed / (4.2 * 1.85);
            movementEngine.step(en.controller, dt, {
              moveX: steerX * movementMagnitude,
              moveZ: steerZ * movementMagnitude,
            });
            const requestedDirection = Math.hypot(steerX, steerZ);
            const actualDx = en.controller.position[0] - previousEnemyX;
            const actualDz = en.controller.position[2] - previousEnemyZ;
            const actualDistance = Math.hypot(actualDx, actualDz);
            const requestedDistance = aiStep.moveSpeed * Math.min(1, requestedDirection) * dt;
            if (actualDistance > 1e-8 && requestedDistance > 0) {
              const correction = requestedDistance / actualDistance;
              en.controller.position[0] = previousEnemyX + actualDx * correction;
              en.controller.position[2] = previousEnemyZ + actualDz * correction;
              en.controller.velocity[0] *= correction;
              en.controller.velocity[2] *= correction;
            }
            en.x = en.controller.position[0];
            en.z = en.controller.position[2];

            const enemyArenaRadius = ARENA_RADIUS - Math.min(0.65, en.radius * 0.35);
            const enemyDistance = Math.hypot(en.x, en.z);
            if (enemyDistance > enemyArenaRadius) {
              const scale = enemyArenaRadius / enemyDistance;
              en.x *= scale;
              en.z *= scale;
              en.controller.position[0] = en.x;
              en.controller.position[2] = en.z;
            }
            en.controller.yawRad = Math.atan2(s.playerX - en.x, s.playerZ - en.z);

            if (aiStep.attackHit && aiStep.damage > 0 && !playerIsInvulnerable && s.invulnTimer <= 0) {
              const dmg = aiStep.damage;
              s.hp = Math.max(0, s.hp - dmg);
              playerController.hp = s.hp;
              s.invulnTimer = 0.85;
              movementEngine.requestState(playerController, s.hp <= 0 ? 'death' : 'stagger_hit', true);
              if (heroAnimator?.play(s.hp <= 0 ? 'death' : 'stagger_hit')) {
                heroFallbackAction?.fadeOut(0.12);
                heroFallbackAction = null;
              }
              s.shakeTimer = 0.16;
              audioRef.current?.playHit(true);
              s.banner = `Hit by ${en.kind} (-${dmg} HP)!`;
              if (s.hp <= 0) {
                s.status = 'gameover';
                audioRef.current?.playEnd(false);
              }
            }

            const telegraphPulse = aiStep.telegraphing ? 1 + Math.sin(en.ai.stateElapsedSec * 24) * 0.045 : 1;
            en.group.scale.setScalar(telegraphPulse);
            en.group.position.set(en.x, en.hitFlash > 0 ? 0.18 : 0, en.z);
            en.group.lookAt(s.playerX, 0, s.playerZ);
          }

          if (aliveEnemies === 0 && s.shardsCollected >= s.shardsTotal && s.status === 'playing') {
            if (s.wave < 2) {
              s.wave += 1;
              s.hp = Math.min(s.maxHp, s.hp + 25);
              s.needsReset = true;
              audioRef.current?.playChapterClear();
              s.banner = `Wave ${s.wave} Sanctum Trial Started!`;
            } else {
              s.status = 'victory';
              audioRef.current?.playEnd(true);
              s.banner = '3D Sanctum Restored!';
            }
          }
          heroAnimator?.update(dt);
          npcAnimator?.update(dt);
        }, undefined, sched.simSubstepCap);
      }

      const shouldRender = sched.shouldRender;
      const isEco = eco30FpsRef.current;
      scaler.setMaxScaleCap(isEco ? Math.min(0.88, sched.recommendedMaxScale) : sched.recommendedMaxScale);
      sun.castShadow = !isSoftwareGl && !isEco && sched.allowShadows && scaler.shadowsRecommended;

      if (shouldRender) {
        // Advance shared coastal sky, drifting clouds & water shaders only on rendered frames
        natureUniforms.uTime.value = now * 0.001;
        cloudDeck.step(frameDeltaSec);
        particleRig.syncAndStep(frameDeltaSec);

        // Sync hero visual transform + attack swing animation + optional GLB AnimationMixers
        heroRig.group.position.set(s.playerX, s.dashTimer > 0 ? 0.18 : 0, s.playerZ);
        heroRig.group.rotation.y = s.playerYaw;
        heroRig.bladeGroup.rotation.y = s.attackTimer > 0 ? (0.24 - s.attackTimer) * 14 - 1.2 : 0;
        heroRig.lanternMat.emissiveIntensity = s.invulnTimer > 0 ? 2.4 : 1.4;

        // Camera smooth follow with minor shake & ground anti-clipping
        const shakeX = s.shakeTimer > 0 ? (Math.random() - 0.5) * 0.45 : 0;
        const shakeZ = s.shakeTimer > 0 ? (Math.random() - 0.5) * 0.45 : 0;
        _tmpLook.set(s.playerX, 1.5, s.playerZ - 2.6);
        computeGroundAwareCameraPosition(
          {
            targetX: _tmpLook.x,
            targetY: _tmpLook.y,
            targetZ: _tmpLook.z,
            desiredX: s.playerX * 0.74 + shakeX,
            desiredY: 6.4,
            desiredZ: s.playerZ * 0.76 + 13.4 + shakeZ,
            sampleHeight: sanctumIslandHeightAt,
            minGroundClearance: 1.5,
          },
          _camGuard
        );
        _tmpCamPos.set(_camGuard.x, _camGuard.y, _camGuard.z);
        camera.position.lerp(_tmpCamPos, 1 - Math.exp(-7.5 * frameDeltaSec));
        camera.lookAt(_tmpLook);

        const workStart = performance.now();
        resizeIfNeeded();
        renderer.render(scene, camera);
        const workMs = performance.now() - workStart;
        powerGovRef.current.recordFrameWorkMs(workMs);
        scaler.recordFrame(workMs, liveFps);
        frameCounter += 1;
      }

      if (now - lastFpsTick >= 1000) {
        liveFps = frameCounter;
        frameCounter = 0;
        lastFpsTick = now;
      }

      hudTimer += frameDeltaSec * 1000;
      if (hudTimer >= 160) {
        hudTimer = 0;
        setHud({
          status: s.status,
          hp: Math.round(s.hp),
          maxHp: s.maxHp,
          score: s.score,
          wave: s.wave,
          shardsCollected: s.shardsCollected,
          shardsTotal: s.shardsTotal,
          fps: liveFps,
          powerMode: sched.mode,
          renderScale: scaler.renderScale,
          banner: s.banner,
        });
      }

      if (isSoftwareGl) {
        if (shouldRender) {
          afterDraw(() => tick());
        } else {
          loopMode = 'timeout';
          loopHandle = window.setTimeout(() => tick(), Math.max(95, sched.delayMs || 95));
        }
      } else if (sched.useTimeout) {
        loopMode = 'timeout';
        loopHandle = window.setTimeout(() => tick(), sched.delayMs);
      } else {
        loopMode = 'raf';
        loopHandle = requestAnimationFrame(tick);
      }
    };

    const wakeLoop = () => {
      if (!sceneAlive || contextLost) return;
      if (loopMode === 'paused' || loopMode === 'timeout') {
        if (loopMode === 'timeout') {
          clearTimeout(loopHandle);
          clearPendingSync();
        }
        lastFrameNow = performance.now();
        if (isSoftwareGl) {
          loopMode = 'timeout';
          loopHandle = window.setTimeout(() => tick(), 0);
        } else {
          loopMode = 'raf';
          loopHandle = requestAnimationFrame(tick);
        }
      }
    };
    const unsubWake = powerGovRef.current.onWake(wakeLoop);

    if (isSoftwareGl) {
      loopMode = 'timeout';
      loopHandle = window.setTimeout(() => tick(), 32);
    } else {
      loopMode = 'raf';
      loopHandle = requestAnimationFrame(tick);
    }

    return () => {
      sceneAlive = false;
      unsubWake();
      unsub3DAssets();
      if (loopMode === 'raf') cancelAnimationFrame(loopHandle);
      else if (loopMode === 'timeout') clearTimeout(loopHandle);
      clearPendingSync();
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      if (customNpcLoaded?.group.parent) {
        customNpcLoaded.group.parent.remove(customNpcLoaded.group);
      }
      while (dynamicGroup.children.length > 0) {
        const child = dynamicGroup.children[0]!;
        dynamicGroup.remove(child);
        disposeThreeTree(child);
      }
      disposeThreeTree(arenaGroup);
      disposeThreeTree(propMount);
      skyDome.dispose();
      cloudDeck.dispose();
      terrainPbr.dispose();
      heroAnimator?.dispose();
      heroAnimator = null;
      heroFallbackAction = null;
      npcAnimator?.dispose();
      npcAnimator = null;
      npcFallbackAction = null;
      npcMixer = null;
      customHeroLoaded?.dispose();
      customNpcLoaded?.dispose();
      customPropLoaded?.dispose();
      customFloorTex?.dispose();
      disposeThreeTree(heroRig.group);
      scene.remove(particleRig.points);
      particleRig.dispose();
      roomEnv.dispose();
      floorTex.dispose();
      arenaRingGeo.dispose();
      arenaRingMat.dispose();
      shadowTex.dispose();
      sun.shadow.map?.dispose();
      renderer.renderLists.dispose();
      pmrem.dispose();
      renderer.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setTouchPad = (x: number, y: number) => {
    wakeAndTouch();
    touchDirRef.current = { x, y };
  };

  return (
    <div
      className="relative w-full h-full flex items-center justify-center bg-[#060911] overflow-hidden select-none"
      onPointerDown={wakeAndTouch}
    >
      <canvas ref={canvasRef} data-testid="canvas-3d" className="w-full h-full block" />

      {/* Top HUD Bar (single-row crisp on 360px-1440px) */}
      {hud.status !== 'title' && (
        <div className="pointer-events-none absolute top-2 inset-x-2 sm:top-2.5 sm:inset-x-2.5 flex items-start justify-between gap-1.5 sm:gap-2 z-10">
          <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 bg-[#0f1623]/92 border border-slate-700/70 rounded-xl px-2 py-1 sm:px-3 sm:py-1.5 shadow-lg min-w-0">
            <div className="min-w-0">
              <div className="text-[10px] sm:text-[11px] uppercase tracking-wider text-cyan-300 font-bold whitespace-nowrap truncate">
                3D W{hud.wave} · {hud.shardsCollected}/{hud.shardsTotal}
                <span className="hidden sm:inline"> Shards</span>
              </div>
              <div className="flex items-center gap-1.5 sm:gap-2 mt-0.5">
                <div className="w-12 sm:w-28 h-2 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-lime-400 transition-all"
                    style={{ width: `${Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100))}%` }}
                  />
                </div>
                <span className="font-mono text-[11px] sm:text-xs text-slate-200 tabular-nums">{hud.hp}</span>
                <span className="font-mono text-[11px] sm:text-xs font-bold text-amber-300 tabular-nums">{hud.score}p</span>
              </div>
            </div>
          </div>

          <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5 ml-auto shrink-0">
            <button
              type="button"
              onClick={onSwitchTo2D}
              aria-label="Switch to 2D View"
              className="min-w-[44px] min-h-[44px] px-2 sm:px-3 rounded-xl bg-[#0f1623]/90 border border-slate-700/70 text-xs font-semibold text-cyan-300 hover:border-cyan-400 whitespace-nowrap"
            >
              <span className="sm:hidden">2D</span>
              <span className="hidden sm:inline">2D View</span>
            </button>
            <button
              type="button"
              onClick={onToggleEco30Fps}
              className="min-w-[44px] min-h-[44px] px-2 sm:px-2.5 rounded-xl bg-[#0f1623]/90 border border-slate-700/70 text-[11px] sm:text-xs font-mono text-slate-200 whitespace-nowrap"
              title="Dynamic Resolution + Idle Battery Governor"
            >
              {hud.fps}
              <span className="sm:hidden">Hz</span>
              <span className="hidden sm:inline"> FPS · {Math.round(hud.renderScale * 100)}%</span>
              {hud.powerMode !== 'active' ? <span className="hidden sm:inline"> (Eco)</span> : null}
            </button>
            <button
              type="button"
              onClick={() => {
                wakeAndTouch();
                const next = audioRef.current?.toggleMuted() ?? false;
                mutedRef.current = next;
                setIsMuted(next);
              }}
              aria-label={isMuted ? 'Unmute Audio' : 'Mute Audio'}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#0f1623]/90 border border-slate-700/70 text-slate-100"
            >
              {isMuted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-amber-300" />}
            </button>
            <button
              type="button"
              onClick={togglePause}
              aria-label={hud.status === 'paused' ? 'Resume Game' : 'Pause Game'}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#0f1623]/90 border border-slate-700/70 text-slate-100"
            >
              {hud.status === 'paused' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>
          </div>
        </div>
      )}

      {/* Touch Controls + Action Buttons */}
      {hud.status === 'playing' && (
        <>
          <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 hidden md:block max-w-[calc(100vw-420px)] truncate whitespace-nowrap bg-[#0f1623]/85 border border-slate-700/60 rounded-lg px-3 py-1 text-xs text-slate-300">
            {hud.banner}
          </div>

          <div data-testid="touch-movement-controls-3d" aria-hidden={!touchControlsVisible} className="absolute bottom-2.5 left-2.5 sm:bottom-3 sm:left-3 grid grid-cols-3 gap-1 w-[140px] z-10 md:opacity-80 hover:opacity-100" style={{ display: touchControlsVisible ? 'grid' : 'none' }}>
            <div />
            <button
              type="button"
              aria-label="Move Forward"
              onPointerDown={() => setTouchPad(0, -1)}
              onPointerUp={() => setTouchPad(0, 0)}
              onPointerLeave={() => setTouchPad(0, 0)}
              onPointerCancel={() => setTouchPad(0, 0)}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-[#0f1623]/85 border border-slate-700 text-slate-200 text-xs font-bold"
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
              className="min-w-[44px] min-h-[44px] rounded-xl bg-[#0f1623]/85 border border-slate-700 text-slate-200 text-xs font-bold"
            >
              ◀
            </button>
            <button
              type="button"
              aria-label="Move Back"
              onPointerDown={() => setTouchPad(0, 1)}
              onPointerUp={() => setTouchPad(0, 0)}
              onPointerLeave={() => setTouchPad(0, 0)}
              onPointerCancel={() => setTouchPad(0, 0)}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-[#0f1623]/85 border border-slate-700 text-slate-200 text-xs font-bold"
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
              className="min-w-[44px] min-h-[44px] rounded-xl bg-[#0f1623]/85 border border-slate-700 text-slate-200 text-xs font-bold"
            >
              ▶
            </button>
          </div>

          <div data-testid="touch-action-controls-3d" aria-hidden={!touchControlsVisible} className="absolute bottom-2.5 right-2.5 sm:bottom-3 sm:right-3 flex items-center gap-1.5 sm:gap-2 z-10" style={{ display: touchControlsVisible ? 'flex' : 'none' }}>
            <button
              type="button"
              aria-label="Heal"
              onClick={() => { wakeAndTouch(); actionRef.current.heal = true; }}
              className="min-w-[44px] min-h-[44px] sm:min-w-[48px] sm:min-h-[48px] flex flex-col items-center justify-center rounded-2xl bg-emerald-950/90 border border-emerald-500/50 text-emerald-200 text-[10px] sm:text-[11px] font-bold"
            >
              <Shield className="w-4 h-4" />
              <span>Heal</span>
            </button>
            <button
              type="button"
              aria-label="Dash"
              onClick={() => { wakeAndTouch(); actionRef.current.dash = true; }}
              className="min-w-[44px] min-h-[44px] sm:min-w-[48px] sm:min-h-[48px] flex flex-col items-center justify-center rounded-2xl bg-cyan-950/90 border border-cyan-500/50 text-cyan-200 text-[10px] sm:text-[11px] font-bold"
            >
              <Wind className="w-4 h-4" />
              <span>Dash</span>
            </button>
            <button
              type="button"
              aria-label="Attack"
              onClick={() => { wakeAndTouch(); actionRef.current.attack = true; }}
              className="min-w-[54px] min-h-[54px] sm:min-w-[58px] sm:min-h-[58px] flex flex-col items-center justify-center rounded-2xl bg-amber-500 text-slate-950 text-xs font-extrabold shadow-lg shadow-amber-500/30"
            >
              <Swords className="w-5 h-5" />
              <span>Slash</span>
            </button>
          </div>
        </>
      )}

      {/* Clean Solid Title Screen (scrollable on short landscape screens) */}
      {hud.status === 'title' && (
        <div className="absolute inset-0 z-20 overflow-y-auto flex items-center justify-center bg-[#080c14]/88 p-3 sm:p-4">
          <div className="w-full max-w-md my-auto rounded-2xl bg-[#0f1623] border border-slate-700 p-4 sm:p-6 shadow-2xl text-center">
            <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight text-white">
              {gameTitle} · 3D Sanctum
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm text-slate-300">
              Forward-Mobile Three.js WebGL Arena · Dynamic Resolution + Idle Battery Governor
            </p>
            <div className="mt-4 sm:mt-5 flex flex-col gap-2">
              <button
                type="button"
                data-start="true"
                onClick={start3DRun}
                className="w-full min-h-[46px] sm:min-h-[48px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Start 3D Sanctum Arena</span>
              </button>
              <button
                type="button"
                onClick={onSwitchTo2D}
                className="w-full min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-semibold text-xs cursor-pointer"
              >
                Switch to 2D Modes
              </button>
            </div>
          </div>
        </div>
      )}

      {(hud.status === 'paused' || hud.status === 'victory' || hud.status === 'gameover') && (
        <div className="absolute inset-0 z-20 overflow-y-auto flex items-center justify-center bg-[#080c14]/88 p-4">
          <div className="w-full max-w-sm my-auto rounded-2xl bg-[#0f1623] border border-slate-700 p-5 sm:p-6 text-center shadow-2xl">
            <h2 className="text-xl font-extrabold text-white">
              {hud.status === 'paused'
                ? '3D Arena Paused'
                : hud.status === 'victory'
                  ? '3D Sanctum Restored!'
                  : 'Guardian Fallen'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-300">
              Score: <span className="font-mono font-bold text-amber-300">{hud.score}</span> · Wave {hud.wave}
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
                onClick={start3DRun}
                className="min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-semibold text-sm flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Play Again</span>
              </button>
              <button
                type="button"
                onClick={onSwitchTo2D}
                className="min-h-[44px] rounded-xl bg-transparent hover:bg-slate-800 text-slate-300 text-xs font-medium"
              >
                Switch to 2D Modes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
