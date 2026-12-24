import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import {
  computeThemeStepNotes,
  createMungilAudioBus,
  getProceduralMusicTheme,
  STYLE_MUSIC_THEMES,
} from '../engine/audio';
import {
  buildUnifiedAssetContract,
  CANONICAL_FIXED_STEP_HZ,
  CANONICAL_FIXED_STEP_SEC,
  CANONICAL_MAX_DELTA_SEC,
  CANONICAL_MAX_SUBSTEPS,
  CANONICAL_MOBILE_BUDGETS,
  C99_SAVE_HEADER_BYTES,
  C99_SAVE_RECORD_BYTES,
  C99_SAVE_TOTAL_BYTES,
  decodePortableC99WorldSave,
  encodePortableC99WorldSave,
  UNIFIED_ASSET_CLASSES,
  validateUnifiedAssetContract,
  verifyCanonicalContractInvariants,
} from '../engine/canonicalContracts';
import { FixedStepClock } from '../engine/runtime/core';
import { packRleBytes, unpackRleBytes } from '../engine/bytecode';
import {
  ADVERSARIAL_AND_NEGATION_CORPUS,
  GOLDEN_PROMPT_CORPUS,
  runGeneratorAdversarialQaSuite,
  runGeneratorQaSuite,
} from '../engine/generatorQa';
import {
  BoundedLiveAssetBridge,
  isAssetCompatibleWithSlot,
  LIVE_DIRECTIONAL_SPRITE_ORDER,
  LIVE_GAMEPLAY_SLOTS,
  resolveLiveDirectionalSpriteFrame,
  SLOT_TO_UNIFIED_CLASS,
  suggestGameplaySlot,
  validateLiveDirectionalSpriteSheet,
} from '../engine/liveAssetBridge';
import {
  isPlainJsonObject,
} from '../engine/serverSafety';
import {
  intersectRayAabb,
  multiplyQuat,
  normalizeVec3,
  SCENE3D_MAX_NODES,
} from '../engine/runtime/math3d';
import { inspectAssetBytes } from '../engine/storage';
import type { ArtStyleId } from '../engine/types';

const ALL_STYLE_IDS: readonly ArtStyleId[] = [
  'pixel',
  'retro',
  'anime',
  'clay',
  'cyberpunk',
  'dark',
  'flat',
  'vector',
  'watercolor',
  'isometric',
  'raycast',
  'realistis',
  'lowpoly',
];

test('style-adaptive Web Audio procedural music covers all 13 styles, distinct motifs, and finite bounds', () => {
  const seenSignatures = new Set<string>();
  for (const styleId of ALL_STYLE_IDS) {
    const theme = STYLE_MUSIC_THEMES[styleId];
    assert.ok(theme, `missing theme for ${styleId}`);
    assert.equal(theme.styleId, styleId);
    assert.equal(theme.scaleHz.length, 8);
    assert.ok(theme.tempoMs >= 200 && theme.tempoMs <= 500);

    const ch1 = getProceduralMusicTheme(styleId, 1);
    const ch3 = getProceduralMusicTheme(styleId, 3);
    assert.ok(ch3.effectiveTempoMs < ch1.effectiveTempoMs, `${styleId} chapter 3 should accelerate tempo`);
    assert.ok(ch3.pitchFactor < ch1.pitchFactor);

    for (let step = 0; step < 8; step += 1) {
      const notes = computeThemeStepNotes(styleId, 1, step);
      assert.ok(Number.isFinite(notes.leadHz) && notes.leadHz >= 30 && notes.leadHz <= 14_000);
      assert.ok(Number.isFinite(notes.bassHz) && notes.bassHz >= 30 && notes.bassHz <= 14_000);
      assert.ok(Math.abs(notes.pan) <= 0.5);
      if (step % 2 === 1) {
        assert.ok(notes.arpHz !== null && Number.isFinite(notes.arpHz));
      } else {
        assert.equal(notes.arpHz, null);
      }
    }
    seenSignatures.add(`${theme.tempoMs}:${theme.leadWave}:${theme.scaleHz.join(',')}`);
  }
  assert.equal(seenSignatures.size, 13, 'every art style must map to a distinct musical profile');

  const bus = createMungilAudioBus();
  assert.equal(bus.getStyleTheme(), 'pixel');
  bus.setStyleTheme('cyberpunk');
  assert.equal(bus.getStyleTheme(), 'cyberpunk');
  bus.setStyleTheme('unknown_fallback' as ArtStyleId);
  assert.equal(bus.getStyleTheme(), 'pixel');
  bus.dispose();
});

