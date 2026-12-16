import assert from 'node:assert/strict';
import test from 'node:test';
import { InputActionHub } from '../engine/modules/input.ts';
import {
  buildAssemblySourceMap,
  compileMungilSource,
  diagnoseMungilExecution,
  runRegisterVmWithDiagnostics,
} from '../engine/mungilLang.ts';
import { compileAssembly } from '../engine/bytecode.ts';
import { createScene2DController } from '../engine/runtime/scene2d.ts';
import type { Tilemap2D } from '../engine/runtime/tilemap2d.ts';

test('InputActionHub supports timestamped input buffering and expires stale presses cleanly', () => {
  const hub = new InputActionHub();
  hub.setBufferWindow(120);

  hub.pressCode('keyboard', 'Space', 1000);
  assert.equal(hub.hasBufferedPressed('movement.jump', 1080), true);
  assert.equal(hub.consumeBufferedPressed('movement.jump', 1090), true);
  // Consumed once -> second consume returns false
  assert.equal(hub.consumeBufferedPressed('movement.jump', 1095), false);

  hub.releaseCode('keyboard', 'Space');
  hub.pressCode('keyboard', 'Space', 2000);
  // Outside 120ms buffer window -> returns false cleanly
  assert.equal(hub.consumeBufferedPressed('movement.jump', 2160), false);
});

test('Scene2D controller runs fixed-step movement, buffered jump, tilemap collision, broadphase overlap, and clean dispose', () => {
  const tilemap: Tilemap2D = {
    width: 12,
    height: 8,
    tileWidth: 16,
    tileHeight: 16,
    atlasColumns: 4,
    atlasRows: 1,
    layers: [
      {
        id: 'ground',
        collidable: true,
        tiles: [
          ...new Array(12 * 6).fill(0),
          // Row 6 empty except right wall at col 10..11
          0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1,
          // Row 7 solid floor
          1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
        ],
      },
      {
        id: 'lava',
        hazard: true,
        tiles: [
          ...new Array(12 * 6).fill(0),
          0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0,
          ...new Array(12).fill(0),
        ],
      },
    ],
  };

  const scene = createScene2DController({
    viewportWidth: 320,
    viewportHeight: 180,
    tilemap,
    playerSpawn: { x: 24, y: 80, width: 16, height: 24 }, // floor top is at y=112 -> falls 8px onto floor
    actors: [
      { id: 'coin_1', kind: 'pickup', x: 64, y: 88, width: 14, height: 14 },
    ],
  });

  // Settle onto floor (~180ms fall covers 8px under 980px/s^2 gravity)
  let snap = scene.step(16.7, 100);
  for (let i = 1; i <= 14; i += 1) {
    snap = scene.step(16.7, 100 + i * 17);
  }
  assert.equal(snap.player.grounded, true);
  assert.equal(snap.player.y, 112 - 24);

  // Move right to intersect coin_1 and lava hazard
  scene.input.pressCode('keyboard', 'KeyD', 400);
  let sawCoinOverlap = false;
  let sawHazard = false;
  for (let t = 417; t <= 1100; t += 17) {
    snap = scene.step(16.7, t);
    if (snap.overlaps.some((o) => o.bId === 'coin_1')) sawCoinOverlap = true;
    if (snap.hazardHits.some((h) => h.layerId === 'lava')) sawHazard = true;
  }
  assert.equal(sawCoinOverlap, true);
  assert.equal(sawHazard, true);

  // Press jump (KeyW -> move.up) -> clears floor and enters jump_start
  scene.input.releaseCode('keyboard', 'KeyD');
  scene.input.pressCode('keyboard', 'KeyW', 1200);
  const jumpSnap = scene.step(16.7, 1220);
  assert.equal(jumpSnap.player.grounded, false);
  assert.ok(jumpSnap.player.vy < 0);

  // Dispose releases lifecycle resources idempotently
  scene.dispose();
  assert.equal(scene.getSnapshot().disposed, true);
  assert.equal(scene.lifecycle.getSnapshot().activeCount, 0);
});

test('MungilLang compiles full 32-bit immediate constants identically across IR Oracle and MBIN2 VM', () => {
  const src = `module game.imm32
capability emit, mem

const BIG_POS: i32 = 2147483647
const BIG_MIN: i32 = -2147483647 - 1
const MID_CONST: i32 = 100000
const BIG_NEG: i32 = -100000
const HIGH_Q8: q8 = 200.0q

fn main() -> void {
  mem_store(0, BIG_POS)
  mem_store(1, BIG_MIN)
  mem_store(2, MID_CONST)
  mem_store(3, BIG_NEG)
  mem_store(4, from_q8(HIGH_Q8))
  emit(MID_CONST)
}`;

  const diagRun = diagnoseMungilExecution(src);
  assert.equal(diagRun.compile.ok, true);
  assert.equal(diagRun.vmRun?.result.trap, 'OK');
  assert.equal(diagRun.irVmParity, true);
  assert.deepEqual(diagRun.vmRun?.result.memoryNonZero, [
    { slot: 0, value: 2147483647 },
    { slot: 1, value: -2147483648 },
    { slot: 2, value: 100000 },
    { slot: 3, value: -100000 },
    { slot: 4, value: 200 },
  ]);
});

test('MungilLang emits MGLW001 warning for unreachable code without blocking compilation, and VM diagnostics map traps to ASM lines', () => {
  const deadCodeSrc = `module game.deadcode
capability emit

fn main() -> void {
  emit(7)
  return;
  emit(99)
}`;

  const compiled = compileMungilSource(deadCodeSrc);
  assert.equal(compiled.ok, true);
  assert.ok(compiled.diagnostics.some((d) => d.code === 'MGLW001' && d.severity === 'warning'));

  // Loop gas trap with source map diagnostics
  const asm = `; loop trap test
LOADI R0, #1
spin:
ADD R1, R1, R0
JNZ R0, spin
HALT`;
  const assembled = compileAssembly(asm);
  assert.equal(assembled.errors.length, 0);
  const run = runRegisterVmWithDiagnostics(assembled.instructions, 20, { traceLimit: 16 });
  assert.equal(run.result.trap, 'GAS_LIMIT');
  assert.equal(run.diagnostics.gasUtilizationPct, 100);
  assert.ok(run.diagnostics.backwardJumps > 0);
  assert.equal(run.diagnostics.trace.length, 16);
  assert.equal(run.diagnostics.traceTruncated, true);

  const srcMap = buildAssemblySourceMap(asm);
  assert.equal(srcMap.labels.spin, 1);
  assert.equal(srcMap.lineByPc[0], 2);
});
