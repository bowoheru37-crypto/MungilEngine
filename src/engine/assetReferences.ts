/**
 * Asset Reference Library, Searcher, Open CC0 Directory & Real Binary/Vector Synthesizer.
 * Generates genuine inspectable .svg, binary .glb (glTF 2.0), and RIFF .wav assets offline
 * so any reference can be applied directly to live 2D, 3D, Sandbox, and Audio gameplay slots.
 */

import { preflightGltf, type GltfPreflightReport } from './gltfPreflight.ts';
import { liveAssetBridge, type LiveGameplaySlotId } from './liveAssetBridge.ts';
import { inspectAssetBytes, type InspectedAssetMeta } from './storage.ts';

export type AssetReferenceCategory = 'all' | '2d' | '3d' | 'audio';

export interface AssetReferenceItem {
  id: string;
  title: string;
  category: '2d' | '3d' | 'audio';
  slotId: LiveGameplaySlotId;
  formatLabel: 'SVG' | 'GLB 2.0' | 'WAV PCM';
  filename: string;
  tags: readonly string[];
  description: string;
  polyBudgetLabel: string;
  accentHex: string;
  secondaryHex: string;
  sourceCredit: string;
}

export interface OpenCc0ReferenceHub {
  id: string;
  name: string;
  formats: string;
  license: string;
  url: string;
  searchTip: string;
}

export const OPEN_CC0_REFERENCE_HUBS: readonly OpenCc0ReferenceHub[] = [
  {
    id: 'polyhaven',
    name: 'Poly Haven Photoreal Asset Library',
    formats: 'HDR / EXR, PBR textures, glTF / FBX',
    license: 'CC0 1.0',
    url: 'https://polyhaven.com/',
    searchTip: 'HDRI environments, scanned natural surfaces, rocks, trees and props; use appropriately sized 1K/2K variants for mobile and retain source/license provenance.',
  },
  {
    id: 'ambientcg',
    name: 'ambientCG PBR Materials',
    formats: 'PNG, JPG, EXR, HDRI, 3D assets',
    license: 'CC0 1.0 Universal',
    url: 'https://ambientcg.com/',
    searchTip: 'Download complete albedo, normal, roughness, AO and height map sets; verify map convention and resolution before import.',
  },
  {
    id: 'kenney',
    name: 'Kenney Assets',
    formats: 'PNG, SVG, GLB, OGG',
    license: 'CC0 Public Domain',
    url: 'https://kenney.nl/assets',
    searchTip: 'Download lightweight low-poly kits and 2D packs ready for Itel A70.',
  },
  {
    id: 'quaternius',
    name: 'Quaternius Low-Poly',
    formats: 'GLB / GLTF 2.0',
    license: 'CC0 Public Domain',
    url: 'https://quaternius.com/',
    searchTip: 'Stylized characters, RPG props, and village buildings under 1,500 tris.',
  },
  {
    id: 'polypizza',
    name: 'Poly Pizza',
    formats: 'GLB (Compressed)',
    license: 'CC0 / CC-BY',
    url: 'https://poly.pizza/',
    searchTip: 'Instant search for single low-poly 3D props and creatures in .glb.',
  },
  {
    id: 'opengameart',
    name: 'OpenGameArt',
    formats: 'PNG, SVG, OGG, WAV',
    license: 'CC0 / CC-BY',
    url: 'https://opengameart.org/',
    searchTip: 'Tileable 2D spritesheets, pixel characters, and fantasy/cyber BGM.',
  },
  {
    id: 'freesound',
    name: 'Freesound CC0',
    formats: 'OGG, WAV, WEBM',
    license: 'CC0 Public Domain',
    url: 'https://freesound.org/browse/tags/cc0/',
    searchTip: 'Crisp sword swings, pickup chimes, footsteps, and ambient loops.',
  },
  {
    id: 'kaykit',
    name: 'KayKit Low-Poly 3D',
    formats: 'GLB, GLTF, FBX, PNG',
    license: 'CC0 1.0 Public Domain',
    url: 'https://kaylousberg.itch.io/',
    searchTip: 'Modular dungeon pillars, skeletons, knights, and prototype props ready in GLB.',
  },
  {
    id: 'gameicons',
    name: 'Game-Icons.net SVG',
    formats: 'SVG, PNG',
    license: 'CC-BY 3.0',
    url: 'https://game-icons.net/',
    searchTip: 'Over 4,000 crisp vector HUD, spell, weapon, and inventory icons in SVG.',
  },
  {
    id: 'lospec',
    name: 'Lospec Palette List',
    formats: 'HEX, PAL, GPL, PNG',
    license: 'CC0 Public Domain',
    url: 'https://lospec.com/palette-list',
    searchTip: 'Curated pixel-art palettes to lock mobile readability and style consistency.',
  },
  {
    id: 'sonniss',
    name: 'Sonniss GameAudioGDC',
    formats: 'WAV (Royalty-Free)',
    license: 'Royalty-Free Commercial',
    url: 'https://sonniss.com/gameaudiogdc/',
    searchTip: 'Studio foley, ambience, and combat impacts free for commercial projects.',
  },
];

