package ai.mungil.engine

import kotlin.math.abs

/**
 * FD Lite v2 ("Satu Frame, Satu Draw, Nol Alokasi"):
 * 5-step deterministic pipeline: Input -> State -> Pose -> Render -> Present.
 */
enum class FdLitePoseId(val id: String, val label: String) {
    IDLE("idle", "Idle"),
    WALK("walk", "Walk"),
    MUAY_THAI_READY("muay_thai_ready", "MuayThaiReady"),
    TAEKWONDO("taekwondo", "Taekwondo"),
    JUMP("jump", "Jump"),
    ATTACK("attack", "Attack"),
    DASH("dash", "Dash"),
    PICKUP("pickup", "Pickup"),
    HURT("hurt", "Hurt"),
    KO("ko", "KO")
}

data class SpriteAtlasRegion(
    val name: String,
    val u0: Float,
    val v0: Float,
    val u1: Float,
    val v1: Float,
    val slotType: String
)

object SpriteAtlas1024 {
    const val ATLAS_SIZE_PX = 1024
    const val COMPRESSION_FORMAT = "ETC2/ASTC 6x6"
    const val LUT_SIZE_DESC = "256x16 LUT"

    val REGIONS: List<SpriteAtlasRegion> = listOf(
        SpriteAtlasRegion("bowo_torso", 0f, 0f, 0.25f, 0.25f, "hero_bone"),
        SpriteAtlasRegion("bowo_cloak", 0.25f, 0f, 0.50f, 0.25f, "spring_bone"),
        SpriteAtlasRegion("bowo_head_normal", 0.50f, 0f, 0.625f, 0.125f, "eyeNormal"),
        SpriteAtlasRegion("bowo_head_smile", 0.625f, 0f, 0.75f, 0.125f, "eyeSmile"),
        SpriteAtlasRegion("bowo_brow_angry", 0.75f, 0f, 0.875f, 0.125f, "browAngry"),
        SpriteAtlasRegion("bowo_mouth_battle", 0.875f, 0f, 1.0f, 0.125f, "mouthBattle"),
        SpriteAtlasRegion("npc_slime", 0f, 0.25f, 0.25f, 0.50f, "npc_8bone"),
        SpriteAtlasRegion("boss_kala", 0.25f, 0.25f, 0.625f, 0.625f, "boss_rig")
    )
}

class FdLiteBatchRing(val capacity: Int = 128) {
    val active = BooleanArray(capacity)
    val kind = IntArray(capacity)
    val x = FloatArray(capacity)
    val y = FloatArray(capacity)
    val w = FloatArray(capacity)
    val h = FloatArray(capacity)
    val rotDeg = FloatArray(capacity)
    var count: Int = 0
        private set

    fun beginFrame() {
        count = 0
    }

    fun pushQuad(k: Int, px: Float, py: Float, pw: Float, ph: Float, rot: Float = 0f): Boolean {
        if (count >= capacity) return false
        val idx = count++
        active[idx] = true
        kind[idx] = k
        x[idx] = px
        y[idx] = py
        w[idx] = pw
        h[idx] = ph
        rotDeg[idx] = rot
        return true
    }
}

data class SkeletonPruneResult(
    val poseId: FdLitePoseId,
    val originalKeys: Int,
    val keptKeys: Int,
    val prunedPercent: Int,
    val skelJson: String
)

object FdLitePipeline {
    const val HERO_BONE_COUNT = 15
    const val NPC_BONE_COUNT = 8
    val PIPELINE_STEPS = listOf("Input", "State", "Pose", "Render", "Present")

    // Pre-allocated 15-bone pose scratchpad (zero allocation during render ticks)
    val scratchHeroPose = FloatArray(HERO_BONE_COUNT)
    val scratchNpcPose = FloatArray(NPC_BONE_COUNT)
    val batchRing = FdLiteBatchRing(128)

