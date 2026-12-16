package com.example.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Backpack
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Save
import androidx.compose.material.icons.filled.TaskAlt
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import ai.mungil.engine.*
import com.example.R
import com.example.ui.AppUiState
import com.example.ui.MainViewModel
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.random.Random

private data class ProjectedPoint(
    val x: Float,
    val y: Float,
    val depth: Float,
    val scale: Float
)

private fun projectSandbox3D(
    wx: Float,
    wy: Float,
    wz: Float,
    camX: Float,
    camY: Float,
    camZ: Float,
    yaw: Float,
    pitch: Float,
    width: Float,
    height: Float
): ProjectedPoint? {
    val dx = wx - camX
    val dy = wy - camY
    val dz = wz - camZ
    val sinY = sin(yaw)
    val cosY = cos(yaw)
    // Camera forward is (sinY, cosY) in XZ plane
    val rx = dx * cosY - dz * sinY
    val rz0 = dx * sinY + dz * cosY
    val cosP = cos(pitch)
    val sinP = sin(pitch)
    val ry = dy * cosP - rz0 * sinP
    val rz = dy * sinP + rz0 * cosP
    if (rz <= 0.35f) return null
    val fov = min(width, height) * 1.15f
    val sx = width * 0.5f + (rx / rz) * fov
    val sy = height * 0.56f - (ry / rz) * fov
    val scale = fov / rz
    return ProjectedPoint(sx, sy, rz, scale)
}