export const ASSET_REFERENCE_CATALOG: readonly AssetReferenceItem[] = [
  {
    id: 'ref_2d_lantern_paladin',
    title: 'Lantern Paladin Hero',
    category: '2d',
    slotId: '2d_hero',
    formatLabel: 'SVG',
    filename: 'ref-lantern-paladin-hero.svg',
    tags: ['hero', 'knight', 'paladin', 'rpg', '2d', 'sprite', 'lantern'],
    description: 'High-contrast golden cloak hero with luminous lantern blade for dim mobile screens.',
    polyBudgetLabel: 'Vector 128px · <2 KB',
    accentHex: '#f59e0b',
    secondaryHex: '#2563eb',
    sourceCredit: 'Mungil Built-In CC0 Pack',
  },
  {
    id: 'ref_2d_cyber_ronin',
    title: 'Cyber Neon Ronin',
    category: '2d',
    slotId: '2d_hero',
    formatLabel: 'SVG',
    filename: 'ref-cyber-ronin-hero.svg',
    tags: ['hero', 'cyberpunk', 'neon', 'ninja', 'ronin', 'katana', '2d'],
    description: 'Electric cyan visor & plasma katana silhouette built for fast 2D action readability.',
    polyBudgetLabel: 'Vector 128px · <2 KB',
    accentHex: '#22d3ee',
    secondaryHex: '#db2777',
    sourceCredit: 'Mungil Built-In CC0 Pack',
  },
  {
    id: 'ref_2d_forest_ranger',
    title: 'Emerald Woodland Ranger',
    category: '2d',
    slotId: '2d_hero',
    formatLabel: 'SVG',
    filename: 'ref-forest-ranger-hero.svg',
    tags: ['hero', 'ranger', 'archer', 'forest', 'fantasy', 'adventure', '2d'],
    description: 'Nimble hooded traveler sprite with crisp rim highlights.',
    polyBudgetLabel: 'Vector 128px · <2 KB',
    accentHex: '#10b981',
    secondaryHex: '#b45309',
    sourceCredit: 'Mungil Built-In CC0 Pack',
  },
  {
    id: 'ref_2d_solar_valkyrie',
    title: 'Solar Winged Valkyrie',
    category: '2d',
    slotId: '2d_hero',
    formatLabel: 'SVG',
    filename: 'ref-solar-valkyrie-hero.svg',
    tags: ['hero', 'valkyrie', 'solar', 'wing', 'rpg', '2d', 'sprite'],
    description: 'Radiant winged guardian with golden spear silhouette for top-down or side-scroll stages.',
    polyBudgetLabel: 'Vector 128px · <2 KB',
    accentHex: '#facc15',
    secondaryHex: '#dc2626',
    sourceCredit: 'Mungil Built-In CC0 Pack',
  },
  {
    id: 'ref_2d_shadow_shinobi',
    title: 'Moonshadow Agile Shinobi',
    category: '2d',
    slotId: '2d_hero',
    formatLabel: 'SVG',
    filename: 'ref-shadow-shinobi-hero.svg',
    tags: ['hero', 'shinobi', 'shadow', 'ninja', 'stealth', '2d', 'sprite'],
    description: 'Midnight violet scarf silhouette with dualkunai accents tuned for fast movement.',
    polyBudgetLabel: 'Vector 128px · <2 KB',
    accentHex: '#a855f7',
    secondaryHex: '#38bdf8',
    sourceCredit: 'Mungil Built-In CC0 Pack',
  },
  {
    id: 'ref_2d_obsidian_golem',
    title: 'Obsidian Rune Sentinel',
    category: '2d',
    slotId: '2d_enemy',
    formatLabel: 'SVG',
    filename: 'ref-obsidian-sentinel-enemy.svg',
    tags: ['enemy', 'boss', 'golem', 'sentinel', 'monster', '2d'],
    description: 'Armored stone enemy with glowing crimson core for clear telegraphing.',
    polyBudgetLabel: 'Vector 128px · <2 KB',
    accentHex: '#ef4444',
    secondaryHex: '#475569',
    sourceCredit: 'Mungil Built-In CC0 Pack',
  },
  {
    id: 'ref_2d_crimson_slime',
    title: 'Magma Crown Slime',
    category: '2d',
    slotId: '2d_enemy',
    formatLabel: 'SVG',
    filename: 'ref-crimson-slime-enemy.svg',
    tags: ['enemy', 'slime', 'bouncy', 'casual', 'monster', '2d'],
    description: 'Expressive arcade slime creature with golden crown and specular shine.',
    polyBudgetLabel: 'Vector 128px · <2 KB',
    accentHex: '#fb7185',
    secondaryHex: '#fbbf24',
    sourceCredit: 'Mungil Built-In CC0 Pack',
  },
  {
    id: 'ref_2d_qolbu_wisp',
    title: 'Qolbu Starlight Companion',
    category: '2d',
    slotId: '2d_companion',
    formatLabel: 'SVG',
    filename: 'ref-qolbu-starlight-companion.svg',
    tags: ['companion', 'ally', 'fairy', 'wisp', 'coplay', '2d'],
    description: 'Floating arcane helper orb with twin wings for AI Co-Play mode.',
    polyBudgetLabel: 'Vector 128px · <2 KB',
    accentHex: '#38bdf8',
    secondaryHex: '#fde68a',
    sourceCredit: 'Mungil Built-In CC0 Pack',
  },
  {
    id: 'ref_2d_ruin_backdrop',
    title: 'Moonlit Ruin Courtyard',
    category: '2d',
    slotId: '2d_backdrop',
    formatLabel: 'SVG',
    filename: 'ref-moonlit-ruin-backdrop.svg',
    tags: ['backdrop', 'background', 'arena', 'floor', 'fantasy', 'ruin', '2d'],
    description: '960x540 stylized flagstone courtyard with torch glow and subtle flagstones.',
    polyBudgetLabel: 'Vector 960x540 · <3 KB',
    accentHex: '#334155',
    secondaryHex: '#0f172a',
    sourceCredit: 'Mungil Built-In CC0 Pack',
  },
  {
    id: 'ref_2d_cyber_backdrop',
    title: 'Holo-Grid Tactical Deck',
    category: '2d',
    slotId: '2d_backdrop',
    formatLabel: 'SVG',
    filename: 'ref-cyber-grid-backdrop.svg',
    tags: ['backdrop', 'background', 'cyberpunk', 'sci-fi', 'grid', 'arena', '2d'],
    description: '960x540 dark-obsidian cyber deck with crisp cyan perimeter lines.',
    polyBudgetLabel: 'Vector 960x540 · <3 KB',
    accentHex: '#06b6d4',
    secondaryHex: '#090d1a',
    sourceCredit: 'Mungil Built-In CC0 Pack',
  },
  {
    id: 'ref_3d_paladin_glb',
    title: '3D Low-Poly Vanguard',
    category: '3d',
    slotId: '3d_hero',
    formatLabel: 'GLB 2.0',
    filename: 'ref-vanguard-hero.glb',
    tags: ['3d', 'hero', 'character', 'glb', 'knight', 'paladin', 'sandbox', 'avatar'],
    description: 'Multi-part glTF 2.0 armored hero with cobalt cape, gold visor & blade.',
    polyBudgetLabel: '72 tris · ~4 KB GLB',
    accentHex: '#3b82f6',
    secondaryHex: '#f59e0b',
    sourceCredit: 'Mungil GLB Forge',
  },
  {
    id: 'ref_3d_crimson_mecha_glb',
    title: '3D Crimson Striker Mech',
    category: '3d',
    slotId: '3d_hero',
    formatLabel: 'GLB 2.0',
    filename: 'ref-crimson-striker-hero.glb',
    tags: ['3d', 'hero', 'mech', 'scifi', 'robot', 'glb', 'character'],
    description: 'Blocky stylized low-poly mecha runner with glowing cyan visor.',
    polyBudgetLabel: '72 tris · ~4 KB GLB',
    accentHex: '#e11d48',
    secondaryHex: '#22d3ee',
    sourceCredit: 'Mungil GLB Forge',
  },
  {
    id: 'ref_3d_guardian_npc_glb',
    title: '3D Rune Warden NPC/Boss',
    category: '3d',
    slotId: '3d_npc',
    formatLabel: 'GLB 2.0',
    filename: 'ref-rune-warden-npc.glb',
    tags: ['3d', 'npc', 'boss', 'villager', 'kael', 'keeper', 'glb'],
    description: 'Replaces Villager Kael in Sandbox or Keeper Boss in 3D Sanctum Arena.',
    polyBudgetLabel: '72 tris · ~4 KB GLB',
    accentHex: '#10b981',
    secondaryHex: '#fbbf24',
    sourceCredit: 'Mungil GLB Forge',
  },
  {
    id: 'ref_3d_obelisk_prop_glb',
    title: '3D Sanctum Crystal Obelisk',
    category: '3d',
    slotId: '3d_prop',
    formatLabel: 'GLB 2.0',
    filename: 'ref-sanctum-obelisk-prop.glb',
    tags: ['3d', 'prop', 'landmark', 'crystal', 'obelisk', 'monument', 'glb'],
    description: 'Glowing cyan beacon atop carved basalt pedestal spawned near the plaza.',
    polyBudgetLabel: '48 tris · ~3 KB GLB',
    accentHex: '#38bdf8',
    secondaryHex: '#475569',
    sourceCredit: 'Mungil GLB Forge',
  },
  {
    id: 'ref_3d_dungeon_crystal_glb',
    title: '3D Astral Dungeon Pillar',
    category: '3d',
    slotId: '3d_prop',
    formatLabel: 'GLB 2.0',
    filename: 'ref-astral-dungeon-pillar.glb',
    tags: ['3d', 'prop', 'crystal', 'pillar', 'dungeon', 'landmark', 'glb'],
    description: 'Floating violet prism crystal anchored over a beveled basalt dungeon plinth.',
    polyBudgetLabel: '48 tris · ~3 KB GLB',
    accentHex: '#c084fc',
    secondaryHex: '#334155',
    sourceCredit: 'Mungil GLB Forge',
  },
  {
    id: 'ref_3d_crate_prop_glb',
    title: '3D Expedition Supply Shrine',
    category: '3d',
    slotId: '3d_prop',
    formatLabel: 'GLB 2.0',
    filename: 'ref-supply-shrine-prop.glb',
    tags: ['3d', 'prop', 'crate', 'timber', 'village', 'sandbox', 'glb'],
    description: 'Stylized timber crate stack topped with warm golden expedition lantern.',
    polyBudgetLabel: '48 tris · ~3 KB GLB',
    accentHex: '#d97706',
    secondaryHex: '#fef08a',
    sourceCredit: 'Mungil GLB Forge',
  },
  {
    id: 'ref_3d_cobble_texture',
    title: 'Sunlit Meadow & Cobble Map',
    category: '3d',
    slotId: '3d_texture',
    formatLabel: 'SVG',
    filename: 'ref-meadow-cobble-texture.svg',
    tags: ['3d', 'texture', 'terrain', 'ground', 'cobble', 'grass', 'material'],
    description: 'Tileable 256px sunlit stone & moss mosaic texture for 3D terrain and floor.',
    polyBudgetLabel: 'Tile 256px · <2 KB',
    accentHex: '#65a30d',
    secondaryHex: '#94a3b8',
    sourceCredit: 'Mungil Built-In CC0 Pack',
  },
  {
    id: 'ref_3d_runestone_texture',
    title: 'Obsidian Cyber-Rune Tiles',
    category: '3d',
    slotId: '3d_texture',
    formatLabel: 'SVG',
    filename: 'ref-obsidian-rune-texture.svg',
    tags: ['3d', 'texture', 'stone', 'cyber', 'tile', 'floor', 'material'],
    description: 'Tileable 256px slate grid with luminous amber & cyan rune joints.',
    polyBudgetLabel: 'Tile 256px · <2 KB',
    accentHex: '#0284c7',
    secondaryHex: '#1e293b',
    sourceCredit: 'Mungil Built-In CC0 Pack',
  },
  {
    id: 'ref_audio_sanctum_bgm',
    title: 'Sanctum Dawn Chiptune BGM',
    category: 'audio',
    slotId: 'audio_bgm',
    formatLabel: 'WAV PCM',
    filename: 'ref-sanctum-dawn-bgm.wav',
    tags: ['audio', 'bgm', 'music', 'fantasy', 'chiptune', 'loop', 'wav'],
    description: 'Warm pentatonic RPG adventure loop synthesized in compact 11kHz mono WAV.',
    polyBudgetLabel: '4.0s Loop · 88 KB',
    accentHex: '#f59e0b',
    secondaryHex: '#fbbf24',
    sourceCredit: 'Mungil Audio Synth',
  },
  {
    id: 'ref_audio_cyber_bgm',
    title: 'Neon Pulse Synthwave BGM',
    category: 'audio',
    slotId: 'audio_bgm',
    formatLabel: 'WAV PCM',
    filename: 'ref-neon-pulse-bgm.wav',
    tags: ['audio', 'bgm', 'music', 'cyberpunk', 'synth', 'action', 'wav'],
    description: 'Driving bassline & arpeggio action loop for high-energy battles.',
    polyBudgetLabel: '3.2s Loop · 70 KB',
    accentHex: '#22d3ee',
    secondaryHex: '#a855f7',
    sourceCredit: 'Mungil Audio Synth',
  },
  {
    id: 'ref_audio_slash_sfx',
    title: 'Radiant Blade Slash SFX',
    category: 'audio',
    slotId: 'audio_sfx',
    formatLabel: 'WAV PCM',
    filename: 'ref-radiant-slash-sfx.wav',
    tags: ['audio', 'sfx', 'slash', 'sword', 'attack', 'hit', 'wav'],
    description: 'Crisp metallic frequency sweep + bright transient impact for attacks.',
    polyBudgetLabel: '0.22s · 5 KB',
    accentHex: '#fb923c',
    secondaryHex: '#fde047',
    sourceCredit: 'Mungil Audio Synth',
  },
  {
    id: 'ref_audio_chime_sfx',
    title: 'Crystal Shard Pickup SFX',
    category: 'audio',
    slotId: 'audio_sfx',
    formatLabel: 'WAV PCM',
    filename: 'ref-crystal-chime-sfx.wav',
    tags: ['audio', 'sfx', 'chime', 'pickup', 'coin', 'crystal', 'ui'],
    description: 'Bell-like rising harmonic arpeggio for gathers, quests, and strikes.',
    polyBudgetLabel: '0.28s · 6 KB',
    accentHex: '#34d399',
    secondaryHex: '#38bdf8',
    sourceCredit: 'Mungil Audio Synth',
  },
  {
    id: 'ref_audio_bytebeat_cosmic',
    title: 'Cosmic Bytebeat Chip Loop',
    category: 'audio',
    slotId: 'audio_bgm',
    formatLabel: 'WAV PCM',
    filename: 'ref-cosmic-bytebeat-bgm.wav',
    tags: ['audio', 'bgm', 'bytebeat', 'chiptune', 'cosmic', 'music', 'wav'],
    description: 'Bitwise procedural 8-bit chiptune BGM synthesized cleanly via integer harmonic masks.',
    polyBudgetLabel: '3.2s Loop · 70 KB',
    accentHex: '#818cf8',
    secondaryHex: '#22d3ee',
    sourceCredit: 'Mungil Audio Synth',
  },
  {
    id: 'ref_2d_mugen_fighter',
    title: 'MUGEN Striker Fighter P1',
    category: '2d',
    slotId: '2d_hero',
    formatLabel: 'SVG',
    filename: 'ref-mugen-striker-fighter.svg',
    tags: ['hero', 'fighting', 'mugen', 'fighter', 'martial', 'brawler', '2d', 'sprite'],
    description: 'Side-view martial arts duelist with crimson gi, flowing headband & guard stance.',
    polyBudgetLabel: 'Vector 128px · <2 KB',
    accentHex: '#e11d48',
    secondaryHex: '#facc15',
    sourceCredit: 'Mungil Built-In CC0 Pack',
  },
  {
    id: 'ref_2d_rival_brawler',
    title: 'Rival Iron-Fist Champion',
    category: '2d',
    slotId: '2d_enemy',
    formatLabel: 'SVG',
    filename: 'ref-rival-brawler-fighter.svg',
    tags: ['enemy', 'fighting', 'mugen', 'boss', 'rival', 'brawler', '2d'],
    description: 'Broad-shouldered heavy rival fighter with cobalt armor pads & glowing gauntlets.',
    polyBudgetLabel: 'Vector 128px · <2 KB',
    accentHex: '#0284c7',
    secondaryHex: '#22d3ee',
    sourceCredit: 'Mungil Built-In CC0 Pack',
  },
  {
    id: 'ref_2d_racing_kart',
    title: 'Apex Turbo Drift Car',
    category: '2d',
    slotId: '2d_hero',
    formatLabel: 'SVG',
    filename: 'ref-apex-turbo-car.svg',
    tags: ['hero', 'racing', 'car', 'kart', 'drift', 'turbo', '2d', 'sprite'],
    description: 'Top-down stylized racing coupe with rear wing, racing stripe & nitro exhaust glow.',
    polyBudgetLabel: 'Vector 128px · <2 KB',
    accentHex: '#f43f5e',
    secondaryHex: '#fde047',
    sourceCredit: 'Mungil Built-In CC0 Pack',
  },
  {
    id: 'ref_2d_fight_stage_backdrop',
    title: 'Sunset Dojo Fight Stage',
    category: '2d',
    slotId: '2d_backdrop',
    formatLabel: 'SVG',
    filename: 'ref-sunset-dojo-stage.svg',
    tags: ['backdrop', 'fighting', 'mugen', 'stage', 'dojo', 'arena', '2d'],
    description: '960x540 side-view fighting stage with sunset horizon, timber pillars & stone deck.',
    polyBudgetLabel: 'Vector 960x540 · <3 KB',
    accentHex: '#f59e0b',
    secondaryHex: '#1e1b4b',
    sourceCredit: 'Mungil Built-In CC0 Pack',
  },
  {
    id: 'ref_2d_circuit_backdrop',
    title: 'Grand Prix Circuit Asphalt',
    category: '2d',
    slotId: '2d_backdrop',
    formatLabel: 'SVG',
    filename: 'ref-grand-prix-circuit.svg',
    tags: ['backdrop', 'racing', 'track', 'circuit', 'drift', 'asphalt', '2d'],
    description: '960x540 overhead motorsport loop with curbing stripes and checkered start arch.',
    polyBudgetLabel: 'Vector 960x540 · <3 KB',
    accentHex: '#ef4444',
    secondaryHex: '#064e3b',
    sourceCredit: 'Mungil Built-In CC0 Pack',
  },
  {
    id: 'ref_2d_hud_vs_emblem',
    title: 'Arcade VS & Trophy HUD Kit',
    category: '2d',
    slotId: 'ui_hud',
    formatLabel: 'SVG',
    filename: 'ref-arcade-hud-emblem.svg',
    tags: ['hud', 'ui', 'fighting', 'racing', 'meter', 'icon', '2d'],
    description: 'High-contrast chamfered VS emblem badge for fighting & racing scoreboards.',
    polyBudgetLabel: 'Vector 128px · <2 KB',
    accentHex: '#f59e0b',
    secondaryHex: '#ef4444',
    sourceCredit: 'Mungil Built-In CC0 Pack',
  },
  {
    id: 'ref_audio_fight_impact_sfx',
    title: 'Heavy Guard & Hit Impact SFX',
    category: 'audio',
    slotId: 'audio_sfx',
    formatLabel: 'WAV PCM',
    filename: 'ref-fight-impact-sfx.wav',
    tags: ['audio', 'sfx', 'fighting', 'mugen', 'punch', 'hit', 'impact', 'wav'],
    description: 'Punchy low-end body thump layered with crisp snap transient for combo hits.',
    polyBudgetLabel: '0.22s · 5 KB',
    accentHex: '#ef4444',
    secondaryHex: '#fde047',
    sourceCredit: 'Mungil Audio Synth',
  },
  {
    id: 'ref_audio_racing_turbo_sfx',
    title: 'Nitro Drift Turbo Boost SFX',
    category: 'audio',
    slotId: 'audio_sfx',
    formatLabel: 'WAV PCM',
    filename: 'ref-racing-turbo-sfx.wav',
    tags: ['audio', 'sfx', 'racing', 'turbo', 'nitro', 'drift', 'engine', 'wav'],
    description: 'Rising turbine pitch sweep paired with airy exhaust rush for mini-turbos.',
    polyBudgetLabel: '0.32s · 7 KB',
    accentHex: '#22d3ee',
    secondaryHex: '#a3e635',
    sourceCredit: 'Mungil Audio Synth',
  },
  {
    id: 'ref_2d_volcano_pagoda_art',
    title: 'Volcanic Pagoda Horizon Art',
    category: '2d',
    slotId: '2d_backdrop',
    formatLabel: 'SVG',
    filename: 'ref-volcano-pagoda-art.svg',
    tags: ['illustration', 'art', 'non-pixel', 'scene', 'pagoda', 'volcano', 'sunset', 'architecture', '2d'],
    description: 'Atmospheric layered vector landscape with glowing crimson sun, pagoda roofs & drifting mist.',
    polyBudgetLabel: 'Vector 960x540 · <3 KB',
    accentHex: '#f97316',
    secondaryHex: '#1e1b4b',
    sourceCredit: 'Mungil Built-In CC0 Pack',
  },
  {
    id: 'ref_2d_azure_dragon',
    title: 'Azure Celestial Dragon Crest',
    category: '2d',
    slotId: '2d_enemy',
    formatLabel: 'SVG',
    filename: 'ref-azure-dragon-creature.svg',
    tags: ['creature', 'dragon', 'boss', 'monster', 'illustration', 'fantasy', '2d'],
    description: 'Coiled sky-serpent silhouette with fanned wings, glowing horns & ember aura.',
    polyBudgetLabel: 'Vector 128px · <2 KB',
    accentHex: '#38bdf8',
    secondaryHex: '#f59e0b',
    sourceCredit: 'Mungil Built-In CC0 Pack',
  },
  {
    id: 'ref_2d_phoenix_blade',
    title: 'Ornate Phoenix Greatsword',
    category: '2d',
    slotId: 'ui_hud',
    formatLabel: 'SVG',
    filename: 'ref-phoenix-greatsword.svg',
    tags: ['weapon', 'sword', 'blade', 'rpg', 'loot', 'icon', 'illustration', '2d'],
    description: 'Swept gilded crossguard & blazing fuller core ready for inventory or action slots.',
    polyBudgetLabel: 'Vector 128px · <2 KB',
    accentHex: '#facc15',
    secondaryHex: '#e11d48',
    sourceCredit: 'Mungil Built-In CC0 Pack',
  },
  {
    id: 'ref_2d_tactical_crest_hud',
    title: 'Rhythm & Tactics Shield HUD',
    category: '2d',
    slotId: 'ui_hud',
    formatLabel: 'SVG',
    filename: 'ref-tactical-crest-hud.svg',
    tags: ['hud', 'ui', 'rhythm', 'tower_defense', 'stealth', 'tactical', 'crest', '2d'],
    description: 'Crisp hex shield emblem built for rhythm combos, tower wave badges & tactical unit markers.',
    polyBudgetLabel: 'Vector 128px · <2 KB',
    accentHex: '#10b981',
    secondaryHex: '#0f172a',
    sourceCredit: 'Mungil Built-In CC0 Pack',
  },
  {
    id: 'ref_2d_hover_racer_art',
    title: 'Hover-Jet Apex Racer',
    category: '2d',
    slotId: '2d_hero',
    formatLabel: 'SVG',
    filename: 'ref-hover-jet-racer.svg',
    tags: ['vehicle', 'racing', 'cyberpunk', 'hover', 'spaceship', 'shooter', '2d'],
    description: 'Sleek delta-wing turbine racer / starfighter with twin ion trails.',
    polyBudgetLabel: 'Vector 128px · <2 KB',
    accentHex: '#22d3ee',
    secondaryHex: '#f43f5e',
    sourceCredit: 'Mungil Built-In CC0 Pack',
  },
  {
    id: 'ref_3d_turbo_vehicle_glb',
    title: '3D Apex Drift Vehicle',
    category: '3d',
    slotId: '3d_hero',
    formatLabel: 'GLB 2.0',
    filename: 'ref-apex-drift-vehicle.glb',
    tags: ['3d', 'vehicle', 'car', 'racing', 'drift', 'glb', 'lowpoly'],
    description: 'Low-poly stylized racing chassis with cockpit canopy, spoiler wing & 4 wide tires.',
    polyBudgetLabel: '84 tris · ~5 KB GLB',
    accentHex: '#ef4444',
    secondaryHex: '#facc15',
    sourceCredit: 'Mungil GLB Forge',
  },
  {
    id: 'ref_3d_pagoda_shrine_glb',
    title: '3D Tiered Pagoda Shrine',
    category: '3d',
    slotId: '3d_prop',
    formatLabel: 'GLB 2.0',
    filename: 'ref-pagoda-shrine-prop.glb',
    tags: ['3d', 'architecture', 'pagoda', 'shrine', 'building', 'temple', 'prop', 'glb'],
    description: 'Multi-tiered wooden sanctuary tower with wide flared eaves & lantern spire.',
    polyBudgetLabel: '60 tris · ~4 KB GLB',
    accentHex: '#b45309',
    secondaryHex: '#dc2626',
    sourceCredit: 'Mungil GLB Forge',
  },
  {
    id: 'ref_audio_gamelan_bgm',
    title: 'Slendro Gamelan Nusantara BGM',
    category: 'audio',
    slotId: 'audio_bgm',
    formatLabel: 'WAV PCM',
    filename: 'ref-gamelan-nusantara-bgm.wav',
    tags: ['audio', 'bgm', 'music', 'gamelan', 'nusantara', 'slendro', 'ethnic', 'wav'],
    description: 'Metallic interlocking bronze-bar Slendro loop with resonant deep gong pulses.',
    polyBudgetLabel: '4.4s Loop · 97 KB',
    accentHex: '#d97706',
    secondaryHex: '#fde68a',
    sourceCredit: 'Mungil Audio Synth',
  },
  {
    id: 'ref_audio_dnb_boss_bgm',
    title: 'Breakbeat Boss DnB BGM',
    category: 'audio',
    slotId: 'audio_bgm',
    formatLabel: 'WAV PCM',
    filename: 'ref-boss-dnb-bgm.wav',
    tags: ['audio', 'bgm', 'music', 'dnb', 'boss', 'rhythm', 'action', 'fast', 'wav'],
    description: 'High-tempo syncopated bass & breakbeat pulse tuned for rhythm & boss arenas.',
    polyBudgetLabel: '3.2s Loop · 70 KB',
    accentHex: '#ec4899',
    secondaryHex: '#38bdf8',
    sourceCredit: 'Mungil Audio Synth',
  },
];

