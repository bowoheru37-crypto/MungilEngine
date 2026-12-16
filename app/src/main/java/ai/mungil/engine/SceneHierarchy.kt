package ai.mungil.engine

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

data class PhysicsPresetSpec(
    val id: PhysicsPresetId,
    val label: String,
    val desc: String,
    val config: EntityPhysicsProps
)

object SceneHierarchy {

    const val MAX_SCENE_ENTITIES = 256
    private val idSequence = java.util.concurrent.atomic.AtomicLong(0L)

    fun createUniqueId(prefix: String, entities: List<SceneEntityNode>): String {
        require(prefix.matches(Regex("[a-z][a-z0-9_]{0,31}"))) { "Invalid scene entity ID prefix." }
        while (true) {
            val candidate = "${prefix}_${idSequence.incrementAndGet().toString(36)}"
            if (entities.none { it.id == candidate }) return candidate
        }
    }

    fun appendEntity(entities: List<SceneEntityNode>, entity: SceneEntityNode): List<SceneEntityNode>? {
        if (
            entities.size >= MAX_SCENE_ENTITIES ||
            entities.any { it.id == entity.id } ||
            entity.id.isBlank() || entity.id.length > 64 ||
            entity.name.isBlank() || entity.name.length > 80 ||
            entity.kind.isBlank() || entity.kind.length > 24 ||
            entity.parentId != null || entity.children.isNotEmpty() ||
            !entity.x.isFinite() || !entity.y.isFinite() ||
            !entity.scaleX.isFinite() || !entity.scaleY.isFinite() ||
            entity.scaleX !in 0.01f..10f || entity.scaleY !in 0.01f..10f ||
            !entity.rotationDeg.isFinite() ||
            !entity.collider.width.isFinite() || entity.collider.width <= 0f ||
            !entity.collider.height.isFinite() || entity.collider.height <= 0f ||
            !entity.collider.radius.isFinite() || entity.collider.radius <= 0f ||
            entity.collider.polygonPoints.size > 16 ||
            entity.collider.polygonPoints.any { !it.first.isFinite() || !it.second.isFinite() }
        ) return null
        return entities + entity
    }

    val PHYSICS_PRESETS: Map<PhysicsPresetId, PhysicsPresetSpec> = mapOf(
        PhysicsPresetId.NORMAL to PhysicsPresetSpec(PhysicsPresetId.NORMAL, "NORMAL", "Balanced hero gravity & friction", EntityPhysicsProps(PhysicsPresetId.NORMAL, 1f, 0.6f, 0.2f, 1f, 0.08f, false, false)),
        PhysicsPresetId.BOUNCY to PhysicsPresetSpec(PhysicsPresetId.BOUNCY, "BOUNCY", "High restitution spring bounce", EntityPhysicsProps(PhysicsPresetId.BOUNCY, 0.8f, 0.35f, 0.88f, 0.9f, 0.04f, false, false)),
        PhysicsPresetId.HEAVY to PhysicsPresetSpec(PhysicsPresetId.HEAVY, "HEAVY", "Armored boss inertia & low bounce", EntityPhysicsProps(PhysicsPresetId.HEAVY, 4.5f, 0.85f, 0.05f, 1.4f, 0.2f, false, false)),
        PhysicsPresetId.GHOST to PhysicsPresetSpec(PhysicsPresetId.GHOST, "GHOST", "Sensor trigger pass-through", EntityPhysicsProps(PhysicsPresetId.GHOST, 0.2f, 0.05f, 0f, 0f, 0.02f, true, false)),
        PhysicsPresetId.SLIPPERY to PhysicsPresetSpec(PhysicsPresetId.SLIPPERY, "SLIPPERY", "Low ice friction glide", EntityPhysicsProps(PhysicsPresetId.SLIPPERY, 1f, 0.08f, 0.15f, 1f, 0.01f, false, false)),
        PhysicsPresetId.BALL to PhysicsPresetSpec(PhysicsPresetId.BALL, "BALL", "Continuous collision detection projectile", EntityPhysicsProps(PhysicsPresetId.BALL, 0.6f, 0.2f, 0.72f, 0.75f, 0.02f, false, true))
    )

