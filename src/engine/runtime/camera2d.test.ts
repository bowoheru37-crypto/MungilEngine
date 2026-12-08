import assert from 'node:assert/strict';
import test from 'node:test';
import { updateCamera2D } from './camera2d';

const options = {
  viewportWidth: 320,
  viewportHeight: 180,
  minZoom: 0.5,
  maxZoom: 3,
  smoothingSpeed: 12,
  deadZone: { left: 100, top: 50, right: 220, bottom: 130 },
};

test('camera remains still while target stays inside dead zone', () => {
  const camera = updateCamera2D({ x: 0, y: 0, zoom: 1 }, { x: 160, y: 90 }, 1 / 60, options);
  assert.deepEqual(camera, { x: 0, y: 0, zoom: 1 });
});

test('camera follows target smoothly after it exits the dead zone', () => {
  const camera = updateCamera2D({ x: 0, y: 0, zoom: 1 }, { x: 280, y: 90 }, 1 / 60, options);
  assert.ok(camera.x > 0 && camera.x < 60);
  assert.equal(camera.y, 0);
});

test('camera clamps viewport to world bounds and centers undersized worlds', () => {
  const camera = updateCamera2D(
    { x: 900, y: 900, zoom: 1 },
    { x: 1200, y: 1200 },
    1,
    { ...options, smoothingSpeed: 0, bounds: { minX: 0, minY: 0, maxX: 100, maxY: 80 } }
  );
  assert.equal(camera.x, -110);
  assert.equal(camera.y, -50);
});

test('camera clamps zoom and bounds invalid delta time', () => {
  const camera = updateCamera2D(
    { x: 0, y: 0, zoom: 99 },
    { x: 1000, y: 1000 },
    Number.NaN,
    options
  );
  assert.equal(camera.zoom, 3);
  assert.equal(camera.x, 0);
  assert.equal(camera.y, 0);
});

test('camera smoothing is stable across equivalent elapsed time subdivisions', () => {
  const start = { x: 0, y: 0, zoom: 1 };
  const target = { x: 500, y: 90 };
  const one = updateCamera2D(start, target, 0.1, { ...options, deadZone: { left: 0, top: 0, right: 0, bottom: 180 } });
  const half = updateCamera2D(
    updateCamera2D(start, target, 0.05, { ...options, deadZone: { left: 0, top: 0, right: 0, bottom: 180 } }),
    target,
    0.05,
    { ...options, deadZone: { left: 0, top: 0, right: 0, bottom: 180 } }
  );
  assert.ok(Math.abs(one.x - half.x) < 1e-9);
});
