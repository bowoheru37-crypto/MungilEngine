/**
 * Canonical built-in Explore catalog, remixable starter blueprints,
 * Google AI Studio free-tier connector status builder, and local project remix helper.
 *
 * Truth policy: every starter item here is explicitly labeled as a built-in engine
 * demo or blueprint — never as a community-published game with fabricated creator,
 * rating, or play-count metrics.
 */

import type { MungilProjectDocument } from './runtime/projectDocument.ts';

export type ExploreDimension = '2D' | '2.5D' | '3D';
export type ExploreDimensionFilter = 'ALL' | ExploreDimension;

export interface BuiltInPlayableExperience {
  readonly id: 'story' | 'sandbox';
  readonly eyebrow: string;
  readonly title: string;
  readonly description: string;
  readonly dimension: ExploreDimension;
  readonly modeLabel: string;
  readonly tag: 'Built-in game' | 'Built-in world';
  readonly remixPrompt: string;
}

export interface StarterBlueprintCard {
  readonly id: string;
  readonly title: string;
  readonly genreId: string;
  readonly genreLabel: string;
  readonly dimension: ExploreDimension;
  readonly styleHint: string;
  readonly summary: string;
  readonly prompt: string;
  readonly sourceKind: 'built-in-blueprint';
}

export type ConnectorState = 'ready' | 'needs-config' | 'offline-local' | 'workspace-sync';

export interface GoogleAiStudioConnectorRow {
  readonly id:
    | 'gemini-api'
    | 'firebase-auth'
    | 'firestore-cloud'
    | 'mcp-server'
    | 'github-sync'
    | 'offline-tier0';
  readonly label: string;
  readonly category: 'AI' | 'Cloud' | 'Tools' | 'Local';
  readonly state: ConnectorState;
  readonly stateLabel: string;
  readonly detail: string;
}

export interface ProviderStatusPayload {
  readonly ok?: boolean;
  readonly aiStudio?: {
    readonly geminiConfigured?: boolean;
    readonly runtime?: {
      readonly environment?: string;
      readonly firebaseProjectConfigured?: boolean;
      readonly firebaseProjectCanonical?: boolean;
      readonly providerVaultConfigured?: boolean;
      readonly coexistsWithCanonicalVercel?: boolean;
    };
    readonly models?: {
      readonly text?: string;
      readonly imageDefault?: string;
      readonly musicClip?: string;
      readonly video?: string;
    };
    readonly mcp?: {
      readonly endpoint?: string;
      readonly latestProtocol?: string;
      readonly toolCount?: number;
      readonly googleOidcConfigured?: boolean;
    };
  };
}

export const BUILT_IN_EXPERIENCES: readonly BuiltInPlayableExperience[] = [
  {
    id: 'story',
    eyebrow: '2D ACTION RPG',
    title: 'Bowo: Penjaga Cahaya',
    description:
      'Chapter-based adventure with movement, melee combat, dash, healing, quests and light shard collection.',
    dimension: '2.5D',
    modeLabel: '2D · Story mode',
    tag: 'Built-in game',
    remixPrompt:
      'Action RPG guardian carrying a glowing brass lantern through a misty bamboo temple with dash combat, light shards, and a stone sentinel boss',
  },
  {
    id: 'sandbox',
    eyebrow: '3D SANDBOX',
    title: 'Island Survival',
    description:
      'Explore a procedural island, gather natural resources, craft tools and build camp structures in 3D.',
    dimension: '3D',
    modeLabel: '3D · Sandbox mode',
    tag: 'Built-in world',
    remixPrompt:
      '3D island survival sandbox with procedural forest terrain, stone ruins, camp crafting, day-night lighting, and resource gathering',
  },
];

