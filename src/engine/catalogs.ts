import { AssetCatalogItem, GenreTemplate, RepoCredit } from './models';

export const GENRE_TEMPLATES: GenreTemplate[] = [
  { id: 'platformer', name: '2D Action Platformer', renderMode: '2.5D', physicsMode: 'Arcade', styleId: 'pixel', weather: 'Cerah', gravityMul: 1, speedMul: 1, desc: 'Classic side-scrolling jump, parry, and Light Shard adventure.' },
  { id: 'rpg', name: 'Top-Down Action RPG', renderMode: '2.5D', physicsMode: 'Arcade', styleId: 'anime', weather: 'Cerah', gravityMul: 0, speedMul: 1.05, desc: 'Free 8-way village & shrine dungeon exploration with melee combos.' },
  { id: 'shooter', name: 'Space Shoot-Em-Up', renderMode: '2D', physicsMode: 'Zero-G', styleId: 'cyberpunk', weather: 'Cerah', gravityMul: 0, speedMul: 1.25, desc: 'Zero-gravity thruster dodging and luminous blaster waves.' },
  { id: 'racing', name: 'Mode-7 Turbo Dash', renderMode: '2.5D', physicsMode: 'Arcade', styleId: 'retro', weather: 'Cerah', gravityMul: 0, speedMul: 1.35, desc: 'Pseudo-3D horizon speed runs with boost rings and obstacles.' },
  { id: 'puzzle', name: 'Light Switch Puzzle', renderMode: '2D', physicsMode: 'Arcade', styleId: 'minimal', weather: 'Cerah', gravityMul: 0.9, speedMul: 0.9, desc: 'Precision switch routing and crystal beam alignment.' },
  { id: 'roguelike', name: 'Procedural Crypt', renderMode: '2D', physicsMode: 'Arcade', styleId: 'silhouette', weather: 'Salju', gravityMul: 1, speedMul: 1.05, desc: 'Seed-driven dungeon waves with randomized loot pickups.' },
  { id: 'rhythm', name: 'Beat Parry Quest', renderMode: '2.5D', physicsMode: 'Arcade', styleId: 'chibi', weather: 'Cerah', gravityMul: 0.95, speedMul: 1, desc: 'Timed parry & dash sync challenges with glowing hit rings.' },
  { id: 'tower_defense', name: 'Lantern Defense', renderMode: '2.5D', physicsMode: 'Arcade', styleId: 'isometric', weather: 'Hujan', gravityMul: 0, speedMul: 0.95, desc: 'Protect the Village Gate from escalating shadow patrols.' },
  { id: 'survival', name: 'Blizzard Survival', renderMode: '2.5D', physicsMode: 'Realistic', styleId: 'watercolor', weather: 'Salju', gravityMul: 1.05, speedMul: 0.9, desc: 'Heavy winter inertia, stamina conservation, and warm shrines.' },
  { id: 'fighting', name: '1v1 Boss Duel', renderMode: '2.5D', physicsMode: 'Arcade', styleId: 'anime', weather: 'Hujan', gravityMul: 1.1, speedMul: 1.15, desc: 'Tight arena combat focused on Dash Parry and Burst counters.' },
  { id: 'brawler', name: 'Street Beat-Em-Up', renderMode: '2.5D', physicsMode: 'Arcade', styleId: 'cartoon', weather: 'Cerah', gravityMul: 0, speedMul: 1.1, desc: 'Lane-based multi-enemy melee waves with knockback combos.' },
  { id: 'metroidvania', name: 'Shadow Keep', renderMode: '2D', physicsMode: 'Arcade', styleId: 'lowpoly', weather: 'Hujan', gravityMul: 1, speedMul: 1, desc: 'Interconnected shrine platforms with double-jump verticality.' },
  { id: 'simulation', name: 'Village Steward', renderMode: '2.5D', physicsMode: 'Realistic', styleId: 'voxel', weather: 'Cerah', gravityMul: 0.85, speedMul: 0.85, desc: 'Calm village patrol, resource gathering, and weather cycles.' },
  { id: 'idle', name: 'Auto-Coin Collector', renderMode: '2D', physicsMode: 'Arcade', styleId: 'chibi', weather: 'Cerah', gravityMul: 0.85, speedMul: 1.15, desc: 'Relaxed coin magnet collection and passive shrine upgrades.' },
  { id: 'visual_novel', name: 'Story Sanctuary', renderMode: '2.5D', physicsMode: 'Arcade', styleId: 'watercolor', weather: 'Cerah', gravityMul: 0.7, speedMul: 0.8, desc: 'Narrative exploration of Desa Fajar with branching choices.' },
  { id: 'ai_arena', name: 'Qolbu AI Co-Op & Autopilot', renderMode: '3D-Stack', physicsMode: 'Arcade', styleId: 'cyberpunk', weather: 'Cerah', gravityMul: 1, speedMul: 1.1, desc: '3D-Stack hero with 15Hz Luma AI Companion or full Autopilot mode.' },
];

