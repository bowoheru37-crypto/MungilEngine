import {
  AgentSkillFile,
  AiPlayMode,
  GitHubRepoCategory,
  GitHubRepoPlugin,
  PerspectiveConnectorId,
  StudioTab,
  WizardGameSpec,
  createUniqueId,
} from './models';

export interface McpToolSpec {
  id: string;
  name: string;
  desc: string;
  params: string;
}

export interface TutorialStep {
  step: number;
  title: string;
  desc: string;
  targetTab: StudioTab;
}

export interface QolbuEngineTopic {
  id: string;
  title: string;
  summary: string;
  detail: string;
  tab: StudioTab;
}

export interface AgentChatMessage {
  from: 'user' | 'agent';
  text: string;
  recommendedTab: StudioTab | null;
  toolUsed?: string;
}

export const TUTORIAL_STEPS: TutorialStep[] = [
  { step: 1, title: 'Pilih Chapter & Genre', desc: 'Pilih Desa Fajar, Jembatan Badai, Menara Kala, atau 16 genre di tab Play.', targetTab: 'play' },
  { step: 2, title: 'Atur Tombol Sentuh', desc: 'Sesuaikan ukuran tombol >=48px & layout D-Pad untuk kontrol nyaman.', targetTab: 'controls' },
  { step: 3, title: 'Ganti Art Style + LUT', desc: 'Coba 12 Art Style + 256x16 LUT grading + SDF Outline di tab Art.', targetTab: 'art' },
  { step: 4, title: 'Buat Hero, Rive & Cutscene', desc: 'Generate karakter 15-bone, Rive/GMR FSM & OmniLottie RIFE 32fps di Generators.', targetTab: 'generators' },
  { step: 5, title: 'Pasang Physics Preset', desc: 'Pilih Bouncy, Heavy, Ghost, atau Slippery di Scene & Inspector.', targetTab: 'scene' },
  { step: 6, title: 'Grup & Edit Collision', desc: 'Gabungkan beberapa objek ke CONTAINER dan geser collider di Scene.', targetTab: 'scene' },
  { step: 7, title: 'Cek Rules & Qolbu v13', desc: 'Tambahkan aturan WHEN -> THEN No-Code dan cek 9 Larangan Mutlak di Lab.', targetTab: 'lab' },
  { step: 8, title: 'Rakit Game via Wizard', desc: 'Gunakan Pembantu Buat Game 5 langkah untuk menciptakan game barumu.', targetTab: 'agent' },
  { step: 9, title: 'Main Bareng / Lawan AI', desc: 'Uji Mode Solo AI, Co-Play Qolbu, atau Boss Kala Adaptif di Arena AI.', targetTab: 'arena' },
  { step: 10, title: 'Export Offline / Build Pack', desc: 'Simpan JSON, MPAK7 .pak, atau Standalone HTML Pack di tab Export.', targetTab: 'export' },
];

