import test from 'node:test';
import assert from 'node:assert/strict';
import { createArenaWorld, stepArenaWorld, triggerArenaPlayerAction } from '../engine/aiArena';
import {
  decodeAdpcmBytecode,
  encodeAdpcmBytecode,
  normalizeGain,
  parseMidiToBytecode,
  parseWavPcm,
} from '../engine/audio';
import { DEFAULT_CONTROLLER_MAP, normalizeAxis, readGamepadActions, remapAction, validateControllerMap } from '../engine/controllerMap';
import {
  applyPhysicsPreset,
  checkEntityOverlap,
  createPhysicsConfig,
  groupHierarchyEntities,
  projectFake3D,
  projectIsometric,
  resolveWorldTransform,
  unprojectIsometric,
} from '../engine/engineCore';
import { parsePromptToGameSpecV2 } from '../engine/gameSpecV2';
import {
  DEFAULT_GENERATION_CONTEXT,
  buildDescriptivePromptFromContext,
  generateCompleteGameBlueprint,
  proceduralSpriteEngine,
} from '../engine/generators';
import { decimateMeshToMobileBudget, parseObjMesh, preflightGltf } from '../engine/gltfPreflight';
import { createForgedImageFromPrompt, editForgedImage } from '../engine/imageForge';
import { RuntimeKernel } from '../engine/kernel';
import { createSeededAgentKnowledgeBase } from '../engine/knowledgeBase';
import { isAssetCompatibleWithSlot, LIVE_GAMEPLAY_SLOTS, SLOT_TO_UNIFIED_CLASS, suggestGameplaySlot } from '../engine/liveAssetBridge';
import { handleMcpJsonRpc } from '../engine/mcpRouter';
import { runMultiAgentGamePipeline } from '../engine/multiAgentStudio';
import { FramePacingProbe, IdlePowerGovernor, QualityGovernor } from '../engine/runtime/core';
import { buildSpriteAtlas } from '../engine/spriteAtlas';
import {
  MPAK7_EVICT_THRESHOLD_BYTES,
  MPAK7_HARD_LIMIT_BYTES,
  Mpak7BinaryAssetCache,
  buildPlayableHtml5Export,
  inspectAssetBytes,
  loadGameSlot,
  prePoolCoreEngineAssets,
  rleDecode,
  rleEncode,
  saveGameSlot,
} from '../engine/storage';
import { WORLD_CELL_METERS, WorldOriginRebaser, relativeWorldPosition, translateWorldPoint, worldPointFromMeters } from '../engine/worldScale';
import {
  MAX_POOLED_POPUPS,
  advanceToNextLevel,
  applyPresetToWorldEntity,
  clearBowoEvents,
  createInitialBowoWorld,
  stepBowoWorld,
} from './bowoSim';

test('Physics Presets apply expected physical properties and integrate with Bowo simulation', () => {
  const base = createPhysicsConfig('Default', 'aabb');
  const bouncy = applyPhysicsPreset(base, 'Bouncy');
  assert.equal(bouncy.preset, 'Bouncy');
  assert.ok(bouncy.restitution > 0.8);

  const heavy = applyPhysicsPreset(base, 'Heavy');
  assert.ok(heavy.mass >= 5);

  const ghost = applyPhysicsPreset(base, 'Ghost');
  assert.equal(ghost.isTrigger, true);
  assert.equal(ghost.gravityScale, 0);

  const slippery = applyPhysicsPreset(base, 'Slippery');
  assert.ok(slippery.friction < 0.05);

  const world = createInitialBowoWorld({ status: 'playing', level: 1 });
  assert.equal(applyPresetToWorldEntity(world, 'player_bowo', 'Slippery'), true);
  assert.equal(world.player.physics.preset, 'Slippery');
  assert.equal(world.popups.length, MAX_POOLED_POPUPS);

  const startX = world.player.x;
  stepBowoWorld(world, 0.033, {
    moveX: 1,
    moveY: 0,
    attackPressed: true,
    dashPressed: false,
    healPressed: false,
  });
  assert.ok(world.player.x > startX);
  assert.equal(world.events.slash, true);
  clearBowoEvents(world.events);
  assert.equal(world.events.slash, false);

  advanceToNextLevel(world);
  assert.equal(world.level, 2);
});

test('MPAK7 Binary Asset Cache enforces 280MB/300MB LRU budget and static pre-pooling', () => {
  const cache = new Mpak7BinaryAssetCache();
  assert.equal(cache.hardLimitBytes, MPAK7_HARD_LIMIT_BYTES);
  assert.equal(cache.evictThresholdBytes, MPAK7_EVICT_THRESHOLD_BYTES);

  const stats = prePoolCoreEngineAssets(cache);
  assert.ok(stats.totalCount >= 6);
  assert.ok(stats.pinnedCount >= 6);

  const packet = cache.get('ui/button_primary.mpak7');
  assert.ok(packet);
  const decoded = Mpak7BinaryAssetCache.decodePacket(packet.bytes);
  assert.equal(decoded.valid, true);
  assert.equal(decoded.width, 128);
  assert.equal(decoded.height, 48);

  // Simulate large virtual textures triggering LRU eviction under 300MB cap
  const smallCache = new Mpak7BinaryAssetCache(10 * 1024 * 1024, 8 * 1024 * 1024);
  for (let i = 0; i < 6; i++) {
    smallCache.put(`textures/chunk_${i}.mpak7`, 'texture', new Uint8Array(64), {
      declaredSizeBytes: 3 * 1024 * 1024,
    });
  }
  const s = smallCache.getStats();
  assert.ok(s.usedBytes <= 10 * 1024 * 1024);
  assert.ok(s.evictedCount >= 2);
});

