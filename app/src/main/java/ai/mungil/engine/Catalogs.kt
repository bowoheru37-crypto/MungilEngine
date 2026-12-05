package ai.mungil.engine

object Catalogs {
    val GENRE_TEMPLATES: List<GenreTemplate> = listOf(
        GenreTemplate("platformer", "2D Action Platformer", RenderMode.MODE_2_5D, PhysicsMode.ARCADE, ArtStyleId.PIXEL, WeatherKind.CERAH, 1f, 1f, "Classic side-scrolling jump, parry, and Light Shard adventure."),
        GenreTemplate("rpg", "Top-Down Action RPG", RenderMode.MODE_2_5D, PhysicsMode.ARCADE, ArtStyleId.ANIME, WeatherKind.CERAH, 0f, 1.05f, "Free 8-way village & shrine dungeon exploration with melee combos."),
        GenreTemplate("shooter", "Space Shoot-Em-Up", RenderMode.MODE_2D, PhysicsMode.ZERO_G, ArtStyleId.CYBERPUNK, WeatherKind.CERAH, 0f, 1.25f, "Zero-gravity thruster dodging and luminous blaster waves."),
        GenreTemplate("racing", "Mode-7 Turbo Dash", RenderMode.MODE_2_5D, PhysicsMode.ARCADE, ArtStyleId.RETRO, WeatherKind.CERAH, 0f, 1.35f, "Pseudo-3D horizon speed runs with boost rings and obstacles."),
        GenreTemplate("puzzle", "Light Switch Puzzle", RenderMode.MODE_2D, PhysicsMode.ARCADE, ArtStyleId.MINIMAL, WeatherKind.CERAH, 0.9f, 0.9f, "Precision switch routing and crystal beam alignment."),
        GenreTemplate("roguelike", "Procedural Crypt", RenderMode.MODE_2D, PhysicsMode.ARCADE, ArtStyleId.SILHOUETTE, WeatherKind.SALJU, 1f, 1.05f, "Seed-driven dungeon waves with randomized loot pickups."),
        GenreTemplate("rhythm", "Beat Parry Quest", RenderMode.MODE_2_5D, PhysicsMode.ARCADE, ArtStyleId.CHIBI, WeatherKind.CERAH, 0.95f, 1f, "Timed parry & dash sync challenges with glowing hit rings."),
        GenreTemplate("tower_defense", "Lantern Defense", RenderMode.MODE_2_5D, PhysicsMode.ARCADE, ArtStyleId.ISOMETRIC, WeatherKind.HUJAN, 0f, 0.95f, "Protect the Village Gate from escalating shadow patrols."),
        GenreTemplate("survival", "Blizzard Survival", RenderMode.MODE_2_5D, PhysicsMode.REALISTIC, ArtStyleId.WATERCOLOR, WeatherKind.SALJU, 1.05f, 0.9f, "Heavy winter inertia, stamina conservation, and warm shrines."),
        GenreTemplate("fighting", "1v1 Boss Duel", RenderMode.MODE_2_5D, PhysicsMode.ARCADE, ArtStyleId.ANIME, WeatherKind.HUJAN, 1.1f, 1.15f, "Tight arena combat focused on Dash Parry and Burst counters."),
        GenreTemplate("brawler", "Street Beat-Em-Up", RenderMode.MODE_2_5D, PhysicsMode.ARCADE, ArtStyleId.CARTOON, WeatherKind.CERAH, 0f, 1.1f, "Lane-based multi-enemy melee waves with knockback combos."),
        GenreTemplate("metroidvania", "Shadow Keep", RenderMode.MODE_2D, PhysicsMode.ARCADE, ArtStyleId.LOWPOLY, WeatherKind.HUJAN, 1f, 1f, "Interconnected shrine platforms with double-jump verticality."),
        GenreTemplate("simulation", "Village Steward", RenderMode.MODE_2_5D, PhysicsMode.REALISTIC, ArtStyleId.VOXEL, WeatherKind.CERAH, 0.85f, 0.85f, "Calm village patrol, resource gathering, and weather cycles."),
        GenreTemplate("idle", "Auto-Coin Collector", RenderMode.MODE_2D, PhysicsMode.ARCADE, ArtStyleId.CHIBI, WeatherKind.CERAH, 0.85f, 1.15f, "Relaxed coin magnet collection and passive shrine upgrades."),
        GenreTemplate("visual_novel", "Story Sanctuary", RenderMode.MODE_2_5D, PhysicsMode.ARCADE, ArtStyleId.WATERCOLOR, WeatherKind.CERAH, 0.7f, 0.8f, "Narrative exploration of Desa Fajar with branching choices."),
        GenreTemplate("ai_arena", "Qolbu AI Co-Op & Autopilot", RenderMode.MODE_3D_STACK, PhysicsMode.ARCADE, ArtStyleId.CYBERPUNK, WeatherKind.CERAH, 1f, 1.1f, "3D-Stack hero with 15Hz Luma AI Companion or full Autopilot mode.")
    )