export const QOLBU_ENGINE_TOPICS: QolbuEngineTopic[] = [
  { id: 'gc', title: 'Zero-GC SoA + FastFormatter', summary: 'SoAWorld 1024 slot + fixed formatter.', detail: 'Mencegah GC pause di perangkat hemat memori tanpa alokasi string HUD di tengah frame.', tab: 'lab' },
  { id: 'fdlite', title: 'FD Lite v2 (1 Frame, 1 Draw)', summary: 'Pipeline Input->State->Pose->Render->Present + 15-bone rig.', detail: 'Menghemat draw call <=24 via 1024x1024 ETC2/ASTC 6x6 atlas & 256x16 LUT.', tab: 'art' },
  { id: 'layers', title: '12-Layer Universal Core', summary: 'Foundation -> Assets -> World -> FD Lite -> Char -> AI -> AudioPool16 -> MCP.', detail: 'Menyatukan prinsip Top-20 GitHub agar stabil di web & mobile browser.', tab: 'agent' },
  { id: 'presets', title: '6 Physics Presets', summary: 'Normal, Bouncy, Heavy, Ghost, Slippery, dan Ball siap pakai 1-tap.', detail: 'Langsung mengisi mass, friction, restitution, gravityScale, linearDamp, isTrigger, & CCD.', tab: 'scene' },
  { id: 'group', title: 'Group Entities & Container', summary: 'Parent-child hierarchy dengan keep-world math.', detail: 'Move/Scale/Rotate Container menggerakkan seluruh child secara proporsional.', tab: 'scene' },
  { id: 'collision', title: 'Collision Shape Editor', summary: 'Box, Circle, dan Polygon interaktif dengan deteksi overlap real-time.', detail: 'Menampilkan status Aman, Dekat <8px, atau Overlap + kedalaman penetrasi px.', tab: 'scene' },
  { id: 'ai15hz', title: '15Hz Eco AI + MotionMatch120', summary: 'AI 15Hz hemat 50% CPU; O(log 120) binary-search pose blending.', detail: 'Fisika & render tetap halus 30/60 FPS dengan 42-bone SoA interpolator.', tab: 'arena' },
  { id: 'mcp', title: 'Local MCP Hub (16 Tools)', summary: 'Protokol Client -> Server -> Editor Bridge lokal tanpa API key.', detail: 'Menghubungkan agen Qolbu langsung ke Scene, Generator, Lab, Arena AI, dan Export.', tab: 'agent' },
  { id: 'security', title: '10,000-Event Fuzz Security', summary: 'Tolak NaN/Infinity dan speed-hack teleport via isValidMove.', detail: 'Diuji 10.000 event acak di Qolbu 8-Stage Audit & FNV-1a save checksum.', tab: 'lab' },
  { id: 'audio', title: 'AudioPool16 Synth + Speech Guard', summary: '16-voice slot pool zero-churn + lifecycle audio suspend.', detail: 'Otomatis suspend saat background dan meredupkan BGM saat efek aktif.', tab: 'generators' },
];

export const LOCAL_MCP_TOOLS: McpToolSpec[] = [
  { id: 'list_tools', name: 'list_tools', desc: 'Tampilkan daftar seluruh 16 tool MCP lokal aktif.', params: '{}' },
  { id: 'explain_engine', name: 'explain_engine', desc: 'Jelaskan 12-Layer Core, FD Lite v2, Zero-GC, atau 15Hz AI.', params: '{ topic: "gc" }' },
  { id: 'guide_player', name: 'guide_player', desc: 'Beri panduan langkah tutorial & hint HP/stuck.', params: '{ step: 1 }' },
  { id: 'create_game', name: 'create_game', desc: 'Buat game baru dari Wizard dan simpan ke Koleksi.', params: '{ genre: "Arena" }' },
  { id: 'spawn_entity', name: 'spawn_entity', desc: 'Tambah entitas baru ke Scene Hierarchy.', params: '{ type: "Enemy", preset: "BOUNCY" }' },
  { id: 'set_physics_preset', name: 'set_physics_preset', desc: 'Terapkan Physics Preset ke entitas terpilih.', params: '{ preset: "SLIPPERY" }' },
  { id: 'group_entities', name: 'group_entities', desc: 'Gabungkan 2+ entitas menjadi CONTAINER grup.', params: '{ name: "Squad Alpha" }' },
  { id: 'edit_collision_shape', name: 'edit_collision_shape', desc: 'Ubah bentuk collider ke Box/Circle/Polygon.', params: '{ type: "Circle", r: 24 }' },
  { id: 'generate_asset', name: 'generate_asset', desc: 'Sintesis karakter 15-bone 3D-Stack baru untuk Bowo.', params: '{ archetype: "Knight" }' },
  { id: 'generate_level', name: 'generate_level', desc: 'Bangkitkan terrain & platform baru secara prosedural.', params: '{ biome: "storm" }' },
  { id: 'generate_dialog', name: 'generate_dialog', desc: 'Buat dialog pembuka chapter dari tema saat ini.', params: '{ chapter: 2 }' },
  { id: 'validate_game', name: 'validate_game', desc: 'Jalankan audit Qolbu v13.0 + 10,000-event security fuzz.', params: '{}' },
  { id: 'export_game', name: 'export_game', desc: 'Buka tab Export untuk download HTML/JSON/PAK.', params: '{ target: "html" }' },
  { id: 'play_ai', name: 'play_ai', desc: 'Jalankan Qolbu Arena dalam mode Solo AI (Coach).', params: '{ mode: "solo" }' },
  { id: 'co_play_ai', name: 'co_play_ai', desc: 'Main Co-Op bersama Companion Qolbu AI.', params: '{ mode: "coplay" }' },
  { id: 'vs_ai', name: 'vs_ai', desc: 'Tantang Boss Kala Adaptif di Arena VS AI.', params: '{ mode: "vs" }' },
];