test('MPAK7 hard limits reject oversized and invalid entries without replacing valid cache data', () => {
  const cache = new Mpak7BinaryAssetCache(1024 * 1024, 512 * 1024);
  cache.put('kept.mpak7', 'texture', new Uint8Array([1, 2, 3]));
  const before = cache.getStats();

  assert.throws(
    () => cache.put('too-large-declared.mpak7', 'texture', new Uint8Array([1]), {
      declaredSizeBytes: cache.hardLimitBytes + 1,
    }),
    /hard limit/
  );
  assert.throws(
    () => cache.put('bad-declared.mpak7', 'texture', new Uint8Array([1]), {
      declaredSizeBytes: Number.NaN,
    }),
    /declared size/
  );
  assert.throws(
    () => cache.put('too-large-payload.mpak7', 'texture', new Uint8Array(cache.hardLimitBytes)),
    /hard limit/
  );
  assert.throws(
    () => cache.put('kept.mpak7', 'texture', new Uint8Array([9]), { width: Number.POSITIVE_INFINITY }),
    /finite numbers/
  );

  assert.equal(cache.has('kept.mpak7'), true);
  assert.equal(cache.getStats().usedBytes, before.usedBytes);
  assert.ok(cache.getStats().usedBytes <= cache.hardLimitBytes);
});

test('MPAK7 packet decoder rejects unsupported versions, kinds and trailing bytes', () => {
  const packet = Mpak7BinaryAssetCache.encodePacket('texture', 32, 16, new Uint8Array([1, 2, 3]));
  assert.equal(Mpak7BinaryAssetCache.decodePacket(packet).valid, true);

  const wrongVersion = packet.slice();
  wrongVersion[7] = 2;
  assert.equal(Mpak7BinaryAssetCache.decodePacket(wrongVersion).valid, false);

  const wrongKind = packet.slice();
  wrongKind[6] = 99;
  assert.equal(Mpak7BinaryAssetCache.decodePacket(wrongKind).valid, false);

  const trailingBytes = new Uint8Array(packet.byteLength + 1);
  trailingBytes.set(packet);
  assert.equal(Mpak7BinaryAssetCache.decodePacket(trailingBytes).valid, false);
});

test('Save/Load slot serialization validates FNV-1a checksum', () => {
  const mem = new Map<string, string>();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
    removeItem: (k: string) => {
      mem.delete(k);
    },
    clear: () => mem.clear(),
    key: (idx: number) => Array.from(mem.keys())[idx] ?? null,
    get length() {
      return mem.size;
    },
  };

  const saved = saveGameSlot('slot_1', {
    title: 'Bowo Test Run',
    level: 2,
    score: 450,
    hp: 85,
    maxHp: 100,
    shards: 3,
    styleId: 'cyberpunk',
    payload: { level: 2, score: 450, hp: 85, shardsCollected: 3 },
  });
  assert.equal(saved.ok, true);

  const loaded = loadGameSlot('slot_1');
  assert.ok(loaded);
  assert.equal(loaded.score, 450);
  assert.equal(loaded.level, 2);

  // Tampering must fail checksum verification
  const raw = JSON.parse(mem.get('mungil_save_slot_slot_1')!);
  raw.score = 999999;
  mem.set('mungil_save_slot_slot_1', JSON.stringify(raw));
  assert.equal(loadGameSlot('slot_1'), null);
});

test('GenerationContext diversifies descriptive prompts and Loomis sprite outputs', () => {
  const ctxA = {
    ...DEFAULT_GENERATION_CONTEXT,
    CameraPerspective: 'side_scrolling' as const,
    ArtStyle: 'pixel_art' as const,
    SkillMovement: 'dash_slash' as const,
    BehavioralStyle: 'heroic_guardian' as const,
    DimensionMode: '2D' as const,
  };
  const ctxB = {
    ...DEFAULT_GENERATION_CONTEXT,
    CameraPerspective: 'isometric' as const,
    ArtStyle: 'cyberpunk_neon' as const,
    SkillMovement: 'stealth_roll' as const,
    BehavioralStyle: 'agile_trickster' as const,
    DimensionMode: '2.5D' as const,
  };

  const promptA = buildDescriptivePromptFromContext('Ksatria Lentera', ctxA);
  const promptB = buildDescriptivePromptFromContext('Ksatria Lentera', ctxB);
  assert.notEqual(promptA, promptB);
  assert.ok(promptB.includes('cyberpunk_neon'));
  assert.ok(promptB.includes('stealth_roll'));

  const assetA = proceduralSpriteEngine.generate('Ksatria Lentera', 101, ctxA);
  const assetB = proceduralSpriteEngine.generate('Ksatria Lentera', 101, ctxB);
  assert.notEqual(assetA.checksum, assetB.checksum);
  assert.equal(assetA.styleId, 'pixel');
  assert.equal(assetB.styleId, 'cyberpunk');
  assert.ok(assetB.sprite.rgba.byteLength > 0);
  assert.ok(assetB.sprite.validation.toneCount >= 3);
});

