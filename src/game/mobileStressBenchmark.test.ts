import test from 'node:test';
import assert from 'node:assert/strict';
import { createForgedSpriteSheetFromPrompt } from '../engine/imageForge.ts';
import { runMobileStressBenchmark } from '../engine/mobileStressBenchmark.ts';
import {
  applyHistoryEdit,
  createLevelHistory,
  createPresetLevelTilemap,
  extractTileStamp,
  MAX_LEVEL_HISTORY_STEPS,
  paintBrushStroke,
  paintTileLine,
  redoLevelHistory,
  stampTilePattern,
  undoLevelHistory,
} from '../engine/runtime/levelEditor.ts';
import { buildPlayableHtml5Export } from '../engine/storage.ts';

test('createForgedSpriteSheetFromPrompt exports crisp multi-pose sprite sheet DataURL and registers MPAK7 entry', () => {
  const sheet = createForgedSpriteSheetFromPrompt({
    prompt: 'Bowo Lantern Guardian Ksatria Jubah Merah',
    styleId: 'pixel',
    seed: 101,
    sheetOptions: {
      size: 32,
      poses: ['idle', 'walk', 'attack', 'jump'],
      shadingMode: 'rim',
      outlineMode: 'selective',
      paletteLimit: 12,
      lowFpsMode: true,
    },
  });

  assert.equal(sheet.frameCount, 4);
  assert.equal(sheet.frameWidth, 32);
  assert.equal(sheet.frameHeight, 32);
  assert.equal(sheet.width, 128);
  assert.equal(sheet.height, 32);
  assert.deepEqual(sheet.poses, ['idle', 'walk', 'attack', 'jump']);
  assert.ok(sheet.dataUrl.startsWith('data:image/'));
  assert.ok(sheet.mpak7Key.startsWith('forge/sheet_'));
});

test('Level Editor brush stroke, horizontal symmetry, Bresenham line, stamp pattern, and bounded undo/redo work deterministically', () => {
  const base = createPresetLevelTilemap('empty');
  let history = createLevelHistory(base);

  // Brush stroke with mirrorX paints both sides symmetrically
  history = applyHistoryEdit(history, (m) =>
    paintBrushStroke(m, 'solid', 3, 5, 1, 1, { shape: 'square', mirrorX: true })
  );
  const solidLayer = history.present.layers.find((l) => l.id === 'solid')!;
  assert.equal(solidLayer.tiles[5 * base.width + 3], 1);
  assert.equal(solidLayer.tiles[5 * base.width + (base.width - 1 - 3)], 1);

  // Bresenham line connects endpoints continuously
  history = applyHistoryEdit(history, (m) => paintTileLine(m, 'oneway', 2, 2, 8, 2, 2));
  const onewayLayer = history.present.layers.find((l) => l.id === 'oneway')!;
  for (let c = 2; c <= 8; c++) {
    assert.equal(onewayLayer.tiles[2 * base.width + c], 2);
  }

  // Extract & stamp pattern copies tiles cleanly
  const stamp = extractTileStamp(history.present, 'oneway', 2, 2, 5, 2);
  assert.ok(stamp);
  assert.equal(stamp.width, 4);
  assert.equal(stamp.height, 1);
  history = applyHistoryEdit(history, (m) => stampTilePattern(m, 'oneway', 10, 6, stamp));
  const stampedLayer = history.present.layers.find((l) => l.id === 'oneway')!;
  assert.equal(stampedLayer.tiles[6 * base.width + 10], 2);
  assert.equal(stampedLayer.tiles[6 * base.width + 13], 2);

  // Undo/redo round-trip and cap enforcement
  const beforeUndo = history.present;
  const undone = undoLevelHistory(history);
  assert.notEqual(undone.present, beforeUndo);
  const redone = redoLevelHistory(undone);
  assert.equal(redone.present, beforeUndo);

  for (let i = 0; i < MAX_LEVEL_HISTORY_STEPS + 15; i++) {
    history = applyHistoryEdit(history, (m) =>
      paintBrushStroke(m, 'hazard', i % base.width, 11, (i % 2) === 0 ? 3 : 0, 0)
    );
  }
  assert.ok(history.past.length <= MAX_LEVEL_HISTORY_STEPS);
});