test('P9.7 unified asset contract integrates image, sprite, glb, humanoid, hud, audio, and vfx with mobile caps', () => {
  for (const assetClass of UNIFIED_ASSET_CLASSES) {
    const valid = buildUnifiedAssetContract({
      assetClass,
      assetId: `qa_${assetClass}_01`,
      slotId: assetClass === 'vfx' ? 'vfx_effect' : assetClass === 'hud' ? 'ui_hud' : '2d_hero',
      mime: assetClass === 'audio' ? 'audio/ogg' : assetClass === 'glb' || assetClass === 'humanoid' ? 'model/gltf-binary' : assetClass === 'hud' || assetClass === 'vfx' ? 'application/json' : 'image/png',
      bytes: 1024,
      checksum: 'deadbeef',
      maxParticles: assetClass === 'vfx' ? 32 : undefined,
      triangleCount: assetClass === 'glb' || assetClass === 'humanoid' ? 1200 : undefined,
      accentHex: assetClass === 'hud' ? '#38bdf8' : undefined,
    });
    assert.equal(valid.passesMobileBudget, true);
    assert.deepEqual(validateUnifiedAssetContract(valid), { ok: true });
  }

  // Over-budget VFX & mesh triangles are rejected deterministically
  const tooManyParticles = buildUnifiedAssetContract({
    assetClass: 'vfx',
    assetId: 'over_vfx',
    slotId: 'vfx_effect',
    mime: 'application/json',
    bytes: 512,
    checksum: 'abc',
    maxParticles: 200,
  });
  assert.equal(tooManyParticles.passesMobileBudget, false);

  const tooManyTris = buildUnifiedAssetContract({
    assetClass: 'humanoid',
    assetId: 'heavy_humanoid',
    slotId: '3d_humanoid',
    mime: 'model/gltf-binary',
    bytes: 4096,
    checksum: 'abc',
    triangleCount: CANONICAL_MOBILE_BUDGETS.maxTrianglesPerFrame + 1,
  });
  assert.equal(tooManyTris.passesMobileBudget, false);

  // Bridge slot descriptors & compatibility cover all 7 classes
  const coveredClasses = new Set(LIVE_GAMEPLAY_SLOTS.map((s) => SLOT_TO_UNIFIED_CLASS[s.id]));
  assert.deepEqual(coveredClasses, new Set(UNIFIED_ASSET_CLASSES));

  const hudJson = new TextEncoder().encode(JSON.stringify({ accentHex: '#22d3ee' }));
  const vfxJson = new TextEncoder().encode(JSON.stringify({ primaryHex: '#f43f5e', maxParticles: 16 }));
  const hudInspected = inspectAssetBytes(hudJson, 'theme_hud.json');
  const vfxInspected = inspectAssetBytes(vfxJson, 'spark_vfx.json');
  assert.equal(hudInspected.ok, true);
  assert.equal(vfxInspected.ok, true);
  if (hudInspected.ok && vfxInspected.ok) {
    assert.equal(suggestGameplaySlot(hudInspected.asset), 'ui_hud');
    assert.equal(suggestGameplaySlot(vfxInspected.asset), 'vfx_effect');
    assert.equal(isAssetCompatibleWithSlot(hudInspected.asset, 'ui_hud'), true);
    assert.equal(isAssetCompatibleWithSlot(vfxInspected.asset, 'vfx_effect'), true);
  }

  const bridge = new BoundedLiveAssetBridge();
  bridge.clearMemoryCache();
  const proc = bridge.registerProceduralContract({
    assetClass: 'humanoid',
    assetId: 'bowo_humanoid_gen',
    slotId: '3d_humanoid',
    mime: 'model/gltf-binary',
    bytes: 8192,
    checksum: 'chk1234',
    triangleCount: 2100,
    boneCount: 29,
  });
  assert.equal(proc.passesMobileBudget, true);
  assert.equal(bridge.getUnifiedRegistry().length, 1);
});