export function searchAssetReferences(
  query: string,
  category: AssetReferenceCategory = 'all'
): AssetReferenceItem[] {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  return ASSET_REFERENCE_CATALOG.filter((item) => {
    if (category !== 'all' && item.category !== category) return false;
    if (tokens.length === 0) return true;
    const haystack = `${item.title} ${item.description} ${item.formatLabel} ${item.slotId} ${item.tags.join(' ')}`.toLowerCase();
    return tokens.every((tk) => haystack.includes(tk));
  });
}

function buildSvgMarkupForReference(item: AssetReferenceItem): string {
  const c1 = item.accentHex;
  const c2 = item.secondaryHex;

  if (item.id === 'ref_2d_lantern_paladin') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <rect width="128" height="128" fill="none"/>
  <ellipse cx="64" cy="112" rx="30" ry="8" fill="#000000" fill-opacity="0.35"/>
  <path d="M36 96 L48 48 L80 48 L92 96 Z" fill="${c2}" stroke="#0f172a" stroke-width="4"/>
  <path d="M44 52 L64 62 L84 52 L80 94 L48 94 Z" fill="${c1}" stroke="#0f172a" stroke-width="3"/>
  <circle cx="64" cy="36" r="17" fill="#fde68a" stroke="#0f172a" stroke-width="4"/>
  <path d="M46 32 L64 14 L82 32 Z" fill="${c2}" stroke="#0f172a" stroke-width="3"/>
  <circle cx="70" cy="37" r="3" fill="#0f172a"/>
  <rect x="88" y="42" width="10" height="44" rx="4" fill="#e2e8f0" stroke="#0f172a" stroke-width="3"/>
  <circle cx="93" cy="36" r="10" fill="#fef08a" stroke="#f59e0b" stroke-width="3"/>
</svg>`;
  }

  if (item.id === 'ref_2d_cyber_ronin') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <rect width="128" height="128" fill="none"/>
  <ellipse cx="64" cy="112" rx="28" ry="7" fill="#000000" fill-opacity="0.4"/>
  <path d="M38 98 L46 52 L82 52 L90 98 Z" fill="#1e293b" stroke="${c1}" stroke-width="3"/>
  <path d="M44 54 L64 76 L84 54 Z" fill="${c2}"/>
  <circle cx="64" cy="36" r="16" fill="#0f172a" stroke="${c1}" stroke-width="3"/>
  <rect x="52" y="30" width="26" height="9" rx="4" fill="${c1}"/>
  <path d="M32 30 L64 10 L96 30 Z" fill="#0f172a" stroke="${c2}" stroke-width="3"/>
  <line x1="88" y1="78" x2="116" y2="26" stroke="${c1}" stroke-width="6" stroke-linecap="round"/>
</svg>`;
  }

  if (item.id === 'ref_2d_forest_ranger') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <rect width="128" height="128" fill="none"/>
  <ellipse cx="64" cy="112" rx="28" ry="7" fill="#000000" fill-opacity="0.35"/>
  <path d="M40 96 L48 50 L80 50 L88 96 Z" fill="${c1}" stroke="#064e3b" stroke-width="4"/>
  <rect x="46" y="72" width="36" height="8" rx="3" fill="${c2}"/>
  <circle cx="64" cy="36" r="15" fill="#fde68a" stroke="#064e3b" stroke-width="3"/>
  <path d="M45 34 Q64 8 83 34 Z" fill="${c1}" stroke="#064e3b" stroke-width="3"/>
  <path d="M92 28 Q112 64 92 98" fill="none" stroke="${c2}" stroke-width="5" stroke-linecap="round"/>
  <line x1="92" y1="28" x2="92" y2="98" stroke="#e2e8f0" stroke-width="2"/>
