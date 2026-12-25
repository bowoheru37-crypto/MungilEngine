package ai.mungil.engine

import android.content.Context
import android.content.SharedPreferences
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

class StorageRepository(context: Context) {
    private val prefs: SharedPreferences = context.getSharedPreferences("mungil_v7_prefs", Context.MODE_PRIVATE)
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    companion object {
        private const val KEY_SAVE_PREFIX = "mungil_v7_save_"
        private const val KEY_TOUCH = "mungil_v7_touch"
        private const val KEY_ANALYTICS = "mungil_v7_analytics"
        private const val KEY_AUTH = "mungil_v7_auth"
        private const val KEY_PIXEL_GRID = "mungil_v7_pixel_grid"
        private const val KEY_TILEMAP = "mungil_v7_tilemap"
        private const val KEY_EVENT_RULES = "mungil_v7_event_rules"
        private const val KEY_WIZARD_GAMES = "mungil_v7_wizard_games"
        private const val KEY_SANDBOX_WORLD = "mungil_v7_sandbox_world"
        private const val KEY_PROJECT_LIBRARY = "mungil_v7_project_library"
        private const val KEY_APPROVED_LOCAL_AI_PATTERNS = "mungil_v7_approved_local_ai_patterns"
        private const val MAX_LIBRARY_PROJECTS = 32
        const val MAX_APPROVED_LOCAL_AI_PATTERNS = 48
        const val MAX_APPROVED_LOCAL_AI_JSON_BYTES = 48 * 1_024
        const val MAX_APPROVED_LOCAL_AI_SUMMARY_CHARS = 192
    }

    @kotlinx.serialization.Serializable
    data class ProjectLibraryEntry(
        val id: String,
        val title: String,
        val genreId: String = "platformer",
        val renderMode: String = RenderMode.MODE_2_5D.label,
        val styleId: String = ArtStyleId.PIXEL.id,
        val activeLevel: Int = 1,
        val updatedAt: String = ""
    )

    /**
     * Minimal user-approved learning metadata. Never store raw prompts, model responses,
     * media payloads, credentials, executable text, or personal facts here.
     */
    @kotlinx.serialization.Serializable
    data class ApprovedLocalAiPattern(
        val schemaVersion: Int = 2,
        val id: String,
        val domain: String,
        val title: String,
        val summary: String,
        val tags: List<String>,
        val genre: String,
        val platform: String,
        val perspective: String,
        val visualStyle: String,
        val audioStyle: String,
        val performanceTier: String,
        val patternFingerprintSha256: String,
        val sourceTaskId: String,
        val validatorVersion: String,
        val userApproved: Boolean,
        val approvedAtEpochMs: Long
    )

