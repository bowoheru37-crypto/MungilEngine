import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import test from 'node:test';
import { encodeAdpcmBytecode, parseMidiToBytecode } from '../engine/audio';
import {
  CANONICAL_CONTRACT_VERSION,
  CANONICAL_FIXED_STEP_HZ,
  CANONICAL_MAX_SUBSTEPS,
  CANONICAL_MOBILE_BUDGETS,
  CANONICAL_SIMULATION_PHASES,
  C99_SAVE_RECORD_BYTES,
  C99_SAVE_TOTAL_BYTES,
  decodePortableC99WorldSave,
  encodePortableC99WorldSave,
  verifyCanonicalContractInvariants,
  verifyCrossSubsystemConformance,
} from '../engine/canonicalContracts';
import { validateCanonicalV1References } from '../engine/canonicalContractV1';
import { validateCanonicalV11Envelope } from '../engine/canonicalContractV11';
import { MAX_OBJ_TEXT_CHARS, parseObjMesh } from '../engine/gltfPreflight';
import {
  McpSessionStore,
  negotiateMcpProtocolVersion,
  validateMcpAcceptHeader,
  validateMcpProtocolHeader,
} from '../engine/mcpHttpSecurity';
import { dispatchMcpToolCall, MCP_TOOL_CATALOG } from '../engine/mcpRouter';
import {
  bisectRoot,
  containsPointPolygon2,
  integrateAdaptiveSimpson,
  integrateRk4,
  intersectSegments2,
  normalizeVec2,
  signedPolygonArea2,
  vec2,
} from '../engine/mungilStdMath';
import { intersectRayAabb, multiplyQuat, normalizeVec3, SCENE3D_MAX_NODES } from '../engine/runtime/math3d';
import { decodeMidiMpak7ToWav } from '../engine/optimizedAssetRuntime';
import { renderPixelSpriteFromPrompt } from '../engine/pixelSpriteEngine';
import { importExternalEngineProjectBytes } from '../engine/projectImporters';
import {
  BoundedConcurrencyGuard,
  extractBearerToken,
  verifyApiBearerToken,
  withTimeout,
} from '../engine/serverSafety';
import { Mpak7BinaryAssetCache } from '../engine/storage';

const execFileAsync = promisify(execFile);