test('Multi-Agent 12-Layer Forge, GameSpecV2, and AI Arena modes run cleanly', () => {
  const { spec } = parsePromptToGameSpecV2('Cyberpunk isometric ninja collecting glowing crystals', 42);
  assert.ok((spec.meta.title ?? '').length > 0);

  const run = runMultiAgentGamePipeline({
    seed: 77,
    prompt: 'Cyberpunk isometric ninja collecting glowing crystals',
    buttonSize: 48,
  });
  assert.equal(run.validation.readyForRelease, true);
  assert.equal(run.layerAssignments?.length, 12);
  assert.ok(run.blueprint.budgetReport.drawCallsEst <= 35);

  const arena = createArenaWorld('coplay', { title: 'Test Arena', enemies: 2, items: 3 });
  const didAttack = triggerArenaPlayerAction(arena, 'attack');
  assert.equal(didAttack, true);
  for (let i = 0; i < 20; i++) {
    stepArenaWorld(
      arena,
      0.033,
      { moveX: 1, moveY: 0 },
      { coachDirective: 'Agresif', companionOrder: 'Serang', speedMul: 1 }
    );
  }
  assert.ok(arena.tickCount === 20);
  assert.ok(Number.isFinite(arena.companion.vx) && Number.isFinite(arena.companion.vy));
  assert.ok(Math.hypot(arena.companion.vx, arena.companion.vy) > 0,
    'Co-Play companion must expose its fixed-step movement vector for eight-way sprite facing');

  const rivalArena = createArenaWorld('vs', { title: 'Rival Arena', enemies: 2, items: 1 });
  rivalArena.companion.vx = 120;
  rivalArena.companion.vy = -60;
  stepArenaWorld(
    rivalArena,
    0.033,
    { moveX: 0, moveY: 0 },
    { coachDirective: 'Seimbang', companionOrder: 'Ikut', speedMul: 1 }
  );
  assert.equal(rivalArena.companion.vx, 0, 'non-Co-Play modes must not retain stale companion velocity');
  assert.equal(rivalArena.companion.vy, 0, 'non-Co-Play modes must not retain stale companion velocity');

  // Companion potion pickup must heal an injured player
  const healArena = createArenaWorld('coplay', { title: 'Heal Arena', enemies: 1, items: 1 });
  healArena.player.hp = 50;
  healArena.player.maxHp = 100;
  healArena.enemies[0].dead = true;
  healArena.items[0].kind = 'potion';
  healArena.items[0].collected = false;
  healArena.items[0].x = healArena.companion.x;
  healArena.items[0].y = healArena.companion.y;
  stepArenaWorld(
    healArena,
    0.033,
    { moveX: 0, moveY: 0 },
    { coachDirective: 'Farming', companionOrder: 'Ambil Item', speedMul: 1 }
  );
  assert.equal(healArena.items[0].collected, true);
  assert.ok(healArena.player.hp > 50, 'companion potion pickup must heal injured player');
});

test('RLE binary codec roundtrips runs > 255 and rejects malformed or oversized payloads', () => {
  const raw = new Uint8Array(600);
  raw.fill(42, 0, 520);
  raw.set([1, 2, 3, 9, 9, 9], 520);
  const encoded = rleEncode(raw);
  assert.ok(encoded.length < 200);
  const decoded = rleDecode(encoded);
  assert.ok(decoded);
  assert.deepEqual(decoded, raw);

  // Odd length & zero run count rejection
  assert.equal(rleDecode(new Uint8Array([3, 7, 1])), null);
  assert.equal(rleDecode(new Uint8Array([0, 7])), null);
  assert.equal(rleDecode(encoded, 100), null);
});

test('FramePacingProbe & QualityGovernor enforce zero-GC frame pacing and hysteretic render scaling', () => {
  const probe = new FramePacingProbe({ capacity: 16, targetFps: 30, longFrameMs: 40, pauseResetMs: 250 });
  let t = 1000;
  probe.push(t);
  for (let i = 0; i < 16; i++) {
    t += 33.333;
    probe.push(t);
  }
  const snap = probe.snapshot();
  assert.equal(snap.samples, 16);
  assert.ok(snap.fps !== null && snap.fps > 28 && snap.fps < 32);
  // Pause reset clears backlog on background resume (> 250ms jump)
  assert.equal(probe.push(t + 500), false);
  assert.equal(probe.snapshot().samples, 0);

  const gov = new QualityGovernor(1, { sampleCount: 12, downMs: 26, upMs: 17, allowUpgrade: true });
  assert.equal(gov.renderScale, 0.85);
  // 2 consecutive slow evaluation windows after buffer fill -> downgrade to Tier 0 (0.72x)
  for (let i = 0; i < 36; i++) {
    gov.sample(31);
  }
  assert.equal(gov.currentTier, 0);
  assert.equal(gov.renderScale, 0.72);
  // 4 consecutive fast windows -> upgrade back to Tier 1 (0.85x)
  for (let i = 0; i < 60; i++) {
    gov.sample(11);
  }
  assert.equal(gov.currentTier, 1);
  assert.equal(normalizeGain(NaN), 0);
  assert.equal(normalizeGain(5), 0.6);
});