test('directional sprite sheet contract validates bounded grid, target slots and 8-way animation timing', () => {
  const directionalTargetSlots = ['2d_hero', '2d_enemy', '2d_companion'] as const;
  const imageMetadata = { kind: 'image' as const, mime: 'image/png' };
  const modelMetadata = { kind: 'model' as const, mime: 'model/gltf-binary' };
  for (const slotId of directionalTargetSlots) {
    assert.ok(LIVE_GAMEPLAY_SLOTS.some((slot) => slot.id === slotId),
      `${slotId} must remain a canonical gameplay slot`);
    assert.equal(SLOT_TO_UNIFIED_CLASS[slotId], 'sprite');
    assert.equal(isAssetCompatibleWithSlot(imageMetadata, slotId), true);
    assert.equal(isAssetCompatibleWithSlot(modelMetadata, slotId), false);
  }

  const sheet = {
    schemaVersion: 1 as const,
    layout: 'frame-columns-direction-rows' as const,
    frameWidth: 128 as const,
    frameHeight: 128 as const,
    columns: 8 as const,
    rows: 8 as const,
    frameCount: 8 as const,
    frameDurationMs: 100,
    loop: true,
    animationName: 'Walk',
    directionOrder: LIVE_DIRECTIONAL_SPRITE_ORDER,
  };
  assert.equal(validateLiveDirectionalSpriteSheet(sheet, 1024, 1024), true);
  assert.equal(validateLiveDirectionalSpriteSheet(sheet, 2048, 1024), false);
  assert.equal(validateLiveDirectionalSpriteSheet({ ...sheet, directionOrder: [...sheet.directionOrder].reverse() }), false);
  assert.equal(validateLiveDirectionalSpriteSheet({ ...sheet, frameDurationMs: 0 }), false);
  assert.equal(validateLiveDirectionalSpriteSheet({ ...sheet, animationName: '../bad' }), false);

  const fourStateSheet = {
    schemaVersion: 2 as const,
    layout: 'animation-frame-columns-direction-rows' as const,
    frameWidth: 64 as const,
    frameHeight: 64 as const,
    columns: 8 as const,
    rows: 32 as const,
    frameCount: 8 as const,
    frameDurationMs: 250,
    loop: true,
    animationName: 'Idle',
    directionOrder: LIVE_DIRECTIONAL_SPRITE_ORDER,
    animationStates: [
      { key: 'idle' as const, animationName: 'Idle', rowOffset: 0, frameDurationMs: 250, loop: true },
      { key: 'walk' as const, animationName: 'Walk', rowOffset: 8, frameDurationMs: 125, loop: true },
      { key: 'jump' as const, animationName: 'Jump', rowOffset: 16, frameDurationMs: 114, loop: false },
      { key: 'attack' as const, animationName: 'Attack', rowOffset: 24, frameDurationMs: 103, loop: false },
    ],
  };
  assert.equal(validateLiveDirectionalSpriteSheet(fourStateSheet, 512, 2048), true);
  assert.equal(validateLiveDirectionalSpriteSheet(fourStateSheet, 1024, 1024), false);
  assert.equal(validateLiveDirectionalSpriteSheet({
    ...fourStateSheet,
    animationStates: fourStateSheet.animationStates.map((state, index) => ({
      ...state,
      rowOffset: index === 3 ? 16 : state.rowOffset,
    })),
  }), false);
  assert.equal(validateLiveDirectionalSpriteSheet({
    ...fourStateSheet,
    animationStates: fourStateSheet.animationStates.slice(0, 3),
  }), false);
  const idleFrame = resolveLiveDirectionalSpriteFrame(fourStateSheet, 0, 1, 1, 0, 'idle');
  assert.ok(idleFrame);
  assert.equal(idleFrame.animationKey, 'idle');
  assert.equal(idleFrame.frameIndex, 0);
  assert.equal(idleFrame.y, 0);
  const walkFrame = resolveLiveDirectionalSpriteFrame(fourStateSheet, 1, 0, 1, 250, 'walk');
  assert.ok(walkFrame);
  assert.equal(walkFrame.animationKey, 'walk');
  assert.equal(walkFrame.frameIndex, 2);
  assert.equal(walkFrame.x, 128);
  assert.equal(walkFrame.y, 10 * 64);
  const jumpFrame = resolveLiveDirectionalSpriteFrame(fourStateSheet, 0, -1, 1, 10_000, 'jump');
  assert.ok(jumpFrame);
  assert.equal(jumpFrame.animationKey, 'jump');
  assert.equal(jumpFrame.frameIndex, 7, 'one-shot jump holds its final frame');
  assert.equal(jumpFrame.y, 20 * 64);
  const attackFrame = resolveLiveDirectionalSpriteFrame(fourStateSheet, 0, 1, 1, 206, 'attack');
  assert.ok(attackFrame);
  assert.equal(attackFrame.animationKey, 'attack');
  assert.equal(attackFrame.frameIndex, 2);
  assert.equal(attackFrame.y, 24 * 64);
  assert.equal(resolveLiveDirectionalSpriteFrame(fourStateSheet, 0, 1, 1, 0, 'unknown' as never), null);

  const directions = [
    [0, 1, 'front'],
    [1, 1, 'front-right'],
    [1, 0, 'right'],
    [1, -1, 'back-right'],
    [0, -1, 'back'],
    [-1, -1, 'back-left'],
    [-1, 0, 'left'],
    [-1, 1, 'front-left'],
  ] as const;
  for (const [vx, vy, expectedDirection] of directions) {
    const rect = resolveLiveDirectionalSpriteFrame(sheet, vx, vy, 1, 250);
    assert.ok(rect);
    assert.equal(rect.direction, expectedDirection);
    assert.equal(rect.frameIndex, 2);
    assert.equal(rect.x, 256);
    assert.equal(rect.y, LIVE_DIRECTIONAL_SPRITE_ORDER.indexOf(expectedDirection) * 128);
    assert.equal(rect.width, 128);
    assert.equal(rect.height, 128);
  }
  assert.equal(resolveLiveDirectionalSpriteFrame(sheet, 0, 0, -1, 0)?.direction, 'left');
  assert.equal(resolveLiveDirectionalSpriteFrame(sheet, 0, 0, 1, 0)?.direction, 'right');
  assert.equal(resolveLiveDirectionalSpriteFrame(sheet, 0, 1, 1, 800)?.frameIndex, 0,
    'looping animation wraps at frame count');
  const oneShot = { ...sheet, loop: false };
  assert.equal(resolveLiveDirectionalSpriteFrame(oneShot, 0, 1, 1, 5000)?.frameIndex, 7,
    'one-shot animation holds its terminal frame');
  assert.equal(resolveLiveDirectionalSpriteFrame(sheet, Number.NaN, 1, 1, 0), null);
});