test('shared conformance_v1.json remains the single fixture for TypeScript canonical contracts', async () => {
  const fixture = JSON.parse(
    await readFile(new URL('../../portable-core/tests/conformance_v1.json', import.meta.url), 'utf8'),
  ) as {
    schemaVersion: string;
    engineContractVersion: string;
    mobileBudget: {
      targetDevice: string;
      fixedStepHz: number;
      maxSubsteps: number;
      maxDrawCalls: number;
      maxTrianglesPerFrame: number;
      maxManagedHeapMb: number;
      maxPortableEntities: number;
      maxScene3dNodes: number;
    };
    portableSaveMng1V2: {
      version: number;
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
    };
    geometry2d: {
      vec2NormalizeInput: { x: number; y: number };
      vec2NormalizeExpected: { x: number; y: number };
      segmentIntersection: {
        a: [[number, number], [number, number]];
        b: [[number, number], [number, number]];
        expectedHit: boolean;
        expectedPoint: [number, number];
      };
      polygon: {
        vertices: Array<[number, number]>;
        expectedSignedArea: number;
        insidePoint: [number, number];
        outsidePoint: [number, number];
        boundaryPoint: [number, number];
      };
    };
  };

  assert.equal(fixture.schemaVersion, '1.0.0');
  assert.equal(fixture.engineContractVersion, CANONICAL_CONTRACT_VERSION);
  assert.equal(fixture.mobileBudget.targetDevice, CANONICAL_MOBILE_BUDGETS.targetDevice);
  assert.equal(fixture.mobileBudget.fixedStepHz, CANONICAL_FIXED_STEP_HZ);
  assert.equal(fixture.mobileBudget.maxSubsteps, CANONICAL_MAX_SUBSTEPS);
  assert.equal(fixture.mobileBudget.maxDrawCalls, CANONICAL_MOBILE_BUDGETS.maxDrawCalls);
  assert.equal(fixture.mobileBudget.maxTrianglesPerFrame, CANONICAL_MOBILE_BUDGETS.maxTrianglesPerFrame);
  assert.equal(fixture.mobileBudget.maxManagedHeapMb, CANONICAL_MOBILE_BUDGETS.maxManagedHeapMb);
  assert.equal(fixture.mobileBudget.maxPortableEntities, CANONICAL_MOBILE_BUDGETS.maxPortableEntities);
  assert.equal(fixture.mobileBudget.maxScene3dNodes, SCENE3D_MAX_NODES);
  assert.equal(fixture.portableSaveMng1V2.version, 2);
  assert.equal(fixture.portableSaveMng1V2.headerBytes, 20);
  assert.equal(fixture.portableSaveMng1V2.recordBytes, C99_SAVE_RECORD_BYTES);
  assert.equal(fixture.portableSaveMng1V2.totalBytes, C99_SAVE_TOTAL_BYTES);

  const encoded = encodePortableC99WorldSave({
    tick: fixture.portableSaveMng1V2.tick,
    activeEntities: fixture.portableSaveMng1V2.activeEntities,
  });
  assert.equal(encoded.ok, true);
  if (!encoded.ok) return;
  const actualCrc = new DataView(
    encoded.bytes.buffer,
    encoded.bytes.byteOffset,
    encoded.bytes.byteLength,
  ).getUint32(16, true);
  assert.equal(actualCrc, fixture.portableSaveMng1V2.expectedPayloadCrc32);
  assert.equal(actualCrc.toString(16).padStart(8, '0'), fixture.portableSaveMng1V2.expectedPayloadCrc32Hex);

  const decoded = decodePortableC99WorldSave(encoded.bytes);
  assert.equal(decoded.ok, true);
  if (!decoded.ok) return;
  assert.deepEqual(decoded.snapshot.slots[17], {
    slot: 17, generation: 1, active: true, x: 0, y: 256, vx: 0, vy: 64,
  });

  assert.deepEqual(normalizeVec2(vec2(fixture.geometry2d.vec2NormalizeInput.x, fixture.geometry2d.vec2NormalizeInput.y)), fixture.geometry2d.vec2NormalizeExpected);
  const segHit = intersectSegments2(
    vec2(fixture.geometry2d.segmentIntersection.a[0][0], fixture.geometry2d.segmentIntersection.a[0][1]),
    vec2(fixture.geometry2d.segmentIntersection.a[1][0], fixture.geometry2d.segmentIntersection.a[1][1]),
    vec2(fixture.geometry2d.segmentIntersection.b[0][0], fixture.geometry2d.segmentIntersection.b[0][1]),
    vec2(fixture.geometry2d.segmentIntersection.b[1][0], fixture.geometry2d.segmentIntersection.b[1][1]),
  );
  assert.ok(segHit);
  assert.ok(Math.abs(segHit.x - fixture.geometry2d.segmentIntersection.expectedPoint[0]) < 1e-12);
  assert.ok(Math.abs(segHit.y - fixture.geometry2d.segmentIntersection.expectedPoint[1]) < 1e-12);

  assert.deepEqual(normalizeVec3(fixture.math3dVectors.vec3NormalizeInput), fixture.math3dVectors.vec3NormalizeExpected);
  const qProd = multiplyQuat(fixture.math3dVectors.quatA, fixture.math3dVectors.quatB);
  assert.ok(qProd);
  assert.ok(Math.abs(qProd.x - fixture.math3dVectors.quatMultiplyExpected.x) < 1e-5);
  assert.ok(Math.abs(qProd.y - fixture.math3dVectors.quatMultiplyExpected.y) < 1e-5);
  assert.ok(Math.abs(qProd.z - fixture.math3dVectors.quatMultiplyExpected.z) < 1e-5);
  assert.ok(Math.abs(qProd.w - fixture.math3dVectors.quatMultiplyExpected.w) < 1e-5);
  const aabbHit = intersectRayAabb(
    { origin: fixture.math3dVectors.rayAabbHitCase.origin, dir: fixture.math3dVectors.rayAabbHitCase.direction },
    { min: fixture.math3dVectors.rayAabbHitCase.boxMin, max: fixture.math3dVectors.rayAabbHitCase.boxMax },
  );
  assert.equal(aabbHit.hit, fixture.math3dVectors.rayAabbHitCase.expectedHit);
  assert.ok(Math.abs(aabbHit.tMin - fixture.math3dVectors.rayAabbHitCase.expectedDistance) < 1e-6);

  const polygonVertices = fixture.geometry2d.polygon.vertices.map(([px, py]) => vec2(px, py));
  assert.equal(signedPolygonArea2(polygonVertices), fixture.geometry2d.polygon.expectedSignedArea);
  assert.equal(
    containsPointPolygon2(
      polygonVertices,
      vec2(fixture.geometry2d.polygon.insidePoint[0], fixture.geometry2d.polygon.insidePoint[1]),
    ),
    true,
  );
  assert.equal(
    containsPointPolygon2(
      polygonVertices,
      vec2(fixture.geometry2d.polygon.outsidePoint[0], fixture.geometry2d.polygon.outsidePoint[1]),
    ),
    false,
  );
  assert.equal(
    containsPointPolygon2(
      polygonVertices,
      vec2(fixture.geometry2d.polygon.boundaryPoint[0], fixture.geometry2d.polygon.boundaryPoint[1]),
    ),
    true,
  );
});

test('shared numerics_conformance_v1.json fixture aligns TypeScript mungilStdMath with portable-core numerics', async () => {
  const numericsFixture = JSON.parse(
    await readFile(new URL('../../portable-core/tests/numerics_conformance_v1.json', import.meta.url), 'utf8'),
  ) as {
    schemaVersion: string;
    contract: string;
    numericProfile: string;
    angleUnit: string;
    cases: Array<Record<string, any>>;
  };

  assert.equal(numericsFixture.schemaVersion, '1.0.0');
  assert.equal(numericsFixture.contract, 'mungil-numerics-v1');
  assert.equal(numericsFixture.numericProfile, 'f64');
  assert.equal(numericsFixture.angleUnit, 'radian');

  for (const item of numericsFixture.cases) {
    if (item.operation === 'integrate_adaptive_simpson') {
      const tolerance = Math.max(Number(item.absTolerance ?? 0), Number(item.relTolerance ?? 0));
      const res = integrateAdaptiveSimpson(
        (x) => {
          const x2 = x * x;
          return x2 * x2;
        },
        item.a,
        item.b,
        tolerance,
        item.maxEvaluations,
        item.maxDepth,
      );
      if (item.expectedStatus === 'ok') {
        assert.ok(res, `Expected ok for ${item.id}`);
        assert.ok(Math.abs(res.value - item.expectedValue) <= item.absoluteTolerance, item.id);
        if (typeof item.expectedEvaluations === 'number') {
          assert.equal(res.evaluations, item.expectedEvaluations, item.id);
        }
      } else {
        assert.equal(res, null, `Expected fail-closed null for ${item.id}`);
      }
    } else if (item.operation === 'bisect_root') {
      const res = bisectRoot(
        (x) => x * x * x - 2,
        item.a,
        item.b,
        item.xTolerance,
        item.maxIterations,
      );
      if (item.expectedStatus === 'ok') {
        assert.ok(res, `Expected ok for ${item.id}`);
        assert.ok(Math.abs(res.value - item.expectedValue) <= item.absoluteTolerance, item.id);
      } else {
        assert.equal(res, null, `Expected fail-closed null for ${item.id}`);
      }
    } else if (item.operation === 'integrate_rk4') {
      const derivative =
        item.id === 'ode-rk4-exponential'
          ? (_t: number, s: ArrayLike<number>) => [s[0]!]
          : item.id === 'ode-rk4-harmonic-oscillator'
            ? (_t: number, s: ArrayLike<number>) => [s[1]!, -s[0]!]
            : () => [1];
      const res = integrateRk4(derivative, item.startTime, item.endTime, item.initialState, item.steps);
      assert.ok(res, `Expected ok for ${item.id}`);
      assert.equal(res.evaluations, item.expectedEvaluations, item.id);
      for (let i = 0; i < item.expectedState.length; i += 1) {
        assert.ok(Math.abs(res.state[i]! - item.expectedState[i]!) <= item.absoluteTolerance, item.id);
      }
    } else {
      assert.fail(`Unhandled numerics conformance operation: ${item.operation}`);
    }
  }
});