    fun createDefaultSceneEntities(level: Int = 1): List<SceneEntityNode> = listOf(
        SceneEntityNode("ent_bowo", "Bowo Guardian", "player", x = 90f, y = 148f, collider = ColliderShapeSpec(ColliderShapeKind.BOX, 32f, 44f, 20f)),
        SceneEntityNode("ent_luma", "Luma Companion", "companion", x = 58f, y = 110f, physics = PHYSICS_PRESETS.getValue(PhysicsPresetId.GHOST).config, collider = ColliderShapeSpec(ColliderShapeKind.CIRCLE, 24f, 24f, 13f)),
        SceneEntityNode("ent_enemy_1", if (level == 3) "Boss Kala" else "Shadow Slime", "enemy", x = 236f, y = 148f, physics = PHYSICS_PRESETS.getValue(if (level == 3) PhysicsPresetId.HEAVY else PhysicsPresetId.BOUNCY).config, collider = ColliderShapeSpec(ColliderShapeKind.CIRCLE, 36f, 36f, if (level == 3) 26f else 18f)),
        SceneEntityNode("ent_shard_1", "Light Shard #1", "pickup", x = 165f, y = 92f, physics = PHYSICS_PRESETS.getValue(PhysicsPresetId.GHOST).config, collider = ColliderShapeSpec(ColliderShapeKind.POLYGON, 24f, 24f, 14f)),
        SceneEntityNode("ent_platform_1", "Stone Bridge", "platform", x = 180f, y = 196f, physics = PHYSICS_PRESETS.getValue(PhysicsPresetId.HEAVY).config, collider = ColliderShapeSpec(ColliderShapeKind.BOX, 240f, 22f, 20f))
    )

    fun groupEntitiesIntoContainer(
        entities: List<SceneEntityNode>,
        selectedIds: List<String>,
        containerName: String = "Group Container"
    ): Pair<List<SceneEntityNode>, String?> {
        if (entities.size >= MAX_SCENE_ENTITIES || entities.map { it.id }.distinct().size != entities.size) {
            return entities to null
        }
        val requestedIds = selectedIds.toSet()
        if (requestedIds.size < 2 || requestedIds.size != selectedIds.size) return entities to null
        val valid = entities.filter { it.id in requestedIds }
        if (
            valid.size != requestedIds.size ||
            valid.any {
                it.kind == "container" || it.parentId != null ||
                !it.x.isFinite() || !it.y.isFinite() ||
                !it.scaleX.isFinite() || !it.scaleY.isFinite() ||
                it.scaleX <= 0f || it.scaleY <= 0f ||
                !it.rotationDeg.isFinite()
            }
        ) return entities to null
        val cx = valid.map { it.x }.average().toFloat()
        val cy = valid.map { it.y }.average().toFloat()
        val containerId = createUniqueId("grp", entities)
        val container = SceneEntityNode(
            id = containerId,
            name = containerName.trim().take(80).ifBlank { "Group Container" },
            kind = "container",
            children = valid.map { it.id },
            x = cx,
            y = cy,
            collider = ColliderShapeSpec(ColliderShapeKind.BOX, 90f, 64f, 40f)
        )
        val updated = entities.map { node ->
            if (node.id in selectedIds && node.kind != "container") {
                node.copy(
                    parentId = containerId,
                    localX = node.x - cx,
                    localY = node.y - cy,
                    localScaleX = node.scaleX,
                    localScaleY = node.scaleY,
                    localRotationDeg = node.rotationDeg
                )
            } else node
        } + container
        return updated to containerId
    }

    fun ungroupContainer(entities: List<SceneEntityNode>, containerId: String): List<SceneEntityNode> {
        val container = entities.firstOrNull { it.id == containerId && it.kind == "container" }
            ?: return entities
        if (container.children.any { childId -> entities.none { it.id == childId && it.parentId == containerId } }) {
            return entities
        }
        return entities.filter { it.id != containerId }.map { node ->
            if (node.parentId == containerId) {
                node.copy(
                    parentId = null,
                    localX = 0f,
                    localY = 0f,
                    localScaleX = 1f,
                    localScaleY = 1f,
                    localRotationDeg = 0f
                )
            } else node
        }
    }