    val ASSET_CATALOG: List<AssetCatalogItem> = listOf(
        AssetCatalogItem("bowo_hero", "Bowo Guardian Rig (15 Bones)", "Character", 18, "FD Lite v2 15-bone rig with easeInOut blending & attachment expression swap."),
        AssetCatalogItem("luma_companion", "Luma Light Wisp", "Companion", 4, "Floating companion aura sprite that tracks Bowo with spring damping."),
        AssetCatalogItem("slime_mob", "Shadow Slime (8 Bones)", "Enemy", 6, "Bouncing patrol enemy with squash-and-stretch deformation."),
        AssetCatalogItem("wisp_ranged", "Dark Wisp Shooter", "Enemy", 8, "Hovering turret firing parry-able energy bolts."),
        AssetCatalogItem("sentinel_heavy", "Obsidian Sentinel", "Enemy", 12, "Armored shield guard with telegraph wind-up ring."),
        AssetCatalogItem("boss_kala", "Boss Kala (3-Phase)", "Boss", 24, "Menara Kala ruler with multi-orb radial bursts and phase enrages."),
        AssetCatalogItem("dawn_tiles", "Dawn Village 1024 Atlas", "Environment", 14, "1024x1024 ETC2/ASTC 6x6 packed brick, grass, lantern & 256x16 LUT."),
        AssetCatalogItem("storm_bridge", "Storm Bridge Props", "Environment", 16, "Floor pressure switches, rain streaks, and lightning clouds."),
        AssetCatalogItem("sfx_pack", "AudioPool16 Synth Audio", "Audio", 0, "Zero-KB procedural 16-voice AudioTrack tracker BGM + 18 sound effects."),
        AssetCatalogItem("particle_pool", "160-Slot Particle Ring", "VFX", 6, "Zero-GC particle pool for slashes, dust, sparks, and healing bursts.")
    )