test('Scene hierarchy, SAT OBB/circle collision, Fake3D, and Isometric projections stay accurate', () => {
  const entities = [
    { id: 'a', name: 'A', x: 100, y: 100, physics: createPhysicsConfig('Default', 'aabb', { width: 40, height: 40 }) },
    { id: 'b', name: 'B', x: 130, y: 100, physics: createPhysicsConfig('Default', 'circle', { radius: 18 }) },
  ];
  const groupRes = groupHierarchyEntities(entities, ['a', 'b'], 'grp_1', (cx, cy, children, id) => ({
    id,
    name: 'Group',
    x: cx,
    y: cy,
    rotationDeg: 0,
    scale: 1,
    children,
    physics: createPhysicsConfig('Ghost', 'aabb'),
  }));
  assert.equal(groupRes.ok, true);
  const byId = new Map(entities.map((e) => [e.id, e]));
  const worldA = resolveWorldTransform(entities[0], byId);
  assert.ok(worldA && Math.abs(worldA.x - 100) < 0.001);
  assert.equal(checkEntityOverlap(entities[0], entities[1], byId), true);

  const p3d = { x: 0, y: 0, scale: 1, depth: 1 };
  assert.equal(projectFake3D(10, 5, 20, { cx: 0, cy: 0, cz: 0, centerX: 480, horizonY: 220, focalLength: 200 }, p3d), true);
  assert.equal(p3d.depth, 20);
  assert.equal(p3d.scale, 10);

  const isoCfg = { originX: 480, originY: 120, halfWidth: 32, halfHeight: 16, heightScale: 1 };
  const isoOut = { x: 0, y: 0, depthKey: 0 };
  const backOut = { x: 0, y: 0, z: 0 };
  assert.equal(projectIsometric(4, 2, 10, isoCfg, isoOut), true);
  assert.equal(unprojectIsometric(isoOut.x, isoOut.y, 10, isoCfg, backOut), true);
  assert.ok(Math.abs(backOut.x - 4) < 0.0001 && Math.abs(backOut.y - 2) < 0.0001);
});

test('Magic-byte asset inspector and offline strict-CSP HTML5 export work cleanly', () => {
  // Minimal PNG signature + IHDR chunk (32x32)
  const pngBytes = new Uint8Array(32);
  pngBytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  pngBytes.set([0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52], 8);
  pngBytes.set([0, 0, 0, 32, 0, 0, 0, 32], 16);
  const inspected = inspectAssetBytes(pngBytes, 'hero_sprite.png');
  assert.equal(inspected.ok, true);
  if (inspected.ok) {
    assert.equal(inspected.asset.mime, 'image/png');
    assert.equal(inspected.asset.width, 32);
    assert.equal(inspected.asset.height, 32);
  }
  assert.equal(inspectAssetBytes(new Uint8Array([1, 2, 3, 4]), '../bad.png').ok, false);

  const exported = buildPlayableHtml5Export({
    title: 'Mungil Demo',
    nodes: [
      { id: 'p', name: 'Hero', kind: 'player', x: 100, y: 200 },
      { id: 'c', name: 'Coin', kind: 'coin', x: 300, y: 200 },
    ],
  });
  assert.equal(exported.ok, true);
  if (exported.ok) {
    assert.ok(exported.html.includes('Content-Security-Policy'));
    assert.ok(exported.html.includes('Mungil Demo'));
  }
});

test('WorldScale origin rebasing preserves millimeter precision across 10,000km worlds', () => {
  const origin = worldPointFromMeters(12_345_678.25, 0, -4_500_250.5);
  const moved = translateWorldPoint(origin, 1500.5, 2.0, -750.25);
  const rebaser = new WorldOriginRebaser(origin, 500);
  assert.equal(rebaser.update(moved), true);
  const local = relativeWorldPosition(moved, rebaser.origin, 1000);
  assert.ok(local);
  assert.equal(local.x, 0);
  assert.equal(local.z, 0);
});

test('WorldScale normalizes positive and negative cell boundaries without tuple allocations', () => {
  const point = worldPointFromMeters(1000, -1000, 999);
  assert.deepEqual(point, {
    cellX: 1, cellY: -1, cellZ: 0,
    offsetX: 0, offsetY: 0, offsetZ: 999,
  });

  const moved = translateWorldPoint(point, -1, 1, 1);
  assert.deepEqual(moved, {
    cellX: 0, cellY: -1, cellZ: 1,
    offsetX: 999, offsetY: 1, offsetZ: 0,
  });
  assert.deepEqual(relativeWorldPosition(moved, point, 2), {
    x: -1, y: 1, z: 1,
  });
});

test('WorldScale matches cross-runtime large-offset and maximum-distance boundaries', () => {
  const maxCell = Number.MAX_SAFE_INTEGER;
  const shift = maxCell * 2 - 2;
  const edge = Object.freeze({
    cellX: -maxCell, cellY: 0, cellZ: 0,
    offsetX: 0, offsetY: 0, offsetZ: 0,
  });
  const normalized = translateWorldPoint(edge, shift * WORLD_CELL_METERS, 0, 0);
  assert.deepEqual(normalized, {
    cellX: maxCell - 2, cellY: 0, cellZ: 0,
    offsetX: 0, offsetY: 0, offsetZ: 0,
  });

  const origin = worldPointFromMeters(100_000, 0, 0);
  const point = translateWorldPoint(origin, WORLD_CELL_METERS, 0, 0);
  assert.deepEqual(relativeWorldPosition(point, origin, Number.MAX_VALUE), {
    x: WORLD_CELL_METERS, y: 0, z: 0,
  });
});