    fun updateEntityTransform(
        entities: List<SceneEntityNode>,
        id: String,
        newX: Float? = null,
        newY: Float? = null,
        newScaleX: Float? = null,
        newScaleY: Float? = null,
        newRotDeg: Float? = null
    ): List<SceneEntityNode> {
        val target = entities.find { it.id == id } ?: return entities
        val tx = (newX?.takeIf { it.isFinite() } ?: target.x.takeIf { it.isFinite() } ?: 10f).coerceIn(10f, 350f)
        val ty = (newY?.takeIf { it.isFinite() } ?: target.y.takeIf { it.isFinite() } ?: 10f).coerceIn(10f, 230f)
        val tsx = (newScaleX?.takeIf { it.isFinite() } ?: target.scaleX.takeIf { it.isFinite() } ?: 1f).coerceIn(0.4f, 2.5f)
        val tsy = (newScaleY?.takeIf { it.isFinite() } ?: target.scaleY.takeIf { it.isFinite() } ?: 1f).coerceIn(0.4f, 2.5f)
        val trot = newRotDeg?.takeIf { it.isFinite() } ?: target.rotationDeg.takeIf { it.isFinite() } ?: 0f

        if (target.parentId != null) {
            val parent = entities.firstOrNull { it.id == target.parentId && it.kind == "container" }
                ?: return entities
            val parentScaleX = parent.scaleX.takeIf { it.isFinite() && abs(it) > 0.0001f } ?: return entities
            val parentScaleY = parent.scaleY.takeIf { it.isFinite() && abs(it) > 0.0001f } ?: return entities
            val parentRotation = parent.rotationDeg.takeIf { it.isFinite() } ?: return entities
            val dx = tx - parent.x
            val dy = ty - parent.y
            val rad = (parentRotation * PI.toFloat()) / 180f
            val cosA = cos(rad)
            val sinA = sin(rad)
            val localX = (dx * cosA + dy * sinA) / parentScaleX
            val localY = (-dx * sinA + dy * cosA) / parentScaleY
            if (!localX.isFinite() || !localY.isFinite()) return entities
            return entities.map { node ->
                if (node.id != id) node
                else node.copy(
                    x = tx, y = ty, scaleX = tsx, scaleY = tsy, rotationDeg = trot,
                    localX = localX, localY = localY,
                    localScaleX = tsx / parentScaleX,
                    localScaleY = tsy / parentScaleY,
                    localRotationDeg = trot - parentRotation
                )
            }
        }

        return entities.map { node ->
            when {
                node.id == id -> node.copy(x = tx, y = ty, scaleX = tsx, scaleY = tsy, rotationDeg = trot)
                node.parentId == id -> {
                    val rad = (trot * PI.toFloat()) / 180f
                    val cosA = cos(rad)
                    val sinA = sin(rad)
                    val lx = node.localX * tsx
                    val ly = node.localY * tsy
                    val wx = (tx + lx * cosA - ly * sinA).coerceIn(10f, 350f)
                    val wy = (ty + lx * sinA + ly * cosA).coerceIn(10f, 230f)
                    node.copy(
                        x = wx,
                        y = wy,
                        scaleX = node.localScaleX * tsx,
                        scaleY = node.localScaleY * tsy,
                        rotationDeg = node.localRotationDeg + trot
                    )
                }
                else -> node
            }
        }
    }

    fun applyPhysicsPreset(entities: List<SceneEntityNode>, id: String, presetId: PhysicsPresetId): List<SceneEntityNode> {
        val preset = PHYSICS_PRESETS[presetId] ?: return entities
        return entities.map { if (it.id == id) it.copy(physics = preset.config) else it }
    }