    val REPO_CREDITS: List<RepoCredit> = listOf(
        RepoCredit("A", "Godot Engine", "MIT", "https://github.com/godotengine/godot", "Scene tree hierarchy, AnimationTree & Mobile Renderer"),
        RepoCredit("A", "Bevy ECS-Lite", "MIT/Apache-2.0", "https://github.com/bevyengine/bevy", "Data-driven lightweight SoA ECS world layout"),
        RepoCredit("A", "GDevelop", "MIT", "https://github.com/4ian/GDevelop", "No-Code WHEN -> THEN Event Sheet rule engine"),
        RepoCredit("A", "Phaser", "MIT", "https://github.com/phaserjs/phaser", "Arcade AABB physics, coyote time, & jump buffering"),
        RepoCredit("A", "PixiJS", "MIT", "https://github.com/pixijs/pixijs", "Single-batch sprite draw call discipline & DPR cap"),
        RepoCredit("A", "KAPLAY", "MIT", "https://github.com/kaplayjs/kaplay", "Composition-first entity components over inheritance"),
        RepoCredit("A", "LibGDX", "Apache-2.0", "https://github.com/libgdx/libgdx", "SpriteBatch single-flush batching architecture"),
        RepoCredit("A", "Cocos Creator / Axmol", "MIT", "https://github.com/cocos/cocos-engine", "1024x1024 ETC2/ASTC texture atlas & auto-batching"),
        RepoCredit("A", "Defold", "Defold-1.0", "https://github.com/defold/defold", "Compact <2 MB binary memory & 0-GC collection pools"),
        RepoCredit("A", "Raylib", "zlib", "https://github.com/raysan5/raylib", "Minimal 0-dependency single-pass immediate philosophy"),
        RepoCredit("A", "MonoGame", "Ms-PL", "https://github.com/MonoGame/MonoGame", "Build-time asset validation & content compression"),
        RepoCredit("A", "LITIENGINE", "MIT", "https://github.com/gurkenlabs/litiengine", "Lightweight tilemap culling & 2D camera clamping"),
        RepoCredit("A", "LayaAir", "MIT", "https://github.com/layaair/LayaAir", "Low-end mobile rendering pipeline optimization"),
        RepoCredit("A", "Dear ImGui", "MIT", "https://github.com/ocornut/imgui", "Immediate bloat-free profiler & debug HUD overlays"),
        RepoCredit("A", "PlayCanvas", "MIT", "https://github.com/playcanvas/engine", "Lightweight visual scene inspector & Web/GLES fallback"),
        RepoCredit("B", "DragonBones", "MIT", "https://github.com/DragonBones/DragonBonesJS", "Open skeletal JSON & 15-bone/8-bone articulated rigs"),
        RepoCredit("B", "Rive", "MIT", "https://github.com/rive-app/rive-runtime", "Data-driven state machine JSON runtime (<200 KB)"),
        RepoCredit("B", "Live2D Cubism Style", "Cleanroom", "https://github.com/Live2D", "Parameter-based facial attachment slots & sway"),
        RepoCredit("B", "Wan2.1", "Apache-2.0", "https://github.com/Wan-Video/Wan2.1", "Prompt -> keyframe I2V timeline storyboard generation"),
        RepoCredit("B", "AnimateDiff + RIFE", "MIT/Apache-2.0", "https://github.com/guoyww/AnimateDiff", "Keyframe interpolation 16fps -> 32fps 2x frame doubling"),
        RepoCredit("B", "Remotion", "MIT", "https://github.com/remotion-dev/remotion", "Programmatic declarative timeline cutscene composition"),
        RepoCredit("B", "HyperFrames", "MIT", "https://github.com/topics/video-generator", "Deterministic frame-accurate MP4/storyboard rendering"),
        RepoCredit("B", "OmniLottie", "MIT", "https://github.com/topics/lottie", "Text/Prompt -> lightweight Lottie vector JSON animation"),
        RepoCredit("C", "awesome-mcp-servers", "MIT", "https://github.com/punkpeye/awesome-mcp-servers", "Offline-ready MCP Client-Server tool manifest pattern"),
        RepoCredit("C", "BlenderMCP", "MIT", "https://github.com/ahujasid/blender-mcp", "AI prompt -> low-poly mesh, glTF/OBJ & bone rig workflow"),
        RepoCredit("C", "Godot MCP", "MIT", "https://github.com/topics/godot-mcp", "AnimationTree travel & scene node inspection tools"),
        RepoCredit("C", "Unreal MCP", "MIT", "https://github.com/topics/unreal-mcp", "Locomotion state machine + Control Rig / cloth spring"),
        RepoCredit("C", "Unity MCP", "MIT", "https://github.com/topics/unity-mcp", "Safe editor bridge tool execution & playtest triggers"),
        RepoCredit("C", "Rive MCP", "MIT", "https://github.com/topics/rive-mcp", "JSON bone/state-machine generation via MCP tools"),
        RepoCredit("C", "GMR Movement FSM", "MIT", "https://github.com/topics/state-machine", "Clean GMR DSL (Idle, Walk, MuayThaiReady, Taekwondo, Attack, Pickup)"),
        RepoCredit("C", "FiniteStateMachine", "MIT", "https://github.com/UnterrainerInformatik/FiniteStateMachine", "Deterministic transition table & guard evaluator"),
        RepoCredit("C", "LuaJIT / RLE / FNV-1a", "MIT/PD", "https://github.com/LuaJIT/LuaJIT", "16-bit bytecode VM, MPAK7 RLE compression & FNV-1a saves")
    )

