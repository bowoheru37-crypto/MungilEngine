package com.example.engine

/**
 * Typed, bounded 3D project brief consumed by LocalAiCore planning.
 *
 * This is a planning contract only. It does not create scene files or execute
 * generated code. All execution remains behind validated engine tools.
 */
data class GameSpec3D(
    val projectId: String,
    val title: String,
    val genre: String,
    val targetPlatforms: Set<String>,
    val targetProfile: String = "android_low",
    val platformProfiles: Map<String, String> = emptyMap(),
    val perspective: String = "3d",
    val camera: String = "third_person",
    val artStyle: String = "stylized",
    val worldScale: Float = 1.0f,
    val targetFps: Int = 30,
    val memoryBudgetMb: Int = 300,
    val maxEntities: Int = 128,
    val maxDrawCalls: Int = 35,
    val maxTrianglesVisible: Int = 150_000,
    val maxTextureDimension: Int = 1024,
    val maxAssetPackBytes: Long = 128L * 1024L * 1024L,
    val networkPolicy: String = "offline_first",
    val requiredFeatures: List<String> = emptyList()
)

data class Game3DValidationResult(
    val valid: Boolean,
    val errors: List<String>,
    val warnings: List<String>
)

data class Game3DPlanResult(
    val validation: Game3DValidationResult,
    val tasks: List<TaskNode>
)

/**
 * Deterministic planning and validation for 3D projects.
 * Model output is treated as untrusted input and must pass this gate.
 */
object Local3DGamePlanner {
    private val supportedPlatforms = setOf("android", "web", "windows", "linux", "macos")
    private val supportedProfiles = setOf(
        "android_ultra_low", "android_low", "android_mid", "android_high",
        "desktop_low", "desktop_mid", "desktop_high",
        "web_low", "web_mid", "web_high"
    )
    private val supportedCameras = setOf(
        "first_person", "third_person", "top_down", "isometric", "fixed", "free"
    )
    private val supportedNetworkPolicies = setOf("offline_first", "online_optional", "online_required")

    fun validate(spec: GameSpec3D): Game3DValidationResult {
        val errors = ArrayList<String>()
        val warnings = ArrayList<String>()

        if (!spec.projectId.matches(Regex("[A-Za-z0-9_-]{1,96}"))) {
            errors.add("projectId must contain 1..96 safe identifier characters.")
        }
        if (spec.title.isBlank() || spec.title.length > 96) {
            errors.add("title must contain 1..96 characters.")
        }
        if (spec.genre.isBlank() || spec.genre.length > 48) {
            errors.add("genre must contain 1..48 characters.")
        }
        if (spec.targetPlatforms.isEmpty() || spec.targetPlatforms.size > 5 ||
            !supportedPlatforms.containsAll(spec.targetPlatforms)) {
            errors.add("targetPlatforms must contain supported platform identifiers.")
        }
        if (spec.targetProfile !in supportedProfiles) {
            errors.add("targetProfile is not supported.")
        }
        if (spec.platformProfiles.size > supportedPlatforms.size ||
            spec.platformProfiles.keys.any { it !in supportedPlatforms || it !in spec.targetPlatforms } ||
            spec.platformProfiles.any { (platform, profile) ->
                profile !in supportedProfiles || when (platform) {
                    "android" -> !profile.startsWith("android_")
                    "web" -> !profile.startsWith("web_")
                    "windows", "linux", "macos" -> !profile.startsWith("desktop_")
                    else -> true
                }
            }) {
            errors.add("platformProfiles must map each target platform to a compatible supported profile.")
        }
        if (spec.perspective != "3d") {
            errors.add("This planner accepts 3D projects only.")
        }
        if (spec.camera !in supportedCameras) {
            errors.add("camera is not supported.")
        }
        if (spec.artStyle.isBlank() || spec.artStyle.length > 64) {
            errors.add("artStyle must contain 1..64 characters.")
        }
        if (!spec.worldScale.isFinite() || spec.worldScale !in 0.001f..100_000f) {
            errors.add("worldScale must be finite and within 0.001..100000.")
        }
        if (spec.targetFps !in 15..120) errors.add("targetFps must be within 15..120.")
        if (spec.memoryBudgetMb !in 64..16_384) errors.add("memoryBudgetMb must be within 64..16384.")
        if (spec.maxEntities !in 1..100_000) errors.add("maxEntities must be within 1..100000.")
        if (spec.maxDrawCalls !in 1..10_000) errors.add("maxDrawCalls must be within 1..10000.")
        if (spec.maxTrianglesVisible !in 1..100_000_000) {
            errors.add("maxTrianglesVisible must be within 1..100000000.")
        }
        if (spec.maxTextureDimension !in 64..16_384 ||
            (spec.maxTextureDimension and (spec.maxTextureDimension - 1)) != 0) {
            errors.add("maxTextureDimension must be a power of two within 64..16384.")
        }
        if (spec.maxAssetPackBytes !in 1_048_576L..(8L * 1024L * 1024L * 1024L)) {
            errors.add("maxAssetPackBytes must be within 1 MiB..8 GiB.")
        }
        if (spec.networkPolicy !in supportedNetworkPolicies) {
            errors.add("networkPolicy is not supported.")
        }
        if (spec.requiredFeatures.size > 64 ||
            spec.requiredFeatures.any { it.isBlank() || it.length > 64 }) {
            errors.add("requiredFeatures exceeds its bounded schema.")
        }

        if (spec.targetProfile == "android_ultra_low" || spec.targetProfile == "android_low") {
            if (spec.targetFps > 60) warnings.add("Low-end Android profile should prefer a 30/60 FPS cap.")
            if (spec.maxTextureDimension > 2048) warnings.add("Large textures may exceed low-end device budgets.")
            if (spec.maxDrawCalls > 100) warnings.add("Draw-call budget is high for a low-end mobile profile.")
            if (spec.maxEntities > 512) warnings.add("Entity budget is high for a low-end mobile profile.")
        }
        if (spec.networkPolicy == "online_required") {
            warnings.add("The exported game will require network access by design.")
        }
        if (spec.targetPlatforms.size > 1 &&
            spec.targetPlatforms.any { it !in spec.platformProfiles }) {
            warnings.add("Generate and validate a separate capability profile for each target platform.")
        }

        return Game3DValidationResult(errors.isEmpty(), errors, warnings)
    }