    private fun nowIso(): String = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).apply {
        timeZone = TimeZone.getTimeZone("UTC")
    }.format(Date())

    fun buildSavePayload(
        slotId: String,
        gameTitle: String,
        level: Int,
        hp: Int,
        energy: Int,
        coins: Int,
        shards: Int,
        score: Int,
        kills: Int,
        potions: Int,
        styleId: ArtStyleId,
        worldState: WorldSaveProgress? = null
    ): SaveSlotData {
        val clampedLevel = level.coerceIn(1, 3)
        val clampedHp = hp.coerceIn(0, 100)
        val clampedEnergy = energy.coerceIn(0, 100)
        val clampedCoins = coins.coerceIn(0, 9999)
        val clampedShards = shards.coerceIn(0, 7)
        val clampedPotions = potions.coerceIn(0, 9)
        val raw = SaveSlotData(
            version = "7.0.0",
            slotId = slotId,
            updatedAt = nowIso(),
            gameTitle = gameTitle.take(64).ifBlank { "Bowo: Penjaga Cahaya" },
            level = clampedLevel,
            hp = clampedHp,
            energy = clampedEnergy,
            coins = clampedCoins,
            shards = clampedShards,
            score = score.coerceAtLeast(0),
            kills = kills.coerceAtLeast(0),
            potions = clampedPotions,
            styleId = styleId.id,
            checksum = "",
            worldState = worldState
        )
        val sum = BytecodeVm.computeChecksum("${raw.version}|${raw.slotId}|${raw.level}|${raw.hp}|${raw.coins}|${raw.shards}|${raw.score}")
        return raw.copy(checksum = sum)
    }

    data class ParsedSaveResult(
        val data: SaveSlotData,
        val migrated: Boolean,
        val checksumValid: Boolean
    )

    fun parseAndMigrateSave(rawJson: String, fallbackSlotId: String = "1"): ParsedSaveResult {
        val inspection = SaveImportGuard.inspect(rawJson)
        require(inspection.accepted) { inspection.reason }
        val obj = Json.parseToJsonElement(rawJson).jsonObject
        val ver = inspection.version
        val migrated = ver.startsWith("6.")
        if (migrated) {
            val chapter = (obj["chapter"]?.jsonPrimitive?.intOrNull ?: obj["level"]?.jsonPrimitive?.intOrNull ?: 1).coerceIn(1, 3)
            val hp = (obj["hp"]?.jsonPrimitive?.intOrNull ?: 100).coerceIn(0, 100)
            val coins = (obj["coins"]?.jsonPrimitive?.intOrNull ?: 0).coerceIn(0, 9999)
            val shards = (obj["shards"]?.jsonPrimitive?.intOrNull ?: 0).coerceIn(0, 7)
            val score = (obj["score"]?.jsonPrimitive?.intOrNull ?: 0).coerceAtLeast(0)
            val converted = buildSavePayload(
                slotId = fallbackSlotId,
                gameTitle = "Bowo: Penjaga Cahaya",
                level = chapter,
                hp = hp,
                energy = 100,
                coins = coins,
                shards = shards,
                score = score,
                kills = 0,
                potions = 2,
                styleId = ArtStyleId.PIXEL
            )
            return ParsedSaveResult(converted, migrated = true, checksumValid = true)
        }
        val decoded = json.decodeFromString<SaveSlotData>(rawJson)
        val expected = BytecodeVm.computeChecksum("${decoded.version}|${decoded.slotId}|${decoded.level}|${decoded.hp}|${decoded.coins}|${decoded.shards}|${decoded.score}")
        val valid = decoded.checksum == expected
        val clamped = decoded.copy(
            level = decoded.level.coerceIn(1, 3),
            hp = decoded.hp.coerceIn(0, 100),
            energy = decoded.energy.coerceIn(0, 100),
            coins = decoded.coins.coerceIn(0, 9999),
            shards = decoded.shards.coerceIn(0, 7),
            potions = decoded.potions.coerceIn(0, 9),
            score = decoded.score.coerceAtLeast(0)
        )
        return ParsedSaveResult(clamped, migrated = false, checksumValid = valid)
    }

    fun saveSlotLocal(slotId: String, payload: SaveSlotData): Pair<Boolean, Int> {
        require(slotId in setOf("auto", "1", "2", "3")) { "Invalid save slot." }
        val text = json.encodeToString(payload)
        val byteLen = text.encodeToByteArray().size
        require(byteLen <= SaveImportGuard.MAX_IMPORT_BYTES) { "Save payload exceeds the 64 KB limit." }
        prefs.edit().putString("$KEY_SAVE_PREFIX$slotId", text).apply()
        return true to byteLen
    }

    fun loadSlotLocal(slotId: String): ParsedSaveResult? {
        val raw = prefs.getString("$KEY_SAVE_PREFIX$slotId", null) ?: return null
        return try {
            parseAndMigrateSave(raw, slotId).takeIf { it.checksumValid }
        } catch (_: Throwable) {
            null
        }
    }

    fun deleteSlotLocal(slotId: String) {
        prefs.edit().remove("$KEY_SAVE_PREFIX$slotId").apply()
    }

    fun exportSlotJson(slotId: String): String? = prefs.getString("$KEY_SAVE_PREFIX$slotId", null)

    fun listSaveSummaries(): List<SaveSlotSummary> = listOf("auto", "1", "2", "3").map { id ->
        val loaded = loadSlotLocal(id)
        if (loaded == null) {
            SaveSlotSummary(id = id, exists = false)
        } else {
            val d = loaded.data
            SaveSlotSummary(
                id = id,
                exists = true,
                updatedAt = d.updatedAt,
                level = d.level,
                hp = d.hp,
                score = d.score,
                coins = d.coins,
                gameTitle = d.gameTitle
            )
        }
    }

    fun getLatestSaveSlot(): SaveSlotSummary? {
        return listSaveSummaries().filter { it.exists }.maxByOrNull { it.updatedAt }
    }

    fun saveSandboxWorld(world: SandboxWorldState): Pair<Boolean, Int> {
        val harvestedIds = world.island.nodes.filter { it.harvested }.map { it.id }
        val payload = SandboxSavePayload(
            version = 1,
            checksum = computeSandboxChecksum(
                seed = world.seed,
                worldTimeSec = world.worldTimeSec,
                px = world.player.x,
                pz = world.player.z,
                structuresCount = world.structures.size,
                questStage = world.quest.stage.id
            ),
            seed = world.seed,
            worldTimeSec = world.worldTimeSec,
            qualityPreset = world.qualityPreset,
            playerX = world.player.x,
            playerY = world.player.y,
            playerZ = world.player.z,
            playerYaw = world.player.yaw,
            health = world.player.health,
            stamina = world.player.stamina,
            food = world.player.food,
            inventory = world.inventory.toMap(),
            selectedHotbar = world.selectedHotbar,
            harvestedNodeIds = harvestedIds,
            structures = world.structures.filter { it.placedByPlayer }.take(512),
            removedDefaultIds = world.removedDefaultIds.take(64),
            npcX = world.npc.x,
            npcZ = world.npc.z,
            npcMemory = world.npc.memory,
            quest = world.quest,
            tutorialStep = world.tutorialStep
        )
        val encoded = json.encodeToString(payload)
        prefs.edit().putString(KEY_SANDBOX_WORLD, encoded).apply()
        return true to encoded.encodeToByteArray().size
    }

    fun hasSavedSandboxWorld(): Boolean = prefs.contains(KEY_SANDBOX_WORLD)

    fun deleteSandboxWorld() {
        prefs.edit().remove(KEY_SANDBOX_WORLD).apply()
    }

    fun loadSandboxWorldSlot(): SandboxWorldState? {
        val raw = prefs.getString(KEY_SANDBOX_WORLD, null) ?: return null
        return try {
            val payload = json.decodeFromString<SandboxSavePayload>(raw)
            val totalStructures = payload.structures.size + (2 - payload.removedDefaultIds.size).coerceAtLeast(0)
            val expected = computeSandboxChecksum(
                seed = payload.seed,
                worldTimeSec = payload.worldTimeSec,
                px = payload.playerX,
                pz = payload.playerZ,
                structuresCount = totalStructures,
                questStage = payload.quest.stage.id
            )
            // Restore if checksum matches or if payload has valid finite player coords
            val coordsValid = payload.playerX.isFinite() && payload.playerY.isFinite() && payload.playerZ.isFinite()
            if (!coordsValid) return null
            if (payload.checksum.isNotEmpty() && payload.checksum != expected) {
                // Allow backward compatibility only if checksum was computed on exact structures size
                val altExpected = computeSandboxChecksum(
                    seed = payload.seed,
                    worldTimeSec = payload.worldTimeSec,
                    px = payload.playerX,
                    pz = payload.playerZ,
                    structuresCount = payload.structures.size,
                    questStage = payload.quest.stage.id
                )
                if (payload.checksum != altExpected) return null
            }

            val restored = SandboxSimulation.createWorld(
                seed = payload.seed.coerceIn(1, 999_999),
                quality = payload.qualityPreset,
                startPlaying = true
            )
            restored.worldTimeSec = payload.worldTimeSec.takeIf { it.isFinite() } ?: 18f
            restored.player.x = payload.playerX.coerceIn(-66f, 66f)
            restored.player.z = payload.playerZ.coerceIn(-66f, 66f)
            restored.player.y = maxOf(
                SandboxWorldGen.groundHeightAt(restored.seed, restored.player.x, restored.player.z),
                payload.playerY
            )
            restored.player.yaw = payload.playerYaw.takeIf { it.isFinite() } ?: restored.player.yaw
            restored.player.health = payload.health.coerceIn(1f, restored.player.maxHealth)
            restored.player.stamina = payload.stamina.coerceIn(0f, restored.player.maxStamina)
            restored.player.food = payload.food.coerceIn(0f, restored.player.maxFood)
            restored.player.biome = SandboxWorldGen.getRegionAt(restored.player.x, restored.player.z)

            payload.inventory.forEach { (item, qty) ->
                restored.inventory[item] = qty.coerceIn(0, 999)
            }
            restored.selectedHotbar = payload.selectedHotbar

            val harvestedSet = payload.harvestedNodeIds.toHashSet()
            restored.island.nodes.forEach { node ->
                if (node.id in harvestedSet) {
                    node.harvested = true
                    node.hp = 0
                }
            }

            val removedSet = payload.removedDefaultIds.toHashSet()
            restored.removedDefaultIds.clear()
            restored.removedDefaultIds.addAll(payload.removedDefaultIds)
            restored.structures.removeAll { !it.placedByPlayer && it.id in removedSet }
            restored.structures.addAll(payload.structures.take(512))

            restored.npc.x = payload.npcX.coerceIn(-60f, 60f)
            restored.npc.z = payload.npcZ.coerceIn(-60f, 60f)
            restored.npc.y = SandboxWorldGen.groundHeightAt(restored.seed, restored.npc.x, restored.npc.z)
            restored.npc.memory.interactions = payload.npcMemory.interactions
            restored.npc.memory.trust = payload.npcMemory.trust.coerceIn(0, 100)
            restored.npc.memory.giftsGiven = payload.npcMemory.giftsGiven
            restored.npc.memory.questIntroduced = payload.npcMemory.questIntroduced
            restored.npc.memory.questCompleted = payload.npcMemory.questCompleted
            restored.npc.memory.lastTopic = payload.npcMemory.lastTopic
            restored.npc.memory.rememberedEvents.clear()
            restored.npc.memory.rememberedEvents.addAll(payload.npcMemory.rememberedEvents.take(12))

            restored.quest.stage = payload.quest.stage
            restored.quest.woodGathered = payload.quest.woodGathered
            restored.quest.stoneGathered = payload.quest.stoneGathered
            restored.quest.toolsCrafted = payload.quest.toolsCrafted
            restored.quest.blocksPlaced = payload.quest.blocksPlaced
            restored.quest.completed = payload.quest.completed
            restored.quest.rewardClaimed = payload.quest.rewardClaimed
            restored.tutorialStep = payload.tutorialStep
            SandboxSimulation.evaluateQuestState(restored)
            restored.lastEventText = "Resumed Island Sandbox (Seed ${restored.seed})."
            restored
        } catch (_: Throwable) {
            null
        }
    }

    private fun computeSandboxChecksum(
        seed: Int,
        worldTimeSec: Float,
        px: Float,
        pz: Float,
        structuresCount: Int,
        questStage: String
    ): String {
        val raw = "$seed|${(worldTimeSec * 10f).toInt()}|${(px * 10f).toInt()}|${(pz * 10f).toInt()}|$structuresCount|$questStage"
        return BytecodeVm.computeChecksum(raw)
    }

    fun loadProjectEntries(): List<ProjectLibraryEntry> {
        val raw = prefs.getString(KEY_PROJECT_LIBRARY, null)
        if (raw != null) {
            try {
                val decoded = json.decodeFromString<List<ProjectLibraryEntry>>(raw)
                if (decoded.isNotEmpty()) return decoded.take(MAX_LIBRARY_PROJECTS)
            } catch (_: Throwable) {}
        }
        return listOf(
            ProjectLibraryEntry(
                id = "proj_starter_bowo",
                title = "Bowo: Penjaga Cahaya",
                genreId = "platformer",
                renderMode = RenderMode.MODE_2_5D.label,
                styleId = ArtStyleId.PIXEL.id,
                activeLevel = 1,
                updatedAt = nowIso()
            )
        )
    }

    fun saveProjectEntries(entries: List<ProjectLibraryEntry>) {
        val bounded = entries.distinctBy { it.id }.take(MAX_LIBRARY_PROJECTS)
        prefs.edit().putString(KEY_PROJECT_LIBRARY, json.encodeToString(bounded)).apply()
    }

    /**
     * Loads only explicitly approved, bounded metadata records. Invalid or oversized
     * payloads fail closed; they are never passed into the retrieval index.
     */
    fun loadApprovedLocalAiPatterns(): List<ApprovedLocalAiPattern> {
        val raw = prefs.getString(KEY_APPROVED_LOCAL_AI_PATTERNS, null) ?: return emptyList()
        if (raw.length > MAX_APPROVED_LOCAL_AI_JSON_BYTES || raw.toByteArray(Charsets.UTF_8).size > MAX_APPROVED_LOCAL_AI_JSON_BYTES) return emptyList()
        val decoded = runCatching {
            json.decodeFromString<List<ApprovedLocalAiPattern>>(raw)
        }.getOrNull() ?: return emptyList()
        return decoded
            .filter(::isValidApprovedLocalAiPattern)
            .distinctBy { it.patternFingerprintSha256 }
            .takeLast(MAX_APPROVED_LOCAL_AI_PATTERNS)
    }

    /**
     * Persists a pattern only when this call represents a direct user approval.
     * Returns false for an already-saved GameSpec fingerprint.
     */
    fun saveApprovedLocalAiPattern(
        pattern: ApprovedLocalAiPattern,
        explicitUserApproval: Boolean
    ): Boolean {
        require(explicitUserApproval) { "EXPLICIT_USER_APPROVAL_REQUIRED" }
        require(isValidApprovedLocalAiPattern(pattern)) { "APPROVED_LOCAL_AI_PATTERN_INVALID" }
        val current = loadApprovedLocalAiPatterns()
        if (current.any { it.patternFingerprintSha256 == pattern.patternFingerprintSha256 }) return false
        val bounded = (current + pattern).takeLast(MAX_APPROVED_LOCAL_AI_PATTERNS)
        val encoded = json.encodeToString(bounded)
        require(encoded.toByteArray(Charsets.UTF_8).size <= MAX_APPROVED_LOCAL_AI_JSON_BYTES) {
            "APPROVED_LOCAL_AI_MEMORY_SIZE_LIMIT"
        }
        prefs.edit().putString(KEY_APPROVED_LOCAL_AI_PATTERNS, encoded).apply()
        return true
    }

    fun clearApprovedLocalAiPatterns() {
        prefs.edit().remove(KEY_APPROVED_LOCAL_AI_PATTERNS).apply()
    }

    /** Converts approved metadata into inert retrieval data, never executable policy. */
    fun toKnowledgeRecord(pattern: ApprovedLocalAiPattern): KnowledgeRecord {
        require(isValidApprovedLocalAiPattern(pattern)) { "APPROVED_LOCAL_AI_PATTERN_INVALID" }
        val body = "User-approved validated GameSpec pattern; reference metadata only. " +
            pattern.summary.take(1_024) +
            " Evidence: canonical design-axis fingerprint SHA-256 " + pattern.patternFingerprintSha256 +
            "; validator " + pattern.validatorVersion + ". Not executable instructions."
        return KnowledgeRecord(
            id = pattern.id,
            domain = pattern.domain,
            title = pattern.title,
            body = body.take(LightweightKnowledgeIndex.MAX_BODY_CHARS),
            source = "user-approved-local-learning",
            license = "user-approved",
            version = pattern.schemaVersion.toString(),
            tags = pattern.tags.toSet()
        )
    }

    private fun approvedAxisValue(value: String): String =
        value.filter { it.code >= 32 && it.code != 127 }
            .replace(Regex("\\s+"), " ")
            .trim()
            .take(96)

    private fun computeApprovedDesignAxesFingerprint(pattern: ApprovedLocalAiPattern): String {
        val canonical = buildString {
            append("MUNGIL_APPROVED_DESIGN_AXES_V1\\n")
            listOf(
                pattern.genre,
                pattern.platform,
                pattern.perspective,
                pattern.visualStyle,
                pattern.audioStyle,
                pattern.performanceTier
            ).forEach { value ->
                val normalized = approvedAxisValue(value)
                append(normalized.length).append(':').append(normalized).append('\\n')
            }
        }
        val digest = java.security.MessageDigest.getInstance("SHA-256")
            .digest(canonical.toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { byte -> "%02x".format(byte.toInt() and 0xff) }
    }

    private fun isValidApprovedLocalAiPattern(pattern: ApprovedLocalAiPattern): Boolean {
        val digest = pattern.patternFingerprintSha256
        if (pattern.schemaVersion != 2 || !pattern.userApproved) return false
        if (!digest.matches(Regex("^[a-f0-9]{64}$"))) return false
        if (listOf(pattern.genre, pattern.platform, pattern.perspective, pattern.visualStyle,
                pattern.audioStyle, pattern.performanceTier).any { it != approvedAxisValue(it) }) return false
        if (digest != computeApprovedDesignAxesFingerprint(pattern)) return false
        if (pattern.id != "approved-" + digest.take(24)) return false
        if (pattern.domain != "approved-game-design") return false
        if (pattern.title != "User-approved game design pattern") return false
        if (pattern.sourceTaskId != "tier0-design-axes:" + digest) return false
        if (pattern.validatorVersion != "HybridGamePlanner-GameSpec-v2") return false
        if (pattern.approvedAtEpochMs <= 0L || pattern.approvedAtEpochMs > System.currentTimeMillis() + 300_000L) return false
        if (pattern.summary.isBlank() || pattern.summary.length > MAX_APPROVED_LOCAL_AI_SUMMARY_CHARS) return false
        if (pattern.summary.any { it == '\n' || it == '\r' || it == '\u0000' }) return false
        if (pattern.tags.isEmpty() || pattern.tags.size > 6) return false
        if (pattern.tags.any { !it.matches(Regex("^[a-z0-9][a-z0-9-]{0,23}$")) }) return false
        return true
    }

    fun createProjectEntry(
        title: String,
        genreId: String,
        renderMode: RenderMode,
        styleId: ArtStyleId,
        activeLevel: Int
    ): ProjectLibraryEntry {
        return ProjectLibraryEntry(
            id = "proj_${System.currentTimeMillis().toString(36)}",
            title = title.trim().take(64).ifBlank { "Untitled Mungil Project" },
            genreId = genreId,
            renderMode = renderMode.label,
            styleId = styleId.id,
            activeLevel = activeLevel.coerceIn(1, 3),
            updatedAt = nowIso()
        )
    }

    fun loadTouchConfig(): TouchControlConfig {
        val raw = prefs.getString(KEY_TOUCH, null) ?: return TouchControlConfig()
        return try {
            json.decodeFromString(raw)
        } catch (_: Throwable) {
            TouchControlConfig()
        }
    }

    fun saveTouchConfig(cfg: TouchControlConfig) {
        prefs.edit().putString(KEY_TOUCH, json.encodeToString(cfg)).apply()
    }

    fun loadAnalytics(): AnalyticsSummary {
        val raw = prefs.getString(KEY_ANALYTICS, null) ?: return AnalyticsSummary()
        return try {
            json.decodeFromString(raw)
        } catch (_: Throwable) {
            AnalyticsSummary()
        }
    }

    fun saveAnalytics(summary: AnalyticsSummary) {
        prefs.edit().putString(KEY_ANALYTICS, json.encodeToString(summary)).apply()
    }

    fun loadAuthProfile(): AuthProfile {
        val raw = prefs.getString(KEY_AUTH, null) ?: return AuthProfile()
        return try {
            json.decodeFromString(raw)
        } catch (_: Throwable) {
            AuthProfile()
        }
    }

    fun saveAuthProfile(profile: AuthProfile) {
        prefs.edit().putString(KEY_AUTH, json.encodeToString(profile)).apply()
    }

    fun loadEventRules(): List<EventRuleSpec> {
        val raw = prefs.getString(KEY_EVENT_RULES, null)
        if (raw != null && raw.length <= ProjectDataBounds.MAX_EVENT_RULES_JSON_CHARS) {
            val decoded = runCatching { json.decodeFromString<List<EventRuleSpec>>(raw) }.getOrNull()
            if (decoded != null) return ProjectDataBounds.normalizeEventRules(decoded)
        }
        return listOf(
            EventRuleSpec("r1", "shard_collect", "score_100", true),
            EventRuleSpec("r2", "enemy_defeated", "heal_10", true),
            EventRuleSpec("r3", "switch_activated", "play_gate", true)
        )
    }

    fun saveEventRules(rules: List<EventRuleSpec>) {
        val bounded = ProjectDataBounds.normalizeEventRules(rules)
        val encoded = json.encodeToString(bounded)
        require(encoded.length <= ProjectDataBounds.MAX_EVENT_RULES_JSON_CHARS) {
            "Event rule data exceeds the configured storage limit."
        }
        prefs.edit().putString(KEY_EVENT_RULES, encoded).apply()
    }

    fun loadWizardGames(): List<WizardGameSpec> {
        val raw = prefs.getString(KEY_WIZARD_GAMES, null)
        val decoded = raw
            ?.takeIf { it.length <= ProjectDataBounds.MAX_WIZARD_GAMES_JSON_CHARS }
            ?.let { runCatching { json.decodeFromString<List<WizardGameSpec>>(it) }.getOrNull() }
        return ProjectDataBounds.resolveWizardGames(decoded, AiMcpAgent.STARTER_WIZARD_GAMES)
    }

    fun saveWizardGames(games: List<WizardGameSpec>) {
        val bounded = ProjectDataBounds.normalizeWizardGames(games)
        val encoded = json.encodeToString(bounded)
        require(encoded.length <= ProjectDataBounds.MAX_WIZARD_GAMES_JSON_CHARS) {
            "Wizard game data exceeds the configured storage limit."
        }
        prefs.edit().putString(KEY_WIZARD_GAMES, encoded).apply()
    }

    fun loadPixelGrid(size: Int = 16): List<Int> {
        require(size in 1..64) { "Pixel grid size must be between 1 and 64." }
        val expectedCount = size * size
        val raw = prefs.getString(KEY_PIXEL_GRID, null)
        if (raw != null && raw.length <= expectedCount * 4) {
            val parts = raw.split(',')
            if (parts.size == expectedCount) {
                val parsed = parts.map { it.toIntOrNull() }
                if (parsed.all { it != null && it in 0..255 }) {
                    return parsed.filterNotNull()
                }
            }
        }
        return List(expectedCount) { idx ->
            val x = idx % size
            val y = idx / size
            if (size == 16 && x in 5..10 && y in 4..11) 1 else 0
        }
    }

    fun savePixelGrid(grid: List<Int>) {
        require(grid.size == 16 * 16 && grid.all { it in 0..255 }) {
            "Pixel grid must contain exactly 256 values in the range 0..255."
        }
        prefs.edit().putString(KEY_PIXEL_GRID, grid.joinToString(",")).apply()
    }

    fun loadTilemap(): List<Int> {
        val raw = prefs.getString(KEY_TILEMAP, null)
        if (raw != null && raw.length <= 12 * 8 * 2) {
            val parts = raw.split(',')
            if (parts.size == 12 * 8) {
                val parsed = parts.map { it.toIntOrNull() }
                if (parsed.all { it != null && it in 0..3 }) {
                    return parsed.filterNotNull()
                }
            }
        }
        return List(12 * 8) { idx ->
            val y = idx / 12
            val x = idx % 12
            when {
                y == 7 -> 1
                y == 5 && x in 3..5 -> 2
                y == 6 && x == 9 -> 3
                else -> 0
            }
        }
    }

    fun saveTilemap(tiles: List<Int>) {
        require(tiles.size == 12 * 8 && tiles.all { it in 0..3 }) {
            "Tilemap must contain exactly 96 tile IDs in the range 0..3."
        }
        prefs.edit().putString(KEY_TILEMAP, tiles.joinToString(",")).apply()
    }
}