@Composable
fun SandboxScreen(
    state: AppUiState,
    viewModel: MainViewModel
) {
    val world = viewModel.activeSandbox
    var frameTick by remember(world) { mutableIntStateOf(0) }

    val joyX = remember { mutableFloatStateOf(0f) }
    val joyY = remember { mutableFloatStateOf(0f) }
    var turnDir by remember { mutableFloatStateOf(0f) }
    var dragYawDelta by remember { mutableFloatStateOf(0f) }
    var sprinting by remember { mutableStateOf(false) }
    var jumpQueued by remember { mutableStateOf(false) }

    var showBag by remember { mutableStateOf(false) }
    var showQuest by remember { mutableStateOf(false) }
    var showPause by remember { mutableStateOf(false) }
    var activeDialogue by remember { mutableStateOf<SandboxDialogueTurn?>(null) }
    var seedInput by remember(world.seed) { mutableStateOf(world.seed.toString()) }

    BackHandler {
        when {
            activeDialogue != null -> activeDialogue = null
            showBag -> showBag = false
            showQuest -> showQuest = false
            showPause -> {
                showPause = false
                if (world.status == SandboxStatus.PAUSED) world.status = SandboxStatus.PLAYING
            }
            else -> {
                world.status = SandboxStatus.PAUSED
                showPause = true
            }
        }
    }

    LaunchedEffect(world, showBag, showQuest, showPause, activeDialogue) {
        var lastNs = withFrameNanos { it }
        while (true) {
            val nowNs = withFrameNanos { it }
            val dt = ((nowNs - lastNs) / 1_000_000_000f).coerceIn(0f, 0.05f)
            lastNs = nowNs

            val modalOpen = showBag || showQuest || showPause || activeDialogue != null
            if (!modalOpen) {
                val yawStep = dragYawDelta + turnDir * 2.1f * dt
                dragYawDelta = 0f
                SandboxSimulation.stepWorld(
                    world = world,
                    rawDt = dt,
                    input = SandboxInputState(
                        moveX = joyX.floatValue,
                        moveZ = joyY.floatValue,
                        yawDelta = yawStep,
                        sprint = sprinting,
                        jumpPressed = jumpQueued
                    )
                )
                jumpQueued = false
            }
            frameTick = (frameTick + 1) % 100_000
        }
    }

    // Recompute lightweight HUD snapshot per tick
    val p = world.player
    val npcDist = hypot(world.npc.x - p.x, world.npc.z - p.z)
    val canTalkKael = npcDist <= 4.8f
    val phase = SandboxSimulation.getTimePhase(world.worldTimeSec, world.dayCycleSec)
    val isBuildSlot = world.selectedHotbar in listOf(
        SandboxHotbarSlot.TIMBER_WALL,
        SandboxHotbarSlot.TIMBER_FLOOR,
        SandboxHotbarSlot.STONE_WALL,
        SandboxHotbarSlot.CAMPFIRE
    )
    @Suppress("UNUSED_VARIABLE")
    val tickObserver = frameTick

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF07111F))
    ) {
        // Pseudo-3D Island Viewport Canvas
        Canvas(
            modifier = Modifier
                .fillMaxSize()
                .testTag("sandbox_viewport_canvas")
                .pointerInput(world) {
                    detectDragGestures { change, dragAmount ->
                        change.consume()
                        dragYawDelta += dragAmount.x * 0.0055f
                    }
                }
        ) {
            val w = size.width
            val h = size.height
            val skyColors = when (phase) {
                SandboxNpcPhase.MORNING -> listOf(Color(0xFF1E3A5F), Color(0xFFF59E0B).copy(alpha = 0.45f), Color(0xFF0C4A6E))
                SandboxNpcPhase.DAY -> listOf(Color(0xFF0369A1), Color(0xFF38BDF8), Color(0xFF0284C7))
                SandboxNpcPhase.EVENING -> listOf(Color(0xFF0F172A), Color(0xFF312E81), Color(0xFF7C2D12).copy(alpha = 0.65f))
            }
            drawRect(Brush.verticalGradient(skyColors), Offset.Zero, Size(w, h * 0.64f))
            drawRect(
                Brush.verticalGradient(listOf(Color(0xFF0369A1), Color(0xFF071A2F))),
                Offset(0f, h * 0.56f),
                Size(w, h * 0.44f)
            )

            val camDist = 4.6f
            val camX = p.x - sin(p.yaw) * camDist
            val camZ = p.z - cos(p.yaw) * camDist
            val camY = p.y + 3.1f
            val camPitch = -0.25f

            // Terrain patches around player (adaptive density by quality preset)
            val stepM = when (world.qualityPreset) {
                SandboxQualityPreset.LOW -> 4.0f
                SandboxQualityPreset.MEDIUM -> 3.0f
                SandboxQualityPreset.HIGH -> 2.4f
            }
            val gridRange = (world.qualityPreset.drawRadius * 0.55f).coerceAtMost(32f)
            val baseGx = (p.x / stepM).roundToInt() * stepM
            val baseGz = (p.z / stepM).roundToInt() * stepM

            var gx = baseGx - gridRange
            while (gx <= baseGx + gridRange) {
                var gz = baseGz - gridRange
                while (gz <= baseGz + gridRange) {
                    val gh = SandboxWorldGen.groundHeightAt(world.seed, gx, gz)
                    if (gh > -0.4f) {
                        val pt = projectSandbox3D(gx, gh, gz, camX, camY, camZ, p.yaw, camPitch, w, h)
                        if (pt != null && pt.x in -40f..(w + 40f) && pt.y in 0f..(h + 40f)) {
                            val biome = SandboxWorldGen.getRegionAt(gx, gz)
                            val col = when {
                                gh < 0.25f -> Color(0xFFE7C98F) // Sand beach
                                biome == SandboxBiomeId.VILLAGE -> Color(0xFF4ADE80)
                                biome == SandboxBiomeId.HIGHLANDS -> Color(0xFF64748B)
                                else -> Color(0xFF15803D)
                            }
                            val tileR = (pt.scale * stepM * 0.68f).coerceIn(3f, 80f)
                            drawRect(
                                color = col.copy(alpha = (1f - pt.depth / 46f).coerceIn(0.28f, 0.92f)),
                                topLeft = Offset(pt.x - tileR * 0.5f, pt.y - tileR * 0.35f),
                                size = Size(tileR, tileR * 0.7f)
                            )
                        }
                    }
                    gz += stepM
                }
                gx += stepM
            }

            // Collect 3D drawables sorted back-to-front by camera depth
            val drawables = ArrayList<Pair<Float, () -> Unit>>(96)

            // Landmarks
            for (lm in world.island.landmarks) {
                if (hypot(lm.x - p.x, lm.z - p.z) > world.qualityPreset.drawRadius) continue
                val pt = projectSandbox3D(lm.x, lm.y, lm.z, camX, camY, camZ, p.yaw, camPitch, w, h) ?: continue
                drawables += pt.depth to {
                    val s = pt.scale
                    when (lm.kind) {
                        "hearth" -> {
                            drawCircle(Color(0xFF475569), radius = (s * 1.1f).coerceIn(6f, 54f), center = Offset(pt.x, pt.y))
                            drawCircle(Color(0xFFF97316), radius = (s * 0.65f).coerceIn(4f, 32f), center = Offset(pt.x, pt.y - s * 0.2f))
                            drawCircle(Color(0xFFFDE047), radius = (s * 0.35f).coerceIn(2f, 18f), center = Offset(pt.x, pt.y - s * 0.32f))
                        }
                        "watchtower" -> {
                            val bw = (s * 1.6f).coerceIn(8f, 70f)
                            val bh = (s * 4.2f).coerceIn(18f, 180f)
                            drawRect(Color(0xFF64748B), Offset(pt.x - bw * 0.5f, pt.y - bh), Size(bw, bh))
                            drawCircle(Color(0xFF38BDF8), radius = (s * 0.45f).coerceIn(3f, 22f), center = Offset(pt.x, pt.y - bh - s * 0.2f))
                        }
                        "cottage" -> {
                            val bw = (s * 3.0f).coerceIn(14f, 120f)
                            val bh = (s * 2.2f).coerceIn(10f, 92f)
                            drawRect(Color(0xFFD6B98C), Offset(pt.x - bw * 0.5f, pt.y - bh), Size(bw, bh))
                            drawRect(Color(0xFF9A3412), Offset(pt.x - bw * 0.56f, pt.y - bh - bh * 0.45f), Size(bw * 1.12f, bh * 0.48f))
                        }
                        "stall" -> {
                            val bw = (s * 2.2f).coerceIn(10f, 88f)
                            val bh = (s * 1.6f).coerceIn(8f, 64f)
                            drawRect(Color(0xFFB45309), Offset(pt.x - bw * 0.5f, pt.y - bh * 0.5f), Size(bw, bh * 0.5f))
                            drawRect(Color(0xFFEF4444), Offset(pt.x - bw * 0.55f, pt.y - bh), Size(bw * 1.1f, bh * 0.35f))
                        }
                        else -> {
                            val pw = (s * 0.3f).coerceIn(3f, 14f)
                            val ph = (s * 1.5f).coerceIn(8f, 52f)
                            drawRect(Color(0xFF78350F), Offset(pt.x - pw * 0.5f, pt.y - ph), Size(pw, ph))
                            drawRect(Color(0xFFFDE68A), Offset(pt.x - pw * 2.2f, pt.y - ph), Size(pw * 4.4f, ph * 0.38f))
                        }
                    }
                }
            }

            // Resource Nodes
            for (node in world.island.nodes) {
                if (node.harvested) continue
                if (hypot(node.x - p.x, node.z - p.z) > world.qualityPreset.drawRadius) continue
                val pt = projectSandbox3D(node.x, node.y, node.z, camX, camY, camZ, p.yaw, camPitch, w, h) ?: continue
                if (pt.x < -60f || pt.x > w + 60f) continue
                drawables += pt.depth to {
                    val s = pt.scale * node.scale
                    when (node.kind) {
                        SandboxResourceKind.WOOD -> {
                            val tw = (s * 0.45f).coerceIn(3f, 22f)
                            val th = (s * 1.9f).coerceIn(10f, 84f)
                            drawRect(Color(0xFF78350F), Offset(pt.x - tw * 0.5f, pt.y - th), Size(tw, th))
                            drawCircle(Color(0xFF166534), radius = (s * 1.15f).coerceIn(6f, 52f), center = Offset(pt.x, pt.y - th))
                            drawCircle(Color(0xFF22C55E), radius = (s * 0.72f).coerceIn(4f, 34f), center = Offset(pt.x - s * 0.15f, pt.y - th - s * 0.25f))
                        }
                        SandboxResourceKind.STONE -> {
                            val r = (s * 0.85f).coerceIn(5f, 38f)
                            drawCircle(Color(0xFF94A3B8), radius = r, center = Offset(pt.x, pt.y - r * 0.6f))
                            drawCircle(Color(0xFFCBD5E1), radius = r * 0.55f, center = Offset(pt.x - r * 0.2f, pt.y - r * 0.85f))
                        }
                        SandboxResourceKind.ORE -> {
                            val r = (s * 0.9f).coerceIn(5f, 40f)
                            drawCircle(Color(0xFF475569), radius = r, center = Offset(pt.x, pt.y - r * 0.6f))
                            drawCircle(Color(0xFF38BDF8), radius = r * 0.42f, center = Offset(pt.x + r * 0.2f, pt.y - r * 0.9f))
                            drawCircle(Color(0xFFFBBF24), radius = r * 0.28f, center = Offset(pt.x - r * 0.25f, pt.y - r * 0.55f))
                        }
                        SandboxResourceKind.BERRY -> {
                            val r = (s * 0.75f).coerceIn(5f, 32f)
                            drawCircle(Color(0xFF15803D), radius = r, center = Offset(pt.x, pt.y - r * 0.6f))
                            drawCircle(Color(0xFFF43F5E), radius = r * 0.24f, center = Offset(pt.x - r * 0.35f, pt.y - r * 0.8f))
                            drawCircle(Color(0xFFF43F5E), radius = r * 0.24f, center = Offset(pt.x + r * 0.3f, pt.y - r * 0.55f))
                        }
                    }
                    if (node.hp < node.maxHp) {
                        val barW = (s * 1.5f).coerceIn(18f, 48f)
                        val ratio = node.hp.toFloat() / node.maxHp.coerceAtLeast(1)
                        drawRect(Color.Black.copy(alpha = 0.7f), Offset(pt.x - barW * 0.5f, pt.y - s * 2.3f), Size(barW, 5f))
                        drawRect(Color(0xFFFBBF24), Offset(pt.x - barW * 0.5f, pt.y - s * 2.3f), Size(barW * ratio, 5f))
                    }
                }
            }

            // Structure Blocks
            for (blk in world.structures) {
                if (hypot(blk.x - p.x, blk.z - p.z) > world.qualityPreset.drawRadius) continue
                val pt = projectSandbox3D(blk.x, blk.y, blk.z, camX, camY, camZ, p.yaw, camPitch, w, h) ?: continue
                drawables += pt.depth to {
                    val bw = (pt.scale * 1.45f).coerceIn(8f, 68f)
                    when (blk.kind) {
                        SandboxStructureKind.TIMBER_WALL -> {
                            val bh = (pt.scale * 1.55f).coerceIn(10f, 74f)
                            drawRect(Color(0xFFB45309), Offset(pt.x - bw * 0.5f, pt.y - bh), Size(bw, bh))
                            drawRect(Color(0xFFF59E0B).copy(alpha = 0.35f), Offset(pt.x - bw * 0.5f, pt.y - bh), Size(bw, bh), style = Stroke(2f))
                        }
                        SandboxStructureKind.TIMBER_FLOOR -> {
                            val bh = (pt.scale * 0.32f).coerceIn(3f, 18f)
                            drawRect(Color(0xFF92400E), Offset(pt.x - bw * 0.55f, pt.y - bh), Size(bw * 1.1f, bh))
                        }
                        SandboxStructureKind.STONE_WALL -> {
                            val bh = (pt.scale * 1.6f).coerceIn(10f, 76f)
                            drawRect(Color(0xFF64748B), Offset(pt.x - bw * 0.5f, pt.y - bh), Size(bw, bh))
                            drawRect(Color(0xFFCBD5E1).copy(alpha = 0.45f), Offset(pt.x - bw * 0.5f, pt.y - bh), Size(bw, bh), style = Stroke(2f))
                        }
                        SandboxStructureKind.CAMPFIRE -> {
                            drawCircle(Color(0xFF78350F), radius = (bw * 0.42f).coerceIn(5f, 24f), center = Offset(pt.x, pt.y))
                            drawCircle(Color(0xFFF97316), radius = (bw * 0.34f).coerceIn(4f, 18f), center = Offset(pt.x, pt.y - bw * 0.25f))
                            drawCircle(Color(0xFFFDE047), radius = (bw * 0.2f).coerceIn(2f, 11f), center = Offset(pt.x, pt.y - bw * 0.36f))
                        }
                    }
                }
            }

            // Placement ghost preview when building hotbar item is selected
            if (isBuildSlot) {
                val rawX = p.x + sin(p.yaw) * 2.6f
                val rawZ = p.z + cos(p.yaw) * 2.6f
                val gxSnap = (rawX / SandboxWorldGen.VOXEL_GRID_SIZE).roundToInt() * SandboxWorldGen.VOXEL_GRID_SIZE
                val gzSnap = (rawZ / SandboxWorldGen.VOXEL_GRID_SIZE).roundToInt() * SandboxWorldGen.VOXEL_GRID_SIZE
                val gySnap = SandboxWorldGen.groundHeightAt(world.seed, gxSnap, gzSnap)
                projectSandbox3D(gxSnap, gySnap, gzSnap, camX, camY, camZ, p.yaw, camPitch, w, h)?.let { gp ->
                    drawables += gp.depth to {
                        val bw = (gp.scale * 1.4f).coerceIn(10f, 64f)
                        drawRect(
                            Color(0xFF38BDF8).copy(alpha = 0.28f),
                            Offset(gp.x - bw * 0.5f, gp.y - bw),
                            Size(bw, bw)
                        )
                        drawRect(
                            Color(0xFF38BDF8),
                            Offset(gp.x - bw * 0.5f, gp.y - bw),
                            Size(bw, bw),
                            style = Stroke(2.5f)
                        )
                    }
                }
            }

            // NPC Kael
            projectSandbox3D(world.npc.x, world.npc.y, world.npc.z, camX, camY, camZ, p.yaw, camPitch, w, h)?.let { np ->
                drawables += np.depth to {
                    val s = np.scale
                    val bw = (s * 0.65f).coerceIn(8f, 34f)
                    val bh = (s * 1.45f).coerceIn(16f, 72f)
                    drawRect(Color(0xFFF59E0B), Offset(np.x - bw * 0.5f, np.y - bh), Size(bw, bh * 0.72f))
                    drawCircle(Color(0xFFFDE68A), radius = (bw * 0.42f).coerceIn(5f, 18f), center = Offset(np.x, np.y - bh - bw * 0.22f))
                    drawCircle(Color(0xFF34D399), radius = 4f, center = Offset(np.x, np.y - bh - bw * 0.8f))
                }
            }

            // Player Bowo
            projectSandbox3D(p.x, p.y, p.z, camX, camY, camZ, p.yaw, camPitch, w, h)?.let { pp ->
                drawables += pp.depth to {
                    val s = pp.scale
                    val bw = (s * 0.7f).coerceIn(12f, 38f)
                    val bh = (s * 1.48f).coerceIn(22f, 76f)
                    drawCircle(Color.Black.copy(alpha = 0.35f), radius = bw * 0.6f, center = Offset(pp.x, pp.y))
                    val tunic = if (p.hurtFlash > 0f) Color(0xFFF43F5E) else Color(0xFF38BDF8)
                    drawRect(tunic, Offset(pp.x - bw * 0.5f, pp.y - bh * 0.76f), Size(bw, bh * 0.65f))
                    drawCircle(Color(0xFFFEE2B3), radius = bw * 0.42f, center = Offset(pp.x, pp.y - bh * 0.92f))
                    if (p.swingTimer > 0f) {
                        drawCircle(
                            Color(0xFFFDE047).copy(alpha = 0.65f),
                            radius = bw * 1.25f,
                            center = Offset(pp.x + bw * 0.5f, pp.y - bh * 0.55f),
                            style = Stroke(4f)
                        )
                    }
                }
            }

            drawables.sortByDescending { it.first }
            drawables.forEach { it.second.invoke() }

            // Compact Minimap Radar (top-right inside viewport below HUD)
            val mapRadius = 46f
            val mapCenter = Offset(w - mapRadius - 18f, h * 0.22f)
            drawCircle(Color(0xFF0B1324).copy(alpha = 0.78f), radius = mapRadius, center = mapCenter)
            drawCircle(Color(0xFF38BDF8).copy(alpha = 0.5f), radius = mapRadius, center = mapCenter, style = Stroke(2f))
            // Kael marker
            val kDx = ((world.npc.x - p.x) / 68f) * mapRadius
            val kDz = ((world.npc.z - p.z) / 68f) * mapRadius
            if (hypot(kDx, kDz) < mapRadius - 4f) {
                drawCircle(Color(0xFFFBBF24), radius = 4.5f, center = Offset(mapCenter.x + kDx, mapCenter.y + kDz))
            }
            // Hearth marker
            val hDx = ((world.island.checkpointX - p.x) / 68f) * mapRadius
            val hDz = ((world.island.checkpointZ - p.z) / 68f) * mapRadius
            if (hypot(hDx, hDz) < mapRadius - 4f) {
                drawCircle(Color(0xFFF97316), radius = 4f, center = Offset(mapCenter.x + hDx, mapCenter.y + hDz))
            }
            // Player heading marker
            drawCircle(Color(0xFF38BDF8), radius = 4.5f, center = mapCenter)
            drawLine(
                Color.White,
                mapCenter,
                Offset(mapCenter.x + sin(p.yaw) * 10f, mapCenter.y + cos(p.yaw) * 10f),
                strokeWidth = 2.5f
            )
        }

        // Top HUD Overlay
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .align(Alignment.TopCenter)
                .statusBarsPadding()
                .padding(horizontal = 10.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Surface(
                color = MaterialTheme.colorScheme.surface.copy(alpha = 0.88f),
                shape = RoundedCornerShape(14.dp),
                tonalElevation = 4.dp
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            text = "HP ${p.health.roundToInt()} · STM ${p.stamina.roundToInt()} · FOOD ${p.food.roundToInt()}",
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold,
                            color = if (p.health < 30f) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface
                        )
                        Text(
                            text = "${p.biome.label} · ${phase.label} · Seed ${world.seed}",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
                        FilterChip(
                            selected = true,
                            onClick = {
                                val next = when (world.qualityPreset) {
                                    SandboxQualityPreset.LOW -> SandboxQualityPreset.MEDIUM
                                    SandboxQualityPreset.MEDIUM -> SandboxQualityPreset.HIGH
                                    SandboxQualityPreset.HIGH -> SandboxQualityPreset.LOW
                                }
                                world.qualityPreset = next
                            },
                            label = { Text(world.qualityPreset.id.uppercase()) },
                            modifier = Modifier.minimumInteractiveComponentSize().testTag("sandbox_quality_chip")
                        )
                        IconButton(
                            onClick = { showBag = true },
                            modifier = Modifier.minimumInteractiveComponentSize().testTag("sandbox_bag_btn")
                        ) {
                            Icon(Icons.Default.Backpack, contentDescription = stringResource(R.string.cd_sandbox_bag))
                        }
                        IconButton(
                            onClick = { showQuest = true },
                            modifier = Modifier.minimumInteractiveComponentSize().testTag("sandbox_quest_btn")
                        ) {
                            Icon(Icons.Default.TaskAlt, contentDescription = stringResource(R.string.cd_sandbox_quest))
                        }
                        IconButton(
                            onClick = {
                                world.status = SandboxStatus.PAUSED
                                showPause = true
                            },
                            modifier = Modifier.minimumInteractiveComponentSize().testTag("sandbox_pause_btn")
                        ) {
                            Icon(Icons.Default.Menu, contentDescription = stringResource(R.string.cd_sandbox_pause))
                        }
                    }
                }
            }

            // Event Toast + Quest Progress Chip
            Surface(
                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.85f),
                shape = RoundedCornerShape(10.dp)
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = world.lastEventText,
                        style = MaterialTheme.typography.labelSmall,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                    Text(
                        text = world.quest.stage.label,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.secondary,
                        maxLines = 1
                    )
                }
            }
        }

        // Bottom Controls Overlay
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .align(Alignment.BottomCenter)
                .navigationBarsPadding()
                .padding(horizontal = 10.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            if (canTalkKael && activeDialogue == null) {
                Button(
                    onClick = {
                        activeDialogue = SandboxSimulation.openNpcDialogue(world, null)
                    },
                    modifier = Modifier
                        .align(Alignment.CenterHorizontally)
                        .minimumInteractiveComponentSize()
                        .testTag("sandbox_talk_kael_btn"),
                    colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.secondary)
                ) {
                    Text("Talk to Kael (${world.npc.behavior.label})")
                }
            }

            // Hotbar Strip
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                SandboxHotbarSlot.entries.forEach { slot ->
                    val countText = when (slot) {
                        SandboxHotbarSlot.TOOL_ACTION -> if ((world.inventory[SandboxItemId.STONE_AXE] ?: 0) > 0) "Axe" else "Hand"
                        SandboxHotbarSlot.TIMBER_WALL -> "x${world.inventory[SandboxItemId.TIMBER_WALL] ?: 0}"
                        SandboxHotbarSlot.TIMBER_FLOOR -> "x${world.inventory[SandboxItemId.TIMBER_FLOOR] ?: 0}"
                        SandboxHotbarSlot.STONE_WALL -> "x${world.inventory[SandboxItemId.STONE_WALL] ?: 0}"
                        SandboxHotbarSlot.CAMPFIRE -> "x${world.inventory[SandboxItemId.CAMPFIRE] ?: 0}"
                        SandboxHotbarSlot.EAT_FOOD -> "x${(world.inventory[SandboxItemId.BERRY] ?: 0) + (world.inventory[SandboxItemId.RATION] ?: 0)}"
                    }
                    FilterChip(
                        selected = world.selectedHotbar == slot,
                        onClick = {
                            if (slot == SandboxHotbarSlot.EAT_FOOD) {
                                SandboxSimulation.eatFood(world)
                            } else {
                                world.selectedHotbar = slot
                            }
                        },
                        label = { Text("${slot.label} ($countText)") },
                        modifier = Modifier
                            .minimumInteractiveComponentSize()
                            .testTag("sandbox_hotbar_${slot.id}")
                    )
                }
            }

            // Left Joystick + Right Action Cluster
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Bottom
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    // Virtual Movement Joystick
                    val stickRadiusPx = 92f
                    Box(
                        modifier = Modifier
                            .size(116.dp)
                            .clip(CircleShape)
                            .background(MaterialTheme.colorScheme.surface.copy(alpha = 0.7f))
                            .border(2.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.6f), CircleShape)
                            .testTag("sandbox_joystick")
                            .pointerInput(Unit) {
                                detectDragGestures(
                                    onDragEnd = {
                                        joyX.floatValue = 0f
                                        joyY.floatValue = 0f
                                    },
                                    onDragCancel = {
                                        joyX.floatValue = 0f
                                        joyY.floatValue = 0f
                                    }
                                ) { change, dragAmount ->
                                    change.consume()
                                    val nx = (joyX.floatValue * stickRadiusPx + dragAmount.x)
                                    val ny = (joyY.floatValue * stickRadiusPx + dragAmount.y)
                                    val d = hypot(nx, ny).coerceAtLeast(1f)
                                    val clamped = min(d, stickRadiusPx)
                                    joyX.floatValue = (nx / d) * (clamped / stickRadiusPx)
                                    joyY.floatValue = (ny / d) * (clamped / stickRadiusPx)
                                }
                            },
                        contentAlignment = Alignment.Center
                    ) {
                        Box(
                            modifier = Modifier
                                .offset {
                                    IntOffset(
                                        (joyX.floatValue * 34f).roundToInt(),
                                        (joyY.floatValue * 34f).roundToInt()
                                    )
                                }
                                .size(44.dp)
                                .clip(CircleShape)
                                .background(MaterialTheme.colorScheme.primary)
                        )
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            OutlinedButton(
                                onClick = { dragYawDelta -= 0.42f },
                                modifier = Modifier.minimumInteractiveComponentSize().testTag("sandbox_turn_left")
                            ) { Text("<-") }
                            OutlinedButton(
                                onClick = { dragYawDelta += 0.42f },
                                modifier = Modifier.minimumInteractiveComponentSize().testTag("sandbox_turn_right")
                            ) { Text("->") }
                        }
                        FilterChip(
                            selected = sprinting,
                            onClick = { sprinting = !sprinting },
                            label = { Text(if (sprinting) "Sprint ON" else "Sprint") },
                            modifier = Modifier.minimumInteractiveComponentSize().testTag("sandbox_sprint_toggle")
                        )
                    }
                }

                Column(verticalArrangement = Arrangement.spacedBy(6.dp), horizontalAlignment = Alignment.End) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Button(
                            onClick = { SandboxSimulation.harvestNearest(world) },
                            modifier = Modifier.minimumInteractiveComponentSize().testTag("sandbox_hit_btn")
                        ) { Text("HIT") }
                        Button(
                            onClick = { jumpQueued = true },
                            modifier = Modifier.minimumInteractiveComponentSize().testTag("sandbox_jump_btn"),
                            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.tertiary)
                        ) { Text("JUMP") }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        FilledTonalButton(
                            onClick = { SandboxSimulation.placeSelectedStructure(world) },
                            modifier = Modifier.minimumInteractiveComponentSize().testTag("sandbox_build_btn")
                        ) { Text("BUILD") }
                        OutlinedButton(
                            onClick = { SandboxSimulation.removeNearestStructure(world) },
                            modifier = Modifier.minimumInteractiveComponentSize().testTag("sandbox_dismantle_btn")
                        ) { Text("BREAK") }
                    }
                }
            }
        }

        // Respawn Overlay
        if (world.status == SandboxStatus.RESPAWN) {
            Surface(
                color = Color.Black.copy(alpha = 0.72f),
                modifier = Modifier.fillMaxSize()
            ) {
                Column(
                    modifier = Modifier.fillMaxSize().padding(24.dp),
                    verticalArrangement = Arrangement.Center,
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text("Recovering at Village Hearth...", style = MaterialTheme.typography.headlineSmall, color = Color.White)
                    Spacer(Modifier.height(10.dp))
                    Button(
                        onClick = { SandboxSimulation.confirmRespawn(world) },
                        modifier = Modifier.minimumInteractiveComponentSize().testTag("sandbox_respawn_btn")
                    ) { Text("Respawn Now") }
                }
            }
        }

        // Bag & Crafting Dialog
        if (showBag) {
            AlertDialog(
                onDismissRequest = { showBag = false },
                title = { Text("Survival Bag & Crafting") },
                text = {
                    LazyColumn(
                        modifier = Modifier.heightIn(max = 380.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        item {
                            Text(
                                "Wood: ${world.inventory[SandboxItemId.WOOD] ?: 0} · Stone: ${world.inventory[SandboxItemId.STONE] ?: 0} · Ore: ${world.inventory[SandboxItemId.ORE] ?: 0} · Berries: ${world.inventory[SandboxItemId.BERRY] ?: 0} · Rations: ${world.inventory[SandboxItemId.RATION] ?: 0}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.primary
                            )
                        }
                        items(SandboxSimulation.CRAFTING_RECIPES, key = { it.id.id }) { recipe ->
                            val canCraft = SandboxSimulation.canCraftRecipe(world, recipe.id)
                            val costText = recipe.ingredients.entries.joinToString(", ") { "${it.key.label} x${it.value}" }
                            Surface(
                                color = MaterialTheme.colorScheme.surfaceVariant,
                                shape = RoundedCornerShape(10.dp)
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth().padding(10.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f).padding(end = 8.dp)) {
                                        Text(recipe.name, style = MaterialTheme.typography.titleSmall)
                                        Text(recipe.description, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        Text("Cost: $costText", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.secondary)
                                    }
                                    Button(
                                        onClick = { SandboxSimulation.craftRecipe(world, recipe.id) },
                                        enabled = canCraft,
                                        modifier = Modifier.minimumInteractiveComponentSize().testTag("craft_${recipe.id.id}")
                                    ) { Text("Craft") }
                                }
                            }
                        }
                    }
                },
                confirmButton = {
                    TextButton(onClick = { showBag = false }) { Text("Close") }
                }
            )
        }

        // NPC Kael Dialogue Dialog
        activeDialogue?.let { dlg ->
            AlertDialog(
                onDismissRequest = { activeDialogue = null },
                title = { Text("${dlg.speaker} · Trust ${dlg.trust}/100") },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            "Mood: ${dlg.moodLabel} · ${dlg.scheduleLabel}",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.primary
                        )
                        Text(dlg.text, style = MaterialTheme.typography.bodyMedium)
                        dlg.choices.forEach { ch ->
                            OutlinedButton(
                                onClick = {
                                    activeDialogue = SandboxSimulation.openNpcDialogue(world, ch.id)
                                },
                                enabled = !ch.disabled,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .minimumInteractiveComponentSize()
                                    .testTag("kael_choice_${ch.id.name.lowercase()}")
                            ) {
                                Text(ch.label)
                            }
                        }
                    }
                },
                confirmButton = {
                    TextButton(onClick = { activeDialogue = null }) { Text("Leave") }
                }
            )
        }

        // Quest Journal Dialog
        if (showQuest) {
            val q = SandboxSimulation.evaluateQuestState(world)
            AlertDialog(
                onDismissRequest = { showQuest = false },
                title = { Text("Homestead Quest Journal") },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("Current Stage: ${q.stage.label}", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary)
                        Text("Wood Gathered: ${q.woodGathered} / 3", style = MaterialTheme.typography.bodySmall)
                        Text("Stone Gathered: ${q.stoneGathered} / 2", style = MaterialTheme.typography.bodySmall)
                        Text("Tools Crafted: ${q.toolsCrafted} / 1", style = MaterialTheme.typography.bodySmall)
                        Text("Shelter Blocks Placed: ${q.blocksPlaced} / 2", style = MaterialTheme.typography.bodySmall)
                        Text("Landmarks Discovered: ${world.island.landmarks.size} · Seed: ${world.seed}", style = MaterialTheme.typography.labelSmall)
                    }
                },
                confirmButton = {
                    TextButton(onClick = { showQuest = false }) { Text("Close") }
                }
            )
        }

        // Pause / Seed / Save Dialog
        if (showPause) {
            AlertDialog(
                onDismissRequest = {
                    showPause = false
                    world.status = SandboxStatus.PLAYING
                },
                title = { Text("Island Sandbox Menu") },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = seedInput,
                            onValueChange = { seedInput = it.take(16) },
                            label = { Text("Island Seed (Number or Text)") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth().testTag("sandbox_seed_input")
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                            OutlinedButton(
                                onClick = {
                                    seedInput = Random.nextInt(1000, 99999).toString()
                                },
                                modifier = Modifier.weight(1f).minimumInteractiveComponentSize()
                            ) {
                                Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Random")
                            }
                            Button(
                                onClick = {
                                    showPause = false
                                    viewModel.startSandbox(seedInput = seedInput, loadSaved = false)
                                },
                                modifier = Modifier.weight(1f).minimumInteractiveComponentSize().testTag("sandbox_new_seed_btn")
                            ) { Text("New Island") }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                            Button(
                                onClick = { viewModel.saveSandboxWorld() },
                                modifier = Modifier.weight(1f).minimumInteractiveComponentSize().testTag("sandbox_save_btn")
                            ) {
                                Icon(Icons.Default.Save, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Save")
                            }
                            FilledTonalButton(
                                onClick = {
                                    showPause = false
                                    viewModel.startSandbox(loadSaved = true)
                                },
                                enabled = state.hasSandboxSave,
                                modifier = Modifier.weight(1f).minimumInteractiveComponentSize().testTag("sandbox_load_btn")
                            ) { Text("Load Save") }
                        }
                        if (state.hasSandboxSave) {
                            TextButton(
                                onClick = { viewModel.deleteSandboxSave() },
                                modifier = Modifier.fillMaxWidth().minimumInteractiveComponentSize()
                            ) { Text("Clear Saved World") }
                        }
                        HorizontalDivider()
                        OutlinedButton(
                            onClick = {
                                showPause = false
                                viewModel.startOrRestartLevel(state.activeLevel)
                            },
                            modifier = Modifier.fillMaxWidth().minimumInteractiveComponentSize()
                        ) { Text("Switch to 3-Chapter RPG") }
                        OutlinedButton(
                            onClick = {
                                showPause = false
                                viewModel.backToLanding()
                            },
                            modifier = Modifier.fillMaxWidth().minimumInteractiveComponentSize().testTag("sandbox_home_btn")
                        ) { Text("Back to Home") }
                    }
                },
                confirmButton = {
                    Button(
                        onClick = {
                            showPause = false
                            world.status = SandboxStatus.PLAYING
                        },
                        modifier = Modifier.minimumInteractiveComponentSize().testTag("sandbox_resume_btn")
                    ) { Text("Resume") }
                }
            )
        }
    }
}
