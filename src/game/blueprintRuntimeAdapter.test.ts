import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCompleteGameBlueprint } from '../engine/generators.ts';
import { stepBowoWorld } from './bowoSim.ts';
import { createPlayableWorldFromBlueprint } from './blueprintRuntimeAdapter.ts';
import { buildPromptPlayableGame, runPromptPlayableSmokeTest } from './promptPlayableFactory.ts';
import { validateExecutableAssetGraph } from '../engine/gameProductionCompiler.ts';

function makeBlueprint() {
  return generateCompleteGameBlueprint(
    20261212,
    'A lantern courier explores a frozen ruin, fights shadow sentinels, gathers light fragments and opens the final gate.',
    undefined,
    { DimensionMode: '2D', ArtStyle: 'pixel_art' },
    0,
  );
}

test('prompt blueprint is materialized into a playable world with prompt-authored enemies and terrain', () => {
  const blueprint = makeBlueprint();
  const world = createPlayableWorldFromBlueprint(blueprint);
  const expectedEnemies = blueprint.prefabs.filter((item) => item.kind === 'enemy' && item.visible);
  const expectedTerrain = blueprint.prefabs.filter((item) =>
    (item.kind === 'platform' || item.kind === 'trigger') && item.visible
  );

  assert.equal(world.title, blueprint.title);
  assert.equal(world.styleId, blueprint.styleId);
  assert.equal(world.status, 'playing');
  assert.equal(world.enemies.length, expectedEnemies.length);
  assert.equal(world.zones.length, expectedTerrain.length);
  assert.ok(world.shardsTarget >= 4 && world.shardsTarget <= 9);
  assert.equal(world.shards.filter((item) => item.kind === 'shard').length, world.shardsTarget);
  assert.ok(world.enemies.every((enemy) => Number.isFinite(enemy.x) && Number.isFinite(enemy.y)));
});

test('prompt-created runtime accepts movement and combat input in fixed simulation steps', () => {
  const world = createPlayableWorldFromBlueprint(makeBlueprint());
  const startX = world.player.x;
  for (let tick = 0; tick < 30; tick++) {
    stepBowoWorld(world, 1 / 60, {
      moveX: 1,
      moveY: 0,
      attackPressed: false,
      dashPressed: false,
      healPressed: false,
    });
  }
  assert.notEqual(world.player.x, startX);

  const target = world.enemies[0];
  assert.ok(target);
  target.x = world.player.x + 20;
  target.y = world.player.y;
  const beforeHp = target.hp;
  stepBowoWorld(world, 1 / 60, {
    moveX: 0,
    moveY: 0,
    attackPressed: true,
    dashPressed: false,
    healPressed: false,
  });
  assert.ok(target.hp < beforeHp);
});

test('prompt-created game can complete all three playable chapters through objective gates', () => {
  const world = createPlayableWorldFromBlueprint(makeBlueprint());
  for (const enemy of world.enemies) enemy.dead = true;

  for (let chapter = 1; chapter <= 3; chapter++) {
    for (const pickup of world.shards.filter((item) => item.kind === 'shard')) {
      world.player.x = pickup.x;
      world.player.y = pickup.y;
      stepBowoWorld(world, 1 / 60, {
        moveX: 0,
        moveY: 0,
        attackPressed: false,
        dashPressed: false,
        healPressed: false,
      });
    }
    assert.equal(world.shardsCollected, world.shardsTarget);
    assert.equal(world.gateOpen, true);
    world.player.x = world.gateX;
    world.player.y = world.gateY;
    stepBowoWorld(world, 1 / 60, {
      moveX: 0,
      moveY: 0,
      attackPressed: false,
      dashPressed: false,
      healPressed: false,
    });

    if (chapter < 3) {
      assert.equal(world.level, chapter + 1);
      assert.equal(world.status, 'playing');
      for (const enemy of world.enemies) enemy.dead = true;
    }
  }
  assert.equal(world.status, 'victory');
});

test('Indonesian prompt compiles through Multi-Agent production planning into an immediately playable cross-platform 2D game', () => {
  const prompt = 'Buat game platformer 2D tentang kurir lentera yang menjelajahi reruntuhan beku, melawan penjaga bayangan, mengumpulkan pecahan cahaya, dan membuka gerbang terakhir.';
  const build = buildPromptPlayableGame({
    prompt,
    seed: 20261212,
    variationSalt: 27,
    context: { DimensionMode: '2D', ArtStyle: 'pixel_art' },
  });

  assert.equal(build.status, 'ready_to_play');
  assert.equal(build.prompt, prompt);
  assert.equal(build.blueprint.gameSpecV2?.meta.originalPrompt, prompt);
  assert.equal(build.adaptiveGamePlan.decisions.dimension, '2D');
  assert.equal(build.adaptiveGamePlan.decisions.platform, 'cross_platform');
  assert.equal(build.productionCompile.adaptiveGamePlan.decisions.platform, 'cross_platform');
  assert.equal(build.productionCompile.status, 'assets_pending');
  assert.deepEqual(validateExecutableAssetGraph(build.productionCompile.assetGraph), []);
  assert.ok(build.productionCompile.promptTasks.length > 0);
  assert.ok(build.readiness.plannedAssetCount > 0);
  assert.equal(build.readiness.playableNow, true);
  assert.deepEqual(build.readiness.controlsReady, ['touch', 'keyboard', 'standard-gamepad']);
  assert.equal(build.world.status, 'playing');
  assert.equal(build.world.title, build.blueprint.title);
  assert.ok(build.world.enemies.length > 0);
  assert.ok(build.world.zones.length > 0);
  assert.ok(build.world.shardsTarget >= 4);
  assert.ok(build.preBuildValidation.totalCount > 0);
});

