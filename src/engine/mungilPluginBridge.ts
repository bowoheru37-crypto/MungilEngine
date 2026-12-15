/**
 * Mungil Plugin Bridge & Local Knowledge AI Router
 * Maps natural-language game prompts to native Zero-Key ecosystem adapters & MCP capabilities.
 */

export interface PluginAdapterRoute {
  id: string;
  handle: string;
  freeReplacement: string;
  engineFamily: string;
  capability: string;
}

export interface PluginProviderRoute {
  id: string;
  name: string;
  mode: 'local-zero-key' | 'hybrid-gemini';
  offlineReady: boolean;
}

export interface LocalKnowledgeRouteResult {
  prompt: string;
  recommendedAdapter: PluginAdapterRoute;
  recommendedProvider: PluginProviderRoute;
  matchedTags: string[];
  notes: string;
}

const ADAPTER_CATALOG: ReadonlyArray<{
  keywords: RegExp;
  adapter: PluginAdapterRoute;
  tags: string[];
}> = [
  {
    keywords: /(3d|unreal|lowpoly|glsl|mesh|citadel|knight|first person|third person)/i,
    adapter: {
      id: 'qolbu-space3d-webgl2',
      handle: 'mcp://mungil/qolbu-space3d',
      freeReplacement: 'Mungil Qolbu Space3D + WebGL2 Forward Mobile',
      engineFamily: 'Unreal / Godot / Unity 3D',
      capability: '44k tri budget, <=35 draw calls, OBJ/GLB LOD0-LOD2 decimation',
    },
    tags: ['3d', 'webgl2', 'itel-a70', 'lod'],
  },
  {
    keywords: /(isometric|iso|tile|tactical|dungeon|rpg|quest)/i,
    adapter: {
      id: 'isometric-tile-rpg-bridge',
      handle: 'mcp://mungil/iso-rpg-core',
      freeReplacement: 'Mungil Iso + RPG Event Sheet Core',
      engineFamily: 'RPG Maker / Tiled / Godot',
      capability: 'Depth-sorted isometric projection + switch/quest state machine',
    },
    tags: ['isometric', 'rpg', 'tiled'],
  },
  {
    keywords: /(cyberpunk|neon|synth|pixel|sprite|fight|combo|mugen|ninja)/i,
    adapter: {
      id: 'loomis-pixel-mugen-bridge',
      handle: 'mcp://mungil/pixel-sprite-forge',
      freeReplacement: 'Mungil Loomis Pixel Sprite Forge (Zero-Key)',
      engineFamily: 'M.U.G.E.N / LÖVE2D / Cocos',
      capability: 'Palette-locked 32x32 procedural sprites, CLSN hitboxes, 30 FPS Zero-GC',
    },
    tags: ['pixel', 'sprite', 'mugen', 'zero-gc'],
  },
  {
    keywords: /(story|dialog|dialogue|visual novel|renpy|choice)/i,
    adapter: {
      id: 'renpy-narrative-fsm',
      handle: 'mcp://mungil/narrative-fsm',
      freeReplacement: 'Mungil Branching Narrative & Snapshot Core',
      engineFamily: "Ren'Py / Ink",
      capability: 'Sub-KB rollback snapshots and localization-ready dialogue tree',
    },
    tags: ['narrative', 'renpy', 'offline'],
  },
];

const DEFAULT_ADAPTER: PluginAdapterRoute = {
  id: 'mungil-unified-25d',
  handle: 'mcp://mungil/unified-runtime-v7',
  freeReplacement: 'Mungil Unified 2D/2.5D/3D Runtime',
  engineFamily: 'Mungil 8-Engine Fusion',
  capability: 'Adaptive T0-T4 runtime, MPAK7 binary cache, deterministic 15Hz AI',
};

export function routeWithLocalKnowledgeAi(prompt: string): LocalKnowledgeRouteResult {
  const cleanPrompt = (prompt || '').trim() || 'side scrolling pixel rpg';
  const match = ADAPTER_CATALOG.find((entry) => entry.keywords.test(cleanPrompt));
  const adapter = match?.adapter ?? DEFAULT_ADAPTER;
  const matchedTags = match?.tags ?? ['adaptive', 'zero-gc', 'itel-a70'];

  return {
    prompt: cleanPrompt,
    recommendedAdapter: adapter,
    recommendedProvider: {
      id: 'local-qolbu-knowledge',
      name: 'Local Qolbu Knowledge Engine (Offline Free)',
      mode: 'local-zero-key',
      offlineReady: true,
    },
    matchedTags,
    notes: `Routed "${cleanPrompt.slice(0, 64)}" -> ${adapter.freeReplacement} (${adapter.capability}).`,
  };
}

