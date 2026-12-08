import assert from 'node:assert/strict';
import test from 'node:test';
import { renderCommandScene2D, type RenderCommandScene } from './canvas2dAdapter';

function createContext() {
  const calls: Array<{ kind: string; args: unknown[]; alpha: number; fillStyle: unknown }> = [];
  const stack: Array<{ alpha: number; fillStyle: unknown }> = [];
  type MockContext = {
    globalAlpha: number; fillStyle: string; strokeStyle: string; lineWidth: number;
    font: string; textAlign: string;
    save(): void; restore(): void; fillRect(...args: number[]): void;
    drawImage(...args: unknown[]): void; translate(...args: number[]): void;
    rotate(...args: number[]): void; scale(...args: number[]): void;
    beginPath(): void; moveTo(...args: number[]): void; lineTo(...args: number[]): void;
    stroke(): void; fillText(...args: unknown[]): void;
  };
  const raw: MockContext = {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    save() { stack.push({ alpha: raw.globalAlpha, fillStyle: raw.fillStyle }); },
    restore() { const saved = stack.pop(); if (saved) { raw.globalAlpha = saved.alpha; raw.fillStyle = saved.fillStyle as string; } },
    fillRect(...args: number[]) { calls.push({ kind: 'fillRect', args, alpha: raw.globalAlpha, fillStyle: raw.fillStyle }); },
    drawImage(...args: unknown[]) { calls.push({ kind: 'drawImage', args, alpha: raw.globalAlpha, fillStyle: raw.fillStyle }); },
    translate(...args: number[]) { calls.push({ kind: 'translate', args, alpha: raw.globalAlpha, fillStyle: raw.fillStyle }); },
    rotate(...args: number[]) { calls.push({ kind: 'rotate', args, alpha: raw.globalAlpha, fillStyle: raw.fillStyle }); },
    scale(...args: number[]) { calls.push({ kind: 'scale', args, alpha: raw.globalAlpha, fillStyle: raw.fillStyle }); },
    beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
    fillText(...args: unknown[]) { calls.push({ kind: 'fillText', args, alpha: raw.globalAlpha, fillStyle: raw.fillStyle }); },
  };
  return { ctx: raw as unknown as CanvasRenderingContext2D, calls };
}

test('2D command renderer draws sprite-sheet frame with opacity and flips', () => {
  const { ctx, calls } = createContext();
  const image = {} as CanvasImageSource;
  const scene: RenderCommandScene = {
    width: 320, height: 180, mode: '2D', zoom: 2,
    entities: [{
      id: 'hero', x: 40, y: 30, width: 16, height: 24, color: '#fff',
      image, spriteSheet: { frameWidth: 16, frameHeight: 24, columns: 4, rows: 2, frameIndex: 5 },
      opacity: 0.5, flipX: true,
    }],
  };
  const metrics = renderCommandScene2D(ctx, scene);
  const sprite = calls.find((call) => call.kind === 'drawImage');
  assert.ok(sprite);
  assert.equal(sprite.args[1], 16);
  assert.equal(sprite.args[2], 24);
  assert.equal(sprite.args[3], 16);
  assert.equal(sprite.args[4], 24);
  assert.equal(sprite.alpha, 0.5);
  assert.ok(calls.some((call) => call.kind === 'scale' && call.args[0] === -1));
  assert.equal(metrics.renderedCount, 1);
  assert.equal(metrics.culledCount, 0);
});

test('2D command renderer preserves stable layer ordering and culls offscreen entities', () => {
  const { ctx, calls } = createContext();
  const scene: RenderCommandScene = {
    width: 100, height: 100, mode: '2D',
    entities: [
      { id: 'front', x: 20, y: 20, width: 10, height: 10, color: 'red', layer: 2 },
      { id: 'back', x: 20, y: 20, width: 10, height: 10, color: 'blue', layer: 0 },
      { id: 'outside', x: 500, y: 500, width: 10, height: 10, color: 'green' },
    ],
  };
  const metrics = renderCommandScene2D(ctx, scene);
  const fills = calls.filter((call) => call.kind === 'fillRect');
  assert.equal(fills.length, 3); // background plus two visible entities
  assert.equal(fills[1]?.fillStyle, 'blue');
  assert.equal(fills[2]?.fillStyle, 'red');
  assert.equal(metrics.renderedCount, 2);
  assert.equal(metrics.culledCount, 1);
});

test('invalid sprite-sheet metadata safely falls back to a colored primitive', () => {
  const { ctx, calls } = createContext();
  const metrics = renderCommandScene2D(ctx, {
    width: 80, height: 80, mode: '2D',
    entities: [{
      id: 'invalid-sheet', x: 10, y: 10, width: 12, height: 12, color: 'purple',
      image: {} as CanvasImageSource,
      spriteSheet: { frameWidth: 8, frameHeight: 8, columns: 2, rows: 2, frameIndex: 9 },
    }],
  });
  assert.equal(metrics.renderedCount, 1);
  assert.equal(calls.filter((call) => call.kind === 'drawImage').length, 0);
  assert.equal(calls.filter((call) => call.kind === 'fillRect').length, 2);
});