</svg>`;
  }

  if (item.id === 'ref_2d_solar_valkyrie') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <rect width="128" height="128" fill="none"/>
  <ellipse cx="64" cy="112" rx="28" ry="7" fill="#000000" fill-opacity="0.35"/>
  <path d="M18 46 L48 56 L36 74 Z" fill="#fef08a" stroke="${c1}" stroke-width="3"/>
  <path d="M110 46 L80 56 L92 74 Z" fill="#fef08a" stroke="${c1}" stroke-width="3"/>
  <path d="M42 96 L50 50 L78 50 L86 96 Z" fill="${c2}" stroke="#450a0a" stroke-width="3"/>
  <circle cx="64" cy="36" r="15" fill="#fde68a" stroke="#78350f" stroke-width="3"/>
  <polygon points="48,30 64,12 80,30" fill="${c1}" stroke="#78350f" stroke-width="3"/>
  <line x1="98" y1="18" x2="98" y2="104" stroke="${c1}" stroke-width="5" stroke-linecap="round"/>
</svg>`;
  }

  if (item.id === 'ref_2d_shadow_shinobi') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <rect width="128" height="128" fill="none"/>
  <ellipse cx="64" cy="112" rx="28" ry="7" fill="#000000" fill-opacity="0.4"/>
  <path d="M26 58 Q46 52 54 68 L30 78 Z" fill="${c1}" stroke="#1e1b4b" stroke-width="2"/>
  <path d="M42 96 L48 52 L80 52 L86 96 Z" fill="#0f172a" stroke="${c1}" stroke-width="3"/>
  <circle cx="64" cy="36" r="15" fill="#1e293b" stroke="${c1}" stroke-width="3"/>
  <rect x="52" y="31" width="24" height="8" rx="4" fill="${c2}"/>
  <line x1="22" y1="88" x2="46" y2="62" stroke="${c2}" stroke-width="4" stroke-linecap="round"/>
  <line x1="106" y1="88" x2="82" y2="62" stroke="${c2}" stroke-width="4" stroke-linecap="round"/>
