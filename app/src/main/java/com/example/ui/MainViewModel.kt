package com.example.ui

import android.app.Application
import android.content.Context
import android.os.Build
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.util.Log
import androidx.annotation.RequiresApi
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import ai.mungil.engine.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class LmStudioUiState(
    val endpointUrl: String = "http://127.0.0.1:1234",
    val modelId: String = "qwen2.5-7b-instruct",
    val allowPrivateNetwork: Boolean = true,
    val probing: Boolean = false,
    val generating: Boolean = false,
    val reachable: Boolean = false,
    val discoveredModels: List<String> = emptyList(),
    val catalogModels: List<LmStudioModel> = emptyList(),
    val modelManagementBusy: Boolean = false,
    val downloadStatus: LmStudioDownloadStatus? = null,
    val statusMessage: String = "Offline Tier 0 ready. Optionally connect a local AI provider for model review.",
    val lastHybridResult: HybridGamePlanResult? = null
)

data class LocalGgufUiState(
    val models: List<LocalModelRecord> = emptyList(),
    val selectedModelId: String = "",
    val modelIdInput: String = "local-model",
    val licenseInput: String = "",
    val sourceUrlInput: String = "",
    val busy: Boolean = false,
    val loaded: Boolean = false,
    val loadedModelId: String? = null,
    val benchmark: LocalLlmBenchmark? = null,
    val downloadBytes: Long = 0L,
    val downloadTotalBytes: Long = 0L,
    val response: String? = null,
    val lastHybridResult: HybridGamePlanResult? = null,
    val approvedLearningCount: Int = 0,
    val approvedLearningSaving: Boolean = false,
    val statusMessage: String = "Belum ada model GGUF yang dimuat."
)

data class AppUiState(
    val shellState: GameShellState = GameShellState.LANDING,
    val studioTab: StudioTab = StudioTab.PLAY,
    val gameName: String = "Bowo: Penjaga Cahaya",
    val activeLevel: Int = 1,
    val requestedTier: DeviceTierId = DeviceTierId.AUTO,
    val powerSaveAuto: Boolean = true,
    val deviceProfile: DeviceProfile = DeviceProfiler.createDeviceProfile(DeviceTierId.AUTO, true),
    val styleId: ArtStyleId = ArtStyleId.PIXEL,
    val customPalettes: Map<ArtStyleId, List<String>> = emptyMap(),
    val styleOverrides: StyleOverrides = ArtStyles.DEFAULT_STYLE_OVERRIDES,
    val renderMode: RenderMode = RenderMode.MODE_2_5D,
    val physicsMode: PhysicsMode = PhysicsMode.ARCADE,
    val weather: WeatherKind = WeatherKind.CERAH,
    val practiceMode: Boolean = false,
    val physicsDebug: Boolean = false,
    val activeGenreId: String = "platformer",
    val aiMode: AiPlayMode = AiPlayMode.OFF,
    val perspectiveConnector: PerspectiveConnectorId = PerspectiveConnectorId.PARALLAX_2_5D,
    val cameraPreset: Camera3DPresetId = Camera3DPresetId.FOLLOW_3_4,
    val hybridMode: HybridRender5Mode = HybridRender5Mode.HYBRID_2_5D_BILLBOARD,
    val activeMungilModuleId: String = "mungil_fdlite_batch",
    val visualQuality: VisualQualityPresetId = VisualQualityPresetId.MOBILE_ECO,
    val sceneEntities: List<SceneEntityNode> = SceneHierarchy.createDefaultSceneEntities(1),
    val speedMul: Float = 1f,
    val gravityMul: Float = 1f,
    val touchConfig: TouchControlConfig = TouchControlConfig(),
    val darkTheme: Boolean = true,
    val lang: LanguageCode = LanguageCode.ID,
    val fontSizePx: Int = 14,
    val highContrast: Boolean = false,
    val reduceShake: Boolean = false,
    val muted: Boolean = false,
    val isOnline: Boolean = true,
    val auth: AuthProfile = AuthProfile(),
    val analyticsEnabled: Boolean = true,
    val analytics: AnalyticsSummary = AnalyticsSummary(),
    val customCharacter: GeneratedCharacterSpec? = null,
    val eventRules: List<EventRuleSpec> = emptyList(),
    val myWizardGames: List<WizardGameSpec> = emptyList(),
    val activeArenaSpec: WizardGameSpec? = null,
    val forcedArenaMode: ArenaMode? = null,
    val saveSummaries: List<SaveSlotSummary> = emptyList(),
    val latestSave: SaveSlotSummary? = null,
    val hud: HudSnapshot = HudSnapshot(),
    val statusBanner: String? = null,
    val mcpLogs: List<String> = listOf("[MCP] ${AiMcpAgent.mcpStatusSummary()}"),
    val lmStudio: LmStudioUiState = LmStudioUiState(),
    val localGguf: LocalGgufUiState = LocalGgufUiState(),
    val hasSandboxSave: Boolean = false,
    val sandboxSeed: Int = 4207,
    val projectLibrary: List<StorageRepository.ProjectLibraryEntry> = emptyList()
)

class MainViewModel(application: Application) : AndroidViewModel(application) {
    val storage = StorageRepository(application)
    val assetManager = AssetManager(2_097_152)
    private val savedLocalAiPatterns = storage.loadApprovedLocalAiPatterns()
    // Reuse one bounded index seeded only by curated and explicitly user-approved metadata.
    @Volatile private var localAiCore = LocalAiCore(
        approvedLearning = savedLocalAiPatterns.map(storage::toKnowledgeRecord)
    )

    private val settingsUpdateLock = Any()
    private val _state = MutableStateFlow(
        AppUiState(localGguf = LocalGgufUiState(approvedLearningCount = savedLocalAiPatterns.size))
    )
    val state: StateFlow<AppUiState> = _state.asStateFlow()
    private var lmStudioJob: Job? = null
    private var modelManagementJob: Job? = null
    private val localModelStore by lazy { AndroidLocalModelStore(application) }
    private var localLlmCoordinator: LocalLlmCoordinator? = null

    var activeWorld: GameWorld = GameSimulation.createLevelWorld(1)
        private set

    var activeSandbox: SandboxWorldState = SandboxSimulation.createWorld(4207, SandboxQualityPreset.MEDIUM, startPlaying = false)
        private set

    init {
        SoundEngine.initTts(application)
        val tierProfile = DeviceProfiler.createDeviceProfile(DeviceTierId.AUTO, true, application)
        val touch = storage.loadTouchConfig()
        val auth = storage.loadAuthProfile()
        val analytics = storage.loadAnalytics()
        val rules = storage.loadEventRules()
        val wizGames = storage.loadWizardGames()
        val summaries = storage.listSaveSummaries()
        val latest = storage.getLatestSaveSlot()
        val online = checkOnline(application)
        val hasSandbox = storage.hasSavedSandboxWorld()
        val projects = storage.loadProjectEntries()

        _state.update {
            it.copy(
                deviceProfile = tierProfile,
                touchConfig = touch,
                auth = auth,
                analytics = analytics,
                eventRules = rules,
                myWizardGames = wizGames,
                saveSummaries = summaries,
                latestSave = latest,
                isOnline = online,
                hasSandboxSave = hasSandbox,
                projectLibrary = projects,
                hud = GameSimulation.toHudSnapshot(activeWorld, tierProfile.targetFps, tierProfile.dynamicScale, it.aiMode)
            )
        }
    }

