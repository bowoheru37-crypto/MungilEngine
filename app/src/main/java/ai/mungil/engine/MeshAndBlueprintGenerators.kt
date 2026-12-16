package ai.mungil.engine

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

object MeshAndBlueprintGenerators {
    fun generateMesh3DFromPrompt(
        seed: Int,
        prompt: String,
        category: String = "character",
        sourceModuleId: String = "mungil_lowpoly_loft",
        boxOnly: Boolean = false
    ): GeneratedMesh3DSpec {
        val vertices = mutableListOf<Mesh3DVertex>()
        val triangles = mutableListOf<Mesh3DTriangle>()

        if (boxOnly) {
            val s = 0.65f
            vertices.addAll(listOf(
                Mesh3DVertex(-s, -s, -s), Mesh3DVertex(s, -s, -s), Mesh3DVertex(s, s, -s), Mesh3DVertex(-s, s, -s),
                Mesh3DVertex(-s, -s, s), Mesh3DVertex(s, -s, s), Mesh3DVertex(s, s, s), Mesh3DVertex(-s, s, s)
            ))
            val faces = listOf(
                intArrayOf(0, 1, 2), intArrayOf(0, 2, 3),
                intArrayOf(4, 6, 5), intArrayOf(4, 7, 6),
                intArrayOf(0, 4, 5), intArrayOf(0, 5, 1),
                intArrayOf(3, 2, 6), intArrayOf(3, 6, 7),
                intArrayOf(0, 3, 7), intArrayOf(0, 7, 4),
                intArrayOf(1, 5, 6), intArrayOf(1, 6, 2)
            )
            faces.forEachIndexed { idx, f ->
                triangles.add(Mesh3DTriangle(f[0], f[1], f[2], if (idx % 2 == 0) "#38bdf8" else "#0284c7"))
            }
        } else {
            val rings = if (category == "character") 7 else 5
            val segs = if (category == "character") 10 else 8
            val rng = BytecodeVm.createSeedRng(seed + prompt.hashCode())
            for (r in 0..rings) {
                val y = -0.9f + (r.toFloat() / rings) * 1.8f
                val radius = when {
                    category == "character" && r == rings -> 0.16f
                    category == "character" && r >= rings - 2 -> 0.34f
                    category == "character" && r in 2..4 -> 0.48f + rng() * 0.08f
                    else -> 0.28f + sin((r.toFloat() / rings) * PI.toFloat()) * 0.42f
                }
                for (s in 0 until segs) {
                    val theta = (s.toFloat() / segs) * 2f * PI.toFloat()
                    vertices.add(Mesh3DVertex(cos(theta) * radius, y, sin(theta) * radius))
                }
            }
            for (r in 0 until rings) {
                for (s in 0 until segs) {
                    val nextS = (s + 1) % segs
                    val i0 = r * segs + s
                    val i1 = r * segs + nextS
                    val i2 = (r + 1) * segs + s
                    val i3 = (r + 1) * segs + nextS
                    val col = when {
                        r >= rings - 2 -> "#fde047"
                        r % 2 == 0 -> "#38bdf8"
                        else -> "#34d399"
                    }
                    triangles.add(Mesh3DTriangle(i0, i1, i3, col))
                    triangles.add(Mesh3DTriangle(i0, i3, i2, col))
                }
            }
        }

        val objBuilder = StringBuilder("# Mungil Engine V7 Low-Poly Mesh ($prompt)\n")
        vertices.forEach { v -> objBuilder.append(String.format("v %.3f %.3f %.3f\n", v.x, v.y, v.z)) }
        triangles.forEach { t -> objBuilder.append("f ${t.a + 1} ${t.b + 1} ${t.c + 1}\n") }

        val gltf = """{
  "asset": { "version": "2.0", "generator": "Mungil-Engine-V7-FDLite2" },
  "scene": 0,
  "scenes": [{ "nodes": [0] }],
  "nodes": [{ "mesh": 0, "name": "${prompt.take(24)}" }],
  "meshes": [{ "name": "$category", "primitives": [{ "mode": 4, "triCount": ${triangles.size} }] }]
}"""

        val t0 = triangles.size
        return GeneratedMesh3DSpec(
            seed = seed,
            prompt = prompt,
            category = category,
            sourceModule = sourceModuleId,
            vertices = vertices,
            triangles = triangles,
            lodCounts = Triple(t0, maxOf(8, (t0 * 0.6f).toInt()), maxOf(4, (t0 * 0.3f).toInt())),
            objText = objBuilder.toString(),
            gltfJson = gltf,
            budgetOk = t0 <= Space3DConstants.CHAR_TRIS_LIMIT
        )
    }