</svg>`;
  }

  if (item.id === 'ref_2d_obsidian_golem') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <rect width="128" height="128" fill="none"/>
  <ellipse cx="64" cy="112" rx="36" ry="9" fill="#000000" fill-opacity="0.45"/>
  <rect x="30" y="34" width="68" height="68" rx="14" fill="${c2}" stroke="#0f172a" stroke-width="5"/>
  <rect x="20" y="44" width="18" height="44" rx="7" fill="#334155" stroke="#0f172a" stroke-width="4"/>
  <rect x="90" y="44" width="18" height="44" rx="7" fill="#334155" stroke="#0f172a" stroke-width="4"/>
  <polygon points="64,46 80,64 64,82 48,64" fill="${c1}"/>
  <rect x="44" y="24" width="40" height="12" rx="5" fill="#1e293b" stroke="${c1}" stroke-width="3"/>
</svg>`;
  }

  if (item.id === 'ref_2d_crimson_slime') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <rect width="128" height="128" fill="none"/>
  <ellipse cx="64" cy="108" rx="40" ry="10" fill="#000000" fill-opacity="0.35"/>
  <path d="M24 94 Q24 42 64 42 Q104 42 104 94 Q104 106 64 106 Q24 106 24 94 Z" fill="${c1}" stroke="#881337" stroke-width="5"/>
  <polygon points="44,42 50,20 64,34 78,20 84,42" fill="${c2}" stroke="#78350f" stroke-width="3"/>
  <circle cx="50" cy="74" r="6" fill="#0f172a"/>
  <circle cx="78" cy="74" r="6" fill="#0f172a"/>
  <circle cx="48" cy="72" r="2" fill="#ffffff"/>
  <circle cx="76" cy="72" r="2" fill="#ffffff"/>
</svg>`;
  }

  if (item.id === 'ref_2d_qolbu_wisp') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <rect width="128" height="128" fill="none"/>
  <path d="M18 52 Q42 36 50 64 Q36 80 18 52 Z" fill="#bae6fd" stroke="${c1}" stroke-width="3"/>
  <path d="M110 52 Q86 36 78 64 Q92 80 110 52 Z" fill="#bae6fd" stroke="${c1}" stroke-width="3"/>
  <circle cx="64" cy="64" r="26" fill="${c1}" fill-opacity="0.28"/>
  <circle cx="64" cy="64" r="18" fill="${c2}" stroke="${c1}" stroke-width="4"/>
  <circle cx="58" cy="62" r="3" fill="#0f172a"/>
  <circle cx="70" cy="62" r="3" fill="#0f172a"/>
</svg>`;
  }

  if (item.id === 'ref_2d_ruin_backdrop') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
  <rect width="960" height="540" fill="${c2}"/>
  <rect x="28" y="28" width="904" height="484" rx="22" fill="#172338" stroke="#334155" stroke-width="6"/>
  <g stroke="#293956" stroke-width="3" fill="none">
    <line x1="160" y1="28" x2="160" y2="512"/><line x1="320" y1="28" x2="320" y2="512"/>
    <line x1="480" y1="28" x2="480" y2="512"/><line x1="640" y1="28" x2="640" y2="512"/>
    <line x1="800" y1="28" x2="800" y2="512"/><line x1="28" y1="150" x2="932" y2="150"/>
    <line x1="28" y1="270" x2="932" y2="270"/><line x1="28" y1="390" x2="932" y2="390"/>
  </g>
  <circle cx="480" cy="270" r="120" fill="#1e293b" stroke="#f59e0b" stroke-opacity="0.4" stroke-width="4"/>
  <circle cx="96" cy="96" r="24" fill="#f59e0b" fill-opacity="0.24"/>
  <circle cx="864" cy="96" r="24" fill="#f59e0b" fill-opacity="0.24"/>
  <circle cx="96" cy="444" r="24" fill="#f59e0b" fill-opacity="0.24"/>
  <circle cx="864" cy="444" r="24" fill="#f59e0b" fill-opacity="0.24"/>
</svg>`;
  }

  if (item.id === 'ref_2d_cyber_backdrop') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
  <rect width="960" height="540" fill="${c2}"/>
  <rect x="24" y="24" width="912" height="492" rx="18" fill="#0d1526" stroke="${c1}" stroke-width="4"/>
  <g stroke="${c1}" stroke-opacity="0.22" stroke-width="2">
    <line x1="120" y1="24" x2="120" y2="516"/><line x1="240" y1="24" x2="240" y2="516"/>
    <line x1="360" y1="24" x2="360" y2="516"/><line x1="480" y1="24" x2="480" y2="516"/>
    <line x1="600" y1="24" x2="600" y2="516"/><line x1="720" y1="24" x2="720" y2="516"/>
    <line x1="840" y1="24" x2="840" y2="516"/>
    <line x1="24" y1="135" x2="936" y2="135"/><line x1="24" y1="270" x2="936" y2="270"/>
    <line x1="24" y1="405" x2="936" y2="405"/>
  </g>
  <polygon points="480,145 605,270 480,395 355,270" fill="none" stroke="#a855f7" stroke-width="4" stroke-opacity="0.55"/>
</svg>`;
  }

  if (item.id === 'ref_3d_cobble_texture') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <rect width="256" height="256" fill="#4d7c0f"/>
  <rect x="8" y="8" width="112" height="112" rx="18" fill="${c1}" stroke="#3f6212" stroke-width="4"/>
  <rect x="136" y="8" width="112" height="112" rx="18" fill="#84cc16" stroke="#3f6212" stroke-width="4"/>
  <rect x="16" y="136" width="104" height="112" rx="22" fill="${c2}" stroke="#475569" stroke-width="4"/>
  <rect x="136" y="136" width="112" height="112" rx="22" fill="#cbd5e1" stroke="#475569" stroke-width="4"/>
  <circle cx="64" cy="64" r="14" fill="#bef264" fill-opacity="0.45"/>
  <circle cx="192" cy="192" r="16" fill="#f8fafc" fill-opacity="0.35"/>
</svg>`;
  }

  if (item.id === 'ref_2d_mugen_fighter' || item.id === 'ref_2d_rival_brawler') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <rect width="128" height="128" fill="none"/>
  <ellipse cx="64" cy="112" rx="30" ry="8" fill="#000" fill-opacity="0.38"/>
  <path d="M52 38 Q22 30 14 54 L28 58 Q36 42 56 46 Z" fill="${c2}"/>
  <rect x="44" y="48" width="40" height="42" rx="8" fill="${c1}" stroke="#0f172a" stroke-width="4"/>
  <rect x="44" y="70" width="40" height="8" fill="${c2}"/>
  <line x1="50" y1="90" x2="38" y2="110" stroke="${c1}" stroke-width="10" stroke-linecap="round"/>
  <line x1="78" y1="90" x2="90" y2="110" stroke="${c1}" stroke-width="10" stroke-linecap="round"/>
  <circle cx="64" cy="34" r="15" fill="#fde68a" stroke="#0f172a" stroke-width="4"/>
  <rect x="48" y="25" width="32" height="6" rx="2" fill="${c2}"/>
  <circle cx="96" cy="60" r="11" fill="${c2}" stroke="#0f172a" stroke-width="3"/>
</svg>`;
  }

  if (item.id === 'ref_2d_racing_kart') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <rect width="128" height="128" fill="none"/>
  <rect x="26" y="44" width="16" height="14" rx="4" fill="#0f172a"/>
  <rect x="26" y="70" width="16" height="14" rx="4" fill="#0f172a"/>
  <rect x="86" y="44" width="16" height="14" rx="4" fill="#0f172a"/>
  <rect x="86" y="70" width="16" height="14" rx="4" fill="#0f172a"/>
  <rect x="18" y="40" width="92" height="48" rx="16" fill="${c1}" stroke="#0f172a" stroke-width="4"/>
  <rect x="46" y="46" width="34" height="36" rx="8" fill="#0f172a"/>
  <rect x="52" y="50" width="22" height="28" rx="6" fill="${c2}"/>
  <rect x="12" y="46" width="8" height="36" rx="3" fill="${c2}"/>
</svg>`;
  }

  if (item.id === 'ref_2d_fight_stage_backdrop') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
  <rect width="960" height="540" fill="${c2}"/>
  <rect y="220" width="960" height="200" fill="${c1}" fill-opacity="0.32"/>
  <rect x="90" y="140" width="44" height="280" fill="#292524"/>
  <rect x="826" y="140" width="44" height="280" fill="#292524"/>
  <rect y="420" width="960" height="120" fill="#1e293b"/>
  <rect y="420" width="960" height="8" fill="${c1}"/>
</svg>`;
  }

  if (item.id === 'ref_2d_circuit_backdrop') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
  <rect width="960" height="540" fill="${c2}"/>
  <rect x="110" y="90" width="740" height="360" rx="160" fill="none" stroke="${c1}" stroke-width="118"/>
  <rect x="110" y="90" width="740" height="360" rx="160" fill="none" stroke="#1f2937" stroke-width="96"/>
  <rect x="110" y="90" width="740" height="360" rx="160" fill="none" stroke="#f8fafc" stroke-opacity="0.35" stroke-width="4" stroke-dasharray="22 20"/>
  <rect x="468" y="398" width="24" height="104" fill="#ffffff"/>