    private fun checkOnline(app: Application): Boolean {
        return try {
            val cm = app.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
                ?: return false
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                hasInternetCapability(cm)
            } else {
                @Suppress("DEPRECATION")
                cm.activeNetworkInfo?.isConnected == true
            }
        } catch (_: Exception) {
            false
        }
    }

    @RequiresApi(Build.VERSION_CODES.M)
    private fun hasInternetCapability(cm: ConnectivityManager): Boolean {
        val network = cm.activeNetwork ?: return false
        val capabilities = cm.getNetworkCapabilities(network) ?: return false
        return capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    fun showBanner(msg: String) {
        _state.update { it.copy(statusBanner = msg) }
    }

    fun clearBanner() {
        _state.update { it.copy(statusBanner = null) }
    }

    fun openStudioTab(tab: StudioTab) {
        SoundEngine.stopTracker()
        _state.update { it.copy(shellState = GameShellState.STUDIO, studioTab = tab) }
    }

    fun backToLanding() {
        SoundEngine.stopTracker()
        _state.update { it.copy(shellState = GameShellState.LANDING) }
    }

    fun openTitleStage() {
        SoundEngine.stopTracker()
        _state.update { it.copy(shellState = GameShellState.TITLE) }
    }

    fun startSandbox(seedInput: String? = null, loadSaved: Boolean = false) {
        SoundEngine.stopTracker()
        val loaded = if (loadSaved) storage.loadSandboxWorldSlot() else null
        if (loaded != null) {
            activeSandbox = loaded
            _state.update {
                it.copy(
                    shellState = GameShellState.SANDBOX,
                    sandboxSeed = loaded.seed,
                    hasSandboxSave = true
                )
            }
            showBanner("Loaded Island Sandbox (Seed ${loaded.seed})")
            return
        }
        val normalizedSeed = if (!seedInput.isNullOrBlank()) {
            SandboxWorldGen.normalizeSeed(seedInput)
        } else {
            _state.value.sandboxSeed
        }
        val quality = when (_state.value.deviceProfile.activeTier) {
            DeviceTierId.ECO -> SandboxQualityPreset.LOW
            DeviceTierId.MID -> SandboxQualityPreset.MEDIUM
            else -> SandboxQualityPreset.HIGH
        }
        activeSandbox = SandboxSimulation.createWorld(
            seed = normalizedSeed,
            quality = quality,
            startPlaying = true
        )
        _state.update {
            it.copy(
                shellState = GameShellState.SANDBOX,
                sandboxSeed = normalizedSeed,
                hasSandboxSave = storage.hasSavedSandboxWorld()
            )
        }
    }

    fun saveSandboxWorld(): Pair<Boolean, Int> {
        val res = storage.saveSandboxWorld(activeSandbox)
        _state.update { it.copy(hasSandboxSave = true) }
        showBanner("Saved Island Sandbox (Seed ${activeSandbox.seed}, ${res.second} B)")
        return res
    }

    fun deleteSandboxSave() {
        storage.deleteSandboxWorld()
        _state.update { it.copy(hasSandboxSave = false) }
        showBanner("Deleted saved Island Sandbox world.")
    }

    fun createLibraryProject(title: String) {
        val cur = _state.value
        val entry = storage.createProjectEntry(
            title = title,
            genreId = cur.activeGenreId,
            renderMode = cur.renderMode,
            styleId = cur.styleId,
            activeLevel = cur.activeLevel
        )
        val updated = (listOf(entry) + cur.projectLibrary).distinctBy { it.id }.take(32)
        storage.saveProjectEntries(updated)
        _state.update { it.copy(projectLibrary = updated, gameName = entry.title) }
        showBanner("Created project '${entry.title}'")
    }

    fun openLibraryProject(entry: StorageRepository.ProjectLibraryEntry) {
        val resolvedRender = RenderMode.entries.find { it.label == entry.renderMode } ?: RenderMode.MODE_2_5D
        val resolvedStyle = ArtStyleId.fromId(entry.styleId)
        _state.update {
            it.copy(
                gameName = entry.title,
                activeGenreId = entry.genreId,
                activeLevel = entry.activeLevel.coerceIn(1, 3),
                renderMode = resolvedRender,
                styleId = resolvedStyle,
                studioTab = StudioTab.PLAY
            )
        }
        showBanner("Opened project '${entry.title}'")
    }

    fun deleteLibraryProject(projectId: String) {
        val filtered = _state.value.projectLibrary.filterNot { it.id == projectId }
        val next = if (filtered.isEmpty()) storage.loadProjectEntries() else filtered
        storage.saveProjectEntries(next)
        _state.update { it.copy(projectLibrary = next) }
        showBanner("Removed project from library.")
    }

    fun startOrRestartLevel(
        level: Int = _state.value.activeLevel,
        genre: GenreTemplate? = null,
        aiOverride: AiPlayMode? = null
    ) {
        RuntimeDiagnostics.measure(RuntimeOperation.LEVEL_START) {
        val lvl = level.coerceIn(1, 3)
        val cur = _state.value
        val nextGenreId = genre?.id ?: cur.activeGenreId
        val nextAi = aiOverride ?: cur.aiMode
        val nextRender = genre?.renderMode ?: cur.renderMode
        val nextPhysics = genre?.physicsMode ?: cur.physicsMode
        val nextStyle = genre?.styleId ?: cur.styleId
        val nextWeather = genre?.weather ?: cur.weather
        val nextGrav = genre?.gravityMul ?: cur.gravityMul
        val nextSpd = genre?.speedMul ?: cur.speedMul

        assetManager.loadLevelBundle(lvl)
        activeWorld = GameSimulation.createLevelWorld(lvl, cur.customCharacter, nextGenreId)
        val nextAnalytics = if (cur.analyticsEnabled) {
            cur.analytics.copy(sessions = cur.analytics.sessions + 1).also { storage.saveAnalytics(it) }
        } else cur.analytics

        _state.update {
            it.copy(
                shellState = GameShellState.PLAYING,
                activeLevel = lvl,
                activeGenreId = nextGenreId,
                aiMode = nextAi,
                renderMode = nextRender,
                physicsMode = nextPhysics,
                styleId = nextStyle,
                weather = nextWeather,
                gravityMul = nextGrav,
                speedMul = nextSpd,
                sceneEntities = SceneHierarchy.createDefaultSceneEntities(lvl),
                analytics = nextAnalytics,
                hud = GameSimulation.toHudSnapshot(activeWorld, it.deviceProfile.targetFps, it.deviceProfile.dynamicScale, nextAi)
            )
        }
        RuntimeDiagnostics.recordEvent(RuntimeEventCode.GAMEPLAY_LEVEL_STARTED, value = lvl.toLong())
        SoundEngine.startTracker(lvl)
    
        }
    }

    fun launchBlueprint(bp: GeneratedGameBlueprintSpec) {
        RuntimeDiagnostics.measure(RuntimeOperation.BLUEPRINT_LAUNCH) {
        assetManager.loadLevelBundle(1)
        activeWorld = GameSimulation.createLevelWorld(1, _state.value.customCharacter, bp.genreId)
        val mergedRules = ProjectDataBounds.normalizeEventRules(bp.rules + _state.value.eventRules)
        storage.saveEventRules(mergedRules)
        _state.update {
            it.copy(
                shellState = GameShellState.PLAYING,
                gameName = bp.title,
                activeLevel = 1,
                activeGenreId = bp.genreId,
                perspectiveConnector = bp.perspective,
                cameraPreset = bp.cameraPreset,
                hybridMode = bp.hybridMode,
                physicsMode = bp.physicsMode,
                renderMode = bp.renderMode,
                styleId = bp.styleId,
                weather = bp.weather,
                aiMode = bp.aiMode,
                eventRules = mergedRules,
                hud = GameSimulation.toHudSnapshot(activeWorld, it.deviceProfile.targetFps, it.deviceProfile.dynamicScale, bp.aiMode)
            )
        }
        RuntimeDiagnostics.recordEvent(RuntimeEventCode.GAMEPLAY_BLUEPRINT_STARTED, value = 1L)
        SoundEngine.startTracker(1)
    
        }
    }

    fun pauseGame() {
        if (_state.value.shellState == GameShellState.PLAYING) {
            RuntimeDiagnostics.recordEvent(RuntimeEventCode.GAMEPLAY_PAUSED, value = _state.value.activeLevel.toLong())
            SoundEngine.stopTracker()
            _state.update { it.copy(shellState = GameShellState.PAUSED) }
        }
    }

    fun resumeGame() {
        if (_state.value.shellState == GameShellState.PAUSED) {
            RuntimeDiagnostics.recordEvent(RuntimeEventCode.GAMEPLAY_RESUMED, value = _state.value.activeLevel.toLong())
            _state.update { it.copy(shellState = GameShellState.PLAYING) }
            SoundEngine.startTracker(_state.value.activeLevel)
        }
    }

    fun syncWorldEventsAndHud(events: List<SimEvent>, fps: Int) {
        for (ev in events) {
            SoundEngine.playSfx(ev.type, ev.panX)
        }
        val cur = _state.value
        val hud = GameSimulation.toHudSnapshot(activeWorld, fps, cur.deviceProfile.dynamicScale, cur.aiMode)

        if (activeWorld.status == "level_clear") {
            RuntimeDiagnostics.recordEvent(RuntimeEventCode.GAMEPLAY_LEVEL_CLEARED, value = activeWorld.level.toLong())
            val nextLvl = (activeWorld.level + 1).coerceAtMost(3)
            saveProgress("auto")
            startOrRestartLevel(nextLvl)
            return
        } else if (activeWorld.status == "victory") {
            SoundEngine.stopTracker()
            saveProgress("auto")
            _state.update { it.copy(shellState = GameShellState.VICTORY, hud = hud) }
            return
        } else if (activeWorld.status == "gameover") {
            SoundEngine.stopTracker()
            val nextAn = if (cur.analyticsEnabled) cur.analytics.copy(deaths = cur.analytics.deaths + 1).also { storage.saveAnalytics(it) } else cur.analytics
            _state.update { it.copy(shellState = GameShellState.GAMEOVER, analytics = nextAn, hud = hud) }
            return
        }

        _state.update { it.copy(hud = hud) }
    }

    fun triggerPotion() {
        if (GameSimulation.usePotion(activeWorld)) {
            SoundEngine.playSfx("potion")
            syncWorldEventsAndHud(emptyList(), _state.value.hud.fps)
        }
    }

    fun chooseVnOption(index: Int) {
        if (GameSimulation.selectVisualNovelChoice(activeWorld, index)) {
            SoundEngine.playSfx("shard")
            syncWorldEventsAndHud(emptyList(), _state.value.hud.fps)
        }
    }

    fun autoSaveIfPlaying(): Boolean {
        val shell = _state.value.shellState
        if (shell == GameShellState.SANDBOX) {
            return storage.saveSandboxWorld(activeSandbox).first
        }
        if (shell != GameShellState.PLAYING && shell != GameShellState.PAUSED) return false
        return saveProgress("auto").first
    }

    fun saveProgress(slotId: String): Pair<Boolean, Int> {
        return RuntimeDiagnostics.measure(RuntimeOperation.SAVE_SLOT, { it.first }) {
        val cur = _state.value
        val ws = GameSimulation.extractWorldSaveProgress(activeWorld)
        val payload = storage.buildSavePayload(
            slotId = slotId,
            gameTitle = cur.gameName,
            level = activeWorld.level,
            hp = activeWorld.player.hp,
            energy = activeWorld.player.energy.toInt(),
            coins = activeWorld.coinsTotal,
            shards = activeWorld.shardsTotal,
            score = activeWorld.score,
            kills = activeWorld.kills,
            potions = activeWorld.potions,
            styleId = cur.styleId,
            worldState = ws
        )
        val res = storage.saveSlotLocal(slotId, payload)
        _state.update {
            it.copy(
                saveSummaries = storage.listSaveSummaries(),
                latestSave = storage.getLatestSaveSlot()
            )
        }
        res
    
        }
    }

    fun loadProgress(slotId: String, launchImmediately: Boolean): Boolean {
        return RuntimeDiagnostics.measure(RuntimeOperation.LOAD_SLOT, { it }) {
        val parsed = storage.loadSlotLocal(slotId) ?: return@measure false
        val d = parsed.data
        assetManager.loadLevelBundle(d.level)
        activeWorld = GameSimulation.restoreWorldFromSave(d, _state.value.customCharacter)
        _state.update {
            it.copy(
                activeLevel = d.level,
                activeGenreId = activeWorld.genreId,
                styleId = ArtStyleId.fromId(d.styleId),
                shellState = if (launchImmediately) GameShellState.PLAYING else it.shellState,
                hud = GameSimulation.toHudSnapshot(activeWorld, it.deviceProfile.targetFps, it.deviceProfile.dynamicScale, it.aiMode)
            )
        }
        if (launchImmediately) SoundEngine.startTracker(d.level)
        true
    
        }
    }

    fun importSaveJson(rawJson: String): String {
        return RuntimeDiagnostics.measure(
            RuntimeOperation.IMPORT_SAVE,
            { result -> result.startsWith("Imported to Slot") }
        ) {
            try {
                val parsed = storage.parseAndMigrateSave(rawJson, "1")
                if (!parsed.checksumValid) {
                    "Import rejected: checksum mismatch. Existing saves were not changed."
                } else {
                    storage.saveSlotLocal("1", parsed.data)
                    _state.update {
                        it.copy(
                            saveSummaries = storage.listSaveSummaries(),
                            latestSave = storage.getLatestSaveSlot()
                        )
                    }
                    "Imported to Slot 1 (Migrated=${parsed.migrated}, Checksum=${parsed.checksumValid})"
                }
            } catch (error: Exception) {
                "Import failed: ${error.message}"
            }
        }
    }

    fun deleteSaveSlot(slotId: String) {
        storage.deleteSlotLocal(slotId)
        _state.update {
            it.copy(
                saveSummaries = storage.listSaveSummaries(),
                latestSave = storage.getLatestSaveSlot()
            )
        }
    }

    fun addBonusCoinsPotions(coins: Int, potions: Int) {
        activeWorld.coinsTotal += coins
        activeWorld.potions += potions
        _state.update {
            it.copy(hud = GameSimulation.toHudSnapshot(activeWorld, it.hud.fps, it.deviceProfile.dynamicScale, it.aiMode))
        }
    }

    fun setDeviceTier(tier: DeviceTierId, powerSave: Boolean = _state.value.powerSaveAuto) {
        val next = DeviceProfiler.createDeviceProfile(tier, powerSave, getApplication())
        _state.update { it.copy(requestedTier = tier, powerSaveAuto = powerSave, deviceProfile = next) }
    }

    /** The transform must be side-effect-free because compare-and-set may retry it. */
    fun updateSettings(transform: (AppUiState) -> AppUiState) = synchronized(settingsUpdateLock) {
        while (true) {
            val current = _state.value
            val requested = transform(current)
            val next = requested.copy(
                eventRules = ProjectDataBounds.normalizeEventRules(requested.eventRules),
                myWizardGames = ProjectDataBounds.normalizeWizardGames(requested.myWizardGames)
            )
            if (!_state.compareAndSet(current, next)) continue

            // Serialize commit and persistence so concurrent settings calls cannot write stale state last.
            if (next.touchConfig != current.touchConfig) storage.saveTouchConfig(next.touchConfig)
            if (next.auth != current.auth) storage.saveAuthProfile(next.auth)
            if (next.eventRules != current.eventRules) storage.saveEventRules(next.eventRules)
            if (next.myWizardGames != current.myWizardGames) storage.saveWizardGames(next.myWizardGames)
            if (next.muted != current.muted) SoundEngine.setMuted(next.muted)
            return@synchronized
        }
    }

    fun executeLocalMcpTool(toolId: String) {
        val logLine = when (toolId) {
            "list_tools" -> "[MCP] ${AiMcpAgent.mcpStatusSummary()}"
            "explain_engine" -> {
                val matrix = MungilServerHub.snapshotCapabilities(_state.value.sceneEntities)
                val (reply, _) = AiMcpAgent.askQolbuAgent("gc")
                "[MCP] Engine Stack (${matrix.servers.size} servers, S3D1 ${matrix.s3d1VerifiedBytes}B): $reply"
            }
            "guide_player" -> {
                val curLvl = _state.value.activeLevel
                val (guide, _, _) = AiMcpAgent.routePromptWithTrace("pandu", curLvl, {}, {}, {})
                "[MCP] Chapter $curLvl Guide: $guide"
            }
            "create_game" -> {
                val count = _state.value.myWizardGames.size + 1
                val spec = AiMcpAgent.buildWizardGameSpec(
                    name = "Qolbu Arena #$count",
                    genre = "Arena",
                    sprite = "Bowo Guardian",
                    characterName = "Bowo",
                    preset = "NORMAL",
                    map = "Arena Qolbu",
                    enemies = 3,
                    items = 3,
                    aiMode = "Bareng",
                    difficulty = "Normal",
                    durationSec = 90,
                    existingIds = _state.value.myWizardGames.map { it.id }
                )
                updateSettings { current ->
                    current.copy(myWizardGames = ProjectDataBounds.normalizeWizardGames(current.myWizardGames + spec))
                }
                "[MCP] Created wizard game '${spec.name}' (${spec.genre}) & saved to library."
            }
            "validate_game" -> {
                val report = MungilServerHub.SecurityServer.runAudit(_state.value.hud.drawCalls, _state.value.hud.heapMb)
                "[MCP] Qolbu 8-Stage Audit: passed=${report.allPassed} (${report.fuzzBlockedCount}/${report.fuzzEventsTested} fuzz blocked)"
            }
            "spawn_entity" -> {
                var inserted = false
                var atCapacity = false
                var invalidScene = false
                // Bound CAS retries so concurrent editor changes cannot spin on the UI thread.
                repeat(8) {
                    if (inserted || atCapacity || invalidScene) return@repeat
                    val current = _state.value
                    if (current.sceneEntities.size >= SceneHierarchy.MAX_SCENE_ENTITIES) {
                        atCapacity = true
                        return@repeat
                    }
                    val added = SceneEntityNode(
                        SceneHierarchy.createUniqueId("ent_mcp", current.sceneEntities),
                        "MCP Slime",
                        "enemy",
                        x = 200f,
                        y = 120f
                    )
                    val nextEntities = SceneHierarchy.appendEntity(current.sceneEntities, added)
                    if (nextEntities == null) {
                        invalidScene = true
                        return@repeat
                    }
                    inserted = _state.compareAndSet(current, current.copy(sceneEntities = nextEntities))
                }
                when {
                    inserted -> "[MCP] Spawned MCP Slime into Scene Hierarchy."
                    atCapacity -> "[MCP] Scene entity limit reached (${SceneHierarchy.MAX_SCENE_ENTITIES}); no entity was added."
                    invalidScene -> "[MCP] Scene entity validation failed; no entity was added."
                    else -> "[MCP] Scene changed concurrently; retry the command."
                }
            }
            "set_physics_preset" -> {
                val current = _state.value.sceneEntities
                val target = current.firstOrNull { it.kind != "container" }
                if (target == null) {
                    "[MCP] No eligible entity found in Scene Hierarchy."
                } else {
                    val nextPreset = if (target.physics.presetId == PhysicsPresetId.SLIPPERY) PhysicsPresetId.BOUNCY else PhysicsPresetId.SLIPPERY
                    val updated = SceneHierarchy.applyPhysicsPreset(current, target.id, nextPreset)
                    updateSettings { it.copy(sceneEntities = updated) }
                    "[MCP] Applied ${nextPreset.label} physics preset to '${target.name}'."
                }
            }
            "group_entities" -> {
                val current = _state.value.sceneEntities
                val eligible = current.filter { it.kind != "container" && it.parentId == null }.take(2).map { it.id }
                if (eligible.size < 2) {
                    "[MCP] Need at least 2 ungrouped entities to create 'Squad Alpha'."
                } else {
                    val (updated, containerId) = SceneHierarchy.groupEntitiesIntoContainer(current, eligible, "Squad Alpha")
                    if (containerId != null) {
                        updateSettings { it.copy(sceneEntities = updated) }
                        "[MCP] Grouped ${eligible.size} entities into Container 'Squad Alpha' ($containerId)."
                    } else {
                        "[MCP] Could not group entities (capacity or hierarchy guard)."
                    }
                }
            }
            "edit_collision_shape" -> {
                val current = _state.value.sceneEntities
                val target = current.firstOrNull { it.kind != "container" }
                if (target == null) {
                    "[MCP] No entity available to update collider shape."
                } else {
                    val updated = SceneHierarchy.updateEntityCollider(
                        current,
                        target.id,
                        kind = ColliderShapeKind.CIRCLE,
                        radius = 24f
                    )
                    updateSettings { it.copy(sceneEntities = updated) }
                    "[MCP] Updated '${target.name}' collider to CIRCLE (r=24)."
                }
            }
            "generate_asset" -> {
                val seed = (_state.value.sceneEntities.size * 131 + _state.value.activeLevel * 17)
                val hero = Generators.generateCharacter(seed, "3D-Stack", "Knight", prompt = "Mungil Knight")
                val bytes = (hero.spriteGrid.sumOf { it.length } * 16).coerceAtLeast(1024)
                assetManager.registerGeneratedAsset(hero.id, hero.name, "knight", bytes)
                updateSettings { it.copy(customCharacter = hero) }
                "[MCP] Generated '${hero.name}' (HP +${hero.hpBonus}, ${hero.weapon}) & registered in AssetManager."
            }
            "generate_level" -> {
                val biome = when (_state.value.activeLevel) {
                    2 -> "storm"
                    3 -> "obsidian"
                    else -> "dawn"
                }
                val terrain = Generators.generateTerrainSpec(4200 + _state.value.activeLevel, "2.5D", biome)
                "[MCP] Generated terrain '${terrain.name}' (${terrain.heights.size} elevation points, ${terrain.platforms.size} platforms)."
            }
            "generate_dialog" -> {
                val lvl = _state.value.activeLevel
                val line = when (lvl) {
                    1 -> "Pegang Lentera Fajar, Bowo! Kumpulkan shard di sepanjang jembatan."
                    2 -> "Gunakan Dash Parry untuk memantulkan energi Wisp di Jembatan Badai!"
                    else -> "Menara Kala bergetar! Baca telegraph Boss Kala sebelum menyerang!"
                }
                val dub = Generators.generateDubbingSubtitleSpec(lvl * 71, "Kael", line, _state.value.lang.code)
                SoundEngine.speakDialog(dub.line, _state.value.lang.code)
                "[MCP] Chapter $lvl Dialog (${dub.speaker}): \"${dub.line}\""
            }
            "play_ai" -> {
                _state.update { it.copy(studioTab = StudioTab.ARENA, forcedArenaMode = ArenaMode.SOLO) }
                "[MCP] Launched Qolbu Arena in Solo AI mode."
            }
            "co_play_ai" -> {
                _state.update { it.copy(studioTab = StudioTab.ARENA, forcedArenaMode = ArenaMode.COPLAY) }
                "[MCP] Launched Qolbu Arena in Co-Play mode."
            }
            "vs_ai" -> {
                _state.update { it.copy(studioTab = StudioTab.ARENA, forcedArenaMode = ArenaMode.VS) }
                "[MCP] Launched Qolbu Arena in VS Boss Kala mode."
            }
            "export_game" -> {
                _state.update { it.copy(studioTab = StudioTab.EXPORT) }
                "[MCP] Switched to Export & APK Build Pack tab."
            }
            else -> "[MCP] Unknown MCP tool '$toolId'."
        }
        _state.update { it.copy(mcpLogs = (listOf(logLine) + it.mcpLogs).take(14)) }
    }

    fun playWizardGame(spec: WizardGameSpec) {
        val forced = when (spec.aiMode) {
            "Sendiri" -> ArenaMode.SOLO
            "Lawan" -> ArenaMode.VS
            else -> ArenaMode.COPLAY
        }
        _state.update {
            it.copy(
                shellState = GameShellState.STUDIO,
                studioTab = StudioTab.ARENA,
                activeArenaSpec = spec,
                forcedArenaMode = forced
            )
        }
    }

    fun updateLmStudioDraft(
        endpointUrl: String? = null,
        modelId: String? = null,
        allowPrivateNetwork: Boolean? = null
    ) {
        if (endpointUrl != null && endpointUrl.trim() != _state.value.lmStudio.endpointUrl) {
            modelManagementJob?.cancel()
        }
        _state.update { current ->
            val nextEndpoint = endpointUrl?.trim()?.take(512) ?: current.lmStudio.endpointUrl
            val endpointChanged = nextEndpoint != current.lmStudio.endpointUrl
            current.copy(
                lmStudio = current.lmStudio.copy(
                    endpointUrl = nextEndpoint,
                    modelId = modelId?.take(256) ?: current.lmStudio.modelId,
                    allowPrivateNetwork = allowPrivateNetwork ?: current.lmStudio.allowPrivateNetwork,
                    reachable = if (endpointChanged) false else current.lmStudio.reachable,
                    discoveredModels = if (endpointChanged) emptyList() else current.lmStudio.discoveredModels,
                    catalogModels = if (endpointChanged) emptyList() else current.lmStudio.catalogModels,
                    downloadStatus = if (endpointChanged) null else current.lmStudio.downloadStatus,
                    modelManagementBusy = if (endpointChanged) false else current.lmStudio.modelManagementBusy
                )
            )
        }
    }

    fun probeLmStudio(
        endpointUrl: String,
        modelId: String,
        allowPrivateNetwork: Boolean,
        ephemeralToken: String? = null
    ) {
        lmStudioJob?.cancel()
        val targetEndpoint = endpointUrl.trim()
        val targetModel = modelId.trim().ifBlank { "qwen2.5-7b-instruct" }
        _state.update {
            it.copy(
                lmStudio = it.lmStudio.copy(
                    endpointUrl = targetEndpoint,
                    modelId = targetModel,
                    allowPrivateNetwork = allowPrivateNetwork,
                    probing = true,
                    statusMessage = "Probing local AI provider on background I/O thread..."
                )
            )
        }
        lmStudioJob = viewModelScope.launch {
            try {
                val result = withContext(Dispatchers.IO) {
                    val config = LmStudioConfig(
                        baseUrl = targetEndpoint,
                        model = targetModel,
                        apiToken = ephemeralToken?.trim()?.takeIf { it.isNotEmpty() },
                        allowInsecurePrivateNetwork = allowPrivateNetwork
                    )
                    LmStudioProvider(config).probe()
                }
                _state.update { current ->
                    val resolvedModel = if (result.models.isNotEmpty() && current.lmStudio.modelId !in result.models) {
                        result.models.first()
                    } else current.lmStudio.modelId
                    current.copy(
                        lmStudio = current.lmStudio.copy(
                            probing = false,
                            reachable = result.reachable,
                            modelId = resolvedModel,
                            discoveredModels = result.models,
                            statusMessage = if (result.reachable) {
                                "Local AI READY (${result.models.size} model(s) discovered)."
                            } else {
                                "Local AI offline (${result.error ?: "unreachable"}). Offline Tier 0 remains active."
                            }
                        )
                    )
                }
            } catch (cancelled: CancellationException) {
                _state.update { it.copy(lmStudio = it.lmStudio.copy(probing = false)) }
                throw cancelled
            } catch (err: Exception) {
                _state.update {
                    it.copy(
                        lmStudio = it.lmStudio.copy(
                            probing = false,
                            reachable = false,
                            discoveredModels = emptyList(),
                            statusMessage = "Local AI config/probe error: ${err.message?.take(120) ?: "invalid configuration"}"
                        )
                    )
                }
            }
        }
    }

    private fun createLmStudioProvider(endpointUrl: String, modelId: String, allowPrivateNetwork: Boolean, ephemeralToken: String?): LmStudioProvider =
        LmStudioProvider(
            LmStudioConfig(
                baseUrl = endpointUrl.trim(),
                model = modelId.trim().ifBlank { "qwen2.5-7b-instruct" },
                apiToken = ephemeralToken?.trim()?.takeIf { it.isNotEmpty() },
                allowInsecurePrivateNetwork = allowPrivateNetwork
            )
        )

    /** Refreshes native LM Studio catalog metadata; Ollama uses the compatible model probe instead. */
    fun refreshLmStudioCatalog(endpointUrl: String, modelId: String, allowPrivateNetwork: Boolean, ephemeralToken: String? = null) {
        modelManagementJob?.cancel()
        _state.update { it.copy(lmStudio = it.lmStudio.copy(modelManagementBusy = true, statusMessage = "Refreshing LM Studio model catalog...")) }
        modelManagementJob = viewModelScope.launch {
            try {
                val models = withContext(Dispatchers.IO) {
                    createLmStudioProvider(endpointUrl, modelId, allowPrivateNetwork, ephemeralToken).listAvailableModels()
                }
                _state.update { current ->
                    val selected = current.lmStudio.modelId.takeIf { id -> models.any { it.key == id } } ?: models.firstOrNull()?.key ?: current.lmStudio.modelId
                    current.copy(lmStudio = current.lmStudio.copy(
                        modelManagementBusy = false, reachable = true, catalogModels = models,
                        discoveredModels = models.map { it.key }, modelId = selected,
                        statusMessage = "LM Studio catalog refreshed: ${models.size} installed model(s)."
                    ))
                }
            } catch (cancelled: CancellationException) {
                _state.update { it.copy(lmStudio = it.lmStudio.copy(modelManagementBusy = false)) }
                throw cancelled
            } catch (error: Exception) {
                _state.update { it.copy(lmStudio = it.lmStudio.copy(modelManagementBusy = false, statusMessage = "Model catalog error: ${error.message?.take(120) ?: "request failed"}")) }
            }
        }
    }

    fun loadLmStudioModel(modelId: String, endpointUrl: String, allowPrivateNetwork: Boolean, ephemeralToken: String? = null) {
        modelManagementJob?.cancel()
        _state.update { it.copy(lmStudio = it.lmStudio.copy(modelManagementBusy = true, statusMessage = "Loading model ${modelId.take(80)}...")) }
        modelManagementJob = viewModelScope.launch {
            try {
                val loaded = withContext(Dispatchers.IO) {
                    createLmStudioProvider(endpointUrl, modelId, allowPrivateNetwork, ephemeralToken).loadModel(modelId)
                }
                _state.update { it.copy(lmStudio = it.lmStudio.copy(modelManagementBusy = false, modelId = modelId, statusMessage = "Model loaded: ${loaded.instanceId.take(80)}")) }
                modelManagementJob = null
                refreshLmStudioCatalog(endpointUrl, modelId, allowPrivateNetwork, ephemeralToken)
            } catch (cancelled: CancellationException) {
                _state.update { it.copy(lmStudio = it.lmStudio.copy(modelManagementBusy = false)) }
                throw cancelled
            } catch (error: Exception) {
                _state.update { it.copy(lmStudio = it.lmStudio.copy(modelManagementBusy = false, statusMessage = "Model load failed: ${error.message?.take(120) ?: "request failed"}")) }
            }
        }
    }

    fun unloadLmStudioModel(instanceId: String, endpointUrl: String, modelId: String, allowPrivateNetwork: Boolean, ephemeralToken: String? = null) {
        modelManagementJob?.cancel()
        _state.update { it.copy(lmStudio = it.lmStudio.copy(modelManagementBusy = true, statusMessage = "Unloading model instance...")) }
        modelManagementJob = viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) { createLmStudioProvider(endpointUrl, modelId, allowPrivateNetwork, ephemeralToken).unloadModel(instanceId) }
                _state.update { it.copy(lmStudio = it.lmStudio.copy(modelManagementBusy = false, statusMessage = "Model instance unloaded.")) }
                modelManagementJob = null
                refreshLmStudioCatalog(endpointUrl, modelId, allowPrivateNetwork, ephemeralToken)
            } catch (cancelled: CancellationException) {
                _state.update { it.copy(lmStudio = it.lmStudio.copy(modelManagementBusy = false)) }
                throw cancelled
            } catch (error: Exception) {
                _state.update { it.copy(lmStudio = it.lmStudio.copy(modelManagementBusy = false, statusMessage = "Model unload failed: ${error.message?.take(120) ?: "request failed"}")) }
            }
        }
    }

    fun downloadLmStudioModel(modelId: String, quantization: String?, endpointUrl: String, allowPrivateNetwork: Boolean, ephemeralToken: String? = null) {
        modelManagementJob?.cancel()
        _state.update { it.copy(lmStudio = it.lmStudio.copy(modelManagementBusy = true, downloadStatus = null, statusMessage = "Starting model download...")) }
        modelManagementJob = viewModelScope.launch {
            try {
                val status = withContext(Dispatchers.IO) { createLmStudioProvider(endpointUrl, modelId, allowPrivateNetwork, ephemeralToken).downloadModel(modelId, quantization) }
                _state.update { it.copy(lmStudio = it.lmStudio.copy(modelManagementBusy = false, downloadStatus = status, statusMessage = "Model download: ${status.status}.")) }
            } catch (cancelled: CancellationException) {
                _state.update { it.copy(lmStudio = it.lmStudio.copy(modelManagementBusy = false)) }
                throw cancelled
            } catch (error: Exception) {
                _state.update { it.copy(lmStudio = it.lmStudio.copy(modelManagementBusy = false, statusMessage = "Model download failed: ${error.message?.take(120) ?: "request failed"}")) }
            }
        }
    }

    fun refreshLmStudioDownloadStatus(endpointUrl: String, modelId: String, allowPrivateNetwork: Boolean, ephemeralToken: String? = null) {
        val jobId = _state.value.lmStudio.downloadStatus?.jobId ?: return
        modelManagementJob?.cancel()
        _state.update { it.copy(lmStudio = it.lmStudio.copy(modelManagementBusy = true)) }
        modelManagementJob = viewModelScope.launch {
            try {
                val status = withContext(Dispatchers.IO) { createLmStudioProvider(endpointUrl, modelId, allowPrivateNetwork, ephemeralToken).getDownloadStatus(jobId) }
                _state.update { it.copy(lmStudio = it.lmStudio.copy(modelManagementBusy = false, downloadStatus = status, statusMessage = "Model download: ${status.status}.")) }
                if (status.status == "completed" || status.status == "already_downloaded") {
                    modelManagementJob = null
                    refreshLmStudioCatalog(endpointUrl, modelId, allowPrivateNetwork, ephemeralToken)
                }
            } catch (cancelled: CancellationException) {
                _state.update { it.copy(lmStudio = it.lmStudio.copy(modelManagementBusy = false)) }
                throw cancelled
            } catch (error: Exception) {
                _state.update { it.copy(lmStudio = it.lmStudio.copy(modelManagementBusy = false, statusMessage = "Download status failed: ${error.message?.take(120) ?: "request failed"}")) }
            }
        }
    }


    fun updateLocalGgufDraft(modelId: String? = null, license: String? = null, sourceUrl: String? = null, selectedModelId: String? = null) {
        _state.update { current -> current.copy(localGguf = current.localGguf.copy(
            modelIdInput = modelId?.take(256) ?: current.localGguf.modelIdInput,
            licenseInput = license?.take(128) ?: current.localGguf.licenseInput,
            sourceUrlInput = sourceUrl?.take(2_048) ?: current.localGguf.sourceUrlInput,
            selectedModelId = selectedModelId?.take(256) ?: current.localGguf.selectedModelId
        )) }
    }

    fun refreshLocalGgufModels() {
        if (_state.value.localGguf.busy) return
        _state.update { it.copy(localGguf = it.localGguf.copy(busy = true, statusMessage = "Memeriksa model lokal...")) }
        viewModelScope.launch {
            try {
                val models = withContext(Dispatchers.IO) { localModelStore.listModels() }
                _state.update { current ->
                    val selected = current.localGguf.selectedModelId.takeIf { id -> models.any { it.id == id } }
                        ?: models.firstOrNull()?.id.orEmpty()
                    current.copy(localGguf = current.localGguf.copy(models = models, selectedModelId = selected, busy = false,
                        statusMessage = if (models.isEmpty()) "Belum ada GGUF. Impor file atau unduh dari Hugging Face." else "${models.size} model tersimpan di penyimpanan privat."))
                }
            } catch (cancelled: CancellationException) {
                _state.update { it.copy(localGguf = it.localGguf.copy(busy = false)) }; throw cancelled
            } catch (error: Exception) {
                _state.update { it.copy(localGguf = it.localGguf.copy(busy = false, statusMessage = "Gagal membaca model: ${error.message?.take(120) ?: "error"}")) }
            }
        }
    }

    fun importLocalGguf(uri: android.net.Uri, modelId: String, license: String) {
        if (_state.value.localGguf.busy) return
        _state.update { it.copy(localGguf = it.localGguf.copy(busy = true, statusMessage = "Memvalidasi dan mengimpor GGUF...")) }
        viewModelScope.launch {
            try {
                val record = withContext(Dispatchers.IO) { localModelStore.importFromUri(uri, modelId.trim(), license.trim()) }
                val models = withContext(Dispatchers.IO) { localModelStore.listModels() }
                _state.update { it.copy(localGguf = it.localGguf.copy(models = models, selectedModelId = record.id, busy = false,
                    statusMessage = "Impor berhasil: ${record.id} · SHA-256 terverifikasi.")) }
            } catch (cancelled: CancellationException) {
                _state.update { it.copy(localGguf = it.localGguf.copy(busy = false)) }; throw cancelled
            } catch (error: Exception) {
                _state.update { it.copy(localGguf = it.localGguf.copy(busy = false, statusMessage = "Impor gagal: ${error.message?.take(140) ?: "error"}")) }
            }
        }
    }

    fun downloadLocalGguf(modelId: String, sourceUrl: String, license: String) {
        if (_state.value.localGguf.busy) return
        _state.update { it.copy(localGguf = it.localGguf.copy(busy = true, downloadBytes = 0L, downloadTotalBytes = 0L, statusMessage = "Mengunduh GGUF melalui HTTPS...")) }
        viewModelScope.launch {
            try {
                val record = withContext(Dispatchers.IO) {
                    localModelStore.downloadFromHttps(LocalModelDownloadSpec(modelId.trim(), sourceUrl.trim(), license.trim())) { progress ->
                        _state.update { current -> current.copy(localGguf = current.localGguf.copy(
                            downloadBytes = progress.downloadedBytes,
                            downloadTotalBytes = progress.totalBytes,
                            statusMessage = if (progress.totalBytes > 0L)
                                "Unduhan GGUF: ${(progress.downloadedBytes * 100L / progress.totalBytes).coerceIn(0L, 100L)}%"
                            else "Mengunduh GGUF..."
                        )) }
                    }
                }
                val models = withContext(Dispatchers.IO) { localModelStore.listModels() }
                _state.update { it.copy(localGguf = it.localGguf.copy(models = models, selectedModelId = record.id, busy = false, downloadBytes = record.sizeBytes, downloadTotalBytes = record.sizeBytes,
                    statusMessage = "Unduhan selesai; GGUF dan SHA-256 lokal telah diverifikasi.")) }
            } catch (cancelled: CancellationException) {
                _state.update { it.copy(localGguf = it.localGguf.copy(busy = false, statusMessage = "Unduhan dibatalkan; unduhan parsial dapat dilanjutkan.")) }; throw cancelled
            } catch (error: Exception) {
                _state.update { it.copy(localGguf = it.localGguf.copy(busy = false, statusMessage = "Unduhan gagal: ${error.message?.take(140) ?: "error"}")) }
            }
        }
    }

    fun loadLocalGgufModel(modelId: String) {
        val currentLocalState = _state.value.localGguf
        if (currentLocalState.busy || modelId.isBlank()) return
        if (currentLocalState.loaded) {
            showBanner("Lepas model aktif sebelum memuat model lain.")
            return
        }
        viewModelScope.launch {
            _state.update { it.copy(localGguf = it.localGguf.copy(busy = true, statusMessage = "Memverifikasi dan memuat model di thread I/O...")) }
            try {
                val benchmark = withContext(Dispatchers.IO) {
                    check(localLlmCoordinator == null) { "LOCAL_GGUF_ALREADY_HAS_A_COORDINATOR" }
                    val coordinator = localModelStore.createInProcessCoordinator(modelId)
                    localLlmCoordinator = coordinator
                    try {
                        val result = coordinator.warmUpAndCloseOnFailure()
                        if (!result.passed && localLlmCoordinator === coordinator) {
                            localLlmCoordinator = null
                        }
                        result
                    } catch (failure: Throwable) {
                        if (localLlmCoordinator === coordinator) localLlmCoordinator = null
                        throw failure
                    }
                }
                _state.update { it.copy(localGguf = it.localGguf.copy(
                    busy = false,
                    loaded = benchmark.passed,
                    loadedModelId = modelId.takeIf { benchmark.passed },
                    selectedModelId = modelId,
                    benchmark = benchmark,
                    response = null,
                    statusMessage = benchmark.note
                )) }
            } catch (cancelled: CancellationException) {
                _state.update { it.copy(localGguf = it.localGguf.copy(busy = false, loaded = false, loadedModelId = null, statusMessage = "Pemuatan model dibatalkan.")) }; throw cancelled
            } catch (error: Exception) {
                _state.update { it.copy(localGguf = it.localGguf.copy(busy = false, loaded = false, loadedModelId = null, statusMessage = "Model gagal dimuat: ${error.message?.take(140) ?: "error"}")) }
            }
        }
    }

    fun unloadLocalGgufModel() {
        if (_state.value.localGguf.busy) return
        _state.update { it.copy(localGguf = it.localGguf.copy(busy = true, statusMessage = "Menghentikan inferensi dan melepas model...")) }
        viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) { localLlmCoordinator?.close(); localLlmCoordinator = null }
                _state.update { it.copy(localGguf = it.localGguf.copy(busy = false, loaded = false, loadedModelId = null, benchmark = null, response = null, statusMessage = "Model dilepas; resource runtime ditutup.")) }
            } catch (cancelled: CancellationException) {
                _state.update { it.copy(localGguf = it.localGguf.copy(busy = false, statusMessage = "Proses unload dibatalkan; status model dipertahankan sampai penutupan terkonfirmasi.")) }
                throw cancelled
            } catch (error: Exception) {
                _state.update { it.copy(localGguf = it.localGguf.copy(
                    busy = false,
                    statusMessage = "Unload gagal; model tetap ditandai aktif demi mencegah penghapusan file yang masih digunakan: ${error.message?.take(100) ?: "error"}"
                )) }
            }
        }
    }

    fun deleteLocalGgufModel(modelId: String) {
        if (_state.value.localGguf.busy || modelId.isBlank()) return
        if (_state.value.localGguf.loaded && _state.value.localGguf.loadedModelId == modelId) {
            showBanner("Lepas model sebelum menghapusnya."); return
        }
        // Serialize deletion with import/download/load/inference to avoid racing
        // the private model index or removing a model as it is being loaded.
        _state.update { it.copy(localGguf = it.localGguf.copy(busy = true, statusMessage = "Menghapus model dari penyimpanan privat...")) }
        viewModelScope.launch {
            try {
                val deleted = withContext(Dispatchers.IO) { localModelStore.deleteModel(modelId) }
                val models = withContext(Dispatchers.IO) { localModelStore.listModels() }
                _state.update { current -> current.copy(localGguf = current.localGguf.copy(
                    models = models,
                    selectedModelId = if (current.localGguf.selectedModelId == modelId) models.firstOrNull()?.id.orEmpty() else current.localGguf.selectedModelId,
                    busy = false,
                    statusMessage = if (deleted) "Model dihapus dari penyimpanan privat." else "Model tidak ditemukan."
                )) }
            } catch (cancelled: CancellationException) {
                _state.update { it.copy(localGguf = it.localGguf.copy(busy = false, statusMessage = "Penghapusan model dibatalkan.")) }
                throw cancelled
            } catch (error: Exception) {
                _state.update { it.copy(localGguf = it.localGguf.copy(
                    busy = false,
                    statusMessage = "Hapus model gagal: ${error.message?.take(120) ?: "error"}"
                )) }
            }
        }
    }

    fun generateWithLocalGguf(prompt: String) {
        val coordinator = localLlmCoordinator ?: return
        val boundedPrompt = prompt.trim().take(LocalLlmRequest.MAX_PROMPT_CHARS)
        if (boundedPrompt.isBlank() || !_state.value.localGguf.loaded) return
        viewModelScope.launch {
            _state.update { it.copy(localGguf = it.localGguf.copy(busy = true, response = null, statusMessage = "Inferensi lokal berjalan; tanpa cloud fallback.")) }
            try {
                val result = withContext(Dispatchers.IO) { coordinator.generate(LocalLlmRequest(prompt = boundedPrompt, maxOutputTokens = 256)) }
                _state.update { it.copy(localGguf = it.localGguf.copy(busy = false, response = result.text, statusMessage = result.reason ?: "Inferensi lokal selesai.")) }
            } catch (cancelled: CancellationException) {
                coordinator.cancel()
                _state.update { it.copy(localGguf = it.localGguf.copy(busy = false, statusMessage = "Inferensi dibatalkan.")) }; throw cancelled
            } catch (error: Exception) {
                _state.update { it.copy(localGguf = it.localGguf.copy(busy = false, statusMessage = "Inferensi gagal: ${error.message?.take(140) ?: "error"}")) }
            }
        }
    }

    private fun launchBlueprintFromSpec(spec: GameSpec, sourceLabel: String) {
        val blueprintPrompt = buildString {
            append(spec.title.ifBlank { "Mungil Local AI Game" })
            append("; genre: ").append(spec.genre)
            append("; perspective: ").append(spec.perspective)
            append("; visual style: ").append(spec.visualStyle)
            append("; audio style: ").append(spec.audioStyle)
            if (spec.mechanics.isNotEmpty()) append("; mechanics: ").append(spec.mechanics.take(8).joinToString(", "))
            if (spec.controls.isNotEmpty()) append("; controls: ").append(spec.controls.take(6).joinToString(", "))
            if (spec.proposals.isNotEmpty()) append("; design proposals: ").append(spec.proposals.take(6).joinToString(", "))
        }.take(2_048)
        val blueprint = MeshAndBlueprintGenerators.generateCompleteGameBlueprint(
            seed = _state.value.sandboxSeed,
            prompt = blueprintPrompt,
            activeModuleId = _state.value.activeMungilModuleId
        ).copy(title = spec.title.take(80).ifBlank { "Mungil Local AI Game" })
        launchBlueprint(blueprint)
        showBanner("Playable blueprint launched from $sourceLabel.")
    }

    fun applyHybridPlanToGame() {
        val result = _state.value.lmStudio.lastHybridResult ?: return
        launchBlueprintFromSpec(result.spec, "validated Tier 0 plan")
    }

    /**
     * Explicit user approval persists only normalized design-axis metadata and
     * a SHA-256 fingerprint; raw prompts, model responses, personal facts, and media
     * bytes are never written into the learning store.
     */
    fun saveCurrentLocalGgufPatternToLocalMemory() {
        if (_state.value.localGguf.approvedLearningSaving) return
        _state.update { it.copy(localGguf = it.localGguf.copy(approvedLearningSaving = true)) }
        viewModelScope.launch(Dispatchers.IO) {
            try {
                val result = _state.value.localGguf.lastHybridResult
        if (result == null) {
            _state.update { it.copy(localGguf = it.localGguf.copy(
                statusMessage = "Belum ada GameSpec tervalidasi untuk disimpan."
            )) }
            return@launch
        }

        val spec = result.spec
        val required = listOf(spec.genre, spec.platform, spec.perspective, spec.visualStyle)
        if (required.any { it.isBlank() }) {
            _state.update { it.copy(localGguf = it.localGguf.copy(
                statusMessage = "GameSpec belum memiliki metadata desain yang cukup untuk disimpan."
            )) }
            return@launch
        }

        val fingerprint = approvedDesignAxesFingerprint(spec)
        val genre = cleanApprovedLearningValue(spec.genre)
        val platform = cleanApprovedLearningValue(spec.platform)
        val perspective = cleanApprovedLearningValue(spec.perspective)
        val visual = cleanApprovedLearningValue(spec.visualStyle)
        val audio = cleanApprovedLearningValue(spec.audioStyle)
        val performance = cleanApprovedLearningValue(spec.performanceTier)
        val tags = listOf(
            "game-design", spec.genre, spec.platform, spec.perspective,
            spec.visualStyle, spec.audioStyle, spec.performanceTier
        ).map(::approvedLearningTag).filter { it.isNotBlank() }.distinct().take(6)

        val pattern = StorageRepository.ApprovedLocalAiPattern(
            schemaVersion = 2,
            id = "approved-" + fingerprint.take(24),
            domain = "approved-game-design",
            title = "User-approved game design pattern",
            summary = listOf(
                "genre=" + genre.take(24),
                "platform=" + platform.take(24),
                "perspective=" + perspective.take(24),
                "visual=" + visual.take(24),
                "audio=" + audio.take(24),
                "performance=" + performance.take(24)
            ).joinToString("; ").take(StorageRepository.MAX_APPROVED_LOCAL_AI_SUMMARY_CHARS),
            tags = tags,
            genre = genre,
            platform = platform,
            perspective = perspective,
            visualStyle = visual,
            audioStyle = audio,
            performanceTier = performance,
            patternFingerprintSha256 = fingerprint,
            sourceTaskId = "tier0-design-axes:" + fingerprint,
            validatorVersion = "HybridGamePlanner-GameSpec-v2",
            userApproved = true,
            approvedAtEpochMs = System.currentTimeMillis()
        )

        val saved = runCatching {
            storage.saveApprovedLocalAiPattern(pattern, explicitUserApproval = true)
        }.getOrElse { error ->
            _state.update { it.copy(localGguf = it.localGguf.copy(
                statusMessage = "Penyimpanan memori lokal gagal: " + (error.message?.take(100) ?: "error")
            )) }
            return@launch
        }

        val persisted = storage.loadApprovedLocalAiPatterns()
        // Rebuild only after an approval, keeping the in-memory index aligned with
        // the bounded 48-record persistent set and avoiding stale evicted entries.
        if (saved) {
            localAiCore = LocalAiCore(
                approvedLearning = persisted.map(storage::toKnowledgeRecord)
            )
        }
        val count = persisted.size
        val message = if (saved) {
            "Pola desain tervalidasi disimpan dengan persetujuan. Memori lokal: " + count
        } else {
            "Pola desain ini sudah tersimpan. Memori lokal: " + count
        }
        _state.update { it.copy(localGguf = it.localGguf.copy(
            approvedLearningCount = count,
            statusMessage = message
        )) }
        showBanner(if (saved) "Pola disetujui dan disimpan ke memori AI lokal." else "Pola ini sudah ada di memori AI lokal.")
            } finally {
                _state.update { it.copy(localGguf = it.localGguf.copy(approvedLearningSaving = false)) }
            }
        }
    }

    private fun cleanApprovedLearningValue(value: String): String =
        value.filter { it.code >= 32 && it.code != 127 }
            .replace(Regex("\\s+"), " ")
            .trim()
            .take(96)

    private fun approvedLearningTag(value: String): String =
        value.lowercase(java.util.Locale.ROOT)
            .replace(Regex("[^a-z0-9]+"), "-")
            .trim('-')
            .take(24)

    private fun approvedDesignAxesFingerprint(spec: GameSpec): String {
        val canonical = buildString {
            append("MUNGIL_APPROVED_DESIGN_AXES_V1\n")
            listOf(
                spec.genre,
                spec.platform,
                spec.perspective,
                spec.visualStyle,
                spec.audioStyle,
                spec.performanceTier
            ).forEach { value ->
                val normalized = cleanApprovedLearningValue(value)
                append(normalized.length).append(':').append(normalized).append('\n')
            }
        }
        val digest = java.security.MessageDigest.getInstance("SHA-256")
            .digest(canonical.toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { byte ->
            "%02x".format(byte.toInt() and 0xff)
        }
    }

    fun applyLocalGgufPlanToGame() {
        val result = _state.value.localGguf.lastHybridResult ?: return
        // The canonical Tier-0 GameSpec is authoritative; GGUF contributes only
        // the planner's schema-validated review summary/suggestions.
        launchBlueprintFromSpec(result.spec, "validated local GGUF plan")
    }

    fun runLocalGgufGamePlan(prompt: String) {
        val coordinator = localLlmCoordinator
        val cleanPrompt = prompt.trim().take(2_048)
        if (coordinator == null || !_state.value.localGguf.loaded || cleanPrompt.isBlank() || _state.value.localGguf.busy) return
        _state.update { it.copy(localGguf = it.localGguf.copy(
            busy = true, response = null, lastHybridResult = null,
            statusMessage = "Tier-0 GameSpec is being built; local GGUF will review it through the canonical schema."
        )) }
        viewModelScope.launch {
            try {
                val result = withContext(Dispatchers.IO) {
                    val provider = object : StructuredAiProvider {
                        override suspend fun completeStructured(
                            messages: List<LmStudioMessage>,
                            schemaName: String,
                            schema: kotlinx.serialization.json.JsonObject,
                            maxTokens: Int
                        ): kotlinx.serialization.json.JsonElement {
                            val system = messages.firstOrNull { it.role == "system" }?.content
                                ?.take(2_048)
                                ?: "Review the supplied game specification. Return only the requested JSON."
                            val requestText = buildString {
                                append("Required JSON schema ").append(schemaName).append(":\n")
                                append(schema.toString()).append("\n\n")
                                messages.filter { it.role != "system" }.forEach { message ->
                                    append(message.role).append(": ").append(message.content).append("\n")
                                }
                            }.take(LocalLlmRequest.MAX_PROMPT_CHARS)
                            val completion = coordinator.generate(LocalLlmRequest(
                                prompt = requestText,
                                systemInstruction = system,
                                maxOutputTokens = maxTokens.coerceIn(16, 512),
                                temperature = 0.1
                            ))
                            val output = completion.text ?: throw IllegalStateException(
                                completion.reason ?: "Local GGUF returned no structured review."
                            )
                            return kotlinx.serialization.json.Json.parseToJsonElement(output)
                        }
                    }
                    HybridGamePlanner(localAiCore).createPlan(
                        prompt = cleanPrompt,
                        provider = provider,
                        enableModelEnhancement = true,
                        enhancementSource = HybridPlanSource.OFFLINE_TIER_0_LOCAL_GGUF
                    )
                }
                val status = when {
                    result.enhancement != null -> "Validated Tier-0 GameSpec ready; local GGUF review attached."
                    result.warning != null -> "Tier-0 GameSpec ready; local GGUF review unavailable or invalid. No cloud fallback."
                    else -> "Tier-0 GameSpec ready."
                }
                _state.update { it.copy(localGguf = it.localGguf.copy(
                    busy = false, lastHybridResult = result,
                    response = result.enhancement?.let { review ->
                        buildString {
                            append(review.summary)
                            if (review.suggestions.isNotEmpty()) append("\n\nSuggestions:\n").append(review.suggestions.joinToString("\n") { "• $it" })
                        }
                    },
                    statusMessage = status
                )) }
            } catch (cancelled: CancellationException) {
                coordinator.cancel()
                _state.update { it.copy(localGguf = it.localGguf.copy(busy = false, statusMessage = "Pembuatan GameSpec dibatalkan.")) }
                throw cancelled
            } catch (error: Exception) {
                _state.update { it.copy(localGguf = it.localGguf.copy(busy = false, statusMessage = "Pembuatan GameSpec gagal: ${error.message?.take(140) ?: "error"}")) }
            }
        }
    }

    fun runHybridLmStudioPlan(
        prompt: String,
        endpointUrl: String,
        modelId: String,
        allowPrivateNetwork: Boolean,
        ephemeralToken: String? = null,
        enableEnhancement: Boolean = true
    ) {
        val cleanPrompt = prompt.trim().take(2_048)
        if (cleanPrompt.isBlank()) {
            _state.update {
                it.copy(lmStudio = it.lmStudio.copy(statusMessage = "Enter a game concept before running Hybrid Planner."))
            }
            return
        }
        lmStudioJob?.cancel()
        val targetEndpoint = endpointUrl.trim()
        val targetModel = modelId.trim().ifBlank { "qwen2.5-7b-instruct" }
        _state.update {
            it.copy(
                lmStudio = it.lmStudio.copy(
                    endpointUrl = targetEndpoint,
                    modelId = targetModel,
                    allowPrivateNetwork = allowPrivateNetwork,
                    generating = true,
                    statusMessage = "Building Tier 0 offline plan" + if (enableEnhancement) " + optional local AI review..." else "..."
                )
            )
        }
        lmStudioJob = viewModelScope.launch {
            try {
                val planner = HybridGamePlanner(localAiCore)
                val provider: StructuredAiProvider? = if (enableEnhancement) {
                    try {
                        LmStudioProvider(
                            LmStudioConfig(
                                baseUrl = targetEndpoint,
                                model = targetModel,
                                apiToken = ephemeralToken?.trim()?.takeIf { it.isNotEmpty() },
                                allowInsecurePrivateNetwork = allowPrivateNetwork
                            )
                        )
                    } catch (_: IllegalArgumentException) {
                        null
                    }
                } else null

                val result = withContext(Dispatchers.IO) {
                    planner.createPlan(
                        prompt = cleanPrompt,
                        provider = provider,
                        enableModelEnhancement = enableEnhancement && provider != null
                    )
                }
                val summaryStatus = when {
                    result.source == HybridPlanSource.OFFLINE_TIER_0_LM_STUDIO ->
                        "Hybrid plan verified (${result.spec.genre} · local AI enhancement attached)."
                    enableEnhancement && provider == null ->
                        "Invalid local AI endpoint; produced authoritative offline Tier 0 plan (${result.spec.genre})."
                    result.warning != null ->
                        "Local AI fallback (${result.warning}); authoritative offline Tier 0 plan ready (${result.spec.genre})."
                    else ->
                        "Offline Tier 0 plan ready (${result.spec.genre}, ${result.tasks.size} tasks)."
                }
                _state.update {
                    it.copy(
                        lmStudio = it.lmStudio.copy(
                            generating = false,
                            reachable = result.source == HybridPlanSource.OFFLINE_TIER_0_LM_STUDIO || it.lmStudio.reachable,
                            statusMessage = summaryStatus,
                            lastHybridResult = result
                        )
                    )
                }
            } catch (cancelled: CancellationException) {
                _state.update { it.copy(lmStudio = it.lmStudio.copy(generating = false)) }
                throw cancelled
            } catch (err: Exception) {
                _state.update {
                    it.copy(
                        lmStudio = it.lmStudio.copy(
                            generating = false,
                            statusMessage = "Hybrid planner failed: ${err.message?.take(120) ?: "unknown error"}"
                        )
                    )
                }
            }
        }
    }

    fun applyGeneratedScriptRules(rules: List<EventRuleSpec>, scriptTitle: String) {
        if (rules.isNotEmpty()) {
            val merged = ProjectDataBounds.normalizeEventRules(rules + _state.value.eventRules)
            storage.saveEventRules(merged)
            _state.update { s ->
                s.copy(
                    eventRules = merged,
                    mcpLogs = (listOf("[Gemini] Applied script '$scriptTitle' (${rules.size} rules)") + s.mcpLogs).take(16)
                )
            }
        } else {
            _state.update { s ->
                s.copy(mcpLogs = (listOf("[Gemini] Loaded script '$scriptTitle'") + s.mcpLogs).take(16))
            }
        }
        showBanner("Applied '$scriptTitle' to Mungil Engine!")
    }

    fun applyGeneratedProceduralAsset(result: GeminiProceduralAssetResult) {
        storage.savePixelGrid(result.pixelGrid16)
        assetManager.registerGeneratedAsset(
            id = result.assetId,
            name = result.assetName,
            biome = result.category,
            bytes = result.estimatedBytes
        )
        _state.update { s ->
            s.copy(mcpLogs = (listOf("[Gemini] Registered asset '${result.assetName}' (${result.estimatedBytes / 1024} KB)") + s.mcpLogs).take(16))
        }
        showBanner("Saved '${result.assetName}' to Pixel Editor & AssetManager!")
    }

    fun exportVerifiedS3d1Scene(): Pair<ByteArray?, String> {
        val entities = _state.value.sceneEntities
        val bytes = MungilServerHub.SceneServer.exportVerifiedS3d1(entities)
            ?: return null to "Scene export failed validation."
        val (roundTripNodes, status) = MungilServerHub.SceneServer.importVerifiedS3d1(bytes)
        val graph = MungilServerHub.SceneServer.buildGraph(entities)
        val ok = roundTripNodes != null && graph != null && roundTripNodes.size == entities.size
        return bytes to "S3D1 ${bytes.size}B · SceneGraph3D ${graph?.nodeCount ?: 0} nodes · Roundtrip=$ok ($status)"
    }

    override fun onCleared() {
        lmStudioJob?.cancel()
        modelManagementJob?.cancel()
        localLlmCoordinator?.let { coordinator ->
            coordinator.cancel()
            // ViewModel teardown is synchronous; finish native cleanup on a
            // short-lived IO scope after cancellation, never on the UI thread.
            kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.SupervisorJob() + Dispatchers.IO).launch {
                runCatching { coordinator.close() }
            }
        }
        localLlmCoordinator = null
        SoundEngine.stopTracker()
        SoundEngine.shutdownTts()
        super.onCleared()
    }

}