test('WorldScale rejects malformed external points and never rebases to invalid coordinates', () => {
  const origin = worldPointFromMeters(0, 0, 0);
  const rebaser = new WorldOriginRebaser(origin);
  const invalidOffset = { ...origin, offsetX: 1000 };
  const invalidCell = { ...origin, cellY: Number.MAX_SAFE_INTEGER + 1 };
  const negativeOffset = { ...origin, offsetZ: -0.1 };

  assert.equal(relativeWorldPosition(invalidOffset, origin), null);
  assert.equal(relativeWorldPosition(origin, invalidCell), null);
  assert.equal(relativeWorldPosition(negativeOffset, origin), null);
  assert.throws(() => translateWorldPoint(invalidOffset, 1, 0, 0), /INVALID_WORLD_TRANSLATION/);
  assert.throws(() => new WorldOriginRebaser(invalidCell), /INVALID_REBASE_ORIGIN/);

  assert.equal(rebaser.update(invalidOffset), false);
  assert.equal(rebaser.origin, origin);
  assert.equal(rebaser.toLocal(invalidCell), null);
});

test('RuntimeKernel orchestrates ordered subsystems, pause/resume, and fault isolation', () => {
  const order: string[] = [];
  const kernel = new RuntimeKernel({
    context: { qualityTier: 0, tick: 0, deltaSeconds: 0, interpolationAlpha: 0 },
    device: { activeTier: 'eco', targetFps: 30 },
  });
  assert.equal(
    kernel.register({
      id: 'render',
      order: 20,
      init: () => order.push('render:init'),
      update: () => order.push('render:update'),
    }),
    true
  );
  assert.equal(
    kernel.register({
      id: 'physics',
      order: 10,
      init: () => order.push('physics:init'),
      fixedUpdate: () => order.push('physics:fixed'),
      onSuspend: () => order.push('physics:suspend'),
      onResume: () => order.push('physics:resume'),
    }),
    true
  );
  assert.equal(kernel.start(0), true);
  assert.deepEqual(order.slice(0, 2), ['physics:init', 'render:init']);
  assert.equal(kernel.frame(40), true);
  assert.ok(kernel.fixedTicks >= 1);
  assert.equal(kernel.pause(), true);
  assert.equal(kernel.resume(100), true);
  assert.ok(order.includes('physics:suspend') && order.includes('physics:resume'));
  kernel.dispose();
  assert.equal(kernel.status, 'disposed');
});

test('glTF preflight and OBJ spatial vertex-clustering decimator enforce Itel A70 triangle caps', () => {
  const validGltf = new TextEncoder().encode(
    JSON.stringify({
      asset: { version: '2.0' },
      nodes: [{ mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      accessors: [{ componentType: 5126, type: 'VEC3', count: 300 }],
    })
  );
  const report = preflightGltf(validGltf);
  assert.equal(report.ok, true);
  assert.equal(report.stats.estimatedTriangles, 100);

  // Build dense grid OBJ (>1,600 triangles) and verify decimation across LOD0/LOD1/LOD2
  const lines: string[] = [];
  const grid = 30;
  for (let y = 0; y <= grid; y++) {
    for (let x = 0; x <= grid; x++) {
      lines.push(`v ${x * 0.1} ${Math.sin(x * 0.3) * 0.2} ${y * 0.1}`);
    }
  }
  for (let y = 0; y < grid; y++) {
    for (let x = 0; x < grid; x++) {
      const a = y * (grid + 1) + x + 1;
      const b = a + 1;
      const c = a + (grid + 1);
      const d = c + 1;
      lines.push(`f ${a} ${b} ${c}`);
      lines.push(`f ${b} ${d} ${c}`);
    }
  }
  const parsed = parseObjMesh(lines.join('\n'));
  assert.equal(parsed.triangleCount, 1800);
  const decimated = decimateMeshToMobileBudget(parsed, 600);
  assert.ok(decimated.lods[0].triangleCount <= 600);
  assert.ok(decimated.lods[1].triangleCount <= decimated.lods[0].triangleCount);
  assert.ok(decimated.lods[2].triangleCount <= decimated.lods[1].triangleCount);
  assert.ok(decimated.reductionPct > 60);
});

test('SpriteAtlas packs textures within <=1024px mobile page cap', () => {
  const res = buildSpriteAtlas(
    [
      { id: 'hero_idle', width: 64, height: 64 },
      { id: 'hero_slash', width: 96, height: 64 },
      { id: 'boss_keeper', width: 128, height: 128 },
    ],
    { maxSize: 1024, padding: 2 }
  );
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.atlas.pages.length, 1);
    assert.ok(res.atlas.pages[0]!.width <= 1024 && res.atlas.pages[0]!.height <= 1024);
    assert.equal(res.atlas.frames.length, 3);
  }
});