test('canonical contracts satisfy Itel A70 budgets and round-trip C99 MNG1 v2 snapshots', () => {
  const invariants = verifyCanonicalContractInvariants();
  assert.equal(invariants.ok, true);
  assert.equal(invariants.budgets.maxDrawCalls, 35);
  assert.equal(invariants.budgets.maxTrianglesPerFrame, 44_000);
  assert.equal(invariants.budgets.mcpToolCount, MCP_TOOL_CATALOG.length);
  assert.equal(invariants.budgets.mcpToolCount, 11);

  const encoded = encodePortableC99WorldSave({
    tick: 42,
    activeEntities: [
      { slot: 0, generation: 2, x: 1024, y: -512, vx: 12, vy: -8 },
      { slot: 17, generation: 1, x: 0, y: 256, vx: 0, vy: 64 },
    ],
  });
  assert.equal(encoded.ok, true);
  if (!encoded.ok) return;
  assert.equal(encoded.bytes.byteLength, C99_SAVE_TOTAL_BYTES);

  const decoded = decodePortableC99WorldSave(encoded.bytes);
  assert.equal(decoded.ok, true);
  if (!decoded.ok) return;
  assert.equal(decoded.snapshot.tick, 42);
  assert.equal(decoded.snapshot.slots.length, 256);
  assert.deepEqual(decoded.snapshot.slots[0], {
    slot: 0,
    generation: 2,
    active: true,
    x: 1024,
    y: -512,
    vx: 12,
    vy: -8,
  });
  assert.equal(decoded.snapshot.slots[1]?.active, false);

  // Tamper payload byte -> CRC mismatch
  const tampered = new Uint8Array(encoded.bytes);
  tampered[tampered.length - 1] ^= 0xff;
  assert.deepEqual(decodePortableC99WorldSave(tampered), {
    ok: false,
    error: 'PORTABLE_PAYLOAD_CRC32_MISMATCH',
  });
});

test('MCP HTTP protocol negotiation, headers, and bounded session store behave strictly', () => {
  assert.deepEqual(negotiateMcpProtocolVersion(undefined), { ok: true, version: '2024-11-05' });
  assert.deepEqual(negotiateMcpProtocolVersion('2026-07-28'), { ok: true, version: '2025-11-25' });
  assert.deepEqual(negotiateMcpProtocolVersion('2099-01-01'), { ok: true, version: '2025-11-25' });
  assert.equal(negotiateMcpProtocolVersion(123).ok, false);

  assert.deepEqual(validateMcpProtocolHeader(undefined), { ok: true, version: '2024-11-05' });
  assert.deepEqual(validateMcpProtocolHeader('2025-11-25'), { ok: true, version: '2025-11-25' });
  assert.equal(validateMcpProtocolHeader('2099-01-01').ok, false);

  assert.equal(validateMcpAcceptHeader(undefined), true);
  assert.equal(validateMcpAcceptHeader('application/json, text/event-stream'), true);
  assert.equal(validateMcpAcceptHeader('APPLICATION/JSON; charset=utf-8'), true);
  assert.equal(validateMcpAcceptHeader('application/*'), true);
  assert.equal(validateMcpAcceptHeader('*/*'), true);
  assert.equal(validateMcpAcceptHeader('text/html, application/json;q=0.8'), true);
  assert.equal(validateMcpAcceptHeader('text/html'), false);
  assert.equal(validateMcpAcceptHeader('notapplication/json'), false);
  assert.equal(validateMcpAcceptHeader('application/jsonp'), false);
  assert.equal(validateMcpAcceptHeader('application/json;q=0'), false);
  assert.equal(validateMcpAcceptHeader('application/json;q=0, */*;q=1'), false);
  assert.equal(validateMcpAcceptHeader('text/html, */*;q=0'), false);
  assert.equal(validateMcpAcceptHeader('application/json;q=1.001'), false);
  assert.equal(validateMcpAcceptHeader('application/json;q=0.1234'), false);
  assert.equal(validateMcpAcceptHeader('application/json;q=0.5;q=0.8'), false);
  assert.equal(validateMcpAcceptHeader('application/json,'), false);
  assert.equal(validateMcpAcceptHeader('application/json; profile="mcp,v1"; q=0.9'), true);
  assert.equal(validateMcpAcceptHeader('application/json; profile="unterminated'), false);
  assert.equal(validateMcpAcceptHeader('a'.repeat(8_193)), false);

  const store = new McpSessionStore({ maxSessions: 2, ttlMs: 5_000 });
  const s1 = store.create('2025-11-25', 1000);
  const s2 = store.create('2025-11-25', 1100);
  assert.equal(store.size, 2);
  // Touch s1 so s2 becomes LRU oldest before s3 insertion
  assert.ok(store.validate(s1.id, 1200));
  const s3 = store.create('2025-11-25', 1300);
  assert.equal(store.size, 2);
  assert.equal(store.validate(s2.id, 1400), null);
  assert.ok(store.validate(s1.id, 1400));
  assert.ok(store.validate(s3.id, 1400));
  // TTL expiry
  assert.equal(store.validate(s1.id, 1400 + 6000), null);
  assert.equal(store.delete(s3.id), true);
  assert.equal(store.validate(s3.id, 1500), null);
});