test('buildPlayableHtml5Export embeds V8 pixel sprites, compiles Tilemap2D zones, enforces eco 30Hz and strict CSP', () => {
  const tilemap = createPresetLevelTilemap('gauntlet');
  const res = buildPlayableHtml5Export({
    title: 'Bowo <Sanctum> Demo',
    styleId: 'cyberpunk',
    seed: 2026,
    tilemap,
    eco30Fps: true,
    embedSprites: true,
    nodes: [
      { id: 'p', name: 'Hero', kind: 'player', x: 100, y: 240 },
      { id: 'e', name: 'Sentinel', kind: 'enemy', x: 420, y: 240 },
      { id: 'c', name: 'Shard', kind: 'coin', x: 280, y: 200 },
    ],
  });

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.ok(res.bytes <= 96 * 1024, `Expected lightweight mobile export <= 96KB, got ${res.bytes}`);
    assert.ok(res.html.includes('Content-Security-Policy'));
    assert.ok(res.html.includes("img-src data:"));
    assert.ok(res.html.includes('data:image/svg+xml;base64,'));
    assert.ok(res.html.includes('data-k="atk"'));
    assert.ok(res.html.includes('data-k="dash"'));
    assert.ok(res.html.includes('30Hz Eco'));
    assert.ok(res.html.includes('Bowo &lt;Sanctum&gt; Demo'));
    assert.ok(res.html.includes('tile_solid_'));
  }
});

test('runMobileStressBenchmark passes all itel A70 30 FPS eco RAM & frame-pacing gates', () => {
  const report = runMobileStressBenchmark({
    simTicks: 180,
    spriteBatchCount: 84,
    levelEditIterations: 44,
  });

  assert.equal(report.targetDevice, 'itel-a70-eco-30fps');
  assert.equal(report.passed, true, JSON.stringify(report.checks, null, 2));
  assert.ok(report.metrics.spriteCacheSizeAfterOverflow <= 64);
  assert.equal(report.metrics.spriteCacheClearedOnCritical, 64);
  assert.ok(report.metrics.levelHistoryPeakPast <= MAX_LEVEL_HISTORY_STEPS);
  assert.ok(report.metrics.htmlExportBytes <= 96 * 1024);
});

test('runExtendedMobileAndroidBenchmark measures frame pacing, GLB budgets, atlas throughput, and labels evidence scope honestly', async () => {
  const { runExtendedMobileAndroidBenchmark } = await import('../engine/mobileStressBenchmark.ts');
  const report = await runExtendedMobileAndroidBenchmark({
    simTicks: 90,
    spriteBatchCount: 72,
    levelEditIterations: 36,
    dimensionMode: '2.5d',
    atlasIterations: 24,
  });

  assert.equal(report.evidenceScope, 'local-js-runtime-benchmark');
  assert.match(report.disclaimer, /NOT physical|Physical low-end Android/i);
  assert.equal(report.passed, true, JSON.stringify(report.checks, null, 2));
  assert.ok(report.extendedMetrics.envGlbBytes > 0);
  assert.ok(report.extendedMetrics.envGlbBytes <= 2 * 1024 * 1024);
  assert.ok(report.extendedMetrics.envGlbTriangles > 0);
  assert.ok(report.extendedMetrics.envGlbTriangles <= 4000);
  assert.equal(report.extendedMetrics.directionalAtlasSamples, 24 * 8 * 4);
  assert.ok(
    report.extendedMetrics.heapMemoryStatus === 'measured' ||
    report.extendedMetrics.heapMemoryStatus === 'unavailable',
  );
  assert.ok(report.checks.some((c) => c.id === 'sim_frame_pacing_30hz'));
  assert.ok(report.checks.some((c) => c.id === 'env_glb_mobile_budget'));
  assert.ok(report.checks.some((c) => c.id === 'directional_atlas_throughput'));
});