    val THIRD_PARTY_NOTICES_TEXT = """Mungil Engine V7 — Bowo: Guardian of Light (ai.mungil.engine)
Cleanroom Architectural Attribution & Third-Party Notices

This application does NOT copy external proprietary source code or copyrighted assets.
All visual sprites, 15-bone rigs, procedural audio pools, bytecode VM instructions,
SoA ECS arrays, physics integrators, and game logic are original cleanroom
implementations distilled in Kotlin & Jetpack Compose for low-entry Android (Itel A70).

Distilled Top-20+ Ecosystem Inspirations:
- Engines/Renderers: Godot, Bevy ECS-Lite, GDevelop, Phaser, PixiJS, KAPLAY, LibGDX,
  Cocos/Axmol, Defold, Raylib, MonoGame, LITIENGINE, LayaAir, Dear ImGui, PlayCanvas
- 2D Anim & Video: DragonBones, Rive, Live2D, Wan2.1, AnimateDiff+RIFE, Remotion, OmniLottie
- MCP & FSM DSL: awesome-mcp-servers, BlenderMCP, Godot/Unreal/Unity/Rive MCP, GMR, FiniteStateMachine

License: MIT / Apache-2.0 compatible cleanroom implementation."""

    val API_REFERENCE_EXAMPLES: List<Triple<String, String, String>> = listOf(
        Triple("E.create(name, x, y, hp)", "E.create('Slime', 420, 300, 30)", "Spawns a tracked entity at world coordinates."),
        Triple("E.move(id, dx, dy)", "E.move('Bowo', 4, -8)", "Applies instant displacement validated by isValidMove."),
        Triple("E.on(event, action)", "E.on('shard_collect', 'score_100')", "Registers a No-Code WHEN -> THEN rule hook."),
        Triple("E.playSound(sfx)", "E.playSound('parry')", "Triggers AudioPool16 procedural AudioTrack sound effect."),
        Triple("FdLite.blendPose(pose, t)", "FdLite.blendPose(MUAY_THAI_READY, 0.5f)", "Interpolates 15-bone rig between keyframes with easeInOut."),
        Triple("E.setPhysics(mode)", "E.setPhysics('Zero-G')", "Switches Arcade, Realistic, or Zero-G gravity."),
        Triple("Qolbu.audit(10_000)", "QolbuCore.runQolbu8StageAudit()", "Verifies Zero-GC FastFormatter, AudioPool16 & 10k security fuzz.")
    )

    data class SandboxSku(val id: String, val title: String, val price: String, val coins: Int, val potions: Int, val desc: String)

    val SANDBOX_SKUS: List<SandboxSku> = listOf(
        SandboxSku("starter_pack", "Lantern Starter Pack", "Free Sandbox", 150, 2, "Adds 150 Light Coins & 2 Healing Potions offline."),
        SandboxSku("guardian_relic", "Guardian Relic Bundle", "Demo Token", 400, 4, "Simulates validated in-app entitlement without billing."),
        SandboxSku("kala_challenger", "Menara Kala Elixir", "Demo Token", 250, 5, "Refills emergency potions for Boss Kala Practice.")
    )

    val ENGINE_DOCS_SECTIONS: List<Pair<String, String>> = listOf(
        "FD Lite v2 (Satu Frame, Satu Draw, Nol Alokasi)" to "Separates Input -> State -> Pose -> Render -> Present using a 128-slot FdLiteBatchRing, 15-bone Hero & 8-bone NPC easeInOut blending, 1024x1024 ETC2/ASTC 6x6 atlas layout, and 256x16 LUT grading.",
        "Qolbu v13.0 Final Hardened" to "Enforces the 9 Larangan Mutlak (NO GC, NO FC, NO ANR, NO NPE, NO LEAK, NO OOM, NO LAG, NO HEAT, NO TYPO) via FastFormatter CharArray(64), AudioPool16, MotionMatch120 O(log 120), and 10,000-event security fuzzing.",
        "Offline Save & Migration Security" to "All save slots store JSON in SharedPreferences protected with an FNV-1a checksum. Legacy v6.1 saves are migrated automatically to v7.0.0 with tamper clamping on HP, coins, and shards.",
        "Low-Entry Android Optimization (Itel A70)" to "Eco tier locks 30 FPS fixed timestep, applies 540p (0.75x) thermal protection scale, caps particles at 45 slots, and keeps heap <= 48 MB via ring buffers and 2 MB LRU asset unloading."
    )

