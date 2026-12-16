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
    val statusMessage: String = "Offline Tier 0 ready. Optionally probe LM Studio server to attach model review.",
    val lastHybridResult: HybridGamePlanResult? = null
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
    val activeGitHubRepoId: String = "gh_axmol",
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
    val hasSandboxSave: Boolean = false,
    val sandboxSeed: Int = 4207,
    val projectLibrary: List<StorageRepository.ProjectLibraryEntry> = emptyList()
)

class MainViewModel(application: Application) : AndroidViewModel(application) {
    val storage = StorageRepository(application)
    val assetManager = AssetManager(2_097_152)

    private val settingsUpdateLock = Any()
    private val _state = MutableStateFlow(AppUiState())
    val state: StateFlow<AppUiState> = _state.asStateFlow()
    private var lmStudioJob: Job? = null

    private val geminiService = GeminiAiService()
    private var geminiChatJob: Job? = null
    private var geminiBlueprintJob: Job? = null
    private var geminiImageJob: Job? = null

    private val _geminiChatState = MutableStateFlow<GeminiChatUiState>(GeminiChatUiState.Idle)
    val geminiChatState: StateFlow<GeminiChatUiState> = _geminiChatState.asStateFlow()

    private val _geminiChatHistory = MutableStateFlow<List<GeminiChatTurn>>(emptyList())
    val geminiChatHistory: StateFlow<List<GeminiChatTurn>> = _geminiChatHistory.asStateFlow()

    private val _geminiBlueprintState = MutableStateFlow<GeminiBlueprintUiState>(GeminiBlueprintUiState.Idle)
    val geminiBlueprintState: StateFlow<GeminiBlueprintUiState> = _geminiBlueprintState.asStateFlow()

