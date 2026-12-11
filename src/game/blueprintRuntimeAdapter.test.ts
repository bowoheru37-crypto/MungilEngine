import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCompleteGameBlueprint } from '../engine/generators.ts';
import { stepBowoWorld } from './bowoSim.ts';
import { createPlayableWorldFromBlueprint } from './blueprintRuntimeAdapter.ts';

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