    fun updateEntityCollider(
        entities: List<SceneEntityNode>,
        id: String,
        kind: ColliderShapeKind? = null,
        width: Float? = null,
        height: Float? = null,
        radius: Float? = null
    ): List<SceneEntityNode> {
        return entities.map { node ->
            if (node.id != id) node
            else node.copy(
                collider = node.collider.copy(
                    kind = kind ?: node.collider.kind,
                    width = (width?.takeIf { it.isFinite() } ?: node.collider.width.takeIf { it.isFinite() } ?: 32f).coerceIn(12f, 280f),
                    height = (height?.takeIf { it.isFinite() } ?: node.collider.height.takeIf { it.isFinite() } ?: 32f).coerceIn(12f, 180f),
                    radius = (radius?.takeIf { it.isFinite() } ?: node.collider.radius.takeIf { it.isFinite() } ?: 16f).coerceIn(8f, 96f)
                )
            )
        }
    }

    fun detectEntityOverlaps(entities: List<SceneEntityNode>): List<CollisionOverlapInfo> {
        val active = entities.filter { it.visible && it.kind != "container" }
        val results = mutableListOf<CollisionOverlapInfo>()
        for (i in active.indices) {
            for (j in i + 1 until active.size) {
                val a = active[i]
                val b = active[j]
                val scaleAX = abs(a.scaleX).takeIf { it.isFinite() } ?: 0f
                val scaleAY = abs(a.scaleY).takeIf { it.isFinite() } ?: 0f
                val scaleBX = abs(b.scaleX).takeIf { it.isFinite() } ?: 0f
                val scaleBY = abs(b.scaleY).takeIf { it.isFinite() } ?: 0f
                val aw = (if (a.collider.kind == ColliderShapeKind.CIRCLE) a.collider.radius * 2f else a.collider.width) * scaleAX
                val ah = (if (a.collider.kind == ColliderShapeKind.CIRCLE) a.collider.radius * 2f else a.collider.height) * scaleAY
                val bw = (if (b.collider.kind == ColliderShapeKind.CIRCLE) b.collider.radius * 2f else b.collider.width) * scaleBX
                val bh = (if (b.collider.kind == ColliderShapeKind.CIRCLE) b.collider.radius * 2f else b.collider.height) * scaleBY

                val pen: Float
                val near: Boolean
                if (a.collider.kind == ColliderShapeKind.CIRCLE && b.collider.kind == ColliderShapeKind.CIRCLE) {
                    val dist = hypot(a.x - b.x, a.y - b.y)
                    val radiusA = a.collider.radius * max(scaleAX, scaleAY)
                    val radiusB = b.collider.radius * max(scaleBX, scaleBY)
                    val sumR = radiusA + radiusB
                    pen = sumR - dist
                    near = pen <= 0f && pen >= -8f
                } else {
                    val dx = abs(a.x - b.x)
                    val dy = abs(a.y - b.y)
                    val px = (aw + bw) * 0.5f - dx
                    val py = (ah + bh) * 0.5f - dy
                    pen = min(px, py)
                    near = pen <= 0f && pen >= -8f
                }
                if (pen > 0f || near) {
                    results.add(
                        CollisionOverlapInfo(
                            aId = a.id,
                            aName = a.name,
                            bId = b.id,
                            bName = b.name,
                            penetrationPx = max(0f, pen),
                            isTriggerOverlap = a.physics.isTrigger || b.physics.isTrigger,
                            near = near
                        )
                    )
                }
            }
        }
        return results
    }

    /**
     * Converts editor entities into parent-before-child S3D1 records so
     * SceneGraph3D and SceneSerializationCodec share one canonical hierarchy.
     */
    fun toSceneNodeRecords(entities: List<SceneEntityNode>): List<SceneNodeRecord> {
        if (entities.isEmpty()) return emptyList()
        val ordered = ArrayList<SceneEntityNode>(entities.size)
        val addedIds = HashSet<String>(entities.size)
        val remaining = ArrayList(entities)
        var progress = true
        while (remaining.isNotEmpty() && progress) {
            progress = false
            val iter = remaining.iterator()
            while (iter.hasNext()) {
                val node = iter.next()
                val parentReady = node.parentId == null || node.parentId in addedIds
                if (parentReady) {
                    ordered.add(node)
                    addedIds.add(node.id)
                    iter.remove()
                    progress = true
                }
            }
        }
        return ordered.map { node ->
            val isChild = node.parentId != null
            val px = if (isChild) node.localX else node.x
            val py = if (isChild) node.localY else node.y
            val sx = (if (isChild) node.localScaleX else node.scaleX).coerceIn(0.01f, 100f)
            val sy = (if (isChild) node.localScaleY else node.scaleY).coerceIn(0.01f, 100f)
            val rotDeg = if (isChild) node.localRotationDeg else node.rotationDeg
            val halfRad = ((rotDeg * PI.toFloat()) / 180f) * 0.5f
            SceneNodeRecord(
                id = node.id,
                name = node.name.trim().take(96).ifBlank { node.id },
                parentId = node.parentId,
                px = if (px.isFinite()) px else 0f,
                py = if (py.isFinite()) py else 0f,
                pz = 0f,
                qx = 0f,
                qy = 0f,
                qz = sin(halfRad),
                qw = cos(halfRad),
                sx = if (sx.isFinite()) sx else 1f,
                sy = if (sy.isFinite()) sy else 1f,
                sz = 1f
            )
        }
    }

