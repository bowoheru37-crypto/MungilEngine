import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BOWO_PLAYER_ATTACK_ANIMATION_SECONDS,
  BOWO_PLAYER_JUMP_FLIGHT_SECONDS,
  BOWO_PLAYER_JUMP_INITIAL_VELOCITY,
  BOWO_WORLD_GRAVITY,
  clearBowoEvents,
  createInitialBowoWorld,
  getBowoActionAnimationElapsedMs,
  stepBowoWorld,
  type BowoInputState,
} from './bowoSim.ts';
import {
  createMungilAudioBus,
  dispatchBowoAudioEvents,
} from '../engine/audio.ts';
import {
  alignEntitiesToSelectedAxis,
  alignEntityToStage,
  distributeEntitiesHorizontally,
  normalizeGridSize,
  snapAllEntitiesToGrid,
  snapEntityToGrid,
  snapScalarToGrid,
} from './inspectorGrid.ts';
import { createPhysicsConfig } from '../engine/engineCore.ts';
import type { SceneEntityNode } from '../engine/types.ts';

function idleInput(overrides: Partial<BowoInputState> = {}): BowoInputState {
  return {
    moveX: 0,
    moveY: 0,
    attackPressed: false,
    dashPressed: false,
    healPressed: false,
    jumpPressed: false,
    ...overrides,
  };
}

function createMockAudioContextHarness() {
  const scheduledOscs: Array<{
    type: OscillatorType;
    startFreq: number | null;
    rampFreq: number | null;
    startAt: number | null;
    stopAt: number | null;
  }> = [];

  const createParam = (initial = 0) => {
    const ops: Array<{ op: string; val: number; t: number }> = [];
    return {
      value: initial,
      ops,
      setValueAtTime(val: number, t: number) {
        ops.push({ op: 'set', val, t });
      },
      exponentialRampToValueAtTime(val: number, t: number) {
        ops.push({ op: 'exp', val, t });
      },
      setTargetAtTime(val: number, t: number) {
        ops.push({ op: 'target', val, t });
      },
    };
  };

  const mockCtx = {
    currentTime: 10,
    sampleRate: 48000,
    state: 'running' as AudioContextState,
    destination: {},
    async resume() {
      this.state = 'running';
    },
    async suspend() {
      this.state = 'suspended';
    },
    async close() {
      this.state = 'closed';
    },
    createGain() {
      return {
        gain: createParam(1),
        connect() {},
        disconnect() {},
      };
    },
    createDynamicsCompressor() {
      return {
        threshold: createParam(-16),
        knee: createParam(18),
        ratio: createParam(6),
        attack: createParam(0.005),
        release: createParam(0.14),
        connect() {},
        disconnect() {},
      };
    },
    createOscillator() {
      const freqParam = createParam(440);
      const record: (typeof scheduledOscs)[number] = {
        type: 'sine',
        startFreq: null,
        rampFreq: null,
        startAt: null,
        stopAt: null,
      };
      return {
        set type(v: OscillatorType) {
          record.type = v;
        },
        get type() {
          return record.type;
        },
        frequency: freqParam,
        onended: null as null | (() => void),
        connect() {},
        disconnect() {},
        start(t = 0) {
          record.startFreq = freqParam.ops.find((o) => o.op === 'set')?.val ?? null;
          record.rampFreq = freqParam.ops.find((o) => o.op === 'exp')?.val ?? null;
          record.startAt = t;
          scheduledOscs.push(record);
        },
        stop(t = 0) {
          record.stopAt = t;
        },
      };
    },
  };

  return {
    scheduledOscs,
    ctx: mockCtx as unknown as AudioContext,
  };
}

test('bowoSim emits jump, enemyHit, and coin audio events and resolves hop physics cleanly', () => {
  const world = createInitialBowoWorld({ status: 'playing', level: 1 });
  assert.equal(world.player.grounded, true);
  assert.equal(world.player.jumpZ, 0);

  // Trigger jump
  stepBowoWorld(world, 0.016, idleInput({ jumpPressed: true }));
  assert.equal(world.events.jump, true);
  assert.equal(world.player.grounded, false);
  assert.ok(world.player.jumpZ > 0);

  // Mid-air overlapping an enemy should not apply ground contact damage while jumpZ >= 16
  const enemy = world.enemies[0]!;
  for (let i = 0; i < 6; i++) {
    clearBowoEvents(world.events);
    stepBowoWorld(world, 0.016, idleInput());
  }
  assert.ok(world.player.jumpZ >= 16);
  const hpBeforeAirPass = world.player.hp;
  world.player.x = enemy.x;
  world.player.y = enemy.y;
  stepBowoWorld(world, 0.016, idleInput());
  assert.equal(world.player.hp, hpBeforeAirPass);

  // Step until landing settles back to grounded === true
  for (let i = 0; i < 60 && !world.player.grounded; i++) {
    stepBowoWorld(world, 0.016, idleInput());
  }
  assert.equal(world.player.grounded, true);
  assert.equal(world.player.jumpZ, 0);

  // Trigger enemy strike -> both slash and enemyHit fire
  clearBowoEvents(world.events);
  world.player.attackCd = 0;
  world.player.facing = 1;
  world.player.x = enemy.x - 18;
  world.player.y = enemy.y;
  stepBowoWorld(world, 0.016, idleInput({ attackPressed: true }));
  assert.equal(world.events.slash, true);
  assert.equal(world.events.enemyHit, true);

  // Step past 45ms hitstop pause, then trigger shard pickup -> both shard and coin fire
  for (let i = 0; i < 4; i++) {
    stepBowoWorld(world, 0.016, idleInput());
  }
  clearBowoEvents(world.events);
  const shard = world.shards.find((s) => s.kind === 'shard')!;
  world.player.x = shard.x;
  world.player.y = shard.y;
  stepBowoWorld(world, 0.016, idleInput());
  assert.equal(world.events.shard, true);
  assert.equal(world.events.coin, true);
});

