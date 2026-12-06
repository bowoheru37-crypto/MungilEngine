import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BoundedAudioVoicePool,
  MAX_AUDIO_VOICES,
  createMungilAudioBus,
  normalizeDuration,
  normalizeFreq,
  normalizeGain,
} from '../engine/audio';
import {
  ASM_PRESET_PROGRAMS,
  MungilEngineApi,
  compileAssembly,
  compileBytecode,
  computeBytesChecksumUint32,
  computeChecksum,
  decodeBinaryProgramMBIN2,
  disassembleAssemblyBytecode,
  encodeBinaryProgramMBIN2,
  packRleBytes,
  runBytecodeVm,
  runRegisterVm,
  unpackRleBytes,
  verifyAssemblyBytecode,
} from '../engine/bytecode';
import {
  BoundedMessageBus,
  BoundedRenderCommandQueue,
  CAPABILITY_TIERS_0_4,
  ResourceLifecycleRegistry,
  buildRenderGraphPlan,
  canTransitionGpuState,
  probeHardwareCapabilities,
} from '../engine/runtime/lifecycle';
import {
  SCENE3D_MAX_NODES,
  Scene3DHierarchy,
  extractFrustumPlanesFromMatrix,
  extractOrthoFrustumPlanes,
  intersectFrustumAabb,
  intersectRayAabb,
  intersectRayTriangle,
  normalizeQuat,
  normalizeVec3,
  validateMesh3D,
  writeMat4FromTransform,
  writeMat4Identity,
  writeMat4Multiply,
  writeMat4Perspective,
} from '../engine/runtime/math3d';
import { WebGL2PbrMeshRenderer } from '../engine/webgl2Backend';

test('math3d overflow-safe vectors/quats, matrices, Ray3/Frustum3 queries, and Mesh3D validation', () => {
  // Extreme magnitudes must not overflow hypot to Infinity -> NaN
  const huge = normalizeVec3({ x: 1e200, y: 0, z: 0 });
  assert.ok(huge && Math.abs(huge.x - 1) < 1e-9);
  const subnormal = normalizeVec3({ x: 0, y: 1e-310, z: 0 });
  assert.ok(subnormal && Math.abs(subnormal.y - 1) < 1e-9);
  assert.equal(normalizeVec3({ x: 0, y: 0, z: 0 }), null);
  assert.equal(normalizeVec3({ x: Number.NaN, y: 1, z: 0 }), null);

  const q = normalizeQuat({ x: 0, y: 2e200, z: 0, w: 2e200 });
  assert.ok(q && Math.abs(q.y - Math.SQRT1_2) < 1e-6 && Math.abs(q.w - Math.SQRT1_2) < 1e-6);

  const a = writeMat4Identity(new Float32Array(16));
  const b = new Float32Array(16);
  assert.equal(
    writeMat4FromTransform({ x: 3, y: 4, z: -5 }, { x: 0, y: 0, z: 0, w: 1 }, { x: 2, y: 2, z: 2 }, b),
    true
  );
  // Aliasing out === a works deterministically
  assert.equal(writeMat4Multiply(a, b, a), true);
  assert.equal(a[0], 2);
  assert.equal(a[12], 3);
  assert.equal(a[13], 4);
  assert.equal(a[14], -5);

  const proj = new Float32Array(16);
  assert.equal(writeMat4Perspective((60 * Math.PI) / 180, 16 / 9, 0.1, 100, proj), true);
  assert.equal(writeMat4Perspective(0, 1, 0.1, 100, proj), false);
  assert.equal(writeMat4Perspective(1, 1, 10, 5, proj), false);

  const planes = extractFrustumPlanesFromMatrix(proj);
  assert.ok(planes && planes.length === 6);
  assert.equal(intersectFrustumAabb(planes, { min: { x: -1, y: -1, z: -6 }, max: { x: 1, y: 1, z: -4 } }), true);
  assert.equal(intersectFrustumAabb(planes, { min: { x: -1, y: -1, z: 5 }, max: { x: 1, y: 1, z: 8 } }), false);
  assert.equal(
    intersectFrustumAabb(extractOrthoFrustumPlanes(320, 240), {
      min: { x: 10, y: 10, z: 0 },
      max: { x: 50, y: 50, z: 10 },
    }),
    true
  );

  // Ray3 vs AABB
  const box = { min: { x: -1, y: -1, z: -1 }, max: { x: 1, y: 1, z: 1 } };
  const hitAabb = intersectRayAabb({ origin: { x: 0, y: 0, z: -5 }, dir: { x: 0, y: 0, z: 1 } }, box);
  assert.equal(hitAabb.hit, true);
  assert.ok(Math.abs(hitAabb.tMin - 4) < 1e-6);
  assert.equal(intersectRayAabb({ origin: { x: 0, y: 0, z: -5 }, dir: { x: 0, y: 0, z: -1 } }, box).hit, false);

  // Ray3 vs two-sided Triangle
  const v0 = { x: -1, y: -1, z: 0 };
  const v1 = { x: 1, y: -1, z: 0 };
  const v2 = { x: 0, y: 1, z: 0 };
  const frontHit = intersectRayTriangle({ origin: { x: 0, y: 0, z: 3 }, dir: { x: 0, y: 0, z: -1 } }, v0, v1, v2);
  const backHit = intersectRayTriangle({ origin: { x: 0, y: 0, z: -3 }, dir: { x: 0, y: 0, z: 1 } }, v0, v1, v2);
  assert.equal(frontHit.hit, true);
  assert.equal(backHit.hit, true);
  assert.ok(Math.abs(frontHit.distance - 3) < 1e-6);

  // Mesh validation
  const okReport = validateMesh3D({
    vertices: [v0, v1, v2],
    triangles: [{ a: 0, b: 1, c: 2, color: '#fff' }],
  });
  assert.equal(okReport.valid, true);
  assert.equal(okReport.withinLowEndBudget, true);

  const badReport = validateMesh3D({
    vertices: [v0, { x: Number.NaN, y: 0, z: 0 }, v2],
    triangles: [{ a: 0, b: 0, c: 9, color: '#fff' }],
  });
  assert.equal(badReport.valid, false);
  assert.equal(badReport.nanVertices, 1);
  assert.equal(badReport.outOfRangeIndices, 1);
});