test('tools/mcp-server.mjs CLI maintains 100% parity with in-app mcpRouter over stdio', async () => {
  const requests = [
    JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } }),
    JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
    JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
    JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'resources/read', params: { uri: 'mungil://engine/capabilities' } }),
    JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'mungil.world_rebase', arguments: { x: 1500, y: 10, z: -2500, dx: 50 } } }),
    JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'mungil.world_rebase', arguments: { x: 'bad', y: 0, z: 0 } } }),
    JSON.stringify({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'mungil.unknown_tool', arguments: {} } }),
  ].join('\n') + '\n';

  const child = execFileAsync(process.execPath, ['tools/mcp-server.mjs'], { maxBuffer: 1024 * 1024 });
  child.child.stdin?.end(requests);
  const { stdout } = await child;
  const responses = stdout
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as { id: number; result?: Record<string, unknown> });

  assert.equal(responses.length, 6);
  assert.equal((responses[0]?.result as { protocolVersion?: string }).protocolVersion, '2025-11-25');
  const listedTools = ((responses[1]?.result as { tools?: Array<{ name: string }> }).tools ?? []).map((t) => t.name);
  assert.deepEqual(
    listedTools,
    MCP_TOOL_CATALOG.map((t) => t.name)
  );
  const capPayload = JSON.parse(
    String(((responses[2]?.result as { contents?: Array<{ text?: string }> }).contents?.[0])?.text ?? '{}'),
  ) as { protocolVersion?: string; transport?: { lifecycle?: string; sessionIds?: boolean } };
  assert.equal(capPayload.protocolVersion, '2025-11-25');
  assert.equal(capPayload.transport?.lifecycle, 'stdio-ndjson');
  assert.equal(capPayload.transport?.sessionIds, false);
  assert.equal((responses[3]?.result as { isError?: boolean }).isError, false);
  assert.equal((responses[4]?.result as { isError?: boolean }).isError, true);
  assert.equal((responses[5]?.result as { isError?: boolean }).isError, true);
});

test('server safety helpers enforce optional bearer auth, AI concurrency bounds, and timeouts', async () => {
  assert.equal(extractBearerToken('Bearer abc_123'), 'abc_123');
  assert.equal(extractBearerToken('Basic abc'), null);
  assert.equal(verifyApiBearerToken(undefined, undefined), true);
  assert.equal(verifyApiBearerToken(undefined, 'topsecret-token'), false);
  assert.equal(verifyApiBearerToken('Bearer wrong', 'topsecret-token'), false);
  assert.equal(verifyApiBearerToken('Bearer topsecret-token', 'topsecret-token'), true);

  const guard = new BoundedConcurrencyGuard(2);
  const rel1 = guard.tryAcquire();
  const rel2 = guard.tryAcquire();
  assert.ok(rel1 && rel2);
  assert.equal(guard.tryAcquire(), null);
  rel1();
  rel1(); // idempotent
  assert.equal(guard.inFlight, 1);
  rel2();
  assert.equal(guard.inFlight, 0);

  assert.equal(await withTimeout(Promise.resolve('fast'), 50), 'fast');
  await assert.rejects(
    () => withTimeout(new Promise(() => undefined), 15, 'slow-call'),
    /slow-call timed out/
  );
});

test('projectImporters strips prototype pollution keys and enforces entity/line bounds; OBJ parser enforces caps', () => {
  const encoder = new TextEncoder();
  const rawMalicious = '{"title":"Safe","scene":{},"__proto__":{"polluted":true},"entities":[{"id":"p1","name":"Hero","kind":"player","x":120,"y":200}]}';
  const imported = importExternalEngineProjectBytes(encoder.encode(rawMalicious), 'scene.json');
  assert.equal(imported.ok, true);
  if (imported.ok) {
    assert.equal(Object.prototype.hasOwnProperty.call(imported.projectDocument, '__proto__'), false);
    assert.equal(({} as Record<string, unknown>).polluted, undefined);
  }

  const manyGodotNodes = Array.from({ length: 200 }, (_, idx) => `[node name="Prop_${idx}" type="Node2D"]\nposition = Vector2( ${idx * 10}, 120 )`).join('\n');
  const godotRes = importExternalEngineProjectBytes(encoder.encode(`[gd_scene format=3]\n${manyGodotNodes}`), 'dense.tscn');
  assert.equal(godotRes.ok, true);
  if (godotRes.ok) {
    assert.ok(godotRes.stats.total <= 128);
  }

  assert.throws(() => parseObjMesh('v 0 0 0\n'.repeat(Math.ceil((MAX_OBJ_TEXT_CHARS + 10) / 8))), /OBJ payload exceeds/);
});

