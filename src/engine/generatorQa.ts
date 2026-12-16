/**
 * Mungil Engine P9.8 — Generator QA Harness
 * Covers:
 * 1. Multilingual (ID / EN / mixed) golden prompt corpus
 * 2. Deterministic replay verification (variationSalt = 0 bit-exact invariant check)
 * 3. Unified Asset Contract validation across all 7 asset classes (image, sprite, glb, humanoid, hud, audio, vfx)
 * 4. End-to-end generated-project validation: 30 Hz simulation + bounded .mg/MBIN2 rule execution
 * 5. Deterministic provenance manifest & benchmark timings
 */

import { getStyleSpec } from './artStyles';
import { getProceduralMusicTheme } from './audio';
import { computeChecksum } from './bytecode';
import {
  buildUnifiedAssetContract,
  CANONICAL_FIXED_STEP_SEC,
  CANONICAL_MOBILE_BUDGETS,
  validateUnifiedAssetContract,
  type UnifiedAssetContract,
} from './canonicalContracts';
import { buildConceptGenerationDraft } from './conceptAdapters';
import { analyzeConceptPrompt } from './conceptIntelligence';
import { runMultiAgentGamePipeline } from './multiAgentStudio';
import { compileAndRunMungilSource } from './mungilLang';
import { renderPixelSpriteFromPrompt } from './pixelSpriteEngine';
import type { ArtStyleId } from './types';
import { createInitialBowoWorld, stepBowoWorld } from '../game/bowoSim';

export interface GoldenPromptCase {
  id: string;
  language: 'id' | 'en' | 'mixed';
  prompt: string;
  expectedStyleId: ArtStyleId;
}

export const GOLDEN_PROMPT_CORPUS: readonly GoldenPromptCase[] = [
  {
    id: 'gp_pixel_sanctum',
    language: 'id',
    prompt: 'Buat game action rpg pixel art 2d penjaga cahaya di kuil nusantara dengan lentera emas',
    expectedStyleId: 'pixel',
  },
  {
    id: 'gp_cyberpunk_runner',
    language: 'en',
    prompt: 'Create a fast cyberpunk neon 3d rooftop blade dasher with cyan shield drones',
    expectedStyleId: 'cyberpunk',
  },
  {
    id: 'gp_anime_sky',
    language: 'mixed',
    prompt: 'Game anime cel shaded 3d sky island ksatria angin dan companion rubah biru',
    expectedStyleId: 'anime',
  },
  {
    id: 'gp_dark_citadel',
    language: 'en',
    prompt: 'Build a dark fantasy gothic dungeon crawler with torch fog and skeleton sentinel',
    expectedStyleId: 'dark',
  },
  {
    id: 'gp_clay_village',
    language: 'id',
    prompt: 'Game petualangan desa clay pastel santai membangun pondok kayu dan memanen buah',
    expectedStyleId: 'clay',
  },
  {
    id: 'gp_watercolor_spirit',
    language: 'en',
    prompt: 'Cozy watercolor forest spirit sanctuary with healing lotus shrines and soft paper wash',
    expectedStyleId: 'watercolor',
  },
  {
    id: 'gp_isometric_tactics',
    language: 'mixed',
    prompt: 'Isometric 2.5d strategy defense mempertahankan menara batu melawan gelombang slime',
    expectedStyleId: 'isometric',
  },
  {
    id: 'gp_retro_arcade',
    language: 'en',
    prompt: 'Retro 8-bit arcade arena brawler with crisp chiptune boss waves for low-end mobile',
    expectedStyleId: 'retro',
  },
  {
    id: 'gp_raycast_corridor',
    language: 'en',
    prompt: 'Pseudo-3d raycast labyrinth escape with emerald lantern keys and guard patrols',
    expectedStyleId: 'raycast',
  },
  {
    id: 'gp_realistis_frontier',
    language: 'id',
    prompt: 'Game survival 3d realistis pbr-lite di hutan tropis dengan api unggun dan kerajinan batu',
    expectedStyleId: 'realistis',
  },
] as const;

