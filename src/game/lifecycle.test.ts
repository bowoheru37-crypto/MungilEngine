import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BoundedMessageBus,
  BoundedRenderCommandQueue,
  CAPABILITY_TIERS_0_4,
  ResourceLifecycleRegistry,
  buildRenderGraphPlan,
  canTransitionGpuState,
  probeHardwareCapabilities,
} from '../engine/runtime/lifecycle';

test('BoundedMessageBus enforces ring capacity, truncation, backpressure stats, and bounded drain', () => {
  const bus = new BoundedMessageBus(8);
  for (let i = 0; i < 10; i += 1) {
    const ok = bus.publish('render', `topic_${'x'.repeat(80)}_${i}`, 16);
    assert.equal(ok, i < 8);
  }
  const stats = bus.getStats();
  assert.equal(stats.capacity, 8);
  assert.equal(stats.queued, 8);
  assert.equal(stats.enqueuedTotal, 8);
  assert.equal(stats.droppedBackpressure, 2);
  assert.equal(stats.highWaterMark, 8);
  assert.equal(stats.recent[0]!.topic.length, 64);

  const drained = bus.drain(5);
  assert.equal(drained.length, 5);
  assert.equal(bus.getStats().queued, 3);
  assert.equal(bus.getStats().processedTotal, 5);
  bus.clear();
  assert.equal(bus.getStats().queued, 0);
});

test('ResourceLifecycleRegistry enforces byte budget, capacity, generation checks, idempotent release, and context loss recovery', () => {
  assert.equal(canTransitionGpuState('READY', 'LOST'), true);
  assert.equal(canTransitionGpuState('RELEASED', 'LOST'), false);

  const reg = new ResourceLifecycleRegistry(8, 1024);
  const hTex = reg.acquire('tex_1', 'renderer', 'gpu_texture', 512, true);
  const hAudio = reg.acquire('snd_1', 'audio', 'audio_node', 256, true);
  assert.ok(hTex && hAudio);
  assert.equal(reg.isValidHandle(hTex), true);

  // Exceeding 1024-byte budget must fail cleanly
  assert.equal(reg.acquire('tex_big', 'renderer', 'gpu_texture', 512, true), null);

  // Stale generation handle cannot transition or release newer resource
  assert.equal(reg.release(hAudio), true);
  assert.equal(reg.release(hAudio), true); // idempotent when same generation & RELEASED
  const hAudioV2 = reg.acquire('snd_1', 'audio', 'audio_node', 128, true);
  assert.ok(hAudioV2);
  assert.equal(hAudioV2.generation, 2);
  assert.equal(reg.isValidHandle(hAudio), false);
  assert.equal(reg.transition(hAudio, 'FAILED'), false);
  assert.equal(reg.release(hAudio), false);

  // Context loss only affects GPU resources, not audio nodes
  const lostCount = reg.simulateContextLoss();
  assert.equal(lostCount, 1);
  assert.equal(reg.getSnapshot().leakDetected, true);
  assert.equal(reg.isValidHandle(hTex), false);
  assert.equal(reg.isValidHandle(hAudioV2), true);

  const recovered = reg.recoverLostResources(1024);
  assert.equal(recovered, 1);
  assert.equal(reg.getSnapshot().leakDetected, false);
  // Previous handle generation before recovery is now stale
  assert.equal(reg.isValidHandle(hTex), false);
});

test('BoundedRenderCommandQueue rejects invalid/overflow commands, drops stale contexts except RELEASE, skips cancelled items, and closes idempotently', () => {
  const q = new BoundedRenderCommandQueue(4);
  assert.equal(q.offer({ kind: 'CREATE', resourceId: '', generation: 1, contextGeneration: 1, byteSize: 64 }), false);
  assert.equal(q.offer({ kind: 'CREATE', resourceId: 'r1', generation: 1, contextGeneration: 1, byteSize: 64 }), true);
  assert.equal(q.offer({ kind: 'UPDATE', resourceId: 'r2', generation: 1, contextGeneration: 2, byteSize: 64 }), true);
  assert.equal(q.offer({ kind: 'RELEASE', resourceId: 'r3', generation: 1, contextGeneration: 1, byteSize: 0 }), true);
  assert.equal(q.offer({ kind: 'CREATE', resourceId: 'r4', generation: 1, contextGeneration: 2, byteSize: 64, cancelled: true }), true);
  assert.equal(q.offer({ kind: 'CREATE', resourceId: 'r5', generation: 1, contextGeneration: 2, byteSize: 64 }), false);
  assert.equal(q.overflowDrops, 1);

  const executed: string[] = [];
  const count = q.drain(10, 2, (cmd) => executed.push(`${cmd.kind}:${cmd.resourceId}`));
  // r1 dropped (stale context 1 != 2 for CREATE), r4 skipped (cancelled); r2 CREATE/UPDATE + r3 RELEASE executed
  assert.equal(count, 2);
  assert.deepEqual(executed, ['UPDATE:r2', 'RELEASE:r3']);
  assert.equal(q.staleDrops, 1);

  q.closeAndClear();
  assert.equal(q.isClosed, true);
  assert.equal(q.offer({ kind: 'CREATE', resourceId: 'r6', generation: 1, contextGeneration: 2, byteSize: 64 }), false);
  assert.equal(q.drain(10, 2, () => {}), 0);
});

test('probeHardwareCapabilities and buildRenderGraphPlan match Tier 0-4 contracts', () => {
  assert.equal(CAPABILITY_TIERS_0_4.length, 5);
  const t0 = probeHardwareCapabilities(0);
  assert.equal(t0.tier, 0);
  assert.equal(t0.recommendedBackend, 'compatibility_canvas2d');
  assert.equal(t0.targetFps, 30);

  const ecoPlan = buildRenderGraphPlan(1, 'mobile_webgl2', 12, true, true);
  assert.equal(ecoPlan.length, 4);
  assert.equal(ecoPlan[1]!.name, 'Blob Contact Shadow');
  assert.equal(ecoPlan[3]!.estDrawCalls, 1);

  const hiPlan = buildRenderGraphPlan(3, 'highend_pbr', 12, true, true);
  assert.equal(hiPlan[1]!.name, 'Directional Shadow Map');
  assert.equal(hiPlan[3]!.estDrawCalls, 2);
});
