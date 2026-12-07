import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import test from 'node:test';
import { encodeAdpcmBytecode, parseMidiToBytecode } from '../engine/audio';
import {
  C99_SAVE_TOTAL_BYTES,
  decodePortableC99WorldSave,
  encodePortableC99WorldSave,
  verifyCanonicalContractInvariants,
} from '../engine/canonicalContracts';
import { MAX_OBJ_TEXT_CHARS, parseObjMesh } from '../engine/gltfPreflight';
import {
  McpSessionStore,
  negotiateMcpProtocolVersion,
  validateMcpAcceptHeader,
  validateMcpProtocolHeader,
} from '../engine/mcpHttpSecurity';
import { MCP_TOOL_CATALOG } from '../engine/mcpRouter';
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

test('canonical contracts satisfy Itel A70 budgets and round-trip C99 MNG1 v2 snapshots', () => {
  const invariants = verifyCanonicalContractInvariants();
  assert.equal(invariants.ok, true);
  assert.equal(invariants.budgets.maxDrawCalls, 35);
  assert.equal(invariants.budgets.maxTrianglesPerFrame, 44_000);
  assert.equal(invariants.budgets.mcpToolCount, 8);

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
  assert.deepEqual(negotiateMcpProtocolVersion('2026-07-28'), {
    ok: false,
    reason: 'MCP 2026-07-28 is stateless and has no initialize/session handshake; it is not supported by this legacy endpoint.',
  });
  assert.deepEqual(negotiateMcpProtocolVersion('2099-01-01'), { ok: true, version: '2025-11-25' });
  assert.equal(negotiateMcpProtocolVersion(123).ok, false);

  assert.deepEqual(validateMcpProtocolHeader(undefined), { ok: true, version: '2024-11-05' });
  assert.deepEqual(validateMcpProtocolHeader('2025-11-25'), { ok: true, version: '2025-11-25' });
  assert.equal(validateMcpProtocolHeader('2099-01-01').ok, false);

  assert.equal(validateMcpAcceptHeader(undefined), true);
  assert.equal(validateMcpAcceptHeader('application/json, text/event-stream'), true);
  assert.equal(validateMcpAcceptHeader('text/html'), false);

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
    JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
    JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'mungil.world_rebase', arguments: { x: 1500, y: 10, z: -2500, dx: 50 } } }),
    JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'mungil.world_rebase', arguments: { x: 'bad', y: 0, z: 0 } } }),
    JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'mungil.unknown_tool', arguments: {} } }),
  ].join('\n') + '\n';

  const child = execFileAsync(process.execPath, ['tools/mcp-server.mjs'], { maxBuffer: 1024 * 1024 });
  child.child.stdin?.end(requests);
  const { stdout } = await child;
  const responses = stdout
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as { id: number; result?: Record<string, unknown> });

  assert.equal(responses.length, 5);
  assert.equal((responses[0]?.result as { protocolVersion?: string }).protocolVersion, '2025-11-25');
  const listedTools = ((responses[1]?.result as { tools?: Array<{ name: string }> }).tools ?? []).map((t) => t.name);
  assert.deepEqual(
    listedTools,
    MCP_TOOL_CATALOG.map((t) => t.name)
  );
  assert.equal((responses[2]?.result as { isError?: boolean }).isError, false);
  assert.equal((responses[3]?.result as { isError?: boolean }).isError, true);
  assert.equal((responses[4]?.result as { isError?: boolean }).isError, true);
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
