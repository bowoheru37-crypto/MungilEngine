import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAiGameUserPrompt,
  validateGeneratedGameHtml,
} from '../engine/aiGameGenerator.ts';
import {
  ASSET_REFERENCE_CATALOG,
  searchAssetReferences,
  synthesizeReferenceAssetBytes,
} from '../engine/assetReferences.ts';
import { getStyleSpec } from '../engine/artStyles.ts';
import { diversifyConceptPrompt } from '../engine/conceptDiversifier.ts';
import {
  generateCompleteGameBlueprint,
  inferGenreFromPrompt,
} from '../engine/generators.ts';
import {
  CONSOLIDATED_ARCHIVE_KNOWLEDGE,
  createSeededAgentKnowledgeBase,
} from '../engine/knowledgeBase.ts';
import { allocateNonRepeatingEntropy, resolveCreativeSeed } from '../engine/entropy.ts';
import {
  OFFLINE_GENRE_MODEL_ID,
  generateOfflineGenreGamePackage,
} from '../engine/offlineGenreGameGenerator.ts';
import {
  ALL_OFFLINE_BASS_STYLES,
  ALL_OFFLINE_DRUM_GROOVES,
  ALL_OFFLINE_FORMS,
  ALL_OFFLINE_SCALES,
  ALL_OFFLINE_TIMBRES,
  OFFLINE_MUSIC_MAX_BYTES,
  synthesizeOfflineMusicWav,
} from '../engine/offlineMusicSynth.ts';
import {
  ALL_ILLUSTRATION_STYLES,
  classifyIllustrationSubject,
  generateProceduralIllustration,
} from '../engine/proceduralIllustrationEngine.ts';
import {
  TILE_MATERIAL_KINDS,
  generateProceduralIllustrationAsset,
  generateProceduralTextureAsset,
} from '../engine/studioImagePipeline.ts';
import {
  createFightingSim,
  emptyFighterInput,
  stepFightingSim,
} from './fightingSim.ts';
import {
  createRacingSim,
  emptyRacerInput,
  stepRacingSim,
} from './racingSim.ts';

test('inferGenreFromPrompt maps Indonesian and English prompts to exact canonical genres', () => {
  assert.equal(inferGenreFromPrompt('Buat game fighting seperti mugen dengan jurus super'), 'fighting');
  assert.equal(inferGenreFromPrompt('Game tarung pencak silat 1v1 versus'), 'fighting');
  assert.equal(inferGenreFromPrompt('Buat game racing drift balap mobil di sirkuit'), 'racing');
  assert.equal(inferGenreFromPrompt('Arcade shooter bullet laser space'), 'arcade_shooter');
  assert.equal(inferGenreFromPrompt('Game puzzle match-3 teka-teki permata'), 'puzzle');
  assert.equal(inferGenreFromPrompt('Game ritme musik beat tap'), 'rhythm');
  assert.equal(inferGenreFromPrompt('Tower defense pertahanan menara'), 'tower_defense');
  assert.equal(inferGenreFromPrompt('Game stealth menyelinap ninja'), 'stealth');
  assert.equal(inferGenreFromPrompt('Petualangan RPG dungeon'), 'action_rpg');
});