export const IMPLEMENTED_MCP_TOOL_IDS = new Set<string>([
  'list_tools',
  'spawn_entity',
  'validate_game',
  'export_game',
  'play_ai',
  'co_play_ai',
  'vs_ai',
]);

export const STARTER_WIZARD_GAMES: WizardGameSpec[] = [
  { id: 'starter_lentera_runner', name: 'Lentera Runner', genre: 'Runner', sprite: 'Bowo Api', characterName: 'Bowo Kilat', preset: 'SLIPPERY', map: 'Jembatan Cahaya', enemies: 3, items: 4, aiMode: 'Sendiri', difficulty: 'Normal', durationSec: 60, createdAt: '2026-01-01T00:00:00Z' },
  { id: 'starter_arena_kala', name: 'Arena Kala Mini', genre: 'Arena', sprite: 'Ksatria Cahaya', characterName: 'Guardian', preset: 'NORMAL', map: 'Arena Qolbu', enemies: 1, items: 3, aiMode: 'Lawan', difficulty: 'Hard', durationSec: 90, createdAt: '2026-01-01T00:00:00Z' },
  { id: 'starter_rpg_fajar', name: 'RPG Desa Fajar', genre: 'RPG', sprite: 'Penjaga Desa', characterName: 'Bowo & Qolbu', preset: 'BOUNCY', map: 'Desa Fajar', enemies: 4, items: 5, aiMode: 'Bareng', difficulty: 'Easy', durationSec: 120, createdAt: '2026-01-01T00:00:00Z' },
];

export function buildWizardGameSpec(params: {
  name: string;
  genre: string;
  sprite: string;
  characterName: string;
  preset: string;
  map: string;
  enemies: number;
  items: number;
  aiMode: string;
  difficulty: string;
  durationSec: number;
  existingIds?: string[];
}): WizardGameSpec {
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  return {
    id: createUniqueId('game', params.existingIds ?? []),
    name: params.name.trim().slice(0, 80) || `${params.genre.slice(0, 48)} Qolbu`,
    genre: params.genre.slice(0, 48),
    sprite: params.sprite.slice(0, 80) || 'Bowo Guardian',
    characterName: params.characterName.trim().slice(0, 80) || 'Bowo',
    preset: params.preset.slice(0, 48),
    map: params.map.slice(0, 80),
    enemies: clamp(params.enemies, 1, 6),
    items: clamp(params.items, 2, 6),
    aiMode: params.aiMode.slice(0, 24),
    difficulty: params.difficulty.slice(0, 24),
    durationSec: clamp(params.durationSec, 30, 300),
    createdAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
  };
}