export const ASSET_CATALOG: AssetCatalogItem[] = [
  { id: 'bowo_hero', name: 'Bowo Guardian Rig (15 Bones)', category: 'Character', memoryKb: 18, desc: 'FD Lite v2 15-bone rig with easeInOut blending & attachment expression swap.' },
  { id: 'luma_companion', name: 'Luma Light Wisp', category: 'Companion', memoryKb: 4, desc: 'Floating companion aura sprite that tracks Bowo with spring damping.' },
  { id: 'slime_mob', name: 'Shadow Slime (8 Bones)', category: 'Enemy', memoryKb: 6, desc: 'Bouncing patrol enemy with squash-and-stretch deformation.' },
  { id: 'wisp_ranged', name: 'Dark Wisp Shooter', category: 'Enemy', memoryKb: 8, desc: 'Hovering turret firing parry-able energy bolts.' },
  { id: 'sentinel_heavy', name: 'Obsidian Sentinel', category: 'Enemy', memoryKb: 12, desc: 'Armored shield guard with telegraph wind-up ring.' },
  { id: 'boss_kala', name: 'Boss Kala (3-Phase)', category: 'Boss', memoryKb: 24, desc: 'Menara Kala ruler with multi-orb radial bursts and phase enrages.' },
  { id: 'dawn_tiles', name: 'Dawn Village 1024 Atlas', category: 'Environment', memoryKb: 14, desc: '1024x1024 ETC2/ASTC 6x6 packed brick, grass, lantern & 256x16 LUT.' },
  { id: 'storm_bridge', name: 'Storm Bridge Props', category: 'Environment', memoryKb: 16, desc: 'Floor pressure switches, rain streaks, and lightning clouds.' },
  { id: 'sfx_pack', name: 'AudioPool16 Synth Audio', category: 'Audio', memoryKb: 0, desc: 'Zero-KB procedural 16-voice tracker BGM + 18 sound effects.' },
  { id: 'particle_pool', name: '160-Slot Particle Ring', category: 'VFX', memoryKb: 6, desc: 'Zero-GC particle pool for slashes, dust, sparks, and healing bursts.' },
];

