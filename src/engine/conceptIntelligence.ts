import { computeChecksum } from './bytecode.ts';
import { truncateCodePoints, uniqueItems as unique } from './runtime/core.ts';

export const CONCEPT_SCHEMA_VERSION = '1.0' as const;
export const MAX_CONCEPT_PROMPT_LENGTH = 4000;

export type ConceptIntent = 'game' | 'character' | 'hybrid' | 'unknown';
export type ConceptDimension = '2D' | '2.5D' | '3D';

export interface ConceptSignal {
  id: string;
  label: string;
  matchedTerms: string[];
}

export interface ConceptConstraints {
  platforms: string[];
  dimensions: ConceptDimension[];
  offlineRequired: boolean | null;
  targetFps: number | null;
}

export interface ConceptAnalysis {
  schemaVersion: typeof CONCEPT_SCHEMA_VERSION;
  sourcePrompt: string;
  sourceTruncated: boolean;
  normalizedPrompt: string;
  intent: ConceptIntent;
  signals: {
    game: ConceptSignal[];
    character: ConceptSignal[];
    genre: ConceptSignal[];
    visualStyle: ConceptSignal[];
    mechanics: ConceptSignal[];
  };
  constraints: ConceptConstraints;
  ambiguities: string[];
  conflicts: string[];
  missingInformation: string[];
  completenessScore: number;
  qualityScore: number;
  checksum: string;
}

type LexiconEntry = { id: string; label: string; terms: string[] };

const GAME_TERMS: LexiconEntry[] = [
  { id: 'gameplay', label: 'Gameplay', terms: ['gameplay', 'permainan', 'game', 'video game'] },
  { id: 'world', label: 'World and environment', terms: ['world', 'dunia', 'environment', 'lingkungan', 'map', 'level', 'open world'] },
  { id: 'quest', label: 'Quest and narrative', terms: ['quest', 'misi', 'mission', 'cerita', 'story', 'narrative', 'dialogue', 'dialog'] },
  { id: 'combat', label: 'Combat', terms: ['combat', 'pertarungan', 'battle', 'boss', 'musuh', 'enemy'] },
  { id: 'progression', label: 'Progression', terms: ['progression', 'level up', 'skill tree', 'upgrade', 'crafting', 'survival'] },
];

const CHARACTER_TERMS: LexiconEntry[] = [
  { id: 'character', label: 'Character', terms: ['character', 'karakter', 'tokoh', 'hero', 'pahlawan', 'protagonis', 'antagonis', 'pendekar', 'gadis', 'ksatria', 'kesatria', 'prajurit', 'petualang', 'penyihir', 'penjaga', 'raja', 'ratu', 'putri', 'pangeran', 'warrior', 'guardian', 'fighter', 'mage', 'wizard', 'adventurer'] },
  { id: 'humanoid', label: 'Humanoid', terms: ['humanoid', 'manusia', 'human', 'robot', 'cyborg'] },
  { id: 'creature', label: 'Creature', terms: ['creature', 'makhluk', 'monster', 'beast', 'hewan', 'dragon', 'naga'] },
  { id: 'npc', label: 'NPC and companion', terms: ['npc', 'companion', 'pendamping', 'ally', 'teman', 'villager', 'penduduk'] },
  { id: 'equipment', label: 'Equipment and costume', terms: ['armor', 'zirah', 'costume', 'kostum', 'outfit', 'pakaian', 'weapon', 'senjata', 'sword', 'pedang', 'jubah', 'berjubah', 'kuncir', 'ponytail', 'cape', 'robe', 'helm', 'perisai', 'tombak', 'busur', 'tongkat', 'lentera', 'lantern'] },
];

