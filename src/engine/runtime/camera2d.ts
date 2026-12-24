/**
 * Deterministic, renderer-independent 2D camera controller.
 * Camera x/y are the world-space top-left coordinates consumed by Canvas2D adapters.
 */

import { clamp } from './core.ts';

export interface Camera2DState {
  x: number;
  y: number;
  zoom: number;
}

export interface Camera2DTarget {
  x: number;
  y: number;
}

export interface Camera2DBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface Camera2DOptions {
  viewportWidth: number;
  viewportHeight: number;
  minZoom?: number;
  maxZoom?: number;
  smoothingSpeed?: number;
  deadZone?: Readonly<{ left: number; top: number; right: number; bottom: number }>;
  bounds?: Camera2DBounds;
  maxDeltaSeconds?: number;
}

const finite = (value: number, fallback: number): number =>
  Number.isFinite(value) ? value : fallback;

function clampCameraAxis(
  position: number,
  viewportWorldSize: number,
  min: number,
  max: number
): number {
  if (max <= min) return min;
  const worldSize = max - min;
  if (viewportWorldSize >= worldSize) return min - (viewportWorldSize - worldSize) * 0.5;
  return clamp(position, min, max - viewportWorldSize);
}

/**
 * Advances a camera using a frame-rate-independent exponential smoothing curve.
 * dt is expected to come from the fixed-step simulation clock.
 */
export function updateCamera2D(
  current: Camera2DState,
  target: Camera2DTarget,
  deltaSeconds: number,
  options: Camera2DOptions
): Camera2DState {
  const viewportWidth = Math.max(1, finite(options.viewportWidth, 1));
  const viewportHeight = Math.max(1, finite(options.viewportHeight, 1));
  const minZoom = Math.max(0.05, finite(options.minZoom ?? 0.25, 0.25));
  const maxZoom = Math.max(minZoom, finite(options.maxZoom ?? 4, 4));
  const zoom = clamp(finite(current.zoom, 1), minZoom, maxZoom);
  const x = finite(current.x, 0);
  const y = finite(current.y, 0);
  const targetX = finite(target.x, x + viewportWidth / (2 * zoom));
  const targetY = finite(target.y, y + viewportHeight / (2 * zoom));
  const deadZone = options.deadZone ?? {
    left: viewportWidth * 0.35,
    top: viewportHeight * 0.35,
    right: viewportWidth * 0.65,
    bottom: viewportHeight * 0.65,
  };
  const left = clamp(finite(deadZone.left, 0), 0, viewportWidth);
  const top = clamp(finite(deadZone.top, 0), 0, viewportHeight);
  const right = clamp(finite(deadZone.right, viewportWidth), left, viewportWidth);
  const bottom = clamp(finite(deadZone.bottom, viewportHeight), top, viewportHeight);

  const screenTargetX = (targetX - x) * zoom;
  const screenTargetY = (targetY - y) * zoom;
  let desiredX = x;
  let desiredY = y;
  if (screenTargetX < left) desiredX = targetX - left / zoom;
  else if (screenTargetX > right) desiredX = targetX - right / zoom;
  if (screenTargetY < top) desiredY = targetY - top / zoom;
  else if (screenTargetY > bottom) desiredY = targetY - bottom / zoom;

  const maxDelta = Math.max(0, finite(options.maxDeltaSeconds ?? 0.25, 0.25));
  const dt = clamp(finite(deltaSeconds, 0), 0, maxDelta);
  const speed = Math.max(0, finite(options.smoothingSpeed ?? 12, 12));
  const alpha = speed === 0 ? 1 : 1 - Math.exp(-speed * dt);
  let nextX = x + (desiredX - x) * alpha;
  let nextY = y + (desiredY - y) * alpha;

  const bounds = options.bounds;
  if (bounds && [bounds.minX, bounds.minY, bounds.maxX, bounds.maxY].every(Number.isFinite) &&
      bounds.maxX >= bounds.minX && bounds.maxY >= bounds.minY) {
    nextX = clampCameraAxis(nextX, viewportWidth / zoom, bounds.minX, bounds.maxX);
    nextY = clampCameraAxis(nextY, viewportHeight / zoom, bounds.minY, bounds.maxY);
  }

  return { x: nextX, y: nextY, zoom };
}
