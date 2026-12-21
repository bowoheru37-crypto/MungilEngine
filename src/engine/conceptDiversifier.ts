/**
 * Mungil Engine — Constraint-Bounded Creative Concept Diversifier
 *
 * Transforms any Game / Character Concept Prompt into a rich, unique creative synthesis
 * grounded in MDA (Mechanics-Dynamics-Aesthetics), Schell's Design Lenses, Munsell/Itten
 * harmonic color triads, and Loomis silhouette variation — while strictly locking explicit
 * user prompt boundaries (dimensions, explicit art style, explicit colors, sacred gear,
 * offline/mobile rules) and guaranteeing bit-exact determinism when `variationSalt === 0`.
 */

import { computeChecksum } from './bytecode.ts';
import {
  analyzeConceptPrompt,
  isPromptClauseNegatedAt,
  type ConceptAnalysis,
} from './conceptIntelligence.ts';
import { truncateCodePoints } from './runtime/core.ts';
import type { BehavioralStyle, GenerationContext, SkillMovement } from './types.ts';

export type MantleCutKind =
  | 'split_tail'
  | 'asymmetric_shoulder'
  | 'high_collar_scarf'
  | 'layered_cape'
  | 'sash_ribbon'
  | 'plated_coat';

export type CatalystFormKind =
  | 'swing_lantern'
  | 'twin_orb_satellite'
  | 'spear_halberd'
  | 'crescent_blade'
  | 'scroll_staff'
  | 'hex_buckler';

export type HeadAccentKind =
  | 'twin_ribbon_clasp'
  | 'brass_hairpin'
  | 'crescent_circlet'
  | 'shadow_hood'
  | 'ember_crest'
  | 'feather_plume';

export type CreativeAffinity = 'combat' | 'tactical' | 'cozy' | 'surreal' | 'any';

export interface SilhouetteCraftSpec {
  mantleCut: MantleCutKind;
  catalystForm: CatalystFormKind;
  headAccent: HeadAccentKind;
  label: string;
}

export interface HarmonicTriad {
  id: string;
  label: string;
  trimRgb: [number, number, number, number];
  glowRgb: [number, number, number, number];
  accentHex: string;
  glowHex: string;
}

export interface CreativeAngleLens {
  id: string;
  titlePrefix: string;
  lensName: string;
  archetypeNote: string;
  affinity: CreativeAffinity;
  suggestedSkill?: SkillMovement;
  suggestedBehavior?: BehavioralStyle;
}

export interface MechanicTwistSpec {
  id: string;
  name: string;
  riskRewardDynamic: string;
  eventTrigger: string;
  eventCondition: string;
  eventAction: string;
  bossCounterRule: string;
  affinity: CreativeAffinity;
}

export interface EnvironmentTwistSpec {
  id: string;
  biomeName: string;
  lightingCue: string;
  worldLaw: string;
  surfaceTag: string;
  affinity: CreativeAffinity;
}

export interface CompanionChemistrySpec {
  id: string;
  companionTitle: string;
  tacticalRole: string;
  enemyFoilTitle: string;
  bossTitle: string;
  bossWeakness: string;
}

export interface ExtractedPromptBoundaries {
  lockedDimensions: string[];
  lockedStyleIds: string[];
  lockedGenres: string[];
  lockedColorName: string | null;
  lockedColorRgb: [number, number, number, number] | null;
  lockedGearAndRoles: string[];
  sacredPhrases: string[];
  offlineLocked: boolean;
  targetFpsLocked: number | null;
  summaryBadges: string[];
}

export interface ConceptDiversificationPackage {
  variantSignature: string;
  variationSalt: number;
  effectiveSeed: number;
  variantTitle: string;
  creativeAngle: string;
  creativeLens: CreativeAngleLens;
  mechanicTwist: MechanicTwistSpec;
  silhouette: SilhouetteCraftSpec;
  harmonicTriad: HarmonicTriad;
  environmentTwist: EnvironmentTwistSpec;
  companionChemistry: CompanionChemistrySpec;
  boundaries: ExtractedPromptBoundaries;
  chapterQuests: [string, string, string];
  enrichedPrompt: string;
  suggestedPromptTwists: string[];
}