const GENRE_TERMS: LexiconEntry[] = [
  { id: 'action_rpg', label: 'Action RPG', terms: ['action rpg', 'rpg', 'role playing'] },
  { id: 'platformer', label: 'Platformer', terms: ['platformer', 'platform'] },
  { id: 'shooter', label: 'Shooter', terms: ['shooter', 'first-person shooter', 'first person shooter', 'third-person shooter', 'third person shooter', 'tembak'] },
  { id: 'strategy', label: 'Strategy', terms: ['strategy', 'strategi', 'tactical', 'taktik'] },
  { id: 'simulation', label: 'Simulation', terms: ['simulation', 'simulasi', 'sandbox', 'management'] },
  { id: 'horror', label: 'Horror', terms: ['horror', 'horor', 'survival horror'] },
  { id: 'metroidvania', label: 'Metroidvania', terms: ['metroidvania'] },
  { id: 'roguelike', label: 'Roguelike / roguelite', terms: ['roguelike', 'roguelite', 'rogue-like', 'rogue-lite'] },
  { id: 'adventure', label: 'Adventure', terms: ['adventure', 'petualangan'] },
  { id: 'rhythm', label: 'Rhythm', terms: ['rhythm', 'ritme', 'music game', 'game musik'] },
  { id: 'tower_defense', label: 'Tower defense', terms: ['tower defense', 'tower defence'] },
  { id: 'racing', label: 'Racing', terms: ['racing', 'balap', 'kart racing', 'drift'] },
  { id: 'puzzle', label: 'Puzzle', terms: ['puzzle', 'teka-teki', 'teka teki', 'sokoban'] },
  { id: 'fighting', label: 'Fighting / Brawler', terms: ['fighting game', 'arena brawler', 'brawler', 'beat em up'] },
  { id: 'survival', label: 'Survival', terms: ['survival', 'bertahan hidup'] },
  { id: 'harvest', label: 'Harvest / Farming', terms: ['farming', 'berkebun', 'harvest game', 'farm sim'] },
];

const STYLE_TERMS: LexiconEntry[] = [
  { id: 'pixel_art', label: 'Pixel art', terms: ['pixel art', 'pixel-art', 'pixel'] },
  { id: 'retro', label: 'Retro 8-bit', terms: ['8-bit', '8 bit', '16-bit', 'retro arcade', 'chiptune'] },
  { id: 'anime', label: 'Anime', terms: ['anime', 'manga', 'cel shading', 'cel-shaded'] },
  { id: 'clay', label: 'Clay pastel', terms: ['claymation', 'clay style', 'clay', 'pastel'] },
  { id: 'low_poly', label: 'Low-poly 3D', terms: ['low poly', 'low-poly', 'lowpoly'] },
  { id: 'realistic', label: 'Realistic', terms: ['realistic', 'realistis', 'photorealistic', 'pbr'] },
  { id: 'watercolor', label: 'Watercolor', terms: ['watercolor', 'cat air'] },
  { id: 'gothic', label: 'Dark Gothic', terms: ['gothic', 'dark fantasy', 'gelap gotik'] },
  { id: 'cyberpunk', label: 'Cyberpunk', terms: ['cyberpunk', 'neon'] },
  { id: 'isometric', label: 'Isometric', terms: ['isometric', 'isometrik'] },
  { id: 'raycast', label: 'Retro raycast', terms: ['raycast', 'pseudo-3d', 'pseudo 3d'] },
  { id: 'flat_vector', label: 'Flat vector', terms: ['flat vector', 'minimalist vector', 'vector art'] },
  { id: 'stylized', label: 'Stylized', terms: ['stylized', 'stylised', 'semi-realistic', 'semi realistic', 'kartun', 'cartoon', 'hand-painted', 'hand painted', 'gaya anime'] },
];

const MECHANIC_TERMS: LexiconEntry[] = [
  { id: 'movement', label: 'Movement', terms: ['movement', 'gerakan', 'dash', 'lompatan', 'jump', 'parkour'] },
  { id: 'combat', label: 'Combat mechanics', terms: ['attack', 'serangan', 'parry', 'dodge', 'menghindar', 'combo', 'skill', 'ability'] },
  { id: 'ai', label: 'AI behavior', terms: ['ai', 'artificial intelligence', 'behavior tree', 'fsm', 'perilaku', 'pathfinding'] },
  { id: 'interaction', label: 'Interaction', terms: ['interaction', 'interaksi', 'dialogue', 'dialog', 'interact'] },
  { id: 'cooperative', label: 'Multiplayer/co-op', terms: ['multiplayer', 'co-op', 'coop', 'online', 'local co-op'] },
  { id: 'exploration', label: 'Exploration', terms: ['exploration', 'explore', 'eksplorasi', 'menjelajah'] },
  { id: 'stealth', label: 'Stealth', terms: ['stealth', 'menyelinap', 'sneak'] },
  { id: 'inventory', label: 'Inventory and crafting', terms: ['inventory', 'inventori', 'crafting', 'kerajinan'] },
];