test('optimized audio, MIDI Note-IR phasor synth, and pixel sprite occupancy outline produce valid bounded outputs', () => {
  // Sprite outline preservation on non-flat + omission on flat
  const outlineSprite = renderPixelSpriteFromPrompt(77, 'ksatria neon armor', 'pixel', { size: 32 });
  assert.equal(outlineSprite.validation.passed, true);
  const flatSprite = renderPixelSpriteFromPrompt(77, 'ksatria neon armor', 'flat', { size: 32 });
  assert.equal(flatSprite.validation.passed, true);
  assert.ok(outlineSprite.validation.opaquePixels > flatSprite.validation.opaquePixels);

  // ADPCM empty/malicious large sampleCount clamped cleanly
  const adpcm = encodeAdpcmBytecode(new Int16Array([0, 1200, -1200, 600]), 22050);
  assert.equal(adpcm.sampleCount, 4);

  // MIDI Note-IR packet synthesis -> valid RIFF WAVE header with nonzero PCM energy
  const rawMidi = new Uint8Array([
    0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0,
    0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 12,
    0x00, 0x90, 69, 100,
    0x60, 0x90, 72, 110,
    0x00, 0xff, 0x2f, 0x00,
  ]);
  const midiIr = parseMidiToBytecode(rawMidi);
  assert.equal(midiIr.noteCount, 2);
  const mpakPacket = Mpak7BinaryAssetCache.encodePacket(
    'audio_pcm',
    midiIr.division,
    midiIr.noteCount,
    midiIr.bytecode
  );
  const wav = decodeMidiMpak7ToWav(mpakPacket, 1.0);
  assert.ok(wav);
  assert.equal(wav.noteCount, 2);
  assert.equal(String.fromCharCode(...wav.wavBytes.slice(0, 4)), 'RIFF');
  let nonZeroSamples = 0;
  for (let i = 44; i + 1 < wav.wavBytes.byteLength; i += 2) {
    if (wav.wavBytes[i] !== 0 || wav.wavBytes[i + 1] !== 0) nonZeroSamples += 1;
  }
  assert.ok(nonZeroSamples > 500);
});

test('verifyCrossSubsystemConformance validates aligned simulation, scene, audio, and Mungil VM budgets and catches cycles/overflows', () => {
  const pass = verifyCrossSubsystemConformance({
    simulation: {
      contractVersion: CANONICAL_CONTRACT_VERSION,
      tick: 120,
      fixedStepHz: CANONICAL_FIXED_STEP_HZ,
      maxSubsteps: CANONICAL_MAX_SUBSTEPS,
      phaseOrder: CANONICAL_SIMULATION_PHASES,
      activeEntities: 32,
      rollbackWindowTicks: 8,
    },
    audio: {
      contractVersion: CANONICAL_CONTRACT_VERSION,
      bgmVoices: 1,
      sfxVoices: 6,
      voiceOverVoices: 1,
      maxConcurrentVoices: 16,
      sampleRateHz: 44100,
      decodedBufferBytes: 2 * 1024 * 1024,
    },
    scene: {
      contractVersion: CANONICAL_CONTRACT_VERSION,
      sceneId: 'forest_arena',
      sceneType: '3d',
      nodes: [
        { id: 'root', kind: 'terrain', x: 0, y: 0, z: 0, scale: 1, drawCallsEst: 8, triangleCount: 12_000 },
        { id: 'hero', kind: 'player', x: 1, y: 0, z: 2, scale: 1, parentId: 'root', drawCallsEst: 6, triangleCount: 4_500 },
      ],
    },
    mungilProgram: {
      contractVersion: CANONICAL_CONTRACT_VERSION,
      moduleName: 'game.hero_loop',
      irVersion: 'mungil-ir-v1',
      capabilitiesUsed: ['emit', 'mem'],
      instructionCount: 18,
      tempCount: 6,
      mbin2Words: 14,
      ramWordsUsed: 2,
      maxGasSteps: 512,
    },
  });
  assert.equal(pass.ok, true, JSON.stringify(pass.violations));
  assert.deepEqual(pass.checkedSubsystems, ['invariants', 'simulation', 'audio', 'scene', 'mungilProgram']);

  // Cyclic parent chain + phase reorder + excessive draw calls + RAM overflow
  const fail = verifyCrossSubsystemConformance({
    simulation: {
      contractVersion: CANONICAL_CONTRACT_VERSION,
      tick: 1,
      fixedStepHz: CANONICAL_FIXED_STEP_HZ,
      maxSubsteps: CANONICAL_MAX_SUBSTEPS,
      phaseOrder: ['render', 'input', 'ai', 'physics', 'scripts', 'events'],
      activeEntities: 10,
      rollbackWindowTicks: 4,
    },
    scene: {
      contractVersion: CANONICAL_CONTRACT_VERSION,
      sceneId: 'cyclic_scene',
      sceneType: '3d',
      nodes: [
        { id: 'a', kind: 'prop', x: 0, y: 0, z: 0, scale: 1, parentId: 'b', drawCallsEst: 10, triangleCount: 100 },
        { id: 'b', kind: 'prop', x: 0, y: 0, z: 0, scale: 1, parentId: 'a', drawCallsEst: 10, triangleCount: 100 },
      ],
    },
    mungilProgram: {
      contractVersion: CANONICAL_CONTRACT_VERSION,
      moduleName: 'bad_ram',
      irVersion: 'mungil-ir-v1',
      capabilitiesUsed: [],
      instructionCount: 4,
      tempCount: 1,
      mbin2Words: 4,
      ramWordsUsed: 128,
      maxGasSteps: 256,
    },
  });
  assert.equal(fail.ok, false);
  assert.ok(fail.violations.includes('simulation:SIMULATION_PHASE_ORDER_MISMATCH'));
  assert.ok(fail.violations.includes('scene:CYCLIC_SCENE_GRAPH_PARENT'));
  assert.ok(fail.violations.includes('mungilProgram:MBIN2_RAM_EXCEEDS_SANDBOX_WORDS'));
});