</svg>`;
  }

  if (item.id === 'ref_2d_hud_vs_emblem') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <polygon points="64,10 116,40 100,114 28,114 12,40" fill="#0f172a" stroke="${c1}" stroke-width="6"/>
  <polygon points="64,22 104,46 92,102 36,102 24,46" fill="${c2}" fill-opacity="0.88"/>
  <text x="64" y="79" font-size="44" font-family="sans-serif" font-weight="900" text-anchor="middle" fill="#fef08a">VS</text>
</svg>`;
  }

  if (item.id === 'ref_2d_volcano_pagoda_art') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540">
  <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${c2}"/><stop offset="62%" stop-color="#9a3412"/><stop offset="100%" stop-color="${c1}"/></linearGradient></defs>
  <rect width="960" height="540" fill="url(#sky)"/>
  <circle cx="620" cy="210" r="96" fill="#fef08a" fill-opacity="0.88"/>
  <path d="M0 390 L220 230 L420 330 L640 190 L860 320 L960 280 L960 540 L0 540 Z" fill="#1f1235" fill-opacity="0.72"/>
  <rect x="260" y="250" width="92" height="170" fill="#140c24"/>
  <polygon points="212,262 306,220 400,262" fill="#0f071c"/>
  <polygon points="228,214 306,178 384,214" fill="#0f071c"/>
  <polygon points="248,170 306,138 364,170" fill="#0f071c"/>
  <rect x="294" y="282" width="24" height="36" rx="4" fill="#fbbf24" fill-opacity="0.85"/>
  <path d="M0 415 Q260 385 520 422 T960 408 L960 540 L0 540 Z" fill="#090d16"/>
</svg>`;
  }

  if (item.id === 'ref_2d_azure_dragon') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <rect width="128" height="128" fill="none"/>
  <path d="M18 76 Q10 34 48 42 L34 62 Q48 56 64 70 Q80 56 94 62 L80 42 Q118 34 110 76 L92 68 Q78 106 64 96 Q50 106 36 68 Z" fill="${c1}" stroke="#0f172a" stroke-width="4"/>
  <circle cx="64" cy="48" r="18" fill="#0284c7" stroke="#0f172a" stroke-width="4"/>
  <polygon points="48,36 38,14 58,32" fill="${c2}"/>
  <polygon points="80,36 90,14 70,32" fill="${c2}"/>
  <circle cx="57" cy="46" r="4" fill="#fef08a"/>
  <circle cx="71" cy="46" r="4" fill="#fef08a"/>
</svg>`;
  }

  if (item.id === 'ref_2d_phoenix_blade') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <rect width="128" height="128" fill="none"/>
  <polygon points="94,14 108,28 50,86 36,72" fill="#e2e8f0" stroke="#0f172a" stroke-width="4"/>
  <line x1="94" y1="24" x2="48" y2="70" stroke="${c2}" stroke-width="4"/>
  <path d="M24 62 L58 96 L50 104 L16 70 Z" fill="${c1}" stroke="#0f172a" stroke-width="3"/>
  <rect x="18" y="84" width="22" height="12" rx="4" transform="rotate(-45 29 90)" fill="#78350f" stroke="#0f172a" stroke-width="3"/>
  <circle cx="18" cy="108" r="7" fill="${c2}" stroke="#0f172a" stroke-width="3"/>
</svg>`;
  }

  if (item.id === 'ref_2d_tactical_crest_hud') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <polygon points="64,10 112,32 104,88 64,116 24,88 16,32" fill="${c2}" stroke="${c1}" stroke-width="6"/>
  <polygon points="64,26 94,40 88,78 64,98 40,78 34,40" fill="${c1}" fill-opacity="0.22" stroke="${c1}" stroke-width="3"/>
  <polygon points="64,42 78,64 64,86 50,64" fill="${c1}"/>
</svg>`;
  }

  if (item.id === 'ref_2d_hover_racer_art') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
  <rect width="128" height="128" fill="none"/>
  <polygon points="104,64 26,26 42,64 26,102" fill="${c1}" stroke="#0f172a" stroke-width="4"/>
  <polygon points="82,64 46,48 52,64 46,80" fill="#0f172a"/>
  <polygon points="74,64 56,56 58,64 56,72" fill="#e0f2fe"/>
  <rect x="8" y="48" width="22" height="8" rx="4" fill="${c2}"/>
  <rect x="8" y="72" width="22" height="8" rx="4" fill="${c2}"/>
</svg>`;
  }

  // Default / Obsidian Cyber-Rune texture
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <rect width="256" height="256" fill="${c2}"/>
  <rect x="6" y="6" width="116" height="116" rx="10" fill="#0f172a" stroke="${c1}" stroke-width="4"/>
  <rect x="134" y="6" width="116" height="116" rx="10" fill="#0f172a" stroke="${c1}" stroke-width="4"/>
  <rect x="6" y="134" width="116" height="116" rx="10" fill="#0f172a" stroke="#f59e0b" stroke-width="4"/>
  <rect x="134" y="134" width="116" height="116" rx="10" fill="#0f172a" stroke="${c1}" stroke-width="4"/>
  <circle cx="64" cy="64" r="12" fill="${c1}" fill-opacity="0.5"/>
  <circle cx="192" cy="192" r="12" fill="#f59e0b" fill-opacity="0.55"/>
</svg>`;
}

interface BoxPartSpec {
  cx: number;
  cy: number;
  cz: number;
  sx: number;
  sy: number;
  sz: number;
  rgba: [number, number, number, number];
  metallic?: number;
  roughness?: number;
}

function hexToRgba01(hex: string): [number, number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2) || 'ff', 16) / 255;
  const g = parseInt(clean.slice(2, 4) || 'ff', 16) / 255;
  const b = parseInt(clean.slice(4, 6) || 'ff', 16) / 255;
  return [
    Number.isFinite(r) ? r : 1,
    Number.isFinite(g) ? g : 1,
    Number.isFinite(b) ? b : 1,
    1,
  ];
}

function appendBoxGeometry(
  part: BoxPartSpec
): { positions: Float32Array; normals: Float32Array; indices: Uint16Array; min: [number, number, number]; max: [number, number, number] } {
  const hx = part.sx * 0.5;
  const hy = part.sy * 0.5;
  const hz = part.sz * 0.5;
  const { cx, cy, cz } = part;

  // 6 faces * 4 vertices = 24 vertices, 12 triangles (36 indices)
  const faces: Array<{ n: [number, number, number]; corners: Array<[number, number, number]> }> = [
    { n: [0, 0, 1], corners: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
    { n: [0, 0, -1], corners: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
    { n: [1, 0, 0], corners: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]] },
    { n: [-1, 0, 0], corners: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]] },
    { n: [0, 1, 0], corners: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]] },
    { n: [0, -1, 0], corners: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]] },
  ];

  const positions = new Float32Array(24 * 3);
  const normals = new Float32Array(24 * 3);
  const indices = new Uint16Array(36);

  let vi = 0;
  let ii = 0;
  for (let f = 0; f < 6; f++) {
    const face = faces[f]!;
    const base = f * 4;
    for (let c = 0; c < 4; c++) {
      const pt = face.corners[c]!;
      positions[vi] = cx + pt[0];
      positions[vi + 1] = cy + pt[1];
      positions[vi + 2] = cz + pt[2];
      normals[vi] = face.n[0];
      normals[vi + 1] = face.n[1];
      normals[vi + 2] = face.n[2];
      vi += 3;
    }
    indices[ii++] = base;
    indices[ii++] = base + 1;
    indices[ii++] = base + 2;
    indices[ii++] = base;
    indices[ii++] = base + 2;
    indices[ii++] = base + 3;
  }

  return {
    positions,
    normals,
    indices,
    min: [cx - hx, cy - hy, cz - hz],
    max: [cx + hx, cy + hy, cz + hz],
  };
}