const PLATFORM_TERMS: Array<{ term: string; platform: string }> = [
  { term: 'android', platform: 'android' },
  { term: 'web', platform: 'web' },
  { term: 'browser', platform: 'web' },
  { term: 'desktop', platform: 'desktop' },
  { term: 'windows', platform: 'windows' },
  { term: 'linux', platform: 'linux' },
  { term: 'macos', platform: 'macos' },
  { term: 'mac os', platform: 'macos' },
  { term: 'ios', platform: 'ios' },
  { term: 'iphone', platform: 'ios' },
  { term: 'console', platform: 'console' },
  { term: 'playstation', platform: 'playstation' },
  { term: 'xbox', platform: 'xbox' },
  { term: 'nintendo switch', platform: 'switch' },
];

function matchSignals(prompt: string, entries: LexiconEntry[]): ConceptSignal[] {
  return entries.flatMap((entry) => {
    const matchedTerms = entry.terms.filter((term) => {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}([^\\p{L}\\p{N}]|$)`, 'iu').test(prompt);
    });
    return matchedTerms.length > 0 ? [{ id: entry.id, label: entry.label, matchedTerms }] : [];
  });
}

function scoreCompleteness(input: {
  prompt: string;
  intent: ConceptIntent;
  gameSignals: ConceptSignal[];
  characterSignals: ConceptSignal[];
  genreSignals: ConceptSignal[];
  styleSignals: ConceptSignal[];
  mechanicSignals: ConceptSignal[];
  platforms: string[];
}): number {
  const checks = [
    input.prompt.trim().length >= 12,
    input.intent !== 'unknown',
    input.platforms.length > 0,
  ];
  if (input.intent === 'game' || input.intent === 'hybrid') {
    checks.push(input.gameSignals.length > 0, input.genreSignals.length > 0, input.mechanicSignals.length > 0);
  }
  if (input.intent === 'character' || input.intent === 'hybrid') {
    checks.push(input.characterSignals.length > 0, input.styleSignals.length > 0);
  }
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

/**
 * Deterministic, offline-first prompt analysis. This is a transparent heuristic compiler,
 * not an LLM: it never invents missing facts and reports uncertainty explicitly.
 */
function exceedsCodePointLimit(value: string, maxCodePoints: number): boolean {
  if (value.length <= maxCodePoints) return false;
  let count = 0;
  for (const _codePoint of value) {
    count += 1;
    if (count > maxCodePoints) return true;
  }
  return false;
}

export function analyzeConceptPrompt(rawPrompt: string): ConceptAnalysis {
  const input = typeof rawPrompt === 'string' ? rawPrompt : '';
  const sourceTruncated = exceedsCodePointLimit(input, MAX_CONCEPT_PROMPT_LENGTH);
  const sourcePrompt = truncateCodePoints(input, MAX_CONCEPT_PROMPT_LENGTH);
  const normalizedPrompt = sourcePrompt.normalize('NFKC').trim().replace(/\s+/g, ' ');
  const boundedPrompt = truncateCodePoints(normalizedPrompt, MAX_CONCEPT_PROMPT_LENGTH);
  const game = matchSignals(boundedPrompt, GAME_TERMS);
  const character = matchSignals(boundedPrompt, CHARACTER_TERMS);
  const genre = matchSignals(boundedPrompt, GENRE_TERMS);
  const visualStyle = matchSignals(boundedPrompt, STYLE_TERMS);
  const mechanics = matchSignals(boundedPrompt, MECHANIC_TERMS);

  const characterScore = character.length;
  const gameScore = game.length + (characterScore === 0 ? genre.length + mechanics.length : 0);
  const intent: ConceptIntent =
    gameScore > 0 && characterScore > 0 ? 'hybrid' :
      gameScore > 0 ? 'game' :
        characterScore > 0 ? 'character' : 'unknown';

  const platforms = unique(PLATFORM_TERMS.filter(({ term }) => new RegExp(`\\b${term}\\b`, 'i').test(boundedPrompt)).map(({ platform }) => platform));
  const dimensions: ConceptDimension[] = [];
  if (/\b2d\b/i.test(boundedPrompt)) dimensions.push('2D');
  if (/\b2[.,]5d\b/i.test(boundedPrompt)) dimensions.push('2.5D');
  if (/\b3d\b/i.test(boundedPrompt)) dimensions.push('3D');

  const fpsMatch = boundedPrompt.match(/\b(24|30|60|90|120|144|165|240)\s*fps\b/i);
  const offlineRequired = /\boffline\b|tanpa internet|tanpa koneksi/i.test(boundedPrompt)
    ? true
    : /\bonline only\b|wajib online|always online/i.test(boundedPrompt) ? false : null;

  const ambiguities: string[] = [];
  const conflicts: string[] = [];
  const missingInformation: string[] = [];
  if (intent === 'unknown') ambiguities.push('Prompt belum cukup jelas untuk mengidentifikasi apakah yang diminta game atau karakter.');
  if (dimensions.length > 1) conflicts.push(`Beberapa dimensi disebut bersamaan: ${dimensions.join(', ')}. Tentukan apakah ini target multi-output atau konflik.`);
  if (/\b(offline|tanpa internet)\b/i.test(boundedPrompt) && /\b(online only|wajib online|always online)\b/i.test(boundedPrompt)) {
    conflicts.push('Persyaratan offline dan online-only saling bertentangan.');
  }
  if (intent === 'game' || intent === 'hybrid') {
    if (genre.length === 0) missingInformation.push('Genre atau bentuk pengalaman permainan.');
    if (mechanics.length === 0) missingInformation.push('Core gameplay mechanic atau interaction.');
  }
  if (intent === 'character' || intent === 'hybrid') {
    if (visualStyle.length === 0) missingInformation.push('Visual style atau art direction karakter.');
    if (character.length === 0) missingInformation.push('Tipe atau peran karakter.');
  }
  if (platforms.length === 0) missingInformation.push('Target platform belum ditentukan; gunakan default proyek hanya jika telah dikonfirmasi.');

  const completenessScore = scoreCompleteness({
    prompt: boundedPrompt, intent, gameSignals: game, characterSignals: character,
    genreSignals: genre, styleSignals: visualStyle, mechanicSignals: mechanics, platforms,
  });
  const qualityScore = Math.max(0, Math.min(100, completenessScore - conflicts.length * 20 - ambiguities.length * 8));
  const checksum = computeChecksum(JSON.stringify({
    schemaVersion: CONCEPT_SCHEMA_VERSION,
    normalizedPrompt: boundedPrompt,
    sourceTruncated,
    intent,
    signals: { game, character, genre, visualStyle, mechanics },
    constraints: {
      platforms,
      dimensions,
      offlineRequired,
      targetFps: fpsMatch ? Number(fpsMatch[1]) : null,
    },
    ambiguities,
    conflicts,
    missingInformation,
    completenessScore,
    qualityScore,
  }));

  return {
    schemaVersion: CONCEPT_SCHEMA_VERSION,
    sourcePrompt,
    sourceTruncated,
    normalizedPrompt: boundedPrompt,
    intent,
    signals: { game, character, genre, visualStyle, mechanics },
    constraints: {
      platforms,
      dimensions,
      offlineRequired,
      targetFps: fpsMatch ? Number(fpsMatch[1]) : null,
    },
    ambiguities,
    conflicts,
    missingInformation,
    completenessScore,
    qualityScore,
    checksum,
  };
}
