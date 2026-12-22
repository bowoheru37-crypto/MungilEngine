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

export interface ExtendedMobileAndroidBenchmarkOptions extends MobileStressBenchmarkOptions {
  sceneWidth?: number;
  sceneHeight?: number;
  maxEnvGlbBytes?: number;
  maxEnvGlbTriangles?: number;
  atlasIterations?: number;
  dimensionMode?: '2d' | '2.5d' | '3d';
}

export interface ExtendedMobileAndroidBenchmarkReport extends MobileStressBenchmarkReport {
  evidenceScope: 'local-js-runtime-benchmark';
  disclaimer: string;
  extendedMetrics: {
    simP50StepMs: number;
    simP99StepMs: number;
    droppedFramesAt30Hz: number;
    droppedFramesAt60Hz: number;
    heapMemoryBytes: number | null;
    heapMemoryStatus: 'measured' | 'unavailable';
    sceneCompositeMs: number;
    envGlbExportMs: number;
    envGlbBytes: number;
    envGlbTriangles: number;
    directionalAtlasResolveMs: number;
    directionalAtlasSamples: number;
  };
}

function readJsHeapBytes(): number | null {
  const proc = (globalThis as { process?: { memoryUsage?: () => { heapUsed?: number } } }).process;
  if (proc && typeof proc.memoryUsage === 'function') {
    const used = proc.memoryUsage()?.heapUsed;
    if (typeof used === 'number' && Number.isFinite(used) && used >= 0) return used;
  }
  const perfMem = (
    globalThis as { performance?: { memory?: { usedJSHeapSize?: number } } }
  ).performance?.memory;
  if (perfMem && typeof perfMem.usedJSHeapSize === 'number' && Number.isFinite(perfMem.usedJSHeapSize)) {
    return perfMem.usedJSHeapSize;
  }
  return null;
}

/**
 * Extended local JS runtime benchmark approximating low-end Android budgets:
 * frame pacing percentiles (p50/p95/p99 & dropped frames), JS heap memory (when exposed),
 * procedural scene composite time, 3D/2.5D/2D environment GLB byte/triangle budgets,
 * and 8-direction x 4-state directional atlas frame resolution throughput.
 *
 * NOTE: This is NOT physical Android device certification (e.g. Itel A70 / API 21).
 */