export const STARTER_BLUEPRINTS: readonly StarterBlueprintCard[] = [
  {
    id: 'bp_lantern_temple',
    title: 'Lantern Temple Action RPG',
    genreId: 'action-rpg',
    genreLabel: 'Action RPG',
    dimension: '2.5D',
    styleHint: 'Pixel Art',
    summary: 'Melee combos, dodge dash, lantern healing, and shrine boss encounters.',
    prompt:
      '2.5D pixel art action RPG about a young guardian defending an ancient archipelago temple with sword dash, glowing lantern healing, and rune puzzles',
    sourceKind: 'built-in-blueprint',
  },
  {
    id: 'bp_cloud_platformer',
    title: 'Sky Bridge Platformer',
    genreId: 'platformer',
    genreLabel: 'Platformer',
    dimension: '2D',
    styleHint: 'Anime Cel',
    summary: 'Crisp jumping arcs, floating shrines, moving bridges, and checkpoint gates.',
    prompt:
      '2D anime cel-shaded precision platformer across floating cloud temples with double jump, wind springs, collectible relics, and checkpoint lanterns',
    sourceKind: 'built-in-blueprint',
  },
  {
    id: 'bp_relic_survivor',
    title: 'Sanctum Wave Survivor',
    genreId: 'survivor-arena',
    genreLabel: 'Arena Survivor',
    dimension: '2D',
    styleHint: 'Retro 8/16-Bit',
    summary: 'Fast top-down enemy waves, auto-companion support, and relic upgrades.',
    prompt:
      'Fast 2D retro top-down arena survivor with AI companion ally, escalating sentinel waves, dash invulnerability, and shrine orb pickups',
    sourceKind: 'built-in-blueprint',
  },
  {
    id: 'bp_harbor_defense',
    title: 'Coral Bastion Defense',
    genreId: 'tower-defense',
    genreLabel: 'Tower Defense',
    dimension: '2.5D',
    styleHint: 'Stylized',
    summary: 'Defend island trade routes using rune towers, slow traps, and wave pacing.',
    prompt:
      '2.5D stylized island tower defense game protecting a sunlit harbor gate using lightning lanterns, stone barricades, and tactical resource waves',
    sourceKind: 'built-in-blueprint',
  },
  {
    id: 'bp_voxel_expedition',
    title: 'Emerald Valley Sandbox',
    genreId: 'survival-sandbox',
    genreLabel: '3D Survival',
    dimension: '3D',
    styleHint: 'Low-Poly PBR',
    summary: 'Gather timber and ore, craft shelter pieces, and explore procedural biomes.',
    prompt:
      '3D low-poly survival adventure in a misty emerald valley with procedural terrain, timber harvesting, stone campfires, and wandering NPC villagers',
    sourceKind: 'built-in-blueprint',
  },
  {
    id: 'bp_ruin_tactics',
    title: 'Moonlit Ruin Tactics',
    genreId: 'tactics',
    genreLabel: 'Tactics',
    dimension: '3D',
    styleHint: 'Painterly',
    summary: 'Third-person exploratory arena with elemental pillars and guardian AI.',
    prompt:
      '3D third-person tactical ruin exploration with a humanoid bronze-armored knight, travel cloak, cover pillars, and smart sentinel patrols',
    sourceKind: 'built-in-blueprint',
  },
];

export const QUICK_PROMPT_IDEAS: readonly string[] = [
  'Game petualangan penjaga lentera di kuil bambu berkabut dengan bos batu',
  '2D retro arena survivor with dash attack and friendly AI companion',
  '3D island survival crafting game with cozy campfire and stone ruins',
  'Platformer jembatan langit bergaya anime dengan lompatan ganda dan relik',
];

export function filterStarterBlueprints(
  items: readonly StarterBlueprintCard[],
  dimension: ExploreDimensionFilter,
  searchQuery: string,
): StarterBlueprintCard[] {
  const normalized = searchQuery.trim().toLowerCase();
  return items.filter((item) => {
    if (dimension !== 'ALL' && item.dimension !== dimension) return false;
    if (!normalized) return true;
    return (
      item.title.toLowerCase().includes(normalized) ||
      item.genreLabel.toLowerCase().includes(normalized) ||
      item.genreId.toLowerCase().includes(normalized) ||
      item.summary.toLowerCase().includes(normalized) ||
      item.styleHint.toLowerCase().includes(normalized) ||
      item.prompt.toLowerCase().includes(normalized)
    );
  });
}