test('Scene3DHierarchy enforces cycle safety, child-block destruction, stale handles, and parent propagation', () => {
  const scene = new Scene3DHierarchy(SCENE3D_MAX_NODES);
  const root = scene.create({ x: 10, y: 0, z: 0 });
  const child = scene.create({ x: 0, y: 5, z: 0 });
  assert.equal(root.status, 'OK');
  assert.equal(child.status, 'OK');
  assert.ok(root.handle && child.handle);

  assert.equal(scene.setParent(child.handle, root.handle), 'OK');
  // Cycle must be rejected
  assert.equal(scene.setParent(root.handle, child.handle), 'ERR_RANGE');
  assert.equal(scene.setParent(root.handle, root.handle), 'ERR_RANGE');

  // Parent with active child cannot be destroyed first
  assert.equal(scene.destroy(root.handle), 'ERR_RANGE');

  assert.equal(scene.updateWorld(), 'OK');
  const childWorld = scene.readWorld(child.handle);
  assert.ok(childWorld);
  assert.equal(childWorld[12], 10);
  assert.equal(childWorld[13], 5);

  // Destroy child while root remains active -> respawn reuses child slot with bumped generation
  assert.equal(scene.destroy(child.handle), 'OK');
  assert.equal(scene.readWorld(child.handle), null);
  assert.equal(scene.activeCount, 1);

  const respawned = scene.create({ x: 1, y: 2, z: 3 });
  assert.ok(respawned.handle);
  assert.equal(respawned.handle.slot, child.handle.slot);
  assert.ok(respawned.handle.generation > child.handle.generation);
  assert.equal(scene.readWorld(child.handle), null);
  assert.ok(scene.readWorld(respawned.handle));

  assert.equal(scene.destroy(respawned.handle), 'OK');
  assert.equal(scene.destroy(root.handle), 'OK');
  assert.equal(scene.activeCount, 0);
});