test('invalid zoom and opacity are bounded to safe defaults', () => {
  const { ctx, calls } = createContext();
  const metrics = renderCommandScene2D(ctx, {
    width: 64, height: 64, mode: '2D', zoom: Number.NaN,
    entities: [{ id: 'sprite', x: 10, y: 10, width: 8, height: 8, color: 'white', opacity: Number.NaN }],
  });
  assert.equal(metrics.renderedCount, 1);
  assert.ok(calls.some((call) => call.kind === 'fillRect' && call.alpha === 1));
});

import { resolveSpriteAnimationFrame } from './canvas2dAdapter';

test('sprite animation resolves loop, once and pingpong from deterministic simulation ticks', () => {
  const base = {
    frameWidth: 8, frameHeight: 8, columns: 4, rows: 1, frameIndex: 1,
    animation: { frameCount: 3, frameDurationTicks: 2, startTick: 10 },
  };
  assert.equal(resolveSpriteAnimationFrame(base, 9), 1);
  assert.equal(resolveSpriteAnimationFrame(base, 10), 1);
  assert.equal(resolveSpriteAnimationFrame(base, 12), 2);
  assert.equal(resolveSpriteAnimationFrame(base, 16), 1);
  assert.equal(resolveSpriteAnimationFrame({ ...base, animation: { ...base.animation, mode: 'once' } }, 99), 3);
  assert.deepEqual(
    [10, 12, 14, 16, 18, 20].map((tick) =>
      resolveSpriteAnimationFrame({ ...base, animation: { ...base.animation, mode: 'pingpong' } }, tick)
    ),
    [1, 2, 3, 2, 1, 2]
  );
});

test('sprite animation rejects invalid frame ranges and timing without throwing', () => {
  const invalid = {
    frameWidth: 8, frameHeight: 8, columns: 2, rows: 1, frameIndex: 1,
    animation: { frameCount: 2, frameDurationTicks: 0, startTick: 0 },
  };
  assert.equal(resolveSpriteAnimationFrame(invalid, 100), 1);
});

import { MungilAssetManager } from '../assetManager.ts';
import { buildSampleSvgAssetBytes, compileImageToMungilAsset } from '../mungilImageCompiler.ts';
import { registerCompiledImagePackage, releaseRegisteredImageBundle } from '../unifiedAssetPipeline.ts';
import { SpriteMovementAnimator2D } from './canvas2dAdapter';

test('non-uniform scaleX/scaleY and tintFlash overlay render cleanly', () => {
  const { ctx, calls } = createContext();
  const metrics = renderCommandScene2D(ctx, {
    width: 100,
    height: 100,
    mode: '2D',
    entities: [
      {
        id: 'squashed',
        x: 50,
        y: 50,
        width: 20,
        height: 20,
        color: '#22c55e',
        scaleX: 1.5,
        scaleY: 0.5,
        tintFlashColor: '#ffffff',
        tintFlashAlpha: 0.4,
      },
    ],
  });
  assert.equal(metrics.renderedCount, 1);
  assert.equal(metrics.drawCalls, 3); // bg + body + tint flash
  const entityBody = calls.find((c) => c.kind === 'fillRect' && c.fillStyle === '#22c55e');
  const flash = calls.find((c) => c.kind === 'fillRect' && c.fillStyle === '#ffffff');
  assert.deepEqual(entityBody?.args, [-15, -5, 30, 10]);
  assert.equal(flash?.alpha, 0.4);
});

test('SpriteMovementAnimator2D resolves poses and combat windows from compiled bundle', () => {
  const svg = buildSampleSvgAssetBytes('character');
  const pkg = compileImageToMungilAsset(svg.bytes, {
    role: 'character',
    fileName: svg.fileName,
    includeMovementStates: true,
    tier: 1,
  });
  assert.equal(pkg.ok, true);
  if (!pkg.ok) return;

  const manager = new MungilAssetManager(1);
  const reg = registerCompiledImagePackage(pkg, { assetManager: manager });
  assert.equal(reg.ok, true);
  if (!reg.ok) return;

  const animator = new SpriteMovementAnimator2D({ bundle: reg.bundle });
  const dodgePose = animator.resolvePose('dodge_roll', 0.16, true);
  assert.equal(dodgePose.state, 'dodge_roll');
  assert.equal(dodgePose.flipX, true);
  assert.equal(dodgePose.invulnerable, true);
  assert.ok(dodgePose.sourceRect && dodgePose.sourceRect.width > 0);

  releaseRegisteredImageBundle(reg.bundle, { unloadUnused: true });
});