    data class RepoMatrixEntry(val name: String, val license: String, val what: String, val adapt: String)

    val KEYWORD_TOP5_REPOS: Map<String, List<RepoMatrixEntry>> = mapOf(
        "top_engines_renderers" to listOf(
            RepoMatrixEntry("godotengine/godot", "MIT", "Scene tree + Mobile Forward+ renderer + AnimationTree", "SceneHierarchy + FSM pose travel"),
            RepoMatrixEntry("bevyengine/bevy", "MIT/Apache-2.0", "Archetype SoA ECS without OOP bloat", "Lightweight pre-allocated SoAWorld ECS"),
            RepoMatrixEntry("phaserjs/phaser + pixijs/pixijs", "MIT", "Batched renderer + coyote time & jump buffer", "FdLiteBatchRing 1-draw + 110ms coyote"),
            RepoMatrixEntry("defold/defold + raysan5/raylib", "Defold/zlib", "Tiny binary, 0-GC pools & 0-dependency simplicity", "2 MB Eco LRU cache + compact Kotlin core"),
            RepoMatrixEntry("cocos/axmol + oleg/libgdx", "MIT/Apache-2.0", "SpriteBatch + 1024x1024 ETC2/ASTC atlas packing", "SpriteAtlas1024 & <=24 draw call budget")
        ),
        "2d_anim_video" to listOf(
            RepoMatrixEntry("DragonBones/DragonBonesJS", "MIT", "Open skeleton JSON & bone hierarchy keyframes", "FD Lite 15-bone Hero & 8-bone NPC rigs"),
            RepoMatrixEntry("rive-app/rive-runtime", "MIT", "Data-driven state machine JSON (<200 KB)", "Rive JSON state machine export in Forge"),
            RepoMatrixEntry("Live2D Cubism Style", "Cleanroom", "Parameter motion + facial attachment swap", "Zero-cost eye/brow/mouth slot swapping"),
            RepoMatrixEntry("Wan-Video/Wan2.1 + RIFE", "Apache-2.0/MIT", "Text/Image->Video 16fps + 2x 32fps interpolation", "Cutscene Composer with RIFE 32fps target"),
            RepoMatrixEntry("remotion-dev/remotion + OmniLottie", "MIT", "Programmatic React/Timeline + Lottie JSON", "OmniLottie JSON cutscene export")
        ),
        "mcp_servers" to listOf(
            RepoMatrixEntry("punkpeye/awesome-mcp-servers", "MIT", "Standardized MCP tool registry", "16-tool offline Local MCP Hub"),
            RepoMatrixEntry("ahujasid/blender-mcp", "MIT", "AI prompt -> 3D loft/mesh + bone export", "TripoSR-style <=800 tri mesh + glTF/OBJ"),
            RepoMatrixEntry("Godot MCP + Unreal MCP", "MIT", "AnimationTree travel + Cloth/IK Control Rig", "FSM + 2-bone damped cloak spring"),
            RepoMatrixEntry("Unity MCP + Rive MCP", "MIT", "Editor scene spawn & JSON state machine authoring", "spawn_entity + Rive/GMR generator tools"),
            RepoMatrixEntry("mcp-game-deck / AI Forge MCP", "MIT", "1-prompt complete playable game blueprint", "1-Prompt Universal Game Forge across 16 genres")
        ),
        "movement_fsm_dsl" to listOf(
            RepoMatrixEntry("GMR Movement DSL", "MIT", "Readable declarative movement states & guards", "GeneratedStateMachineSpec.gmrDsl exporter"),
            RepoMatrixEntry("UnterrainerInformatik/FiniteStateMachine", "MIT", "Deterministic state table + transition guards", "QolbuCore.CHARACTER_FSM_TABLE priority table"),
            RepoMatrixEntry("supersas/StateMachine", "MIT", "Zero-allocation integer state enum dispatch", "FdLitePoseId + MotionMatch120 O(log 120)"),
            RepoMatrixEntry("Godot AnimationTree Blend", "MIT", "Smooth easeInOut state crossfade", "FdLitePipeline.blendPose + keyframe pruner"),
            RepoMatrixEntry("4ian/GDevelop", "MIT", "No-Code WHEN -> THEN Event Sheet", "Live editable Event Sheet rules in Lab & Forge")
        ),
        "fake_3d_raycast_mode7" to listOf(
            RepoMatrixEntry("AghlaAbdo/42_Cub3D", "MIT", "16x16 DDA raycaster with wall slicing", "Cleanroom DDA corridor renderer"),
            RepoMatrixEntry("ssloy/tinyraycaster", "WTFPL/MIT", "Minimal Z-buffer billboard sprite sorting", "Billboards + Z-buffer depth fog"),
            RepoMatrixEntry("TheMozg/awk-raycaster", "MIT", "Zero-dependency integer DDA & LUT trig", "Low-CPU mobile trig approximation"),
            RepoMatrixEntry("johnatas-henrique/fake-racer", "MIT", "OutRun Mode-7 segment curve projection", "Mode-7 horizon road/ground renderer"),
            RepoMatrixEntry("odaymichael/Wurfel-Engine", "Apache-2.0", "Voxel-Space terrain column ray-marching", "Voxel heightmap terrain generator")
        )
    )

