/**
 * Mungil Engine V7 — Unified Headless-Testable 2D Scene Controller
 *
 * Composes canonical single-owner engine subsystems:
 *   - FixedStepClock (`runtime/core.ts`)
 *   - ResourceScope & ResourceLifecycleRegistry (`runtime/lifecycle.ts`)
 *   - InputActionHub with input buffering (`modules/input.ts`)
 *   - Tilemap2D animated tiles & AABB collision (`runtime/tilemap2d.ts`)
 *   - SweepAndPruneBroadphase & strict overlap (`runtime/collision.ts`)
 *   - Camera2D exponential dead-zone tracking (`runtime/camera2d.ts`)
 *   - UniversalMovementEngine & SpriteMovementAnimator2D (`universalMovementSystem.ts` + `runtime/canvas2dAdapter.ts`)
 */

import { InputActionHub } from '../modules/input.ts';
import {
  releaseRegisteredImageBundle,
  type RegisteredImageAssetBundle,
} from '../unifiedAssetPipeline.ts';
import {
  createEntityRuntimeController,
  UniversalMovementEngine,
  type EntityRuntimeController,
  type UniversalStateName,
} from '../universalMovementSystem.ts';
import { updateCamera2D, type Camera2DBounds, type Camera2DState } from './camera2d.ts';
import {
  renderCommandScene2D,
  SpriteMovementAnimator2D,
  type CommandRenderMetrics,
  type CommandSceneEntity,
  type CommandSceneMode,
} from './canvas2dAdapter.ts';
import {
  aabbOverlapsStrict,
  SweepAndPruneBroadphase,
  type Aabb2D,
} from './collision.ts';
import { FixedStepClock, ResourceScope } from './core.ts';
import {
  ResourceLifecycleRegistry,
  type ResourceLifecycleSnapshot,
} from './lifecycle.ts';
import {
  renderTilemap2D,
  resolveAabbVsTilemap,
  type Tilemap2D,
  type TilemapRenderMetrics2D,
} from './tilemap2d.ts';

export interface Scene2DActorConfig {
  id: string;
  kind: 'npc' | 'enemy' | 'prop' | 'pickup' | 'exit';
  x: number;
  y: number;
  width: number;
  height: number;
  color?: string;
  vx?: number;
  vy?: number;
  layer?: number;
}

export interface Scene2DConfig {
  viewportWidth: number;
  viewportHeight: number;
  mode?: CommandSceneMode;
  backgroundColor?: string;
  tilemap?: Tilemap2D;
  tileAtlas?: CanvasImageSource | null;
  playerAtlas?: CanvasImageSource | null;
  playerBundle?: RegisteredImageAssetBundle | null;
  ownsPlayerBundle?: boolean;
  playerSpawn?: Readonly<{ x: number; y: number; width: number; height: number }>;
  actors?: readonly Scene2DActorConfig[];
  gravityPxPerSec2?: number;
  moveSpeedPxPerSec?: number;
  jumpSpeedPxPerSec?: number;
  coyoteTimeSec?: number;
  jumpBufferMs?: number;
  fixedStepHz?: number;
}

export interface Scene2DActorState {
  id: string;
  kind: Scene2DActorConfig['kind'];
  x: number;
  y: number;
  width: number;
  height: number;
  vx: number;
  vy: number;
  color: string;
  layer: number;
}

export interface Scene2DSnapshot {
  simulationTick: number;
  disposed: boolean;
  camera: Camera2DState;
  player: {
    x: number;
    y: number;
    width: number;
    height: number;
    vx: number;
    vy: number;
    grounded: boolean;
    facingLeft: boolean;
    state: UniversalStateName;
    hitboxActive: boolean;
    invulnerable: boolean;
    hp: number;
  };
  actors: readonly Scene2DActorState[];
  overlaps: ReadonlyArray<{ aId: string; bId: string }>;
  hazardHits: ReadonlyArray<{ col: number; row: number; tileId: number; layerId: string }>;
  lifecycleSnapshot: ResourceLifecycleSnapshot;
}

