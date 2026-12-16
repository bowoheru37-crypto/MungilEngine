package ai.mungil.engine

import kotlinx.serialization.Serializable
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

@Serializable
enum class SandboxBiomeId(val id: String, val label: String) {
    VILLAGE("village", "Village"),
    FOREST("forest", "Forest"),
    HIGHLANDS("highlands", "Rocky Highlands")
}

@Serializable
enum class SandboxQualityPreset(val id: String, val label: String, val drawRadius: Float) {
    LOW("low", "Low (Eco)", 44f),
    MEDIUM("medium", "Medium", 62f),
    HIGH("high", "High", 80f)
}

@Serializable
enum class SandboxStatus {
    TITLE, PLAYING, PAUSED, RESPAWN, VICTORY
}

@Serializable
enum class SandboxResourceKind(val id: String, val label: String) {
    WOOD("wood", "Tree"),
    STONE("stone", "Stone"),
    ORE("ore", "Highland Ore"),
    BERRY("berry", "Berry Bush")
}

@Serializable
enum class SandboxStructureKind(val id: String, val label: String) {
    TIMBER_WALL("timber_wall", "Timber Wall"),
    TIMBER_FLOOR("timber_floor", "Timber Floor"),
    STONE_WALL("stone_wall", "Stone Block"),
    CAMPFIRE("campfire", "Campfire")
}

@Serializable
enum class SandboxItemId(val id: String, val label: String) {
    WOOD("wood", "Wood"),
    STONE("stone", "Stone"),
    ORE("ore", "Ore"),
    BERRY("berry", "Berries"),
    RATION("ration", "Ration"),
    STONE_AXE("stone_axe", "Stone Axe"),
    STONE_PICKAXE("stone_pickaxe", "Stone Pickaxe"),
    TIMBER_WALL("timber_wall", "Timber Wall"),
    TIMBER_FLOOR("timber_floor", "Timber Floor"),
    STONE_WALL("stone_wall", "Stone Block"),
    CAMPFIRE("campfire", "Campfire")
}

@Serializable
enum class SandboxHotbarSlot(val id: String, val label: String) {
    TOOL_ACTION("tool_action", "Tool"),
    TIMBER_WALL("timber_wall", "Wall"),
    TIMBER_FLOOR("timber_floor", "Floor"),
    STONE_WALL("stone_wall", "Stone"),
    CAMPFIRE("campfire", "Fire"),
    EAT_FOOD("eat_food", "Eat")
}

@Serializable
enum class SandboxQuestStage(val id: String, val label: String) {
    MEET_KAEL("meet_kael", "Meet Kael in the Village"),
    GATHER_AND_CRAFT("gather_and_craft", "Gather 3 Wood & 2 Stone, Craft Axe/Pickaxe"),
    BUILD_SHELTER("build_shelter", "Place 2 Shelter Blocks"),
    REPORT_KAEL("report_kael", "Report back to Kael"),
    COMPLETED("completed", "Homestead Secured")
}

@Serializable
enum class SandboxNpcPhase(val id: String, val label: String) {
    MORNING("morning", "Morning"),
    DAY("day", "Day"),
    EVENING("evening", "Evening")
}

@Serializable
enum class SandboxNpcBehavior(val label: String) {
    GATHER_MORNING("Morning Lumber Patrol"),
    TEND_MARKET("Daytime Supply Stall"),
    REST_HEARTH("Evening Hearth Rest"),
    CONVERSING("Talking with You"),
    OBSERVING("Watching Nearby")
}

@Serializable
data class SandboxCraftingRecipe(
    val id: SandboxItemId,
    val name: String,
    val category: String,
    val description: String,
    val yieldCount: Int,
    val ingredients: Map<SandboxItemId, Int>
)

@Serializable
data class SandboxResourceNode(
    val id: String,
    val kind: SandboxResourceKind,
    val biome: SandboxBiomeId,
    val x: Float,
    val y: Float,
    val z: Float,
    val scale: Float,
    var hp: Int,
    val maxHp: Int,
    var harvested: Boolean,
    val yieldItem: SandboxItemId,
    val yieldAmount: Int
)

@Serializable
data class SandboxStructureBlock(
    val id: String,
    val kind: SandboxStructureKind,
    val gridX: Int,
    val gridZ: Int,
    val x: Float,
    val y: Float,
    val z: Float,
    val placedByPlayer: Boolean
)

@Serializable
data class SandboxLandmark(
    val id: String,
    val kind: String,
    val name: String,
    val x: Float,
    val y: Float,
    val z: Float,
    val halfW: Float,
    val halfD: Float
)

@Serializable
data class SandboxIslandData(
    val seed: Int,
    val radius: Float,
    val spawnX: Float,
    val spawnY: Float,
    val spawnZ: Float,
    val spawnYaw: Float,
    val checkpointX: Float,
    val checkpointY: Float,
    val checkpointZ: Float,
    val landmarks: List<SandboxLandmark>,
    val nodes: MutableList<SandboxResourceNode>
)

@Serializable
data class SandboxNpcMemory(
    var interactions: Int = 0,
    var trust: Int = 25,
    var giftsGiven: Int = 0,
    var questIntroduced: Boolean = false,
    var questCompleted: Boolean = false,
    var lastTopic: String = "none",
    val rememberedEvents: MutableList<String> = mutableListOf()
)

@Serializable
data class SandboxNpcState(
    val id: String = "villager_kael",
    val name: String = "Kael",
    val role: String = "Village Artisan",
    var x: Float = 2.8f,
    var y: Float = 1.65f,
    var z: Float = 1.4f,
    var yaw: Float = -0.6f,
    var phase: SandboxNpcPhase = SandboxNpcPhase.MORNING,
    var behavior: SandboxNpcBehavior = SandboxNpcBehavior.TEND_MARKET,
    var mood: String = "friendly",
    val memory: SandboxNpcMemory = SandboxNpcMemory()
)