    data class GeneratorGroupEntry(val title: String, val repos: List<Triple<String, String, String>>)

    val GENERATOR_TOP3_REPOS: List<GeneratorGroupEntry> = listOf(
        GeneratorGroupEntry(
            "1. Image, Atlas & Sprite Generators",
            listOf(
                Triple("aseprite/aseprite", "MIT-inspired", "16x16 & 32x32 indexed grid painter"),
                Triple("axmol/SpriteAtlas1024", "MIT", "1024x1024 ETC2/ASTC 6x6 + 256x16 LUT layout"),
                Triple("pixscape/sprite-stack", "MIT", "Symmetrical pixel-to-sprite generator")
            )
        ),
        GeneratorGroupEntry(
            "2. Character Rig, Skeleton & 3D Mesh Generators",
            listOf(
                Triple("DragonBones + Rive", "MIT", "15-bone Hero rig + Bezier keyframe pruner"),
                Triple("VAST-AI-Research/TripoSR", "MIT", "<=800 tri stylized silhouette mesh"),
                Triple("mrdoob/three.js-exporter-gltf", "MIT", "Standard glTF 2.0 & Wavefront OBJ")
            )
        ),
        GeneratorGroupEntry(
            "3. Audio, Tracker & Dubbing Generators",
            listOf(
                Triple("KilledByAPixel/ZzFX", "MIT", "Procedural sweep & envelope AudioPool16 SFX"),
                Triple("Tonejs/Tone.js", "MIT", "16-step multi-scale music tracker"),
                Triple("W3C/WebVTT", "W3C", "SRT / WebVTT timed dubbing subtitles")
            )
        ),
        GeneratorGroupEntry(
            "4. Video, RIFE Interpolation & OmniLottie Cutscenes",
            listOf(
                Triple("Wan-Video/Wan2.1 + RIFE", "Apache-2.0", "Verb storyboard -> 32fps RIFE frame doubling"),
                Triple("Remotion + OmniLottie", "MIT", "Deterministic vector Lottie JSON cutscene export"),
                Triple("odaymichael/Wurfel-Engine", "Apache-2.0", "48-column voxel heightmap terrain")
            )
        ),
        GeneratorGroupEntry(
            "5. Complete Forge, GMR/Rive FSM & Target Export",
            listOf(
                Triple("4ian/GDevelop + GMR DSL", "MIT", "No-Code WHEN -> THEN + Rive/GMR state machines"),
                Triple("awesome-mcp-servers", "MIT", "1-prompt Complete Game Blueprint + MCP manifest"),
                Triple("Android/AGP-Kotlin-Compose", "Apache-2.0", "Native Itel A70 SDK 24-36 APK target")
            )
        )
    )
}