    fun generateCompleteGameBlueprint(
        seed: Int,
        prompt: String,
        activeModuleId: String = "mungil_fdlite_batch"
    ): GeneratedGameBlueprintSpec {
        val q = prompt.lowercase()
        val cameraPreset = when {
            q.contains("raycast") || q.contains("fps") -> Camera3DPresetId.FPS_RAYCAST
            q.contains("isometric") || q.contains("iso") || q.contains("hex") -> Camera3DPresetId.ISO_FIXED
            else -> Camera3DPresetId.FOLLOW_3_4
        }
        val hybridMode = when {
            q.contains("raycast") || q.contains("fps") -> HybridRender5Mode.RAYCAST_PSEUDO3D
            q.contains("mode-7") || q.contains("race") || q.contains("turbo") -> HybridRender5Mode.MODE7_VOXEL
            q.contains("isometric") || q.contains("iso") -> HybridRender5Mode.ISOMETRIC_PAINTER
            q.contains("3d") -> HybridRender5Mode.REAL_3D_LOWPOLY
            else -> HybridRender5Mode.HYBRID_2_5D_BILLBOARD
        }
        val perspective = when (hybridMode) {
            HybridRender5Mode.RAYCAST_PSEUDO3D -> PerspectiveConnectorId.FAKE_3D_RAYCAST
            HybridRender5Mode.ISOMETRIC_PAINTER -> PerspectiveConnectorId.ISOMETRIC
            HybridRender5Mode.MODE7_VOXEL -> PerspectiveConnectorId.PARALLAX_2_5D
            HybridRender5Mode.REAL_3D_LOWPOLY -> PerspectiveConnectorId.THIRD_PERSON
            else -> PerspectiveConnectorId.PARALLAX_2_5D
        }
        val aiMode = when {
            q.contains("autopilot") -> AiPlayMode.AUTOPILOT
            q.contains("co-op") || q.contains("coop") || q.contains("bareng") -> AiPlayMode.COOP
            else -> AiPlayMode.COOP
        }
        val genreId = when {
            q.contains("race") || q.contains("mode-7") -> "racing"
            q.contains("danmaku") || q.contains("space") || q.contains("shooter") -> "shooter"
            q.contains("isometric") || q.contains("rpg") -> "rpg"
            q.contains("hex") || q.contains("bastion") || q.contains("defense") -> "tower_defense"
            q.contains("rhythm") || q.contains("beat") -> "rhythm"
            q.contains("brawl") -> "brawler"
            q.contains("fight") || q.contains("duel") -> "fighting"
            q.contains("roguelike") || q.contains("crypt") -> "roguelike"
            q.contains("metroid") -> "metroidvania"
            q.contains("novel") || q.contains("story") -> "visual_novel"
            q.contains("surv") -> "survival"
            q.contains("puzzle") -> "puzzle"
            q.contains("idle") -> "idle"
            q.contains("sim") -> "simulation"
            q.contains("arena") -> "ai_arena"
            else -> "platformer"
        }
        val renderMode = when {
            q.contains("3d-stack") || q.contains("real 3d") -> RenderMode.MODE_3D_STACK
            q.contains("2d") && !q.contains("2.5d") -> RenderMode.MODE_2D
            else -> RenderMode.MODE_2_5D
        }
        val styleId = when {
            q.contains("cyber") || q.contains("neon") -> ArtStyleId.CYBERPUNK
            q.contains("voxel") -> ArtStyleId.VOXEL
            q.contains("anime") -> ArtStyleId.ANIME
            q.contains("retro") || q.contains("crt") -> ArtStyleId.RETRO
            q.contains("watercolor") -> ArtStyleId.WATERCOLOR
            q.contains("chibi") -> ArtStyleId.CHIBI
            q.contains("lowpoly") || q.contains("low-poly") -> ArtStyleId.LOWPOLY
            q.contains("cartoon") -> ArtStyleId.CARTOON
            q.contains("silhouette") || q.contains("noir") -> ArtStyleId.SILHOUETTE
            q.contains("isometric") -> ArtStyleId.ISOMETRIC
            q.contains("minimal") -> ArtStyleId.MINIMAL
            else -> ArtStyleId.PIXEL
        }
        val weather = when {
            q.contains("storm") || q.contains("badai") || q.contains("rain") || q.contains("hujan") -> WeatherKind.HUJAN
            q.contains("snow") || q.contains("salju") || q.contains("blizzard") -> WeatherKind.SALJU
            else -> WeatherKind.CERAH
        }
        val prefabs = listOf(
            BlueprintPrefabSpec("Hero Bowo 15-Bone Rig", "player", "character", 120, "Capsule/Box"),
            BlueprintPrefabSpec("Guardian Mob (8-Bone)", "enemy", "prop", 64, "Circle"),
            BlueprintPrefabSpec("Light Relic", "pickup", "prop", 24, "Trigger")
        )
        val fsm = Generators.generateStateMachineSpec(seed, "movement", prompt)
        return GeneratedGameBlueprintSpec(
            seed = seed,
            title = prompt.ifBlank { "Mungil Quest Forge" },
            prompt = prompt,
            genreId = genreId,
            simKind = GameSimulationData.simKindForGenre(genreId),
            perspective = perspective,
            cameraPreset = cameraPreset,
            hybridMode = hybridMode,
            physicsMode = if (genreId == "shooter") PhysicsMode.ZERO_G else PhysicsMode.ARCADE,
            renderMode = renderMode,
            styleId = styleId,
            weather = weather,
            aiMode = aiMode,
            moduleStack = listOf(activeModuleId, "mungil_fsm_table", "mungil_fdlite_batch", "mungil_mcp_bridge"),
            prefabs = prefabs,
            levelQuests = listOf(
                "Ch 1: Collect Shards & Awaken Shrine",
                "Ch 2: Activate Switches & Reflect Bolts",
                "Ch 3: Defeat Boss Kala & Escape Gate"
            ),
            rules = listOf(
                EventRuleSpec("bp_1", "shard_collect", "score_100", true),
                EventRuleSpec("bp_2", "enemy_defeated", "heal_10", true)
            ),
            budgetReport = BlueprintBudgetReport(
                targetFps = 30,
                drawCallsEst = 18,
                trisEst = 208,
                heapMbEst = 21.5f,
                passesA70 = true
            ),
            stateMachineJson = fsm.stateMachineJson,
            atlasSpecSummary = "${SpriteAtlas1024.ATLAS_SIZE_PX}x${SpriteAtlas1024.ATLAS_SIZE_PX} ${SpriteAtlas1024.COMPRESSION_FORMAT} + ${SpriteAtlas1024.LUT_SIZE_DESC}"
        )
    }
}