@Serializable
data class SandboxQuestState(
    var stage: SandboxQuestStage = SandboxQuestStage.MEET_KAEL,
    var woodGathered: Int = 0,
    var stoneGathered: Int = 0,
    var toolsCrafted: Int = 0,
    var blocksPlaced: Int = 0,
    var completed: Boolean = false,
    var rewardClaimed: Boolean = false
)

@Serializable
data class SandboxPlayerState(
    var x: Float,
    var y: Float,
    var z: Float,
    var vy: Float = 0f,
    var yaw: Float = PI.toFloat(),
    var pitch: Float = 0.24f,
    var grounded: Boolean = true,
    var coyoteTimer: Float = 0f,
    var health: Float = 100f,
    val maxHealth: Float = 100f,
    var stamina: Float = 100f,
    val maxStamina: Float = 100f,
    var food: Float = 88f,
    val maxFood: Float = 100f,
    var biome: SandboxBiomeId = SandboxBiomeId.VILLAGE,
    var swingTimer: Float = 0f,
    var hurtFlash: Float = 0f
)

@Serializable
data class SandboxWorldState(
    var status: SandboxStatus,
    val seed: Int,
    var worldTimeSec: Float = 18f,
    val dayCycleSec: Float = 240f,
    var qualityPreset: SandboxQualityPreset = SandboxQualityPreset.MEDIUM,
    val island: SandboxIslandData,
    val player: SandboxPlayerState,
    val inventory: MutableMap<SandboxItemId, Int>,
    var selectedHotbar: SandboxHotbarSlot = SandboxHotbarSlot.TOOL_ACTION,
    val structures: MutableList<SandboxStructureBlock>,
    val removedDefaultIds: MutableList<String> = mutableListOf(),
    val npc: SandboxNpcState,
    val quest: SandboxQuestState,
    var tutorialStep: Int = 0,
    var lastEventText: String = "Explore Forest (West) & Highlands (NE), craft a Stone Axe, build 2 blocks, and talk to Kael.",
    var respawnTimerSec: Float = 0f
)

data class SandboxInputState(
    val moveX: Float = 0f,
    val moveZ: Float = 0f,
    val yawDelta: Float = 0f,
    val sprint: Boolean = false,
    val jumpPressed: Boolean = false
)

enum class SandboxDialogueChoiceId {
    PROGRESS_QUEST,
    ASK_REGIONS,
    ASK_CRAFT_BUILD,
    GIFT_BERRY,
    ASK_ADVICE
}

data class SandboxDialogueChoice(
    val id: SandboxDialogueChoiceId,
    val label: String,
    val disabled: Boolean = false
)

data class SandboxDialogueTurn(
    val speaker: String,
    val moodLabel: String,
    val scheduleLabel: String,
    val text: String,
    val trust: Int,
    val questCompletedNow: Boolean,
    val choices: List<SandboxDialogueChoice>
)

@Serializable
data class SandboxSavePayload(
    val version: Int = 1,
    val checksum: String = "",
    val seed: Int,
    val worldTimeSec: Float,
    val qualityPreset: SandboxQualityPreset,
    val playerX: Float,
    val playerY: Float,
    val playerZ: Float,
    val playerYaw: Float,
    val health: Float,
    val stamina: Float,
    val food: Float,
    val inventory: Map<SandboxItemId, Int>,
    val selectedHotbar: SandboxHotbarSlot,
    val harvestedNodeIds: List<String>,
    val structures: List<SandboxStructureBlock>,
    val removedDefaultIds: List<String>,
    val npcX: Float,
    val npcZ: Float,
    val npcMemory: SandboxNpcMemory,
    val quest: SandboxQuestState,
    val tutorialStep: Int
)

object SandboxWorldGen {
    const val ISLAND_RADIUS = 68f
    const val VOXEL_GRID_SIZE = 1.5f

    fun normalizeSeed(seedInput: String): Int {
        val text = seedInput.trim()
        if (text.isEmpty()) return 4207
        text.toIntOrNull()?.let { parsed ->
            if (parsed > 0) return (parsed % 999_999).let { if (it == 0) 4207 else it }
        }
        var h = 2166136261L
        for (ch in text) {
            h = (h xor ch.code.toLong()) * 16777619L and 0xFFFFFFFFL
        }
        return ((h % 999_999L) + 1L).toInt()
    }

    private fun hash2D(seed: Int, ix: Int, iz: Int): Float {
        var h = (seed.toLong() xor (ix.toLong() * 374761393L) xor (iz.toLong() * 668265263L)) and 0xFFFFFFFFL
        h = ((h xor (h ushr 13)) * 1274126177L) and 0xFFFFFFFFL
        return ((h xor (h ushr 16)) and 0xFFFFFFFFL).toFloat() / 4294967295f
    }

    private fun valueNoise2D(seed: Int, x: Float, z: Float): Float {
        val ix = floor(x).toInt()
        val iz = floor(z).toInt()
        val fx = x - ix
        val fz = z - iz
        val ux = fx * fx * (3f - 2f * fx)
        val uz = fz * fz * (3f - 2f * fz)
        val a = hash2D(seed, ix, iz)
        val b = hash2D(seed, ix + 1, iz)
        val c = hash2D(seed, ix, iz + 1)
        val d = hash2D(seed, ix + 1, iz + 1)
        return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz
    }

    private fun smoothstep(edge0: Float, edge1: Float, x: Float): Float {
        val t = ((x - edge0) / (edge1 - edge0)).coerceIn(0f, 1f)
        return t * t * (3f - 2f * t)
    }

    fun getRegionAt(x: Float, z: Float): SandboxBiomeId {
        if (hypot(x, z) <= 18.5f) return SandboxBiomeId.VILLAGE
        if (x > 10f && z < 10f) return SandboxBiomeId.HIGHLANDS
        if (z < -17f && x > -12f) return SandboxBiomeId.HIGHLANDS
        return SandboxBiomeId.FOREST
    }