test('32-bit Register Assembly VM, MBIN2 container checksums, MPAK7 RLE, and MungilEngineApi isolation', () => {
  const bus = new MungilEngineApi();
  let goodCalls = 0;
  bus.on('tick', () => {
    throw new Error('listener fault');
  });
  const unsub = bus.on('tick', () => {
    goodCalls += 1;
  });
  bus.emit('tick', { dt: 16 });
  assert.equal(goodCalls, 1);
  unsub();

  // Preset compilation & MBIN2 binary verification
  const orbitSrc = ASM_PRESET_PROGRAMS.find((p) => p.id === 'orbit_3d')!.source;
  const orbitCompiled = compileAssembly(orbitSrc);
  assert.deepEqual(orbitCompiled.errors, []);
  const decodedOk = decodeBinaryProgramMBIN2(orbitCompiled.binaryBytes);
  assert.equal(decodedOk.ok, true);
  assert.equal(decodedOk.instructions.length, orbitCompiled.instructions.length);

  // Tamper binary -> checksum rejection
  const tampered = new Uint8Array(orbitCompiled.binaryBytes);
  tampered[8] ^= 0xff;
  assert.equal(decodeBinaryProgramMBIN2(tampered).ok, false);

  const orbitRun = runRegisterVm(orbitCompiled.instructions, 256);
  assert.equal(orbitRun.halted, true);
  assert.equal(orbitRun.trap, 'OK');
  assert.equal(orbitRun.spawned3d.length, 1);
  assert.equal(orbitRun.spawned3d[0]!.x, 32); // sin(16/64*2pi)=1.0 Q8 -> 256*32>>8 = 32
  assert.equal(orbitRun.yawDeg, 90);
  assert.deepEqual(orbitRun.memoryNonZero, [{ slot: 0, value: 32 }]);

  // Loop + memory preset
  const loopSrc = ASM_PRESET_PROGRAMS.find((p) => p.id === 'loop_mem')!.source;
  const loopRun = runRegisterVm(compileAssembly(loopSrc).instructions, 256);
  assert.equal(loopRun.halted, true);
  assert.equal(loopRun.registers[4], 30);

  // Gas limit trap
  const spinSrc = ASM_PRESET_PROGRAMS.find((p) => p.id === 'gas_trap')!.source;
  const spinRun = runRegisterVm(compileAssembly(spinSrc).instructions, 64);
  assert.equal(spinRun.halted, false);
  assert.equal(spinRun.trap, 'GAS_LIMIT');
  assert.equal(spinRun.gasRemaining, 0);

  // Out-of-bounds RAM slot M99 caught by static verifier
  const oobSrc = ASM_PRESET_PROGRAMS.find((p) => p.id === 'oob_trap')!.source;
  const oobProg = compileAssembly(oobSrc);
  assert.ok(oobProg.errors.some((error) => error.includes('M0..M63')));
  assert.equal(oobProg.binaryBytes.length, 0);
  // Independently verify malformed untrusted machine words at the VM boundary.
  const invalidRamProgram = new Uint32Array([0x08000063, 0x0f000000]);
  assert.equal(verifyAssemblyBytecode(invalidRamProgram).valid, false);
  const oobRun = runRegisterVm(invalidRamProgram, 64);
  assert.equal(oobRun.trap, 'VERIFIER_BLOCKED');

  // Legacy 16-bit bytecode compat
  const legacy = compileBytecode('SET 10\nADD 5\nSAY 1\nEND');
  assert.deepEqual(legacy.errors, []);
  const legacyVm = runBytecodeVm(legacy.instructions);
  assert.equal(legacyVm.halted, true);
  assert.equal(legacyVm.registers[0], 15);

  // MPAK7 RLE roundtrip & security rejection
  const packed = packRleBytes('AAAAAAAAABBBBBBBBBCCCC');
  assert.equal(packed.header, 'MPAK7');
  assert.equal(unpackRleBytes(packed.bytes), 'AAAAAAAAABBBBBBBBBCCCC');
  assert.equal(unpackRleBytes(new Uint8Array([0x4d, 0x50, 0x41, 0x4b, 0x37, 0, 65])), '');

  assert.equal(computeChecksum('abc'), computeChecksum('abc'));
  assert.ok(computeBytesChecksumUint32(encodeBinaryProgramMBIN2(orbitCompiled.instructions)) > 0);
});


test('assembler rejects malformed operands, out-of-range RAM, and partial executable output', () => {
  const extra = compileAssembly('LOADI R0, #1, R2\nHALT');
  assert.ok(extra.errors.some((error) => error.includes('exactly 2 operand')));
  assert.equal(extra.binaryBytes.length, 0);
  assert.equal(extra.instructions.length, 0);

  const missing = compileAssembly('ADD R0, R1\nHALT');
  assert.ok(missing.errors.some((error) => error.includes('exactly 3 operand')));
  assert.equal(missing.binaryBytes.length, 0);
  assert.equal(missing.instructions.length, 0);

  const outOfRange = compileAssembly('LOADI R0, #7\nSTOREM R0, M64\nHALT');
  assert.ok(outOfRange.errors.some((error) => error.includes('M0..M63')));
  assert.equal(outOfRange.binaryBytes.length, 0);
  assert.equal(outOfRange.instructions.length, 0);

  const tooLong = compileAssembly(Array.from({ length: 513 }, () => 'NOP').join('\n'));
  assert.ok(tooLong.errors.some((error) => error.includes('instruction cap')));
  assert.equal(tooLong.binaryBytes.length, 0);
  assert.equal(tooLong.instructions.length, 0);
});