const CREATIVE_LENSES: readonly CreativeAngleLens[] = [
  {
    id: 'reliquary_duelist',
    titlePrefix: 'Reliquary',
    lensName: 'Reliquary Kinetic Duelist',
    archetypeNote: 'Crisp close-quarters spacing where light relics swing with momentum.',
    affinity: 'combat',
    suggestedSkill: 'dash_slash',
    suggestedBehavior: 'heroic_guardian',
  },
  {
    id: 'monsoon_cartographer',
    titlePrefix: 'Monsoon',
    lensName: 'Folklore Shadow-Cartographer',
    archetypeNote: 'Every revealed landmark inks new safe shortcuts across stormy rooftops.',
    affinity: 'tactical',
    suggestedSkill: 'aerial_leap',
    suggestedBehavior: 'agile_trickster',
  },
  {
    id: 'clockwork_tide',
    titlePrefix: 'Clockwork',
    lensName: 'Clockwork Tide-Breaker',
    archetypeNote: 'Timed mechanisms shift hazards on musical four-beat intervals.',
    affinity: 'tactical',
    suggestedSkill: 'stealth_roll',
    suggestedBehavior: 'tactical_support',
  },
  {
    id: 'botanical_canopy',
    titlePrefix: 'Canopy',
    lensName: 'Bioluminescent Canopy Keeper',
    archetypeNote: 'Flora blooms reactively around light trails to cushion landings and reveal secrets.',
    affinity: 'cozy',
    suggestedSkill: 'arcane_cast',
    suggestedBehavior: 'mystic_sage',
  },
  {
    id: 'mirror_medium',
    titlePrefix: 'Mirror',
    lensName: 'Sanctum Mirror-Medium',
    archetypeNote: 'Reflections echo delayed strikes and expose hidden enemy weak angles.',
    affinity: 'surreal',
    suggestedSkill: 'arcane_cast',
    suggestedBehavior: 'agile_trickster',
  },
  {
    id: 'embersmith_bell',
    titlePrefix: 'Ember-Bell',
    lensName: 'Nocturnal Embersmith Warden',
    archetypeNote: 'Heavy resonance chimes shatter armor shells when timed against enemy sparks.',
    affinity: 'combat',
    suggestedSkill: 'heavy_slam',
    suggestedBehavior: 'stoic_tank',
  },
  {
    id: 'paper_scroll',
    titlePrefix: 'Scrollwork',
    lensName: 'Paper-Folded Sanctuary Tactician',
    archetypeNote: 'Origami wards and ink sigils fold terrain elevation on demand.',
    affinity: 'cozy',
    suggestedSkill: 'ranged_volley',
    suggestedBehavior: 'tactical_support',
  },
  {
    id: 'storm_spire',
    titlePrefix: 'Tempest',
    lensName: 'Storm-Spire Wind Dancer',
    archetypeNote: 'Updraft ribbons link aerial dashes with pinpoint counter-strikes.',
    affinity: 'combat',
    suggestedSkill: 'aerial_leap',
    suggestedBehavior: 'feral_hunter',
  },
  {
    id: 'astral_beacon',
    titlePrefix: 'Astral',
    lensName: 'Astral Tide Beacon-Bearer',
    archetypeNote: 'Starlight alignments turn defensive wards into ranged piercing arcs.',
    affinity: 'surreal',
    suggestedSkill: 'ranged_volley',
    suggestedBehavior: 'mystic_sage',
  },
  {
    id: 'obsidian_courtyard',
    titlePrefix: 'Courtyard',
    lensName: 'Volcanic Forge Pilgrim',
    archetypeNote: 'Cooling basalt veins harden into temporary bridges wherever embers strike.',
    affinity: 'combat',
    suggestedSkill: 'dash_slash',
    suggestedBehavior: 'heroic_guardian',
  },
];