    fun groundHeightAt(seed: Int, x: Float, z: Float): Float {
        val r = hypot(x, z)
        val coastAngle = atan2(z, x)
        val coastMod = sin(coastAngle * 3f + (seed % 17) * 0.3f) * 4.5f +
            cos(coastAngle * 5f - (seed % 11) * 0.4f) * 2.4f
        val effectiveRadius = ISLAND_RADIUS + coastMod
        val islandMask = 1f - smoothstep(effectiveRadius - 14f, effectiveRadius + 4f, r)
        if (islandMask <= 0.001f) return -1.4f

        val baseNoise = valueNoise2D(seed, x * 0.045f, z * 0.045f)
        val detailNoise = valueNoise2D(seed + 91, x * 0.11f, z * 0.11f)
        val villageFlatten = 1f - smoothstep(11f, 21f, r)
        val forestHills = 1.65f + baseNoise * 2.2f + detailNoise * 0.7f
        val highlandBlend = (smoothstep(8f, 24f, x) * (1f - smoothstep(4f, 18f, z)) +
            smoothstep(-14f, -28f, z) * smoothstep(-16f, -2f, x) * 0.85f).coerceAtMost(1f)
        val highlandRidge = 5.4f + floor((baseNoise * 2.8f + detailNoise * 1.1f) * 2f) * 0.65f + detailNoise * 0.55f
        val naturalHeight = forestHills * (1f - highlandBlend) + highlandRidge * highlandBlend
        val blended = 1.65f * villageFlatten + naturalHeight * (1f - villageFlatten)
        return -1.2f + (blended + 1.2f) * islandMask
    }

    private class SeededRng(seed: Int) {
        private var state = (seed.toLong() and 0xFFFFFFFFL).let { if (it == 0L) 4207L else it }
        fun nextFloat(): Float {
            state = (state + 0x6D2B79F5L) and 0xFFFFFFFFL
            var t = ((state xor (state ushr 15)) * (1L or state)) and 0xFFFFFFFFL
            t = (t + ((t xor (t ushr 7)) * (61L or t))) xor t
            t = t and 0xFFFFFFFFL
            return ((t xor (t ushr 14)) and 0xFFFFFFFFL).toFloat() / 4294967296f
        }
    }

    fun createSeededIsland(seed: Int): SandboxIslandData {
        val rng = SeededRng(seed)
        val spawnX = 0f
        val spawnZ = 5.5f
        val spawnY = groundHeightAt(seed, spawnX, spawnZ)
        val cpX = 0f
        val cpZ = -2.0f
        val cpY = groundHeightAt(seed, cpX, cpZ)

        val landmarks = listOf(
            SandboxLandmark("lm_hearth", "hearth", "Village Hearth", cpX, cpY, cpZ, 1.4f, 1.4f),
            SandboxLandmark("lm_cottage_elder", "cottage", "Kael's Cottage", -7.5f, groundHeightAt(seed, -7.5f, -5.5f), -5.5f, 2.5f, 2.2f),
            SandboxLandmark("lm_cottage_east", "cottage", "Stonewright Cabin", 8.2f, groundHeightAt(seed, 8.2f, -5.0f), -5.0f, 2.4f, 2.1f),
            SandboxLandmark("lm_market_stall", "stall", "Supply Stall", 4.5f, groundHeightAt(seed, 4.5f, 1.5f), 1.5f, 1.5f, 1.1f),
            SandboxLandmark("lm_watchtower", "watchtower", "Highland Beacon", 24.0f, groundHeightAt(seed, 24.0f, -18.0f), -18.0f, 1.7f, 1.7f),
            SandboxLandmark("lm_signpost", "signpost", "Crossroads", -5.0f, groundHeightAt(seed, -5.0f, 2.5f), 2.5f, 0.5f, 0.5f)
        )

        val nodes = mutableListOf<SandboxResourceNode>()
        var seq = 1

        fun clearOfLandmarks(x: Float, z: Float): Boolean {
            if (hypot(x - spawnX, z - spawnZ) < 4.5f) return false
            for (lm in landmarks) {
                if (hypot(x - lm.x, z - lm.z) < max(lm.halfW, lm.halfD) + 3.2f) return false
            }
            for (n in nodes) {
                if (hypot(x - n.x, z - n.z) < 2.6f) return false
            }
            return true
        }

        fun tryAdd(kind: SandboxResourceKind, x: Float, z: Float, desired: SandboxBiomeId? = null) {
            val h = groundHeightAt(seed, x, z)
            if (h < 0.7f) return
            val biome = getRegionAt(x, z)
            if (desired != null && biome != desired) return
            if (!clearOfLandmarks(x, z)) return
            val yieldItem = when (kind) {
                SandboxResourceKind.WOOD -> SandboxItemId.WOOD
                SandboxResourceKind.STONE -> SandboxItemId.STONE
                SandboxResourceKind.ORE -> SandboxItemId.ORE
                SandboxResourceKind.BERRY -> SandboxItemId.BERRY
            }
            val maxHp = when (kind) {
                SandboxResourceKind.ORE -> 4
                SandboxResourceKind.STONE, SandboxResourceKind.WOOD -> 3
                SandboxResourceKind.BERRY -> 1
            }
            val yieldAmt = if (kind == SandboxResourceKind.ORE) 1 else 2
            nodes += SandboxResourceNode(
                id = "node_${kind.id}_${seq++}",
                kind = kind,
                biome = biome,
                x = x,
                y = h,
                z = z,
                scale = 0.85f + rng.nextFloat() * 0.35f,
                hp = maxHp,
                maxHp = maxHp,
                harvested = false,
                yieldItem = yieldItem,
                yieldAmount = yieldAmt
            )
        }

        tryAdd(SandboxResourceKind.WOOD, -13.5f, 6.5f)
        tryAdd(SandboxResourceKind.WOOD, -15.5f, 11.0f)
        tryAdd(SandboxResourceKind.BERRY, -11.0f, 9.5f)
        tryAdd(SandboxResourceKind.STONE, 13.0f, -8.5f)
        tryAdd(SandboxResourceKind.STONE, 16.0f, -12.0f)
        tryAdd(SandboxResourceKind.BERRY, 7.5f, 9.5f)

        for (i in 0 until 170) {
            val ang = rng.nextFloat() * (2f * PI.toFloat())
            val dist = 17f + rng.nextFloat() * (ISLAND_RADIUS - 24f)
            val x = cos(ang) * dist
            val z = sin(ang) * dist
            val region = getRegionAt(x, z)
            val roll = rng.nextFloat()
            when (region) {
                SandboxBiomeId.FOREST -> when {
                    roll < 0.64f -> tryAdd(SandboxResourceKind.WOOD, x, z, SandboxBiomeId.FOREST)
                    roll < 0.88f -> tryAdd(SandboxResourceKind.BERRY, x, z, SandboxBiomeId.FOREST)
                    else -> tryAdd(SandboxResourceKind.STONE, x, z, SandboxBiomeId.FOREST)
                }
                SandboxBiomeId.HIGHLANDS -> when {
                    roll < 0.56f -> tryAdd(SandboxResourceKind.STONE, x, z, SandboxBiomeId.HIGHLANDS)
                    roll < 0.86f -> tryAdd(SandboxResourceKind.ORE, x, z, SandboxBiomeId.HIGHLANDS)
                    else -> tryAdd(SandboxResourceKind.WOOD, x, z, SandboxBiomeId.HIGHLANDS)
                }
                SandboxBiomeId.VILLAGE -> Unit
            }
        }

        return SandboxIslandData(
            seed = seed,
            radius = ISLAND_RADIUS,
            spawnX = spawnX,
            spawnY = spawnY,
            spawnZ = spawnZ,
            spawnYaw = PI.toFloat(),
            checkpointX = cpX,
            checkpointY = cpY,
            checkpointZ = cpZ,
            landmarks = landmarks,
            nodes = nodes
        )
    }
}