test('ControllerMap validates remapping and matches the standard runtime gamepad layout', () => {
  assert.equal(validateControllerMap(DEFAULT_CONTROLLER_MAP), true);
  assert.equal(normalizeAxis(0.1, 0.18), 0);
  assert.ok(normalizeAxis(1.0, 0.18) > 0.99);
  const remapped = remapAction(DEFAULT_CONTROLLER_MAP, 'combat.attack', [{ device: 'keyboard', code: 'KeyZ' }]);
  assert.ok(remapped && validateControllerMap(remapped));

  const pad = (pressed: number[]): Pick<Gamepad, 'mapping' | 'axes' | 'buttons'> => ({
    mapping: 'standard',
    axes: [0.9, 0],
    buttons: Array.from({ length: 8 }, (_, index) => ({
      pressed: pressed.includes(index),
      touched: pressed.includes(index),
      value: pressed.includes(index) ? 1 : 0,
    })),
  });
  const movementAndJump = readGamepadActions(DEFAULT_CONTROLLER_MAP, pad([0]));
  assert.equal(movementAndJump.has('move.right'), true);
  assert.equal(movementAndJump.has('movement.jump'), true);
  assert.equal(movementAndJump.has('combat.attack'), false);
  assert.equal(readGamepadActions(DEFAULT_CONTROLLER_MAP, pad([1])).has('combat.dash'), true);
  assert.equal(readGamepadActions(DEFAULT_CONTROLLER_MAP, pad([2])).has('combat.attack'), true);
  assert.equal(readGamepadActions(DEFAULT_CONTROLLER_MAP, pad([3])).has('combat.heal'), true);
  assert.equal(readGamepadActions(DEFAULT_CONTROLLER_MAP, pad([4])).has('combat.dash'), true);
  assert.equal(readGamepadActions(DEFAULT_CONTROLLER_MAP, pad([5])).has('combat.attack'), true);
  assert.equal(readGamepadActions(DEFAULT_CONTROLLER_MAP, pad([6])).has('combat.heal'), true);
  assert.equal(readGamepadActions(DEFAULT_CONTROLLER_MAP, pad([7])).has('combat.attack'), true);
});

test('AgentKnowledgeBase search, skill scoring, and snapshot roundtrip stay bounded and lossless', () => {
  const kb = createSeededAgentKnowledgeBase();
  assert.ok(kb.size >= 5);
  const hits = kb.search('Itel A70 draw calls', ['itel-a70']);
  assert.ok(hits.length >= 1);
  assert.equal(kb.recordSkillOutcome('loomis_forge', true).ok, true);
  const snap = kb.exportSnapshot();
  assert.equal(kb.importSnapshot(snap).ok, true);
});

test('Audio pipeline encodes/decodes 4-bit IMA-ADPCM (~4:1) and parses MIDI into compact Note-IR', () => {
  const pcm = new Int16Array(2000);
  for (let i = 0; i < pcm.length; i++) {
    pcm[i] = Math.round(Math.sin(i * 0.12) * 14000);
  }
  const adpcm = encodeAdpcmBytecode(pcm, 22050);
  assert.ok(adpcm.compressionRatio >= 3.9);
  const restored = decodeAdpcmBytecode(adpcm);
  assert.equal(restored.length, pcm.length);

  // Minimal valid WAV header
  const wav = new Uint8Array(44 + 8);
  const view = new DataView(wav.buffer);
  view.setUint32(0, 0x52494646, false);
  view.setUint32(8, 0x57415645, false);
  view.setUint32(12, 0x666d7420, false);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 22050, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, 0x64617461, false);
  view.setUint32(40, 8, true);
  assert.ok(parseWavPcm(wav));

  // Minimal valid SMF MIDI track with one Note-On
  const mid = new Uint8Array([
    0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0,
    0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 8,
    0x00, 0x90, 60, 100,
    0x00, 0xff, 0x2f, 0x00,
  ]);
  const parsedMid = parseMidiToBytecode(mid);
  assert.equal(parsedMid.noteCount, 1);
  assert.equal(parsedMid.bytecode.byteLength, 4);
});

test('IdlePowerGovernor throttles FPS on prolonged idle or low battery and wakes immediately on input', () => {
  const gov = new IdlePowerGovernor({ activeFps: 30, idleFps: 12, idleThresholdMs: 5000, nowMs: 0 });
  assert.equal(gov.evaluate(1000).mode, 'active');
  assert.equal(gov.evaluate(6000).mode, 'idle_throttled');
  assert.equal(gov.evaluate(6000).targetFps, 12);
  gov.recordInteraction(6100);
  assert.equal(gov.evaluate(6200).mode, 'active');
  gov.updateBattery(0.15, false);
  assert.equal(gov.evaluate(6200).mode, 'low_battery');
});

test('MCP JSON-RPC router handles initialize, tools/list, and deterministic tool dispatch', () => {
  const initRes = handleMcpJsonRpc({ jsonrpc: '2.0', id: 1, method: 'initialize' }) as Record<string, unknown>;
  assert.ok(initRes && initRes.result);
  const listRes = handleMcpJsonRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) as {
    result: { tools: Array<{ name: string }> };
  };
  assert.ok(listRes.result.tools.length >= 6);

  const emptyBoard = Array.from({ length: 7 }, () => Array(7).fill(null));
  const aiRes = handleMcpJsonRpc({
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: { name: 'mungil.gameplay_ai_action', arguments: { board: emptyBoard } },
  }) as { result: { isError: boolean; content: Array<{ text: string }> } };
  assert.equal(aiRes.result.isError, false);
  const move = JSON.parse(aiRes.result.content[0]!.text);
  assert.deepEqual(move, { type: 'MOVE', x: 3, y: 3 });
});

