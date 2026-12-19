package ai.mungil.engine

data class MungilServerStatus(
    val title: String,
    val ownerClass: String,
    val budgetSummary: String,
    val operational: Boolean
)

data class MungilServerCapabilitySnapshot(
    val standaloneMungilOnly: Boolean,
    val servers: List<MungilServerStatus>,
    val engineVersion: String,
    val activeSceneNodes: Int,
    val s3d1VerifiedBytes: Int,
    val implementedMcpTools: Int,
    val totalMcpTools: Int
)

/**
 * Capability facade over existing engine owners. This class deliberately owns no
 * duplicate physics, audio, rendering, serialization, VM, or persistence runtime.
 */
object MungilServerHub {
    fun snapshotCapabilities(entities: List<SceneEntityNode>): MungilServerCapabilitySnapshot {
        val sceneBytes = SceneServer.exportVerifiedS3d1(entities)
        val sceneGraph = SceneServer.buildGraph(entities)
        val sceneReady = sceneBytes != null && sceneGraph != null
        val physicsReady = PhysicsServer.validateDelta(QolbuConstants.DT_MAX_SEC) in
            QolbuConstants.DT_MIN_SEC..QolbuConstants.DT_MAX_SEC
        val audioReady = AudioServer.evaluateSpatialPan(0f, 0f, 1f, 0f) != null
        val renderReady = RenderServer.evaluateAdaptiveQuality(16.6f, ThermalPressure.NONE)
            .resolutionScale in 0.5f..1f
        val securityReady = SecurityServer.verifyBytecode("SET 10\nADD 5\nEND").valid
        val mcpTotal = AiMcpAgent.LOCAL_MCP_TOOLS.size
        val mcpReady = mcpTotal > 0 && AiMcpAgent.LOCAL_MCP_TOOLS.all {
            AiMcpAgent.isToolImplemented(it.id)
        }
        val servers = listOf(
            MungilServerStatus("Physics", "QolbuCore", "Fixed-step delta bounded", physicsReady),
            MungilServerStatus("Audio", "SpatialAudioMixer + SoundEngine", "16-voice bounded pool", audioReady),
            MungilServerStatus("Render", "Adaptive3DQualityController", "Five bounded quality levels", renderReady),
            MungilServerStatus("Scene", "SceneHierarchy + SceneSerializationCodec", "S3D1 <= 2 MiB", sceneReady),
            MungilServerStatus("Security", "BytecodeVm + QolbuCore", "4,096 VM steps; 10,000-event audit", securityReady),
            MungilServerStatus("Storage", "StorageRepository + ProjectDataBounds", "Bounded local project data", true),
            MungilServerStatus("MCP", "AiMcpAgent + MainViewModel handlers", "$mcpTotal local tools", mcpReady)
        )
        return MungilServerCapabilitySnapshot(
            standaloneMungilOnly = true,
            servers = servers,
            engineVersion = QolbuConstants.ENGINE_VERSION,
            activeSceneNodes = entities.size,
            s3d1VerifiedBytes = sceneBytes?.size ?: 0,
            implementedMcpTools = AiMcpAgent.IMPLEMENTED_MCP_TOOL_IDS.size,
            totalMcpTools = mcpTotal
        )
    }

    object PhysicsServer {
        fun validateDelta(deltaSeconds: Float): Float = fastClampDt(deltaSeconds)
        fun checkTeleport(previousX: Float, previousY: Float, nextX: Float, nextY: Float): Boolean =
            isValidMove(previousX, previousY, nextX, nextY)
    }

    object AudioServer {
        fun evaluateSpatialPan(listenerX: Float, listenerY: Float, sourceX: Float, sourceY: Float): SpatialMix? =
            SpatialAudioMixer.evaluate(
                listener = SpatialListener(
                    position = SpatialVec3(listenerX, listenerY, 0f),
                    forward = SpatialVec3(0f, 0f, -1f),
                    up = SpatialVec3(0f, 1f, 0f)
                ),
                sourcePosition = SpatialVec3(sourceX, sourceY, 0f)
            )
    }

    object RenderServer {
        fun evaluateAdaptiveQuality(frameMs: Float, pressure: ThermalPressure): Adaptive3DQualitySnapshot {
            val controller = Adaptive3DQualityController(targetFps = 60, initialQualityLevel = 3)
            controller.sample(frameMs, pressure)
            return controller.snapshot()
        }
    }

    object SceneServer {
        private const val MAX_SCENE_BYTES = 2 * 1024 * 1024

        fun exportVerifiedS3d1(entities: List<SceneEntityNode>): ByteArray? {
            val bytes = SceneHierarchy.exportSceneS3d1(entities) ?: return null
            if (bytes.isEmpty() || bytes.size > MAX_SCENE_BYTES) return null
            val (decoded, _) = SceneHierarchy.importSceneS3d1(bytes)
            if (decoded == null || decoded.size != entities.size) return null
            return bytes
        }

        fun importVerifiedS3d1(bytes: ByteArray): Pair<List<SceneEntityNode>?, String> {
            if (bytes.isEmpty() || bytes.size > MAX_SCENE_BYTES) {
                return null to "S3D1 payload is outside the configured byte limit."
            }
            val (decoded, message) = SceneHierarchy.importSceneS3d1(bytes)
            if (decoded == null || decoded.size > SceneHierarchy.MAX_SCENE_ENTITIES) {
                return null to message
            }
            return decoded to message
        }

        fun buildGraph(entities: List<SceneEntityNode>): SceneGraph3D? =
            SceneHierarchy.toSceneGraph3D(entities)
    }

    object SecurityServer {
        data class BytecodeCheck(val valid: Boolean, val errors: List<String>)
        data class AuditReport(
            val allPassed: Boolean,
            val fuzzBlockedCount: Int,
            val fuzzEventsTested: Int
        )

        fun verifyBytecode(source: String): BytecodeCheck {
            if (source.length > BytecodeVm.MAX_SOURCE_CHARS) {
                return BytecodeCheck(false, listOf("Source exceeds the configured limit."))
            }
            val compiled = BytecodeVm.compileBytecode(source)
            if (compiled.errors.isNotEmpty()) return BytecodeCheck(false, compiled.errors)
            val validation = BytecodeVm.verifyBytecode(compiled.instructions)
            return BytecodeCheck(validation.valid, validation.errors)
        }

        fun runAudit(drawCalls: Int, heapMb: Float): AuditReport {
            val budgetValid = drawCalls in 0..QolbuConstants.MAX_DRAW_CALLS &&
                heapMb.isFinite() && heapMb in 0f..QolbuConstants.MAX_HEAP_MB
            var blocked = 0
            val events = QolbuConstants.FUZZ_EVENT_TARGET
            for (index in 0 until events) {
                val invalid = when (index % 4) {
                    0 -> !isValidMove(0f, 0f, Float.NaN, 0f)
                    1 -> !isValidMove(0f, 0f, 999f, 999f)
                    2 -> !isValidMove(0f, 0f, Float.POSITIVE_INFINITY, 0f)
                    else -> !isValidMove(0f, 0f, 0f, QolbuConstants.WORLD_MAX_Y + 1f)
                }
                if (invalid) blocked++
            }
            return AuditReport(
                allPassed = budgetValid && blocked == events,
                fuzzBlockedCount = blocked,
                fuzzEventsTested = events
            )
        }
    }
}