test('MBIN2 encoder rejects oversized programs instead of silently truncating', () => {
  assert.throws(
    () => encodeBinaryProgramMBIN2(new Uint32Array(513)),
    RangeError
  );
  const valid = encodeBinaryProgramMBIN2(new Uint32Array([0x0f000000]));
  const decoded = decodeBinaryProgramMBIN2(valid);
  assert.equal(decoded.ok, true);
  assert.deepEqual(Array.from(decoded.instructions), [0x0f000000]);
});

test('RUN79 ResourceLifecycleRegistry, BoundedRenderCommandQueue, BoundedMessageBus, and Tier capabilities', () => {
  assert.equal(canTransitionGpuState('UNINITIALIZED', 'READY'), true);
  assert.equal(canTransitionGpuState('RELEASE_QUEUED', 'READY'), false);

  const reg = new ResourceLifecycleRegistry(8, 2048);
  const h1 = reg.acquire('mesh_a', 'MeshUploader', 'gpu_buffer', 1024);
  assert.ok(h1);
  assert.equal(reg.isValidHandle(h1), true);
  // Exceeds 2048 budget
  assert.equal(reg.acquire('mesh_b', 'MeshUploader', 'gpu_buffer', 1500), null);

  // Context loss & incremental budget recovery
  const h2 = reg.acquire('tex_a', 'TexLoader', 'gpu_texture', 512);
  assert.ok(h2);
  assert.equal(reg.simulateContextLoss(), 2);
  assert.equal(reg.getSnapshot().leakDetected, true);
  assert.equal(reg.isValidHandle(h1), false);
  assert.equal(reg.recoverLostResources(1200), 1);
  assert.equal(reg.recoverLostResources(1200), 1);
  assert.equal(reg.getSnapshot().leakDetected, false);

  // Re-acquiring invalidates old generation handle
  const h1Fresh = reg.acquire('mesh_a', 'MeshUploader', 'gpu_buffer', 1024);
  assert.ok(h1Fresh);
  assert.equal(reg.release(h1), false);
  assert.equal(reg.release(h1Fresh), true);
  assert.equal(reg.getSnapshot().totalBytes, 512);

  // Bounded render queue drops overflow & stale context non-release commands
  const q = new BoundedRenderCommandQueue(4);
  assert.equal(q.offer({ kind: 'CREATE', resourceId: 'a', generation: 1, contextGeneration: 1, byteSize: 64 }), true);
  assert.equal(q.offer({ kind: 'CREATE', resourceId: 'b', generation: 1, contextGeneration: 2, byteSize: 64 }), true);
  assert.equal(q.offer({ kind: 'RELEASE', resourceId: 'c', generation: 1, contextGeneration: 1, byteSize: 0 }), true);
  assert.equal(q.offer({ kind: 'UPDATE', resourceId: 'd', generation: 1, contextGeneration: 2, byteSize: 64 }), true);
  assert.equal(q.offer({ kind: 'UPDATE', resourceId: 'e', generation: 1, contextGeneration: 2, byteSize: 64 }), false);
  assert.equal(q.overflowDrops, 1);

  const ran: string[] = [];
  const drained = q.drain(10, 2, (cmd) => ran.push(`${cmd.kind}:${cmd.resourceId}`));
  assert.equal(drained, 3); // b, RELEASE c (kept even across context loss), d
  assert.equal(q.staleDrops, 1); // CREATE a for old context 1 dropped
  assert.deepEqual(ran, ['CREATE:b', 'RELEASE:c', 'UPDATE:d']);
  q.closeAndClear();
  assert.equal(q.offer({ kind: 'CREATE', resourceId: 'x', generation: 1, contextGeneration: 2, byteSize: 8 }), false);

  // Bounded bus backpressure
  const bus = new BoundedMessageBus(8);
  for (let i = 0; i < 10; i += 1) bus.publish('render', `msg_${i}`);
  assert.equal(bus.getStats().droppedBackpressure, 2);
  assert.equal(bus.drain(4).length, 4);

  // Capability tiers & render graph budget
  assert.equal(CAPABILITY_TIERS_0_4.length, 5);
  const tier0 = probeHardwareCapabilities(0);
  assert.equal(tier0.recommendedBackend, 'compatibility_canvas2d');
  const tier1 = probeHardwareCapabilities(1);
  assert.equal(tier1.recommendedBackend, tier1.webgl2Supported ? 'mobile_webgl2' : 'compatibility_canvas2d');
  const plan = buildRenderGraphPlan(1, 'mobile_webgl2', 8, true, false);
  const totalDrawCalls = plan.reduce((acc, p) => acc + p.estDrawCalls, 0);
  assert.ok(totalDrawCalls <= 35);
});