    private val _geminiImageState = MutableStateFlow<GeminiImageUiState>(GeminiImageUiState.Idle)
    val geminiImageState: StateFlow<GeminiImageUiState> = _geminiImageState.asStateFlow()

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
            "validate_game" -> {
                val report = QolbuCore.runQolbu8StageAudit(_state.value.hud.drawCalls, _state.value.hud.heapMb)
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
            else -> "[MCP] Tool '$toolId' is not implemented yet. No action was executed."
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
        _state.update { current ->
            current.copy(
                lmStudio = current.lmStudio.copy(
                    endpointUrl = endpointUrl?.take(512) ?: current.lmStudio.endpointUrl,
                    modelId = modelId?.take(256) ?: current.lmStudio.modelId,
                    allowPrivateNetwork = allowPrivateNetwork ?: current.lmStudio.allowPrivateNetwork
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
                    statusMessage = "Probing LM Studio on background I/O thread..."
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
                                "LM Studio READY (${result.models.size} model(s) discovered)."
                            } else {
                                "LM Studio offline (${result.error ?: "unreachable"}). Offline Tier 0 remains active."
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
                            statusMessage = "LM Studio config/probe error: ${err.message?.take(120) ?: "invalid configuration"}"
                        )
                    )
                }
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
                    statusMessage = "Building Tier 0 offline plan" + if (enableEnhancement) " + optional LM Studio review..." else "..."
                )
            )
        }
        lmStudioJob = viewModelScope.launch {
            try {
                val planner = HybridGamePlanner(LocalAiCore())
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
                        "Hybrid plan verified (${result.spec.genre} · LM Studio enhancement attached)."
                    enableEnhancement && provider == null ->
                        "Invalid LM Studio endpoint; produced authoritative offline Tier 0 plan (${result.spec.genre})."
                    result.warning != null ->
                        "LM Studio fallback (${result.warning}); authoritative offline Tier 0 plan ready (${result.spec.genre})."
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

    fun sendGeminiChat(prompt: String) {
        val clean = prompt.trim().take(2_048)
        if (clean.isBlank()) return
        geminiChatJob?.cancel()
        val historySnapshot = _geminiChatHistory.value
        _geminiChatHistory.value = (historySnapshot + GeminiChatTurn(isUser = true, text = clean)).takeLast(14)
        _geminiChatState.value = GeminiChatUiState.Loading
        geminiChatJob = viewModelScope.launch {
            try {
                val reply = geminiService.streamChatTurn(historySnapshot, clean) { partial ->
                    _geminiChatState.value = GeminiChatUiState.Streaming(partial)
                }
                if (reply.isNotBlank()) {
                    _geminiChatHistory.update { turns ->
                        (turns + GeminiChatTurn(isUser = false, text = reply)).takeLast(14)
                    }
                    _geminiChatState.value = GeminiChatUiState.Success(reply)
                } else {
                    _geminiChatState.value = GeminiChatUiState.Error("Gemini returned an empty response.")
                }
            } catch (e: TimeoutCancellationException) {
                Log.e("MainViewModel", "Gemini chat timed out after fallback attempt", e)
                _geminiChatState.value = GeminiChatUiState.Error("Generation timed out. Please try again.")
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.e("MainViewModel", "Gemini chat failed", e)
                _geminiChatState.value = GeminiChatUiState.Error(e.localizedMessage ?: "Gemini request failed.")
            }
        }
    }

    fun clearGeminiChat() {
        geminiChatJob?.cancel()
        _geminiChatHistory.value = emptyList()
        _geminiChatState.value = GeminiChatUiState.Idle
    }

    fun generateGeminiBlueprint(conceptPrompt: String) {
        val clean = conceptPrompt.trim().take(1_024)
        if (clean.isBlank()) return
        geminiBlueprintJob?.cancel()
        _geminiBlueprintState.value = GeminiBlueprintUiState.Loading
        val repoId = _state.value.activeGitHubRepoId
        geminiBlueprintJob = viewModelScope.launch {
            try {
                val result = geminiService.generateStructuredBlueprint(clean, repoId)
                _geminiBlueprintState.value = GeminiBlueprintUiState.Success(result)
            } catch (e: TimeoutCancellationException) {
                Log.e("MainViewModel", "Gemini blueprint generation timed out", e)
                _geminiBlueprintState.value = GeminiBlueprintUiState.Error("Blueprint generation timed out. Please try again.")
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.e("MainViewModel", "Gemini blueprint generation failed", e)
                _geminiBlueprintState.value = GeminiBlueprintUiState.Error(e.localizedMessage ?: "Failed to generate blueprint.")
            }
        }
    }

    fun generateGeminiConceptArt(prompt: String) {
        val clean = prompt.trim().take(1_024)
        if (clean.isBlank()) return
        geminiImageJob?.cancel()
        _geminiImageState.value = GeminiImageUiState.Loading
        geminiImageJob = viewModelScope.launch {
            try {
                val bitmap = geminiService.generateConceptArt(clean)
                if (bitmap != null) {
                    _geminiImageState.value = GeminiImageUiState.Success(bitmap, clean)
                } else {
                    _geminiImageState.value = GeminiImageUiState.Error("No image was returned by the model.")
                }
            } catch (e: TimeoutCancellationException) {
                Log.e("MainViewModel", "Gemini image generation timed out", e)
                _geminiImageState.value = GeminiImageUiState.Error("Image generation timed out after 60 seconds.")
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.e("MainViewModel", "Gemini image generation failed", e)
                _geminiImageState.value = GeminiImageUiState.Error(e.localizedMessage ?: "Image generation failed.")
            }
        }
    }

    override fun onCleared() {
        lmStudioJob?.cancel()
        geminiChatJob?.cancel()
        geminiBlueprintJob?.cancel()
        geminiImageJob?.cancel()
        SoundEngine.stopTracker()
        SoundEngine.shutdownTts()
        super.onCleared()
    }

    fun loadGitHubLiveSearch(query: String, cat: GitHubRepoCategory, onDone: (GitHubConnectors.GitHubSearchResponse) -> Unit) {
        viewModelScope.launch {
            onDone(GitHubConnectors.searchGitHubReposWithFallback(query, cat))
        }
    }

}