object SandboxSimulation {
    val CRAFTING_RECIPES: List<SandboxCraftingRecipe> = listOf(
        SandboxCraftingRecipe(
            SandboxItemId.STONE_AXE, "Stone Axe", "tool",
            "Chops Forest trees in 1-2 swings (+1 bonus Wood).", 1,
            mapOf(SandboxItemId.WOOD to 2, SandboxItemId.STONE to 2)
        ),
        SandboxCraftingRecipe(
            SandboxItemId.STONE_PICKAXE, "Stone Pickaxe", "tool",
            "Breaks Highland stone & ore faster (+1 bonus yield).", 1,
            mapOf(SandboxItemId.WOOD to 2, SandboxItemId.STONE to 3)
        ),
        SandboxCraftingRecipe(
            SandboxItemId.TIMBER_WALL, "Timber Wall (x2)", "building",
            "Sturdy timber shelter wall block snap-placed on the island.", 2,
            mapOf(SandboxItemId.WOOD to 2)
        ),
        SandboxCraftingRecipe(
            SandboxItemId.TIMBER_FLOOR, "Timber Floor (x2)", "building",
            "Raised wooden deck tile for village paths or camps.", 2,
            mapOf(SandboxItemId.WOOD to 2)
        ),
        SandboxCraftingRecipe(
            SandboxItemId.STONE_WALL, "Stone Block (x2)", "building",
            "Solid highland masonry block for cottages or watchwalls.", 2,
            mapOf(SandboxItemId.STONE to 2)
        ),
        SandboxCraftingRecipe(
            SandboxItemId.CAMPFIRE, "Campfire", "building",
            "Warm hearth block that restores health when nearby.", 1,
            mapOf(SandboxItemId.WOOD to 2, SandboxItemId.STONE to 1)
        ),
        SandboxCraftingRecipe(
            SandboxItemId.RATION, "Campfire Ration", "survival",
            "Restores +45 Food and +20 Health on use.", 1,
            mapOf(SandboxItemId.BERRY to 2, SandboxItemId.WOOD to 1)
        )
    )

    fun createEmptyInventory(): MutableMap<SandboxItemId, Int> = mutableMapOf(
        SandboxItemId.WOOD to 0,
        SandboxItemId.STONE to 0,
        SandboxItemId.ORE to 0,
        SandboxItemId.BERRY to 2,
        SandboxItemId.RATION to 1,
        SandboxItemId.STONE_AXE to 0,
        SandboxItemId.STONE_PICKAXE to 0,
        SandboxItemId.TIMBER_WALL to 0,
        SandboxItemId.TIMBER_FLOOR to 0,
        SandboxItemId.STONE_WALL to 0,
        SandboxItemId.CAMPFIRE to 0
    )

    fun createWorld(
        seed: Int = 4207,
        quality: SandboxQualityPreset = SandboxQualityPreset.MEDIUM,
        startPlaying: Boolean = true
    ): SandboxWorldState {
        val island = SandboxWorldGen.createSeededIsland(seed)
        val starters = mutableListOf(
            SandboxStructureBlock(
                "default_dock_1", SandboxStructureKind.TIMBER_FLOOR, 0, 6,
                0f, SandboxWorldGen.groundHeightAt(seed, 0f, 9f), 9f, false
            ),
            SandboxStructureBlock(
                "default_hearth_wall", SandboxStructureKind.STONE_WALL, -2, -3,
                -3f, SandboxWorldGen.groundHeightAt(seed, -3f, -4.5f), -4.5f, false
            )
        )
        return SandboxWorldState(
            status = if (startPlaying) SandboxStatus.PLAYING else SandboxStatus.TITLE,
            seed = seed,
            qualityPreset = quality,
            island = island,
            player = SandboxPlayerState(
                x = island.spawnX,
                y = island.spawnY,
                z = island.spawnZ,
                yaw = island.spawnYaw,
                biome = SandboxWorldGen.getRegionAt(island.spawnX, island.spawnZ)
            ),
            inventory = createEmptyInventory(),
            structures = starters,
            npc = SandboxNpcState(
                y = SandboxWorldGen.groundHeightAt(seed, 2.8f, 1.4f)
            ),
            quest = SandboxQuestState()
        )
    }