export const REPO_CREDITS: RepoCredit[] = [
  { tier: 'A', name: 'Godot Engine', license: 'MIT', url: 'https://github.com/godotengine/godot', adoption: 'Scene tree hierarchy, AnimationTree & Mobile Renderer' },
  { tier: 'A', name: 'Bevy ECS-Lite', license: 'MIT/Apache-2.0', url: 'https://github.com/bevyengine/bevy', adoption: 'Data-driven lightweight SoA ECS world layout' },
  { tier: 'A', name: 'GDevelop', license: 'MIT', url: 'https://github.com/4ian/GDevelop', adoption: 'No-Code WHEN -> THEN Event Sheet rule engine' },
  { tier: 'A', name: 'Phaser', license: 'MIT', url: 'https://github.com/phaserjs/phaser', adoption: 'Arcade AABB physics, coyote time, & jump buffering' },
  { tier: 'A', name: 'PixiJS', license: 'MIT', url: 'https://github.com/pixijs/pixijs', adoption: 'Single-batch sprite draw call discipline & DPR cap' },
  { tier: 'A', name: 'KAPLAY', license: 'MIT', url: 'https://github.com/kaplayjs/kaplay', adoption: 'Composition-first entity components over inheritance' },
  { tier: 'A', name: 'LibGDX', license: 'Apache-2.0', url: 'https://github.com/libgdx/libgdx', adoption: 'SpriteBatch single-flush batching architecture' },
  { tier: 'A', name: 'Cocos Creator / Axmol', license: 'MIT', url: 'https://github.com/cocos/cocos-engine', adoption: '1024x1024 texture atlas & auto-batching' },
  { tier: 'A', name: 'Defold', license: 'Defold-1.0', url: 'https://github.com/defold/defold', adoption: 'Compact <2 MB binary memory & 0-GC collection pools' },
  { tier: 'A', name: 'Raylib', license: 'zlib', url: 'https://github.com/raysan5/raylib', adoption: 'Minimal 0-dependency single-pass immediate philosophy' },
  { tier: 'B', name: 'DragonBones', license: 'MIT', url: 'https://github.com/DragonBones/DragonBonesJS', adoption: 'Open skeletal JSON & 15-bone/8-bone articulated rigs' },
  { tier: 'B', name: 'Rive', license: 'MIT', url: 'https://github.com/rive-app/rive-runtime', adoption: 'Data-driven state machine JSON runtime (<200 KB)' },
  { tier: 'B', name: 'Wan2.1 + RIFE', license: 'MIT/Apache-2.0', url: 'https://github.com/Wan-Video/Wan2.1', adoption: 'Verb storyboard -> 32fps RIFE frame doubling' },
  { tier: 'B', name: 'Remotion + OmniLottie', license: 'MIT', url: 'https://github.com/remotion-dev/remotion', adoption: 'Programmatic timeline & Lottie JSON cutscene export' },
  { tier: 'C', name: 'awesome-mcp-servers', license: 'MIT', url: 'https://github.com/punkpeye/awesome-mcp-servers', adoption: 'Offline-ready MCP Client-Server tool manifest pattern' },
  { tier: 'C', name: 'BlenderMCP', license: 'MIT', url: 'https://github.com/ahujasid/blender-mcp', adoption: 'AI prompt -> low-poly mesh, glTF/OBJ & bone rig workflow' },
  { tier: 'C', name: 'LuaJIT / RLE / FNV-1a', license: 'MIT/PD', url: 'https://github.com/LuaJIT/LuaJIT', adoption: '16-bit bytecode VM, MPAK7 RLE compression & FNV-1a saves' },
];

export const SANDBOX_SKUS = [
  { id: 'starter_pack', title: 'Lantern Starter Pack', price: 'Free Sandbox', coins: 150, potions: 2, desc: 'Adds 150 Light Coins & 2 Healing Potions offline.' },
  { id: 'guardian_relic', title: 'Guardian Relic Bundle', price: 'Demo Token', coins: 400, potions: 4, desc: 'Simulates validated in-app entitlement without billing.' },
  { id: 'kala_challenger', title: 'Menara Kala Elixir', price: 'Demo Token', coins: 250, potions: 5, desc: 'Refills emergency potions for Boss Kala Practice.' },
];

export const ENGINE_DOCS_SECTIONS: [string, string][] = [
  ['FD Lite v2 (Satu Frame, Satu Draw, Nol Alokasi)', 'Separates Input -> State -> Pose -> Render -> Present using a 128-slot batch ring, 15-bone Hero & 8-bone NPC easeInOut blending, 1024x1024 atlas layout, and 256x16 LUT grading.'],
  ['Qolbu v13.0 Final Hardened', 'Enforces the 9 Larangan Mutlak (NO GC, NO FC, NO ANR, NO NPE, NO LEAK, NO OOM, NO LAG, NO HEAT, NO TYPO) via FastFormatter, AudioPool16, MotionMatch120, and 10,000-event security fuzzing.'],
  ['Offline Save & Migration Security', 'All save slots store JSON in LocalStorage protected with an FNV-1a checksum. Legacy v6.1 saves are migrated automatically to v7.0.0 with tamper clamping on HP, coins, and shards.'],
  ['Low-Entry Optimization (Eco Tier)', 'Eco tier locks 30 FPS fixed timestep, applies 0.75x thermal protection scale, caps particles at 45 slots, and keeps heap <= 48 MB via ring buffers and 2 MB LRU asset unloading.'],
];