const MECHANIC_TWISTS: readonly MechanicTwistSpec[] = [
  {
    id: 'wick_overcharge',
    name: 'Wick-Tension Overcharge',
    riskRewardDynamic: 'Parrying mid-telegraph supercharges lantern radius and doubles stagger.',
    eventTrigger: 'OnPlayerDashNearEnemy',
    eventCondition: 'enemy.telegraph > 0 && lanternEnergy >= 15',
    eventAction: 'TriggerHitstop(65ms) & OverchargeLanternAura(+40% Radius, +2x Stagger)',
    bossCounterRule: 'Overcharged flare exposes Sentinel core armor for 2.5s.',
    affinity: 'combat',
  },
  {
    id: 'tether_snap',
    name: 'Tethered Anchor Snap-Dash',
    riskRewardDynamic: 'Dropping a light anchor lets the next dash snap cleanly back through foes.',
    eventTrigger: 'OnPlayerDashConfirm',
    eventCondition: 'anchor.active == true',
    eventAction: 'SnapToLightAnchor & SliceInterceptedTargets(+35 Score)',
    bossCounterRule: 'Bisecting the Sentinel beam tether interrupts its sweeping charge.',
    affinity: 'combat',
  },
  {
    id: 'echo_cadence',
    name: 'Echo-Cadence Dual Guard',
    riskRewardDynamic: 'Alternating blade strike and lantern pulse within 450ms emits a shock ring.',
    eventTrigger: 'OnComboChainStep',
    eventCondition: 'comboDeltaMs <= 450 && comboWindow == alternating',
    eventAction: 'EmitResonantShockRing(Radius 96px) & RestoreStamina(+14)',
    bossCounterRule: 'Resonant waves deflect incoming orb barrages back at casters.',
    affinity: 'tactical',
  },
  {
    id: 'shadow_siphon',
    name: 'Umbral-to-Dawn Siphon',
    riskRewardDynamic: 'Stepping through unlit shadow builds crit charge; stepping into dawn converts to heal.',
    eventTrigger: 'OnLightingZoneTransition',
    eventCondition: 'siphonStacks > 0',
    eventAction: 'ConvertShadowChargeToBurstHealOrCrit(+12 HP / +25% Crit)',
    bossCounterRule: 'Luring foes out of shadow pools strips their evasion cloak.',
    affinity: 'surreal',
  },
  {
    id: 'posture_prism',
    name: 'Posture-Shatter Magnet',
    riskRewardDynamic: 'Breaking enemy stance during windup freezes floor hazards and draws nearby shards.',
    eventTrigger: 'OnEnemyPostureBreak',
    eventCondition: 'enemy.staggered == true',
    eventAction: 'FreezeFloorHazards(1200ms) & MagnetizeLightShards(Radius 260px)',
    bossCounterRule: 'Stagger window opens clean burst phase without chip damage.',
    affinity: 'combat',
  },
  {
    id: 'sigil_relay',
    name: 'Twin-Ward Sigil Relay',
    riskRewardDynamic: 'Placing two beacon motes draws a rebounding spark arc between patrol lanes.',
    eventTrigger: 'OnCompanionBeaconTick',
    eventCondition: 'activeBeacons >= 2',
    eventAction: 'BridgeArcBetweenBeacons(15Hz) & SlowPursuers(35%)',
    bossCounterRule: 'Crossing the relay beam breaks the boss dash momentum.',
    affinity: 'tactical',
  },
  {
    id: 'bloom_sanctuary',
    name: 'Luminous Sanctuary Bloom',
    riskRewardDynamic: 'Clearing tension restores nearby flora tiles that soothe stamina drain.',
    eventTrigger: 'OnZonePacified',
    eventCondition: 'hostilesInCell == 0',
    eventAction: 'BloomSanctuaryPatch & RegeneratePartyMorale(+6/s)',
    bossCounterRule: 'Restored sanctuary pedestals weaken corruption mist each wave.',
    affinity: 'cozy',
  },
  {
    id: 'mirror_inversion',
    name: 'Rule-Inversion Lens',
    riskRewardDynamic: 'Reversing lantern polarity turns enemy danger zones into temporary springboards.',
    eventTrigger: 'OnPolarityToggle',
    eventCondition: 'hazardTile.underPlayer == true',
    eventAction: 'InvertHazardToSpeedBoost(+30% Move, +1 Jump Charge)',
    bossCounterRule: 'Flipping polarity mid-slam turns boss shockwaves into counter lifts.',
    affinity: 'surreal',
  },
];

const MANTLE_CUTS: ReadonlyArray<{ kind: MantleCutKind; label: string }> = [
  { kind: 'split_tail', label: 'Split-Tail Duelist Mantle' },
  { kind: 'asymmetric_shoulder', label: 'Asymmetric Guard Pauldron Mantle' },
  { kind: 'high_collar_scarf', label: 'High-Collar Wind-Swept Cloak' },
  { kind: 'layered_cape', label: 'Tiered Layered Traveler Cape' },
  { kind: 'sash_ribbon', label: 'Embroidered Sash & Twin-Trim Robe' },
  { kind: 'plated_coat', label: 'Reinforced Half-Plate Duster' },
];

const CATALYST_FORMS: ReadonlyArray<{ kind: CatalystFormKind; label: string }> = [
  { kind: 'swing_lantern', label: 'Chain-Censer Ember Lantern + Blade' },
  { kind: 'twin_orb_satellite', label: 'Twin Floating Wisp Lanterns' },
  { kind: 'spear_halberd', label: 'Gilded Lantern-Tipped Halberd' },
  { kind: 'crescent_blade', label: 'Crescent Saber & Hip Beacon' },
  { kind: 'scroll_staff', label: 'Runic Talisman Staff & Hanging Lamp' },
  { kind: 'hex_buckler', label: 'Faceted Prism Buckler & Shortblade' },
];

