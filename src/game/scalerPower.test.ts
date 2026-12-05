import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BatterySaverUtility,
  DynamicResolutionScaler,
  InputActionHub,
  InputModule,
  PhysicsModule,
  RenderingModule,
  StateModule,
} from '../engine/modules';

test('DynamicResolutionScaler steps down under heavy load, recovers cleanly, and bounds canvas size', () => {
  const scaler = new DynamicResolutionScaler({
    targetFps: 30,
    minScale: 0.55,
    maxScale: 1.0,
    initialScale: 0.9,
    sampleCount: 12,
    cooldownFrames: 6,
    stepDown: 0.1,
    stepUp: 0.05,
  });

  assert.equal(scaler.renderScale, 0.9);
  assert.equal(scaler.effectTier, 'balanced');

  // Feed 17 slow frames (29ms > 33.3ms * 0.78 = 26ms) -> triggers first stepDown at frame 17
  for (let i = 0; i < 17; i++) {
    scaler.recordFrame(29);
  }
  assert.ok(scaler.renderScale < 0.9, `expected scale < 0.9, got ${scaler.renderScale}`);
  const afterDrop = scaler.renderScale;

  // Cooldown frames (4 < cooldownFrames=6) must prevent immediate back-to-back oscillation
  for (let i = 0; i < 4; i++) {
    scaler.recordFrame(29);
  }
  assert.equal(scaler.renderScale, afterDrop);

  // Feed sustained fast frames (6ms < 33.3ms * 0.44 = 14.6ms) -> recovers upward past afterDrop
  for (let i = 0; i < 60; i++) {
    scaler.recordFrame(6);
  }
  assert.ok(scaler.renderScale > afterDrop, `expected recovery > ${afterDrop}, got ${scaler.renderScale}`);

  // Battery cap overrides ceiling immediately
  scaler.setMaxScaleCap(0.72);
  assert.ok(scaler.renderScale <= 0.72);
  assert.equal(scaler.shadowsRecommended, false);

  const size = scaler.computeCanvasSize(1280, 720, 2.0, false);
  assert.ok(size.width >= 320 && size.width <= 1280);
  assert.ok(size.height >= 180 && size.height <= 720);
  assert.ok(size.pixelRatio <= 1.5);
});

test('BatterySaverUtility throttles on idle, low battery, and hidden tab, and cleans up monitors', async () => {
  const saver = new BatterySaverUtility({
    profile: 'auto',
    activeFps: 60,
    idleFps: 12,
    idleThresholdMs: 5000,
    lowBatteryThreshold: 0.2,
    nowMs: 1000,
  });

  // Active state immediately after interaction
  assert.equal(saver.evaluate(1500).mode, 'active');
  assert.equal(saver.evaluate(1500).targetFps, 60);
  assert.equal(saver.shouldRenderFrame(1500), true);
  assert.equal(saver.shouldRenderFrame(1504), false); // too soon for 60 FPS (16.6ms)
  assert.equal(saver.shouldRenderFrame(1520), true);

  // Idle throttle after threshold
  const idleSnap = saver.evaluate(6500);
  assert.equal(idleSnap.mode, 'idle_throttled');
  assert.equal(idleSnap.targetFps, 12);
  assert.equal(idleSnap.allowShadows, false);

  // Wake up instantaneously on input
  saver.recordInteraction(6600);
  assert.equal(saver.evaluate(6700).mode, 'active');
  assert.equal(saver.shouldRenderFrame(6700), true);

  // Low unplugged battery triggers low_battery throttle and <=0.72 scale cap
  saver.updateBattery(0.15, false);
  const lowBat = saver.evaluate(6800);
  assert.equal(lowBat.mode, 'low_battery');
  assert.ok(lowBat.targetFps <= 30);
  assert.equal(lowBat.recommendedMaxScale, 0.72);

  // Charging restores active state
  saver.updateBattery(0.15, true);
  assert.equal(saver.evaluate(6850).mode, 'active');

  // Hidden document suspends frame rendering completely
  saver.setHidden(true, 6900);
  assert.equal(saver.evaluate(6900).mode, 'background_paused');
  assert.equal(saver.shouldRenderFrame(7000), false);
  saver.setHidden(false, 7100);
  assert.equal(saver.evaluate(7100).mode, 'active');

  // Battery & visibility listener attachment + clean detach
  const batteryListeners = new Map<string, () => void>();
  const docListeners = new Map<string, () => void>();
  const mockBat = {
    level: 0.18,
    charging: false,
    addEventListener: (ev: string, fn: () => void) => batteryListeners.set(ev, fn),
    removeEventListener: (ev: string) => batteryListeners.delete(ev),
  };
  const mockNav = { getBattery: async () => mockBat };
  const mockDoc = {
    hidden: false,
    addEventListener: (ev: string, fn: () => void) => docListeners.set(ev, fn),
    removeEventListener: (ev: string) => docListeners.delete(ev),
  };
  const detach = saver.attachBatteryMonitor(mockNav, mockDoc);
  await Promise.resolve();
  assert.equal(saver.evaluate(7200).mode, 'low_battery');
  assert.ok(batteryListeners.has('levelchange'));
  assert.ok(docListeners.has('visibilitychange'));
  detach();
  assert.equal(batteryListeners.size, 0);
  assert.equal(docListeners.size, 0);
});

test('Foundational engine modules separate Rendering, Input, Physics, and State with InputActionHub', () => {
  assert.equal(typeof RenderingModule.DynamicResolutionScaler, 'function');
  assert.equal(typeof RenderingModule.renderCommandScene2D, 'function');
  assert.equal(typeof InputModule.InputActionHub, 'function');
  assert.equal(typeof PhysicsModule.FixedStepClock, 'function');
  assert.equal(typeof PhysicsModule.UniformSpatialGrid, 'function');
  assert.equal(typeof StateModule.RuntimeKernel, 'function');
  assert.equal(typeof StateModule.BatterySaverUtility, 'function');

  const hub = new InputActionHub();
  const moveOut = { x: 0, y: 0 };

  hub.pressCode('keyboard', 'KeyD');
  hub.pressCode('keyboard', 'KeyW');
  hub.getMoveVector(moveOut);
  assert.ok(Math.abs(Math.hypot(moveOut.x, moveOut.y) - 1) < 0.001, 'diagonal move must normalize');
  assert.ok(moveOut.x > 0 && moveOut.y < 0);

  hub.pressCode('keyboard', 'Space');
  assert.equal(hub.isHeld('combat.attack'), true);
  assert.equal(hub.consumePressed('combat.attack'), true);
  assert.equal(hub.consumePressed('combat.attack'), false, 'justPressed must consume once');

  hub.clearAll();
  hub.getMoveVector(moveOut);
  assert.equal(moveOut.x, 0);
  assert.equal(moveOut.y, 0);
  assert.equal(hub.isHeld('combat.attack'), false);
});