export interface Scene2DController {
  readonly input: InputActionHub;
  readonly lifecycle: ResourceLifecycleRegistry;
  step(frameDeltaMs: number, nowMs?: number): Scene2DSnapshot;
  render(
    ctx: CanvasRenderingContext2D,
    overrides?: { tileAtlas?: CanvasImageSource | null; playerAtlas?: CanvasImageSource | null }
  ): { tileMetrics: TilemapRenderMetrics2D | null; sceneMetrics: CommandRenderMetrics };
  getSnapshot(): Scene2DSnapshot;
  dispose(): void;
}

export function createScene2DController(config: Scene2DConfig): Scene2DController {
  const viewportWidth = Math.max(64, Number.isFinite(config.viewportWidth) ? config.viewportWidth : 640);
  const viewportHeight = Math.max(64, Number.isFinite(config.viewportHeight) ? config.viewportHeight : 360);
  const mode: CommandSceneMode = config.mode ?? '2D';
  const gravity = Number.isFinite(config.gravityPxPerSec2) ? Math.max(0, config.gravityPxPerSec2!) : 980;
  const moveSpeed = Number.isFinite(config.moveSpeedPxPerSec) ? Math.max(10, config.moveSpeedPxPerSec!) : 220;
  const jumpSpeed = Number.isFinite(config.jumpSpeedPxPerSec) ? Math.max(10, config.jumpSpeedPxPerSec!) : 420;
  const coyoteWindowSec = Number.isFinite(config.coyoteTimeSec) ? Math.max(0, config.coyoteTimeSec!) : 0.1;
  const jumpBufferMs = Number.isFinite(config.jumpBufferMs) ? Math.max(0, config.jumpBufferMs!) : 120;
  const fixedHz = Number.isFinite(config.fixedStepHz) ? Math.max(15, Math.min(120, config.fixedStepHz!)) : 60;

  const input = new InputActionHub();
  input.setBufferWindow(jumpBufferMs);

  const lifecycle = new ResourceLifecycleRegistry();
  const scope = new ResourceScope();
  const clock = new FixedStepClock({
    stepSec: 1 / fixedHz,
    maxDeltaSec: 0.05,
    maxSubsteps: 4,
  });
  const broadphase = new SweepAndPruneBroadphase(Math.max(16, (config.actors?.length ?? 0) + 4));
  const movementEngine = new UniversalMovementEngine();
  const runtimeEntity: EntityRuntimeController = createEntityRuntimeController('player', 'platformer_3d');
  const animator = new SpriteMovementAnimator2D({ bundle: config.playerBundle ?? null });

  const spawn = config.playerSpawn ?? { x: 48, y: 48, width: 24, height: 32 };
  let px = spawn.x;
  let py = spawn.y;
  const pw = Math.max(4, spawn.width);
  const ph = Math.max(4, spawn.height);
  let pvx = 0;
  let pvy = 0;
  let grounded = false;
  let facingLeft = false;
  let coyoteRemaining = 0;
  let simulationTick = 0;
  let disposed = false;

  const actors: Scene2DActorState[] = (config.actors ?? []).slice(0, 128).map((a) => ({
    id: a.id,
    kind: a.kind,
    x: a.x,
    y: a.y,
    width: Math.max(4, a.width),
    height: Math.max(4, a.height),
    vx: a.vx ?? 0,
    vy: a.vy ?? 0,
    color: a.color ?? (a.kind === 'enemy' ? '#ef4444' : a.kind === 'pickup' ? '#eab308' : '#38bdf8'),
    layer: a.layer ?? 2,
  }));

  const worldBounds: Camera2DBounds | undefined = config.tilemap
    ? {
        minX: 0,
        minY: 0,
        maxX: config.tilemap.width * config.tilemap.tileWidth,
        maxY: config.tilemap.height * config.tilemap.tileHeight,
      }
    : undefined;

  let camera: Camera2DState = {
    x: Math.max(0, px - viewportWidth * 0.5),
    y: Math.max(0, py - viewportHeight * 0.5),
    zoom: 1,
  };

  let latestOverlaps: Array<{ aId: string; bId: string }> = [];
  let latestHazardHits: Array<{ col: number; row: number; tileId: number; layerId: string }> = [];
  let latestPose = animator.resolvePose('idle', 0, false);
  const moveOut = { x: 0, y: 0 };

  if (config.playerBundle && config.ownsPlayerBundle) {
    const ownedBundle = config.playerBundle;
    scope.add(() => {
      releaseRegisteredImageBundle(ownedBundle, { unloadUnused: true });
    });
  }

  scope.add(() => {
    input.clearAll();
  });

  const buildSnapshot = (): Scene2DSnapshot => ({
    simulationTick,
    disposed,
    camera: { ...camera },
    player: {
      x: px,
      y: py,
      width: pw,
      height: ph,
      vx: pvx,
      vy: pvy,
      grounded,
      facingLeft,
      state: latestPose.state,
      hitboxActive: latestPose.hitboxActive,
      invulnerable: latestPose.invulnerable,
      hp: runtimeEntity.hp,
    },
    actors: actors.map((a) => ({ ...a })),
    overlaps: latestOverlaps.slice(),
    hazardHits: latestHazardHits.slice(),
    lifecycleSnapshot: lifecycle.getSnapshot(),
  });

  const stepOne = (dtSec: number, nowMs: number) => {
    simulationTick += 1;
    input.getMoveVector(moveOut);
    if (moveOut.x < -0.05) facingLeft = true;
    else if (moveOut.x > 0.05) facingLeft = false;

    const wantAttack =
      input.consumePressed('combat.attack') || input.consumePressed('attack');
    const wantDodge =
      input.consumePressed('combat.dash') || input.consumePressed('dodge');
    const sprint = input.isHeld('sprint');

    pvx = moveOut.x * moveSpeed * (sprint ? 1.45 : 1);

    if (grounded) {
      coyoteRemaining = coyoteWindowSec;
    } else {
      coyoteRemaining = Math.max(0, coyoteRemaining - dtSec);
    }

    if (
      coyoteRemaining > 0 &&
      (input.consumeBufferedPressed('jump', nowMs, jumpBufferMs) ||
        input.consumeBufferedPressed('move.up', nowMs, jumpBufferMs))
    ) {
      pvy = -jumpSpeed;
      grounded = false;
      coyoteRemaining = 0;
      movementEngine.requestState(runtimeEntity, 'jump_start', true);
    }

    if (wantDodge && runtimeEntity.stamina >= 15) {
      movementEngine.requestState(runtimeEntity, 'dodge_roll', true);
    } else if (wantAttack) {
      movementEngine.requestState(runtimeEntity, grounded ? 'attack_light_1' : 'attack_air', true);
    }

    pvy = Math.min(1200, pvy + gravity * dtSec);
    const dx = pvx * dtSec;
    const dy = pvy * dtSec;

    if (config.tilemap) {
      const box: Aabb2D = { minX: px, minY: py, maxX: px + pw, maxY: py + ph };
      const solved = resolveAabbVsTilemap(config.tilemap, box, dx, dy);
      px = solved.box.minX;
      py = solved.box.minY;
      if (solved.collidedX) pvx = 0;
      if (solved.grounded) {
        pvy = 0;
        grounded = true;
      } else {
        grounded = false;
        if (solved.hitCeiling && pvy < 0) pvy = 0;
      }
      latestHazardHits = solved.hazardHits;
    } else {
      px += dx;
      py += dy;
      const floorY = viewportHeight - ph;
      if (py >= floorY) {
        py = floorY;
        pvy = 0;
        grounded = true;
      } else {
        grounded = false;
      }
      latestHazardHits = [];
    }

    for (const actor of actors) {
      actor.x += actor.vx * dtSec;
      actor.y += actor.vy * dtSec;
    }

    runtimeEntity.grounded = grounded;
    movementEngine.step(runtimeEntity, dtSec, {
      moveX: moveOut.x,
      moveZ: 0,
      sprint,
    });
    if (!grounded && runtimeEntity.currentState !== 'jump_start' && runtimeEntity.currentState !== 'attack_air') {
      if (pvy < 0) {
        movementEngine.requestState(runtimeEntity, 'jump_start');
      } else {
        movementEngine.requestState(runtimeEntity, 'fall_loop');
      }
    }

    latestPose = animator.resolvePose(
      runtimeEntity.currentState,
      runtimeEntity.stateElapsedSec,
      facingLeft
    );

    // Broadphase + exact strict AABB overlap detection across player (id=0) & actors (id=1..N)
    broadphase.clear();
    broadphase.setBody(0, px, py, px + pw, py + ph);
    const boxes: Aabb2D[] = [{ minX: px, minY: py, maxX: px + pw, maxY: py + ph }];
    const ids: string[] = ['player'];
    for (let i = 0; i < actors.length; i += 1) {
      const act = actors[i]!;
      const b: Aabb2D = { minX: act.x, minY: act.y, maxX: act.x + act.width, maxY: act.y + act.height };
      broadphase.setBody(i + 1, b.minX, b.minY, b.maxX, b.maxY);
      boxes.push(b);
      ids.push(act.id);
    }
    const pairCount = broadphase.computePairs(true);
    const nextOverlaps: Array<{ aId: string; bId: string }> = [];
    for (let k = 0; k < pairCount; k += 1) {
      const ia = broadphase.pairA[k]!;
      const ib = broadphase.pairB[k]!;
      if (aabbOverlapsStrict(boxes[ia]!, boxes[ib]!)) {
        nextOverlaps.push({ aId: ids[ia]!, bId: ids[ib]! });
      }
    }
    latestOverlaps = nextOverlaps;

    camera = updateCamera2D(
      camera,
      { x: px + pw * 0.5, y: py + ph * 0.5 },
      dtSec,
      {
        viewportWidth,
        viewportHeight,
        bounds: worldBounds,
      }
    );
  };

  return {
    input,
    lifecycle,

    step(frameDeltaMs: number, nowMs = Date.now()): Scene2DSnapshot {
      if (disposed) return buildSnapshot();
      const dtSec = Number.isFinite(frameDeltaMs) ? Math.max(0, frameDeltaMs) / 1000 : 0;
      clock.tick(
        nowMs,
        (fixedDt) => {
          stepOne(fixedDt, nowMs);
        },
        dtSec
      );
      return buildSnapshot();
    },

    render(ctx, overrides) {
      const tileAtlas = overrides?.tileAtlas ?? config.tileAtlas ?? null;
      const playerAtlas = overrides?.playerAtlas ?? config.playerAtlas ?? null;

      let tileMetrics: TilemapRenderMetrics2D | null = null;
      if (config.tilemap && tileAtlas) {
        tileMetrics = renderTilemap2D(ctx, config.tilemap, tileAtlas, {
          viewportWidth,
          viewportHeight,
          cameraX: camera.x,
          cameraY: camera.y,
          zoom: camera.zoom,
          simulationTick,
        });
      }

      const entities: CommandSceneEntity[] = actors.map((act) => ({
        id: act.id,
        x: act.x + act.width * 0.5,
        y: act.y + act.height * 0.5,
        width: act.width,
        height: act.height,
        color: act.color,
        kind: act.kind,
        layer: act.layer,
      }));

      entities.push({
        id: 'player',
        x: px + pw * 0.5 + latestPose.offsetX,
        y: py + ph * 0.5 + latestPose.offsetY,
        width: pw,
        height: ph,
        color: '#22c55e',
        kind: 'player',
        layer: 5,
        scaleX: latestPose.scaleX,
        scaleY: latestPose.scaleY,
        rotationDeg: latestPose.rotationDeg,
        flipX: latestPose.flipX,
        tintFlashColor: latestPose.hitboxActive ? '#fde047' : undefined,
        tintFlashAlpha: latestPose.hitboxActive ? 0.35 : 0,
        ...(playerAtlas ? { image: playerAtlas, sourceRect: latestPose.sourceRect } : {}),
        ...(latestPose.spriteSheet ? { spriteSheet: latestPose.spriteSheet } : {}),
      });

      const sceneMetrics = renderCommandScene2D(ctx, {
        width: viewportWidth,
        height: viewportHeight,
        mode,
        backgroundColor: config.tilemap && tileAtlas ? 'transparent' : (config.backgroundColor ?? '#080c14'),
        cameraX: camera.x,
        cameraY: camera.y,
        zoom: camera.zoom,
        simulationTick,
        entities,
      });

      return { tileMetrics, sceneMetrics };
    },

    getSnapshot(): Scene2DSnapshot {
      return buildSnapshot();
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      scope.dispose();
      for (const item of lifecycle.getSnapshot().items) {
        lifecycle.release(item.handle);
      }
    },
  };
}