test('Fast Image Forge creates and non-destructively edits images and salted blueprints avoid duplicates', () => {
  const imgA = createForgedImageFromPrompt({ prompt: 'Cyber Ronin', seed: 99, salt: 11 });
  const imgB = createForgedImageFromPrompt({ prompt: 'Cyber Ronin', seed: 99, salt: 73 });
  assert.ok(imgA.dataUrl.startsWith('data:image/'));
  assert.notEqual(imgA.dataUrl, imgB.dataUrl);

  const edited = editForgedImage(imgA, 'palette_swap');
  assert.notEqual(edited.dataUrl, imgA.dataUrl);
  assert.deepEqual(edited.editsApplied, ['palette_swap']);

  // Omitted salt avoids repeating identical generations across calls
  const bp1 = generateCompleteGameBlueprint(500, 'Neon cyberpunk warrior');
  const bp2 = generateCompleteGameBlueprint(500, 'Neon cyberpunk warrior');
  assert.notEqual(bp1.title, bp2.title);

  // Pinned variationSalt preserves deterministic reproducibility
  const pinned1 = generateCompleteGameBlueprint(500, 'Neon cyberpunk warrior', undefined, undefined, 0);
  const pinned2 = generateCompleteGameBlueprint(500, 'Neon cyberpunk warrior', undefined, undefined, 0);
  assert.equal(pinned1.title, pinned2.title);
});

test('Universal Asset Codecs validate SVG safely, decode WebP VP8/VP8L/VP8X, detect OGG/WEBM, and validate binary GLB', () => {
  // 1. Safe SVG with viewBox dimensions + XSS rejection
  const safeSvg = new TextEncoder().encode(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64"><circle cx="48" cy="32" r="24" fill="#f59e0b"/></svg>'
  );
  const svgRes = inspectAssetBytes(safeSvg, 'hero_vector.svg');
  assert.equal(svgRes.ok, true);
  if (svgRes.ok) {
    assert.equal(svgRes.asset.mime, 'image/svg+xml');
    assert.equal(svgRes.asset.kind, 'image');
    assert.equal(svgRes.asset.width, 96);
    assert.equal(svgRes.asset.height, 64);
    assert.equal(suggestGameplaySlot(svgRes.asset), '2d_hero');
    assert.equal(isAssetCompatibleWithSlot(svgRes.asset, '3d_texture'), true);
    assert.equal(isAssetCompatibleWithSlot(svgRes.asset, '3d_hero'), false);
  }

  const badSvg = new TextEncoder().encode('<svg onload="alert(1)"><script>evil()</script></svg>');
  const badSvgRes = inspectAssetBytes(badSvg, 'xss.svg');
  assert.equal(badSvgRes.ok, false);

  // 2. WebP VP8 lossy (64x48) and VP8L lossless (128x96) header detection
  const webpVp8 = new Uint8Array(30);
  webpVp8.set([0x52, 0x49, 0x46, 0x46, 22, 0, 0, 0, 0x57, 0x45, 0x42, 0x50], 0);
  webpVp8.set([0x56, 0x50, 0x38, 0x20], 12); // "VP8 "
  webpVp8[23] = 0x9d;
  webpVp8[24] = 0x01;
  webpVp8[25] = 0x2a;
  webpVp8[26] = 64;
  webpVp8[27] = 0;
  webpVp8[28] = 48;
  webpVp8[29] = 0;
  const vp8Res = inspectAssetBytes(webpVp8, 'enemy_slime.webp');
  assert.equal(vp8Res.ok, true);
  if (vp8Res.ok) {
    assert.equal(vp8Res.asset.mime, 'image/webp');
    assert.equal(vp8Res.asset.width, 64);
    assert.equal(vp8Res.asset.height, 48);
    assert.equal(suggestGameplaySlot(vp8Res.asset), '2d_enemy');
  }

  const webpVp8l = new Uint8Array(25);
  webpVp8l.set([0x52, 0x49, 0x46, 0x46, 17, 0, 0, 0, 0x57, 0x45, 0x42, 0x50], 0);
  webpVp8l.set([0x56, 0x50, 0x38, 0x4c], 12); // "VP8L"
  webpVp8l[20] = 0x2f;
  const bits = (127 & 0x3fff) | ((95 & 0x3fff) << 14);
  webpVp8l[21] = bits & 0xff;
  webpVp8l[22] = (bits >> 8) & 0xff;
  webpVp8l[23] = (bits >> 16) & 0xff;
  webpVp8l[24] = (bits >> 24) & 0xff;
  const vp8lRes = inspectAssetBytes(webpVp8l, 'arena_backdrop.webp');
  assert.equal(vp8lRes.ok, true);
  if (vp8lRes.ok) {
    assert.equal(vp8lRes.asset.width, 128);
    assert.equal(vp8lRes.asset.height, 96);
    assert.equal(suggestGameplaySlot(vp8lRes.asset), '2d_backdrop');
  }

  // 3. Audio OGG ("OggS") and WEBM (EBML 0x1A45DFA3) signatures
  const oggBytes = new Uint8Array([0x4f, 0x67, 0x67, 0x53, 0, 2, 0, 0, 0, 0, 0, 0]);
  const oggRes = inspectAssetBytes(oggBytes, 'island_theme.ogg');
  assert.equal(oggRes.ok, true);
  if (oggRes.ok) {
    assert.equal(oggRes.asset.mime, 'audio/ogg');
    assert.equal(oggRes.asset.kind, 'audio');
    assert.equal(suggestGameplaySlot(oggRes.asset), 'audio_bgm');
    assert.equal(isAssetCompatibleWithSlot(oggRes.asset, 'audio_sfx'), true);
    assert.equal(isAssetCompatibleWithSlot(oggRes.asset, '2d_hero'), false);
  }

  const webmBytes = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01]);
  const webmRes = inspectAssetBytes(webmBytes, 'sword_slash_sfx.webm');
  assert.equal(webmRes.ok, true);
  if (webmRes.ok) {
    assert.equal(webmRes.asset.mime, 'audio/webm');
    assert.equal(webmRes.asset.kind, 'audio');
    assert.equal(suggestGameplaySlot(webmRes.asset), 'audio_sfx');
  }

  // 4. Minimal valid binary GLB (1 triangle) passes magic-byte + preflightGltf + slot suggestion
  const gltfJson = JSON.stringify({
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ byteLength: 36 }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [-0.5, 0, 0], max: [0.5, 1, 0] }],
  });
  let jsonBytes = new TextEncoder().encode(gltfJson);
  const padJson = (4 - (jsonBytes.length % 4)) % 4;
  if (padJson > 0) {
    const padded = new Uint8Array(jsonBytes.length + padJson);
    padded.set(jsonBytes);
    padded.fill(0x20, jsonBytes.length);
    jsonBytes = padded;
  }
  const binChunk = new Uint8Array(36);
  const dv = new DataView(binChunk.buffer);
  // Triangle vertices (x, y, z) * 3 floats
  const coords = [0, 0, 0, 0.5, 1, 0, -0.5, 1, 0];
  coords.forEach((v, idx) => dv.setFloat32(idx * 4, v, true));

  const totalLen = 12 + 8 + jsonBytes.length + 8 + binChunk.length;
  const glb = new Uint8Array(totalLen);
  const glbView = new DataView(glb.buffer);
  glbView.setUint32(0, 0x46546c67, true); // glTF
  glbView.setUint32(4, 2, true); // version 2
  glbView.setUint32(8, totalLen, true);
  glbView.setUint32(12, jsonBytes.length, true);
  glbView.setUint32(16, 0x4e4f534a, true); // JSON
  glb.set(jsonBytes, 20);
  const binHeaderOffset = 20 + jsonBytes.length;
  glbView.setUint32(binHeaderOffset, binChunk.length, true);
  glbView.setUint32(binHeaderOffset + 4, 0x004e4942, true); // BIN
  glb.set(binChunk, binHeaderOffset + 8);

  const glbInspected = inspectAssetBytes(glb, 'custom_hero_avatar.glb');
  assert.equal(glbInspected.ok, true);
  if (glbInspected.ok) {
    assert.equal(glbInspected.asset.kind, 'model');
    assert.equal(glbInspected.asset.mime, 'model/gltf-binary');
    assert.equal(suggestGameplaySlot(glbInspected.asset), '3d_hero');
    assert.equal(isAssetCompatibleWithSlot(glbInspected.asset, '3d_prop'), true);
    assert.equal(isAssetCompatibleWithSlot(glbInspected.asset, '2d_hero'), false);
  }
  const glbPreflight = preflightGltf(glb);
  assert.equal(glbPreflight.ok, true);
  assert.equal(glbPreflight.format, 'glb');
  assert.equal(glbPreflight.stats.estimatedTriangles, 1);
});