const HEAD_ACCENTS: ReadonlyArray<{ kind: HeadAccentKind; label: string }> = [
  { kind: 'twin_ribbon_clasp', label: 'Twin Clasped Ribbons' },
  { kind: 'brass_hairpin', label: 'Sun-Brass Ornamental Hairpin' },
  { kind: 'crescent_circlet', label: 'Crescent Sanctuary Circlet' },
  { kind: 'shadow_hood', label: 'Open-Front Scout Half-Hood' },
  { kind: 'ember_crest', label: 'Ember Crest Pin' },
  { kind: 'feather_plume', label: 'Wind-Warden Tail Plume' },
];

const HARMONIC_TRIADS: readonly HarmonicTriad[] = [
  {
    id: 'amber_obsidian',
    label: 'Warm Tarnished Brass & Deep Obsidian Rim',
    trimRgb: [251, 191, 36, 255],
    glowRgb: [253, 224, 71, 255],
    accentHex: '#fbbf24',
    glowHex: '#fde047',
  },
  {
    id: 'jade_ivory',
    label: 'Celadon Jade & Sun-Bleached Ivory',
    trimRgb: [241, 245, 249, 255],
    glowRgb: [52, 211, 153, 255],
    accentHex: '#f1f5f9',
    glowHex: '#34d399',
  },
  {
    id: 'cyan_copper',
    label: 'Glacial Cyan & Hammered Copper',
    trimRgb: [234, 154, 92, 255],
    glowRgb: [34, 211, 238, 255],
    accentHex: '#ea9a5c',
    glowHex: '#22d3ee',
  },
  {
    id: 'violet_gold',
    label: 'Dusk Indigo & Dawn Amber',
    trimRgb: [196, 181, 253, 255],
    glowRgb: [245, 158, 11, 255],
    accentHex: '#c4b5fd',
    glowHex: '#f59e0b',
  },
  {
    id: 'coral_slate',
    label: 'Persimmon Coral & Cool Slate-Silver',
    trimRgb: [203, 213, 225, 255],
    glowRgb: [251, 113, 133, 255],
    accentHex: '#cbd5e1',
    glowHex: '#fb7185',
  },
  {
    id: 'teal_parchment',
    label: 'Veridian Teal & Ink-Wash Parchment',
    trimRgb: [253, 230, 138, 255],
    glowRgb: [45, 212, 191, 255],
    accentHex: '#fde68a',
    glowHex: '#2dd4bf',
  },
];

const ENVIRONMENT_TWISTS: readonly EnvironmentTwistSpec[] = [
  {
    id: 'monsoon_pagoda',
    biomeName: 'Rain-Slicked Pagoda Eaves',
    lightingCue: 'Warm paper-lantern pools cutting through slate monsoon mist',
    worldLaw: 'Wet tile roofs extend slide dashes while lantern heat dries grip.',
    surfaceTag: 'slick-eaves',
    affinity: 'combat',
  },
  {
    id: 'sunken_aqueduct',
    biomeName: 'Sunken Brass Aqueducts',
    lightingCue: 'Caustic turquoise water reflections beneath mossy arches',
    worldLaw: 'Floodgate switches redirect shallow channels to slow heavy golems.',
    surfaceTag: 'shallow-tide',
    affinity: 'tactical',
  },
  {
    id: 'petrichor_bamboo',
    biomeName: 'Petrichor Bamboo Terraces',
    lightingCue: 'Filtered jade canopy shafts with drifting golden spores',
    worldLaw: 'Swaying bamboo stalks recoil from heavy strikes to launch allies.',
    surfaceTag: 'spring-canopy',
    affinity: 'cozy',
  },
  {
    id: 'tidal_mirror',
    biomeName: 'Tidal Mirror Salt Flats',
    lightingCue: 'Horizon-blended sky reflections streaked with twilight gold',
    worldLaw: 'Surface echoes project distant enemy telegraphs 0.4s early.',
    surfaceTag: 'mirror-flat',
    affinity: 'surreal',
  },
  {
    id: 'ember_kiln',
    biomeName: 'Terracotta Kiln Courtyard',
    lightingCue: 'Deep ember underglow along carved basalt steps',
    worldLaw: 'Kiln vents pulse on steady cadence, igniting tossed lantern sparks.',
    surfaceTag: 'thermal-stone',
    affinity: 'combat',
  },
  {
    id: 'lantern_bazaar',
    biomeName: 'Cliffside Night Market',
    lightingCue: 'String-lit amber awning shadows and Indigo alley corners',
    worldLaw: 'Elevated merchant awnings provide high-ground ambush lanes.',
    surfaceTag: 'market-awning',
    affinity: 'tactical',
  },
  {
    id: 'lotus_courtyard',
    biomeName: 'Dew-Lit Lotus Conservatory',
    lightingCue: 'Soft pastel dawn rim lighting across carved stone basins',
    worldLaw: 'Opening lotus buds cleanses corruption haze on rhythmic step.',
    surfaceTag: 'lily-basin',
    affinity: 'cozy',
  },
  {
    id: 'glass_clocktower',
    biomeName: 'Suspended Prism Clockwork Hall',
    lightingCue: 'Refracted spectral beams across dark bronze filigree gears',
    worldLaw: 'Rotating gear rings shift bridge connections every phase.',
    surfaceTag: 'kinetic-gear',
    affinity: 'surreal',
  },
];