    fun plan(spec: GameSpec3D): Game3DPlanResult {
        val validation = validate(spec)
        if (!validation.valid) return Game3DPlanResult(validation, emptyList())

        val tasks = listOf(
            TaskNode("3d_requirements", "lock-3d-requirements", 100),
            TaskNode("3d_knowledge", "retrieve-versioned-engine-knowledge", 95, listOf("3d_requirements")),
            TaskNode("3d_profiles", "resolve-platform-capabilities", 90, listOf("3d_requirements")),
            TaskNode("3d_world", "design-world-and-level-blueprint", 85, listOf("3d_knowledge", "3d_profiles")),
            TaskNode("3d_assets", "generate-or-resolve-procedural-assets", 80, listOf("3d_world")),
            TaskNode("3d_materials", "build-material-and-lighting-manifest", 75, listOf("3d_assets", "3d_profiles")),
            TaskNode("3d_scene", "assemble-validated-3d-scene", 70, listOf("3d_world", "3d_assets", "3d_materials")),
            TaskNode("3d_gameplay", "implement-gameplay-and-physics-plan", 65, listOf("3d_scene")),
            TaskNode("3d_compile", "compile-platform-targets", 60, listOf("3d_gameplay", "3d_profiles")),
            TaskNode("3d_smoke", "run-runtime-and-save-smoke-tests", 55, listOf("3d_compile")),
            TaskNode("3d_profile", "measure-frame-memory-network-and-thermal-budgets", 50, listOf("3d_smoke")),
            TaskNode("3d_optimize", "repair-and-revalidate-budget-violations", 45, listOf("3d_profile")),
            TaskNode("3d_package", "package-platform-specific-asset-variants", 40, listOf("3d_optimize"))
        )
        return Game3DPlanResult(validation, tasks)
    }

    fun validateTaskGraph(tasks: List<TaskNode>): List<String> {
        val errors = ArrayList<String>()
        if (tasks.size > MAX_TASKS) return listOf("Task graph exceeds the configured limit.")
        val byId = LinkedHashMap<String, TaskNode>()
        for (task in tasks) {
            if (!task.id.matches(Regex("[A-Za-z0-9_-]{1,96}"))) {
                errors.add("Invalid task id: ${task.id.take(96)}")
                continue
            }
            if (byId.put(task.id, task) != null) errors.add("Duplicate task id: ${task.id}")
            if (task.dependencies.size > MAX_TASKS) errors.add("Too many dependencies for ${task.id}.")
        }
        if (errors.isNotEmpty()) return errors
        for (task in tasks) {
            for (dependency in task.dependencies) {
                if (dependency !in byId) errors.add("Missing dependency $dependency for ${task.id}.")
            }
        }
        if (errors.isNotEmpty()) return errors

        val visiting = HashSet<String>()
        val visited = HashSet<String>()
        fun visit(id: String): Boolean {
            if (id in visiting) return false
            if (id in visited) return true
            visiting.add(id)
            for (dependency in byId.getValue(id).dependencies) {
                if (!visit(dependency)) return false
            }
            visiting.remove(id)
            visited.add(id)
            return true
        }
        for (id in byId.keys) {
            if (!visit(id)) {
                errors.add("Task graph contains a dependency cycle.")
                break
            }
        }
        return errors
    }

    const val MAX_TASKS = 64
}

/** Convenience extension: use the existing deterministic LocalAiCore as planner host. */
fun LocalAiCore.plan3D(spec: GameSpec3D): Game3DPlanResult = Local3DGamePlanner.plan(spec)
