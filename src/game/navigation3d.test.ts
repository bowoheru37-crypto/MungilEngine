import test from 'node:test';
import assert from 'node:assert/strict';
import { GridNavigation3D } from '../engine/runtime/navigation3d';

const makeGrid = () => new GridNavigation3D({ width: 20, depth: 20, cellSize: 1 });

test('finds a deterministic shortest route across open space and supports non-zero world origins', () => {
  const grid = new GridNavigation3D({ width: 20, depth: 20, cellSize: 1, originX: -10, originZ: -10 });
  const a = grid.findPath(-8.5, -8.5, 8.5, 8.5);
  const b = grid.findPath(-8.5, -8.5, 8.5, 8.5);
  assert.equal(a.status, 'complete');
  assert.deepEqual(a.path, b.path);
  assert.equal(a.path[0]!.cellX, 1);
  assert.equal(a.path[a.path.length - 1]!.cellX, 18);
  assert.ok(a.expandedNodes <= 400);
});

test('routes around a solid obstacle wall without crossing blocked cells', () => {
  const grid = makeGrid();
  for (let z = 0; z < 19; z++) grid.setWalkable(10, z, false);
  const result = grid.findPath(2.5, 5.5, 17.5, 5.5, { smoothPath: false });
  assert.equal(result.status, 'complete');
  assert.ok(result.path.some((point) => point.cellZ === 19));
  assert.ok(result.path.every((point) => grid.isWalkable(point.cellX, point.cellZ)));
});

test('prevents diagonal corner cutting and supports cardinal-only navigation', () => {
  const grid = new GridNavigation3D({ width: 3, depth: 3, cellSize: 1 });
  for (let z = 0; z < grid.rows; z++) for (let x = 0; x < grid.columns; x++) grid.setWalkable(x, z, false);
  grid.setWalkable(0, 0, true);
  grid.setWalkable(1, 1, true);
  const blocked = grid.findPath(0.5, 0.5, 1.5, 1.5);
  assert.equal(blocked.status, 'unreachable');
  grid.setWalkable(1, 0, true);
  const cardinal = grid.findPath(0.5, 0.5, 1.5, 1.5, { allowDiagonal: false });
  assert.equal(cardinal.status, 'complete');
  assert.equal(cardinal.cost, 2);
});

test('reports invalid coordinates and blocked endpoints without throwing', () => {
  const grid = makeGrid();
  assert.equal(grid.findPath(Number.NaN, 0, 2, 2).status, 'invalid');
  assert.equal(grid.findPath(-1, 2, 2, 2).status, 'invalid');
  assert.equal(grid.findPath(0.5, 0.5, 2.5, 2.5, { maxExpandedNodes: 0 }).status, 'invalid');
  assert.equal(grid.findPath(0.5, 0.5, 2.5, 2.5, { maxExpandedNodes: Number.NaN }).status, 'invalid');
  assert.equal(grid.worldToCell(20.5, 2), null);
  grid.setWalkable(2, 2, false);
  assert.equal(grid.findPath(0.5, 0.5, 2.5, 2.5).status, 'unreachable');
});

test('supports dynamic obstacle changes and returns bounded partial paths', () => {
  const grid = makeGrid();
  for (let x = 1; x < 19; x++) grid.setWalkable(x, 10, false);
  const oneStep = grid.findPath(1.5, 1.5, 18.5, 18.5, { maxExpandedNodes: 1 });
  assert.equal(oneStep.status, 'partial');
  assert.ok(oneStep.path.length > 1);
  const partial = grid.findPath(1.5, 1.5, 18.5, 18.5, { maxExpandedNodes: 3 });
  assert.equal(partial.status, 'partial');
  assert.ok(partial.expandedNodes <= 3);
  assert.ok(partial.path.length > 0);
  for (let x = 1; x < 19; x++) grid.setWalkable(x, 10, true);
  assert.equal(grid.findPath(1.5, 1.5, 18.5, 18.5).status, 'complete');
});

test('rejects excessive grid allocations before constructing backing arrays', () => {
  assert.throws(() => new GridNavigation3D({ width: 1000, depth: 1000, cellSize: 1 }), RangeError);
  assert.throws(() => new GridNavigation3D({ width: 10, depth: 10, cellSize: 0 }), RangeError);
});

test('keeps waypoints centered inside fractional edge cells', () => {
  const grid = new GridNavigation3D({ width: 1.5, depth: 1.5, cellSize: 1 });
  const edge = grid.cellToWorld(1, 1);
  assert.ok(edge);
  assert.ok(edge.x < 1.5 && edge.z < 1.5);
  assert.deepEqual(grid.worldToCell(edge.x, edge.z), { cellX: 1, cellZ: 1 });

  const path = grid.findPath(0.5, 0.5, 1.25, 1.25);
  assert.equal(path.status, 'complete');
  assert.ok(path.path.every((point) =>
    grid.worldToCell(point.x, point.z)?.cellX === point.cellX &&
    grid.worldToCell(point.x, point.z)?.cellZ === point.cellZ
  ));
});