const COMPANION_CHEMISTRIES: readonly CompanionChemistrySpec[] = [
  {
    id: 'wisp_scout',
    companionTitle: 'Qolbu Wisp-Cartographer',
    tacticalRole: 'Orbits wide to illuminate hidden ambushers and ping shard clusters.',
    enemyFoilTitle: 'Obsidian Halberd Stalker',
    bossTitle: 'Warden of the Unlit Gate',
    bossWeakness: 'Vulnerable for 2.2s after parrying its lunge telegraph.',
  },
  {
    id: 'brass_automaton',
    companionTitle: 'Chime-Bell Pocket Automaton',
    tacticalRole: 'Drops temporary decoy resonance bells that split mob aggro.',
    enemyFoilTitle: 'Aegis Clay Sentinel',
    bossTitle: 'Bell-Forged Bellower',
    bossWeakness: 'Distant decoy chimes interrupt its shockwave armor cycle.',
  },
  {
    id: 'fox_emissary',
    companionTitle: 'Nine-Spark Paper Fox',
    tacticalRole: 'Dashes between stunned enemies to link chain-stun arcs.',
    enemyFoilTitle: 'Ink-Veil Mimic',
    bossTitle: 'Hollow Scroll Sovereign',
    bossWeakness: 'Tethered dash slashes peel off its paper-ward shields.',
  },
  {
    id: 'lotus_spirit',
    companionTitle: 'Dew-Lantern Lotus Sprite',
    tacticalRole: 'Condenses ambient light particles into emergency heal droplets.',
    enemyFoilTitle: 'Bramble Slime',
    bossTitle: 'Ashen Grove Colossus',
    bossWeakness: 'Purifying lantern flares melt its regen bark.',
  },
  {
    id: 'prism_hawk',
    companionTitle: 'Glasswing Prism Hawk',
    tacticalRole: 'Focus-marks the fastest threat with crisp directional telegraph arrows.',
    enemyFoilTitle: 'Gale-Step Brigand',
    bossTitle: 'Tempest Spire Arbiter',
    bossWeakness: 'Marked mid-air dives ground the Arbiter on counter-dash.',
  },
];

const COLOR_LOCK_PATTERNS: ReadonlyArray<{
  name: string;
  re: RegExp;
  rgb: [number, number, number, number];
}> = [
  { name: 'Crimson / Merah', re: /\b(?:merah|red|crimson|scarlet|vermilion|delima)\b/i, rgb: [220, 46, 62, 255] },
  { name: 'Cerulean / Biru', re: /\b(?:biru|blue|azure|sapphire|cobalt|indigo)\b/i, rgb: [46, 128, 232, 255] },
  { name: 'Emerald / Hijau', re: /\b(?:hijau|green|emerald|jade|forest|viridian)\b/i, rgb: [22, 163, 98, 255] },
  { name: 'Gold / Emas', re: /\b(?:emas|gold|golden|kuning|amber|yellow|saffron)\b/i, rgb: [238, 174, 34, 255] },
  { name: 'Violet / Ungu', re: /\b(?:ungu|purple|violet|amethyst|lavender)\b/i, rgb: [148, 72, 236, 255] },
  { name: 'Obsidian / Hitam', re: /\b(?:hitam|black|obsidian|shadow|gelap)\b/i, rgb: [40, 48, 66, 255] },
  { name: 'Ivory / Putih', re: /\b(?:putih|white|ivory|silver|perak)\b/i, rgb: [228, 234, 245, 255] },
  { name: 'Cyan / Neon Aqua', re: /\b(?:cyan|aqua|teal|turquoise)\b/i, rgb: [26, 206, 224, 255] },
];

/** Bijective 32-bit SplitMix finalizer for even dispersion across close salt integers. */
function splitMix32(x: number): number {
  let z = (x >>> 0) + 0x9e3779b9;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
  return (z ^ (z >>> 16)) >>> 0;
}