test('prompt-to-playable factory runtime responds to movement and combat simulation steps', () => {
  const build = buildPromptPlayableGame({
    prompt: 'A 2D action platformer about a lantern courier fighting shadow enemies and collecting light shards.',
    seed: 811,
    variationSalt: 0,
    context: { DimensionMode: '2.5D', ArtStyle: 'pixel_art' },
  });
  const world = build.world;
  const startX = world.player.x;

  for (let tick = 0; tick < 24; tick += 1) {
    stepBowoWorld(world, 1 / 60, {
      moveX: 1,
      moveY: 0,
      attackPressed: false,
      dashPressed: false,
      healPressed: false,
    });
  }
  assert.notEqual(world.player.x, startX);

  const target = world.enemies[0];
  assert.ok(target);
  target.x = world.player.x + 18;
  target.y = world.player.y;
  const previousHp = target.hp;
  stepBowoWorld(world, 1 / 60, {
    moveX: 0,
    moveY: 0,
    attackPressed: true,
    dashPressed: false,
    healPressed: false,
  });
  assert.ok(target.hp < previousHp);
  assert.equal(build.readiness.dimension, '2.5D');
});

test('prompt-to-playable factory rejects empty prompts, out-of-range seeds, and unsupported 3D blueprint runtime', () => {
  assert.throws(() => buildPromptPlayableGame({ prompt: '   ', seed: 1 }), /PROMPT_REQUIRED/);
  assert.throws(() => buildPromptPlayableGame({ prompt: 'A game', seed: -1 }), /SEED_OUT_OF_RANGE/);
  assert.throws(() => buildPromptPlayableGame({
    prompt: 'A 3D action game',
    seed: 1,
    context: { DimensionMode: '3D', ArtStyle: 'pixel_art' },
  }), /THREE_D_BLUEPRINT_RUNTIME_NOT_CONNECTED/);
});

test('blueprintRuntimeAdapter clamps NaN, Infinity, and negative physics metadata on player, enemies, and zones', () => {
  const blueprint = makeBlueprint();
  const mutated = {
    ...blueprint,
    prefabs: blueprint.prefabs.map((prefab, index) => {
      if (prefab.kind === 'player' || (prefab.kind === 'enemy' && index % 2 === 0) || prefab.kind === 'platform') {
        return {
          ...prefab,
          x: Number.NaN,
          y: Number.POSITIVE_INFINITY,
          physics: {
            ...prefab.physics,
            mass: Number.NaN,
            restitution: 99,
            friction: -5,
            gravityScale: Number.POSITIVE_INFINITY,
            linearDamping: -0.5,
            width: -200,
            height: 99999,
            radius: Number.NEGATIVE_INFINITY,
          },
        };
      }
      return prefab;
    }),
  };

  const world = createPlayableWorldFromBlueprint(mutated);
  assert.ok(Number.isFinite(world.player.x) && Number.isFinite(world.player.y));
  for (const enemy of world.enemies) {
    assert.ok(Number.isFinite(enemy.x) && Number.isFinite(enemy.y));
    assert.ok(enemy.physics);
    assert.ok(enemy.physics.mass >= 0.1 && enemy.physics.mass <= 100);
    assert.ok(enemy.physics.restitution >= 0 && enemy.physics.restitution <= 1);
    assert.ok(enemy.physics.friction >= 0 && enemy.physics.friction <= 1);
    assert.ok(enemy.physics.gravityScale >= 0 && enemy.physics.gravityScale <= 4);
    assert.ok(enemy.physics.linearDamping >= 0 && enemy.physics.linearDamping <= 1);
    assert.ok(enemy.physics.width >= 8 && enemy.physics.width <= 512);
    assert.ok(enemy.physics.height >= 8 && enemy.physics.height <= 512);
    assert.ok(enemy.physics.radius >= 4 && enemy.physics.radius <= 256);
  }
  for (const zone of world.zones) {
    assert.ok(zone.w >= 48 && zone.w <= 320);
    assert.ok(zone.h >= 28 && zone.h <= 180);
    assert.ok(zone.physics);
    assert.ok(zone.physics.mass >= 0.1 && zone.physics.mass <= 100);
    assert.ok(zone.physics.radius >= 4 && zone.physics.radius <= 256);
  }
});

test('prompt-to-playable build passes a bounded deterministic gameplay smoke test without mutating the source world', () => {
  const build = buildPromptPlayableGame({
    prompt: 'A lantern guardian protects an ancient island shrine from shadow sentinels.',
    seed: 20261223,
    context: { DimensionMode: '2D', ArtStyle: 'pixel_art' },
  });
  const sourceBefore = JSON.stringify(build.world);
  assert.equal(build.gameplaySmokeTest.passed, true, build.gameplaySmokeTest.failures.join(', '));
  assert.equal(build.gameplaySmokeTest.simulatedFrames, 30);
  assert.equal(build.gameplaySmokeTest.mediaArtifactBytesVerified, false);
  assert.equal(JSON.stringify(build.world), sourceBefore);
});

test('prompt gameplay smoke test rejects a non-finite generated player state', () => {
  const build = buildPromptPlayableGame({
    prompt: 'A small forest adventure with a lantern hero.',
    seed: 20261224,
    context: { DimensionMode: '2D', ArtStyle: 'pixel_art' },
  });
  const malformed = {
    ...build.world,
    player: { ...build.world.player, x: Number.NaN },
  };
  const report = runPromptPlayableSmokeTest(malformed);
  assert.equal(report.passed, false);
  assert.ok(report.failures.includes('PLAYER_STATE_INVALID'));
});