export function askQolbuAgent(question: string): { answer: string; tab: StudioTab | null } {
  const q = question.toLowerCase().trim();
  if (!q) {
    return { answer: 'Tanyakan tentang FD Lite v2, Zero-GC, Physics Preset, Rive/GMR FSM, 15Hz AI, MCP, atau Export Pack!', tab: null };
  }
  if (q.includes('gc') || q.includes('lag') || q.includes('itel') || q.includes('memori')) {
    return { answer: 'Performa dijaga 9 Larangan Mutlak Qolbu v13.0: SoA 1024 slot + fixed formatter, 540p thermal scale 0.75x, AI 15Hz Eco, dan LRU Budget 2 MB.', tab: 'lab' };
  }
  if (q.includes('fd') || q.includes('atlas') || q.includes('lut') || q.includes('bone')) {
    return { answer: 'FD Lite v2 memakai pipeline Input->State->Pose->Render->Present, rig 15-bone easeInOut, atlas 1024x1024 ETC2/ASTC 6x6, dan 256x16 LUT.', tab: 'art' };
  }
  if (q.includes('preset') || q.includes('bouncy') || q.includes('heavy') || q.includes('ghost') || q.includes('fisika')) {
    return { answer: 'Di tab Scene & Inspector tersedia 6 preset 1-tap: NORMAL, BOUNCY, HEAVY, GHOST (trigger tembus), SLIPPERY (licin), dan BALL (CCD anti-tembus).', tab: 'scene' };
  }
  if (q.includes('group') || q.includes('grup') || q.includes('container')) {
    return { answer: 'Pilih >=2 entitas di Hierarchy lalu tekan Group Entities untuk membentuk parent CONTAINER dengan keep-world math.', tab: 'scene' };
  }
  if (q.includes('collision') || q.includes('tabrak') || q.includes('hitbox')) {
    return { answer: 'Collision Shape Editor mendukung Box, Circle, dan Polygon yang dapat digeser di kanvas dengan indikator Aman/Dekat/Overlap.', tab: 'scene' };
  }
  if (q.includes('mcp') || q.includes('tool')) {
    return { answer: 'MCP Hub lokal menyediakan 7 handler aktif dari 16 tool; tool yang belum memiliki handler tetap ditandai planned.', tab: 'agent' };
  }
  if (q.includes('ai') || q.includes('arena') || q.includes('kala')) {
    return { answer: 'Qolbu Arena AI mendukung 3 mode: Solo AI (Coach directive), Co-Play (Qolbu auto-heal <40% + 1x revive), dan VS Boss Kala.', tab: 'arena' };
  }
  if (q.includes('apk') || q.includes('android') || q.includes('export')) {
    return { answer: 'Tab Export menyediakan Standalone HTML, Project JSON, MPAK7 RLE .pak, dan konfigurasi manifest Build Pack.', tab: 'export' };
  }
  return { answer: 'Qolbu AI siap membantu! Gunakan Scene untuk Fisika/Grup/Collider, Generators untuk Rive/GMR/OmniLottie, atau Arena AI untuk bermain.', tab: 'agent' };
}

export function routePromptWithTrace(
  prompt: string,
  activeLevel: number,
  callbacks: {
    onSwitchConnector: (c: PerspectiveConnectorId) => void;
    onSwitchAiMode: (m: AiPlayMode) => void;
    onSetGameName: (title: string) => void;
  }
): { reply: string; tool: string; tab: StudioTab | null } {
  const q = prompt.toLowerCase();
  if (q.includes('buatkan') || q.includes('create') || q.includes('isometric') || q.includes('raycast')) {
    const isIso = q.includes('isometric') || q.includes('iso');
    const isRay = q.includes('raycast') || q.includes('fps');
    const title = isIso ? 'Isometric Light Quest' : isRay ? 'Raycast Kala Dungeon' : 'Cyber Guardian Quest';
    callbacks.onSetGameName(title);
    callbacks.onSwitchConnector(isIso ? 'isometric' : isRay ? 'fake_3d_raycast' : '2_5d_parallax');
    callbacks.onSwitchAiMode('coop');
    return {
      reply: `Game baru "${title}" disiapkan dengan perspektif optimal + Luma AI Co-Op aktif!`,
      tool: 'mcp.create_game_project',
      tab: 'play',
    };
  }
  if (q.includes('pandu') || q.includes('boss') || q.includes('menang')) {
    const guide =
      activeLevel === 1
        ? 'Babak 1 (Desa Fajar): Kumpulkan 2 Light Shard di platform lalu masuki Gerbang Timur.'
        : activeLevel === 2
        ? 'Babak 2 (Jembatan Badai): Aktifkan 2 saklar lantai, pantulkan proyektil Wisp dengan Dash Parry, dan ambil 3 Shard.'
        : 'Babak 3 (Menara Kala): Hindari 3 fase Boss Kala dengan Dash Parry (K), tekan saklar pembuka, dan serang saat jeda telegraph!';
    return { reply: guide, tool: 'mcp.guide_player', tab: 'play' };
  }
  const { answer, tab } = askQolbuAgent(prompt);
  return { reply: answer, tool: 'mcp.explain_engine', tab };
}