test('Bowo 2D simulation emits bounded particle bursts when enemies are defeated or Light Shards are collected', () => {
  const world = createInitialBowoWorld({ status: 'playing', level: 1 });
  const targetEnemy = world.enemies[0]!;
  targetEnemy.x = world.player.x + 28;
  targetEnemy.y = world.player.y;
  targetEnemy.hp = 20;

  stepBowoWorld(world, 0.016, {
    moveX: 0,
    moveY: 0,
    attackPressed: true,
    dashPressed: false,
    healPressed: false,
  });

  assert.equal(targetEnemy.dead, true);
  const defeatParticles = world.particles.filter((pt) => pt.active).length;
  assert.ok(defeatParticles >= 12, `expected >= 12 burst particles on enemy defeat, got ${defeatParticles}`);

  // Clear hitstop + reset particle pool, then collect Light Shard and assert 12 bounded shard particles
  world.hitstopSec = 0;
  for (const pt of world.particles) pt.active = false;
  const targetShard = world.shards.find((s) => s.kind === 'shard' && !s.collected)!;
  targetShard.x = world.player.x;
  targetShard.y = world.player.y;

  stepBowoWorld(world, 0.016, {
    moveX: 0,
    moveY: 0,
    attackPressed: false,
    dashPressed: false,
    healPressed: false,
  });

  assert.equal(targetShard.collected, true);
  const shardParticles = world.particles.filter((pt) => pt.active).length;
  assert.equal(shardParticles, 12);
});


test('generated environment GLB uses a dedicated preview slot while ordinary props retain the prop slot', () => {
  const environment = {
    id: 'scene_environment_forest_village',
    kind: 'model' as const,
    mime: 'model/gltf-binary',
  };
  const prop = {
    id: 'stone_lantern_prop',
    kind: 'model' as const,
    mime: 'model/gltf-binary',
  };
  assert.equal(suggestGameplaySlot(environment), '3d_environment');
  assert.equal(suggestGameplaySlot(prop), '3d_prop');
  assert.equal(isAssetCompatibleWithSlot(environment, '3d_environment'), true);
  assert.equal(isAssetCompatibleWithSlot(environment, '3d_prop'), true);
  assert.equal(isAssetCompatibleWithSlot({ ...environment, kind: 'image' }, '3d_environment'), false);
  assert.equal(SLOT_TO_UNIFIED_CLASS['3d_environment'], 'glb');
  const descriptor = LIVE_GAMEPLAY_SLOTS.find((slot) => slot.id === '3d_environment');
  assert.ok(descriptor);
  assert.match(descriptor?.hint ?? '', /collision\/navigation remain simulation-owned/);
});