export type PolyglotLanguageId =
  | 'mungil'
  | 'c99'
  | 'wasm'
  | 'typescript'
  | 'kotlin'
  | 'glsl'
  | 'rust'
  | 'go'
  | 'python'
  | 'lua'
  | 'gdscript';

export interface PolyglotLanguageTarget {
  readonly id: PolyglotLanguageId;
  readonly label: string;
  readonly runtimeRole: string;
  readonly executionModel: 'sandboxed-vm' | 'native-portable' | 'browser-jit' | 'android-jvm' | 'gpu-shader' | 'transpile-only';
  readonly itelA70Compatible: boolean;
}

export const POLYGLOT_LANGUAGE_TARGETS: ReadonlyArray<PolyglotLanguageTarget> = [
  { id: 'mungil', label: 'Mungil (.mg)', runtimeRole: 'Authoritative gameplay FSM & MBIN2 v2 register VM', executionModel: 'sandboxed-vm', itelA70Compatible: true },
  { id: 'c99', label: 'Portable C99', runtimeRole: 'Zero-GC math, RLE, world SoA, Fixed32x32 physics', executionModel: 'native-portable', itelA70Compatible: true },
  { id: 'wasm', label: 'WebAssembly (WASM)', runtimeRole: 'Narrow versioned browser math/physics accelerator', executionModel: 'native-portable', itelA70Compatible: true },
  { id: 'typescript', label: 'TypeScript', runtimeRole: 'Web runtime, asset pipeline, MCP & tooling', executionModel: 'browser-jit', itelA70Compatible: true },
  { id: 'kotlin', label: 'Kotlin / Compose', runtimeRole: 'Android API 21 native game loop & SoundEngine', executionModel: 'android-jvm', itelA70Compatible: true },
  { id: 'glsl', label: 'GLSL ES 1.0/3.0', runtimeRole: 'Mobile forward lighting & post-FX shaders', executionModel: 'gpu-shader', itelA70Compatible: true },
  { id: 'rust', label: 'Rust (via WASM ABI)', runtimeRole: 'Memory-safe deterministic kernel modules', executionModel: 'native-portable', itelA70Compatible: true },
  { id: 'go', label: 'Go (Server/Tooling)', runtimeRole: 'Headless asset relay & build workers', executionModel: 'transpile-only', itelA70Compatible: true },
  { id: 'python', label: 'Python (Offline QA/Pipeline)', runtimeRole: 'Sprite verification & batch asset checks', executionModel: 'transpile-only', itelA70Compatible: true },
  { id: 'lua', label: 'Lua (PICO-8 / LÖVE / Defold)', runtimeRole: 'Imported external script metadata & behavior mapping', executionModel: 'transpile-only', itelA70Compatible: true },
  { id: 'gdscript', label: 'GDScript (Godot Import)', runtimeRole: 'Scene & node intent mapping for Godot migration', executionModel: 'transpile-only', itelA70Compatible: true },
];

export function resolvePolyglotTargetForCapability(capabilityQuery: string): PolyglotLanguageTarget {
  const q = (capabilityQuery || '').toLowerCase();
  if (/shader|glsl|fragment|vertex|gpu/.test(q)) return POLYGLOT_LANGUAGE_TARGETS[5]!;
  if (/android|kotlin|compose|audiotrack/.test(q)) return POLYGLOT_LANGUAGE_TARGETS[4]!;
  if (/wasm|webassembly|simd/.test(q)) return POLYGLOT_LANGUAGE_TARGETS[2]!;
  if (/c99|native|fixed|rle|zero-gc/.test(q)) return POLYGLOT_LANGUAGE_TARGETS[1]!;
  if (/rust/.test(q)) return POLYGLOT_LANGUAGE_TARGETS[6]!;
  if (/godot|tscn|gdscript/.test(q)) return POLYGLOT_LANGUAGE_TARGETS[10]!;
  if (/lua|love2d|pico8|defold/.test(q)) return POLYGLOT_LANGUAGE_TARGETS[9]!;
  if (/typescript|react|three|browser|web/.test(q)) return POLYGLOT_LANGUAGE_TARGETS[3]!;
  return POLYGLOT_LANGUAGE_TARGETS[0]!;
}
