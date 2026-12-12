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
  assert.equal(hub.isHeld('movement.jump'), true);
  assert.equal(hub.consumePressed('movement.jump'), true);
  assert.equal(hub.consumePressed('movement.jump'), false, 'justPressed must consume once');

  hub.clearAll();
  hub.getMoveVector(moveOut);
  assert.equal(moveOut.x, 0);
  assert.equal(moveOut.y, 0);
  assert.equal(hub.isHeld('combat.attack'), false);
});

test('BatterySaverUtility supports progressive deep idle, thermal hysteresis, scheduler decisions, and wake callbacks', async () => {
  const { createMungilAudioBus } = await import('../engine/audio');

  const saver = new BatterySaverUtility({
    profile: 'auto',
    activeFps: 60,
    idleFps: 12,
    deepIdleFps: 4,
    idleThresholdMs: 5000,
    deepIdleThresholdMs: 15000,
    thermalTriggerFrames: 4,
    thermalRecoveryFrames: 10,
    nowMs: 1000,
  });

  let wakeSignals = 0;
  const unsubWake = saver.onWake(() => {
    wakeSignals += 1;
  });

  // Active schedule uses RAF, no timeout
  const activeSched = saver.getScheduleDecision(1500);
  assert.equal(activeSched.mode, 'active');
  assert.equal(activeSched.useTimeout, false);
  assert.equal(activeSched.shouldPauseLoop, false);
  assert.equal(activeSched.audioLowPower, false);

  // Sustained slow frames (>82% of 16.6ms budget) engage thermal throttle
  for (let i = 0; i < 4; i += 1) {
    saver.recordFrameWorkMs(15);
  }
  const thermalSnap = saver.evaluate(2000);
  assert.equal(thermalSnap.thermalThrottled, true);
  assert.equal(thermalSnap.allowShadows, false);
  assert.ok(thermalSnap.targetFps <= 30);
  assert.ok(thermalSnap.recommendedMaxScale <= 0.78);
  assert.equal(thermalSnap.audioLowPower, true);

  // Sustained fast frames recover thermal throttle
  for (let i = 0; i < 10; i += 1) {
    saver.recordFrameWorkMs(4);
  }
  assert.equal(saver.thermalThrottled, false);

  // Regular idle drops to 12 FPS + timeout scheduler
  const idleSched = saver.getScheduleDecision(7000);
  assert.equal(idleSched.mode, 'idle_throttled');
  assert.equal(idleSched.targetFps, 12);
  assert.equal(idleSched.useTimeout, true);
  assert.ok(idleSched.delayMs >= 80);
  assert.equal(idleSched.deepIdle, false);

  // Progressive deep idle drops further to 4 FPS (250ms timeout) and cuts particle budget
  const deepSched = saver.getScheduleDecision(20000);
  assert.equal(deepSched.mode, 'idle_throttled');
  assert.equal(deepSched.deepIdle, true);
  assert.equal(deepSched.targetFps, 4);
  assert.equal(deepSched.delayMs, 250);
  assert.equal(deepSched.particleCapScale, 0.25);

  // Hidden tab pauses loop completely; returning visible fires instant wake callback
  saver.setHidden(true, 20100);
  const pausedSched = saver.getScheduleDecision(20200);
  assert.equal(pausedSched.shouldPauseLoop, true);
  assert.equal(pausedSched.shouldSimulate, false);
  assert.equal(pausedSched.shouldRender, false);

  saver.setHidden(false, 20300);
  assert.equal(wakeSignals, 1);
  assert.equal(saver.evaluate(20350).mode, 'active');
  unsubWake();

  // Audio bus cooperates cleanly with low-power flag
  const bus = createMungilAudioBus({ audioContextFactory: () => null });
  assert.equal(bus.getStats().lowPowerMode, false);
  bus.setLowPowerMode?.(true);
  assert.equal(bus.getStats().lowPowerMode, true);
  bus.setLowPowerMode?.(false);
  assert.equal(bus.getStats().lowPowerMode, false);
  bus.dispose();
});

test('BatterySaverUtility handles 30 FPS vsync jitter, severity-2 thermal escalation without ping-pong, and FixedStepClock substep caps', () => {
  const saver = new BatterySaverUtility({
    profile: 'auto',
    activeFps: 30,
    thermalTriggerFrames: 4,
    thermalRecoveryFrames: 10,
    nowMs: 1000,
  });

  // 60Hz display jitter at 30 FPS (e.g. 32.2ms callback vs 33.33ms nominal) must still render at 30 FPS
  assert.equal(saver.shouldRenderFrame(1000), true);
  assert.equal(saver.shouldRenderFrame(1016.6), false);
  assert.equal(saver.shouldRenderFrame(1032.2), true);

  // Escalate from severity 1 to severity 2 under sustained heavy load, and ensure 60Hz -> 30Hz drop doesn't ping-pong
  const throttler = new BatterySaverUtility({
    profile: 'auto',
    activeFps: 60,
    thermalTriggerFrames: 4,
    thermalRecoveryFrames: 10,
    nowMs: 1000,
  });
  let wakeCount = 0;
  const unsub = throttler.onWake(() => {
    wakeCount += 1;
  });

  for (let i = 0; i < 4; i += 1) throttler.recordFrameWorkMs(15);
  assert.equal(throttler.thermalSeverity, 1);
  // 15ms is still above 60Hz * 0.55 (9.17ms), so it must NOT prematurely clear thermal throttle
  for (let i = 0; i < 12; i += 1) throttler.recordFrameWorkMs(15);
  assert.equal(throttler.thermalThrottled, true);

  // Sustained severe frames (>= 1.15 * 16.67 = 19.2ms) escalate to severity 2
  for (let i = 0; i < 4; i += 1) throttler.recordFrameWorkMs(21);
  assert.equal(throttler.thermalSeverity, 2);
  const sev2 = throttler.getScheduleDecision(1100);
  assert.equal(sev2.targetFps, 24);
  assert.equal(sev2.recommendedMaxScale, 0.65);
  assert.equal(sev2.simSubstepCap, 1);
  assert.equal(sev2.particleCapScale, 0.35);
  assert.equal(throttler.getRecommendedMaxScale(1100), sev2.recommendedMaxScale);

  // Fast frames step down smoothly from 2 -> 1 -> 0
  for (let i = 0; i < 10; i += 1) throttler.recordFrameWorkMs(5);
  assert.equal(throttler.thermalSeverity, 1);
  for (let i = 0; i < 10; i += 1) throttler.recordFrameWorkMs(5);
  assert.equal(throttler.thermalSeverity, 0);

  // OS thermal pressure hook + profile switch fire wake listeners
  throttler.setThermalPressure('critical');
  assert.equal(throttler.thermalSeverity, 2);
  assert.equal(throttler.getScheduleDecision(1200).targetFps, 20);
  throttler.setThermalPressure('none');
  throttler.setProfile('balanced');
  assert.ok(wakeCount >= 3);
  unsub();

  // FixedStepClock honors thermal substep cap override without breaking normal step count
  const clock = new PhysicsModule.FixedStepClock({ stepSec: 1 / 30, maxDeltaSec: 0.1, maxSubsteps: 3 });
  clock.tick(1000, () => {});
  let steps = 0;
  const res = clock.tick(1099, () => {
    steps += 1;
  }, undefined, 1);
  assert.equal(steps, 1);
  assert.equal(res.stepsRun, 1);
});