    private val POSE_KEYFRAME_A: Map<FdLitePoseId, FloatArray> = mapOf(
        FdLitePoseId.IDLE to floatArrayOf(0f, 1f, -2f, 4f, -4f, 6f, -6f, 2f, -2f, 0f, 0f, -3f, 3f, 0f, -1f),
        FdLitePoseId.WALK to floatArrayOf(4f, 6f, -4f, 24f, -24f, 18f, -18f, 28f, -28f, 12f, -12f, -8f, 8f, 3f, -6f),
        FdLitePoseId.MUAY_THAI_READY to floatArrayOf(-8f, 12f, 8f, -42f, 36f, -18f, 22f, -16f, 26f, 10f, -18f, 4f, -4f, -6f, -14f),
        FdLitePoseId.TAEKWONDO to floatArrayOf(-12f, 15f, -6f, 32f, -38f, -14f, 18f, 86f, -24f, 34f, -14f, 6f, -6f, -8f, -18f),
        FdLitePoseId.JUMP to floatArrayOf(-10f, 8f, -6f, -36f, -32f, 22f, 18f, -30f, 24f, 38f, 18f, -10f, 10f, -4f, -20f),
        FdLitePoseId.ATTACK to floatArrayOf(18f, 22f, 10f, 68f, -30f, 42f, -16f, 18f, -22f, 14f, 12f, 18f, -10f, 8f, -22f),
        FdLitePoseId.DASH to floatArrayOf(26f, 24f, 12f, -48f, -52f, -22f, -24f, 34f, -40f, 20f, -22f, 24f, -18f, 10f, -32f),
        FdLitePoseId.PICKUP to floatArrayOf(22f, 18f, 8f, 44f, 20f, 28f, 12f, 20f, 16f, 34f, 28f, 12f, -8f, 4f, -10f),
        FdLitePoseId.HURT to floatArrayOf(-20f, -14f, -12f, -28f, 28f, -18f, 18f, -14f, 14f, 12f, -12f, -14f, 14f, -10f, -12f),
        FdLitePoseId.KO to floatArrayOf(-76f, -18f, -12f, -64f, 64f, -24f, 24f, -18f, 18f, 10f, -10f, -20f, 20f, -12f, -40f)
    )

    private val POSE_KEYFRAME_B: Map<FdLitePoseId, FloatArray> = mapOf(
        FdLitePoseId.IDLE to floatArrayOf(0f, -1f, 2f, -4f, 4f, -6f, 6f, -2f, 2f, 0f, 0f, 3f, -3f, 0f, -3f),
        FdLitePoseId.WALK to floatArrayOf(-4f, -6f, 4f, -24f, 24f, -18f, 18f, -28f, 28f, -12f, 12f, 8f, -8f, -3f, -10f),
        FdLitePoseId.MUAY_THAI_READY to floatArrayOf(-4f, 8f, 12f, -36f, 42f, -22f, 26f, -28f, 34f, 14f, -14f, 6f, -6f, -4f, -18f),
        FdLitePoseId.TAEKWONDO to floatArrayOf(-6f, 10f, -2f, 22f, -28f, -10f, 14f, 96f, -18f, 42f, -10f, 8f, -8f, -4f, -24f),
        FdLitePoseId.JUMP to floatArrayOf(-6f, 4f, -2f, -28f, -24f, 18f, 14f, -22f, 18f, 30f, 14f, -6f, 6f, -2f, -26f),
        FdLitePoseId.ATTACK to floatArrayOf(24f, 28f, 14f, 84f, -36f, 52f, -20f, 22f, -26f, 18f, 16f, 22f, -14f, 12f, -28f),
        FdLitePoseId.DASH to floatArrayOf(30f, 28f, 16f, -54f, -58f, -26f, -28f, 38f, -44f, 24f, -26f, 28f, -22f, 14f, -38f),
        FdLitePoseId.PICKUP to floatArrayOf(14f, 12f, 4f, 56f, 14f, 36f, 8f, 12f, 10f, 22f, 18f, 8f, -4f, 2f, -6f),
        FdLitePoseId.HURT to floatArrayOf(-12f, -8f, -6f, -18f, 18f, -12f, 12f, -8f, 8f, 6f, -6f, -8f, 8f, -6f, -8f),
        FdLitePoseId.KO to floatArrayOf(-82f, -18f, -12f, -68f, 68f, -24f, 24f, -18f, 18f, 10f, -10f, -20f, 20f, -12f, -44f)
    )