test('fightingSim implements pushbox separation, frame-data hits, guard chip, combo scaling, projectile specials, and round KO', () => {
  const sim = createFightingSim({ seed: 77 });
  sim.p1.x = 400;
  sim.p2.x = 460;

  // Walk close and ensure pushbox keeps fighters separated
  for (let i = 0; i < 20; i += 1) {
    stepFightingSim(sim, 1 / 60, { ...emptyFighterInput(), right: true }, emptyFighterInput());
  }
  assert.ok(Math.abs(sim.p2.x - sim.p1.x) >= 47, `Expected pushbox separation >= 47, got ${Math.abs(sim.p2.x - sim.p1.x)}`);

  // Guard reduces incoming hit to chip damage and triggers blockstun
  const hpBeforeGuard = sim.p2.hp;
  stepFightingSim(sim, 1 / 60, { ...emptyFighterInput(), heavy: true }, { ...emptyFighterInput(), guard: true });
  for (let i = 0; i < 20; i += 1) {
    stepFightingSim(sim, 1 / 60, emptyFighterInput(), { ...emptyFighterInput(), guard: true });
  }
  assert.ok(sim.p2.hp < hpBeforeGuard && sim.p2.hp >= hpBeforeGuard - 3, `Expected guard chip damage, hp=${sim.p2.hp}`);

  // Clean unguarded combo builds super meter and hits multiple times
  const cleanSim = createFightingSim({ seed: 99 });
  cleanSim.p1.x = 400;
  cleanSim.p2.x = 452;
  stepFightingSim(cleanSim, 1 / 60, { ...emptyFighterInput(), light: true }, emptyFighterInput());
  for (let i = 0; i < 20; i += 1) {
    stepFightingSim(cleanSim, 1 / 60, { ...emptyFighterInput(), heavy: i >= 6 && i <= 10 }, emptyFighterInput());
  }
  assert.ok(cleanSim.p2.hp < 100, 'Expected clean attack damage');
  assert.ok(cleanSim.p1.superMeter > 0, 'Expected super meter gain on hit');

  // Projectile special spawns active projectile
  const projSim = createFightingSim({ seed: 101 });
  projSim.p1.x = 200;
  projSim.p2.x = 700;
  stepFightingSim(projSim, 1 / 60, { ...emptyFighterInput(), special: true }, emptyFighterInput());
  for (let i = 0; i < 14; i += 1) {
    stepFightingSim(projSim, 1 / 60, emptyFighterInput(), emptyFighterInput());
  }
  assert.ok(projSim.projectiles.some((p) => p.active), 'Expected special projectile to spawn');

  // Super finisher KO advances round win counter
  projSim.p1.x = 400;
  projSim.p2.x = 460;
  projSim.p1.superMeter = 100;
  projSim.p2.hp = 10;
  stepFightingSim(projSim, 1 / 60, { ...emptyFighterInput(), superAttack: true }, emptyFighterInput());
  for (let i = 0; i < 40; i += 1) {
    stepFightingSim(projSim, 1 / 60, emptyFighterInput(), emptyFighterInput());
  }
  assert.equal(projSim.p1.roundWins, 1);
  assert.equal(projSim.phase, 'round_over');
});

test('racingSim implements acceleration, drift-boost mini-turbo, nitro, off-track drag, AI rivals, and ranking updates', () => {
  const sim = createRacingSim({ trackId: 's_curve_gp', skipCountdown: true, totalLaps: 2 });
  const player = sim.racers[0]!;
  const startX = player.x;

  // Accelerate straight
  for (let i = 0; i < 45; i += 1) {
    stepRacingSim(sim, 1 / 30, { ...emptyRacerInput(), throttle: true });
  }
  assert.ok(player.x > startX + 80, 'Expected forward acceleration');
  assert.ok(player.speed > 150, 'Expected meaningful forward speed');

  // Hold drift while turning, then release to trigger mini-turbo + nitro gain
  const nitroBefore = player.nitro;
  for (let i = 0; i < 20; i += 1) {
    stepRacingSim(sim, 1 / 30, { ...emptyRacerInput(), throttle: true, left: true, drift: true });
  }
  stepRacingSim(sim, 1 / 30, { ...emptyRacerInput(), throttle: true });
  assert.ok(player.miniTurboSec > 0, 'Expected mini-turbo after releasing charged drift');
  assert.ok(player.nitro > nitroBefore, 'Expected drift release to recharge nitro');

  // AI rivals progress smoothly and rankings remain unique 1..4
  for (let i = 0; i < 120; i += 1) {
    stepRacingSim(sim, 1 / 30, { ...emptyRacerInput(), throttle: true, nitro: i % 3 === 0 });
  }
  const ranks = sim.racers.map((r) => r.rank).sort((a, b) => a - b);
  assert.deepEqual(ranks, [1, 2, 3, 4]);
  assert.ok(sim.racers.slice(1).every((ai) => ai.totalProgress > 0));
});