test('MungilAudioBus synthesizes procedural Web Audio SFX for jump, enemyHit, and coin without cross-channel throttling', () => {
  const { ctx, scheduledOscs } = createMockAudioContextHarness();
  const bus = createMungilAudioBus({ audioContextFactory: () => ctx });
  bus.unlock();

  bus.playJump();
  assert.equal(scheduledOscs.length, 2);
  assert.ok(scheduledOscs[0]!.rampFreq! > scheduledOscs[0]!.startFreq!); // ascending pitch sweep

  const beforeEnemyHit = scheduledOscs.length;
  bus.playEnemyHit(false);
  assert.equal(scheduledOscs.length - beforeEnemyHit, 2);
  assert.equal(scheduledOscs[beforeEnemyHit]!.type, 'sawtooth');

  const beforeCoin = scheduledOscs.length;
  bus.playCoin();
  assert.equal(scheduledOscs.length - beforeCoin, 2);
  assert.ok(scheduledOscs[beforeCoin + 1]!.startAt! > scheduledOscs[beforeCoin]!.startAt!);

  // Dispatching jump + slash + enemyHit + coin in the same frame must fire all channels cleanly
  scheduledOscs.length = 0;
  // Advance past channel cooldown gaps for slash/jump/enemyHit/coin
  const originalNow = performance.now.bind(performance);
  let fakeNow = originalNow() + 250;
  performance.now = () => fakeNow;
  try {
    fakeNow += 200;
    dispatchBowoAudioEvents(
      bus,
      {
        slash: true,
        hit: false,
        heavyHit: false,
        enemyHit: true,
        jump: true,
        dash: false,
        heal: false,
        shard: true,
        coin: true,
        potion: false,
        gateOpened: false,
        levelUp: false,
        victory: false,
        gameover: false,
      },
      1
    );
    // jump (2) + slash (1) + enemyHit (2) + coin (2) = 7 oscillators
    assert.equal(scheduledOscs.length, 7);

    // Muted bus suppresses all new tone scheduling
    bus.setMuted(true);
    const afterMuteCount = scheduledOscs.length;
    fakeNow += 200;
    bus.playJump();
    bus.playEnemyHit(true);
    bus.playCoin();
    assert.equal(scheduledOscs.length, afterMuteCount);
  } finally {
    performance.now = originalNow;
    bus.dispose();
  }
});