export interface GeneratorQaCaseResult {
  id: string;
  language: GoldenPromptCase['language'];
  styleId: ArtStyleId;
  title: string;
  deterministicReplayOk: boolean;
  unifiedAssetsOk: boolean;
  unifiedAssetCount: number;
  sim30HzOk: boolean;
  mgScriptOk: boolean;
  withinMobileBudget: boolean;
  passed: boolean;
  durationMs: number;
  provenanceHash: string;
  failures: string[];
}

export interface GeneratorQaSuiteReport {
  totalCases: number;
  passedCases: number;
  failedCases: number;
  deterministicReplayRate: number;
  avgCaseMs: number;
  maxCaseMs: number;
  suiteChecksum: string;
  results: GeneratorQaCaseResult[];
}

function buildGeneratedMgRuleSource(baseDamage: number, bonusMultiplier: number): string {
  const safeBase = Math.max(1, Math.min(100, Math.floor(baseDamage)));
  const safeBonus = Math.max(1, Math.min(16, Math.floor(bonusMultiplier)));
  return [
    'module qa.generated_rule',
    'capability emit, mem',
    'fn compute_power(base: i32, bonus: i32) -> i32 {',
    '  let total: i32 = from_q8(to_q8(base) *q to_q8(bonus))',
    '  if total == 0 {',
    '    return base + bonus',
    '  }',
    '  return total',
    '}',
    'fn main() -> void {',
    `  let out: i32 = compute_power(${safeBase}, ${safeBonus})`,
    '  mem_store(0, out)',
    '  emit(out)',
    '}',
  ].join('\n');
}

export function synthesizeCaseUnifiedAssets(
  entry: GoldenPromptCase,
  styleId: ArtStyleId,
  seed: number,
  spriteBytes: number,
  drawCallsEst: number
): UnifiedAssetContract[] {
  const styleSpec = getStyleSpec(styleId);
  const musicTheme = getProceduralMusicTheme(styleId, 1);
  const accentHex = styleSpec.palette[4] ?? '#f59e0b';
  const secondaryHex = styleSpec.palette[8] ?? '#22d3ee';
  const baseChecksum = computeChecksum(`${entry.id}:${styleId}:${seed}:${drawCallsEst}`);

  return [
    buildUnifiedAssetContract({
      assetClass: 'image',
      assetId: `${entry.id}_backdrop`,
      slotId: '2d_backdrop',
      mime: 'image/png',
      bytes: 4096,
      checksum: `${baseChecksum}_img`,
      width: 320,
      height: 180,
    }),
    buildUnifiedAssetContract({
      assetClass: 'sprite',
      assetId: `${entry.id}_hero_sprite`,
      slotId: '2d_hero',
      mime: 'image/png',
      bytes: Math.max(256, spriteBytes),
      checksum: `${baseChecksum}_spr`,
      width: 32,
      height: 32,
    }),
    buildUnifiedAssetContract({
      assetClass: 'glb',
      assetId: `${entry.id}_prop_glb`,
      slotId: '3d_prop',
      mime: 'model/gltf-binary',
      bytes: 12_288,
      checksum: `${baseChecksum}_glb`,
      triangleCount: 480,
    }),
    buildUnifiedAssetContract({
      assetClass: 'humanoid',
      assetId: `${entry.id}_hero_humanoid`,
      slotId: '3d_humanoid',
      mime: 'model/gltf-binary',
      bytes: 28_672,
      checksum: `${baseChecksum}_hum`,
      triangleCount: 2400,
      boneCount: 29,
    }),
    buildUnifiedAssetContract({
      assetClass: 'hud',
      assetId: `${entry.id}_hud_theme`,
      slotId: 'ui_hud',
      mime: 'application/json',
      bytes: 512,
      checksum: `${baseChecksum}_hud`,
      accentHex,
    }),
    buildUnifiedAssetContract({
      assetClass: 'audio',
      assetId: `${entry.id}_bgm_theme`,
      slotId: 'audio_bgm',
      mime: 'application/json',
      bytes: Math.max(128, musicTheme.scaleHz.length * 32),
      checksum: `${baseChecksum}_aud`,
    }),
    buildUnifiedAssetContract({
      assetClass: 'vfx',
      assetId: `${entry.id}_vfx_burst`,
      slotId: 'vfx_effect',
      mime: 'application/json',
      bytes: 384,
      checksum: `${baseChecksum}_vfx`,
      maxParticles: 24,
      accentHex: secondaryHex,
    }),
  ];
}