export const API_REFERENCE_EXAMPLES: [string, string, string][] = [
  ['E.create(name, x, y, hp)', "E.create('Slime', 420, 300, 30)", 'Spawns a tracked entity at world coordinates.'],
  ['E.move(id, dx, dy)', "E.move('Bowo', 4, -8)", 'Applies instant displacement validated by isValidMove.'],
  ['E.on(event, action)', "E.on('shard_collect', 'score_100')", 'Registers a No-Code WHEN -> THEN rule hook.'],
  ['E.playSound(sfx)', "E.playSound('parry')", 'Triggers AudioPool16 Web Audio procedural sound effect.'],
  ['FdLite.blendPose(pose, t)', 'FdLite.blendPose(MUAY_THAI_READY, 0.5)', 'Interpolates 15-bone rig between keyframes with easeInOut.'],
  ['E.setPhysics(mode)', "E.setPhysics('Zero-G')", 'Switches Arcade, Realistic, or Zero-G gravity.'],
  ['Qolbu.audit(10_000)', 'QolbuCore.runQolbu8StageAudit()', 'Verifies Zero-GC FastFormatter, AudioPool16 & 10k security fuzz.'],
];

export const THIRD_PARTY_NOTICES_TEXT = `Mungil Engine V7 — Bowo: Guardian of Light
Cleanroom Architectural Attribution & Third-Party Notices

All visual sprites, 15-bone rigs, procedural Web Audio pools, bytecode VM instructions,
SoA ECS arrays, physics integrators, and game logic are original cleanroom
implementations running in TypeScript + React + HTML5 Canvas.

License: MIT / Apache-2.0 compatible cleanroom implementation.`;

export const KEYWORD_TOP5_REPOS: Record<string, { name: string; license: string; adapt: string }[]> = {
  top_engines_renderers: [
    { name: 'godotengine/godot', license: 'MIT', adapt: 'SceneHierarchy + FSM pose travel' },
    { name: 'bevyengine/bevy', license: 'MIT/Apache-2.0', adapt: 'Lightweight pre-allocated SoAWorld ECS' },
    { name: 'phaserjs/phaser + pixijs/pixijs', license: 'MIT', adapt: '1-draw batching + 110ms coyote time' },
    { name: 'defold/defold + raysan5/raylib', license: 'Defold/zlib', adapt: '2 MB Eco LRU cache + compact runtime' },
  ],
  '2d_anim_video': [
    { name: 'DragonBones/DragonBonesJS', license: 'MIT', adapt: 'FD Lite 15-bone Hero & 8-bone NPC rigs' },
    { name: 'rive-app/rive-runtime', license: 'MIT', adapt: 'Rive JSON state machine export in Forge' },
    { name: 'Wan-Video/Wan2.1 + RIFE', license: 'Apache-2.0/MIT', adapt: 'Cutscene Composer with RIFE 32fps target' },
    { name: 'remotion-dev/remotion + OmniLottie', license: 'MIT', adapt: 'OmniLottie JSON cutscene export' },
  ],
  mcp_servers: [
    { name: 'punkpeye/awesome-mcp-servers', license: 'MIT', adapt: '16-tool offline Local MCP Hub' },
    { name: 'ahujasid/blender-mcp', license: 'MIT', adapt: 'Low-poly <=800 tri mesh + glTF/OBJ' },
    { name: 'Unity MCP + Rive MCP', license: 'MIT', adapt: 'spawn_entity + Rive/GMR generator tools' },
  ],
  movement_fsm_dsl: [
    { name: 'GMR Movement DSL', license: 'MIT', adapt: 'GeneratedStateMachineSpec.gmrDsl exporter' },
    { name: 'UnterrainerInformatik/FiniteStateMachine', license: 'MIT', adapt: 'CHARACTER_FSM_TABLE priority table' },
    { name: '4ian/GDevelop', license: 'MIT', adapt: 'Live editable Event Sheet rules in Lab & Forge' },
  ],
};
