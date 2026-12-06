import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  COLLISION_I32_MAX,
  COLLISION_I32_MIN,
  FramePacingProbe,
  SweepAndPruneBroadphase,
  aabbContainsPoint,
  aabbOverlapsStrict,
  aabbTranslateClamped,
  capsuleVsAabb,
  runBroadphaseParityBenchmark,
  sweptAabbToi,
  validateAabb,
  type Aabb2D,
} from '../engine/runtime';
import {
  MNG1_V2_HEADER_BYTES,
  computeCrc32,
  decodeSaveFormatV2,
  encodeSaveFormatV1Fixture,
  encodeSaveFormatV2,
  sanitizeUntrustedHtml,
  validateSafeArchiveEntries,
  type Mng1SaveSnapshot,
} from '../engine/storage';
import {
  decodeAdpcmMpak7ToWav,
  decodeMidiMpak7ToWav,
  convertMeshMpak7ToGlb,
  OPTIMIZED_ARCHIVE_CATALOG,
} from '../engine/optimizedAssetRuntime';
import { decimateMeshToMobileBudget, parseObjMesh, preflightGltf } from '../engine/gltfPreflight';

function readPublicAsset(relPath: string): Uint8Array {
  const full = path.resolve(process.cwd(), 'public', relPath.replace(/^\//, ''));
  return new Uint8Array(fs.readFileSync(full));
}

function asciiAt(bytes: Uint8Array, start: number, len: number): string {
  return String.fromCharCode(...bytes.subarray(start, start + len));
}

test('RUN52 collision primitives enforce strict interior overlap, inclusive point bounds, INT32 clamping, capsule & TOI', () => {
  assert.equal(validateAabb({ minX: 0, minY: 0, maxX: 10, maxY: 10 }), true);
  assert.equal(validateAabb({ minX: 10, minY: 0, maxX: 5, maxY: 10 }), false);
  assert.equal(validateAabb({ minX: Number.NaN, minY: 0, maxX: 5, maxY: 5 }), false);

  const a: Aabb2D = { minX: 0, minY: 0, maxX: 10, maxY: 10 };
  const touchingEdge: Aabb2D = { minX: 10, minY: 0, maxX: 20, maxY: 10 };
  const touchingCorner: Aabb2D = { minX: 10, minY: 10, maxX: 20, maxY: 20 };
  const interiorOverlap: Aabb2D = { minX: 9, minY: 9, maxX: 20, maxY: 20 };

  assert.equal(aabbOverlapsStrict(a, touchingEdge), false, 'edge-only contact must not count as overlap');
  assert.equal(aabbOverlapsStrict(a, touchingCorner), false, 'corner-only contact must not count as overlap');
  assert.equal(aabbOverlapsStrict(a, interiorOverlap), true, 'positive interior intersection overlaps');
  assert.equal(aabbOverlapsStrict({ minX: 5, minY: 5, maxX: 5, maxY: 10 }, interiorOverlap), false);

  // Point-in-AABB includes boundary edges & corners
  assert.equal(aabbContainsPoint(a, 0, 0), true);
  assert.equal(aabbContainsPoint(a, 10, 5), true);
  assert.equal(aabbContainsPoint(a, 10.001, 5), false);

  // Saturating translation & atomic error guard
  const out: Aabb2D = { minX: 42, minY: 42, maxX: 43, maxY: 43 };
  assert.equal(aabbTranslateClamped(a, Number.POSITIVE_INFINITY, 0, out), false);
  assert.deepEqual(out, { minX: 42, minY: 42, maxX: 43, maxY: 43 }, 'invalid translate must leave out untouched');

  assert.equal(aabbTranslateClamped({ minX: COLLISION_I32_MAX - 5, minY: COLLISION_I32_MIN + 4, maxX: COLLISION_I32_MAX - 1, maxY: COLLISION_I32_MIN + 10 }, 50, -50, out), true);
  assert.equal(out.maxX, COLLISION_I32_MAX);
  assert.equal(out.minY, COLLISION_I32_MIN);

  // Capsule vs AABB & Swept AABB TOI
  assert.equal(capsuleVsAabb({ ax: -5, ay: 5, bx: 15, by: 5, radius: 2 }, a), true);
  assert.equal(capsuleVsAabb({ ax: 20, ay: 20, bx: 30, by: 20, radius: 1 }, a), false);

  const hit = sweptAabbToi({ minX: 0, minY: 2, maxX: 4, maxY: 6 }, 12, 0, { minX: 10, minY: 0, maxX: 14, maxY: 10 });
  assert.ok(hit !== null);
  assert.ok(Math.abs(hit.toi - 0.5) < 1e-6);
  assert.equal(hit.normalX, -1);
  assert.equal(hit.normalY, 0);
});

test('RUN54 SweepAndPruneBroadphase & UniformSpatialGrid match exact O(N^2) truth across all 4 distributions', () => {
  const shapes = ['sparse', 'clustered', 'dense', 'large_spanning'] as const;
  for (const dist of shapes) {
    const report = runBroadphaseParityBenchmark(dist, 96, 4096);
    assert.equal(report.sapMissedTruePairs, 0, `SAP missed true overlaps in ${dist}`);
    assert.equal(report.gridMissedTruePairs, 0, `UniformGrid missed true overlaps in ${dist}`);
    assert.ok(report.sapCandidates >= report.trueOverlaps);
  }

  const sap = new SweepAndPruneBroadphase(8, 32);
  assert.equal(sap.setBody(-1, 0, 0, 1, 1), false);
  assert.equal(sap.setBody(8, 0, 0, 1, 1), false);
  assert.equal(sap.setBody(0, 0, 0, 10, 10), true);
  assert.equal(sap.setBody(1, 5, 5, 15, 15), true);
  assert.equal(sap.setBody(2, 15, 5, 25, 15), true); // Edge-only contact with body 1 -> excluded
  assert.equal(sap.computePairs(true), 1);
  assert.equal(sap.pairA[0], 0);
  assert.equal(sap.pairB[0], 1);
});

test('RUN53 MNG1 Save Format v2 enforces CRC32 integrity, v1 migration compat, and atomic error safety', () => {
  const sampleRecords = [
    { slot: 0, generation: 1, kind: 1, flags: 3, xQ16: 655360, yQ16: -131072, vxQ16: 120, vyQ16: -45, hp: 100, reserved: 0 },
    { slot: 4, generation: 2, kind: 2, flags: 1, xQ16: 1966080, yQ16: 327680, vxQ16: -80, vyQ16: 0, hp: 65, reserved: 0 },
  ];

  // 1) IEEE CRC32 standard vector ("123456789" -> 0xCBF43926)
  assert.equal(computeCrc32(new TextEncoder().encode('123456789')), 0xcbf43926);

  // 2) Encode & decode v2 cleanly
  const encoded = encodeSaveFormatV2({ tick: 4200, records: sampleRecords });
  assert.equal(encoded.ok, true);
  if (!encoded.ok) return;

  const targetOut: Mng1SaveSnapshot = { version: 2, tick: 999, records: [] };
  const decoded = decodeSaveFormatV2(encoded.bytes, 256, targetOut);
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    assert.equal(decoded.snapshot.version, 2);
    assert.equal(decoded.snapshot.tick, 4200);
    assert.equal(decoded.snapshot.records.length, 2);
    assert.deepEqual(targetOut.records, decoded.snapshot.records);
  }

  // 3) Header CRC tamper fails atomically without mutating targetOut
  const tamperedHeader = new Uint8Array(encoded.bytes);
  tamperedHeader[12] ^= 0xff;
  const badHdr = decodeSaveFormatV2(tamperedHeader, 256, targetOut);
  assert.equal(badHdr.ok, false);
  if (!badHdr.ok) assert.equal(badHdr.error, 'HEADER_CRC32_MISMATCH');
  assert.equal(targetOut.tick, 4200, 'targetOut must remain intact on failure');

  // 4) Payload CRC tamper rejected
  const tamperedPayload = new Uint8Array(encoded.bytes);
  tamperedPayload[MNG1_V2_HEADER_BYTES + 8] ^= 0x01;
  const badPay = decodeSaveFormatV2(tamperedPayload, 256, targetOut);
  assert.equal(badPay.ok, false);
  if (!badPay.ok) assert.equal(badPay.error, 'PAYLOAD_CRC32_MISMATCH');

  // 5) Trailing byte injection rejected
  const withTrailing = new Uint8Array(encoded.bytes.byteLength + 1);
  withTrailing.set(encoded.bytes, 0);
  const badTrail = decodeSaveFormatV2(withTrailing);
  assert.equal(badTrail.ok, false);
  if (!badTrail.ok) assert.equal(badTrail.error, 'TRAILING_BYTES_REJECTED');

  // 6) Golden v1 compatibility fixture decodes cleanly
  const v1Bytes = encodeSaveFormatV1Fixture({ tick: 77, records: [sampleRecords[0]!] });
  const v1Decoded = decodeSaveFormatV2(v1Bytes);
  assert.equal(v1Decoded.ok, true);
  if (v1Decoded.ok) {
    assert.equal(v1Decoded.snapshot.version, 1);
    assert.equal(v1Decoded.snapshot.tick, 77);
    assert.equal(v1Decoded.snapshot.records.length, 1);
  }

  // 7) Reject duplicate slots during encode
  const dup = encodeSaveFormatV2({
    tick: 1,
    records: [sampleRecords[0]!, { ...sampleRecords[1]!, slot: 0 }],
  });
  assert.equal(dup.ok, false);
});

test('RUN47 Archive intake guard blocks traversal/zip bombs and OWASP HTML sanitizer strips active payloads', () => {
  const valid = validateSafeArchiveEntries([
    { path: 'models/hero.glb', uncompressedBytes: 12000, compressedBytes: 6000 },
    { path: 'audio/bgm.ogg', uncompressedBytes: 64000, compressedBytes: 64000 },
  ]);
  assert.equal(valid.ok, true);

  const traversal = validateSafeArchiveEntries([{ path: '../../etc/passwd', uncompressedBytes: 128 }]);
  assert.equal(traversal.ok, false);

  const bomb = validateSafeArchiveEntries([{ path: 'bomb.bin', uncompressedBytes: 20_000_000, compressedBytes: 1024 }]);
  assert.equal(bomb.ok, false);
  if (!bomb.ok) assert.equal(bomb.error, 'ARCHIVE_COMPRESSION_BOMB_DETECTED');

  const symlink = validateSafeArchiveEntries([{ path: 'link.txt', uncompressedBytes: 10, isSymlink: true }]);
  assert.equal(symlink.ok, false);

  const caseCollision = validateSafeArchiveEntries([
    { path: 'sprites/Hero.png', uncompressedBytes: 100 },
    { path: 'sprites/hero.png', uncompressedBytes: 100 },
  ]);
  assert.equal(caseCollision.ok, false);

  const dirty = '<div>Hello<script>alert(1)</script><img src="x.png" onerror="evil()" /><a href="javascript:steal()">go</a><iframe src="https://bad"></iframe></div>';
  const clean = sanitizeUntrustedHtml(dirty);
  assert.ok(clean.includes('&lt;div&gt;Hello'));
  assert.ok(clean.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!/[<>]/.test(clean), 'imported markup must be escaped as inert text');
  assert.ok(!clean.includes('javascript:'));
  assert.ok(clean.includes('onerror=') === false, 'the active HTML attribute cannot be parsed from escaped text');
});

test('Compiled public/assets/optimized .mpak7 bundles decode cleanly into valid GLB 2.0 & RIFF WAV PCM', () => {
  assert.ok(OPTIMIZED_ARCHIVE_CATALOG.length >= 7);

  // 1) Decimated 3D house mesh (.mesh.mpak7 -> GLB 2.0 passing glTF preflight)
  const houseMpak7 = readPublicAsset('assets/optimized/models/Haunted_Sundanese_Traditional_House.mesh.mpak7');
  const glbRes = convertMeshMpak7ToGlb(houseMpak7, 'sundanese_house');
  assert.ok(glbRes !== null);
  assert.equal(glbRes.triangleCount, 561);
  const preflight = preflightGltf(glbRes.glbBytes);
  assert.equal(preflight.ok, true, `Converted GLB failed preflight: ${preflight.issues.map((i) => i.code).join(', ')}`);
  assert.equal(preflight.format, 'glb');
  assert.equal(preflight.stats.estimatedTriangles, 561);

  // 2) Compressed 4-bit IMA-ADPCM + optional RLE SFX/BGM packs (.adpcm.mpak7 -> RIFF WAV)
  const swordWav = decodeAdpcmMpak7ToWav(readPublicAsset('assets/optimized/audio/sfx_sword_spar.adpcm.mpak7'));
  assert.ok(swordWav !== null);
  assert.equal(asciiAt(swordWav.wavBytes, 0, 4), 'RIFF');
  assert.equal(asciiAt(swordWav.wavBytes, 8, 4), 'WAVE');
  assert.ok(swordWav.sampleCount >= 2048);

  const exploreWav = decodeAdpcmMpak7ToWav(readPublicAsset('assets/optimized/audio/bgm_wilderness_explore.adpcm.mpak7'));
  assert.ok(exploreWav !== null);
  assert.equal(asciiAt(exploreWav.wavBytes, 0, 4), 'RIFF');
  assert.ok(exploreWav.sampleCount >= 100_000, 'RLE decompression must restore full ADPCM stream length');

  // 3) 4-byte MIDI Note-IR bytecode pack (.midi.mpak7 -> synthesized WAV)
  const starsWav = decodeMidiMpak7ToWav(readPublicAsset('assets/optimized/audio/a-thousand-silent-stars.midi.mpak7'));
  assert.ok(starsWav !== null);
  assert.ok(starsWav.noteCount >= 100);
  assert.equal(asciiAt(starsWav.wavBytes, 0, 4), 'RIFF');
  assert.equal(asciiAt(starsWav.wavBytes, 8, 4), 'WAVE');
});

test('Packed integer mesh clustering decimator & FramePacingProbe operate within mobile caps', () => {
  const lines: string[] = [];
  for (let z = 0; z < 24; z++) {
    for (let x = 0; x < 24; x++) {
      lines.push(`v ${x} ${Math.sin(x * 0.4) * Math.cos(z * 0.4)} ${z}`);
    }
  }
  for (let z = 0; z < 23; z++) {
    for (let x = 0; x < 23; x++) {
      const i0 = z * 24 + x + 1;
      const i1 = i0 + 1;
      const i2 = i0 + 24;
      const i3 = i2 + 1;
      lines.push(`f ${i0} ${i1} ${i2}`);
      lines.push(`f ${i1} ${i3} ${i2}`);
    }
  }
  const parsed = parseObjMesh(lines.join('\n'));
  const decimated = decimateMeshToMobileBudget(parsed, 320);
  assert.ok(decimated.lods[0].triangleCount <= 320);
  assert.ok(decimated.lods[1].triangleCount <= 144);
  assert.ok(decimated.lods[2].triangleCount <= 64);
  assert.ok(decimated.reductionPct > 50);

  const probe = new FramePacingProbe({ capacity: 16 });
  let ts = 1000;
  probe.push(ts);
  for (let i = 0; i < 20; i++) {
    ts += 16 + (i % 4) * 3;
    probe.push(ts);
  }
  const snap = probe.snapshot();
  assert.equal(snap.samples, 16);
  assert.ok((snap.p95FrameMs ?? 0) >= (snap.averageFrameMs ?? 0));
  assert.ok((snap.p95FrameMs ?? 999) <= 25);
});