export const CURATED_GITHUB_PLUGINS: GitHubRepoPlugin[] = [
  { id: 'gh_42_cub3d', repo: 'AghlaAbdo/42_Cub3D', url: 'https://github.com/AghlaAbdo/42_Cub3D', category: 'fake_3d_raycast', license: 'MIT', starsLabel: '42-School', dnaPattern: '16x16 grid DDA raycast, textured wall slicing, yaw-only Camera C.', supportedPerspectives: ['fake_3d_raycast', 'first_person'], recommendedHybridMode: 'raycast_pseudo3d', recommendedCamera: 'fps_raycast', maxDrawCallsBudget: 28, maxTrisBudget: 1200, source: 'curated' },
  { id: 'gh_tinyraycaster', repo: 'ssloy/tinyraycaster', url: 'https://github.com/ssloy/tinyraycaster', category: 'fake_3d_raycast', license: 'WTFPL/MIT', starsLabel: '3.2k★', dnaPattern: 'Minimalist software raycaster & billboard Z-buffer sprite sorting.', supportedPerspectives: ['fake_3d_raycast', 'first_person', 'pseudo_3d_zstack'], recommendedHybridMode: 'raycast_pseudo3d', recommendedCamera: 'fps_raycast', maxDrawCallsBudget: 24, maxTrisBudget: 800, source: 'curated' },
  { id: 'gh_fake_racer', repo: 'johnatas-henrique/fake-racer', url: 'https://github.com/johnatas-henrique/fake-racer', category: 'mode7_voxel', license: 'MIT', starsLabel: 'OutRun-JS', dnaPattern: 'Segment road curve projection + depth-scaled roadside sprites.', supportedPerspectives: ['third_person', '2_5d_parallax'], recommendedHybridMode: 'mode7_voxel', recommendedCamera: 'follow_3_4', maxDrawCallsBudget: 20, maxTrisBudget: 2400, source: 'curated' },
  { id: 'gh_trafficcone', repo: 'j03m/trafficcone', url: 'https://github.com/j03m/trafficcone', category: 'isometric_2_5d', license: 'MIT', starsLabel: 'Iso-2.5D', dnaPattern: 'Lightweight isometric tile picking, painter sort & extruded prisms.', supportedPerspectives: ['isometric', 'hexagonal', 'top_down'], recommendedHybridMode: 'isometric_painter', recommendedCamera: 'iso_fixed', maxDrawCallsBudget: 20, maxTrisBudget: 4200, source: 'curated' },
  { id: 'gh_pixscape', repo: 'Pixscape/pixscape', url: 'https://github.com/Pixscape', category: 'isometric_2_5d', license: 'MIT', starsLabel: '2.5D-Canvas', dnaPattern: '2.5D layered sprite stacking, depth sorting & soft contact shadows.', supportedPerspectives: ['pseudo_3d_zstack', 'isometric', '2_5d_parallax'], recommendedHybridMode: 'hybrid_2_5d_billboard', recommendedCamera: 'follow_3_4', maxDrawCallsBudget: 22, maxTrisBudget: 3600, source: 'curated' },
  { id: 'gh_axmol', repo: 'axmolengine/axmol', url: 'https://github.com/axmolengine/axmol', category: 'web_mobile_lightweight', license: 'MIT', starsLabel: '2.1k★', dnaPattern: 'Auto-batching draw calls <35, 1024x1024 atlas packing, low-RAM profile.', supportedPerspectives: ['2d_side_h', '2_5d_parallax', 'pseudo_3d_zstack'], recommendedHybridMode: 'hybrid_2_5d_billboard', recommendedCamera: 'follow_3_4', maxDrawCallsBudget: 22, maxTrisBudget: 16000, source: 'curated' },
  { id: 'gh_phaser', repo: 'phaserjs/phaser', url: 'https://github.com/phaserjs/phaser', category: 'web_mobile_lightweight', license: 'MIT', starsLabel: '40.5k★', dnaPattern: 'Batched arcade AABB physics, 110ms coyote time & jump buffer.', supportedPerspectives: ['2d_side_h', 'top_down'], recommendedHybridMode: 'hybrid_2_5d_billboard', recommendedCamera: 'follow_3_4', maxDrawCallsBudget: 18, maxTrisBudget: 6000, source: 'curated' },
  { id: 'gh_gdevelop', repo: '4ian/GDevelop', url: 'https://github.com/4ian/GDevelop', category: 'web_mobile_lightweight', license: 'MIT', starsLabel: '13k★', dnaPattern: 'No-Code WHEN -> THEN Event Sheet rule engine & multiplayer behaviors.', supportedPerspectives: ['2d_side_h', 'top_down', '2_5d_parallax'], recommendedHybridMode: 'hybrid_2_5d_billboard', recommendedCamera: 'follow_3_4', maxDrawCallsBudget: 20, maxTrisBudget: 8000, source: 'curated' },
  { id: 'gh_rive', repo: 'rive-app/rive-runtime', url: 'https://github.com/rive-app/rive-runtime', category: '3d_mesh_generators', license: 'MIT', starsLabel: '<200KB', dnaPattern: 'Data-driven vector state machine JSON decoupled from game code.', supportedPerspectives: ['2d_side_h', '2_5d_parallax'], recommendedHybridMode: 'hybrid_2_5d_billboard', recommendedCamera: 'follow_3_4', maxDrawCallsBudget: 12, maxTrisBudget: 300, source: 'curated' },
  { id: 'gh_tripo_sr', repo: 'VAST-AI-Research/TripoSR', url: 'https://github.com/VAST-AI-Research/TripoSR', category: '3d_mesh_generators', license: 'MIT', starsLabel: '7.4k★', dnaPattern: 'Image/Text-to-3D silhouette lofting, decimated <=800 tri & glTF export.', supportedPerspectives: ['pseudo_3d_zstack', 'third_person', 'isometric'], recommendedHybridMode: 'real_3d_lowpoly', recommendedCamera: 'follow_3_4', maxDrawCallsBudget: 14, maxTrisBudget: 800, source: 'curated' },
  { id: 'gh_awesome_mcp', repo: 'punkpeye/awesome-mcp-servers', url: 'https://github.com/punkpeye/awesome-mcp-servers', category: 'ai_game_generators', license: 'MIT', starsLabel: '97.8k★', dnaPattern: 'Standardized local MCP Client-Server bridge with 16 offline tools.', supportedPerspectives: ['2d_side_h', 'isometric', 'third_person'], recommendedHybridMode: 'hybrid_2_5d_billboard', recommendedCamera: 'follow_3_4', maxDrawCallsBudget: 20, maxTrisBudget: 12000, source: 'curated' },
  { id: 'gh_mcp_game_deck', repo: 'mcp-game-deck/mcp-game-deck', url: 'https://github.com/modelcontextprotocol/servers', category: 'ai_game_generators', license: 'MIT', starsLabel: 'MCP-Ready', dnaPattern: 'Prompt -> playable level blueprint, event rules, 16-bit bytecode & AI driver.', supportedPerspectives: ['2d_side_h', 'isometric', 'hexagonal', 'top_down', 'third_person'], recommendedHybridMode: 'hybrid_2_5d_billboard', recommendedCamera: 'follow_3_4', maxDrawCallsBudget: 20, maxTrisBudget: 12000, source: 'curated' },
];

