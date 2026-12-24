import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BoundedAudioVoicePool,
  MAX_AUDIO_VOICES,
  MAX_CUSTOM_AUDIO_BYTES,
  createMungilAudioBus,
  normalizeDuration,
  normalizeFreq,
  normalizeGain,
} from '../engine/audio';
import { BoundedLiveAssetBridge } from '../engine/liveAssetBridge';
import {
  ASM_PRESET_PROGRAMS,
  MungilEngineApi,
  compileAssembly,
  compileBytecode,
  computeBytesChecksumUint32,
  computeChecksum,
  computeChecksumUint32,
  createRegisterVmScratch,
  MAX_CHECKSUM_INPUT_CHARS,
  decodeBinaryProgramMBIN2,
  disassembleAssemblyBytecode,
  encodeBinaryProgramMBIN2,
  packRleBytes,
  runBytecodeVm,
  runRegisterVm,
  runRegisterVmReuse,
  runRegisterVmWithDiagnostics,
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
import {
  clamp,
  lerp,
  smoothstep,
  splitMix32,
  selectCyclePermutationIndex,
  clampByte,
  clampFinite,
  clampInt,
  fnv1a32BytesHex,
  fnv1a32Text,
  getFileExtension,
  isPlainRecord,
  isValidPrintableAsciiSecret,
  isValidBase64,
  parseHexRgb,
  parseHexRgba,
  rgbToHex,
  base64ToUint8,
  readAscii,
  readU16BE,
  readU16LE,
  readU32LE,
  readU32BE,
  readBoundedResponseBytes,
  readBoundedResponseText,
  sanitizeAssetPath,
  stripUnsafeKeysDeep,
  truncateCodePoints,
  uint8ToBase64,
  utf8ToBase64,
  writeHexRgbNorm,
} from '../engine/runtime/core';
import { formatBytes } from '../engine/runtime/domUtils';
import { BoundedParticlePool, ConfigurableParticleEmitter, createParticlePresetConfig } from '../engine/vfxParticles';
import { computeCrowdSteering3D } from '../engine/runtime/crowdAvoidance3d';
import {
  Mpak7BinaryAssetCache,
  parseSvgDimsAndCheckSafe,
  sanitizeUntrustedHtml,
} from '../engine/storage';
import { convertMeshMpak7ToGlb, decodeMidiMpak7ToWav } from '../engine/optimizedAssetRuntime';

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
  const compiled = compileBytecode('SET 10\nADD 5\nSAY 1\nEND');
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
  const source = 'LOADI R0, #7\nADD R1, R0, R0\nEMIT R1\nHALT';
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

test('shared binary readers decode bounded ASCII and little-/big-endian integers consistently', () => {
  const bytes = new Uint8Array([0x34, 0x12, 0x78, 0x56, 0x34, 0x12, 0x41, 0x42]);
  assert.equal(readU16LE(bytes, 0), 0x1234);
  assert.equal(readU16BE(bytes, 0), 0x3412);
  assert.equal(readU32LE(bytes, 2), 0x12345678);
  assert.equal(readU32BE(bytes, 2), 0x78563412);
  assert.equal(readAscii(bytes, 6, 4), 'AB');
  assert.equal(readAscii(bytes, -1, 2), '');
  assert.equal(readAscii(bytes, 0, -1), '');
  assert.equal(readAscii(bytes, bytes.length, 1), '');
});

test('shared file-extension extraction is consistent for asset and archive paths', () => {
  assert.equal(getFileExtension('sprites/hero.PNG'), 'png');
  assert.equal(getFileExtension('models/hero.glb'), 'glb');
  assert.equal(getFileExtension('README'), '');
  assert.equal(getFileExtension('.gitignore'), '');
  assert.equal(getFileExtension('folder.with.dot/file'), '');
});

test('Stage 1 hardening guards traversal, prototype keys, SVG/HTML obfuscation, and mesh OOM counts', () => {
  // Double-encoded path traversal must be rejected
  assert.equal(sanitizeAssetPath('%252e%252e/secret.txt').valid, false);
  assert.equal(sanitizeAssetPath('sprites/hero%2f..%2f..%2fkey.png').valid, false);
  assert.equal(sanitizeAssetPath('sprites/hero_idle.png').valid, true);

  // Recursive prototype-pollution key stripper
  const tainted = JSON.parse('{"ok":1,"__proto__":{"polluted":true},"nested":{"constructor":{"x":1},"val":2}}');
  const clean = stripUnsafeKeysDeep(tainted) as Record<string, unknown>;
  assert.equal(clean.ok, 1);
  assert.equal(Object.prototype.hasOwnProperty.call(clean, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(clean.nested as object, 'constructor'), false);
  assert.equal(({} as { polluted?: boolean }).polluted, undefined);

  // MPAK7 cache normalizes keys identically on put/get/has/delete
  const cache = new Mpak7BinaryAssetCache(2 * 1024 * 1024, 1024 * 1024);
  cache.put('/ui/btn.mpak7', 'ui_button', new Uint8Array([1, 2, 3, 4]));
  assert.equal(cache.has('/ui/btn.mpak7'), true);
  assert.equal(cache.has('ui/btn.mpak7'), true);
  assert.ok(cache.get('ui/btn.mpak7'));
  assert.equal(cache.delete('/ui/btn.mpak7'), true);
  assert.equal(cache.has('ui/btn.mpak7'), false);

  // SVG & HTML entity/nested bypass guards
  assert.equal(parseSvgDimsAndCheckSafe('<svg xmlns="http://www.w3.org/2000/svg"><use href="https://evil.test/x.svg#a"/></svg>').safe, false);
  assert.equal(parseSvgDimsAndCheckSafe('<svg xmlns="http://www.w3.org/2000/svg"><animate attributeName="href" to="javascript:alert(1)"/></svg>').safe, false);
  assert.equal(parseSvgDimsAndCheckSafe('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="20"/></svg>').safe, true);
  const cleanHtml = sanitizeUntrustedHtml('<scr<script>ipt>alert(1)</script><p onclick="steal()">Safe</p>');
  assert.equal(cleanHtml.includes('&lt;'), true);
  assert.equal(/[<>]/.test(cleanHtml), false, 'all imported tags and attributes must remain inert text');

  // Oversized MPAK7 mesh vertex/triangle headers fail before buffer allocation
  const fakeMeshHeader = Mpak7BinaryAssetCache.encodePacket('blueprint', 65535, 65535, new Uint8Array(64));
  assert.equal(convertMeshMpak7ToGlb(fakeMeshHeader), null);
  const fakeMidiEmpty = Mpak7BinaryAssetCache.encodePacket('audio_pcm', 480, 1, new Uint8Array([0, 0, 60, 64]));
  const midiWav = decodeMidiMpak7ToWav(fakeMidiEmpty, 120);
  assert.ok(midiWav && midiWav.wavBytes.byteLength > 44);
});

test('Stage 2 BoundedLiveAssetBridge enforces LRU count and byte caps and clearMemoryCache', () => {
  const bridge = new BoundedLiveAssetBridge(3, 16, 2);
  bridge.cacheBytes('a', new Uint8Array(6));
  bridge.cacheBytes('b', new Uint8Array(6));
  bridge.cacheBytes('c', new Uint8Array(6));
  // 3 items * 6 = 18 > 16 -> 'a' evicted so b + c = 12 bytes
  assert.equal(bridge.getCacheStats().bytesEntries, 2);
  assert.equal(bridge.getCacheStats().bytesTotal, 12);

  // Adding a 3rd entry inside byte cap fills 3 entries (15 bytes)
  bridge.cacheBytes('d', new Uint8Array(3));
  assert.equal(bridge.getCacheStats().bytesEntries, 3);
  assert.equal(bridge.getCacheStats().bytesTotal, 15);

  // Adding a 4th 1-byte entry triggers count eviction (max 3 entries)
  bridge.cacheBytes('e', new Uint8Array(1));
  assert.equal(bridge.getCacheStats().bytesEntries, 3);
  assert.equal(bridge.getCacheStats().bytesTotal, 10);

  // Oversized buffer > maxBytesTotal is skipped without thrashing existing entries
  bridge.cacheBytes('too_big', new Uint8Array(32));
  assert.equal(bridge.getCacheStats().bytesEntries, 3);
  assert.equal(bridge.getCacheStats().bytesTotal, 10);

  bridge.clearMemoryCache();
  assert.deepEqual(bridge.getCacheStats(), { bytesEntries: 0, bytesTotal: 0, imageEntries: 0 });
});

test('Stage 2 MungilAudioBus guards post-dispose calls, oversized audio payloads, and StrictMode remounts', async () => {
  const bus1 = createMungilAudioBus();
  assert.equal(bus1.toggleMuted(), true);
  bus1.dispose();
  bus1.dispose(); // idempotent double-dispose

  assert.equal(bus1.playCustomSfx(), false);
  const bgmAfterDispose = await bus1.setCustomBgmFromBytes(new Uint8Array([1, 2, 3, 4]), 'audio/ogg');
  assert.equal(bgmAfterDispose.ok, false);
  assert.equal(bgmAfterDispose.reason, 'AUDIO_DISPOSED');

  const sfxAfterDispose = await bus1.setCustomSfxFromBytes(new Uint8Array([1, 2, 3, 4]), 'audio/ogg');
  assert.equal(sfxAfterDispose.ok, false);
  assert.equal(sfxAfterDispose.reason, 'AUDIO_DISPOSED');

  // Fresh instance (StrictMode remount pattern) works independently & enforces payload size cap
  const bus2 = createMungilAudioBus();
  assert.equal(bus2.isMuted(), false);
  const oversized = new Uint8Array(MAX_CUSTOM_AUDIO_BYTES + 1);
  const oversizedRes = await bus2.setCustomBgmFromBytes(oversized, 'audio/ogg');
  assert.equal(oversizedRes.ok, false);
  assert.equal(oversizedRes.reason, 'AUDIO_TOO_LARGE');
  bus2.dispose();
});

test('Stage 3 unified hex color helpers, FNV-1a helper, and heap-free crowd steering permutation invariance', () => {
  assert.deepEqual(parseHexRgb('#38bdf8'), [56, 189, 248]);
  assert.deepEqual(parseHexRgb('#fa2'), [255, 170, 34]);
  assert.equal(rgbToHex(255, 128, 0), '#ff8000');
  assert.equal(rgbToHex(-1, 300, 15.9), '#00ff0f');
  assert.deepEqual(parseHexRgba('#0f0', 180), [0, 255, 0, 180]);
  assert.deepEqual(parseHexRgb('not-hex'), [255, 167, 38]);

  const normOut = new Float32Array(3);
  writeHexRgbNorm('#ffffff', normOut);
  assert.deepEqual(Array.from(normOut), [1, 1, 1]);
  writeHexRgbNorm('#invalid', normOut);
  assert.ok(Math.abs(normOut[0]! - 0.22) < 1e-6);

  assert.equal(computeChecksumUint32('mungil_v7'), parseInt(computeChecksum('mungil_v7'), 16) >>> 0);
  assert.equal(MAX_CHECKSUM_INPUT_CHARS, 8 * 1024 * 1024);
  assert.throws(
    () => computeChecksum('x'.repeat(MAX_CHECKSUM_INPUT_CHARS + 1)),
    /8 MiB character limit/
  );

  const ego = { id: 'ego', x: 0, z: 0, radius: 0.5, desiredX: 1, desiredZ: 0 };
  const swarm = [
    { id: 'n3', x: 1.5, z: 0.3, radius: 0.5, desiredX: 0, desiredZ: 0 },
    { id: 'n1', x: 0.9, z: 0.0, radius: 0.5, desiredX: 0, desiredZ: 0 },
    { id: 'n4', x: 1.5, z: -0.3, radius: 0.5, desiredX: 0, desiredZ: 0 },
    { id: 'n2', x: 0.9, z: 0.0, radius: 0.5, desiredX: 0, desiredZ: 0 },
  ];
  const rForward = computeCrowdSteering3D(ego, swarm, { maxNeighbors: 2 });
  const rReverse = computeCrowdSteering3D(ego, [...swarm].reverse(), { maxNeighbors: 2 });
  assert.deepEqual(rForward, rReverse);
  assert.equal(rForward.neighborCount, 2);
});

test('register VM masks high register index bits while preserving 0..63 RAM bounds and +0 ROTY normalization', () => {
  // Craft instruction words where register nibble has upper bits set (0x12 & 0x0f === 2) and ROTY negative-multiple (-64 -> -0)
  const scratch = createRegisterVmScratch();
  const maskedProgram = new Uint32Array([
    ((0x01 << 24) | (0x12 << 16) | 11) >>> 0,       // LOADI R(0x12 -> R2), #11
    ((0x01 << 24) | (0x23 << 16) | ((-64) & 0xffff)) >>> 0, // LOADI R(0x23 -> R3), #-64
    ((0x03 << 24) | (0x44 << 16) | (0x12 << 8) | 0x12) >>> 0, // ADD R4, R2, R2 => 22
    ((0x08 << 24) | (0x44 << 16) | 42) >>> 0,       // STOREM R4, M42 (valid RAM slot 42 >= 16)
    ((0x07 << 24) | (0x55 << 16) | 42) >>> 0,       // LOADM R5, M42 => 22
    ((0x0d << 24) | (0x66 << 16) | (0x23 << 8)) >>> 0, // ROTY R6, R3 => yaw = 0 (not -0)
    0x0f000000,                                     // HALT
  ]);
  const reuseRes = runRegisterVmReuse(maskedProgram, scratch, 64, { skipVerify: true });
  assert.equal(reuseRes.halted, true);
  assert.equal(reuseRes.registers[2], 11);
  assert.equal(reuseRes.registers[4], 22);
  assert.equal(reuseRes.registers[5], 22);
  assert.equal(reuseRes.registers.length, 16);
  assert.equal(Object.is(reuseRes.yawDeg, 0), true);
  assert.equal(Object.is(reuseRes.registers[6], 0), true);
  assert.deepEqual(reuseRes.memoryNonZero, [{ slot: 42, value: 22 }]);

  // Diagnostic VM must reject M64 via verifier, and skipVerify reuse path traps cleanly with TRAP_MEM_OOB
  const oobProgram = new Uint32Array([
    ((0x01 << 24) | (0 << 16) | 9) >>> 0,
    ((0x08 << 24) | (0 << 16) | 64) >>> 0,
    0x0f000000,
  ]);
  const diagOob = runRegisterVmWithDiagnostics(oobProgram, 64);
  assert.equal(diagOob.result.trap, 'VERIFIER_BLOCKED');
  const runtimeOob = runRegisterVmReuse(oobProgram, scratch, 64, { skipVerify: true });
  assert.equal(runtimeOob.trap, 'TRAP_MEM_OOB');

  // Diagnostic VM also normalizes ROTY -0 to +0 on verified assembly
  const rotyAsm = compileAssembly('LOADI R1, #-64\nROTY R0, R1\nHALT');
  assert.deepEqual(rotyAsm.errors, []);
  const diagRoty = runRegisterVmWithDiagnostics(rotyAsm.instructions, 64);
  assert.equal(diagRoty.result.halted, true);
  assert.equal(Object.is(diagRoty.result.yawDeg, 0), true);
  assert.equal(Object.is(diagRoty.result.registers[0], 0), true);
});

test('consolidated runtime/core utilities, bounded HTTP stream readers, domUtils, and particle color caching', async () => {
  assert.equal(clamp(-5, 0, 10), 0);
  assert.equal(clamp(15, 0, 10), 10);
  assert.equal(clamp(4.5, 0, 10), 4.5);
  assert.equal(clamp(5, 10, 0), 10);
  assert.equal(clamp(Infinity, 0, 1), 1);
  assert.equal(clamp(-Infinity, 0, 1), 0);

  assert.equal(clampByte(-3), 0);
  assert.equal(clampByte(300), 255);
  assert.equal(clampByte(127.9), 127);

  assert.equal(clampFinite(NaN, 1, 5, 3), 3);
  assert.equal(clampFinite('4' as unknown as number, 1, 5, 3), 3);
  assert.equal(clampFinite(9, 1, 5, 3), 5);
  assert.equal(clampFinite(2.5, 1, 5, 3), 2.5);
  assert.equal(clampFinite(Infinity, 0, 1, 0), 0);

  assert.equal(clampInt(4.9, 1, 10, 2), 4);
  assert.equal(clampInt(999, 0, 254, 10), 254);
  assert.equal(clampInt(Infinity, 16, 1280, 320), 320);
  assert.equal(clampInt(2000, 16, 1280, 320), 1280);
  assert.equal(clampInt(Infinity, 1, 10, 2), 2);
  assert.equal(clampInt(-8, 1, 10, 2), 1);

  assert.equal(isPlainRecord({ a: 1 }), true);
  assert.equal(isPlainRecord(Object.create(null)), true);
  assert.equal(isPlainRecord([]), false);
  assert.equal(isPlainRecord(null), false);
  assert.equal(isPlainRecord(new Date()), false);

  assert.equal(isValidBase64('AQID'), true);
  assert.equal(isValidBase64('AQ=='), true);
  assert.equal(isValidBase64('===='), false);
  assert.equal(isValidBase64(''), false);
  assert.equal(isValidBase64('bad!'), false);

  const bytes = new Uint8Array([77, 117, 110, 103, 105, 108]);
  assert.equal(uint8ToBase64(bytes), 'TXVuZ2ls');
  assert.equal(Buffer.from(utf8ToBase64('Mungil ✓'), 'base64').toString('utf8'), 'Mungil ✓');
  assert.equal(utf8ToBase64(''), '');
  assert.deepEqual(base64ToUint8('TXVuZ2ls'), bytes);
  assert.deepEqual(Array.from(base64ToUint8('AAECA/8=')), [0, 1, 2, 3, 255]);
  assert.deepEqual(base64ToUint8(''), new Uint8Array(0));
  assert.equal(fnv1a32BytesHex(bytes), 'a8dde9b1');
  assert.equal(fnv1a32Text('Mungil').toString(16).padStart(8, '0'), 'a8dde9b1');
  assert.notEqual(fnv1a32Text('Mungil'), fnv1a32Text('mungil'));

  assert.equal(truncateCodePoints('abc', 5), 'abc');
  assert.equal(truncateCodePoints('a😀b🚀c', 3), 'a😀b');
  assert.equal(truncateCodePoints('hello', 0), '');

  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(formatBytes(1024 * 1024), '1.00 MB');

  // Within-limit streamed read
  const okStream = new ReadableStream<Uint8Array>({
    start(ctrl) {
      ctrl.enqueue(new TextEncoder().encode('hello '));
      ctrl.enqueue(new TextEncoder().encode('mungil'));
      ctrl.close();
    },
  });
  const okRes = new Response(okStream, { headers: { 'content-length': '12' } });
  assert.equal(await readBoundedResponseText(okRes, 32, { checkContentLength: true }), 'hello mungil');

  // Content-Length early reject (null vs onExceedError)
  const oversizedHeaderNull = new Response('0123456789', { headers: { 'content-length': '10' } });
  assert.equal(await readBoundedResponseBytes(oversizedHeaderNull, 4, { checkContentLength: true }), null);

  const oversizedHeaderThrow = new Response('0123456789', { headers: { 'content-length': '10' } });
  await assert.rejects(
    () => readBoundedResponseBytes(oversizedHeaderThrow, 4, { checkContentLength: true, onExceedError: () => new Error('too big') }),
    /too big/
  );

  // Oversize body stream aborts cleanly
  const bigStream = new ReadableStream<Uint8Array>({
    start(ctrl) {
      ctrl.enqueue(new Uint8Array([1, 2, 3]));
      ctrl.enqueue(new Uint8Array([4, 5, 6]));
      ctrl.close();
    },
  });
  assert.equal(await readBoundedResponseBytes(new Response(bigStream), 4), null);

  // !response.body with emptyIfNoBody option
  const emptyRes = new Response(null, { status: 204 });
  assert.equal(await readBoundedResponseText(emptyRes, 16, { emptyIfNoBody: true }), '');
  assert.deepEqual(await readBoundedResponseBytes(new Response(null, { status: 204 }), 16, { emptyIfNoBody: true }), new Uint8Array(0));

  // ConfigurableParticleEmitter updates cached hex colors cleanly when config colors change
  const emitter = new ConfigurableParticleEmitter();
  const pool = new BoundedParticlePool(16);
  const cfg = createParticlePresetConfig('sparks', { colorHex: '#ff0000', secondaryColorHex: '#ff0000' });
  emitter.emitOne(pool, 0, 0, 0, cfg, 16);
  assert.ok(pool.col[0]! > 0.99 && pool.col[1]! < 0.01 && pool.col[2]! < 0.01);

  cfg.colorHex = '#0000ff';
  cfg.secondaryColorHex = '#0000ff';
  emitter.emitOne(pool, 0, 0, 0, cfg, 16);
  assert.ok(pool.col[3]! < 0.01 && pool.col[4]! < 0.01 && pool.col[5]! > 0.99);
});







test('shared printable ASCII secret validator enforces canonical length and character boundaries', () => {
  assert.equal(isValidPrintableAsciiSecret(' 0123456789abcdef0123456789abcdef '), true);
  assert.equal(isValidPrintableAsciiSecret('x'.repeat(15)), false);
  assert.equal(isValidPrintableAsciiSecret('x'.repeat(16)), true);
  assert.equal(isValidPrintableAsciiSecret('x'.repeat(512)), true);
  assert.equal(isValidPrintableAsciiSecret('x'.repeat(513)), false);
  assert.equal(isValidPrintableAsciiSecret('0123456789abcdef with space'), false);
  assert.equal(isValidPrintableAsciiSecret('0123456789abcdef\nInjected: true'), false);
  assert.equal(isValidPrintableAsciiSecret(undefined), false);
});


test('canonical SplitMix32 preserves unsigned 32-bit output vectors', () => {
  assert.equal(splitMix32(0), 2462723854);
  assert.equal(splitMix32(1), 2527132011);
  assert.equal(splitMix32(0xffffffff), 920564995);
  assert.equal(splitMix32(0x12345678), 74866922);
  assert.equal(splitMix32(-1), splitMix32(0xffffffff));
});

test('canonical runtime smoothstep preserves clamping, cubic easing, and minimum edge-span behavior', () => {
  assert.equal(smoothstep(0, 1, -1), 0);
  assert.equal(smoothstep(0, 1, 0), 0);
  assert.equal(smoothstep(0, 1, 0.5), 0.5);
  assert.equal(smoothstep(0, 1, 1), 1);
  assert.equal(smoothstep(0, 1, 2), 1);
  assert.equal(smoothstep(2, 2, 2), 0);
  assert.ok(Number.isNaN(smoothstep(0, 1, Number.NaN)));
});

test('canonical runtime lerp preserves linear interpolation and extrapolation semantics', () => {
  assert.equal(lerp(2, 4, 0), 2);
  assert.equal(lerp(2, 4, 0.5), 3);
  assert.equal(lerp(2, 4, 1), 4);
  assert.equal(lerp(2, 4, 1.5), 5);
  assert.ok(Number.isNaN(lerp(2, 4, Number.NaN)));
});

test('shared creative cycle permutation is deterministic and covers every index once per cycle', () => {
  for (const length of [1, 2, 3, 7, 13, 18]) {
    const first = Array.from({ length }, (_, index) => selectCyclePermutationIndex(length, index, 0x12345678, 0x2468, 0x9e3779b1, 0x1357));
    const second = Array.from({ length }, (_, index) => selectCyclePermutationIndex(length, index, 0x12345678, 0x2468, 0x9e3779b1, 0x1357));
    assert.deepEqual(first, second);
    assert.deepEqual([...first].sort((a, b) => a - b), Array.from({ length }, (_, index) => index));
    assert.ok(first.every((value) => value >= 0 && value < length));
  }
  assert.equal(selectCyclePermutationIndex(0, 0, 1, 2, 3, 4), -1);
  assert.equal(selectCyclePermutationIndex(7, -1, 1, 2, 3, 4), selectCyclePermutationIndex(7, 0xffffffff, 1, 2, 3, 4));
  assert.equal(selectCyclePermutationIndex(7, Number.NaN, 1, 2, 3, 4), selectCyclePermutationIndex(7, 0, 1, 2, 3, 4));
  assert.equal(selectCyclePermutationIndex(7, Number.POSITIVE_INFINITY, 1, 2, 3, 4), selectCyclePermutationIndex(7, 0, 1, 2, 3, 4));
});