    fun getTimePhase(worldTimeSec: Float, dayCycleSec: Float): SandboxNpcPhase {
        val norm = ((worldTimeSec % dayCycleSec) + dayCycleSec) % dayCycleSec / dayCycleSec
        return when {
            norm < 0.34f -> SandboxNpcPhase.MORNING
            norm < 0.70f -> SandboxNpcPhase.DAY
            else -> SandboxNpcPhase.EVENING
        }
    }

    fun evaluateQuestState(world: SandboxWorldState): SandboxQuestState {
        val q = world.quest
        val inv = world.inventory
        val hasTool = (inv[SandboxItemId.STONE_AXE] ?: 0) > 0 || (inv[SandboxItemId.STONE_PICKAXE] ?: 0) > 0
        val totalTools = (inv[SandboxItemId.STONE_AXE] ?: 0) + (inv[SandboxItemId.STONE_PICKAXE] ?: 0)
        q.toolsCrafted = max(q.toolsCrafted, totalTools)
        val playerBlocks = world.structures.count { it.placedByPlayer }
        q.blocksPlaced = max(q.blocksPlaced, playerBlocks)
        if (q.completed) {
            q.stage = SandboxQuestStage.COMPLETED
            return q
        }
        val hasStarter = ((inv[SandboxItemId.WOOD] ?: 0) >= 3 || q.woodGathered >= 3) &&
            ((inv[SandboxItemId.STONE] ?: 0) >= 2 || q.stoneGathered >= 2)
        q.stage = when {
            hasTool && playerBlocks >= 2 -> SandboxQuestStage.REPORT_KAEL
            hasTool -> SandboxQuestStage.BUILD_SHELTER
            world.npc.memory.questIntroduced || hasStarter -> SandboxQuestStage.GATHER_AND_CRAFT
            else -> SandboxQuestStage.MEET_KAEL
        }
        return q
    }

    fun canCraftRecipe(world: SandboxWorldState, recipeId: SandboxItemId): Boolean {
        val recipe = CRAFTING_RECIPES.find { it.id == recipeId } ?: return false
        return recipe.ingredients.all { (item, qty) -> (world.inventory[item] ?: 0) >= qty }
    }

    fun craftRecipe(world: SandboxWorldState, recipeId: SandboxItemId): String {
        val recipe = CRAFTING_RECIPES.find { it.id == recipeId } ?: return "Unknown recipe."
        if (!canCraftRecipe(world, recipeId)) return "Missing ingredients for ${recipe.name}."
        for ((item, qty) in recipe.ingredients) {
            world.inventory[item] = ((world.inventory[item] ?: 0) - qty).coerceAtLeast(0)
        }
        world.inventory[recipe.id] = (world.inventory[recipe.id] ?: 0) + recipe.yieldCount
        when (recipe.id) {
            SandboxItemId.TIMBER_WALL -> world.selectedHotbar = SandboxHotbarSlot.TIMBER_WALL
            SandboxItemId.TIMBER_FLOOR -> world.selectedHotbar = SandboxHotbarSlot.TIMBER_FLOOR
            SandboxItemId.STONE_WALL -> world.selectedHotbar = SandboxHotbarSlot.STONE_WALL
            SandboxItemId.CAMPFIRE -> world.selectedHotbar = SandboxHotbarSlot.CAMPFIRE
            else -> Unit
        }
        evaluateQuestState(world)
        if (world.tutorialStep < 2 && recipe.category == "tool") world.tutorialStep = 2
        world.lastEventText = "Crafted ${recipe.name}!"
        return world.lastEventText
    }

    fun eatFood(world: SandboxWorldState): String {
        val inv = world.inventory
        val target = when {
            (inv[SandboxItemId.RATION] ?: 0) > 0 -> SandboxItemId.RATION
            (inv[SandboxItemId.BERRY] ?: 0) > 0 -> SandboxItemId.BERRY
            else -> null
        } ?: return "No berries or rations left in Bag."
        inv[target] = (inv[target] ?: 1) - 1
        if (target == SandboxItemId.RATION) {
            world.player.food = min(world.player.maxFood, world.player.food + 45f)
            world.player.health = min(world.player.maxHealth, world.player.health + 20f)
            world.lastEventText = "Ate Campfire Ration (+45 Food, +20 HP)"
        } else {
            world.player.food = min(world.player.maxFood, world.player.food + 18f)
            world.player.health = min(world.player.maxHealth, world.player.health + 8f)
            world.lastEventText = "Ate Forest Berries (+18 Food, +8 HP)"
        }
        return world.lastEventText
    }

    fun findNearestNode(world: SandboxWorldState, maxDist: Float = 4.4f): SandboxResourceNode? {
        var best: SandboxResourceNode? = null
        var bestD = maxDist
        for (node in world.island.nodes) {
            if (node.harvested) continue
            val d = hypot(node.x - world.player.x, node.z - world.player.z)
            if (d <= bestD) {
                bestD = d
                best = node
            }
        }
        return best
    }

    fun harvestNearest(world: SandboxWorldState): String {
        val node = findNearestNode(world) ?: return "Move closer to a tree, rock, berry bush, or ore vein."
        if (world.player.stamina < 6f) return "Low stamina! Pause sprinting to recover."
        world.player.stamina = (world.player.stamina - 7f).coerceAtLeast(0f)
        world.player.swingTimer = 0.28f
        world.player.yaw = atan2(node.x - world.player.x, node.z - world.player.z)

        val hasAxe = (world.inventory[SandboxItemId.STONE_AXE] ?: 0) > 0
        val hasPick = (world.inventory[SandboxItemId.STONE_PICKAXE] ?: 0) > 0
        var damage = 1
        var bonus = 0
        if (node.kind == SandboxResourceKind.WOOD && hasAxe) {
            damage = 2; bonus = 1
        } else if ((node.kind == SandboxResourceKind.STONE || node.kind == SandboxResourceKind.ORE) && hasPick) {
            damage = 2; bonus = 1
        }
        node.hp = (node.hp - damage).coerceAtLeast(0)
        if (node.hp > 0) {
            world.lastEventText = "Striking ${node.kind.label} (${node.hp}/${node.maxHp} left)"
            return world.lastEventText
        }
        node.harvested = true
        val amount = node.yieldAmount + bonus
        world.inventory[node.yieldItem] = (world.inventory[node.yieldItem] ?: 0) + amount
        if (node.yieldItem == SandboxItemId.WOOD) world.quest.woodGathered += amount
        if (node.yieldItem == SandboxItemId.STONE) world.quest.stoneGathered += amount
        if (world.tutorialStep < 1) world.tutorialStep = 1
        evaluateQuestState(world)
        world.lastEventText = "+$amount ${node.yieldItem.label} gathered!"
        return world.lastEventText
    }