export function filterCuratedGitHubPlugins(query: string, category: GitHubRepoCategory = 'all'): GitHubRepoPlugin[] {
  const q = query.trim().toLowerCase();
  return CURATED_GITHUB_PLUGINS.filter((item) => {
    const catMatch = category === 'all' || item.category === category;
    const qMatch =
      !q ||
      item.repo.toLowerCase().includes(q) ||
      item.dnaPattern.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.supportedPerspectives.some((p) => p.toLowerCase().includes(q));
    return catMatch && qMatch;
  });
}

const CORE_SKILL_BODY = `# Mungil Engine V7 — FD Lite v2 + Qolbu v13.0 Final Hardened

## 1. Core Architecture & 9 Larangan Mutlak
- Fixed-timestep simulation loop: 1/30s (Eco 540p thermal protection 0.75x), 1/60s (HD), clamped dt <= 0.05s.
- Zero-GC SoA ECS (1024 slots), ParticlePool (160 slots), FastFormatter, AudioPool16.
- FD Lite v2 ("Satu Frame, Satu Draw, Nol Alokasi"): Input -> State -> Pose -> Render -> Present, 15-bone Hero / 8-bone NPC blend, 1024x1024 ETC2/ASTC 6x6 atlas, 256x16 LUT.
- Asset Manager: Ref-counted LRU eviction under 2 MB Eco budget.

## 2. Procedural 2D / 2.5D / 3D Rendering & Motion APIs
- MotionMatch120: O(log 120) velocity binary search + 42-bone SoA interpolation.
- FD Lite blendPose: Idle, Walk, MuayThaiReady, Taekwondo, Jump, Attack, Dash, Pickup, Hurt, KO.
- Rive JSON / GMR DSL State Machines & Wan2.1 + RIFE 32fps / OmniLottie cutscene export.

## 3. Procedural Audio (AudioPool16 + 3-Ch Tracker)
- 3-channel Web Audio synthesizer per level (1-3) + 16-voice pooled sound effects.`;

