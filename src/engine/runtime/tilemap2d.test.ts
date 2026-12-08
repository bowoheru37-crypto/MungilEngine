import assert from 'node:assert/strict';
import test from 'node:test';
import { renderTilemap2D, type Tilemap2D } from './tilemap2d';

function context() {
  const calls: Array<{ args: unknown[]; alpha: number }> = [];
  let alpha = 1;
  const stack: number[] = [];
  const ctx = {
    get globalAlpha() { return alpha; },
    set globalAlpha(value: number) { alpha = value; },
    save() { stack.push(alpha); },
    restore() { alpha = stack.pop() ?? 1; },
    drawImage(...args: unknown[]) { calls.push({ args, alpha }); },
  } as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

const map: Tilemap2D = {
  width: 4, height: 3, tileWidth: 16, tileHeight: 16,
  atlasColumns: 2, atlasRows: 2,
  layers: [{ id: 'ground', tiles: [1, 2, 0, 4, 1, 1, 1, 1, 1, 1, 1, 1], opacity: 0.5 }],
};

test('tilemap draws visible non-empty tiles with atlas source rectangles', () => {
  const { ctx, calls } = context();
  const atlas = {} as CanvasImageSource;
  const result = renderTilemap2D(ctx, map, atlas, { viewportWidth: 32, viewportHeight: 16 });
  assert.equal(result.visibleCells, 2);
  assert.equal(result.renderedTiles, 2);
  assert.equal(result.drawCalls, 2);
  assert.equal(calls[0]?.args[1], 0);
  assert.equal(calls[0]?.args[2], 0);
  assert.equal(calls[1]?.args[1], 16);
  assert.equal(calls[1]?.alpha, 0.5);
});

test('tilemap culls offscreen cells and applies camera zoom and parallax', () => {
  const { ctx, calls } = context();
  const result = renderTilemap2D(ctx, map, {} as CanvasImageSource, {
    viewportWidth: 16, viewportHeight: 16, cameraX: 16, cameraY: 0, zoom: 2,
  });
  assert.equal(result.visibleCells, 1);
  assert.equal(result.renderedTiles, 1);
  assert.equal(calls[0]?.args[5], 0);
  assert.equal(calls[0]?.args[7], 32);
});

test('tilemap skips invalid tile IDs and rejects oversized or malformed maps', () => {
  const { ctx } = context();
  const invalid: Tilemap2D = {
    ...map,
    layers: [{ id: 'bad', tiles: [-1, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }],
  };
  const result = renderTilemap2D(ctx, invalid, {} as CanvasImageSource, { viewportWidth: 32, viewportHeight: 16 });
  assert.equal(result.skippedTiles, 2);
  assert.deepEqual(
    renderTilemap2D(ctx, map, {} as CanvasImageSource, { viewportWidth: 1, viewportHeight: 1, maxCells: 2 }),
    { drawCalls: 0, renderedTiles: 0, skippedTiles: 0, visibleCells: 0 }
  );
});

import {
  getTileAtWorldPos,
  renderTilemap2D,
  resolveAabbVsTilemap,
  resolveAnimatedTileId,
  type Tilemap2D,
} from './tilemap2d';

test('hidden layers are not visited and malformed layer lengths are ignored', () => {
  const { ctx } = context();
  const hidden: Tilemap2D = {
    ...map,
    layers: [
      { id: 'hidden', tiles: map.layers[0]!.tiles, visible: false },
      { id: 'bad-length', tiles: [1] },
    ],
  };
  assert.deepEqual(
    renderTilemap2D(ctx, hidden, {} as CanvasImageSource, { viewportWidth: 64, viewportHeight: 48 }),
    { drawCalls: 0, renderedTiles: 0, skippedTiles: 0, visibleCells: 0 }
  );
});

test('animated tiles cycle deterministically with simulationTick in both query and render', () => {
  const animMap: Tilemap2D = {
    width: 2,
    height: 1,
    tileWidth: 16,
    tileHeight: 16,
    atlasColumns: 4,
    atlasRows: 1,
    layers: [
      {
        id: 'water',
        tiles: [1, 0],
        animatedTiles: { 1: [1, 2, 3] },
        animationPeriodTicks: 4,
      },
    ],
  };
  assert.equal(resolveAnimatedTileId(animMap.layers[0]!, 1, 0), 1);
  assert.equal(resolveAnimatedTileId(animMap.layers[0]!, 1, 4), 2);
  assert.equal(resolveAnimatedTileId(animMap.layers[0]!, 1, 9), 3);

  const hit = getTileAtWorldPos(animMap, 4, 4, 0, 8);
  assert.equal(hit?.tileId, 3);

  const { ctx, calls } = context();
  renderTilemap2D(ctx, animMap, {} as CanvasImageSource, {
    viewportWidth: 32,
    viewportHeight: 16,
    simulationTick: 4,
  });
  assert.equal(calls[0]?.args[1], 16); // tile ID 2 -> sx = 1 * 16
});

test('resolveAabbVsTilemap enforces solid walls, one-way platforms, and hazard hits', () => {
  // 4x3 grid of 16x16 tiles:
  // row 0: empty
  // row 1: col 1 one-way platform (id 2), col 2 spike hazard (id 3)
  // row 2: solid floor everywhere (id 1), col 3 solid wall extends up to row 1
  const physicsMap: Tilemap2D = {
    width: 4,
    height: 3,
    tileWidth: 16,
    tileHeight: 16,
    atlasColumns: 4,
    atlasRows: 1,
    layers: [
      { id: 'solid', collidable: true, tiles: [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1] },
      { id: 'platforms', collidable: true, oneWay: true, tiles: [0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0] },
      { id: 'hazards', hazard: true, tiles: [0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0] },
    ],
  };

  // Horizontal move right into wall at col 3 (x = 48) stops cleanly at x = 48
  const wallHit = resolveAabbVsTilemap(
    physicsMap,
    { minX: 34, minY: 20, maxX: 46, maxY: 31 },
    10,
    0
  );
  assert.equal(wallHit.collidedX, true);
  assert.equal(wallHit.box.maxX, 48);
  assert.ok(wallHit.hazardHits.some((h) => h.col === 2 && h.row === 1 && h.tileId === 3));

  // Jumping upward through one-way platform at y=16 does not block upward motion
  const jumpThrough = resolveAabbVsTilemap(
    physicsMap,
    { minX: 18, minY: 18, maxX: 28, maxY: 30 },
    0,
    -8
  );
  assert.equal(jumpThrough.collidedY, false);
  assert.equal(jumpThrough.box.minY, 10);

  // Falling downward onto one-way platform top (y = 16) lands solidly
  const landTop = resolveAabbVsTilemap(
    physicsMap,
    { minX: 18, minY: 4, maxX: 28, maxY: 16 },
    0,
    6
  );
  assert.equal(landTop.grounded, true);
  assert.equal(landTop.box.maxY, 16);
});