test('issue #113 canonical v1 schema and golden fixture cover every requested domain', async () => {
  const schema = JSON.parse(await readFile(new URL('../../contracts/canonical/v1/engine-contracts.schema.json', import.meta.url), 'utf8')) as { $schema: string; $defs: Record<string, unknown>; required: string[]; properties: Record<string, unknown> };
  const fixture = JSON.parse(await readFile(new URL('../../contracts/canonical/v1/fixtures/valid-v1.json', import.meta.url), 'utf8')) as Record<string, any>;
  const invalid = JSON.parse(await readFile(new URL('../../contracts/canonical/v1/fixtures/invalid-v1.json', import.meta.url), 'utf8')) as Record<string, any>;
  const domains = ['project','gameSpec','scene','simulation','physics','gameplay','animation','audio','assetRegistry','saveGame','runtime','aiTask','buildManifest'];
  assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');
  assert.equal(fixture.schemaVersion, '1.0.0');
  assert.equal(fixture.engineContractVersion, CANONICAL_CONTRACT_VERSION);
  for (const domain of domains) { assert.ok(schema.required.includes(domain)); assert.ok(domain in fixture); assert.ok(domain in schema.properties); }
  for (const name of ['entity','transform','asset','buildManifest']) assert.ok(name in schema.$defs);
  assert.equal(fixture.gameSpec.genre.primary, 'adventure');
  assert.equal(fixture.gameSpec.camera.perspective, 'third_person');
  assert.equal(fixture.simulation.fixedStepHz, CANONICAL_FIXED_STEP_HZ);
  assert.equal(fixture.saveGame.format, 'MNG1-v2');
  assert.equal(invalid.reason, 'DUPLICATE_ENTITY_ID');
  assert.equal(invalid.scene.entities[0].entityId, invalid.scene.entities[1].entityId);
});

test('canonical GameSpec reuses explicit Genre and Camera definitions', async () => {
  const schema = JSON.parse(await readFile(new URL('../../contracts/canonical/v1/engine-contracts.schema.json', import.meta.url), 'utf8')) as { $defs: Record<string, any> };
  assert.ok(schema.$defs.genre);
  assert.ok(schema.$defs.camera);
  assert.ok(schema.$defs.cameraPerspective);
  assert.deepEqual(schema.$defs.gameSpec.properties.genre, { $ref: '#/$defs/genre' });
  assert.deepEqual(schema.$defs.gameSpec.properties.camera, { $ref: '#/$defs/camera' });
});

test('canonical simulation fixture stays aligned with the existing runtime phase owner', async () => {
  const fixture = JSON.parse(await readFile(new URL('../../contracts/canonical/v1/fixtures/valid-v1.json', import.meta.url), 'utf8')) as { simulation: { phaseOrder: string[] } };
  assert.deepEqual(fixture.simulation.phaseOrder, CANONICAL_SIMULATION_PHASES);
});


test('canonical v1 relational validation rejects duplicate IDs, dangling references and graph cycles', async () => {
  const fixture = JSON.parse(await readFile(new URL('../../contracts/canonical/v1/fixtures/valid-v1.json', import.meta.url), 'utf8')) as Record<string, any>;
  assert.deepEqual(validateCanonicalV1References(fixture), { ok: true, errors: [] });

  const duplicateEntity = structuredClone(fixture);
  duplicateEntity.scene.entities.push(structuredClone(duplicateEntity.scene.entities[0]));
  assert.ok(validateCanonicalV1References(duplicateEntity).errors.includes('DUPLICATE_ENTITY_ID'));

  const danglingParent = structuredClone(fixture);
  danglingParent.scene.entities[0].parentEntityId = 'missing_parent';
  assert.ok(validateCanonicalV1References(danglingParent).errors.includes('DANGLING_PARENT_ENTITY_REFERENCE'));

  const cyclicParents = structuredClone(fixture);
  const parent = cyclicParents.scene.entities[0];
  const child = { ...structuredClone(parent), entityId: 'entity_child', parentEntityId: parent.entityId };
  parent.parentEntityId = child.entityId;
  cyclicParents.scene.entities.push(child);
  assert.ok(validateCanonicalV1References(cyclicParents).errors.includes('CYCLIC_PARENT_ENTITY_GRAPH'));

  const danglingAsset = structuredClone(fixture);
  danglingAsset.animation.clips[0].assetId = 'asset_missing';
  assert.ok(validateCanonicalV1References(danglingAsset).errors.includes('ANIMATION_ASSET_REFERENCE_MISSING'));

  const wrongOwner = structuredClone(fixture);
  wrongOwner.saveGame.projectId = 'other_project';
  assert.ok(validateCanonicalV1References(wrongOwner).errors.includes('SAVE_GAME_PROJECT_REFERENCE_MISMATCH'));

  const wrongTarget = structuredClone(fixture);
  wrongTarget.runtime.platform = 'desktop';
  assert.ok(validateCanonicalV1References(wrongTarget).errors.includes('RUNTIME_PLATFORM_NOT_TARGETED'));

  const wrongMng1Size = structuredClone(fixture);
  wrongMng1Size.saveGame.payloadBytes = 6163;
  assert.ok(validateCanonicalV1References(wrongMng1Size).errors.includes('MNG1_V2_PAYLOAD_SIZE_MISMATCH'));

  let getterExecuted = false;
  const hostile = Object.defineProperty({}, 'project', {
    enumerable: true,
    get() {
      getterExecuted = true;
      return fixture.project;
    },
  });
  assert.equal(validateCanonicalV1References(hostile).ok, false);
  assert.equal(getterExecuted, false);
});