export async function runExtendedMobileAndroidBenchmark(
  opts: ExtendedMobileAndroidBenchmarkOptions = {},
): Promise<ExtendedMobileAndroidBenchmarkReport> {
  const base = runMobileStressBenchmark(opts);
  const sceneWidth = Math.max(64, Math.min(640, Math.floor(opts.sceneWidth ?? 320)));
  const sceneHeight = Math.max(64, Math.min(360, Math.floor(opts.sceneHeight ?? 180)));
  const maxEnvGlbBytes = opts.maxEnvGlbBytes ?? 2 * 1024 * 1024;
  const maxEnvGlbTriangles = opts.maxEnvGlbTriangles ?? 4000;
  const atlasIterations = Math.max(16, Math.min(256, Math.floor(opts.atlasIterations ?? 64)));
  const dimensionMode = opts.dimensionMode ?? '2.5d';

  // 1. Frame pacing percentiles & dropped frames vs 30 Hz (33.33ms) and 60 Hz (16.67ms)
  const paceTicks = Math.max(30, Math.min(300, Math.floor(opts.simTicks ?? 120)));
  const paceWorld = createInitialBowoWorld({
    title: 'Android Frame Pacing Probe',
    styleId: 'pixel',
    status: 'playing',
    level: 1,
  });
  const paceDurations: number[] = [];
  for (let tick = 0; tick < paceTicks; tick += 1) {
    const t0 = nowMs();
    stepBowoWorld(paceWorld, CANONICAL_FIXED_STEP_SEC, {
      moveX: Math.sin(tick * 0.2),
      moveY: Math.cos(tick * 0.13),
      attackPressed: tick % 15 === 0,
      dashPressed: tick % 40 === 0,
      healPressed: false,
    });
    paceDurations.push(nowMs() - t0);
  }
  const sortedPace = [...paceDurations].sort((a, b) => a - b);
  const simP50StepMs = percentile(sortedPace, 0.5);
  const simP99StepMs = percentile(sortedPace, 0.99);
  const droppedFramesAt30Hz = paceDurations.filter((ms) => ms > 33.33).length;
  const droppedFramesAt60Hz = paceDurations.filter((ms) => ms > 16.67).length;

  // 2. Scene composite render time + environment GLB export size & triangle budget
  const { composeProceduralScene, exportSceneEnvironmentGlb } = await import('./sceneCompositor.ts');
  const {
    LIVE_DIRECTIONAL_SPRITE_ORDER,
    resolveLiveDirectionalSpriteFrame,
  } = await import('./liveAssetBridge.ts');

  const sceneStart = nowMs();
  const composition = composeProceduralScene({
    prompt: 'forest temple courtyard with glowing lanterns and stone path',
    seed: 2026,
    width: sceneWidth,
    height: sceneHeight,
    artStyle: 'pixel_art',
  });
  const sceneCompositeMs = nowMs() - sceneStart;

  const glbStart = nowMs();
  const envGlb = await exportSceneEnvironmentGlb(composition, {
    dimensionMode,
    terrainResolution: 12,
  });
  const envGlbExportMs = nowMs() - glbStart;

  // 3. Directional atlas frame resolution throughput across 8 directions x 4 states
  const atlasSheet = {
    schemaVersion: 2 as const,
    layout: 'animation-frame-columns-direction-rows' as const,
    frameWidth: 64 as const,
    frameHeight: 64 as const,
    columns: 8 as const,
    rows: 32 as const,
    frameCount: 8 as const,
    frameDurationMs: 120,
    loop: true,
    animationName: 'Idle',
    directionOrder: LIVE_DIRECTIONAL_SPRITE_ORDER,
    animationStates: [
      { key: 'idle' as const, animationName: 'Idle', rowOffset: 0, frameDurationMs: 120, loop: true },
      { key: 'walk' as const, animationName: 'Walk', rowOffset: 8, frameDurationMs: 90, loop: true },
      { key: 'jump' as const, animationName: 'Jump', rowOffset: 16, frameDurationMs: 100, loop: false },
      { key: 'attack' as const, animationName: 'Attack', rowOffset: 24, frameDurationMs: 70, loop: false },
    ],
  };
  const states = ['idle', 'walk', 'jump', 'attack'] as const;
  let directionalAtlasSamples = 0;
  let allAtlasResolved = true;
  const atlasStart = nowMs();
  for (let i = 0; i < atlasIterations; i += 1) {
    for (let d = 0; d < 8; d += 1) {
      const angle = (d * Math.PI) / 4;
      const vx = Math.sin(angle) * 60;
      const vy = Math.cos(angle) * 60;
      for (const anim of states) {
        const rect = resolveLiveDirectionalSpriteFrame(atlasSheet, vx, vy, 1, i * 33, anim);
        if (!rect) allAtlasResolved = false;
        directionalAtlasSamples += 1;
      }
    }
  }
  const directionalAtlasResolveMs = nowMs() - atlasStart;

  const heapMemoryBytes = readJsHeapBytes();
  const heapMemoryStatus = heapMemoryBytes === null ? 'unavailable' : 'measured';

  const extendedChecks: MobileStressCheckResult[] = [
    ...base.checks,
    {
      id: 'sim_frame_pacing_30hz',
      label: '30 Hz eco frame pacing (p50/p99 & drops)',
      passed: droppedFramesAt30Hz === 0 && simP99StepMs <= 33.33,
      metric: `p50 ${simP50StepMs.toFixed(2)}ms / p99 ${simP99StepMs.toFixed(2)}ms / drops30 ${droppedFramesAt30Hz}`,
      budget: '0 drops > 33.33 ms',
    },
    {
      id: 'env_glb_mobile_budget',
      label: `Environment ${dimensionMode.toUpperCase()} GLB size & triangle budget`,
      passed:
        envGlb.verificationStatus === 'artifact-validated' &&
        envGlb.byteLength > 0 &&
        envGlb.byteLength <= maxEnvGlbBytes &&
        envGlb.triangleCount > 0 &&
        envGlb.triangleCount <= maxEnvGlbTriangles,
      metric: `${(envGlb.byteLength / 1024).toFixed(1)} KB, ${envGlb.triangleCount} tris (${envGlbExportMs.toFixed(1)} ms)`,
      budget: `<= ${(maxEnvGlbBytes / 1024).toFixed(0)} KB, <= ${maxEnvGlbTriangles} tris`,
    },
    {
      id: 'directional_atlas_throughput',
      label: 'Directional atlas 8x4 frame-resolve throughput',
      passed: allAtlasResolved && directionalAtlasResolveMs <= 250,
      metric: `${directionalAtlasSamples} resolves in ${directionalAtlasResolveMs.toFixed(2)} ms`,
      budget: '<= 250 ms, 100% resolved',
    },
  ];

  return {
    targetDevice: base.targetDevice,
    evidenceScope: 'local-js-runtime-benchmark',
    disclaimer:
      'Local JS runtime benchmark only. Physical low-end Android device certification (memory, thermal throttling, GPU frame pacing, APK footprint) requires testing on target hardware.',
    passed: extendedChecks.every((c) => c.passed),
    metrics: base.metrics,
    extendedMetrics: {
      simP50StepMs,
      simP99StepMs,
      droppedFramesAt30Hz,
      droppedFramesAt60Hz,
      heapMemoryBytes,
      heapMemoryStatus,
      sceneCompositeMs,
      envGlbExportMs,
      envGlbBytes: envGlb.byteLength,
      envGlbTriangles: envGlb.triangleCount,
      directionalAtlasResolveMs,
      directionalAtlasSamples,
    },
    checks: extendedChecks,
  };
}