test('inspectorGrid helpers snap coordinates, align entities to stage anchors, and distribute cleanly', () => {
  assert.equal(normalizeGridSize(0), 16);
  assert.equal(normalizeGridSize(NaN), 16);
  assert.equal(normalizeGridSize(32.4), 32);
  assert.equal(normalizeGridSize(1000), 256);

  assert.equal(snapScalarToGrid(19, 16), 16);
  assert.equal(snapScalarToGrid(Number.NaN, 16), 0);
  assert.equal(snapScalarToGrid(25, 16), 32);
  assert.equal(snapScalarToGrid(-50, 16), 0);
  assert.equal(snapScalarToGrid(1200, 16), 960);

  const sampleEntities: SceneEntityNode[] = [
    {
      id: 'player',
      name: 'Bowo',
      kind: 'player',
      x: 103,
      y: 267,
      scale: 1,
      rotationDeg: 0,
      visible: true,
      physics: createPhysicsConfig('Default', 'capsule', { width: 28, height: 40, radius: 15 }),
    },
    {
      id: 'enemy_1',
      name: 'Slime 1',
      kind: 'enemy',
      x: 411,
      y: 118,
      scale: 1,
      rotationDeg: 0,
      visible: true,
      physics: createPhysicsConfig('Bouncy', 'circle', { width: 30, height: 30, radius: 16 }),
    },
    {
      id: 'zone_1',
      name: 'Ice Floor',
      kind: 'trigger',
      x: 363,
      y: 233,
      scale: 1,
      rotationDeg: 0,
      visible: true,
      physics: createPhysicsConfig('Slippery', 'aabb', { width: 190, height: 96, radius: 48 }),
    },
  ];

  const snapped = snapEntityToGrid(sampleEntities[0]!, 16);
  assert.equal(snapped.x, 96);
  assert.equal(snapped.y, 272);

  const snappedAll = snapAllEntitiesToGrid(sampleEntities, 32);
  assert.deepEqual(
    snappedAll.map((e) => [e.x, e.y]),
    [
      [96, 256],
      [416, 128],
      [352, 224],
    ]
  );

  const centered = alignEntityToStage(sampleEntities[0]!, 'center-x', 16);
  assert.equal(centered.x, 480);

  const topLeft = alignEntityToStage(
    alignEntityToStage(sampleEntities[0]!, 'left'),
    'top'
  );
  assert.equal(topLeft.x, 14); // width/2 = 14
  assert.equal(topLeft.y, 20); // height/2 = 20

  const distributed = distributeEntitiesHorizontally(sampleEntities, 16);
  assert.ok(distributed[0]!.x < distributed[2]!.x);
  assert.ok(distributed[2]!.x < distributed[1]!.x);
  for (const e of distributed) {
    assert.equal(e.x % 16, 0);
  }

  const alignedY = alignEntitiesToSelectedAxis(sampleEntities, 'player', 'y', 16);
  assert.ok(alignedY.every((e) => e.y === 272));
});


test('Bowo action-local animation clocks restart one-shot clips and follow fixed-step simulation progress', () => {
  const attackDuration = BOWO_PLAYER_ATTACK_ANIMATION_SECONDS;
  assert.equal(
    getBowoActionAnimationElapsedMs({ jumpVz: BOWO_PLAYER_JUMP_INITIAL_VELOCITY, slashAnimSec: attackDuration }, 'attack'),
    0,
  );
  assert.equal(
    getBowoActionAnimationElapsedMs({ jumpVz: 0, slashAnimSec: attackDuration / 2 }, 'attack'),
    attackDuration * 500,
  );
  assert.equal(
    getBowoActionAnimationElapsedMs({ jumpVz: 0, slashAnimSec: 0 }, 'attack'),
    attackDuration * 1000,
  );
  assert.equal(
    getBowoActionAnimationElapsedMs({ jumpVz: 0, slashAnimSec: attackDuration * 2 }, 'attack'),
    0,
    'attack progress is clamped when the countdown is above its initial value',
  );

  const initialJumpVelocity = BOWO_PLAYER_JUMP_INITIAL_VELOCITY;
  assert.equal(
    getBowoActionAnimationElapsedMs({ jumpVz: initialJumpVelocity, slashAnimSec: 0 }, 'jump'),
    0,
  );
  const halfFlightVelocity = initialJumpVelocity - BOWO_WORLD_GRAVITY * (BOWO_PLAYER_JUMP_FLIGHT_SECONDS / 2);
  const halfFlightElapsed = getBowoActionAnimationElapsedMs(
    { jumpVz: halfFlightVelocity, slashAnimSec: 0 },
    'jump',
  );
  assert.ok(Math.abs(halfFlightElapsed - BOWO_PLAYER_JUMP_FLIGHT_SECONDS * 500) < 1e-9);
  assert.equal(
    getBowoActionAnimationElapsedMs({ jumpVz: -initialJumpVelocity, slashAnimSec: 0 }, 'jump'),
    BOWO_PLAYER_JUMP_FLIGHT_SECONDS * 1000,
    'jump progress is clamped at the end of the simulated flight',
  );

  const world = createInitialBowoWorld({ status: 'playing', level: 1 });
  stepBowoWorld(world, 0.016, idleInput({ attackPressed: true }));
  assert.ok(world.player.slashAnimSec > 0);
  const firstAttackProgress = getBowoActionAnimationElapsedMs(world.player, 'attack');
  assert.equal(firstAttackProgress, 0, 'a newly triggered attack starts at its first frame');
  stepBowoWorld(world, 0.016, idleInput());
  assert.ok(getBowoActionAnimationElapsedMs(world.player, 'attack') > firstAttackProgress);

  world.player.slashAnimSec = BOWO_PLAYER_ATTACK_ANIMATION_SECONDS;
  assert.equal(
    getBowoActionAnimationElapsedMs(world.player, 'attack'),
    0,
    'a newly triggered attack returns to its first frame regardless of time since asset binding',
  );
  stepBowoWorld(world, 0.016, idleInput({ jumpPressed: true }));
  assert.ok(world.player.jumpVz < initialJumpVelocity);
  const firstJumpProgress = getBowoActionAnimationElapsedMs(world.player, 'jump');
  assert.ok(firstJumpProgress > 0 && firstJumpProgress < 32);
});
