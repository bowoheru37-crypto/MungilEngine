/**
 * Automated Low-End Android (itel A70 class) RAM & 30 FPS Eco Stress Benchmark.
 * Exercises canonical simulation stepping, V8 pixel sprite/sheet baking & LRU eviction,
 * Level Editor brush/undo memory ceilings, and standalone playable HTML5 export budgets.
 */

import { assetManager } from './assetManager.ts';
import {
  clearPixelSpriteCache,
  getPixelSpriteCacheStats,
  renderPixelSpriteFromPrompt,
  renderPixelSpriteSheetFromPrompt,
} from './pixelSpriteEngine.ts';
import { CANONICAL_FIXED_STEP_SEC } from './canonicalContracts.ts';
import {
  applyHistoryEdit,
  bindLevelTilemapToWorld,
  createLevelHistory,
  createPresetLevelTilemap,
  extractTileStamp,
  floodFillTiles,
  MAX_BOUND_RUNTIME_ZONES,
  MAX_LEVEL_HISTORY_STEPS,
  paintBrushStroke,
  paintTileLine,
  redoLevelHistory,
  stampTilePattern,
  undoLevelHistory,
} from './runtime/levelEditor.ts';
import { buildPlayableHtml5Export, MAX_PLAYABLE_HTML5_BYTES } from './storage.ts';
import { createInitialBowoWorld, stepBowoWorld } from '../game/bowoSim.ts';

export interface MobileStressCheckResult {
  id: string;
  label: string;
  passed: boolean;
  metric: string;
  budget: string;
}

export interface MobileStressBenchmarkReport {
  targetDevice: 'itel-a70-eco-30fps';
  passed: boolean;
  metrics: {
    simTicks: number;
    simAvgStepMs: number;
    simP95StepMs: number;
    simMaxStepMs: number;
    spriteBatchCount: number;
    spriteBatchMs: number;
    spriteCacheSizeAfterOverflow: number;
    spriteCacheClearedOnCritical: number;
    spriteSheetBakeMs: number;
    levelHistoryPeakPast: number;
    levelBoundZones: number;
    htmlExportBytes: number;
  };
  checks: MobileStressCheckResult[];
}

export interface MobileStressBenchmarkOptions {
  simTicks?: number;
  spriteBatchCount?: number;
  levelEditIterations?: number;
  maxP95StepMs?: number;
  maxHtmlExportBytes?: number;
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return sorted[idx]!;
}

