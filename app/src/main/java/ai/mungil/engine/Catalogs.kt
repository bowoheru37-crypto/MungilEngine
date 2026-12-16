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

    val MUNGIL_SUBSYSTEM_SPECS: List<MungilSubsystemSpec> = listOf(
        MungilSubsystemSpec("A", "Mungil SceneHierarchy", "ai.mungil.engine.SceneHierarchy", "Keep-world parent-child tree, bounds checks & collider overlap solver"),
        MungilSubsystemSpec("A", "Mungil SoAWorld ECS", "ai.mungil.engine.SoAWorld", "Pre-allocated 1024-slot Structure-of-Arrays pool with O(1) free-list"),
        MungilSubsystemSpec("A", "Mungil EventSheet", "ai.mungil.engine.EventRuleSpec", "No-Code WHEN -> THEN reactive rule trigger & action evaluator"),
        MungilSubsystemSpec("A", "Mungil ArcadePhysics", "ai.mungil.engine.GameSimulation", "Swept AABB / Circle physics with 110ms coyote time & jump buffer"),
        MungilSubsystemSpec("A", "Mungil FdLiteBatchRing", "ai.mungil.engine.FdLiteBatchRing", "Single-flush 128-quad batch ring & <=24 draw-call discipline"),
        MungilSubsystemSpec("A", "Mungil SpriteAtlas1024", "ai.mungil.engine.SpriteAtlas1024", "1024x1024 ETC2/ASTC 6x6 packed sprite layout + 256x16 LUT grading"),
        MungilSubsystemSpec("A", "Mungil EcoBudget Cache", "ai.mungil.engine.AssetManager", "2 MB ref-counted LRU asset eviction protecting pinned hero rigs"),
        MungilSubsystemSpec("A", "Mungil Frustum & Tile Cull", "ai.mungil.engine.Culling", "Zero-alloc primitive viewport culling & bounded camera clamping"),
        MungilSubsystemSpec("B", "Mungil 15-Bone Rig", "ai.mungil.engine.FdLitePipeline", "Articulated 15-bone Hero & 8-bone NPC rigs with easeInOut pose blend"),
        MungilSubsystemSpec("B", "Mungil StateMachine DSL", "ai.mungil.engine.GeneratedStateMachineSpec", "Table-driven zero-allocation FSM transition & guard evaluator"),
        MungilSubsystemSpec("B", "Mungil Attachment Slots", "ai.mungil.engine.FdLitePipeline", "Parameter-based eye/brow/mouth slot swaps + 2-bone cloak spring"),
        MungilSubsystemSpec("B", "Mungil Storyboard Composer", "ai.mungil.engine.GeneratedCutsceneSpec", "Verb-driven timeline keyframes with 32fps frame interpolation"),
        MungilSubsystemSpec("C", "Mungil Local MCP Hub", "ai.mungil.engine.AiMcpAgent", "Offline Client -> Server -> Editor Bridge with bounded tool dispatch"),
        MungilSubsystemSpec("C", "Mungil Low-Poly Loft", "ai.mungil.engine.MeshAndBlueprintGenerators", "Prompt -> <=800-triangle silhouette mesh, LODs, glTF 2.0 & OBJ"),
        MungilSubsystemSpec("C", "Mungil Bytecode VM & MPAK7", "ai.mungil.engine.BytecodeVm", "16-register bytecode VM, MPAK7 RLE container & FNV-1a saves"),
        MungilSubsystemSpec("C", "Mungil Portable Core + GLES3", "ai.mungil.engine.Gles3RuntimeDriver", "Fixed-timestep simulation + EGL/GLES3 snapshot renderer with Canvas fallback")
    )

    val MUNGIL_ECOSYSTEM_NOTICE = """Mungil Engine V7 — Bowo: Guardian of Light (ai.mungil.engine)
Unified Self-Contained Mungil Ecosystem Notice

All runtime engines, scene graphs, 15-bone rigs, procedural audio pools,
bytecode VM instructions, SoA ECS arrays, GLES3/Canvas renderers, low-poly mesh
generators, local AI planners, and MCP tools run natively inside Mungil Engine.
Zero external engine runtimes or third-party repository connectors are required.

Mungil Native Subsystems:
- Core & World: SoAWorld 1024 ECS, SceneHierarchy, SpatialHashGrid, GameSimulation
- Graphics & 3D: FD Lite v2 Batch Ring, GLES3 Snapshot Driver, DDA Raycast, Mode-7, Voxel, Loft3D
- Animation & AI: MotionMatch120, Table-Driven FSM, Storyboard 32fps, LocalAiCore Tier-0, Arena AI
- Audio & Persistence: AudioPool16, SpatialAudioMixer, Bytebeat, BytecodeVm MPAK7, StorageRepository"""

    val MUNGIL_ECOSYSTEM_MODULES: List<MungilEcosystemModule> = listOf(
        MungilEcosystemModule("mungil_dda_raycast", "mungil/dda-corridor-raycast", "ai.mungil.engine.dda", MungilModuleCategory.FAKE_3D_RAYCAST, "V7.0", "DDA-16x16", "16x16 grid DDA raycast, wall column slicing, yaw Camera C & Z-fog.", listOf(PerspectiveConnectorId.FAKE_3D_RAYCAST, PerspectiveConnectorId.FIRST_PERSON), HybridRender5Mode.RAYCAST_PSEUDO3D, Camera3DPresetId.FPS_RAYCAST, 24, 1200),
        MungilEcosystemModule("mungil_column_caster", "mungil/billboard-zbuffer", "ai.mungil.engine.billboard", MungilModuleCategory.FAKE_3D_RAYCAST, "V7.0", "Z-Buffer", "Zero-alloc LUT DDA stepping with billboard Z-buffer sprite sorting.", listOf(PerspectiveConnectorId.FAKE_3D_RAYCAST, PerspectiveConnectorId.FIRST_PERSON, PerspectiveConnectorId.PSEUDO_3D_ZSTACK), HybridRender5Mode.RAYCAST_PSEUDO3D, Camera3DPresetId.FPS_RAYCAST, 18, 800),
        MungilEcosystemModule("mungil_mode7_horizon", "mungil/mode7-floorcast", "ai.mungil.engine.mode7", MungilModuleCategory.MODE7_VOXEL, "V7.0", "Mode-7", "Scanline perspective floor strip casting & curved horizon depth sprites.", listOf(PerspectiveConnectorId.PARALLAX_2_5D, PerspectiveConnectorId.THIRD_PERSON), HybridRender5Mode.MODE7_VOXEL, Camera3DPresetId.FOLLOW_3_4, 16, 1600),
        MungilEcosystemModule("mungil_voxel_terrain", "mungil/voxel-heightmap", "ai.mungil.engine.voxel", MungilModuleCategory.MODE7_VOXEL, "V7.0", "Voxel-2.5D", "48-column heightmap terrain ray-marching & isometric voxel elevation.", listOf(PerspectiveConnectorId.PSEUDO_3D_ZSTACK, PerspectiveConnectorId.ISOMETRIC, PerspectiveConnectorId.PARALLAX_2_5D), HybridRender5Mode.MODE7_VOXEL, Camera3DPresetId.FOLLOW_3_4, 24, 6400),
        MungilEcosystemModule("mungil_iso_painter", "mungil/isometric-painter", "ai.mungil.engine.iso", MungilModuleCategory.ISOMETRIC_2_5D, "V7.0", "Iso-2:1", "Depth-sorted 2:1 isometric diamond tiles, extruded prisms & picking.", listOf(PerspectiveConnectorId.ISOMETRIC, PerspectiveConnectorId.HEXAGONAL, PerspectiveConnectorId.TOP_DOWN), HybridRender5Mode.ISOMETRIC_PAINTER, Camera3DPresetId.ISO_FIXED, 20, 4200),
        MungilEcosystemModule("mungil_sprite_stack", "mungil/sprite-zstack-5", "ai.mungil.engine.zstack", MungilModuleCategory.ISOMETRIC_2_5D, "V7.0", "5-Slice", "5-slice Z-stack sprite extrusion, articulated limbs & contact shadows.", listOf(PerspectiveConnectorId.PSEUDO_3D_ZSTACK, PerspectiveConnectorId.ISOMETRIC, PerspectiveConnectorId.PARALLAX_2_5D), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 20, 3600),
        MungilEcosystemModule("mungil_fdlite_batch", "mungil/fdlite-batch-v2", "ai.mungil.engine.fdlite", MungilModuleCategory.CORE_RUNTIME, "V7.0", "1-Draw", "1024x1024 ETC2/ASTC 6x6 atlas, 128-quad batch ring & 256x16 LUT grading.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.PARALLAX_2_5D, PerspectiveConnectorId.THIRD_PERSON), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 18, 12000),
        MungilEcosystemModule("mungil_soa_ecs", "mungil/soa-zero-gc-ecs", "ai.mungil.engine.soa", MungilModuleCategory.CORE_RUNTIME, "V7.0", "Zero-GC", "Pre-allocated 1024-slot SoAWorld + FastFormatter CharArray(64) HUD.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.TOP_DOWN), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 16, 12000),
        MungilEcosystemModule("mungil_event_sheet", "mungil/nocode-eventsheet", "ai.mungil.engine.rules", MungilModuleCategory.CORE_RUNTIME, "V7.0", "WHEN->THEN", "Reactive No-Code event sheet rules, 110ms coyote time & physics presets.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.TOP_DOWN, PerspectiveConnectorId.PARALLAX_2_5D), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 18, 8000),
        MungilEcosystemModule("mungil_gles3_scene", "mungil/gles3-snapshot-3d", "ai.mungil.engine.gles3", MungilModuleCategory.CORE_RUNTIME, "V7.0", "GLES3", "EGL/GLES3 snapshot scene renderer with automatic Canvas 2D fallback.", listOf(PerspectiveConnectorId.THIRD_PERSON, PerspectiveConnectorId.ISOMETRIC, PerspectiveConnectorId.FIRST_PERSON), HybridRender5Mode.REAL_3D_LOWPOLY, Camera3DPresetId.FOLLOW_3_4, 24, 16000),
        MungilEcosystemModule("mungil_15bone_rig", "mungil/15bone-motionmatch", "ai.mungil.engine.rig", MungilModuleCategory.MESH_ANIM_GENERATORS, "V7.0", "15-Bone", "15-bone Hero / 8-bone NPC skeletal blending + MotionMatch120 + keyframe pruner.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.PSEUDO_3D_ZSTACK), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 12, 400),
        MungilEcosystemModule("mungil_lowpoly_loft", "mungil/lowpoly-3d-loft", "ai.mungil.engine.mesh3d", MungilModuleCategory.MESH_ANIM_GENERATORS, "V7.0", "<=800-Tri", "Prompt -> decimated <=800-tri 3D mesh, 3-tier LOD, glTF 2.0 & OBJ export.", listOf(PerspectiveConnectorId.PSEUDO_3D_ZSTACK, PerspectiveConnectorId.THIRD_PERSON, PerspectiveConnectorId.ISOMETRIC), HybridRender5Mode.REAL_3D_LOWPOLY, Camera3DPresetId.FOLLOW_3_4, 14, 800),
        MungilEcosystemModule("mungil_storyboard_32", "mungil/storyboard-32fps", "ai.mungil.engine.storyboard", MungilModuleCategory.MESH_ANIM_GENERATORS, "V7.0", "32fps", "Verb-driven timeline keyframes with 32fps interpolation & JSON export.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.PARALLAX_2_5D), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 14, 800),
        MungilEcosystemModule("mungil_fsm_table", "mungil/table-fsm-dsl", "ai.mungil.engine.fsm", MungilModuleCategory.AI_FORGE_MCP, "V7.0", "FSM-DSL", "Deterministic zero-GC FSM transition table (Idle, Walk, Dash, Attack, KO).", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.TOP_DOWN, PerspectiveConnectorId.ISOMETRIC), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 16, 4000),
        MungilEcosystemModule("mungil_mcp_bridge", "mungil/local-mcp-forge", "ai.mungil.engine.mcp", MungilModuleCategory.AI_FORGE_MCP, "V7.0", "MCP+AI", "Local AI Tier-0 prompt analyzer, 1-prompt Game Forge & 16-tool MCP hub.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.ISOMETRIC, PerspectiveConnectorId.HEXAGONAL, PerspectiveConnectorId.TOP_DOWN, PerspectiveConnectorId.THIRD_PERSON), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 20, 12000)
    )

    fun filterMungilModules(
        query: String,
        category: MungilModuleCategory = MungilModuleCategory.ALL
    ): List<MungilEcosystemModule> {
        val q = query.trim().lowercase()
        return MUNGIL_ECOSYSTEM_MODULES.filter { item ->
            val catMatch = category == MungilModuleCategory.ALL || item.category == category
            val qMatch = q.isEmpty() ||
                item.name.lowercase().contains(q) ||
                item.capabilitySummary.lowercase().contains(q) ||
                item.category.label.lowercase().contains(q) ||
                item.supportedPerspectives.any { it.id.lowercase().contains(q) }
            catMatch && qMatch
        }
    }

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

    data class EcosystemMatrixEntry(val name: String, val layer: String, val what: String, val adapt: String)

    val MUNGIL_ECOSYSTEM_MATRIX: Map<String, List<EcosystemMatrixEntry>> = mapOf(
        "core_renderers" to listOf(
            EcosystemMatrixEntry("Mungil SceneHierarchy", "Layer 9", "Keep-world parent-child tree + physics preset inspector", "SceneHierarchy + FSM pose travel"),
            EcosystemMatrixEntry("Mungil SoAWorld ECS", "Layer 0", "Zero-GC pre-allocated Structure-of-Arrays entity pool", "1024-slot SoAWorld + free-list"),
            EcosystemMatrixEntry("Mungil FdLiteBatchRing", "Layer 3", "1-draw quad batching + 110ms coyote time & jump buffer", "FdLiteBatchRing + GameSimulation"),
            EcosystemMatrixEntry("Mungil Eco AssetManager", "Layer 1", "2 MB ref-counted LRU cache protecting pinned hero rigs", "2 MB Eco LRU + BytecodeVm"),
            EcosystemMatrixEntry("Mungil SpriteAtlas1024", "Layer 1", "1024x1024 ETC2/ASTC 6x6 atlas + 256x16 LUT grading", "SpriteAtlas1024 & <=24 draw call budget")
        ),
        "anim_storyboard" to listOf(
            EcosystemMatrixEntry("Mungil 15-Bone Hero Rig", "Layer 4", "Articulated 15-bone Hero & 8-bone NPC rigs", "FD Lite 15-bone & 8-bone keyframes"),
            EcosystemMatrixEntry("Mungil Table FSM", "Layer 5", "Data-driven state machine JSON & transition guards", "stateMachineJson export in Forge"),
            EcosystemMatrixEntry("Mungil Face Slots", "Layer 4", "Parameter motion + facial attachment slot swap", "Zero-cost eye/brow/mouth swapping"),
            EcosystemMatrixEntry("Mungil Storyboard 32fps", "Layer 11", "Verb storyboard keyframes + 2x 32fps frame interpolation", "Cutscene Composer 32fps target"),
            EcosystemMatrixEntry("Mungil Timeline JSON", "Layer 11", "Programmatic declarative timeline & storyboard export", "Storyboard JSON cutscene export")
        ),
        "mcp_and_ai" to listOf(
            EcosystemMatrixEntry("Mungil Local MCP Hub", "Layer 11", "Standardized offline Client-Server tool registry", "16-tool offline Local MCP Hub"),
            EcosystemMatrixEntry("Mungil Low-Poly 3D Loft", "Forge 3D", "AI prompt -> <=800-tri mesh + glTF 2.0 / OBJ export", "MeshAndBlueprintGenerators <=800 tri"),
            EcosystemMatrixEntry("Mungil Cloth Spring", "Layer 4", "Animation FSM travel + 2-bone damped cloak spring", "FSM + 2-bone damped cloak spring"),
            EcosystemMatrixEntry("Mungil LocalAiCore", "Tier 0 AI", "Deterministic prompt parser + hybrid planner", "LocalAiCore + HybridGamePlanner"),
            EcosystemMatrixEntry("Mungil 1-Prompt Forge", "Forge 3D", "1-prompt complete playable game blueprint (16 genres)", "Complete Game Blueprint Forge")
        ),
        "movement_fsm_dsl" to listOf(
            EcosystemMatrixEntry("Mungil FSM DSL", "Layer 5", "Readable declarative movement states & guards", "GeneratedStateMachineSpec.fsmDsl"),
            EcosystemMatrixEntry("Qolbu Priority Table", "Layer 5", "Deterministic priority state table + guards", "QolbuCore.CHARACTER_FSM_TABLE"),
            EcosystemMatrixEntry("MotionMatch120", "Layer 4", "Zero-allocation binary-search pose dispatch", "FdLitePoseId + MotionMatch120 O(log 120)"),
            EcosystemMatrixEntry("FdLite Pose Blender", "Layer 4", "Smooth easeInOut state crossfade", "FdLitePipeline.blendPose + keyframe pruner"),
            EcosystemMatrixEntry("Mungil Event Sheet", "Layer 5", "No-Code WHEN -> THEN reactive rule engine", "Live editable Event Sheet rules")
        ),
        "fake_3d_raycast_mode7" to listOf(
            EcosystemMatrixEntry("Mungil DDA Raycaster", "Connector 8", "16x16 grid DDA raycast with wall slicing", "Cleanroom DDA corridor renderer"),
            EcosystemMatrixEntry("Mungil Z-Buffer Sort", "Connector 7", "Billboard sprite sorting + distance fog", "Billboards + Z-buffer depth fog"),
            EcosystemMatrixEntry("Mungil LUT Trig DDA", "Connector 10", "Zero-alloc fixed-step DDA corridor traversal", "Low-CPU mobile trig approximation"),
            EcosystemMatrixEntry("Mungil Mode-7 Horizon", "Connector 6", "Scanline segment curve floor projection", "Mode-7 horizon road/ground renderer"),
            EcosystemMatrixEntry("Mungil Voxel Terrain", "Forge 3D", "Voxel heightmap terrain column ray-marching", "Voxel heightmap terrain generator")
        )
    )

    data class GeneratorGroupEntry(val title: String, val modules: List<Triple<String, String, String>>)

    val GENERATOR_MODULE_GROUPS: List<GeneratorGroupEntry> = listOf(
        GeneratorGroupEntry(
            "1. Image, Atlas & Sprite Generators",
            listOf(
                Triple("mungil/pixel-grid-painter", "Built-in", "16x16 & 24x24 indexed pixel sprite painter"),
                Triple("mungil/SpriteAtlas1024", "Built-in", "1024x1024 ETC2/ASTC 6x6 + 256x16 LUT layout"),
                Triple("mungil/sprite-zstack", "Built-in", "Symmetrical pixel-to-sprite depth generator")
            )
        ),
        GeneratorGroupEntry(
            "2. Character Rig, Skeleton & 3D Mesh Generators",
            listOf(
                Triple("mungil/15bone-hero-rig", "Built-in", "15-bone Hero rig + Bezier keyframe pruner"),
                Triple("mungil/lowpoly-3d-loft", "Built-in", "<=800 tri stylized silhouette mesh"),
                Triple("mungil/gltf-obj-exporter", "Built-in", "Standard glTF 2.0 & Wavefront OBJ")
            )
        ),
        GeneratorGroupEntry(
            "3. Audio, Tracker & Dubbing Generators",
            listOf(
                Triple("mungil/AudioPool16-SFX", "Built-in", "Procedural sweep & envelope 16-voice SFX"),
                Triple("mungil/Tracker3Ch-Synth", "Built-in", "16-step multi-scale 3-channel music tracker"),
                Triple("mungil/Subtitle-Dubbing", "Built-in", "SRT / WebVTT timed dubbing subtitles + TTS")
            )
        ),
        GeneratorGroupEntry(
            "4. Cutscene, 32fps Interpolation & Voxel Terrain",
            listOf(
                Triple("mungil/Storyboard-32fps", "Built-in", "Verb storyboard -> 32fps frame interpolation"),
                Triple("mungil/Storyboard-JSON", "Built-in", "Deterministic vector timeline JSON cutscene export"),
                Triple("mungil/Voxel-Heightmap", "Built-in", "48-column voxel heightmap terrain")
            )
        ),
        GeneratorGroupEntry(
            "5. Complete Forge, Mungil FSM & Target Export",
            listOf(
                Triple("mungil/EventSheet-FSM", "Built-in", "No-Code WHEN -> THEN + Mungil FSM state machines"),
                Triple("mungil/Local-MCP-Forge", "Built-in", "1-prompt Complete Game Blueprint + MCP manifest"),
                Triple("mungil/Android-Compose-Pack", "Built-in", "Native Itel A70 SDK 21-36 APK target")
            )
        )
    )
}
