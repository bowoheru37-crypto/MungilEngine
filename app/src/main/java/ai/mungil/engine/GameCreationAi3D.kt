package ai.mungil.engine

/**
 * Engine-aware game creation planner. It turns a user prompt into a staged,
 * bounded work graph and explicitly reports capabilities that still need
 * implementation instead of generating code against imaginary engine APIs.
 */
enum class EngineFeatureState3D { AVAILABLE, FOUNDATION_ONLY, NOT_IMPLEMENTED }

data class EngineFeature3D(
    val id: String,
    val state: EngineFeatureState3D,
    val note: String
)

data class GameCreationRequest3D(
    val prompt: String,
    val targetProfile: String = "eco",
    val targetPlatforms: Set<String> = setOf("android"),
    val includeNpcDesign: Boolean = true,
    val allowOptionalLocalModel: Boolean = false
) {
    init {
        require(prompt.isNotBlank() && prompt.length <= LocalAiCore.MAX_PROMPT_CHARS)
        require(targetProfile in setOf("eco", "balanced", "high"))
        require(targetPlatforms.isNotEmpty() && targetPlatforms.size <= 4)
        require(targetPlatforms.all { it in setOf("android", "desktop", "web") })
    }
}

data class GameCreationPlan3D(
    val spec: GameSpec,
    val tasks: List<TaskNode>,
    val features: List<EngineFeature3D>,
    val limitations: List<String>,
    val knowledgeContext: String
)

class GameCreationAi3D(private val core: LocalAiCore = LocalAiCore()) {
    fun plan(request: GameCreationRequest3D): GameCreationPlan3D {
        val spec = core.parsePrompt(request.prompt, request.targetProfile)
        val is3d = spec.perspective == "3d" || spec.perspective == "2.5d"
        val tasks = ArrayList<TaskNode>(12)
        tasks += TaskNode("spec", "validate-game-spec", 100)
        tasks += TaskNode("capabilities", "match-engine-capabilities", 98, listOf("spec"))
        tasks += TaskNode("knowledge", "retrieve-engine-knowledge", 92, listOf("spec", "capabilities"))
        tasks += TaskNode("scene", if (is3d) "build-scene-graph-3d" else "build-scene-2d", 85, listOf("knowledge"))
        tasks += TaskNode("assets", "plan-and-validate-assets", 80, listOf("scene"))
        tasks += TaskNode("controls", "define-input-and-camera", 75, listOf("scene"))
        tasks += TaskNode("gameplay", "assemble-gameplay-systems", 70, listOf("assets", "controls"))
        if (request.includeNpcDesign) {
            tasks += TaskNode("npc", "design-npc-profiles-and-behaviors", 68, listOf("gameplay", "knowledge"))
        }
        tasks += TaskNode("render", "configure-renderer-and-material-budget", 65, listOf("assets", "scene"))
        tasks += TaskNode("optimize", "apply-platform-resource-budgets", 55, listOf("gameplay", "render"))
        tasks += TaskNode("qa", "validate-build-and-runtime", 45, listOf("optimize") + if (request.includeNpcDesign) listOf("npc") else emptyList())
        tasks += TaskNode("export", "export-only-after-qa-pass", 35, listOf("qa"))

        val features = featureMatrix(request.targetPlatforms)
        val limitations = features.filter { it.state != EngineFeatureState3D.AVAILABLE }
            .map { "${it.id}: ${it.note}" }.toMutableList()
        if (request.allowOptionalLocalModel) {
            limitations += "Optional local GGUF inference is available through the CPU-first llama.cpp coordinator, but no model weights are bundled; a compatible user model and device-memory acceptance are required."
        }
        val knowledgeQuery = buildString {
            append(if (is3d) "3D " else "2D ")
            append(spec.genre).append(' ')
            append(request.targetProfile).append(' ')
            append("renderer scene graph mesh material physics assets NPC behavior")
            if ("web" in request.targetPlatforms) append(" WebGL2")
            if ("android" in request.targetPlatforms) append(" Android GLES3 thermal")
        }
        return GameCreationPlan3D(
            spec = spec,
            tasks = tasks,
            features = features,
            limitations = limitations,
            knowledgeContext = core.buildKnowledgeContext(knowledgeQuery, limit = 8)
        )
    }

    private fun featureMatrix(platforms: Set<String>): List<EngineFeature3D> = buildList {
        add(EngineFeature3D("binary-asset-container", EngineFeatureState3D.AVAILABLE, "MGB3 envelope validation is implemented."))
        add(EngineFeature3D("mesh-schema-and-cpu-import", EngineFeatureState3D.AVAILABLE, "MSH1 validation and bounded CPU staging import are implemented."))
        add(EngineFeature3D("scene-graph-and-serialization", EngineFeatureState3D.AVAILABLE, "Bounded scene graph and S3D1 snapshot codec are implemented."))
        add(EngineFeature3D("renderer-command-queue", EngineFeatureState3D.FOUNDATION_ONLY, "Backend-neutral queue and batching exist; no production GPU backend is included yet."))
        add(EngineFeature3D("materials-and-shaders", EngineFeatureState3D.NOT_IMPLEMENTED, "A production material system and shader compiler/backend are not available yet."))
        add(EngineFeature3D("gltf-importer", EngineFeatureState3D.NOT_IMPLEMENTED, "glTF is a documented interchange target, not a completed importer."))
        add(EngineFeature3D("physics-solver-3d", EngineFeatureState3D.NOT_IMPLEMENTED, "Collision/physics integration is not yet implemented in this 3D runtime."))
        add(EngineFeature3D("npc-rules-runtime", EngineFeatureState3D.AVAILABLE, "Deterministic personality-driven decision runtime is available."))
        add(EngineFeature3D("local-llm-inference", EngineFeatureState3D.FOUNDATION_ONLY, "CPU-first llama.cpp JNI runtime and GGUF model management are implemented; real-model inference, offline and low-memory device acceptance remain pending."))
        if ("android" in platforms) {
            add(EngineFeature3D("android-gles3-backend", EngineFeatureState3D.NOT_IMPLEMENTED, "A real Android GLES3 renderer backend still needs implementation and device validation."))
        }
        if ("web" in platforms) {
            add(EngineFeature3D("webgl2-backend", EngineFeatureState3D.NOT_IMPLEMENTED, "A real WebGL2 renderer backend still needs implementation and browser validation."))
        }
    }
}