test('BoundedAudioVoicePool enforces 16-voice cap, sanitization, and safe bus disposal', () => {
  const pool = new BoundedAudioVoicePool(MAX_AUDIO_VOICES);
  for (let i = 0; i < MAX_AUDIO_VOICES; i += 1) {
    assert.equal(pool.tryAcquire(), true);
  }
  assert.equal(pool.tryAcquire(), false);
  assert.equal(pool.droppedVoices, 1);
  pool.release();
  assert.equal(pool.tryAcquire(), true);
  pool.reset();
  assert.equal(pool.activeVoices, 0);

  assert.equal(normalizeFreq(Number.NaN), 440);
  assert.equal(normalizeFreq(99999), 14000);
  assert.equal(normalizeFreq(5), 30);
  assert.equal(normalizeDuration(Number.NaN), 0.1);
  assert.equal(normalizeDuration(20), 4.0);
  assert.equal(normalizeGain(Number.POSITIVE_INFINITY), 0);

  const bus = createMungilAudioBus();
  const stats = bus.getStats();
  assert.equal(stats.maxVoices, 16);
  assert.equal(stats.state, 'uninitialized');
  bus.dispose();
});

test('WebGL2PbrMeshRenderer supports software Canvas2D fallback and clean dispose()', () => {
  const renderer = new WebGL2PbrMeshRenderer();
  let strokes = 0;
  const ctx2dStub = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    fillRect: () => {},
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    stroke: () => {
      strokes += 1;
    },
  };
  const canvasStub = {
    width: 320,
    height: 240,
    getContext: (kind: string) => (kind === '2d' ? ctx2dStub : null),
    addEventListener: () => {},
    removeEventListener: () => {},
  } as unknown as HTMLCanvasElement;

  const status = renderer.renderMesh(
    canvasStub,
    {
      vertices: [
        { x: 0, y: 1, z: 0 },
        { x: -1, y: -1, z: 0 },
        { x: 1, y: -1, z: 0 },
      ],
      triangles: [{ a: 0, b: 1, c: 2, color: '#38bdf8' }],
    },
    0.5,
    undefined,
    true
  );

  assert.equal(status.activeBackend, 'compatibility_canvas2d');
  assert.equal(status.drawCalls, 1);
  assert.equal(strokes, 1);
  renderer.dispose();
});




test('register VM rejects reserved operand bits and normalizes non-finite gas budgets', () => {
  const malformedWords = [
    0x00000001, // NOP with non-zero reserved bits
    0x02010001, // MOV with a non-zero reserved low byte
    0x07010101, // LOADM with a non-zero reserved middle byte
    0x09010001, // JMP with a non-zero reserved register byte
    0x0e010001, // EMIT with non-zero reserved operand bits
    0x0f000001, // HALT with non-zero reserved bits
  ];
  for (const word of malformedWords) {
    assert.equal(verifyAssemblyBytecode(new Uint32Array([word, 0x0f000000])).valid, false);
  }

  const valid = compileAssembly('LOADI R0, #7\nHALT');
  assert.deepEqual(valid.errors, []);
  const nanBudget = runRegisterVm(valid.instructions, Number.NaN);
  assert.equal(nanBudget.halted, true);
  assert.equal(nanBudget.trap, 'OK');
  assert.ok(Number.isFinite(nanBudget.gasRemaining));

  const invalidInput = runRegisterVm(null as unknown as Uint32Array, Number.NaN);
  assert.equal(invalidInput.verified, false);
  assert.equal(invalidInput.trap, 'VERIFIER_BLOCKED');
  assert.ok(Number.isFinite(invalidInput.gasRemaining));
});