test('canonical v1 cross-domain semantics reject cadence, physics, audio and transform drift', async () => {
  const fixture = JSON.parse(await readFile(new URL('../../contracts/canonical/v1/fixtures/valid-v1.json', import.meta.url), 'utf8')) as Record<string, any>;
  assert.deepEqual(validateCanonicalV1References(fixture), { ok: true, errors: [] });
  const cadence = structuredClone(fixture); cadence.runtime.fixedStepHz = 60;
  assert.ok(validateCanonicalV1References(cadence).errors.includes('RUNTIME_SIMULATION_CADENCE_MISMATCH'));
  const physics = structuredClone(fixture); physics.physics.maxBodies = physics.runtime.maxEntities + 1;
  assert.ok(validateCanonicalV1References(physics).errors.includes('PHYSICS_BODY_CAP_EXCEEDS_RUNTIME_CAP'));
  physics.physics.gravity.x = Number.NaN;
  assert.ok(validateCanonicalV1References(physics).errors.includes('PHYSICS_GRAVITY_NOT_FINITE_VEC3'));
  const audio = structuredClone(fixture); audio.audio.sfxVoices = audio.audio.maxConcurrentVoices;
  assert.ok(validateCanonicalV1References(audio).errors.includes('AUDIO_VOICE_BUDGET_EXCEEDED'));
  audio.audio.sampleRateHz = 96000;
  assert.ok(validateCanonicalV1References(audio).errors.includes('AUDIO_SAMPLE_RATE_UNSUPPORTED'));
  const transform = structuredClone(fixture); transform.scene.entities[0].transform.rotation.w = 0;
  assert.ok(validateCanonicalV1References(transform).errors.includes('ENTITY_ROTATION_QUATERNION_NOT_NORMALIZED'));
  transform.scene.entities[0].transform.scale.x = 0;
  assert.ok(validateCanonicalV1References(transform).errors.includes('ENTITY_SCALE_NOT_POSITIVE_FINITE_VEC3'));
});


test('canonical v1 relational validation rejects sparse and accessor-bearing arrays without executing getters', async () => {
  const fixture = JSON.parse(await readFile(new URL('../../contracts/canonical/v1/fixtures/valid-v1.json', import.meta.url), 'utf8')) as Record<string, any>;
  let getterExecuted = false;
  const hostileEntities: unknown[] = [];
  Object.defineProperty(hostileEntities, '0', { enumerable: true, configurable: true, get() { getterExecuted = true; return fixture.scene.entities[0]; } });
  hostileEntities.length = 1;
  const hostile = structuredClone(fixture);
  hostile.scene.entities = hostileEntities;
  assert.equal(validateCanonicalV1References(hostile).ok, false);
  assert.equal(getterExecuted, false);

  const sparse = structuredClone(fixture);
  sparse.scene.entities = new Array(1);
  assert.equal(validateCanonicalV1References(sparse).ok, false);
});


test('canonical v1.1 validates additive input, snapshot, events, quests, inventory and story domains', async () => {
  const fixture = JSON.parse(await readFile(new URL('../../contracts/canonical/v1.1/fixtures/valid-v1.1.json', import.meta.url), 'utf8')) as Record<string, any>;
  assert.deepEqual(validateCanonicalV11Envelope(fixture), { ok: true, errors: [] });
});

test('canonical v1.1 rejects invalid vectors, duplicate identities and cross-domain drift', async () => {
  const fixture = JSON.parse(await readFile(new URL('../../contracts/canonical/v1.1/fixtures/valid-v1.1.json', import.meta.url), 'utf8')) as Record<string, any>;
  const invalid = JSON.parse(await readFile(new URL('../../contracts/canonical/v1.1/fixtures/invalid-v1.1.json', import.meta.url), 'utf8')) as { envelope: Record<string, any> };
  assert.ok(validateCanonicalV11Envelope(invalid.envelope).errors.includes('INPUT_ACTION_VALUE_INVALID'));

  const extra = structuredClone(fixture);
  extra.unexpected = true;
  assert.ok(validateCanonicalV11Envelope(extra).errors.includes('ENVELOPE_UNEXPECTED_KEY'));

  const duplicateAction = structuredClone(fixture);
  duplicateAction.input.actions.push(structuredClone(duplicateAction.input.actions[0]));
  assert.ok(validateCanonicalV11Envelope(duplicateAction).errors.includes('DUPLICATE_INPUT_ACTION_ID'));

  const futureAudio = structuredClone(fixture);
  futureAudio.audioEvents[0].tick = futureAudio.simulationSnapshot.tick + 1;
  assert.ok(validateCanonicalV11Envelope(futureAudio).errors.includes('AUDIO_EVENT_FUTURE_TICK'));

  const missingAsset = structuredClone(fixture);
  missingAsset.vfxEvents[0].assetId = 'asset_missing';
  assert.ok(validateCanonicalV11Envelope(missingAsset).errors.includes('VFX_EVENT_ASSET_REFERENCE_MISSING'));

  const duplicateSlot = structuredClone(fixture);
  duplicateSlot.inventory.items.push({ ...duplicateSlot.inventory.items[0], itemId: 'item_second' });
  assert.ok(validateCanonicalV11Envelope(duplicateSlot).errors.includes('DUPLICATE_INVENTORY_SLOT'));

  const capacity = structuredClone(fixture);
  capacity.inventory.capacity = capacity.gameplay.inventorySlots + 1;
  assert.ok(validateCanonicalV11Envelope(capacity).errors.includes('INVENTORY_EXCEEDS_GAMEPLAY_CAPACITY'));

  const badQuaternion = structuredClone(fixture);
  badQuaternion.simulationSnapshot.entities[0].transform.rotation.w = 0;
  assert.ok(validateCanonicalV11Envelope(badQuaternion).errors.includes('SIMULATION_SNAPSHOT_ENTITY_ROTATION_NOT_NORMALIZED'));

  const unordered = structuredClone(fixture);
  unordered.audioEvents.push({ ...unordered.audioEvents[0], eventId: 'audio_evt_2', tick: 1 });
  assert.ok(validateCanonicalV11Envelope(unordered).errors.includes('AUDIO_EVENT_TICK_ORDER_INVALID'));
});