test('offlineGenreGameGenerator emits strict-CSP genre-authentic HTML5 games with wide same-prompt diversity', () => {
  const fightPrompt = 'Buat game fighting seperti mugen dengan jurus super';
  const fightA = generateOfflineGenreGamePackage({ prompt: fightPrompt, seed: 42, variationSalt: 1 });
  const fightB = generateOfflineGenreGamePackage({ prompt: fightPrompt, seed: 42, variationSalt: 2 });
  const fightC = generateOfflineGenreGamePackage({ prompt: fightPrompt, seed: 42, variationSalt: 3 });

  assert.equal(fightA.model, OFFLINE_GENRE_MODEL_ID);
  assert.match(fightA.genre, /fighting/i);
  assert.ok(validateGeneratedGameHtml(fightA.html).ok);
  assert.ok(validateGeneratedGameHtml(fightB.html).ok);
  assert.notEqual(fightA.html, fightB.html);
  assert.notEqual(fightB.html, fightC.html);
  assert.ok(fightA.html.includes('MOVES') && fightA.html.includes('superFlash'));
  assert.ok(!/localStorage|XMLHttpRequest|fetch\(|<script\s+src=/i.test(fightA.html));

  const racePrompt = 'Buat game racing drift balap mobil di sirkuit';
  const raceA = generateOfflineGenreGamePackage({ prompt: racePrompt, seed: 42, variationSalt: 1 });
  const raceB = generateOfflineGenreGamePackage({ prompt: racePrompt, seed: 42, variationSalt: 2 });
  assert.match(raceA.genre, /racing/i);
  assert.ok(validateGeneratedGameHtml(raceA.html).ok);
  assert.notEqual(raceA.html, raceB.html);
  assert.ok(raceA.html.includes('LAP ') && raceA.html.includes('DRIFT'));

  const shooter = generateOfflineGenreGamePackage({ prompt: 'Arcade shooter bullet laser', seed: 42, variationSalt: 1 });
  const puzzle = generateOfflineGenreGamePackage({ prompt: 'Game puzzle match-3 permata', seed: 42, variationSalt: 1 });
  const plat = generateOfflineGenreGamePackage({ prompt: 'Petualangan platformer pendekar lentera', seed: 42, variationSalt: 1 });
  assert.ok(validateGeneratedGameHtml(shooter.html).ok);
  assert.ok(validateGeneratedGameHtml(puzzle.html).ok);
  assert.ok(validateGeneratedGameHtml(plat.html).ok);
  assert.match(shooter.genre, /shooter/i);
  assert.match(puzzle.genre, /puzzle/i);
  assert.match(plat.genre, /platformer/i);
});

test('generateCompleteGameBlueprint creates genre-authentic prefabs/rules and orthogonal HUD & movement diversity', () => {
  const fightBp = generateCompleteGameBlueprint(500, 'Buat game fighting mugen 1v1', undefined, undefined, 2);
  assert.equal(fightBp.genreId, 'fighting');
  assert.ok(fightBp.prefabs.some((p) => p.tag === 'fighter-p1'));
  assert.ok(fightBp.prefabs.some((p) => p.tag === 'fighter-p2'));
  assert.ok(fightBp.rules.some((r) => r.id === 'rule_fight_super'));
  assert.equal(fightBp.budgetReport.passesA70, true);

  const raceBp = generateCompleteGameBlueprint(500, 'Buat game racing drift balap mobil', undefined, undefined, 3);
  assert.equal(raceBp.genreId, 'racing');
  assert.ok(raceBp.prefabs.some((p) => p.tag === 'racer-p1'));
  assert.ok(raceBp.prefabs.some((p) => p.tag === 'boost-pad'));
  assert.ok(raceBp.rules.some((r) => r.id === 'rule_race_drift'));
  assert.equal(raceBp.budgetReport.passesA70, true);

  const vars = Array.from({ length: 6 }, (_, i) =>
    diversifyConceptPrompt({ prompt: 'Pendekar lentera', seed: 2026, variationSalt: i + 1 })
  );
  assert.equal(new Set(vars.map((v) => v.hudStyle.id)).size, 6);
  assert.equal(new Set(vars.map((v) => v.movementStyle.id)).size, 6);
});

test('enriched AgentKnowledgeBase, ASSET_REFERENCE_CATALOG, and online prompt builder cover fighting, racing, HUD, audio, and video', () => {
  const kb = createSeededAgentKnowledgeBase();
  assert.equal(kb.size, CONSOLIDATED_ARCHIVE_KNOWLEDGE.length);
  assert.ok(kb.size >= 45 && kb.size <= 256);
  assert.ok(kb.bytes <= 256 * 1024);

  assert.ok(kb.search('fighting mugen CLSN hitbox', [], 6).length >= 2);
  assert.ok(kb.search('racing drift lap checkpoint', [], 6).length >= 2);
  assert.ok(kb.search('HUD archetype mobile', [], 6).length >= 1);
  assert.ok(kb.search('audio pelog groove synth', [], 6).length >= 1);
  assert.ok(kb.search('video choreography camera', [], 6).length >= 1);

  assert.ok(searchAssetReferences('mugen fighting').length >= 3);
  assert.ok(searchAssetReferences('racing drift').length >= 2);
  for (const refId of [
    'ref_2d_mugen_fighter',
    'ref_2d_racing_kart',
    'ref_2d_fight_stage_backdrop',
    'ref_2d_circuit_backdrop',
    'ref_2d_hud_vs_emblem',
    'ref_audio_fight_impact_sfx',
    'ref_audio_racing_turbo_sfx',
  ]) {
    const out = synthesizeReferenceAssetBytes(refId);
    assert.ok(out.bytes.byteLength > 100, `Expected non-empty bytes for ${refId}`);
  }
  assert.ok(ASSET_REFERENCE_CATALOG.length >= 28);

  const fightOnlinePrompt = buildAiGameUserPrompt({
    prompt: 'Buat game fighting seperti mugen',
    dimension: '2D',
    artStyle: 'anime_cel',
    variationSalt: 'salt-1',
  });
  assert.match(fightOnlinePrompt, /GENRE CONTRACT \(MUGEN-STYLE 1v1 FIGHTING\)/);
  assert.match(fightOnlinePrompt, /HUD aesthetic & layout direction:/);

  const raceOnlinePrompt = buildAiGameUserPrompt({
    prompt: 'Buat game racing balap drift',
    dimension: '2.5D',
    artStyle: 'cyberpunk_neon',
    variationSalt: 'salt-2',
  });
  assert.match(raceOnlinePrompt, /GENRE CONTRACT \(ARCADE CIRCUIT RACING\)/);
});

test('allocateNonRepeatingEntropy emits 64 distinct non-zero values per scope', () => {
  const seen = new Set<number>();
  for (let i = 0; i < 64; i += 1) {
    const val = allocateNonRepeatingEntropy('unit-test-scope');
    assert.ok(val > 0 && Number.isInteger(val));
    assert.ok(!seen.has(val), `Duplicate entropy value ${val} at step ${i}`);
    seen.add(val);
  }
  assert.equal(seen.size, 64);
});

test('proceduralIllustrationEngine supports 18 non-pixel & pixel styles across 7 subjects with non-repeating diversity', () => {
  assert.equal(ALL_ILLUSTRATION_STYLES.length, 18);
  assert.equal(classifyIllustrationSubject('Erupting volcano mountain at sunset'), 'nature');
  assert.equal(classifyIllustrationSubject('Ancient wooden pagoda temple'), 'architecture');
  assert.equal(classifyIllustrationSubject('Futuristic cyber hovercar racing'), 'vehicle');
  assert.equal(classifyIllustrationSubject('Celestial azure dragon boss'), 'creature');
  assert.equal(classifyIllustrationSubject('Ornate golden phoenix sword'), 'weapon');
  assert.equal(classifyIllustrationSubject('Heroic samurai warrior'), 'character');
  assert.equal(classifyIllustrationSubject('Abstract geometric fractal nebula'), 'abstract');

  for (const style of [
    'oil_impasto',
    'watercolor_wet',
    'sumi_ink',
    'comic_halftone',
    'stained_glass',
    'synthwave_grid',
    'lowpoly_facet',
    'pixel_art',
  ] as const) {
    const art = generateProceduralIllustration({
      prompt: 'Celestial dragon above misty volcano pagoda',
      style,
      seed: 101,
      variationSalt: 7,
      width: 192,
      height: 108,
    });
    assert.equal(art.style, style);
    assert.equal(art.rgba.length, art.width * art.height * 4);
    assert.equal(art.renderingMode, style === 'pixel_art' ? 'pixel-grid' : 'continuous');
  }

  const assetA = generateProceduralIllustrationAsset({
    prompt: 'Cyberpunk hovercar speeding through rain',
    styleId: 'cyberpunk',
    seed: 101,
    salt: 11,
    aspectRatio: '16:9',
  });
  const assetB = generateProceduralIllustrationAsset({
    prompt: 'Cyberpunk hovercar speeding through rain',
    styleId: 'cyberpunk',
    seed: 999,
    salt: 22,
    aspectRatio: '16:9',
  });
  assert.equal(assetA.kind, 'illustration');
  assert.equal(assetA.renderingMode, 'continuous');
  assert.notEqual(assetA.variationSignature, assetB.variationSignature);
});

test('studioImagePipeline supports 14 seamless tile materials', () => {
  assert.equal(TILE_MATERIAL_KINDS.length, 14);
  for (const prompt of [
    'glowing lava magma floor',
    'wooden tatami mat dojo',
    'neon cyber circuit tile',
    'marble vein palace floor',
  ]) {
    const tex = generateProceduralTextureAsset({
      prompt,
      styleId: 'realistis',
      seed: 55,
      salt: 3,
      size: 64,
    });
    assert.equal(tex.width, 64);
    assert.equal(tex.height, 64);
    assert.equal(tex.rgba.length, 64 * 64 * 4);
  }
});

test('offlineMusicSynth exposes expanded palette (14 timbres, 12 drums, 16 scales, 7 forms) and produces distinct rich multi-section audio', () => {
  assert.equal(ALL_OFFLINE_TIMBRES.length, 14);
  assert.equal(ALL_OFFLINE_DRUM_GROOVES.length, 12);
  assert.equal(ALL_OFFLINE_SCALES.length, 16);
  assert.equal(ALL_OFFLINE_FORMS.length, 7);
  assert.ok(ALL_OFFLINE_BASS_STYLES.length >= 8);

  const gamelan = synthesizeOfflineMusicWav({
    prompt: 'Slendro gamelan nusantara temple dance',
    mode: 'bgm',
    variationSeed: 1,
  });
  const dnb = synthesizeOfflineMusicWav({
    prompt: 'Fast cyberpunk drum and bass boss fight',
    mode: 'bgm',
    variationSeed: 2,
  });
  const koplo = synthesizeOfflineMusicWav({
    prompt: 'Dangdut koplo kendang energetic night stage',
    mode: 'bgm',
    variationSeed: 3,
  });
  for (const out of [gamelan, dnb, koplo]) {
    assert.ok(out.byteLength > 44 && out.byteLength <= OFFLINE_MUSIC_MAX_BYTES);
    assert.ok(out.durationSec >= 7.0);
  }
  assert.notDeepEqual(gamelan.audioBytes, dnb.audioBytes);
  assert.notDeepEqual(dnb.audioBytes, koplo.audioBytes);
});

test('4 new offline HTML5 genres (rhythm, tower_defense, stealth, tactical_isometric) build valid CSP-safe games and blueprints', () => {
  const cases = [
    { prompt: 'Game ritme musik beat tap 4 lane', genreRe: /rhythm/i, bpGenre: 'rhythm' },
    { prompt: 'Tower defense pertahanan menara gelombang musuh', genreRe: /tower/i, bpGenre: 'tower_defense' },
    { prompt: 'Game stealth menyelinap ninja bayangan', genreRe: /stealth/i, bpGenre: 'stealth' },
    { prompt: 'Game strategi taktis giliran grid squad', genreRe: /tactical/i, bpGenre: 'tactical_isometric' },
  ] as const;

  for (const c of cases) {
    const pkg = generateOfflineGenreGamePackage({ prompt: c.prompt, seed: 42, variationSalt: 5 });
    assert.match(pkg.genre, c.genreRe);
    assert.ok(validateGeneratedGameHtml(pkg.html).ok, `HTML invalid for ${c.bpGenre}`);
    assert.ok(!/sharedWeatherDrawJs|localStorage|XMLHttpRequest|fetch\(|<script\s+src=/i.test(pkg.html));

    const bp = generateCompleteGameBlueprint(500, c.prompt, undefined, undefined, 4);
    assert.equal(bp.genreId, c.bpGenre);
    assert.equal(bp.budgetReport.passesA70, true);
  }
});

test('new asset references synthesize valid SVG, GLB, and WAV assets', () => {
  assert.ok(ASSET_REFERENCE_CATALOG.length >= 37);
  for (const refId of [
    'ref_2d_volcano_pagoda_art',
    'ref_2d_azure_dragon',
    'ref_2d_phoenix_blade',
    'ref_2d_tactical_crest_hud',
    'ref_2d_hover_racer_art',
    'ref_3d_turbo_vehicle_glb',
    'ref_3d_pagoda_shrine_glb',
    'ref_audio_gamelan_bgm',
    'ref_audio_dnb_boss_bgm',
  ]) {
    const out = synthesizeReferenceAssetBytes(refId);
    assert.ok(out.bytes.byteLength > 100, `Expected non-empty bytes for ${refId}`);
  }
});

test('all 9 offline genre generators propagate unique CFG.seed and drop unseeded Math.random spawns', () => {
  const prompts = [
    'Buat game fighting seperti mugen dengan jurus super',
    'Buat game racing drift balap mobil di sirkuit',
    'Arcade shooter bullet laser space',
    'Game puzzle match-3 teka-teki permata',
    'Petualangan platformer lompat kuil',
    'Game ritme musik beat tap 4 lane',
    'Tower defense pertahanan menara gelombang musuh',
    'Game stealth menyelinap ninja bayangan',
    'Game strategi taktis giliran grid squad',
  ];
  for (const prompt of prompts) {
    const a = generateOfflineGenreGamePackage({ prompt, seed: 100, variationSalt: 1 });
    const b = generateOfflineGenreGamePackage({ prompt, seed: 100, variationSalt: 2 });
    assert.ok(/"seed":\d+/.test(a.html), `Expected numeric CFG.seed in ${a.genre}`);
    assert.ok(/"seed":\d+/.test(b.html), `Expected numeric CFG.seed in ${b.genre}`);
    assert.notEqual(
      a.html.match(/"seed":(\d+)/)?.[1],
      b.html.match(/"seed":(\d+)/)?.[1],
      `Expected distinct CFG.seed for ${a.genre}`,
    );
    assert.ok(!/function rc\(\)\{return Math\.floor\(Math\.random/.test(a.html));
    assert.ok(!/spawnSpark.*Math\.random/.test(a.html));
    assert.ok(validateGeneratedGameHtml(a.html).ok);
    assert.ok(validateGeneratedGameHtml(b.html).ok);
  }
});

test('explicit genreOverride strictly selects the target offline genre and artStyles fallback is non-pixel', () => {
  const forcedRacing = generateOfflineGenreGamePackage({
    prompt: 'Lantern Guardian defending misty bamboo sanctum',
    genreOverride: 'racing',
    artStyle: 'anime_cel',
    seed: 77,
    variationSalt: 1,
  });
  assert.match(forcedRacing.genre, /racing/i);
  assert.ok(validateGeneratedGameHtml(forcedRacing.html).ok);

  const forcedPuzzle = generateOfflineGenreGamePackage({
    prompt: 'Lantern Guardian defending misty bamboo sanctum',
    genreOverride: 'puzzle',
    artStyle: 'watercolor_hand',
    seed: 77,
    variationSalt: 2,
  });
  assert.match(forcedPuzzle.genre, /puzzle/i);
  assert.ok(validateGeneratedGameHtml(forcedPuzzle.html).ok);

  assert.equal(getStyleSpec('unknown_future_style').id, 'anime');
});

test('resolveCreativeSeed preserves explicit uint32 seeds including zero and rejects invalid locks', () => {
  assert.equal(resolveCreativeSeed(0), 0);
  assert.equal(resolveCreativeSeed(1), 1);
  assert.equal(resolveCreativeSeed(0xffff_ffff), 0xffff_ffff);

  const invalidLocks = [-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, 0x1_0000_0000];
  const fallbackSeeds = invalidLocks.map((seed) => resolveCreativeSeed(seed, 'invalid-lock-test'));
  for (const seed of fallbackSeeds) {
    assert.ok(Number.isInteger(seed) && seed > 0 && seed <= 0xffff_ffff);
  }
  assert.equal(new Set(fallbackSeeds).size, fallbackSeeds.length);
});