test('legacy bytecode compiler rejects invalid arity and never returns partial programs', () => {
  const extraOperand = compileBytecode('SET 1 extra\nEND');
  assert.ok(extraOperand.errors.some((error) => error.includes('exactly 1 operand')));
  assert.deepEqual(extraOperand.instructions, []);

  const missingOperand = compileBytecode('SET\nEND');
  assert.ok(missingOperand.errors.some((error) => error.includes('exactly 1 operand')));
  assert.deepEqual(missingOperand.instructions, []);

  const malformedNumber = compileBytecode('SET 12junk\nEND');
  assert.ok(malformedNumber.errors.some((error) => error.includes('invalid 12-bit operand')));
  assert.deepEqual(malformedNumber.instructions, []);

  const unknownOpcode = compileBytecode('SET 1\nUNKNOWN 2\nEND');
  assert.ok(unknownOpcode.errors.some((error) => error.includes('unknown opcode')));
  assert.deepEqual(unknownOpcode.instructions, []);

  const valid = compileBytecode('SET 10\nADD 5\nSAY 1\nEND');
  assert.deepEqual(valid.errors, []);
  assert.equal(runBytecodeVm(valid.instructions).halted, true);
});


test('MPAK7 encoder enforces the UTF-8 input budget before allocating buffers', () => {
  assert.throws(() => packRleBytes('A'.repeat(2 * 1024 * 1024 + 1)), RangeError);
  assert.throws(() => packRleBytes('é'.repeat(1024 * 1024 + 1)), RangeError);
  assert.throws(() => packRleBytes(null as unknown as string), TypeError);

  const boundary = 'A'.repeat(2 * 1024 * 1024);
  const packed = packRleBytes(boundary);
  assert.equal(packed.originalBytes, 2 * 1024 * 1024);
  assert.equal(unpackRleBytes(packed.bytes), boundary);
});


test('legacy 16-bit bytecode golden fixture remains stable and executable', () => {
  const compiled = compileBytecode('SET 10\\nADD 5\\nSAY 1\\nEND');
  assert.deepEqual(compiled.errors, []);
  assert.deepEqual(compiled.instructions, [0x100a, 0x2005, 0x4001, 0xf000]);
  const result = runBytecodeVm(compiled.instructions);
  assert.equal(result.halted, true);
  assert.equal(result.verified, true);
  assert.equal(result.steps, 4);
  assert.equal(result.registers[0], 15);
  assert.equal(result.registers[1], 1);
  assert.deepEqual(result.log, ['SAY #1 (R0=15)']);
});

test('MBIN2 v2 golden bytes decode and disassemble/reassemble without drift', () => {
  const source = 'LOADI R0, #7\\nADD R1, R0, R0\\nEMIT R1\\nHALT';
  const compiled = compileAssembly(source);
  assert.deepEqual(compiled.errors, []);
  assert.deepEqual(Array.from(compiled.instructions), [0x01000007, 0x03010000, 0x0e010000, 0x0f000000]);

  const expected = Uint8Array.from([
    0x4d, 0x42, 0x49, 0x4e, 0x32, 0x00, 0x04,
    0x07, 0x00, 0x00, 0x01,
    0x00, 0x00, 0x01, 0x03,
    0x00, 0x00, 0x01, 0x0e,
    0x00, 0x00, 0x00, 0x0f,
    0x17, 0x26, 0x34, 0xa4,
  ]);
  assert.deepEqual(compiled.binaryBytes, expected);

  const decoded = decodeBinaryProgramMBIN2(expected);
  assert.equal(decoded.ok, true);
  assert.deepEqual(Array.from(decoded.instructions), Array.from(compiled.instructions));

  const disassembled = disassembleAssemblyBytecode(decoded.instructions);
  assert.deepEqual(disassembled.errors, []);
  const recompiled = compileAssembly(disassembled.source);
  assert.deepEqual(recompiled.errors, []);
  assert.deepEqual(recompiled.instructions, decoded.instructions);
  assert.deepEqual(recompiled.binaryBytes, expected);
});

test('disassembler fails closed for malformed register bytecode', () => {
  const malformed = new Uint32Array([0x02010001, 0x0f000000]);
  const result = disassembleAssemblyBytecode(malformed);
  assert.equal(result.source, '');
  assert.ok(result.errors.some((error) => error.includes('reserved operand bits')));
});