    fun easeInOut(t: Float): Float {
        val c = t.coerceIn(0f, 1f)
        return c * c * (3f - 2f * c)
    }

    fun blendPose(poseId: FdLitePoseId, normalizedPhase: Float, out: FloatArray = scratchHeroPose): FloatArray {
        val a = POSE_KEYFRAME_A[poseId] ?: POSE_KEYFRAME_A.getValue(FdLitePoseId.IDLE)
        val b = POSE_KEYFRAME_B[poseId] ?: POSE_KEYFRAME_B.getValue(FdLitePoseId.IDLE)
        val w = easeInOut(normalizedPhase)
        val limit = minOf(out.size, a.size)
        for (i in 0 until limit) {
            out[i] = a[i] + (b[i] - a[i]) * w
        }
        return out
    }

    fun selectFaceAttachmentSlot(poseId: FdLitePoseId): String = when (poseId) {
        FdLitePoseId.ATTACK, FdLitePoseId.MUAY_THAI_READY, FdLitePoseId.TAEKWONDO -> "mouthBattle"
        FdLitePoseId.HURT, FdLitePoseId.KO -> "browAngry"
        FdLitePoseId.PICKUP -> "eyeSmile"
        else -> "eyeNormal"
    }

    fun fromCharacterAnimState(state: CharacterAnimState): FdLitePoseId = when (state) {
        CharacterAnimState.IDLE -> FdLitePoseId.IDLE
        CharacterAnimState.WALK -> FdLitePoseId.WALK
        CharacterAnimState.JUMP -> FdLitePoseId.JUMP
        CharacterAnimState.FALL -> FdLitePoseId.JUMP
        CharacterAnimState.ATTACK -> FdLitePoseId.ATTACK
        CharacterAnimState.DASH -> FdLitePoseId.DASH
        CharacterAnimState.HURT -> FdLitePoseId.HURT
        CharacterAnimState.KO -> FdLitePoseId.KO
    }

    /**
     * Prunes flat redundant Bezier keyframes so exported FD-Lite / Rive / DragonBones rigs stay tiny for Itel A70.
     */
    fun pruneSkeletonKeyframes(
        poseId: FdLitePoseId,
        rawFrames: Int = 24,
        toleranceDeg: Float = 1.25f
    ): SkeletonPruneResult {
        val a = POSE_KEYFRAME_A[poseId] ?: POSE_KEYFRAME_A.getValue(FdLitePoseId.IDLE)
        val b = POSE_KEYFRAME_B[poseId] ?: POSE_KEYFRAME_B.getValue(FdLitePoseId.IDLE)
        var kept = 2 // Start and end keyframes always retained
        var lastKeptVal = a[0]
        for (f in 1 until rawFrames - 1) {
            val t = f.toFloat() / (rawFrames - 1)
            val blended = a[0] + (b[0] - a[0]) * easeInOut(t)
            if (abs(blended - lastKeptVal) >= toleranceDeg) {
                kept++
                lastKeptVal = blended
            }
        }
        val prunedPct = (((rawFrames - kept).toFloat() / rawFrames.coerceAtLeast(1)) * 100f).toInt().coerceIn(0, 95)
        val json = """{"format":"fd-lite-v2","pose":"${poseId.id}","bones":$HERO_BONE_COUNT,"atlas":"${SpriteAtlas1024.ATLAS_SIZE_PX}x${SpriteAtlas1024.ATLAS_SIZE_PX} ${SpriteAtlas1024.COMPRESSION_FORMAT}","attachment":"${selectFaceAttachmentSlot(poseId)}","rawKeys":$rawFrames,"prunedKeys":$kept,"savedPct":$prunedPct}"""
        return SkeletonPruneResult(
            poseId = poseId,
            originalKeys = rawFrames,
            keptKeys = kept,
            prunedPercent = prunedPct,
            skelJson = json
        )
    }
}