function buildMultiPartGlbBytes(name: string, parts: BoxPartSpec[]): Uint8Array {
  const primChunks = parts.map((p) => ({ part: p, geo: appendBoxGeometry(p) }));

  // Total binary length: per part => pos (288B) + norm (288B) + idx (72B) = 648B (already 4-byte aligned!)
  const partByteSize = 288 + 288 + 72;
  const totalBinBytes = primChunks.length * partByteSize;
  const binBuf = new Uint8Array(totalBinBytes);

  const bufferViews: Array<{ buffer: number; byteOffset: number; byteLength: number; target: number }> = [];
  const accessors: Array<Record<string, unknown>> = [];
  const materials: Array<Record<string, unknown>> = [];
  const primitives: Array<Record<string, unknown>> = [];

  for (let i = 0; i < primChunks.length; i++) {
    const { part, geo } = primChunks[i]!;
    const baseOffset = i * partByteSize;

    binBuf.set(new Uint8Array(geo.positions.buffer), baseOffset);
    binBuf.set(new Uint8Array(geo.normals.buffer), baseOffset + 288);
    binBuf.set(new Uint8Array(geo.indices.buffer), baseOffset + 576);

    const posViewIdx = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset: baseOffset, byteLength: 288, target: 34962 });
    const normViewIdx = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset: baseOffset + 288, byteLength: 288, target: 34962 });
    const idxViewIdx = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset: baseOffset + 576, byteLength: 72, target: 34963 });

    const posAccIdx = accessors.length;
    accessors.push({
      bufferView: posViewIdx,
      componentType: 5126,
      count: 24,
      type: 'VEC3',
      min: geo.min,
      max: geo.max,
    });
    const normAccIdx = accessors.length;
    accessors.push({
      bufferView: normViewIdx,
      componentType: 5126,
      count: 24,
      type: 'VEC3',
    });
    const idxAccIdx = accessors.length;
    accessors.push({
      bufferView: idxViewIdx,
      componentType: 5123,
      count: 36,
      type: 'SCALAR',
    });

    const matIdx = materials.length;
    materials.push({
      pbrMetallicRoughness: {
        baseColorFactor: part.rgba,
        metallicFactor: part.metallic ?? 0.15,
        roughnessFactor: part.roughness ?? 0.65,
      },
    });

    primitives.push({
      attributes: { POSITION: posAccIdx, NORMAL: normAccIdx },
      indices: idxAccIdx,
      material: matIdx,
    });
  }

  const gltfJson = {
    asset: { version: '2.0', generator: 'Mungil-Engine-GLB-Synth-V7' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    meshes: [{ name, primitives }],
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: totalBinBytes }],
  };

  const jsonRaw = new TextEncoder().encode(JSON.stringify(gltfJson));
  const jsonPadLen = Math.ceil(jsonRaw.byteLength / 4) * 4;
  const binPadLen = Math.ceil(binBuf.byteLength / 4) * 4;
  const totalLen = 12 + 8 + jsonPadLen + 8 + binPadLen;

  const out = new Uint8Array(totalLen);
  const view = new DataView(out.buffer);
  // Header: glTF magic + version 2 + totalLen
  out[0] = 0x67;
  out[1] = 0x6c;
  out[2] = 0x54;
  out[3] = 0x46;
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLen, true);

  // Chunk 0: JSON
  view.setUint32(12, jsonPadLen, true);
  view.setUint32(16, 0x4e4f534a, true);
  out.set(jsonRaw, 20);
  for (let i = jsonRaw.byteLength; i < jsonPadLen; i++) {
    out[20 + i] = 0x20;
  }

  // Chunk 1: BIN
  const binHeaderOffset = 20 + jsonPadLen;
  view.setUint32(binHeaderOffset, binPadLen, true);
  view.setUint32(binHeaderOffset + 4, 0x004e4942, true);
  out.set(binBuf, binHeaderOffset + 8);

  return out;
}

function buildGlbForReference(item: AssetReferenceItem): Uint8Array {
  const c1 = hexToRgba01(item.accentHex);
  const c2 = hexToRgba01(item.secondaryHex);
  const dark: [number, number, number, number] = [0.18, 0.22, 0.3, 1];
  const steel: [number, number, number, number] = [0.82, 0.86, 0.92, 1];

  if (item.id === 'ref_3d_obelisk_prop_glb') {
    return buildMultiPartGlbBytes(item.id, [
      { cx: 0, cy: 0.2, cz: 0, sx: 1.3, sy: 0.4, sz: 1.3, rgba: c2, roughness: 0.85 },
      { cx: 0, cy: 1.0, cz: 0, sx: 0.72, sy: 1.25, sz: 0.72, rgba: dark, roughness: 0.7 },
      { cx: 0, cy: 1.95, cz: 0, sx: 0.5, sy: 0.65, sz: 0.5, rgba: c1, metallic: 0.45, roughness: 0.25 },
      { cx: 0, cy: 2.38, cz: 0, sx: 0.24, sy: 0.28, sz: 0.24, rgba: steel, metallic: 0.7, roughness: 0.2 },
    ]);
  }

  if (item.id === 'ref_3d_crate_prop_glb') {
    return buildMultiPartGlbBytes(item.id, [
      { cx: 0, cy: 0.42, cz: 0, sx: 1.1, sy: 0.84, sz: 1.1, rgba: c1, roughness: 0.78 },
      { cx: 0.25, cy: 1.1, cz: 0.1, sx: 0.68, sy: 0.55, sz: 0.68, rgba: dark, roughness: 0.72 },
      { cx: -0.35, cy: 1.02, cz: -0.2, sx: 0.28, sy: 0.38, sz: 0.28, rgba: c2, roughness: 0.28 },
      { cx: -0.35, cy: 1.25, cz: -0.2, sx: 0.34, sy: 0.1, sz: 0.34, rgba: dark, metallic: 0.4 },
    ]);
  }

  if (item.id === 'ref_3d_dungeon_crystal_glb') {
    return buildMultiPartGlbBytes(item.id, [
      { cx: 0, cy: 0.18, cz: 0, sx: 1.35, sy: 0.36, sz: 1.35, rgba: c2, roughness: 0.85 },
      { cx: 0, cy: 0.78, cz: 0, sx: 0.86, sy: 0.84, sz: 0.86, rgba: dark, roughness: 0.75 },
      { cx: 0, cy: 1.68, cz: 0, sx: 0.44, sy: 0.78, sz: 0.44, rgba: c1, metallic: 0.5, roughness: 0.22 },
      { cx: 0, cy: 2.25, cz: 0, sx: 0.22, sy: 0.26, sz: 0.22, rgba: steel, metallic: 0.75, roughness: 0.18 },
    ]);
  }

  if (item.id === 'ref_3d_turbo_vehicle_glb') {
    return buildMultiPartGlbBytes(item.id, [
      { cx: 0, cy: 0.38, cz: 0, sx: 1.4, sy: 0.42, sz: 2.4, rgba: c1, metallic: 0.55, roughness: 0.35 },
      { cx: 0, cy: 0.72, cz: -0.15, sx: 1.05, sy: 0.38, sz: 1.15, rgba: dark, metallic: 0.4, roughness: 0.2 },
      { cx: 0, cy: 0.84, cz: -1.1, sx: 1.45, sy: 0.12, sz: 0.32, rgba: c2, metallic: 0.35, roughness: 0.3 },
      { cx: -0.78, cy: 0.28, cz: 0.78, sx: 0.32, sy: 0.52, sz: 0.52, rgba: dark, roughness: 0.88 },
      { cx: 0.78, cy: 0.28, cz: 0.78, sx: 0.32, sy: 0.52, sz: 0.52, rgba: dark, roughness: 0.88 },
      { cx: -0.78, cy: 0.28, cz: -0.78, sx: 0.34, sy: 0.56, sz: 0.56, rgba: dark, roughness: 0.88 },
      { cx: 0.78, cy: 0.28, cz: -0.78, sx: 0.34, sy: 0.56, sz: 0.56, rgba: dark, roughness: 0.88 },
    ]);
  }

  if (item.id === 'ref_3d_pagoda_shrine_glb') {
    return buildMultiPartGlbBytes(item.id, [
      { cx: 0, cy: 0.2, cz: 0, sx: 2.2, sy: 0.4, sz: 2.2, rgba: dark, roughness: 0.86 },
      { cx: 0, cy: 0.9, cz: 0, sx: 1.4, sy: 1.0, sz: 1.4, rgba: c1, roughness: 0.75 },
      { cx: 0, cy: 1.5, cz: 0, sx: 2.05, sy: 0.26, sz: 2.05, rgba: c2, roughness: 0.55 },
      { cx: 0, cy: 2.1, cz: 0, sx: 0.95, sy: 0.95, sz: 0.95, rgba: c1, roughness: 0.72 },
      { cx: 0, cy: 2.68, cz: 0, sx: 1.45, sy: 0.22, sz: 1.45, rgba: c2, roughness: 0.52 },
    ]);
  }

  // Humanoid/Mech 6-part rig (legs, torso, pack, head, visor/crest, weapon/staff)
  return buildMultiPartGlbBytes(item.id, [
    { cx: -0.18, cy: 0.32, cz: 0, sx: 0.26, sy: 0.64, sz: 0.28, rgba: dark, roughness: 0.8 },
    { cx: 0.18, cy: 0.32, cz: 0, sx: 0.26, sy: 0.64, sz: 0.28, rgba: dark, roughness: 0.8 },
    { cx: 0, cy: 1.0, cz: 0, sx: 0.7, sy: 0.72, sz: 0.42, rgba: c1, metallic: 0.25, roughness: 0.55 },
    { cx: 0, cy: 1.6, cz: 0, sx: 0.46, sy: 0.46, sz: 0.46, rgba: steel, metallic: 0.35, roughness: 0.45 },
    { cx: 0, cy: 1.88, cz: 0.05, sx: 0.54, sy: 0.16, sz: 0.56, rgba: c2, metallic: 0.35, roughness: 0.35 },
    { cx: 0.52, cy: 1.08, cz: 0.28, sx: 0.14, sy: 0.16, sz: 1.05, rgba: c2, metallic: 0.65, roughness: 0.25 },
  ]);
}

