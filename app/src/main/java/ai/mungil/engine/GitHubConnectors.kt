package ai.mungil.engine

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

object GitHubConnectors {
    val CURATED_GITHUB_PLUGINS: List<GitHubRepoPlugin> = listOf(
        // Fake 3D & Raycast
        GitHubRepoPlugin("gh_42_cub3d", "AghlaAbdo/42_Cub3D", "https://github.com/AghlaAbdo/42_Cub3D", GitHubRepoCategory.FAKE_3D_RAYCAST, "MIT", "42-School", "16x16 grid DDA raycast, textured wall slicing, yaw-only Camera C.", listOf(PerspectiveConnectorId.FAKE_3D_RAYCAST, PerspectiveConnectorId.FIRST_PERSON), HybridRender5Mode.RAYCAST_PSEUDO3D, Camera3DPresetId.FPS_RAYCAST, 28, 1200),
        GitHubRepoPlugin("gh_tinyraycaster", "ssloy/tinyraycaster", "https://github.com/ssloy/tinyraycaster", GitHubRepoCategory.FAKE_3D_RAYCAST, "WTFPL/MIT", "3.2k★", "Minimalist software raycaster & billboard Z-buffer sprite sorting.", listOf(PerspectiveConnectorId.FAKE_3D_RAYCAST, PerspectiveConnectorId.FIRST_PERSON, PerspectiveConnectorId.PSEUDO_3D_ZSTACK), HybridRender5Mode.RAYCAST_PSEUDO3D, Camera3DPresetId.FPS_RAYCAST, 24, 800),
        GitHubRepoPlugin("gh_awk_raycaster", "TheMozg/awk-raycaster", "https://github.com/TheMozg/awk-raycaster", GitHubRepoCategory.FAKE_3D_RAYCAST, "MIT", "1.1k★", "Zero-dependency integer DDA stepping with tiny LUT trig tables.", listOf(PerspectiveConnectorId.FAKE_3D_RAYCAST, PerspectiveConnectorId.FIRST_PERSON), HybridRender5Mode.RAYCAST_PSEUDO3D, Camera3DPresetId.FPS_RAYCAST, 18, 400),
        // Mode-7 & Voxel Space
        GitHubRepoPlugin("gh_fake_racer", "johnatas-henrique/fake-racer", "https://github.com/johnatas-henrique/fake-racer", GitHubRepoCategory.MODE7_VOXEL, "MIT", "OutRun-JS", "Segment road curve projection + depth-scaled roadside sprites.", listOf(PerspectiveConnectorId.THIRD_PERSON, PerspectiveConnectorId.PARALLAX_2_5D), HybridRender5Mode.MODE7_VOXEL, Camera3DPresetId.FOLLOW_3_4, 20, 2400),
        GitHubRepoPlugin("gh_mode7_floorcast", "Garebear/MODE-7-FLOORCAST", "https://github.com/Garebear", GitHubRepoCategory.MODE7_VOXEL, "MIT", "Mode-7", "Scanline perspective floor casting with zero-WebGL CPU pixel strips.", listOf(PerspectiveConnectorId.PARALLAX_2_5D, PerspectiveConnectorId.THIRD_PERSON), HybridRender5Mode.MODE7_VOXEL, Camera3DPresetId.FOLLOW_3_4, 16, 1600),
        GitHubRepoPlugin("gh_wurfel_engine", "odaymichael/Wurfel-Engine", "https://github.com/odaymichael/Wurfel-Engine", GitHubRepoCategory.MODE7_VOXEL, "Apache-2.0", "Voxel-2.5D", "Heightmap terrain ray-marching & isometric voxel layer stamping.", listOf(PerspectiveConnectorId.PSEUDO_3D_ZSTACK, PerspectiveConnectorId.ISOMETRIC, PerspectiveConnectorId.PARALLAX_2_5D), HybridRender5Mode.MODE7_VOXEL, Camera3DPresetId.FOLLOW_3_4, 24, 6400),
        // Isometric & 2.5D
        GitHubRepoPlugin("gh_trafficcone", "j03m/trafficcone", "https://github.com/j03m/trafficcone", GitHubRepoCategory.ISOMETRIC_2_5D, "MIT", "Iso-2.5D", "Lightweight isometric tile picking, painter sort & extruded prisms.", listOf(PerspectiveConnectorId.ISOMETRIC, PerspectiveConnectorId.HEXAGONAL, PerspectiveConnectorId.TOP_DOWN), HybridRender5Mode.ISOMETRIC_PAINTER, Camera3DPresetId.ISO_FIXED, 20, 4200),
        GitHubRepoPlugin("gh_pixscape", "Pixscape/pixscape", "https://github.com/Pixscape", GitHubRepoCategory.ISOMETRIC_2_5D, "MIT", "2.5D-Canvas", "2.5D layered sprite stacking, depth sorting & soft contact shadows.", listOf(PerspectiveConnectorId.PSEUDO_3D_ZSTACK, PerspectiveConnectorId.ISOMETRIC, PerspectiveConnectorId.PARALLAX_2_5D), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 22, 3600),
        GitHubRepoPlugin("gh_detonator", "ensisoft/detonator", "https://github.com/ensisoft/detonator", GitHubRepoCategory.ISOMETRIC_2_5D, "GPL-3.0", "C++/GLES", "2D/2.5D scene graph hierarchy, container transforms & fixed-step physics.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.SIDE_2D_V, PerspectiveConnectorId.TOP_DOWN, PerspectiveConnectorId.PARALLAX_2_5D), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 26, 8000),
        GitHubRepoPlugin("gh_rbfx", "rbfx/rbfx", "https://github.com/rbfx/rbfx", GitHubRepoCategory.ISOMETRIC_2_5D, "MIT", "1.2k★", "Forward mobile 1-shader pipeline, LOD groups, and node scene serialization.", listOf(PerspectiveConnectorId.THIRD_PERSON, PerspectiveConnectorId.ISOMETRIC, PerspectiveConnectorId.FIRST_PERSON), HybridRender5Mode.REAL_3D_LOWPOLY, Camera3DPresetId.FOLLOW_3_4, 32, 24000),
        // Web & Mobile Engines (Top-20 Ref Integration)
        GitHubRepoPlugin("gh_godot", "godotengine/godot", "https://github.com/godotengine/godot", GitHubRepoCategory.WEB_MOBILE_LIGHTWEIGHT, "MIT", "120k★", "Scene tree + Mobile Renderer + AnimationTree travel pattern.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.ISOMETRIC, PerspectiveConnectorId.THIRD_PERSON), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 24, 16000),
        GitHubRepoPlugin("gh_bevy", "bevyengine/bevy", "https://github.com/bevyengine/bevy", GitHubRepoCategory.WEB_MOBILE_LIGHTWEIGHT, "MIT", "38k★", "Lightweight SoA ECS data-driven queries without GC allocations.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.TOP_DOWN), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 18, 12000),
        GitHubRepoPlugin("gh_gdevelop", "4ian/GDevelop", "https://github.com/4ian/GDevelop", GitHubRepoCategory.WEB_MOBILE_LIGHTWEIGHT, "MIT", "13k★", "No-Code WHEN -> THEN Event Sheet rule engine & multiplayer behaviors.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.TOP_DOWN, PerspectiveConnectorId.PARALLAX_2_5D), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 20, 8000),
        GitHubRepoPlugin("gh_phaser", "phaserjs/phaser", "https://github.com/phaserjs/phaser", GitHubRepoCategory.WEB_MOBILE_LIGHTWEIGHT, "MIT", "40.5k★", "Batched arcade AABB physics, 110ms coyote time & jump buffer.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.TOP_DOWN), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 18, 6000),
        GitHubRepoPlugin("gh_pixijs", "pixijs/pixijs", "https://github.com/pixijs/pixijs", GitHubRepoCategory.WEB_MOBILE_LIGHTWEIGHT, "MIT", "48.4k★", "1-draw sprite batching & DPR scaling for low-entry mobile GPUs.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.PARALLAX_2_5D), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 14, 4000),
        GitHubRepoPlugin("gh_kaplay", "kaplayjs/kaplay", "https://github.com/kaplayjs/kaplay", GitHubRepoCategory.WEB_MOBILE_LIGHTWEIGHT, "MIT", "1.8k★", "Composition-first entity behaviors over deep class inheritance.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.TOP_DOWN), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 16, 4000),
        GitHubRepoPlugin("gh_libgdx", "libgdx/libgdx", "https://github.com/libgdx/libgdx", GitHubRepoCategory.WEB_MOBILE_LIGHTWEIGHT, "Apache-2.0", "23k★", "Legendary SpriteBatch geometry flush & Android Input/Audio portability.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.ISOMETRIC), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 16, 12000),
        GitHubRepoPlugin("gh_cocos", "cocos/cocos-engine", "https://github.com/cocos/cocos-engine", GitHubRepoCategory.WEB_MOBILE_LIGHTWEIGHT, "MIT", "8.4k★", "1024x1024 ETC2/ASTC texture atlas & mobile auto-batching.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.PARALLAX_2_5D, PerspectiveConnectorId.THIRD_PERSON), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 20, 14000),
        GitHubRepoPlugin("gh_defold", "defold/defold", "https://github.com/defold/defold", GitHubRepoCategory.WEB_MOBILE_LIGHTWEIGHT, "Defold-1.0", "5.1k★", "Compact binary runtime, 0-GC collection proxies & rig animation.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.PARALLAX_2_5D, PerspectiveConnectorId.ISOMETRIC), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 18, 18000),
        GitHubRepoPlugin("gh_raylib", "raysan5/raylib", "https://github.com/raysan5/raylib", GitHubRepoCategory.WEB_MOBILE_LIGHTWEIGHT, "zlib", "25k★", "Zero-dependency single-pass immediate design easy to port to Android.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.THIRD_PERSON, PerspectiveConnectorId.FIRST_PERSON), HybridRender5Mode.REAL_3D_LOWPOLY, Camera3DPresetId.FOLLOW_3_4, 18, 8000),
        GitHubRepoPlugin("gh_monogame", "MonoGame/MonoGame", "https://github.com/MonoGame/MonoGame", GitHubRepoCategory.WEB_MOBILE_LIGHTWEIGHT, "Ms-PL", "12k★", "Build-time asset validation & content pipeline compression.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.ISOMETRIC), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 20, 10000),
        GitHubRepoPlugin("gh_litiengine", "gurkenlabs/litiengine", "https://github.com/gurkenlabs/litiengine", GitHubRepoCategory.WEB_MOBILE_LIGHTWEIGHT, "MIT", "2.8k★", "Lightweight Java/Kotlin-friendly tilemap & 2D viewport camera clamping.", listOf(PerspectiveConnectorId.TOP_DOWN, PerspectiveConnectorId.SIDE_2D_H), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 16, 4000),
        GitHubRepoPlugin("gh_layaair", "layaair/LayaAir", "https://github.com/layaair/LayaAir", GitHubRepoCategory.WEB_MOBILE_LIGHTWEIGHT, "MIT", "2.9k★", "Mature low-end Android mobile GPU rendering budget presets.", listOf(PerspectiveConnectorId.PARALLAX_2_5D, PerspectiveConnectorId.THIRD_PERSON), HybridRender5Mode.REAL_3D_LOWPOLY, Camera3DPresetId.FOLLOW_3_4, 22, 16000),
        GitHubRepoPlugin("gh_imgui", "ocornut/imgui", "https://github.com/ocornut/imgui", GitHubRepoCategory.WEB_MOBILE_LIGHTWEIGHT, "MIT", "77.2k★", "Bloat-free immediate debug HUD & live profiler overlays.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.THIRD_PERSON), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 12, 2000),
        GitHubRepoPlugin("gh_playcanvas", "playcanvas/engine", "https://github.com/playcanvas/engine", GitHubRepoCategory.WEB_MOBILE_LIGHTWEIGHT, "MIT", "10.3k★", "Lightweight scene inspector & WebGPU/GLES3 fallback graph.", listOf(PerspectiveConnectorId.THIRD_PERSON, PerspectiveConnectorId.ISOMETRIC), HybridRender5Mode.REAL_3D_LOWPOLY, Camera3DPresetId.FOLLOW_3_4, 26, 22000),
        GitHubRepoPlugin("gh_axmol", "axmolengine/axmol", "https://github.com/axmolengine/axmol", GitHubRepoCategory.WEB_MOBILE_LIGHTWEIGHT, "MIT", "2.1k★", "Auto-batching draw calls <35, 1024x1024 atlas packing, Android ARM64.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.PARALLAX_2_5D, PerspectiveConnectorId.PSEUDO_3D_ZSTACK), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 22, 16000),
        // 3D Mesh, 2D Skeletal & Video Generators
        GitHubRepoPlugin("gh_dragonbones", "DragonBones/DragonBonesJS", "https://github.com/DragonBones/DragonBonesJS", GitHubRepoCategory.MESH_3D_GENERATORS, "MIT", "Spine-Alt", "Open skeleton JSON format for 15-bone Hero & 8-bone NPC rigs.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.PSEUDO_3D_ZSTACK), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 12, 400),
        GitHubRepoPlugin("gh_rive", "rive-app/rive-runtime", "https://github.com/rive-app/rive-runtime", GitHubRepoCategory.MESH_3D_GENERATORS, "MIT", "<200KB", "Data-driven vector state machine JSON decoupled from game code.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.PARALLAX_2_5D), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 12, 300),
        GitHubRepoPlugin("gh_live2d", "Live2D/Cubism-Motion", "https://github.com/Live2D", GitHubRepoCategory.MESH_3D_GENERATORS, "Cleanroom", "Param-Anim", "Parameter-based motion blending & zero-cost facial attachment swaps.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.PSEUDO_3D_ZSTACK), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 12, 300),
        GitHubRepoPlugin("gh_wan21", "Wan-Video/Wan2.1", "https://github.com/Wan-Video/Wan2.1", GitHubRepoCategory.MESH_3D_GENERATORS, "Apache-2.0", "13k★", "Prompt/I2V storyboard keyframes distilled to lightweight cutscene timelines.", listOf(PerspectiveConnectorId.PARALLAX_2_5D, PerspectiveConnectorId.THIRD_PERSON), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 18, 2000),
        GitHubRepoPlugin("gh_animatediff_rife", "guoyww/AnimateDiff + RIFE", "https://github.com/guoyww/AnimateDiff", GitHubRepoCategory.MESH_3D_GENERATORS, "Apache-2.0", "12k★", "Keyframe motion smoothness & 16fps->32fps 2x frame interpolation.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.PARALLAX_2_5D), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 16, 1200),
        GitHubRepoPlugin("gh_remotion", "remotion-dev/remotion", "https://github.com/remotion-dev/remotion", GitHubRepoCategory.MESH_3D_GENERATORS, "MIT", "22k★", "Programmatic declarative timeline cutscene & storyboard rendering.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.PARALLAX_2_5D), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 14, 800),
        GitHubRepoPlugin("gh_hyperframes", "hyperframes/HyperFrames", "https://github.com/topics/video-generator", GitHubRepoCategory.MESH_3D_GENERATORS, "MIT", "85.2k★", "Deterministic frame-step composition without non-deterministic drift.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.PARALLAX_2_5D), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 14, 800),
        GitHubRepoPlugin("gh_omnilottie", "OmniLottie/OmniLottie", "https://github.com/topics/lottie", GitHubRepoCategory.MESH_3D_GENERATORS, "MIT", "Vector-JSON", "Prompt/Keyframes -> compact Lottie vector JSON cutscene output.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.PARALLAX_2_5D), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 12, 400),
        GitHubRepoPlugin("gh_tripo_sr", "VAST-AI-Research/TripoSR", "https://github.com/VAST-AI-Research/TripoSR", GitHubRepoCategory.MESH_3D_GENERATORS, "MIT", "7.4k★", "Image/Text-to-3D silhouette lofting, decimated <=800 tri & glTF export.", listOf(PerspectiveConnectorId.PSEUDO_3D_ZSTACK, PerspectiveConnectorId.THIRD_PERSON, PerspectiveConnectorId.ISOMETRIC), HybridRender5Mode.REAL_3D_LOWPOLY, Camera3DPresetId.FOLLOW_3_4, 14, 800),
        GitHubRepoPlugin("gh_zdog_stack", "metafizzy/zdog", "https://github.com/metafizzy/zdog", GitHubRepoCategory.MESH_3D_GENERATORS, "MIT", "10.6k★", "Round-cap pseudo-3D vector modeling on Canvas 2D with zero WebGL cost.", listOf(PerspectiveConnectorId.PSEUDO_3D_ZSTACK, PerspectiveConnectorId.PARALLAX_2_5D), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 12, 200),
        // AI Forge, FSM DSL & MCP Servers
        GitHubRepoPlugin("gh_awesome_mcp", "punkpeye/awesome-mcp-servers", "https://github.com/punkpeye/awesome-mcp-servers", GitHubRepoCategory.AI_GAME_GENERATORS, "MIT", "97.8k★", "Standardized local MCP Client-Server bridge with 16 offline tools.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.ISOMETRIC, PerspectiveConnectorId.THIRD_PERSON), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 20, 12000),
        GitHubRepoPlugin("gh_blender_mcp", "ahujasid/blender-mcp", "https://github.com/ahujasid/blender-mcp", GitHubRepoCategory.AI_GAME_GENERATORS, "MIT", "31.5k★", "AI prompt -> 3D modeling, bone rig inspection & glTF/OBJ export.", listOf(PerspectiveConnectorId.THIRD_PERSON, PerspectiveConnectorId.ISOMETRIC), HybridRender5Mode.REAL_3D_LOWPOLY, Camera3DPresetId.FOLLOW_3_4, 22, 800),
        GitHubRepoPlugin("gh_godot_mcp", "godot-mcp/godot-mcp", "https://github.com/topics/godot-mcp", GitHubRepoCategory.AI_GAME_GENERATORS, "MIT", "149-Tools", "AnimationTree state machine travel & AnimationPlayer seek via MCP.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.ISOMETRIC, PerspectiveConnectorId.THIRD_PERSON), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 20, 12000),
        GitHubRepoPlugin("gh_unreal_mcp", "unreal-mcp/unreal-mcp", "https://github.com/topics/unreal-mcp", GitHubRepoCategory.AI_GAME_GENERATORS, "MIT", "ControlRig", "Locomotion FSM, blend space, Control Rig/IK & cloth spring tuning.", listOf(PerspectiveConnectorId.THIRD_PERSON, PerspectiveConnectorId.PARALLAX_2_5D), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 22, 12000),
        GitHubRepoPlugin("gh_unity_mcp", "unity-mcp/unity-mcp", "https://github.com/topics/unity-mcp", GitHubRepoCategory.AI_GAME_GENERATORS, "MIT", "Editor-MCP", "Live scene spawning, playtest triggers & collider automation.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.TOP_DOWN), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 20, 12000),
        GitHubRepoPlugin("gh_rive_mcp", "rive-mcp/rive-mcp", "https://github.com/topics/rive-mcp", GitHubRepoCategory.AI_GAME_GENERATORS, "MIT", "Rive-JSON", "Generate .riv state machines, bone skinning, IK & mesh rules via prompt.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.PARALLAX_2_5D), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 16, 4000),
        GitHubRepoPlugin("gh_gmr_fsm", "gmr-fsm/GMR-Movement-DSL", "https://github.com/topics/state-machine", GitHubRepoCategory.AI_GAME_GENERATORS, "MIT", "GMR-DSL", "Clean movement state DSL (Idle, Walk, MuayThaiReady, Taekwondo, Attack, Pickup).", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.TOP_DOWN), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 16, 4000),
        GitHubRepoPlugin("gh_finite_fsm", "UnterrainerInformatik/FiniteStateMachine", "https://github.com/UnterrainerInformatik/FiniteStateMachine", GitHubRepoCategory.AI_GAME_GENERATORS, "MIT", "ZeroGC-FSM", "Deterministic zero-allocation FSM transition table & guard evaluator.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.ISOMETRIC), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 16, 4000),
        GitHubRepoPlugin("gh_mcp_game_deck", "mcp-game-deck/mcp-game-deck", "https://github.com/modelcontextprotocol/servers", GitHubRepoCategory.AI_GAME_GENERATORS, "MIT", "MCP-Ready", "Prompt -> playable level blueprint, event rules, 16-bit bytecode & AI driver.", listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.ISOMETRIC, PerspectiveConnectorId.HEXAGONAL, PerspectiveConnectorId.TOP_DOWN, PerspectiveConnectorId.THIRD_PERSON), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 20, 12000),
        GitHubRepoPlugin("gh_instaplay_gen", "instaplay-ai/zero-code-game-forge", "https://github.com/topics/game-generator", GitHubRepoCategory.AI_GAME_GENERATORS, "Apache-2.0", "AI-Forge", "1-prompt genre fusion, 16 genres, A70 budget validator & instant play.", listOf(PerspectiveConnectorId.PARALLAX_2_5D, PerspectiveConnectorId.ISOMETRIC, PerspectiveConnectorId.FIRST_PERSON, PerspectiveConnectorId.THIRD_PERSON), HybridRender5Mode.HYBRID_2_5D_BILLBOARD, Camera3DPresetId.FOLLOW_3_4, 22, 18000)
    )

    fun filterCuratedGitHubPlugins(
        query: String,
        category: GitHubRepoCategory = GitHubRepoCategory.ALL
    ): List<GitHubRepoPlugin> {
        val q = query.trim().lowercase()
        return CURATED_GITHUB_PLUGINS.filter { item ->
            val catMatch = category == GitHubRepoCategory.ALL || item.category == category
            val qMatch = q.isEmpty() ||
                item.repo.lowercase().contains(q) ||
                item.dnaPattern.lowercase().contains(q) ||
                item.category.label.lowercase().contains(q) ||
                item.supportedPerspectives.any { it.id.lowercase().contains(q) }
            catMatch && qMatch
        }
    }

    data class GitHubSearchResponse(
        val results: List<GitHubRepoPlugin>,
        val mode: String,
        val note: String
    )

    private const val MAX_GITHUB_QUERY_CHARS = 128
    private const val MAX_GITHUB_RESPONSE_BYTES = 64 * 1024

    private fun readBoundedUtf8(conn: HttpURLConnection, maxBytes: Int): String {
        val out = ByteArrayOutputStream(minOf(maxBytes, 8 * 1024))
        val buf = ByteArray(2048)
        var total = 0
        conn.inputStream.use { stream ->
            while (total < maxBytes) {
                val read = stream.read(buf, 0, minOf(buf.size, maxBytes - total))
                if (read <= 0) break
                out.write(buf, 0, read)
                total += read
            }
        }
        return out.toByteArray().toString(Charsets.UTF_8)
    }

    suspend fun searchGitHubReposWithFallback(
        query: String,
        category: GitHubRepoCategory = GitHubRepoCategory.ALL
    ): GitHubSearchResponse = withContext(Dispatchers.IO) {
        val localMatches = filterCuratedGitHubPlugins(query, category)
        val cleanQuery = query.trim().take(MAX_GITHUB_QUERY_CHARS).ifEmpty { "lightweight game engine raycaster" }
        var conn: HttpURLConnection? = null
        try {
            val encoded = URLEncoder.encode("$cleanQuery in:name,description", "UTF-8")
            val url = URL("https://api.github.com/search/repositories?q=$encoded&sort=stars&order=desc&per_page=6")
            conn = (url.openConnection() as HttpURLConnection).apply {
                connectTimeout = 2800
                readTimeout = 2800
                instanceFollowRedirects = false
                setRequestProperty("Accept", "application/vnd.github+json")
                setRequestProperty("User-Agent", "MungilEngine-Android")
            }
            if (conn.responseCode !in 200..299) {
                return@withContext GitHubSearchResponse(
                    localMatches,
                    "curated-offline",
                    "GitHub API returned ${conn.responseCode} — using curated offline patterns."
                )
            }
            val body = readBoundedUtf8(conn, MAX_GITHUB_RESPONSE_BYTES)
            val root = Json.parseToJsonElement(body).jsonObject
            val items = root["items"]?.jsonArray ?: emptyList()
            val liveItems = items.mapNotNull { el ->
                val obj = el.jsonObject
                val id = obj["id"]?.jsonPrimitive?.intOrNull ?: return@mapNotNull null
                val fullName = (obj["full_name"]?.jsonPrimitive?.content ?: return@mapNotNull null).take(120)
                val rawUrl = obj["html_url"]?.jsonPrimitive?.content ?: ""
                val htmlUrl = if (rawUrl.startsWith("https://github.com/") && rawUrl.length <= 256) rawUrl else ""
                val stars = (obj["stargazers_count"]?.jsonPrimitive?.intOrNull ?: 0).coerceAtLeast(0)
                val desc = (obj["description"]?.jsonPrimitive?.content ?: "Lightweight game repository pattern.").take(120)
                val lower = "$fullName $desc".lowercase()
                val cat = when {
                    lower.contains("raycast") -> GitHubRepoCategory.FAKE_3D_RAYCAST
                    lower.contains("iso") -> GitHubRepoCategory.ISOMETRIC_2_5D
                    lower.contains("3d") || lower.contains("mesh") || lower.contains("gltf") || lower.contains("rive") -> GitHubRepoCategory.MESH_3D_GENERATORS
                    lower.contains("mcp") || lower.contains("ai") || lower.contains("fsm") -> GitHubRepoCategory.AI_GAME_GENERATORS
                    else -> GitHubRepoCategory.WEB_MOBILE_LIGHTWEIGHT
                }
                val starsLabel = if (stars >= 1000) String.format("%.1fk★", stars / 1000f) else "${stars}★"
                GitHubRepoPlugin(
                    id = "gh_live_$id",
                    repo = fullName,
                    url = htmlUrl,
                    category = cat,
                    license = "OSS",
                    starsLabel = starsLabel,
                    dnaPattern = desc,
                    supportedPerspectives = listOf(PerspectiveConnectorId.SIDE_2D_H, PerspectiveConnectorId.PARALLAX_2_5D, PerspectiveConnectorId.THIRD_PERSON),
                    recommendedHybridMode = if (cat == GitHubRepoCategory.FAKE_3D_RAYCAST) HybridRender5Mode.RAYCAST_PSEUDO3D else HybridRender5Mode.HYBRID_2_5D_BILLBOARD,
                    recommendedCamera = if (cat == GitHubRepoCategory.FAKE_3D_RAYCAST) Camera3DPresetId.FPS_RAYCAST else Camera3DPresetId.FOLLOW_3_4,
                    maxDrawCallsBudget = 24,
                    maxTrisBudget = if (cat == GitHubRepoCategory.MESH_3D_GENERATORS) 800 else 12000,
                    source = "live-github"
                )
            }
            val seen = localMatches.map { it.repo.lowercase() }.toHashSet()
            val merged = localMatches + liveItems.filter { !seen.contains(it.repo.lowercase()) }
            GitHubSearchResponse(
                results = if (merged.isNotEmpty()) merged else CURATED_GITHUB_PLUGINS.take(6),
                mode = if (liveItems.isNotEmpty()) "live-github" else "curated-offline",
                note = if (liveItems.isNotEmpty()) "Synced ${liveItems.size} live GitHub repos + curated patterns." else "Loaded curated offline patterns."
            )
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            GitHubSearchResponse(
                localMatches,
                "curated-offline",
                "Offline / timeout fallback — loaded curated cleanroom GitHub patterns."
            )
        } finally {
            conn?.disconnect()
        }
    }
}