    /** Materializes a live SceneGraph3D instance with updated world matrices. */
    fun toSceneGraph3D(entities: List<SceneEntityNode>, capacity: Int = 512): SceneGraph3D? {
        val records = toSceneNodeRecords(entities)
        if (records.size > capacity) return null
        val graph = SceneGraph3D(capacity)
        for (rec in records) {
            val local = Transform3D(
                position = Vec3f(rec.px, rec.py, rec.pz),
                rotation = Quaternionf(rec.qx, rec.qy, rec.qz, rec.qw).normalize(),
                scale = Vec3f(rec.sx, rec.sy, rec.sz)
            )
            if (!graph.addNode(rec.id, rec.name, rec.parentId, local)) return null
        }
        return if (graph.updateWorldTransforms()) graph else null
    }

    fun exportSceneS3d1(entities: List<SceneEntityNode>): ByteArray? {
        val records = toSceneNodeRecords(entities)
        return SceneSerializationCodec.encode(records)
    }

    fun importSceneS3d1(bytes: ByteArray): Pair<List<SceneEntityNode>?, String> {
        val decoded = SceneSerializationCodec.decode(bytes)
        val records = decoded.nodes
        if (!decoded.valid || records == null) {
            return null to (decoded.error ?: "Invalid S3D1 scene payload.")
        }
        val childrenByParent = HashMap<String, MutableList<String>>()
        for (rec in records) {
            val pid = rec.parentId ?: continue
            childrenByParent.getOrPut(pid) { mutableListOf() }.add(rec.id)
        }
        val byId = HashMap<String, SceneEntityNode>(records.size)
        val result = ArrayList<SceneEntityNode>(records.size)
        for (rec in records) {
            val deg = (kotlin.math.atan2(2f * (rec.qw * rec.qz + rec.qx * rec.qy), 1f - 2f * (rec.qy * rec.qy + rec.qz * rec.qz)) * 180f / PI.toFloat())
            val kids = childrenByParent[rec.id].orEmpty()
            val parent = rec.parentId?.let { byId[it] }
            val node = if (parent == null) {
                SceneEntityNode(
                    id = rec.id,
                    name = rec.name,
                    kind = if (kids.isNotEmpty()) "container" else "entity",
                    parentId = null,
                    children = kids,
                    x = rec.px.coerceIn(10f, 350f),
                    y = rec.py.coerceIn(10f, 230f),
                    scaleX = rec.sx.coerceIn(0.4f, 2.5f),
                    scaleY = rec.sy.coerceIn(0.4f, 2.5f),
                    rotationDeg = deg
                )
            } else {
                val rad = (parent.rotationDeg * PI.toFloat()) / 180f
                val cosA = cos(rad)
                val sinA = sin(rad)
                val lx = rec.px * parent.scaleX
                val ly = rec.py * parent.scaleY
                val wx = (parent.x + lx * cosA - ly * sinA).coerceIn(10f, 350f)
                val wy = (parent.y + lx * sinA + ly * cosA).coerceIn(10f, 230f)
                SceneEntityNode(
                    id = rec.id,
                    name = rec.name,
                    kind = "entity",
                    parentId = rec.parentId,
                    children = kids,
                    x = wx,
                    y = wy,
                    localX = rec.px,
                    localY = rec.py,
                    scaleX = (rec.sx * parent.scaleX).coerceIn(0.4f, 2.5f),
                    scaleY = (rec.sy * parent.scaleY).coerceIn(0.4f, 2.5f),
                    localScaleX = rec.sx,
                    localScaleY = rec.sy,
                    rotationDeg = parent.rotationDeg + deg,
                    localRotationDeg = deg
                )
            }
            byId[node.id] = node
            result.add(node)
        }
        return result to "Decoded ${result.size} nodes from verified S3D1 snapshot."
    }
}