    fun placeSelectedStructure(world: SandboxWorldState): String {
        val (kind, itemId) = when (world.selectedHotbar) {
            SandboxHotbarSlot.TIMBER_WALL -> SandboxStructureKind.TIMBER_WALL to SandboxItemId.TIMBER_WALL
            SandboxHotbarSlot.TIMBER_FLOOR -> SandboxStructureKind.TIMBER_FLOOR to SandboxItemId.TIMBER_FLOOR
            SandboxHotbarSlot.STONE_WALL -> SandboxStructureKind.STONE_WALL to SandboxItemId.STONE_WALL
            SandboxHotbarSlot.CAMPFIRE -> SandboxStructureKind.CAMPFIRE to SandboxItemId.CAMPFIRE
            else -> SandboxStructureKind.TIMBER_WALL to SandboxItemId.TIMBER_WALL
        }
        if ((world.inventory[itemId] ?: 0) <= 0) {
            return "No ${kind.label} in inventory. Craft more in Bag."
        }
        val rawX = world.player.x + sin(world.player.yaw) * 2.6f
        val rawZ = world.player.z + cos(world.player.yaw) * 2.6f
        val gx = (rawX / SandboxWorldGen.VOXEL_GRID_SIZE).roundToInt()
        val gz = (rawZ / SandboxWorldGen.VOXEL_GRID_SIZE).roundToInt()
        val px = gx * SandboxWorldGen.VOXEL_GRID_SIZE
        val pz = gz * SandboxWorldGen.VOXEL_GRID_SIZE
        val py = SandboxWorldGen.groundHeightAt(world.seed, px, pz)
        if (py < 0.2f) return "Cannot build in deep ocean water."
        if (hypot(px - world.player.x, pz - world.player.z) < 0.95f && kind != SandboxStructureKind.TIMBER_FLOOR) {
            return "Step slightly back before placing a solid wall block."
        }
        if (world.structures.any { it.gridX == gx && it.gridZ == gz }) {
            return "A structure already occupies that tile."
        }
        world.inventory[itemId] = (world.inventory[itemId] ?: 1) - 1
        world.structures += SandboxStructureBlock(
            id = "blk_${gx}_${gz}_${world.structures.size}",
            kind = kind,
            gridX = gx,
            gridZ = gz,
            x = px,
            y = py,
            z = pz,
            placedByPlayer = true
        )
        if (world.tutorialStep < 3) world.tutorialStep = 3
        evaluateQuestState(world)
        world.lastEventText = "Built ${kind.label}!"
        return world.lastEventText
    }

    fun removeNearestStructure(world: SandboxWorldState): String {
        var bestIdx = -1
        var bestDist = 4.6f
        world.structures.forEachIndexed { idx, s ->
            val d = hypot(s.x - world.player.x, s.z - world.player.z)
            if (d < bestDist) {
                bestDist = d
                bestIdx = idx
            }
        }
        if (bestIdx < 0) return "No nearby structure to dismantle."
        val removed = world.structures.removeAt(bestIdx)
        if (!removed.placedByPlayer && removed.id !in world.removedDefaultIds) {
            world.removedDefaultIds += removed.id
        }
        val refundItem = when (removed.kind) {
            SandboxStructureKind.TIMBER_WALL -> SandboxItemId.TIMBER_WALL
            SandboxStructureKind.TIMBER_FLOOR -> SandboxItemId.TIMBER_FLOOR
            SandboxStructureKind.STONE_WALL -> SandboxItemId.STONE_WALL
            SandboxStructureKind.CAMPFIRE -> SandboxItemId.CAMPFIRE
        }
        world.inventory[refundItem] = (world.inventory[refundItem] ?: 0) + 1
        evaluateQuestState(world)
        world.lastEventText = "Dismantled ${removed.kind.label} (returned to Bag)."
        return world.lastEventText
    }

    fun confirmRespawn(world: SandboxWorldState) {
        val island = world.island
        world.player.x = island.checkpointX
        world.player.z = island.checkpointZ + 2.2f
        world.player.y = SandboxWorldGen.groundHeightAt(world.seed, world.player.x, world.player.z)
        world.player.vy = 0f
        world.player.grounded = true
        world.player.health = world.player.maxHealth
        world.player.stamina = world.player.maxStamina
        world.player.food = max(60f, world.player.food)
        world.player.hurtFlash = 0f
        world.player.biome = SandboxWorldGen.getRegionAt(world.player.x, world.player.z)
        world.respawnTimerSec = 0f
        world.status = SandboxStatus.PLAYING
        world.lastEventText = "Respawned at Village Hearth with inventory intact."
    }

