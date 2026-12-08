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