// Qolbu Arena AI Simulation (Solo Utility AI / Co-Play Companion / VS Boss Kala Adaptif)
data class ArenaActor(
    var x: Float,
    var y: Float,
    var hp: Int,
    var maxHp: Int,
    var fsm: String = "idle",
    var name: String = "Bowo",
    var attackCd: Float = 0f,
    var dashCd: Float = 0f,
    var invuln: Float = 0f
)

data class ArenaEnemy(
    val id: String,
    val name: String,
    var x: Float,
    var y: Float,
    var hp: Int,
    var maxHp: Int,
    val isBoss: Boolean = false,
    var phase: Int = 1,
    var dead: Boolean = false,
    var hurtFlash: Float = 0f,
    var telegraph: Float = 0f,
    var cooldown: Float = 1.2f
)

data class ArenaItem(
    val id: String,
    val kind: String,
    val x: Float,
    val y: Float,
    var collected: Boolean = false
)

class ArenaWorld(
    var mode: ArenaMode,
    var difficulty: ArenaDifficulty = ArenaDifficulty.NORMAL,
    var autoDifficulty: Boolean = true
) {
    var player = ArenaActor(92f, 130f, 100, 100, "idle", "Bowo")
    var companion = ArenaActor(62f, 112f, 100, 100, "idle", "Qolbu")
    var companionReviveLeft = 1
    var enemies = mutableListOf<ArenaEnemy>()
    var items = mutableListOf<ArenaItem>()
    var score = 0
    var status = "playing"
    var aiThinkText = "Scanning arena..."
    var adaptiveRule = "Balanced pattern"
    var lastPlayerMoves = mutableListOf<String>()
    var logText = "Arena Qolbu aktif!"
    var hitFlashTimer = 0f
    var aiPath = mutableListOf<Pair<Float, Float>>()
    private var aiAccum = 0f

    fun step(
        dt: Float,
        moveX: Float,
        moveY: Float,
        coachDirective: ArenaCoachDirective,
        companionOrder: ArenaCompanionOrder,
        speedMul: Int
    ) {
        if (status != "playing") return
        val stepDt = fastClampDt(dt) * speedMul
        hitFlashTimer = max(0f, hitFlashTimer - stepDt)
        player.attackCd = max(0f, player.attackCd - stepDt)
        player.dashCd = max(0f, player.dashCd - stepDt)
        player.invuln = max(0f, player.invuln - stepDt)

        var mx = moveX
        var my = moveY
        if (mode == ArenaMode.SOLO) {
            val targetItem = items.firstOrNull { !it.collected }
            val targetEnemy = enemies.firstOrNull { !it.dead }
            val goal = when {
                player.hp < 45 && targetItem?.kind == "potion" -> targetItem.x to targetItem.y
                coachDirective == ArenaCoachDirective.FARMING && targetItem != null -> targetItem.x to targetItem.y
                coachDirective == ArenaCoachDirective.BERTAHAN && targetEnemy != null -> (player.x - (targetEnemy.x - player.x)) to player.y
                targetEnemy != null -> targetEnemy.x to targetEnemy.y
                else -> 180f to 120f
            }
            val dx = goal.first - player.x
            val dy = goal.second - player.y
            val dist = hypot(dx, dy).coerceAtLeast(1f)
            mx = if (dist > 14f) dx / dist else 0f
            my = if (dist > 14f) dy / dist else 0f
            aiPath.clear()
            aiPath.add(player.x to player.y)
            aiPath.add(goal)
            if (targetEnemy != null && hypot(targetEnemy.x - player.x, targetEnemy.y - player.y) < 42f && player.attackCd <= 0f) {
                triggerPlayerAction("attack")
            }
        }

        val speed = 118f
        val nextX = (player.x + mx * speed * stepDt).coerceIn(24f, 336f)
        val nextY = (player.y + my * speed * stepDt).coerceIn(24f, 216f)
        if (isValidMove(player.x, player.y, nextX, nextY)) {
            player.x = nextX
            player.y = nextY
        }
        player.fsm = if (player.attackCd > 0.15f) "attack" else if (abs(mx) + abs(my) > 0.1f) "walk" else "idle"

        for (it in items) {
            if (!it.collected && hypot(it.x - player.x, it.y - player.y) < 20f) {
                it.collected = true
                if (it.kind == "potion") {
                    player.hp = min(player.maxHp, player.hp + 25)
                    logText = "Potion diambil (+25 HP)"
                } else {
                    score += 100
                    logText = "Relic Coin (+100)"
                }
            }
        }

        aiAccum += stepDt
        if (aiAccum >= 1f / 15f) {
            aiAccum = 0f
            val aliveEnemy = enemies.firstOrNull { !it.dead }
            if (mode == ArenaMode.COPLAY && aliveEnemy != null) {
                val tx: Float
                val ty: Float
                when (companionOrder) {
                    ArenaCompanionOrder.SERANG -> {
                        tx = aliveEnemy.x; ty = aliveEnemy.y
                        if (hypot(tx - companion.x, ty - companion.y) < 34f) {
                            aliveEnemy.hp = max(0, aliveEnemy.hp - 6)
                            aliveEnemy.hurtFlash = 0.14f
                            if (aliveEnemy.hp == 0) { aliveEnemy.dead = true; score += 150 }
                        }
                        aiThinkText = "Qolbu attacking ${aliveEnemy.name}"
                    }
                    ArenaCompanionOrder.HEAL -> {
                        tx = player.x - 24f; ty = player.y - 12f
                        if (player.hp < player.maxHp) {
                            player.hp = min(player.maxHp, player.hp + 4)
                            aiThinkText = "Qolbu healing Bowo"
                        } else {
                            aiThinkText = "Qolbu guarding Bowo"
                        }
                    }
                    else -> {
                        tx = player.x - 28f; ty = player.y - 16f
                        aiThinkText = "Qolbu formation: ${companionOrder.label}"
                    }
                }
                val dx = tx - companion.x
                val dy = ty - companion.y
                val d = hypot(dx, dy).coerceAtLeast(1f)
                companion.x = (companion.x + (dx / d) * 14f).coerceIn(22f, 338f)
                companion.y = (companion.y + (dy / d) * 14f).coerceIn(22f, 218f)
                if (player.hp < 40 && player.hp > 0) {
                    player.hp = min(player.maxHp, player.hp + 15)
                    logText = "Qolbu Auto-Heal darurat (+15 HP)!"
                }
            } else if (mode == ArenaMode.SOLO) {
                aiThinkText = "Solo Utility AI [${coachDirective.label}]"
            } else if (mode == ArenaMode.VS) {
                val attackSpam = lastPlayerMoves.count { it == "Attack" }
                adaptiveRule = when {
                    attackSpam >= 4 -> "Counter-Dash: Player sering Attack -> Boss Kala jaga jarak!"
                    autoDifficulty && player.hp > 80 -> "Adaptive Enrage: HP Bowo tinggi -> Boss cepat!"
                    else -> "Reading 10 last player moves (${lastPlayerMoves.size}/10)"
                }
                aiThinkText = "Boss Kala reading player pattern"
            }
        }

        for (e in enemies) {
            if (e.dead) continue
            e.hurtFlash = max(0f, e.hurtFlash - stepDt)
            e.cooldown -= stepDt
            val dx = player.x - e.x
            val dy = player.y - e.y
            val dist = hypot(dx, dy).coerceAtLeast(1f)
            val spd = (if (e.isBoss) 56f else 42f) * when (difficulty) {
                ArenaDifficulty.EASY -> 0.8f
                ArenaDifficulty.HARD -> 1.25f
                else -> 1f
            }
            if (dist > 26f) {
                e.x = (e.x + (dx / dist) * spd * stepDt).coerceIn(24f, 336f)
                e.y = (e.y + (dy / dist) * spd * stepDt).coerceIn(24f, 216f)
            }
            e.telegraph = if (e.cooldown < 0.45f && dist < 52f) 1f else 0f
            if (e.cooldown <= 0f) {
                e.cooldown = if (e.isBoss) 1.3f else 1.7f
                if (dist < 42f && player.invuln <= 0f) {
                    val dmg = if (e.isBoss) 16 else 10
                    player.hp = max(0, player.hp - dmg)
                    player.invuln = 0.65f
                    hitFlashTimer = 0.14f
                    logText = "${e.name} menyerang (-$dmg HP)"
                    if (player.hp <= 0) {
                        if (mode == ArenaMode.COPLAY && companionReviveLeft > 0) {
                            companionReviveLeft--
                            player.hp = 60
                            logText = "Qolbu Revive aktif! HP dipulihkan ke 60."
                        } else {
                            status = "gameover"
                            logText = "Bowo tumbang di Arena."
                        }
                    }
                }
            }
        }
        if (enemies.all { it.dead }) {
            status = "victory"
            score += 300
            logText = "Semua lawan Arena dikalahkan (+300)!"
        }
    }

    fun triggerPlayerAction(action: String): Boolean {
        if (status != "playing") return false
        lastPlayerMoves.add(action.replaceFirstChar { it.uppercase() })
        if (lastPlayerMoves.size > 10) lastPlayerMoves.removeAt(0)
        return when (action) {
            "attack" -> {
                if (player.attackCd > 0f) return false
                player.attackCd = 0.36f
                var hitAny = false
                for (e in enemies) {
                    if (!e.dead && hypot(e.x - player.x, e.y - player.y) < 48f) {
                        e.hp = max(0, e.hp - 22)
                        e.hurtFlash = 0.18f
                        hitAny = true
                        if (e.hp == 0) {
                            e.dead = true
                            score += if (e.isBoss) 400 else 120
                        } else if (e.isBoss) {
                            e.phase = if (e.hp <= e.maxHp * 0.34f) 3 else if (e.hp <= e.maxHp * 0.67f) 2 else 1
                        }
                    }
                }
                logText = if (hitAny) "Serangan telak mengenai lawan!" else "Ayunan pedang cahaya!"
                true
            }
            "dash" -> {
                if (player.dashCd > 0f) return false
                player.dashCd = 0.7f
                player.invuln = 0.4f
                player.x = (player.x + 36f).coerceIn(24f, 336f)
                logText = "Dash invulnerable!"
                true
            }
            "heal" -> {
                player.hp = min(player.maxHp, player.hp + 25)
                logText = "Lantern Heal (+25 HP)"
                true
            }
            else -> false
        }
    }

    companion object {
        fun create(mode: ArenaMode, spec: WizardGameSpec? = null): ArenaWorld {
            val diff = when (spec?.difficulty) {
                "Easy" -> ArenaDifficulty.EASY
                "Hard" -> ArenaDifficulty.HARD
                else -> ArenaDifficulty.NORMAL
            }
            return ArenaWorld(mode, diff, true).apply {
                if (spec != null) {
                    player.name = spec.characterName.ifBlank { "Bowo" }
                }
                if (mode == ArenaMode.VS) {
                    enemies.add(ArenaEnemy("kala", "Boss Kala", 268f, 120f, 160, 160, isBoss = true))
                } else {
                    val count = (spec?.enemies ?: 3).coerceIn(1, 5)
                    for (i in 0 until count) {
                        enemies.add(
                            ArenaEnemy(
                                "mob_$i",
                                if (i == count - 1) "Dark Wisp" else "Shadow Slime #${i + 1}",
                                210f + (i % 3) * 44f,
                                58f + i * 36f,
                                60,
                                60
                            )
                        )
                    }
                }
                val itemCount = (spec?.items ?: 3).coerceIn(2, 5)
                for (i in 0 until itemCount) {
                    items.add(
                        ArenaItem(
                            "item_$i",
                            if (i == 0) "potion" else "coin",
                            130f + i * 48f,
                            if (i % 2 == 0) 64f else 182f
                        )
                    )
                }
            }
        }
    }
}