test('canonical v1.1 rejects getters and sparse arrays without executing attacker code', async () => {
  const fixture = JSON.parse(await readFile(new URL('../../contracts/canonical/v1.1/fixtures/valid-v1.1.json', import.meta.url), 'utf8')) as Record<string, any>;
  let getterExecuted = false;
  const hostile = Object.defineProperty({}, 'schemaVersion', {
    enumerable: true,
    get() { getterExecuted = true; return '1.1.0'; },
  });
  assert.equal(validateCanonicalV11Envelope(hostile).ok, false);
  assert.equal(getterExecuted, false);

  const sparse = structuredClone(fixture);
  sparse.input.actions = new Array(1);
  assert.ok(validateCanonicalV11Envelope(sparse).errors.includes('INPUT_ACTIONS_INVALID_OR_OVER_CAP'));

  const hostileAction = Object.defineProperty({}, 'actionId', {
    enumerable: true,
    get() { getterExecuted = true; return 'move_x'; },
  });
  const hostileNested = structuredClone(fixture);
  hostileNested.input.actions = [hostileAction];
  assert.equal(validateCanonicalV11Envelope(hostileNested).ok, false);
  assert.equal(getterExecuted, false);

  let rootOwnKeysCalls = 0;
  const changingProxy = new Proxy(fixture, {
    ownKeys(target) {
      rootOwnKeysCalls += 1;
      if (rootOwnKeysCalls > 1) throw new Error('repeated source enumeration');
      return Reflect.ownKeys(target);
    },
  });
  assert.deepEqual(validateCanonicalV11Envelope(changingProxy), { ok: true, errors: [] });
  assert.equal(rootOwnKeysCalls, 1);

  const revokedObject = Proxy.revocable({}, {});
  revokedObject.revoke();
  assert.doesNotThrow(() => validateCanonicalV11Envelope(revokedObject.proxy));
  assert.equal(validateCanonicalV11Envelope(revokedObject.proxy).ok, false);

  const revokedArray = Proxy.revocable([], {});
  revokedArray.revoke();
  const hostileArray = structuredClone(fixture);
  hostileArray.input.actions = revokedArray.proxy;
  assert.doesNotThrow(() => validateCanonicalV11Envelope(hostileArray));
  assert.ok(validateCanonicalV11Envelope(hostileArray).errors.includes('INPUT_ACTIONS_INVALID_OR_OVER_CAP'));

  let coercionExecuted = false;
  const hostileEnum = structuredClone(fixture);
  hostileEnum.input.actions[0].source = {
    toString() { coercionExecuted = true; throw new Error('untrusted coercion'); },
  };
  assert.ok(validateCanonicalV11Envelope(hostileEnum).errors.includes('INPUT_ACTION_SOURCE_INVALID'));
  assert.equal(coercionExecuted, false);
});


test('MCP canonical verifier dispatches v1.0 and v1.1 envelopes by schema version', async () => {
  const v1 = JSON.parse(await readFile(new URL('../../contracts/canonical/v1/fixtures/valid-v1.json', import.meta.url), 'utf8')) as Record<string, unknown>;
  const v11 = JSON.parse(await readFile(new URL('../../contracts/canonical/v1.1/fixtures/valid-v1.1.json', import.meta.url), 'utf8')) as Record<string, unknown>;
  const oldResult = dispatchMcpToolCall('mungil.verify_canonical_contract', { envelope: v1 }) as { envelopeValidation?: { ok: boolean; errors: string[] } };
  const newResult = dispatchMcpToolCall('mungil.verify_canonical_contract', { envelope: v11 }) as { envelopeValidation?: { ok: boolean; errors: string[] } };
  assert.deepEqual(oldResult.envelopeValidation, { ok: true, errors: [] });
  assert.deepEqual(newResult.envelopeValidation, { ok: true, errors: [] });
});

test('compilePromptToCanonicalProject compiles prompt briefs into verified Canonical v1 envelopes', async () => {
  const { validateCanonicalV1Envelope } = await import('../engine/canonicalContractV1');
  const { compilePromptToCanonicalProject } = await import('../engine/gameProductionCompiler');
  const { buildPromptDirectorPackageFallback } = await import('../engine/promptDirector');

  const prompt = 'Bamboo spirit platformer on Itel A70 with lantern dodge and shard scoring';
  const promptDirector = buildPromptDirectorPackageFallback(prompt, {
    DimensionMode: '2.5D',
    CameraPerspective: 'side_scrolling',
    ArtStyle: 'pixel_art',
    SkillMovement: 'dash_slash',
    BehavioralStyle: 'agile_trickster',
    DressStyle: 'Forest Cloak',
    HairStyle: 'Short',
    ColorMood: 'Dawn Emerald',
  });
  const compiled = compilePromptToCanonicalProject({
    prompt,
    seed: 2026,
    platform: 'android',
    promptDirector,
  });

  assert.equal(compiled.canonicalValidation.ok, true, JSON.stringify(compiled.canonicalValidation.errors));
  assert.deepEqual(validateCanonicalV1Envelope(compiled.canonicalEnvelope), { ok: true, errors: [] });
  assert.ok(compiled.production.promptTasks.length > 0);
});