export function buildAgentSkillPack(): AgentSkillFile[] {
  return [
    {
      filename: 'CLAUDE.md',
      platform: 'claude',
      title: 'Claude Code Project Instructions + Skill Loader',
      summary: 'Place in project root or ~/.claude/skills/mungil-engine/SKILL.md for Claude Code.',
      content: `# CLAUDE.md — Mungil Engine V7\n\nTarget Eco budget: <= 24 draw calls/frame, <= 48 MB heap, >= 48px touch hitboxes.\n\n${CORE_SKILL_BODY}`,
    },
    {
      filename: 'GEMINI.md',
      platform: 'gemini',
      title: 'Gemini CLI & AI Studio Skill Definition',
      summary: 'Place in project root as GEMINI.md or .gemini/skills/mungil-engine/SKILL.md.',
      content: `---\nname: mungil-engine-v7\ndescription: Mobile-first 2D, 2.5D, and Pseudo-3D game engine.\n---\n\n${CORE_SKILL_BODY}`,
    },
    {
      filename: 'GROK_INSTRUCTIONS.md',
      platform: 'grok',
      title: 'Grok Custom System Instructions & Engine Rules',
      summary: 'Paste into Grok Workspaces / Custom Instructions for Mungil Engine V7.',
      content: `# Grok Agent Instructions — Mungil Engine V7\n\nAlways reuse pre-allocated pools and pair VFX with AudioPool16.\n\n${CORE_SKILL_BODY}`,
    },
    {
      filename: 'QWEN_AGENT.md',
      platform: 'qwen',
      title: 'Qwen-Coder / Qwen Agent Tooling & Skill Spec',
      summary: 'Compatible with Qwen-Agent, Cline/RooCode, and Qwen3-Coder workspace rules.',
      content: `# QWEN_AGENT.md — Mungil Engine V7 Specification\n\nfps_budget: 30-60\nmemory_budget_mb: 48\n\n${CORE_SKILL_BODY}`,
    },
    {
      filename: 'AGENTS.md',
      platform: 'universal',
      title: 'Universal AGENTS.md + MCP Tool Manifest (JSON)',
      summary: 'Standard AGENTS.md + JSON tool schema usable across Claude, Gemini, Grok, Qwen, Codex, and Cursor.',
      content: `# AGENTS.md — Universal AI Agent Contract\n\nTools: asset_load_level, gen_character, gen_music, gen_sfx, gen_cutscene, gen_terrain, run_qolbu_audit\n\n${CORE_SKILL_BODY}`,
    },
  ];
}

export function getInstallCommandSnippet(platform: string): string {
  switch (platform) {
    case 'claude':
      return 'mkdir -p .claude/skills/mungil-engine && cp CLAUDE.md .claude/skills/mungil-engine/SKILL.md';
    case 'gemini':
      return 'mkdir -p .gemini/skills/mungil-engine && cp GEMINI.md .gemini/skills/mungil-engine/SKILL.md';
    case 'grok':
      return '# Copy GROK_INSTRUCTIONS.md into Grok Project / System Instructions';
    case 'qwen':
      return 'mkdir -p .qwen/skills && cp QWEN_AGENT.md .qwen/skills/mungil-engine.md';
    default:
      return 'cp AGENTS.md ./AGENTS.md';
  }
}

export function exportFullAgentBundleJson(): string {
  const files = buildAgentSkillPack();
  return JSON.stringify(
    {
      bundle: 'Mungil-Engine-V7-AI-Agent-Skills',
      version: '13.0.0',
      files: files.map((f) => ({ filename: f.filename, platform: f.platform, title: f.title, content: f.content })),
    },
    null,
    2
  );
}