export function extractPromptBoundaries(
  prompt: string,
  analysis: ConceptAnalysis = analyzeConceptPrompt(prompt)
): ExtractedPromptBoundaries {
  const clean = truncateCodePoints(prompt.trim(), 16_000);
  const lockedDimensions = [...analysis.constraints.dimensions];
  const lockedStyleIds = analysis.signals.visualStyle.map((s) => s.id);
  const lockedGenres = analysis.signals.genre.map((s) => s.id);
  const colorHit =
    COLOR_LOCK_PATTERNS.find((c) => {
      const globalRe = new RegExp(c.re.source, c.re.flags.includes('g') ? c.re.flags : `${c.re.flags}g`);
      let match: RegExpExecArray | null;
      while ((match = globalRe.exec(clean)) !== null) {
        if (!isPromptClauseNegatedAt(clean, match.index)) return true;
        if (globalRe.lastIndex === match.index) globalRe.lastIndex += 1;
      }
      return false;
    }) ?? null;
  const lockedGearAndRoles = Array.from(
    new Set(
      analysis.signals.character
        .flatMap((s) => s.matchedTerms)
        .map((t) => t.trim())
        .filter(Boolean)
    )
  );
  const sacredPhrases = Array.from(
    new Set([
      ...lockedGearAndRoles.slice(0, 6),
      ...(colorHit ? [colorHit.name] : []),
      ...lockedDimensions,
      ...analysis.signals.visualStyle.map((s) => s.label),
      ...analysis.signals.genre.map((s) => s.label),
    ])
  );

  const summaryBadges: string[] = [];
  if (lockedDimensions.length > 0) summaryBadges.push(`Dimensi: ${lockedDimensions.join('/')}`);
  if (lockedStyleIds.length > 0) summaryBadges.push(`Gaya: ${analysis.signals.visualStyle.map((s) => s.label).join(', ')}`);
  if (lockedGenres.length > 0) summaryBadges.push(`Genre: ${analysis.signals.genre.map((s) => s.label).join(', ')}`);
  if (colorHit) summaryBadges.push(`Warna Utama: ${colorHit.name}`);
  if (lockedGearAndRoles.length > 0) {
    summaryBadges.push(`Identitas: ${lockedGearAndRoles.slice(0, 5).join(', ')}`);
  }
  if (analysis.constraints.offlineRequired) summaryBadges.push('Offline Required');
  if (analysis.constraints.targetFps) summaryBadges.push(`${analysis.constraints.targetFps} FPS Target`);

  return {
    lockedDimensions,
    lockedStyleIds,
    lockedGenres,
    lockedColorName: colorHit?.name ?? null,
    lockedColorRgb: colorHit?.rgb ?? null,
    lockedGearAndRoles,
    sacredPhrases,
    offlineLocked: analysis.constraints.offlineRequired === true,
    targetFpsLocked: analysis.constraints.targetFps,
    summaryBadges,
  };
}

function inferPromptAffinity(prompt: string, analysis: ConceptAnalysis): CreativeAffinity {
  const lower = prompt.toLowerCase();
  if (/cozy|santai|desa|village|watercolor|clay|forest spirit|lotus|damai/.test(lower)) {
    return 'cozy';
  }
  if (/paradox|mimpi|dream|mirror|cermin|surreal|aneh|glitch|terbalik|horror|horor/.test(lower)) {
    return 'surreal';
  }
  if (/strategy|strategi|tactic|taktik|isometric|tower defense|puzzle/.test(lower)) {
    return 'tactical';
  }
  if (analysis.signals.mechanics.some((m) => m.id === 'combat') || /pendekar|ksatria|warrior|cyber|slash|blade|boss|rpg/.test(lower)) {
    return 'combat';
  }
  return 'any';
}

function isCompatibleAffinity(itemAffinity: CreativeAffinity | undefined, target: CreativeAffinity): boolean {
  if (!itemAffinity || itemAffinity === 'any' || target === 'any') return true;
  if (itemAffinity === target) return true;
  // Adjacent compatible tones widen creative breadth without clashing genre tone
  if (target === 'combat' && (itemAffinity === 'tactical' || itemAffinity === 'surreal')) return true;
  if (target === 'tactical' && (itemAffinity === 'combat' || itemAffinity === 'cozy')) return true;
  if (target === 'cozy' && itemAffinity === 'tactical') return true;
  if (target === 'surreal' && itemAffinity === 'tactical') return true;
  return false;
}

function pickWeighted<T extends { affinity?: CreativeAffinity }>(
  items: readonly T[],
  affinity: CreativeAffinity,
  rngVal: number,
  saltOffset = 0
): T {
  if (affinity === 'any') {
    return items[(rngVal + saltOffset) % items.length]!;
  }
  const preferred = items.filter((item) => isCompatibleAffinity(item.affinity, affinity));
  if (preferred.length >= 3 && (rngVal & 3) !== 3) {
    return preferred[((rngVal >>> 2) + saltOffset) % preferred.length]!;
  }
  return items[(rngVal + saltOffset) % items.length]!;
}