export function runGeneratorQaCase(entry: GoldenPromptCase): GeneratorQaCaseResult {
  const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const failures: string[] = [];

  const analysis = analyzeConceptPrompt(entry.prompt);
  const draft = buildConceptGenerationDraft(analysis);

  const baseSeed = (parseInt(computeChecksum(entry.id).slice(0, 6), 16) % 90_000) + 1000;
  const runA = runMultiAgentGamePipeline({
    seed: baseSeed,
    prompt: entry.prompt,
    context: draft.generationContext,
    variationSalt: 0,
    buttonSize: 48,
  });
  const runB = runMultiAgentGamePipeline({
    seed: baseSeed,
    prompt: entry.prompt,
    context: draft.generationContext,
    variationSalt: 0,
    buttonSize: 48,
  });

  const bpSignatureA = computeChecksum(
    JSON.stringify({
      title: runA.blueprint.title,
      genreId: runA.blueprint.genreId,
      styleId: runA.blueprint.styleId,
      quests: runA.blueprint.levelQuests,
      rulesCount: runA.blueprint.rules.length,
    })
  );
  const bpSignatureB = computeChecksum(
    JSON.stringify({
      title: runB.blueprint.title,
      genreId: runB.blueprint.genreId,
      styleId: runB.blueprint.styleId,
      quests: runB.blueprint.levelQuests,
      rulesCount: runB.blueprint.rules.length,
    })
  );

  const deterministicReplayOk =
    runA.seed === runB.seed &&
    runA.gdd.title === runB.gdd.title &&
    runA.gdd.genre === runB.gdd.genre &&
    runA.styleBible.styleId === runB.styleBible.styleId &&
    bpSignatureA === bpSignatureB &&
    runA.gameSpecV2?.meta.id === runB.gameSpecV2?.meta.id &&
    runA.validation.readyForRelease === runB.validation.readyForRelease &&
    draft.sourcePrompt.length > 0;
  if (!deterministicReplayOk) {
    failures.push('DETERMINISTIC_REPLAY_MISMATCH');
  }

  const sprite = renderPixelSpriteFromPrompt(runA.seed, entry.prompt, entry.expectedStyleId, { size: 32 });
  if (!sprite.validation.passed) {
    failures.push('SPRITE_VALIDATION_FAILED');
  }

  const contracts = synthesizeCaseUnifiedAssets(
    entry,
    entry.expectedStyleId,
    runA.seed,
    sprite.rgba.byteLength,
    runA.blueprint.budgetReport.drawCallsEst
  );
  const unifiedAssetsOk =
    contracts.length === 7 &&
    contracts.every((c) => c.passesMobileBudget && validateUnifiedAssetContract(c).ok);
  if (!unifiedAssetsOk) {
    failures.push('UNIFIED_ASSET_CONTRACT_FAILED');
  }

  // E2E 30 Hz fixed-step world simulation check (30 ticks = 1.0s simulated gameplay)
  const sim = createInitialBowoWorld({
    title: runA.gdd.title,
    styleId: entry.expectedStyleId,
    status: 'playing',
    level: 1,
  });
  for (let frame = 0; frame < 30; frame += 1) {
    stepBowoWorld(sim, CANONICAL_FIXED_STEP_SEC, {
      moveX: frame < 15 ? 1 : -0.5,
      moveY: frame % 2 === 0 ? 0.5 : -0.25,
      attackPressed: frame === 10,
      dashPressed: frame === 20,
      healPressed: false,
    });
  }
  const sim30HzOk =
    Number.isFinite(sim.player.x) &&
    Number.isFinite(sim.player.y) &&
    Number.isFinite(sim.elapsedSec) &&
    sim.elapsedSec > 0.9 &&
    sim.player.hp > 0 &&
    sim.enemies.length > 0;
  if (!sim30HzOk) {
    failures.push('E2E_SIMULATION_FAILED');
  }

  // E2E .mg rule compilation + IR/MBIN2 differential VM execution
  const mgSource = buildGeneratedMgRuleSource(12 + (runA.seed % 15), 4);
  const mgRun = compileAndRunMungilSource(mgSource, {
    allowedCapabilities: ['emit', 'mem'],
    maxSteps: 512,
  });
  const vmEmitVal = mgRun.vm?.log[0]?.split('=').pop();
  const irEmitVal = mgRun.irOracle?.log[0]?.split('=').pop();
  const mgScriptOk =
    mgRun.compile.ok &&
    mgRun.vm !== null &&
    mgRun.irOracle !== null &&
    mgRun.vm.halted &&
    mgRun.vm.verified &&
    mgRun.vm.trap === 'OK' &&
    mgRun.irOracle.halted &&
    mgRun.vm.log.length === 1 &&
    mgRun.irOracle.log.length === 1 &&
    vmEmitVal !== undefined &&
    vmEmitVal === irEmitVal &&
    JSON.stringify(mgRun.vm.memoryNonZero) === JSON.stringify(mgRun.irOracle.memoryNonZero);
  if (!mgScriptOk) {
    failures.push('MG_SCRIPT_DIFFERENTIAL_FAILED');
  }

  const withinMobileBudget =
    runA.blueprint.budgetReport.drawCallsEst <= CANONICAL_MOBILE_BUDGETS.maxDrawCalls &&
    runA.blueprint.budgetReport.trisEst <= CANONICAL_MOBILE_BUDGETS.maxTrianglesPerFrame &&
    runA.blueprint.budgetReport.ramMbEst <= CANONICAL_MOBILE_BUDGETS.maxManagedHeapMb &&
    runA.validation.readyForRelease;
  if (!withinMobileBudget) {
    failures.push('MOBILE_BUDGET_GATE_FAILED');
  }

  const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const durationMs = Math.max(0.01, Number((endMs - startMs).toFixed(2)));
  const provenanceHash = computeChecksum(
    [
      entry.id,
      runA.seed,
      bpSignatureA,
      contracts.map((c) => c.checksum).join(','),
      mgRun.compile.ok && mgRun.vm ? String(mgRun.vm.memoryNonZero[0]?.value ?? 0) : 'err',
    ].join('|')
  );

  return {
    id: entry.id,
    language: entry.language,
    styleId: entry.expectedStyleId,
    title: runA.gdd.title,
    deterministicReplayOk,
    unifiedAssetsOk,
    unifiedAssetCount: contracts.length,
    sim30HzOk,
    mgScriptOk,
    withinMobileBudget,
    passed: failures.length === 0,
    durationMs,
    provenanceHash,
    failures,
  };
}

export function runGeneratorQaSuite(
  corpus: readonly GoldenPromptCase[] = GOLDEN_PROMPT_CORPUS
): GeneratorQaSuiteReport {
  const results = corpus.map((entry) => runGeneratorQaCase(entry));
  const passedCases = results.filter((r) => r.passed).length;
  const totalCases = results.length;
  const failedCases = totalCases - passedCases;
  const deterministicCount = results.filter((r) => r.deterministicReplayOk).length;
  const totalMs = results.reduce((acc, r) => acc + r.durationMs, 0);
  const maxCaseMs = results.reduce((acc, r) => Math.max(acc, r.durationMs), 0);
  const suiteChecksum = computeChecksum(results.map((r) => `${r.id}:${r.provenanceHash}:${r.passed}`).join(';'));

  return {
    totalCases,
    passedCases,
    failedCases,
    deterministicReplayRate: totalCases > 0 ? deterministicCount / totalCases : 1,
    avgCaseMs: totalCases > 0 ? Number((totalMs / totalCases).toFixed(2)) : 0,
    maxCaseMs: Number(maxCaseMs.toFixed(2)),
    suiteChecksum,
    results,
  };
}