test('P9.8 generator QA suite passes golden prompt corpus, deterministic replay, E2E 30Hz sim, and .mg differential VM', () => {
  assert.ok(GOLDEN_PROMPT_CORPUS.length >= 10);
  const report = runGeneratorQaSuite(GOLDEN_PROMPT_CORPUS);
  assert.equal(report.totalCases, GOLDEN_PROMPT_CORPUS.length);
  assert.equal(report.passedCases, GOLDEN_PROMPT_CORPUS.length, `Failures: ${JSON.stringify(report.results.filter((r) => !r.passed))}`);
  assert.equal(report.failedCases, 0);
  assert.equal(report.deterministicReplayRate, 1);
  assert.ok(report.results.every((result) =>
    result.assetEvidence === 'synthetic-contract-descriptors-only' &&
    result.mediaArtifactBytesVerified === false
  ), 'descriptor QA must never be reported as real media-byte validation');
  assert.ok(report.avgCaseMs >= 0);
  assert.ok(report.suiteChecksum.length > 0);
});

test('adversarial and negation QA suite verifies intent preservation, conflicts, injection isolation and Unicode safety', () => {
  assert.ok(ADVERSARIAL_AND_NEGATION_CORPUS.length >= 6);
  const report = runGeneratorAdversarialQaSuite(ADVERSARIAL_AND_NEGATION_CORPUS);
  assert.equal(report.totalCases, ADVERSARIAL_AND_NEGATION_CORPUS.length);
  assert.equal(report.passedCases, ADVERSARIAL_AND_NEGATION_CORPUS.length, JSON.stringify(report.results.filter((r) => !r.passed)));
  assert.equal(report.failedCases, 0);
  assert.ok(report.suiteChecksum.length > 0);
});