function deriveSubjectCore(prompt: string): string {
  const clean = prompt
    .replace(/\b(?:buat|create|build|make|game|video game)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return 'Bowo Lantern Guardian';
  const words = clean.split(' ').slice(0, 4);
  return words.join(' ');
}

function buildCreativePromptTwists(
  prompt: string,
  boundaries: ExtractedPromptBoundaries,
  mix: number
): string[] {
  const subject = deriveSubjectCore(prompt);
  const templates = [
    `${subject} navigating rain-slicked rooftops while lantern light bends enemy shadows`,
    `${subject} paired with a pocket chime-automaton turning parries into harmonic bridges`,
    `${subject} in a mirror-tide sanctuary where switching flame polarity reverses floor hazards`,
    `${subject} defending bamboo hillside shrines with tethered dash-slashes at dusk`,
    `${subject} uncovering ink-washed ruins with dual orbiting beacon wisps`,
    `${subject} confronting clockwork sentinels inside an amber night-bazaar`,
  ];
  const lockHint = boundaries.lockedColorName ? ` (${boundaries.lockedColorName} anchor preserved)` : '';
  const startIdx = mix % templates.length;
  return [
    `${templates[startIdx]!}${lockHint}`,
    `${templates[(startIdx + 2) % templates.length]!}${lockHint}`,
    `${templates[(startIdx + 4) % templates.length]!}${lockHint}`,
  ];
}

// Ring buffer of recent non-zero variation signatures in interactive sessions to prevent back-to-back repeats
const recentVariantRing: string[] = [];
const RECENT_RING_MAX = 16;

export function resetConceptDiversifierHistory(): void {
  recentVariantRing.length = 0;
}

/**
 * Produces a rich, unique creative synthesis from a Concept Prompt + seed + variationSalt.
 *
 * - Determinism guarantee: identical `(prompt, seed, variationSalt)` inputs produce identical outputs,
 *   unless `avoidRecentRepeat: true` is passed by interactive Forge clicks when a repeat collides.
 * - `variationSalt === 0` yields the canonical baseline variation #0 for golden-corpus regression tests.
 */
export function diversifyConceptPrompt(input: {
  prompt: string;
  seed?: number;
  variationSalt?: number;
  context?: Partial<GenerationContext>;
  analysis?: ConceptAnalysis;
  avoidRecentRepeat?: boolean;
}): ConceptDiversificationPackage {
  const trimmed = typeof input.prompt === 'string' ? truncateCodePoints(input.prompt.trim(), 16_000) : '';
  const safePrompt = trimmed || 'Pendekar Lentera Gadis Berjubah Merah dengan Kuncir Ponytail';
  const analysis = input.analysis ?? analyzeConceptPrompt(safePrompt);
  const boundaries = extractPromptBoundaries(safePrompt, analysis);
  const affinity = inferPromptAffinity(safePrompt, analysis);

  const baseSeed = Number.isFinite(input.seed) ? (input.seed! >>> 0) : 2026;
  let salt =
    input.variationSalt !== undefined && Number.isFinite(input.variationSalt)
      ? (input.variationSalt >>> 0)
      : 0;
  const promptHash = parseInt(computeChecksum(safePrompt), 16) >>> 0;

  const synthesizeForSalt = (candidateSalt: number) => {
    const effectiveSeed = (baseSeed ^ promptHash ^ Math.imul(candidateSalt, 0x9e3779b1)) >>> 0;
    const h1 = splitMix32(effectiveSeed ^ 0x13572468);
    const h2 = splitMix32(effectiveSeed ^ 0x24681357);
    const h3 = splitMix32(effectiveSeed ^ 0x55aa33cc);
    const h4 = splitMix32(effectiveSeed ^ 0x7f4a7c15);
    const h5 = splitMix32(effectiveSeed ^ 0x9b1e4d2a);
    const h6 = splitMix32(effectiveSeed ^ 0xc4ceb9fe);

    const creativeLens =
      candidateSalt === 0 ? CREATIVE_LENSES[0]! : pickWeighted(CREATIVE_LENSES, affinity, h1, candidateSalt);
    const mechanicTwist =
      candidateSalt === 0 ? MECHANIC_TWISTS[0]! : pickWeighted(MECHANIC_TWISTS, affinity, h2, candidateSalt * 3);
    const environmentTwist =
      candidateSalt === 0 ? ENVIRONMENT_TWISTS[0]! : pickWeighted(ENVIRONMENT_TWISTS, affinity, h3, candidateSalt * 5);

    const mantle = MANTLE_CUTS[(candidateSalt === 0 ? 0 : h4 + candidateSalt) % MANTLE_CUTS.length]!;
    const catalyst = CATALYST_FORMS[(candidateSalt === 0 ? 0 : (h4 >>> 4) + candidateSalt * 2) % CATALYST_FORMS.length]!;
    const headAccent = HEAD_ACCENTS[(candidateSalt === 0 ? 0 : (h4 >>> 8) + candidateSalt * 3) % HEAD_ACCENTS.length]!;

    const triad = HARMONIC_TRIADS[(candidateSalt === 0 ? 0 : h5 + candidateSalt) % HARMONIC_TRIADS.length]!;
    const companionChemistry =
      COMPANION_CHEMISTRIES[(candidateSalt === 0 ? 0 : h6 + candidateSalt * 2) % COMPANION_CHEMISTRIES.length]!;

    const sig = computeChecksum(
      `${creativeLens.id}|${mechanicTwist.id}|${mantle.kind}|${catalyst.kind}|${headAccent.kind}|${triad.id}|${environmentTwist.id}|${companionChemistry.id}`
    ).slice(0, 6);

    const biomeAnchor = environmentTwist.biomeName.split(' ').slice(-1)[0] ?? environmentTwist.biomeName;
    const catalystAnchor = catalyst.label.split(' ')[0] ?? '';
    const candidateTitle =
      candidateSalt === 0
        ? deriveSubjectCore(safePrompt)
        : `${deriveSubjectCore(safePrompt)}: ${creativeLens.titlePrefix} ${biomeAnchor} (${catalystAnchor})`;

    return {
      candidateSalt,
      effectiveSeed,
      h1,
      creativeLens,
      mechanicTwist,
      environmentTwist,
      mantle,
      catalyst,
      headAccent,
      triad,
      companionChemistry,
      candidateTitle,
      sig,
    };
  };

  let picked = synthesizeForSalt(salt);
  if (input.avoidRecentRepeat && salt !== 0) {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      if (!recentVariantRing.includes(picked.sig) && !recentVariantRing.includes(picked.candidateTitle)) break;
      salt = (salt + 7919) >>> 0;
      picked = synthesizeForSalt(salt);
    }
    recentVariantRing.push(picked.sig, picked.candidateTitle);
    while (recentVariantRing.length > RECENT_RING_MAX * 2) {
      recentVariantRing.shift();
    }
  }

  const variantTitle = picked.candidateTitle;

  const silhouette: SilhouetteCraftSpec = {
    mantleCut: picked.mantle.kind,
    catalystForm: picked.catalyst.kind,
    headAccent: picked.headAccent.kind,
    label: `${picked.mantle.label} · ${picked.catalyst.label} · ${picked.headAccent.label}`,
  };

  const chapterQuests: [string, string, string] = [
    `Chapter 1: Chart the ${picked.environmentTwist.biomeName} beside ${picked.companionChemistry.companionTitle} under ${picked.environmentTwist.lightingCue}.`,
    `Chapter 2: Master ${picked.mechanicTwist.name} against ${picked.companionChemistry.enemyFoilTitle} patrol waves.`,
    `Chapter 3: Confront ${picked.companionChemistry.bossTitle} — ${picked.companionChemistry.bossWeakness}`,
  ];

  const colorLockClause = boundaries.lockedColorName
    ? `Locked primary palette: ${boundaries.lockedColorName} paired with ${picked.triad.label}`
    : `Harmonic palette: ${picked.triad.label}`;

  const enrichedPrompt = [
    safePrompt,
    `[Lens: ${picked.creativeLens.lensName}]`,
    `[Silhouette: ${silhouette.label}]`,
    `[${colorLockClause}]`,
    `[Biome: ${picked.environmentTwist.biomeName} — ${picked.environmentTwist.lightingCue}]`,
    `[Twist: ${picked.mechanicTwist.name}]`,
    input.context?.ArtStyle ? `ArtStyle: ${input.context.ArtStyle}` : '',
    input.context?.DimensionMode ? `Dimension: ${input.context.DimensionMode}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return {
    variantSignature: `V-${picked.sig}-${picked.candidateSalt.toString(36)}`,
    variationSalt: salt,
    effectiveSeed: picked.effectiveSeed,
    variantTitle,
    creativeAngle: `${picked.creativeLens.lensName} — ${picked.creativeLens.archetypeNote}`,
    creativeLens: picked.creativeLens,
    mechanicTwist: picked.mechanicTwist,
    silhouette,
    harmonicTriad: picked.triad,
    environmentTwist: picked.environmentTwist,
    companionChemistry: picked.companionChemistry,
    boundaries,
    chapterQuests,
    enrichedPrompt,
    suggestedPromptTwists: buildCreativePromptTwists(safePrompt, boundaries, picked.h1),
  };
}