export function runMobileStressBenchmark(
  opts: MobileStressBenchmarkOptions = {}
): MobileStressBenchmarkReport {
  const simTicks = Math.max(30, Math.min(600, Math.floor(opts.simTicks ?? 180)));
  const spriteBatchCount = Math.max(68, Math.min(160, Math.floor(opts.spriteBatchCount ?? 88)));
  const levelEditIterations = Math.max(36, Math.min(80, Math.floor(opts.levelEditIterations ?? 48)));
  const maxP95StepMs = opts.maxP95StepMs ?? 16.0; // <= 16ms leaves > 50% headroom inside 33.33ms 30 FPS eco budget
  const maxHtmlExportBytes = Math.min(MAX_PLAYABLE_HTML5_BYTES, opts.maxHtmlExportBytes ?? 96 * 1024);

  // 1. Level Editor Brush, Line, Stamp, Flood-Fill & Undo/Redo Memory Ceiling
  let history = createLevelHistory(createPresetLevelTilemap('courtyard'));
  let peakPast = 0;
  for (let i = 0; i < levelEditIterations; i += 1) {
    const col = (i * 3) % 22;
    const row = 2 + (i % 10);
    if (i % 4 === 0) {
      history = applyHistoryEdit(history, (map) =>
        paintBrushStroke(map, 'solid', col, row, 1, 1, { shape: 'circle', mirrorX: true })
      );
    } else if (i % 4 === 1) {
      history = applyHistoryEdit(history, (map) =>
        paintTileLine(map, 'oneway', col, row, Math.min(23, col + 4), row, 2, 0, false)
      );
    } else if (i % 4 === 2) {
      history = applyHistoryEdit(history, (map) =>
        floodFillTiles(map, 'hazard', 10, 12, (i % 2) === 0 ? 3 : 0)
      );
    } else {
      const stamp = extractTileStamp(history.present, 'solid', 2, 10, 5, 10);
      if (stamp) {
        history = applyHistoryEdit(history, (map) =>
          stampTilePattern(map, 'solid', (i % 16) + 1, 3, stamp, true)
        );
      }
    }
    if (history.past.length > peakPast) peakPast = history.past.length;
  }
  const undone = undoLevelHistory(history);
  const redone = redoLevelHistory(undone);
  const undoRedoDeterministic =
    undone.past.length === history.past.length - 1 &&
    redone.present === history.present;

  // 2. 30 Hz Fixed-Step Simulation Stress with Bound Level Zones
  const world = createInitialBowoWorld({
    title: 'Itel A70 Eco Stress Arena',
    styleId: 'pixel',
    status: 'playing',
    level: 1,
  });
  const bindResult = bindLevelTilemapToWorld(history.present, world);
  const stepDurations: number[] = [];
  for (let tick = 0; tick < simTicks; tick += 1) {
    const t0 = nowMs();
    stepBowoWorld(world, CANONICAL_FIXED_STEP_SEC, {
      moveX: Math.sin(tick * 0.15),
      moveY: Math.cos(tick * 0.11),
      attackPressed: tick % 18 === 0,
      dashPressed: tick % 45 === 0,
      healPressed: tick % 90 === 0,
    });
    stepDurations.push(nowMs() - t0);
  }
  const sortedSteps = [...stepDurations].sort((a, b) => a - b);
  const simAvgStepMs = stepDurations.reduce((acc, v) => acc + v, 0) / stepDurations.length;
  const simP95StepMs = percentile(sortedSteps, 0.95);
  const simMaxStepMs = sortedSteps[sortedSteps.length - 1] ?? 0;

  // 3. V8 Pixel Sprite & Sprite Sheet Baking + LRU Cache Ceiling + Critical Trim
  clearPixelSpriteCache();
  const spriteStart = nowMs();
  let allSpritesPassed = true;
  for (let i = 0; i < spriteBatchCount; i += 1) {
    const sp = renderPixelSpriteFromPrompt(
      1000 + i,
      i % 3 === 0
        ? `lantern guardian warrior ${i}`
        : i % 3 === 1
          ? `emerald slime spirit ${i}`
          : `stone temple building ${i}`,
      i % 2 === 0 ? 'pixel' : 'retro',
      { size: 32, lowFpsMode: true }
    );
    if (!sp.validation.passed) allSpritesPassed = false;
  }
  const spriteBatchMs = nowMs() - spriteStart;
  const cacheStatsBeforeTrim = getPixelSpriteCacheStats();

  const sheetStart = nowMs();
  const ecoSheet = renderPixelSpriteSheetFromPrompt(101, 'Bowo Lantern Guardian Ksatria', 'pixel', {
    size: 32,
    lowFpsMode: true,
    poses: ['idle', 'walk', 'attack', 'jump'],
  });
  const spriteSheetBakeMs = nowMs() - sheetStart;

  const trimReport = assetManager.trimForMemoryPressure('critical');
  const cacheStatsAfterTrim = getPixelSpriteCacheStats();

  // 4. Standalone Playable HTML5 Export Bundle Budget
  const htmlExport = buildPlayableHtml5Export({
    title: 'Itel A70 Playable Export',
    styleId: 'pixel',
    tilemap: history.present,
    eco30Fps: true,
    embedSprites: true,
    nodes: [
      { id: 'p', name: 'Hero', kind: 'player', x: 120, y: 260 },
      { id: 'e1', name: 'Sentinel', kind: 'enemy', x: 480, y: 260 },
      { id: 'c1', name: 'Lantern Shard', kind: 'coin', x: 320, y: 200 },
    ],
  });
  const htmlExportBytes = htmlExport.ok ? htmlExport.bytes : Number.POSITIVE_INFINITY;
  const htmlValid =
    htmlExport.ok &&
    htmlExport.bytes <= maxHtmlExportBytes &&
    htmlExport.html.includes('Content-Security-Policy') &&
    htmlExport.html.includes('data:image/svg+xml;base64,') &&
    htmlExport.html.includes('30Hz Eco');

  const checks: MobileStressCheckResult[] = [
    {
      id: 'sim_30hz_p95',
      label: '30 Hz simulation p95 frame step latency',
      passed: simP95StepMs <= maxP95StepMs && Number.isFinite(world.player.x) && Number.isFinite(world.player.y),
      metric: `${simP95StepMs.toFixed(2)} ms`,
      budget: `<= ${maxP95StepMs.toFixed(1)} ms`,
    },
    {
      id: 'sprite_lru_cap',
      label: 'V8 pixel sprite LRU cache ceiling & critical memory flush',
      passed:
        allSpritesPassed &&
        cacheStatsBeforeTrim.size === cacheStatsBeforeTrim.maxSize &&
        cacheStatsBeforeTrim.size <= 64 &&
        trimReport.clearedSpriteCacheEntries > 0 &&
        cacheStatsAfterTrim.size === 0,
      metric: `peak ${cacheStatsBeforeTrim.size}/64 -> flushed ${trimReport.clearedSpriteCacheEntries}`,
      budget: '<= 64 entries, 0 after critical trim',
    },
    {
      id: 'sprite_sheet_eco',
      label: 'V8 multi-pose sprite sheet eco bake',
      passed: ecoSheet.frameCount === 4 && ecoSheet.width === 128 && ecoSheet.height === 32,
      metric: `${spriteSheetBakeMs.toFixed(2)} ms (${ecoSheet.width}x${ecoSheet.height})`,
      budget: '4 poses, deterministic 128x32',
    },
    {
      id: 'level_history_cap',
      label: 'Level Editor history & runtime zone memory bounds',
      passed:
        peakPast <= MAX_LEVEL_HISTORY_STEPS &&
        bindResult.boundZones.length <= MAX_BOUND_RUNTIME_ZONES &&
        undoRedoDeterministic,
      metric: `history ${peakPast}/${MAX_LEVEL_HISTORY_STEPS}, zones ${bindResult.boundZones.length}/${MAX_BOUND_RUNTIME_ZONES}`,
      budget: `<= ${MAX_LEVEL_HISTORY_STEPS} snapshots, <= ${MAX_BOUND_RUNTIME_ZONES} zones`,
    },
    {
      id: 'html5_standalone_budget',
      label: 'Standalone playable HTML5 bundle budget & CSP',
      passed: htmlValid,
      metric: `${(htmlExportBytes / 1024).toFixed(1)} KB`,
      budget: `<= ${(maxHtmlExportBytes / 1024).toFixed(0)} KB`,
    },
  ];

  return {
    targetDevice: 'itel-a70-eco-30fps',
    passed: checks.every((c) => c.passed),
    metrics: {
      simTicks,
      simAvgStepMs,
      simP95StepMs,
      simMaxStepMs,
      spriteBatchCount,
      spriteBatchMs,
      spriteCacheSizeAfterOverflow: cacheStatsBeforeTrim.size,
      spriteCacheClearedOnCritical: trimReport.clearedSpriteCacheEntries,
      spriteSheetBakeMs,
      levelHistoryPeakPast: peakPast,
      levelBoundZones: bindResult.boundZones.length,
      htmlExportBytes,
    },
    checks,
  };
}