    fun stepWorld(world: SandboxWorldState, rawDt: Float, input: SandboxInputState) {
        val dt = rawDt.coerceIn(0f, 0.05f)
        if (world.status == SandboxStatus.RESPAWN) {
            world.respawnTimerSec = max(0f, world.respawnTimerSec - dt)
            if (world.respawnTimerSec <= 0f) confirmRespawn(world)
            return
        }
        if (world.status != SandboxStatus.PLAYING && world.status != SandboxStatus.VICTORY) return

        world.worldTimeSec += dt
        val p = world.player
        p.swingTimer = max(0f, p.swingTimer - dt)
        p.hurtFlash = max(0f, p.hurtFlash - dt)
        if (input.yawDelta.isFinite()) p.yaw += input.yawDelta

        val inLen = hypot(input.moveX, input.moveZ)
        var moveWorldX = 0f
        var moveWorldZ = 0f
        val sprinting = input.sprint && inLen > 0.1f && p.stamina > 4f
        if (inLen > 0.05f) {
            val nx = input.moveX / max(1f, inLen)
            val nz = input.moveZ / max(1f, inLen)
            val sinY = sin(p.yaw)
            val cosY = cos(p.yaw)
            moveWorldX = -nz * sinY - nx * cosY
            moveWorldZ = -nz * cosY + nx * sinY
        }

        val speed = if (sprinting) 9.4f else 6.2f
        val nextX = p.x + moveWorldX * speed * dt
        val nextZ = p.z + moveWorldZ * speed * dt
        var blocked = hypot(nextX, nextZ) > SandboxWorldGen.ISLAND_RADIUS - 3f
        if (!blocked) {
            for (lm in world.island.landmarks) {
                if (lm.kind == "signpost" || lm.kind == "hearth") continue
                if (abs(nextX - lm.x) < lm.halfW + 0.55f && abs(nextZ - lm.z) < lm.halfD + 0.55f) {
                    blocked = true
                    break
                }
            }
        }
        if (!blocked) {
            for (blk in world.structures) {
                if (blk.kind == SandboxStructureKind.TIMBER_FLOOR || blk.kind == SandboxStructureKind.CAMPFIRE) continue
                if (abs(nextX - blk.x) < 0.95f && abs(nextZ - blk.z) < 0.95f && p.y < blk.y + 1.2f) {
                    blocked = true
                    break
                }
            }
        }
        if (!blocked) {
            val curH = SandboxWorldGen.groundHeightAt(world.seed, p.x, p.z)
            val nextH = SandboxWorldGen.groundHeightAt(world.seed, nextX, nextZ)
            if (nextH - curH <= 1.15f || !p.grounded) {
                p.x = nextX
                p.z = nextZ
            }
        }

        val groundY = SandboxWorldGen.groundHeightAt(world.seed, p.x, p.z)
        p.coyoteTimer = if (p.grounded) 0.1f else max(0f, p.coyoteTimer - dt)
        if (input.jumpPressed && p.coyoteTimer > 0f && p.stamina >= 6f) {
            p.vy = 8.4f
            p.grounded = false
            p.coyoteTimer = 0f
            p.stamina = max(0f, p.stamina - 6f)
        }
        val prevVy = p.vy
        p.vy -= 21f * dt
        p.y += p.vy * dt
        if (p.y <= groundY) {
            if (!p.grounded && prevVy < -13.8f) {
                val dmg = ((-prevVy - 13.8f) * 6.5f).roundToInt()
                if (dmg > 0) applyHazardDamage(world, dmg.toFloat(), "Highland fall impact")
            }
            p.y = groundY
            p.vy = 0f
            p.grounded = true
        } else {
            p.grounded = false
        }
        p.biome = SandboxWorldGen.getRegionAt(p.x, p.z)

        if (sprinting) {
            p.stamina = max(0f, p.stamina - 16f * dt)
            p.food = max(0f, p.food - 0.55f * dt)
        } else {
            p.stamina = min(p.maxStamina, p.stamina + (if (p.food > 15f) 14f else 6f) * dt)
            p.food = max(0f, p.food - 0.16f * dt)
        }
        if (p.food <= 0.01f) {
            applyHazardDamage(world, 2.5f * dt, "Starvation")
        } else {
            val nearHearth = hypot(p.x - world.island.checkpointX, p.z - world.island.checkpointZ) < 4.5f
            val nearFire = world.structures.any {
                it.kind == SandboxStructureKind.CAMPFIRE && hypot(p.x - it.x, p.z - it.z) < 4.5f
            }
            if ((nearHearth || nearFire) && p.food >= 35f && p.health < p.maxHealth) {
                p.health = min(p.maxHealth, p.health + 2.2f * dt)
            }
        }

        stepNpc(world, dt)
    }

    private fun applyHazardDamage(world: SandboxWorldState, amount: Float, reason: String) {
        if (world.status != SandboxStatus.PLAYING) return
        world.player.health = max(0f, world.player.health - max(0f, amount))
        world.player.hurtFlash = 0.35f
        if (amount >= 1f) world.lastEventText = "$reason (-${amount.roundToInt()} HP)"
        if (world.player.health <= 0f) {
            world.status = SandboxStatus.RESPAWN
            world.respawnTimerSec = 2.0f
            world.lastEventText = "You collapsed! Recovering at Village Hearth..."
        }
    }

    private fun stepNpc(world: SandboxWorldState, dt: Float) {
        val npc = world.npc
        npc.phase = getTimePhase(world.worldTimeSec, world.dayCycleSec)
        val distToPlayer = hypot(world.player.x - npc.x, world.player.z - npc.z)

        val (goalX, goalZ, nextBehavior) = when (npc.phase) {
            SandboxNpcPhase.MORNING -> Triple(-8.5f, 3.2f, SandboxNpcBehavior.GATHER_MORNING)
            SandboxNpcPhase.DAY -> Triple(3.8f, 0.4f, SandboxNpcBehavior.TEND_MARKET)
            SandboxNpcPhase.EVENING -> Triple(-1.6f, -3.4f, SandboxNpcBehavior.REST_HEARTH)
        }
        if (distToPlayer < 4.5f && world.status == SandboxStatus.PLAYING) {
            npc.behavior = if (distToPlayer < 3.4f) SandboxNpcBehavior.CONVERSING else SandboxNpcBehavior.OBSERVING
            npc.yaw = atan2(world.player.x - npc.x, world.player.z - npc.z)
            npc.mood = when {
                npc.memory.questCompleted -> "pleased"
                npc.memory.trust >= 45 -> "friendly"
                else -> "calm"
            }
            return
        }
        npc.behavior = nextBehavior
        val dx = goalX - npc.x
        val dz = goalZ - npc.z
        val d = hypot(dx, dz)
        if (d > 0.35f) {
            val step = min(d, 2.15f * dt)
            npc.x += (dx / d) * step
            npc.z += (dz / d) * step
            npc.yaw = atan2(dx, dz)
        }
        npc.y = SandboxWorldGen.groundHeightAt(world.seed, npc.x, npc.z)
    }