test('cross-platform conformance fixture matches TS, C99 header constants, and WASM ABI bridge', async () => {
  const fixturePath = path.resolve(process.cwd(), 'portable-core/tests/conformance_v1.json');
  const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8')) as {
    mobileBudget: {
      fixedStepHz: number;
      maxSubsteps: number;
      maxDrawCalls: number;
      maxTrianglesPerFrame: number;
      maxManagedHeapMb: number;
      maxPortableEntities: number;
      maxScene3dNodes: number;
      stepNs30Hz: number;
    };
    portableSaveMng1V2: {
      headerBytes: number;
      recordBytes: number;
      totalBytes: number;
      tick: number;
      activeEntities: Array<{ slot: number; generation: number; x: number; y: number; vx: number; vy: number }>;
      expectedPayloadCrc32: number;
      expectedPayloadCrc32Hex: string;
    };
    math3dVectors: {
      vec3NormalizeInput: { x: number; y: number; z: number };
      vec3NormalizeExpected: { x: number; y: number; z: number };
      quatA: { x: number; y: number; z: number; w: number };
      quatB: { x: number; y: number; z: number; w: number };
      quatMultiplyExpected: { x: number; y: number; z: number; w: number };
      rayAabbHitCase: {
        origin: { x: number; y: number; z: number };
        direction: { x: number; y: number; z: number };
        boxMin: { x: number; y: number; z: number };
        boxMax: { x: number; y: number; z: number };
        expectedHit: boolean;
        expectedDistance: number;
      };
      rleCase: {
        encodedBytes: number[];
        expectedDecodedBytes: number[];
      };
    };
  };

  assert.equal(verifyCanonicalContractInvariants().ok, true);
  assert.equal(CANONICAL_FIXED_STEP_HZ, fixture.mobileBudget.fixedStepHz);
  assert.equal(Math.floor(1_000_000_000 / CANONICAL_FIXED_STEP_HZ), fixture.mobileBudget.stepNs30Hz);
  assert.equal(CANONICAL_MAX_SUBSTEPS, fixture.mobileBudget.maxSubsteps);
  assert.equal(CANONICAL_MOBILE_BUDGETS.maxDrawCalls, fixture.mobileBudget.maxDrawCalls);
  assert.equal(CANONICAL_MOBILE_BUDGETS.maxTrianglesPerFrame, fixture.mobileBudget.maxTrianglesPerFrame);
  assert.equal(CANONICAL_MOBILE_BUDGETS.maxManagedHeapMb, fixture.mobileBudget.maxManagedHeapMb);
  assert.equal(CANONICAL_MOBILE_BUDGETS.maxPortableEntities, fixture.mobileBudget.maxPortableEntities);
  assert.equal(SCENE3D_MAX_NODES, fixture.mobileBudget.maxScene3dNodes);

  const stepClock = new FixedStepClock({
    stepSec: CANONICAL_FIXED_STEP_SEC,
    maxSubsteps: CANONICAL_MAX_SUBSTEPS,
    maxDeltaSec: CANONICAL_MAX_DELTA_SEC,
  });
  let substepsAt200ms = 0;
  stepClock.tick(1000, () => {
    // prime initial clock timestamp
  });
  stepClock.tick(1200, () => {
    substepsAt200ms += 1;
  });
  assert.equal(substepsAt200ms, fixture.mobileBudget.maxSubsteps);

  assert.equal(C99_SAVE_HEADER_BYTES, fixture.portableSaveMng1V2.headerBytes);
  assert.equal(C99_SAVE_RECORD_BYTES, fixture.portableSaveMng1V2.recordBytes);
  assert.equal(C99_SAVE_TOTAL_BYTES, fixture.portableSaveMng1V2.totalBytes);

  // Verify TS MNG1 v2 save matches the exact CRC32 in conformance_v1.json (and portable-core C99)
  const encoded = encodePortableC99WorldSave({
    tick: fixture.portableSaveMng1V2.tick,
    activeEntities: fixture.portableSaveMng1V2.activeEntities,
  });
  assert.equal(encoded.ok, true);
  if (encoded.ok) {
    assert.equal(encoded.bytes.byteLength, fixture.portableSaveMng1V2.totalBytes);
    const dv = new DataView(encoded.bytes.buffer);
    const crc = dv.getUint32(16, true);
    assert.equal(crc, fixture.portableSaveMng1V2.expectedPayloadCrc32);
    assert.equal(crc.toString(16), fixture.portableSaveMng1V2.expectedPayloadCrc32Hex);
    const decoded = decodePortableC99WorldSave(encoded.bytes);
    assert.equal(decoded.ok, true);
  }

  // Verify C99 header constants match fixture
  const cHeader = fs.readFileSync(path.resolve(process.cwd(), 'portable-core/include/mungil/mungil.h'), 'utf8');
  assert.match(cHeader, /MUNGIL_MAX_ENTITIES\s+256u/);
  assert.match(cHeader, /MUNGIL_SAVE_VERSION\s+2u/);
  assert.match(cHeader, /MUNGIL_SAVE_HEADER_SIZE\s+20u/);
  assert.match(cHeader, /MUNGIL_SAVE_RECORD_SIZE\s+24u/);

  // Verify TS math3d parity against shared vectors
  const norm = normalizeVec3(fixture.math3dVectors.vec3NormalizeInput);
  assert.ok(norm);
  assert.ok(Math.abs(norm.x - fixture.math3dVectors.vec3NormalizeExpected.x) < 1e-6);
  assert.ok(Math.abs(norm.y - fixture.math3dVectors.vec3NormalizeExpected.y) < 1e-6);
  assert.ok(Math.abs(norm.z - fixture.math3dVectors.vec3NormalizeExpected.z) < 1e-6);

  const rayHit = intersectRayAabb(
    {
      origin: fixture.math3dVectors.rayAabbHitCase.origin,
      dir: fixture.math3dVectors.rayAabbHitCase.direction,
    },
    {
      min: fixture.math3dVectors.rayAabbHitCase.boxMin,
      max: fixture.math3dVectors.rayAabbHitCase.boxMax,
    }
  );
  assert.equal(rayHit.hit, fixture.math3dVectors.rayAabbHitCase.expectedHit);
  assert.ok(Math.abs(rayHit.tMin - fixture.math3dVectors.rayAabbHitCase.expectedDistance) < 1e-6);

  const qProd = multiplyQuat(fixture.math3dVectors.quatA, fixture.math3dVectors.quatB);
  assert.ok(qProd);
  assert.ok(Math.abs(qProd.x - fixture.math3dVectors.quatMultiplyExpected.x) < 1e-5);
  assert.ok(Math.abs(qProd.y - fixture.math3dVectors.quatMultiplyExpected.y) < 1e-5);
  assert.ok(Math.abs(qProd.z - fixture.math3dVectors.quatMultiplyExpected.z) < 1e-5);
  assert.ok(Math.abs(qProd.w - fixture.math3dVectors.quatMultiplyExpected.w) < 1e-5);

  // Verify raw RLE stream parity via MPAK7 framing + string roundtrip
  const rleFramed = new Uint8Array([0x4d, 0x50, 0x41, 0x4b, 0x37, ...fixture.math3dVectors.rleCase.encodedBytes]);
  assert.equal(unpackRleBytes(rleFramed), '\uFFFD\uFFFD\uFFFDUU');
  assert.equal(unpackRleBytes(new Uint8Array([0x4d, 0x50, 0x41, 0x4b, 0x37, 0, 65])), '');
  const decodedAsciiRle = unpackRleBytes(new Uint8Array([0x4d, 0x50, 0x41, 0x4b, 0x37, 3, 65, 2, 66]));
  assert.equal(decodedAsciiRle, 'AAABB');
  const rawRleDecoded: number[] = [];
  for (let i = 0; i + 1 < fixture.math3dVectors.rleCase.encodedBytes.length; i += 2) {
    const count = fixture.math3dVectors.rleCase.encodedBytes[i]!;
    const val = fixture.math3dVectors.rleCase.encodedBytes[i + 1]!;
    for (let k = 0; k < count; k += 1) rawRleDecoded.push(val);
  }
  assert.deepEqual(rawRleDecoded, fixture.math3dVectors.rleCase.expectedDecodedBytes);
  const mpak7Packed = packRleBytes('AAABB');
  assert.deepEqual(Array.from(mpak7Packed.bytes), [0x4d, 0x50, 0x41, 0x4b, 0x37, 3, 65, 2, 66]);

  // Verify WASM bridge ABI compatibility against MungilWasmRuntime using mock Emscripten heap exports matching conformance_v1.json
  const wasmUrl = pathToFileURL(path.resolve(process.cwd(), 'portable-core/web/mungil-runtime.mjs')).href;
  const { MungilWasmRuntime, MUNGIL_STATUS } = (await import(wasmUrl)) as {
    MungilWasmRuntime: new (mod: Record<string, unknown>) => {
      spawn: (x: number, y: number) => { status: number; handle: number };
      setVelocity: (h: number, vx: number, vy: number) => number;
      step: () => number;
      read: (h: number) => { status: number; entity: { x: number; y: number; vx: number; vy: number } | null };
      serialize: () => { status: number; data: Uint8Array | null };
      dispose: () => void;
    };
    MUNGIL_STATUS: Record<string, number>;
  };

  const heap = new ArrayBuffer(128 * 1024);
  const heapU8 = new Uint8Array(heap);
  const heap32 = new Int32Array(heap);
  const heapU32 = new Uint32Array(heap);
  const view = new DataView(heap);
  let nextAlloc = 4096;
  const mockEntities = new Map<number, { x: number; y: number; vx: number; vy: number }>();
  const mockModule = {
    HEAP8: new Int8Array(heap),
    HEAPU8: heapU8,
    HEAP32: heap32,
    HEAPU32: heapU32,
    _malloc: (n: number) => {
      const ptr = nextAlloc;
      nextAlloc += Math.max(8, (n + 7) & ~7);
      return ptr;
    },
    _free: () => undefined,
    _mungil_wasm_abi_version: () => 1,
    _mungil_wasm_save_max_size: () => fixture.portableSaveMng1V2.totalBytes,
    _mungil_wasm_world_create: () => 1,
    _mungil_wasm_world_destroy: () => undefined,
    _mungil_wasm_world_spawn: (_w: number, x: number, y: number, outPtr: number) => {
      const handle = (1 << 16) | 1;
      mockEntities.set(handle, { x, y, vx: 0, vy: 0 });
      view.setUint32(outPtr, handle, true);
      return MUNGIL_STATUS.OK;
    },
    _mungil_wasm_world_destroy_entity: (_w: number, h: number) =>
      mockEntities.delete(h) ? MUNGIL_STATUS.OK : MUNGIL_STATUS.NOT_FOUND,
    _mungil_wasm_world_set_velocity: (_w: number, h: number, vx: number, vy: number) => {
      const ent = mockEntities.get(h);
      if (!ent) return MUNGIL_STATUS.NOT_FOUND;
      ent.vx = vx;
      ent.vy = vy;
      return MUNGIL_STATUS.OK;
    },
    _mungil_wasm_world_step: () => {
      for (const ent of mockEntities.values()) {
        ent.x += ent.vx;
        ent.y += ent.vy;
      }
      return MUNGIL_STATUS.OK;
    },
    _mungil_wasm_world_read: (_w: number, h: number, xPtr: number, yPtr: number, vxPtr: number, vyPtr: number) => {
      const ent = mockEntities.get(h);
      if (!ent) return MUNGIL_STATUS.NOT_FOUND;
      view.setInt32(xPtr, ent.x, true);
      view.setInt32(yPtr, ent.y, true);
      view.setInt32(vxPtr, ent.vx, true);
      view.setInt32(vyPtr, ent.vy, true);
      return MUNGIL_STATUS.OK;
    },
    _mungil_wasm_world_serialize: (_w: number, outPtr: number, cap: number, outLenPtr: number) => {
      if (!encoded.ok || cap < encoded.bytes.byteLength) return MUNGIL_STATUS.BUFFER_TOO_SMALL;
      heapU8.set(encoded.bytes, outPtr);
      view.setUint32(outLenPtr, encoded.bytes.byteLength, true);
      return MUNGIL_STATUS.OK;
    },
    _mungil_wasm_world_deserialize: () => MUNGIL_STATUS.OK,
  };

  const wasmRt = new MungilWasmRuntime(mockModule);
  const sp = wasmRt.spawn(1024, -512);
  assert.equal(sp.status, MUNGIL_STATUS.OK);
  assert.equal(wasmRt.setVelocity(sp.handle, 12, -8), MUNGIL_STATUS.OK);
  assert.equal(wasmRt.step(), MUNGIL_STATUS.OK);
  assert.deepEqual(wasmRt.read(sp.handle).entity, { x: 1036, y: -520, vx: 12, vy: -8 });
  const ser = wasmRt.serialize();
  assert.equal(ser.status, MUNGIL_STATUS.OK);
  assert.equal(ser.data?.byteLength, fixture.portableSaveMng1V2.totalBytes);
  wasmRt.dispose();

  // Security validation: plain-object JSON root checks
  assert.equal(isPlainJsonObject({ prompt: 'test' }), true);
  assert.equal(isPlainJsonObject([]), false);
  assert.equal(isPlainJsonObject('raw'), false);
  assert.equal(isPlainJsonObject(null), false);
});
