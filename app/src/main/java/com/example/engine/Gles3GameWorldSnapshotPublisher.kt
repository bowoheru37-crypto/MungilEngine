package com.example.engine

import ai.mungil.engine.GameWorld

/**
 * Copies the bounded, render-relevant portion of GameWorld into the fixed-size
 * simulation-to-GL handoff. This class is called only by the simulation owner;
 * the GL thread must consume the resulting snapshot and never read GameWorld.
 *
 * Coordinates remain in simulation world units. The renderer owns camera and
 * viewport conversion. Static level geometry is included so a consumer can
 * draw a complete basic scene rather than only moving actors.
 */
class Gles3GameWorldSnapshotPublisher(
    private val buffer: Gles3FrameSnapshotBuffer,
    private val capacity: Int = buffer.capacity
) {
    private val positions = FloatArray(checkedCapacity(capacity) * 3)
    private val scales = FloatArray(capacity * 3)
    private val colors = FloatArray(capacity * 4)
    private val kinds = ByteArray(capacity)

    init {
        require(capacity <= buffer.capacity)
    }

    /**
     * Returns false without publishing if the world exceeds the configured
     * capacity or contains invalid values. The previous good frame remains valid.
     */
    fun publish(world: GameWorld, frameId: Long): Boolean {
        var count = 0

        fun append(
            x: Float, y: Float, width: Float, height: Float,
            r: Float, g: Float, b: Float, a: Float = 1f,
            kind: Byte = Gles3FrameSnapshotBuffer.KIND_RECT
        ): Boolean {
            if (count >= capacity || !x.isFinite() || !y.isFinite() ||
                !width.isFinite() || !height.isFinite() || width <= 0f || height <= 0f) return false
            val p = count * 3
            val c = count * 4
            positions[p] = x
            positions[p + 1] = y
            positions[p + 2] = 0f
            scales[p] = width
            scales[p + 1] = height
            scales[p + 2] = 1f
            colors[c] = r
            colors[c + 1] = g
            colors[c + 2] = b
            colors[c + 3] = a
            kinds[count] = kind
            count++
            return true
        }

        // Ground and platforms.
        if (!append(world.def.worldWidth * 0.5f, world.def.groundY + 42f,
                world.def.worldWidth, 84f, 0.18f, 0.24f, 0.20f)) return false
        for (platform in world.def.platforms) {
            if (!append(platform.x + platform.w * 0.5f, platform.y + platform.h * 0.5f,
                    platform.w, platform.h, 0.36f, 0.43f, 0.32f)) return false
        }
        val gate = world.def.gate
        if (!append(gate.x + gate.w * 0.5f, gate.y + gate.h * 0.5f,
                gate.w, gate.h, 0.35f, 0.72f, 0.95f)) return false

        // Dynamic entities. Snapshot coordinates use entity centers.
        val player = world.player
        if (!append(player.x + player.w * 0.5f, player.y + player.h * 0.5f,
                player.w, player.h, 0.20f, 0.78f, 0.95f)) return false

        for (enemy in world.enemies) {
            if (enemy.dead) continue
            val boss = enemy.archetype == "boss_kala"
            if (!append(enemy.x + enemy.w * 0.5f, enemy.y + enemy.h * 0.5f,
                    enemy.w, enemy.h, if (boss) 0.86f else 0.88f,
                    if (boss) 0.18f else 0.35f, if (boss) 0.28f else 0.42f)) return false
        }
        for (pickup in world.shards) {
            if (pickup.collected) continue
            if (!append(pickup.x, pickup.y, 18f, 18f, 0.22f, 0.74f, 0.98f,
                    kind = Gles3FrameSnapshotBuffer.KIND_ELLIPSE)) return false
        }
        for (pickup in world.coins) {
            if (pickup.collected) continue
            if (!append(pickup.x, pickup.y, 12f, 12f, 0.98f, 0.72f, 0.16f,
                    kind = Gles3FrameSnapshotBuffer.KIND_ELLIPSE)) return false
        }
        for (switch in world.switches) {
            if (!append(switch.x, switch.y, 20f, 20f,
                    if (switch.active) 0.20f else 0.48f,
                    if (switch.active) 0.86f else 0.52f, 0.40f,
                    kind = Gles3FrameSnapshotBuffer.KIND_ELLIPSE)) return false
        }
        for (obstacle in world.obstacles) {
            if (!append(obstacle.x + obstacle.w * 0.5f, obstacle.y + obstacle.h * 0.5f,
                    obstacle.w, obstacle.h, 0.42f, 0.36f, 0.30f)) return false
        }
        for (projectile in world.projectiles) {
            if (!append(projectile.x, projectile.y, projectile.r * 2f, projectile.r * 2f,
                    if (projectile.fromPlayer) 0.25f else 0.95f,
                    0.78f, 0.30f, kind = Gles3FrameSnapshotBuffer.KIND_ELLIPSE)) return false
        }
        for (note in world.beatNotes) {
            if (note.hit || note.missed) continue
            if (!append(note.x, 200f + note.lane * 52f, 22f, 22f, 0.20f, 0.82f, 0.55f,
                    kind = Gles3FrameSnapshotBuffer.KIND_ELLIPSE)) return false
        }
        for (turret in world.turrets) {
            if (!append(turret.x, turret.y, 24f, 24f, 0.70f, 0.52f, 0.92f)) return false
        }

        return buffer.publish(frameId, count, positions, scales, colors, kinds)
    }

    companion object {
        private fun checkedCapacity(value: Int): Int {
            require(value in 1..Gles3FrameSnapshotBuffer.MAX_CAPACITY)
            return value
        }
    }
}