export function buildGoogleAiStudioConnectorRows(input: {
  readonly payload: ProviderStatusPayload | null;
  readonly firebaseConfigValid: boolean;
  readonly userSignedIn: boolean;
  readonly userGeminiKeyPresent: boolean;
  readonly online: boolean;
}): GoogleAiStudioConnectorRow[] {
  const aiStudio = input.payload?.aiStudio;
  const serverGeminiReady = Boolean(aiStudio?.geminiConfigured);
  const geminiReady = serverGeminiReady || input.userGeminiKeyPresent;
  const textModel = aiStudio?.models?.text || 'gemini-3.8-flash';
  const mcpCount = typeof aiStudio?.mcp?.toolCount === 'number' ? aiStudio.mcp.toolCount : null;
  const mcpProtocol = aiStudio?.mcp?.latestProtocol || '2026-07-28';

  return [
    {
      id: 'gemini-api',
      label: 'Google Gemini API (AI Studio)',
      category: 'AI',
      state: geminiReady ? 'ready' : input.online ? 'needs-config' : 'offline-local',
      stateLabel: serverGeminiReady
        ? 'Connected (Server)'
        : input.userGeminiKeyPresent
          ? 'Connected (Account Key)'
          : input.online
            ? 'Needs GEMINI_API_KEY'
            : 'Offline',
      detail: serverGeminiReady
        ? `Server proxy active (${textModel}) with free-tier friendly routing.`
        : input.userGeminiKeyPresent
          ? 'Personal Gemini key active in your account session.'
          : 'Set GEMINI_API_KEY in AI Studio Secrets or sign in to add a personal key.',
    },
    {
      id: 'firebase-auth',
      label: 'Firebase Google Sign-In',
      category: 'Cloud',
      state: !input.firebaseConfigValid
        ? 'needs-config'
        : input.userSignedIn
          ? 'ready'
          : input.online
            ? 'needs-config'
            : 'offline-local',
      stateLabel: input.userSignedIn
        ? 'Signed In'
        : input.firebaseConfigValid
          ? 'Ready to Sign In'
          : 'Needs Config',
      detail: input.userSignedIn
        ? 'Google account active for Cloud Save sync and personal provider keys.'
        : 'Add preview & Vercel domains to Firebase Authorized Domains to sign in everywhere.',
    },
    {
      id: 'firestore-cloud',
      label: 'Cloud Firestore Save Sync',
      category: 'Cloud',
      state: input.firebaseConfigValid && input.online ? 'ready' : 'offline-local',
      stateLabel: input.firebaseConfigValid && input.online ? 'Configured' : 'Local Only',
      detail: input.firebaseConfigValid
        ? 'Project ace-catcher-n9brs Enterprise free-tier DB configured (sign in to sync).'
        : 'Falling back to browser localStorage until Firebase config is present.',
    },
    {
      id: 'mcp-server',
      label: 'MungilEngine MCP Server',
      category: 'Tools',
      state: input.payload?.ok ? 'ready' : input.online ? 'needs-config' : 'offline-local',
      stateLabel: input.payload?.ok
        ? mcpCount !== null
          ? `${mcpCount} Tools Ready`
          : 'Endpoint Active'
        : 'Not Probed',
      detail: `Endpoint /api/mcp (protocol ${mcpProtocol}); token & OAuth 2.1 guarded.`,
    },
    {
      id: 'github-sync',
      label: 'AI Studio GitHub Sync',
      category: 'Tools',
      state: 'workspace-sync',
      stateLabel: 'Source Control',
      detail: 'Links repository editing with GitHub; separate from runtime Gemini API auth.',
    },
    {
      id: 'offline-tier0',
      label: 'Offline Tier-0 Engine',
      category: 'Local',
      state: 'ready',
      stateLabel: 'Always Ready',
      detail: 'Deterministic Prompt Director, sprite/scene compositor, GLB export, audio & HTML5 build work without API keys.',
    },
  ];
}

export function buildRemixProjectCopy(
  source: MungilProjectDocument,
  nowIso: string = new Date().toISOString(),
  uniqueSuffix: string = Math.random().toString(36).slice(2, 7),
): MungilProjectDocument {
  const baseTitle = (source.title || 'Untitled Game').replace(/\s*\(Remix\)$/i, '').trim() || 'Untitled Game';
  const suffix = ' (Remix)';
  const maxBaseLen = Math.max(1, 64 - suffix.length);
  const title = `${baseTitle.slice(0, maxBaseLen)}${suffix}`;
  const cleanSuffix = uniqueSuffix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'rmx';
  const projectId = `proj_${Date.now().toString(36)}_${cleanSuffix}`.slice(0, 60);

  return {
    ...source,
    projectId,
    title,
    createdAt: nowIso,
    updatedAt: nowIso,
    entities: source.entities.map((entity) => ({ ...entity })),
    tilemap: source.tilemap
      ? {
          ...source.tilemap,
          layers: source.tilemap.layers.map((layer) => ({
            ...layer,
            tiles: [...layer.tiles],
          })),
        }
      : source.tilemap,
  };
}