    fun openNpcDialogue(world: SandboxWorldState, choiceId: SandboxDialogueChoiceId? = null): SandboxDialogueTurn {
        val npc = world.npc
        val q = evaluateQuestState(world)
        npc.memory.interactions += 1
        if (!npc.memory.questIntroduced) {
            npc.memory.questIntroduced = true
            npc.memory.trust = min(100, npc.memory.trust + 5)
            npc.memory.rememberedEvents += "Met Kael at the Village clearing"
        }

        val hasAxe = (world.inventory[SandboxItemId.STONE_AXE] ?: 0) > 0
        val hasPick = (world.inventory[SandboxItemId.STONE_PICKAXE] ?: 0) > 0
        val blocks = world.structures.count { it.placedByPlayer }
        var completedNow = false

        val reply = when (choiceId) {
            SandboxDialogueChoiceId.ASK_REGIONS -> {
                npc.memory.lastTopic = "regions"
                "The Village clearing holds our Hearth checkpoint. Head west into the Forest for Timber and Berries, or climb northeast up the Rocky Highlands for dense Stone and Highland Ore."
            }
            SandboxDialogueChoiceId.ASK_CRAFT_BUILD -> {
                npc.memory.lastTopic = "craft_build"
                "Gather Wood and Stone with HIT, open Bag to craft a Stone Axe or Timber Walls, select a block on your hotbar, and press BUILD to place it on the grid."
            }
            SandboxDialogueChoiceId.GIFT_BERRY -> {
                val berries = world.inventory[SandboxItemId.BERRY] ?: 0
                if (berries > 0) {
                    world.inventory[SandboxItemId.BERRY] = berries - 1
                    npc.memory.giftsGiven += 1
                    npc.memory.trust = min(100, npc.memory.trust + 15)
                    npc.mood = "pleased"
                    if (npc.memory.rememberedEvents.size >= 10) npc.memory.rememberedEvents.removeAt(0)
                    npc.memory.rememberedEvents += "Shared wild berries (Trust ${npc.memory.trust})"
                    "Fresh forest berries—thank you, traveler! Highland Ore glints blue-gold along the northeast cliffs. (+15 Trust)"
                } else {
                    "You have no berries right now, though I appreciate the thought. Look for berry bushes along the Forest edge."
                }
            }
            SandboxDialogueChoiceId.PROGRESS_QUEST -> {
                npc.memory.lastTopic = "quest"
                if (!q.completed && q.stage == SandboxQuestStage.REPORT_KAEL) {
                    q.completed = true
                    q.stage = SandboxQuestStage.COMPLETED
                    q.rewardClaimed = true
                    npc.memory.questCompleted = true
                    npc.memory.trust = min(100, npc.memory.trust + 25)
                    world.inventory[SandboxItemId.RATION] = (world.inventory[SandboxItemId.RATION] ?: 0) + 2
                    world.inventory[SandboxItemId.STONE_WALL] = (world.inventory[SandboxItemId.STONE_WALL] ?: 0) + 2
                    completedNow = true
                    "You forged a tool and raised shelter structures for our settlement! Take these 2 Campfire Rations and Stone Blocks—our Village Homestead is secured."
                } else if (q.completed) {
                    "Our settlement stands strong thanks to you! Keep shaping the island or save your world anytime."
                } else {
                    val toolNote = if (hasAxe || hasPick) "Tool ready" else "Craft a Stone Axe or Pickaxe"
                    "We still need: $toolNote, and ${max(0, 2 - blocks)} more shelter blocks built near the village."
                }
            }
            SandboxDialogueChoiceId.ASK_ADVICE -> {
                "You are in ${world.player.biome.label} (${world.player.health.roundToInt()} HP, ${world.player.food.roundToInt()} Food). Rest near the Hearth or a Campfire when fed to recover health."
            }
            null -> {
                when {
                    q.completed -> "Welcome back, friend! Since you completed our Homestead shelter, the Village feels alive again. Trust: ${npc.memory.trust}/100."
                    q.stage == SandboxQuestStage.REPORT_KAEL -> "You forged your tool and built shelter blocks! Select 'Complete Homestead Quest' below."
                    npc.memory.interactions > 1 -> "Good to see you again! Gather 3 Wood & 2 Stone, craft a Stone Axe/Pickaxe, and place 2 shelter blocks."
                    else -> "Welcome to MUNGIL Island! I'm Kael. Gather Wood in the Forest west of here and Stone up in the Highlands, craft a Stone Axe, and build 2 shelter blocks."
                }
            }
        }

        val berryCount = world.inventory[SandboxItemId.BERRY] ?: 0
        return SandboxDialogueTurn(
            speaker = "${npc.name} (${npc.role})",
            moodLabel = npc.mood,
            scheduleLabel = npc.behavior.label,
            text = reply,
            trust = npc.memory.trust,
            questCompletedNow = completedNow,
            choices = listOf(
                SandboxDialogueChoice(
                    SandboxDialogueChoiceId.PROGRESS_QUEST,
                    if (q.stage == SandboxQuestStage.REPORT_KAEL) "Complete Homestead Quest" else "Check Quest Progress"
                ),
                SandboxDialogueChoice(SandboxDialogueChoiceId.ASK_REGIONS, "Ask About Island Regions"),
                SandboxDialogueChoice(SandboxDialogueChoiceId.ASK_CRAFT_BUILD, "How to Craft & Build"),
                SandboxDialogueChoice(SandboxDialogueChoiceId.GIFT_BERRY, "Share Berry ($berryCount owned)", disabled = berryCount <= 0),
                SandboxDialogueChoice(SandboxDialogueChoiceId.ASK_ADVICE, "Ask Survival Advice")
            )
        )
    }
}