function buildWavForReference(item: AssetReferenceItem): Uint8Array {
  const sampleRate = 11025;
  const isBgm = item.slotId === 'audio_bgm';
  const durationSec = isBgm ? (item.id === 'ref_audio_cyber_bgm' || item.id === 'ref_audio_bytebeat_cosmic' ? 3.2 : 4.0) : item.id === 'ref_audio_chime_sfx' ? 0.28 : 0.22;
  const numSamples = Math.max(512, Math.floor(sampleRate * durationSec));
  const dataBytes = numSamples * 2;
  const buf = new Uint8Array(44 + dataBytes);
  const view = new DataView(buf.buffer);

  const writeStr = (off: number, str: string) => {
    for (let i = 0; i < str.length; i++) buf[off + i] = str.charCodeAt(i);
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk
  view.setUint16(20, 1, true); // Linear PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  const pentatonic = item.id === 'ref_audio_cyber_bgm'
    ? [220, 261.63, 293.66, 329.63, 392, 440, 329.63, 293.66]
    : [261.63, 329.63, 392.0, 523.25, 440.0, 392.0, 329.63, 293.66];

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;
    if (item.id === 'ref_audio_gamelan_bgm') {
      const slendro = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 440.0, 329.63];
      const stepDur = durationSec / 12;
      const stepIdx = Math.floor(t / stepDur) % slendro.length;
      const localT = t % stepDur;
      const freq = slendro[stepIdx]!;
      const env = Math.exp(-localT * 5.2);
      const metal = Math.sin(2 * Math.PI * freq * t) * 0.5 + Math.sin(2 * Math.PI * freq * 2.756 * t) * 0.28 * Math.exp(-localT * 9.5);
      const gongPhase = t % (durationSec / 2);
      const gong = Math.sin(2 * Math.PI * 110 * t) * (1 + 0.18 * Math.sin(2 * Math.PI * 4.5 * t)) * Math.exp(-gongPhase * 1.4) * 0.36;
      sample = metal * env * 0.72 + gong;
    } else if (item.id === 'ref_audio_dnb_boss_bgm') {
      const stepDur = durationSec / 16;
      const step = Math.floor(t / stepDur);
      const localT = t % stepDur;
      const notes = [110, 110, 130.81, 110, 146.83, 110, 164.81, 146.83];
      const f = notes[step % notes.length]!;
      const reese = Math.tanh((Math.sin(2 * Math.PI * f * t) + Math.sin(2 * Math.PI * f * 1.015 * t)) * 1.6) * 0.34;
      const kickHits = step % 8 === 0 || step % 8 === 5;
      const kick = kickHits ? Math.sin(2 * Math.PI * (140 * Math.exp(-localT * 28) + 48) * localT) * Math.exp(-localT * 18) * 0.55 : 0;
      const snare = step % 4 === 2 ? (((Math.sin(i * 19.3) * 43758.5) % 1) * Math.exp(-localT * 22) * 0.32) : 0;
      sample = reese * (0.65 + 0.35 * Math.sin(Math.PI * 2 * t)) + kick + snare;
    } else if (item.id === 'ref_audio_bytebeat_cosmic') {
      const n = Math.floor((i * 8000) / sampleRate);
      const rawByte = ((n * ((n >> 8) | (n >> 9)) & 46 & (n >> 8)) ^ ((n & (n >> 13)) | (n >> 6))) & 0xff;
      const edgeFade = Math.min(1, i / 128, (numSamples - 1 - i) / 128);
      sample = ((rawByte - 128) / 128) * 0.65 * edgeFade;
    } else if (isBgm) {
      const stepIdx = Math.floor((t / durationSec) * 8) % pentatonic.length;
      const noteFreq = pentatonic[stepIdx]!;
      const bassFreq = noteFreq * 0.5;
      const stepDur = durationSec / 8;
      const localT = t % stepDur;
      const env = Math.exp(-localT * 4.5) * 0.45 + 0.15;
      const lead = item.id === 'ref_audio_cyber_bgm'
        ? Math.tanh(Math.sin(2 * Math.PI * noteFreq * t) * 2.2)
        : Math.sin(2 * Math.PI * noteFreq * t);
      const bass = Math.sin(2 * Math.PI * bassFreq * t) * 0.45;
      sample = (lead * 0.4 + bass) * env;
    } else if (item.id === 'ref_audio_chime_sfx') {
      const f = t < 0.11 ? 660 : t < 0.2 ? 880 : 1174.66;
      const env = Math.max(0, 1 - t / durationSec);
      sample = Math.sin(2 * Math.PI * f * t) * env * 0.65;
    } else if (item.id === 'ref_audio_fight_impact_sfx') {
      const f = Math.max(58, 220 - t * 680);
      const env = Math.exp(-t * 16);
      const noise = ((Math.sin(i * 19.313) * 43758.5453) % 1) * 0.35;
      sample = (Math.tanh(Math.sin(2 * Math.PI * f * t) * 2.5) * 0.72 + noise) * env;
    } else if (item.id === 'ref_audio_racing_turbo_sfx') {
      const f = 190 + t * 1450;
      const env = Math.sin(Math.min(1, t / Math.max(0.05, durationSec)) * Math.PI);
      const hiss = ((Math.sin(i * 11.719) * 19341.22) % 1) * 0.22;
      sample = (Math.sin(2 * Math.PI * f * t) * 0.52 + hiss) * env * 0.8;
    } else {
      // Radiant blade slash sweep + gentle noise
      const f = 920 - t * 2600;
      const env = Math.exp(-t * 14);
      const pseudoNoise = ((Math.sin(i * 12.9898) * 43758.5453) % 1) * 0.25;
      sample = (Math.sin(2 * Math.PI * Math.max(140, f) * t) * 0.75 + pseudoNoise) * env;
    }
    const clamped = Math.max(-0.95, Math.min(0.95, sample));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  return buf;
}

export interface SynthesizedReferenceOutput {
  item: AssetReferenceItem;
  bytes: Uint8Array;
  mime: string;
  inspected: InspectedAssetMeta;
  gltfPreflight?: GltfPreflightReport;
  previewSvgDataUrl?: string;
}

export function getReferencePreviewSvgDataUrl(item: AssetReferenceItem): string {
  if (item.formatLabel === 'SVG') {
    const markup = buildSvgMarkupForReference(item);
    return `data:image/svg+xml;utf8,${encodeURIComponent(markup)}`;
  }
  if (item.formatLabel === 'GLB 2.0') {
    const thumb = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
  <rect width="96" height="96" rx="16" fill="#080c14"/>
  <polygon points="48,14 78,32 78,64 48,82 18,64 18,32" fill="${item.accentHex}" fill-opacity="0.22" stroke="${item.accentHex}" stroke-width="3"/>
  <polyline points="18,32 48,50 78,32" fill="none" stroke="${item.secondaryHex}" stroke-width="2.5"/>
  <line x1="48" y1="50" x2="48" y2="82" stroke="${item.secondaryHex}" stroke-width="2.5"/>
</svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(thumb)}`;
  }
  const waveThumb = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
  <rect width="96" height="96" rx="16" fill="#080c14"/>
  <rect x="18" y="38" width="8" height="20" rx="4" fill="${item.accentHex}"/>
  <rect x="31" y="24" width="8" height="48" rx="4" fill="${item.secondaryHex}"/>
  <rect x="44" y="16" width="8" height="64" rx="4" fill="${item.accentHex}"/>
  <rect x="57" y="28" width="8" height="40" rx="4" fill="${item.secondaryHex}"/>
  <rect x="70" y="36" width="8" height="24" rx="4" fill="${item.accentHex}"/>
</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(waveThumb)}`;
}

export function synthesizeReferenceAssetBytes(refId: string): SynthesizedReferenceOutput {
  const item = ASSET_REFERENCE_CATALOG.find((r) => r.id === refId);
  if (!item) {
    throw new Error(`UNKNOWN_ASSET_REFERENCE:${refId}`);
  }

  let bytes: Uint8Array;
  let mime: string;
  if (item.formatLabel === 'SVG') {
    bytes = new TextEncoder().encode(buildSvgMarkupForReference(item));
    mime = 'image/svg+xml';
  } else if (item.formatLabel === 'GLB 2.0') {
    bytes = buildGlbForReference(item);
    mime = 'model/gltf-binary';
  } else {
    bytes = buildWavForReference(item);
    mime = 'audio/wav';
  }

  const inspected = inspectAssetBytes(bytes, item.filename);
  if (!inspected.ok) {
    throw new Error(`REFERENCE_INSPECTION_FAILED:${inspected.error}`);
  }

  let gltfPreflight: GltfPreflightReport | undefined;
  if (item.formatLabel === 'GLB 2.0') {
    gltfPreflight = preflightGltf(bytes);
    if (!gltfPreflight.ok) {
      throw new Error(`REFERENCE_GLB_PREFLIGHT_FAILED:${gltfPreflight.issues[0]?.code || 'INVALID'}`);
    }
  }

  return {
    item,
    bytes,
    mime,
    inspected: inspected.asset,
    gltfPreflight,
    previewSvgDataUrl: item.formatLabel === 'SVG' ? getReferencePreviewSvgDataUrl(item) : undefined,
  };
}

export async function synthesizeAndApplyReferenceAsset(
  refId: string,
  targetSlotOverride?: LiveGameplaySlotId
): Promise<
  | {
      ok: true;
      item: AssetReferenceItem;
      asset: InspectedAssetMeta;
      slotApplied: LiveGameplaySlotId;
      triangleCount?: number;
    }
  | { ok: false; error: string }
> {
  try {
    const built = synthesizeReferenceAssetBytes(refId);
    const targetSlot = targetSlotOverride ?? built.item.slotId;
    const isolatedBytes = new Uint8Array(built.bytes);
    const file = new File([isolatedBytes], built.item.filename, { type: built.mime });
    const res = await liveAssetBridge.importAndBindFile(file, targetSlot);
    if (!res.ok) return res;
    return {
      ok: true,
      item: built.item,
      asset: res.asset,
      slotApplied: res.slotApplied ?? targetSlot,
      triangleCount: res.triangleCount,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'SYNTHESIS_FAILED',
    };
  }
}
