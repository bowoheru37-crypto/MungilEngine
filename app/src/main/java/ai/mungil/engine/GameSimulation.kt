package ai.mungil.engine

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

class GameWorld(
    val level: Int,
    val def: LevelDefinition,
    val genreId: String,
    val simKind: GenreSimulationKind,
    val customCharacter: GeneratedCharacterSpec? = null
) {
    val player = SimPlayer(
        x = def.playerSpawnX,
        y = def.playerSpawnY,
        w = if (simKind == GenreSimulationKind.SHOOTER) 16f else 26f,
        h = if (simKind == GenreSimulationKind.SHOOTER) 16f else 36f,
        hp = 100 + (customCharacter?.hpBonus ?: 0),
        maxHp = 100 + (customCharacter?.hpBonus ?: 0)
    )
    val enemies = def.enemies.mapIndexed { idx, e ->
        SimEnemy(
            id = idx,
            archetype = e.archetype,
            x = e.x,
            y = e.y,
            w = if (e.archetype == "boss_kala") 46f else if (e.archetype == "sentinel") 34f else 28f,
            h = if (e.archetype == "boss_kala") 56f else if (e.archetype == "sentinel") 42f else 28f,
            patrolMinX = e.patrolMinX,
            patrolMaxX = e.patrolMaxX,
            hp = e.hp,
            maxHp = e.hp
        )
    }.toMutableList()
    /** Each Android game enemy receives the same deterministic NPC utility brain and command boundary. */
    val enemyAiAgents: List<NpcAgent3D> = enemies.mapIndexed { index, enemy ->
        val boss = enemy.archetype == "boss_kala"
        val sentinel = enemy.archetype == "sentinel"
        val traits = when {
            boss -> setOf(NpcTrait3D.BERSERKER)
            sentinel -> setOf(NpcTrait3D.TRACKER)
            enemy.archetype == "wisp" -> setOf(NpcTrait3D.STEALTHY)
            else -> setOf(NpcTrait3D.COWARD)
        }
        NpcAgent3D(NpcProfile3D(
            id = "game-$level-enemy-${enemy.id}",
            displayName = when (enemy.archetype) {
                "boss_kala" -> "Boss Kala"
                "sentinel" -> "Sentinel"
                "wisp" -> "Wisp"
                else -> "Slime"
            },
            role = enemy.archetype,
            personality = NpcPersonality3D(
                bravery = if (boss) 92 else if (sentinel) 70 else 75,
                curiosity = 36, sociability = 5,
                aggression = if (boss) 92 else if (sentinel) 72 else 84,
                loyalty = 40,
                caution = if (boss) 12 else if (sentinel) 48 else 30,
                greed = 10, humor = 0
            ),
            traits = traits,
            goals = setOf(NpcGoal3D.EXPLORE, NpcGoal3D.DOMINATE),
            homeAnchor = index, factionId = 2, dialogueStyle = "combat"
        ))
    }
    val companionAiAgent = NpcAgent3D(NpcProfile3D(
        id = "game-$level-luma-companion",
        displayName = "Luma",
        role = "companion",
        personality = NpcPersonality3D(
            bravery = 70, curiosity = 65, sociability = 75, aggression = 0,
            loyalty = 100, caution = 75, greed = 0, humor = 45
        ),
        traits = setOf(NpcTrait3D.MEDIC, NpcTrait3D.LOYAL, NpcTrait3D.PACIFIST),
        goals = setOf(NpcGoal3D.PROTECT, NpcGoal3D.SERVE),
        homeAnchor = -1, factionId = 1, dialogueStyle = "supportive"
    ))
    val enemyAiScheduler = NpcDecisionScheduler3D(enemyAiAgents)
    val enemyCommandDispatcher = NpcWorldCommandDispatcher3D()
    var simulationTick = 0L

    val shards = def.shards.mapIndexed { i, p -> SimPickup(i, p.first, p.second) }.toMutableList()
    val coins = def.coins.mapIndexed { i, p -> SimPickup(i, p.first, p.second) }.toMutableList()
    val switches = def.switches.mapIndexed { i, p -> SimSwitch(i, p.first, p.second) }.toMutableList()
    val projectiles = mutableListOf<SimProjectile>()
    val obstacles: List<SimRect> = if (simKind == GenreSimulationKind.TOPDOWN) {
        listOf(
            SimRect(240f, 160f, 56f, 56f),
            SimRect(420f, 220f, 64f, 48f),
            SimRect(620f, 140f, 56f, 64f),
            SimRect(780f, 230f, 54f, 54f)
        )
    } else emptyList()
    val beatNotes = if (simKind == GenreSimulationKind.RHYTHM) {
        MutableList(8) { i -> SimBeatNote(i, 360f + i * 110f, i % 3) }
    } else mutableListOf()
    val turrets = mutableListOf<SimTurret>()
    val particles = ParticlePool(160)
    val spatial = SpatialHashGrid(32f)
    val meleeQueryScratch = IntArray(64)
    val motionMatcher = MotionMatch120()
    val fastFmt = FastFormatter()
    val companion = AiCompanionState(x = def.playerSpawnX - 28f, y = def.playerSpawnY - 26f)

    var lane = 1
    var trackDist = 0f
    var speedKmh = 120f
    var comboCount = 0
    var waveNumber = 1
    var doubleJumpsLeft = if (genreId == "metroidvania") 1 else 0
    var vnStep = 0
    var status = "playing"
    var time = 0f
    var cameraX = 0f
    var shakeTimer = 0f
    var hitstopTimer = 0f
    var coinsTotal = 0
    var shardsTotal = 0
    var kills = 0
    var score = 0
    var potions = 2
    var gateUnlocked = false
    var nextProjId = 1
    var aiTickAccum = 0f
    var laneSwitchCd = 0f
    var lastCulledCount = 0
    var lastPickupFlash = 0f
}

object GameSimulation {
    const val MAX_PROJECTILES = 128
    private val shooterSpreadAngles = floatArrayOf(-0.22f, 0f, 0.22f)

    fun createLevelWorld(
        level: Int,
        customChar: GeneratedCharacterSpec? = null,
        genreId: String = "platformer"
    ): GameWorld {
        val lvl = level.coerceIn(1, 3)
        val def = GameSimulationData.LEVEL_DEFINITIONS.getValue(lvl)
        val simKind = GameSimulationData.simKindForGenre(genreId)
        return GameWorld(lvl, def, genreId, simKind, customChar)
    }

    fun usePotion(world: GameWorld): Boolean {
        if (world.potions <= 0 || world.player.hp >= world.player.maxHp || world.status != "playing") return false
        world.potions--
        world.player.hp = min(world.player.maxHp, world.player.hp + 40)
        return true
    }

    fun selectVisualNovelChoice(world: GameWorld, choiceIndex: Int): Boolean {
        if (world.simKind != GenreSimulationKind.VISUAL_NOVEL || world.status != "playing") return false
        val nodes = GameSimulationData.VN_STORY_NODES
        val node = nodes.getOrNull(world.vnStep) ?: return false
        val bonus = node.choices.getOrNull(choiceIndex)?.second ?: 100
        world.score += bonus
        if (world.vnStep < world.shards.size && !world.shards[world.vnStep].collected) {
            world.shards[world.vnStep].collected = true
            world.shardsTotal++
        }
        world.vnStep++
        if (world.vnStep >= nodes.size) {
            world.gateUnlocked = true
        }
        return true
    }

    fun stepAi15Hz(
        world: GameWorld,
        mode: AiPlayMode,
        dt: Float
    ): SimInput? {
        if (mode == AiPlayMode.OFF) {
            world.companion.active = false
            return null
        }
        world.companion.active = true
        world.companion.healCooldown = max(0f, world.companion.healCooldown - dt)
        world.companion.thinkTimer += dt
        if (world.companion.thinkTimer < 1f / 15f) return null
        world.companion.thinkTimer = 0f

        val playerCenterX = world.player.x + world.player.w * 0.5f
        val playerCenterY = world.player.y + world.player.h * 0.5f
        val companionDistance = hypot(playerCenterX - world.companion.x, playerCenterY - world.companion.y)
        var nearestEnemy: SimEnemy? = null
        var nearestEnemyDistance = Float.POSITIVE_INFINITY
        for (enemy in world.enemies) {
            if (enemy.dead) continue
            val distance = hypot(enemy.x - world.companion.x, enemy.y - world.companion.y)
            if (distance < nearestEnemyDistance) {
                nearestEnemy = enemy
                nearestEnemyDistance = distance
            }
        }
        val playerHealthPercent = (world.player.hp.toFloat() * 100f /
            world.player.maxHp.coerceAtLeast(1)).toInt().coerceIn(0, 100)
        val companionIntent = world.companionAiAgent.decide(
            NpcPerception3D(
                selfEntity = 10_000,
                playerEntity = 0,
                playerDistance = companionDistance / 16f,
                allyEntity = 0,
                allyHealthPercent = playerHealthPercent,
                enemyEntity = nearestEnemy?.id?.plus(1) ?: -1,
                enemyDistance = nearestEnemyDistance / 16f,
                enemyThreat = if (nearestEnemyDistance <= 192f) 70 else 0,
                healthPercent = 100,
                staminaPercent = 100,
                isInCombat = nearestEnemyDistance <= 192f
            ),
            world.simulationTick
        )

        val wantsFollow = companionIntent?.action == NpcAction3D.FOLLOW ||
            companionIntent?.action == NpcAction3D.HELP
        if (wantsFollow) {
            val targetX = world.player.x - world.player.facing * 26f
            val targetY = world.player.y - 22f
            world.companion.x += (targetX - world.companion.x) * 0.35f
            world.companion.y += (targetY - world.companion.y) * 0.35f
        }

        if (mode == AiPlayMode.COOP) {
            if (companionIntent?.action == NpcAction3D.HELP &&
                world.player.hp < world.player.maxHp && world.companion.healCooldown <= 0f) {
                world.player.hp = min(world.player.maxHp, world.player.hp + 15)
                world.companion.healCooldown = 6f
                world.companion.lastActionText = "Luma Auto-Heal (+15 HP)"
            } else {
                val threat = world.projectiles.firstOrNull { pr ->
                    if (pr.fromPlayer) false else {
                        val dx = pr.x - world.player.x
                        val dy = pr.y - world.player.y
                        dx * dx + dy * dy < 88f * 88f
                    }
                }
                if (threat != null) {
                    threat.fromPlayer = true
                    threat.vx = -threat.vx * 1.3f
                    world.companion.lastActionText = "Luma Reflected Bolt"
                } else {
                    world.companion.lastActionText = when (companionIntent?.action) {
                        NpcAction3D.FOLLOW -> "Luma Escorting Bowo"
                        NpcAction3D.HELP -> "Luma Supporting Bowo"
                        NpcAction3D.DEFEND -> "Luma Guarding Bowo"
                        else -> "Luma Standing By"
                    }
                }
            }
            return null
        }

        val incoming = world.projectiles.any { pr ->
            if (pr.fromPlayer) false else {
                val dx = pr.x - world.player.x
                val dy = pr.y - world.player.y
                dx * dx + dy * dy < 60f * 60f
            }
        }
        val targetShard = world.shards.firstOrNull { !it.collected }
        val targetSwitch = world.switches.firstOrNull { !it.active }
        val targetEnemy = world.enemies.firstOrNull { !it.dead }
        val goalX = when {
            world.gateUnlocked -> world.def.gate.x + 12f
            targetSwitch != null -> targetSwitch.x
            targetShard != null -> targetShard.x
            targetEnemy != null -> targetEnemy.x
            else -> world.def.gate.x + 12f
        }
        val dx = goalX - world.player.x
        val moveX = when {
            dx > 12f -> 1f
            dx < -12f -> -1f
            else -> 0f
        }
        val needJump = ((targetShard != null && targetShard.y < world.player.y - 28f) || incoming) && world.player.grounded
        val needAttack = targetEnemy != null && abs(targetEnemy.x - world.player.x) < 64f
        world.companion.lastActionText = if (incoming) "Autopilot Dash Parry!" else "Autopilot -> Gate"
        return SimInput(
            moveX = moveX,
            moveY = if (world.simKind == GenreSimulationKind.TOPDOWN) -0.2f else 0f,
            jumpPressed = needJump,
            jumpHeld = needJump,
            attackPressed = needAttack,
            dashPressed = incoming,
            burstPressed = world.player.energy >= 80f && needAttack
        )
    }

    fun stepGameWorld(
        world: GameWorld,
        rawInput: SimInput,
        rawDt: Float,
        cfg: SimConfig,
        aiMode: AiPlayMode = AiPlayMode.OFF
    ): List<SimEvent> {
        val events = mutableListOf<SimEvent>()
        stepGameWorldInto(world, rawInput, rawDt, cfg, events, aiMode)
        return events
    }

    /** Append events into a caller-owned buffer so the render loop can reuse it without per-tick list allocation. */
    internal fun stepGameWorldInto(
        world: GameWorld,
        rawInput: SimInput,
        rawDt: Float,
        cfg: SimConfig,
        events: MutableList<SimEvent>,
        aiMode: AiPlayMode = AiPlayMode.OFF
    ) {
        if (world.status != "playing") return
        val dt = fastClampDt(rawDt)
        if (world.hitstopTimer > 0f) {
            world.hitstopTimer = max(0f, world.hitstopTimer - dt)
            return
        }

        val aiOverride = stepAi15Hz(world, aiMode, dt)
        val input = aiOverride ?: rawInput

        world.time += dt
        world.shakeTimer = max(0f, world.shakeTimer - dt)
        world.laneSwitchCd = max(0f, world.laneSwitchCd - dt)
        world.lastPickupFlash = max(0f, world.lastPickupFlash - dt)

        val p = world.player
        p.attackTimer = max(0f, p.attackTimer - dt)
        p.attackCooldown = max(0f, p.attackCooldown - dt)
        p.dashTimer = max(0f, p.dashTimer - dt)
        p.dashCooldown = max(0f, p.dashCooldown - dt)
        p.parryTimer = max(0f, p.parryTimer - dt)
        p.invulnTimer = max(0f, p.invulnTimer - dt)
        p.hurtFlash = max(0f, p.hurtFlash - dt)
        p.energy = min(p.maxEnergy, p.energy + 12f * dt)
        p.stamina = min(100f, p.stamina + 18f * dt)

        // SpatialHashGrid index update for live enemies (Layer 2 zero-GC broadphase)
        world.spatial.clear()
        for (i in world.enemies.indices) {
            val e = world.enemies[i]
            if (!e.dead) {
                world.spatial.insert(e.id, e.x - e.w * 0.5f, e.y - e.h * 0.5f, e.w, e.h)
            }
        }

        val speedBase = 215f * cfg.speedMul * (world.customCharacter?.speedMul ?: 1f)

        when (world.simKind) {
            GenreSimulationKind.RUNNER -> {
                if (world.laneSwitchCd <= 0f && abs(input.moveY) > 0.45f) {
                    world.lane = (world.lane + if (input.moveY > 0f) 1 else -1).coerceIn(0, 2)
                    world.laneSwitchCd = 0.18f
                }
                world.trackDist += (180f * cfg.speedMul) * dt
                world.speedKmh = (120f + world.trackDist * 0.04f).toInt().toFloat().coerceAtMost(320f)
                p.x = (p.x + (95f + input.moveX * 140f) * dt).coerceIn(36f, world.def.worldWidth - 48f)
                p.y = 220f + world.lane * 48f
            }
            GenreSimulationKind.RHYTHM -> {
                if (world.laneSwitchCd <= 0f && abs(input.moveY) > 0.45f) {
                    world.lane = (world.lane + if (input.moveY > 0f) 1 else -1).coerceIn(0, 2)
                    world.laneSwitchCd = 0.16f
                }
                p.y = 200f + world.lane * 52f
                p.x = (p.x + input.moveX * 120f * dt).coerceIn(48f, world.def.worldWidth - 64f)
                for (note in world.beatNotes) {
                    if (note.hit || note.missed) continue
                    note.x -= 155f * dt
                    if (input.attackPressed && note.lane == world.lane && abs(note.x - p.x) < 42f) {
                        note.hit = true
                        world.comboCount++
                        world.score += 160 + world.comboCount * 20
                        events.add(SimEvent("parry", p.x - world.cameraX))
                    } else if (note.x < p.x - 48f) {
                        note.missed = true
                        world.comboCount = 0
                    }
                }
            }
            GenreSimulationKind.TOPDOWN, GenreSimulationKind.SHOOTER, GenreSimulationKind.BRAWLER, GenreSimulationKind.DEFENSE -> {
                p.vx = input.moveX * speedBase
                p.vy = input.moveY * speedBase
                val nx = (p.x + p.vx * dt).coerceIn(16f, world.def.worldWidth - p.w - 16f)
                val ny = (p.y + p.vy * dt).coerceIn(48f, world.def.groundY - p.h)
                p.x = nx
                p.y = ny
                for (obs in world.obstacles) {
                    if (rectsOverlap(p.x, p.y, p.w, p.h, obs.x, obs.y, obs.w, obs.h)) {
                        val cx = p.x + p.w * 0.5f; val cy = p.y + p.h * 0.5f
                        val ox = obs.x + obs.w * 0.5f; val oy = obs.y + obs.h * 0.5f
                        val dx = cx - ox; val dy = cy - oy
                        val pxOverlap = (p.w + obs.w) * 0.5f - abs(dx)
                        val pyOverlap = (p.h + obs.h) * 0.5f - abs(dy)
                        if (pxOverlap < pyOverlap) {
                            p.x += if (dx >= 0f) pxOverlap else -pxOverlap
                        } else {
                            p.y += if (dy >= 0f) pyOverlap else -pyOverlap
                        }
                    }
                }
                if (input.moveX > 0.1f) p.facing = 1 else if (input.moveX < -0.1f) p.facing = -1
            }
            else -> {
                val prevX = p.x
                val prevY = p.y
                if (abs(input.moveX) > 0.08f) {
                    p.facing = if (input.moveX > 0f) 1 else -1
                }
                if (p.dashTimer > 0f) {
                    p.vx = p.facing * 420f
                } else {
                    val accel = if (cfg.physicsMode == PhysicsMode.REALISTIC) 0.18f else 0.35f
                    p.vx += (input.moveX * speedBase - p.vx) * accel
                }

                val grav = when {
                    cfg.physicsMode == PhysicsMode.ZERO_G -> 180f * cfg.gravityMul
                    cfg.physicsMode == PhysicsMode.REALISTIC -> 980f * cfg.gravityMul
                    else -> 860f * cfg.gravityMul
                }
                p.vy += grav * dt

                if (p.grounded) {
                    p.coyoteTimer = 0.11f
                    if (world.genreId == "metroidvania") world.doubleJumpsLeft = 1
                } else {
                    p.coyoteTimer = max(0f, p.coyoteTimer - dt)
                }

                if (input.jumpPressed) {
                    p.jumpBufferTimer = 0.12f
                } else {
                    p.jumpBufferTimer = max(0f, p.jumpBufferTimer - dt)
                }

                if (p.jumpBufferTimer > 0f && (p.coyoteTimer > 0f || world.doubleJumpsLeft > 0)) {
                    if (p.coyoteTimer <= 0f) world.doubleJumpsLeft = max(0, world.doubleJumpsLeft - 1)
                    p.vy = -375f
                    p.grounded = false
                    p.coyoteTimer = 0f
                    p.jumpBufferTimer = 0f
                    events.add(SimEvent("jump", p.x - world.cameraX))
                }
                if (!input.jumpHeld && p.vy < -150f) {
                    p.vy *= 0.85f
                }

                val candX = (p.x + p.vx * dt).coerceIn(12f, world.def.worldWidth - p.w - 12f)
                val candY = p.y + p.vy * dt
                val validated = validateMoveBounds(prevX, prevY, candX, candY)
                p.x = validated.first
                p.y = validated.second

                p.grounded = false
                if (p.y + p.h >= world.def.groundY) {
                    p.y = world.def.groundY - p.h
                    p.vy = 0f
                    p.grounded = true
                }
                for (plat in world.def.platforms) {
                    val prevBottom = prevY + p.h
                    val curBottom = p.y + p.h
                    if (p.vy >= 0f && prevBottom <= plat.y + 8f && curBottom >= plat.y &&
                        p.x + p.w > plat.x + 4f && p.x < plat.x + plat.w - 4f
                    ) {
                        p.y = plat.y - p.h
                        p.vy = 0f
                        p.grounded = true
                    }
                }
            }
        }

        // Actions: Dash & Attack & Burst
        if (input.dashPressed && p.dashCooldown <= 0f) {
            p.dashTimer = 0.18f
            p.dashCooldown = 0.65f
            p.parryTimer = 0.24f
            p.invulnTimer = 0.22f
            p.stamina = max(0f, p.stamina - 18f)
            events.add(SimEvent("dash", p.x - world.cameraX))
        }

        if (input.attackPressed && p.attackCooldown <= 0f) {
            p.attackTimer = 0.22f
            p.attackCooldown = 0.34f
            p.stamina = max(0f, p.stamina - 10f)
            events.add(SimEvent("attack", p.x - world.cameraX))
            if (world.simKind == GenreSimulationKind.SHOOTER) {
                for (ang in shooterSpreadAngles) {
                    if (world.projectiles.size >= MAX_PROJECTILES) break
                    world.projectiles.add(
                        SimProjectile(
                            id = world.nextProjId++,
                            x = p.x + p.w * 0.5f,
                            y = p.y + p.h * 0.5f,
                            vx = cos(ang) * 380f * p.facing,
                            vy = sin(ang) * 240f,
                            fromPlayer = true,
                            damage = 18,
                            life = 1.4f
                        )
                    )
                }
            }
        }

        if (input.burstPressed && p.energy >= 45f) {
            p.energy -= 45f
            world.shakeTimer = 0.28f
            events.add(SimEvent("burst", p.x - world.cameraX))
            for (i in 0 until 10) {
                val a = (i / 10f) * (2f * PI.toFloat())
                world.particles.spawn(p.x + p.w * 0.5f, p.y + p.h * 0.5f, cos(a) * 140f, sin(a) * 140f, 0.45f, 4f, 1)
            }
            for (e in world.enemies) {
                if (!e.dead) {
                    val edx = e.x - p.x
                    val edy = e.y - p.y
                    if (edx * edx + edy * edy < 120f * 120f) {
                        damageEnemy(world, e, 36, events, cfg)
                    }
                }
            }
        }

        if (world.simKind == GenreSimulationKind.DEFENSE && input.burstPressed && world.turrets.size < 4) {
            world.turrets.add(SimTurret(world.turrets.size + 1, p.x, p.y))
        }

        // Melee hit check via SpatialHashGrid broadphase
        if (p.attackTimer > 0.12f) {
            val atkX = if (p.facing > 0) p.x + p.w * 0.5f else p.x - 42f
            val atkY = p.y - 6f
            val candidateCount = world.spatial.queryInto(atkX, atkY, 46f, p.h + 12f, world.meleeQueryScratch)
            for (idx in 0 until candidateCount) {
                val eid = world.meleeQueryScratch[idx]
                val e = world.enemies.getOrNull(eid) ?: continue
                if (!e.dead && e.hurtFlash <= 0f && rectsOverlap(atkX, atkY, 46f, p.h + 12f, e.x - e.w * 0.5f, e.y - e.h * 0.5f, e.w, e.h)) {
                    damageEnemy(world, e, 22, events, cfg)
                }
            }
        }

        // Pickups: Shards & Coins
        val playerCenterX = p.x + p.w * 0.5f
        val playerCenterY = p.y + p.h * 0.5f
        for (sh in world.shards) {
            if (!sh.collected) {
                val sdx = sh.x - playerCenterX
                val sdy = sh.y - playerCenterY
                if (sdx * sdx + sdy * sdy < 28f * 28f) {
                    sh.collected = true
                    world.shardsTotal++
                    world.score += 100
                    world.lastPickupFlash = 0.25f
                    events.add(SimEvent("shard", sh.x - world.cameraX))
                    applyEventRule(world, "shard_collect", cfg)
                }
            }
        }
        for (coin in world.coins) {
            if (coin.collected) continue
            if (world.simKind == GenreSimulationKind.COLLECTOR) {
                val dx = playerCenterX - coin.x
                val dy = playerCenterY - coin.y
                val dSq = dx * dx + dy * dy
                if (dSq < 160f * 160f && dSq > 1f) {
                    val d = kotlin.math.sqrt(dSq)
                    coin.x += (dx / d) * 170f * dt
                    coin.y += (dy / d) * 170f * dt
                }
            }
            val cdx = coin.x - playerCenterX
            val cdy = coin.y - playerCenterY
            if (cdx * cdx + cdy * cdy < 24f * 24f) {
                coin.collected = true
                world.coinsTotal++
                world.score += 25
                world.lastPickupFlash = 0.22f
                events.add(SimEvent("coin", coin.x - world.cameraX))
            }
        }

        val playerFootY = p.y + p.h
        for (sw in world.switches) {
            if (!sw.active) {
                val swdx = sw.x - playerCenterX
                val swdy = sw.y - playerFootY
                if (swdx * swdx + swdy * swdy < 30f * 30f) {
                    sw.active = true
                    world.score += 75
                    events.add(SimEvent("switch", sw.x - world.cameraX))
                    applyEventRule(world, "switch_activated", cfg)
                }
            }
        }

        for (t in world.turrets) {
            t.cooldown -= dt
            if (t.cooldown <= 0f) {
                t.cooldown = 0.9f
                val target = world.enemies.firstOrNull { !it.dead }
                if (target != null && world.projectiles.size < MAX_PROJECTILES) {
                    val dx = target.x - t.x; val dy = target.y - t.y
                    val d = hypot(dx, dy).coerceAtLeast(1f)
                    world.projectiles.add(SimProjectile(world.nextProjId++, t.x, t.y, (dx / d) * 260f, (dy / d) * 260f, true, 16, 1.5f))
                }
            }
        }

        updateEnemyAi(world)

        for (e in world.enemies) {
            if (e.dead) {
                e.koProgress = min(1f, e.koProgress + dt * 2.5f)
                continue
            }
            e.hurtFlash = max(0f, e.hurtFlash - dt)
            if (e.archetype == "boss_kala") {
                val hpRatio = e.hp.toFloat() / e.maxHp
                val newPhase = when {
                    hpRatio <= 0.34f -> 3
                    hpRatio <= 0.67f -> 2
                    else -> 1
                }
                if (newPhase != e.bossPhase) {
                    e.bossPhase = newPhase
                    events.add(SimEvent("boss_phase", e.x - world.cameraX))
                }
            }

            val spd = when (e.archetype) {
                "boss_kala" -> 58f + e.bossPhase * 18f
                "sentinel" -> 64f
                else -> 48f
            }
            updateEnemyAiMovement(world, e, spd, dt)

            e.attackTimer -= dt
            e.telegraphTimer = if (e.aiCommand == NpcWorldCommandKind3D.ATTACK && e.attackTimer < 0.45f) 1f else 0f
            if (e.aiCommand == NpcWorldCommandKind3D.ATTACK && e.attackTimer <= 0f &&
                (e.archetype == "wisp" || e.archetype == "boss_kala")) {
                e.attackTimer = if (e.archetype == "boss_kala") max(1.1f, 2.2f - e.bossPhase * 0.35f) else 2.2f
                val dx = (p.x + p.w * 0.5f) - e.x
                val dy = (p.y + p.h * 0.5f) - e.y
                val count = if (e.archetype == "boss_kala") e.bossPhase else 1
                for (c in 0 until count) {
                    if (world.projectiles.size >= MAX_PROJECTILES) break
                    val spread = (c - (count - 1) * 0.5f) * 0.25f
                    val baseAngle = kotlin.math.atan2(dy, dx) + spread
                    world.projectiles.add(
                        SimProjectile(
                            world.nextProjId++,
                            e.x,
                            e.y,
                            cos(baseAngle) * 185f,
                            sin(baseAngle) * 185f,
                            fromPlayer = false,
                            damage = if (e.archetype == "boss_kala") 16 else 12,
                            life = 2.6f
                        )
                    )
                }
            }

            if (!cfg.practiceMode && p.invulnTimer <= 0f && rectsOverlap(p.x, p.y, p.w, p.h, e.x - e.w * 0.5f, e.y - e.h * 0.5f, e.w, e.h)) {
                if (p.parryTimer > 0f) {
                    damageEnemy(world, e, 16, events, cfg)
                    events.add(SimEvent("parry", p.x - world.cameraX))
                } else {
                    val contactDamage = if (e.archetype == "boss_kala") 22 else 14
                    val appliedContactDamage = if (e.aiCommand == NpcWorldCommandKind3D.DEFEND) max(1, contactDamage / 2) else contactDamage
                    world.enemyAiAgents.getOrNull(e.id)?.let { agent ->
                        NpcWorldMemoryBridge3D.record(agent, "hit-player", 0, appliedContactDamage, world.simulationTick)
                    }
                    damagePlayer(world, appliedContactDamage, events)
                }
            }
        }

        val itProj = world.projectiles.iterator()
        while (itProj.hasNext()) {
            val pr = itProj.next()
            pr.x += pr.vx * dt
            pr.y += pr.vy * dt
            pr.life -= dt
            if (pr.life <= 0f) {
                itProj.remove()
                continue
            }
            if (pr.fromPlayer) {
                val hitEnemy = world.enemies.firstOrNull { e ->
                    if (e.dead) false else {
                        val hdx = e.x - pr.x
                        val hdy = e.y - pr.y
                        val threshold = e.w * 0.6f + pr.r
                        hdx * hdx + hdy * hdy < threshold * threshold
                    }
                }
                if (hitEnemy != null) {
                    damageEnemy(world, hitEnemy, pr.damage, events, cfg)
                    itProj.remove()
                }
            } else if (rectsOverlap(pr.x - pr.r, pr.y - pr.r, pr.r * 2f, pr.r * 2f, p.x, p.y, p.w, p.h)) {
                if (p.parryTimer > 0f) {
                    pr.fromPlayer = true
                    pr.vx = -pr.vx * 1.4f
                    pr.vy = -pr.vy * 1.4f
                    world.score += 60
                    events.add(SimEvent("parry", p.x - world.cameraX))
                } else if (!cfg.practiceMode && p.invulnTimer <= 0f) {
                    damagePlayer(world, pr.damage, events)
                    itProj.remove()
                }
            }
        }

        val bossAlive = world.def.hasBoss && world.enemies.any { it.archetype == "boss_kala" && !it.dead }
        val activeSwitches = world.switches.count { it.active }
        val wasUnlocked = world.gateUnlocked
        if (world.shardsTotal >= world.def.requiredShards && activeSwitches >= world.def.requiredSwitches && !bossAlive) {
            world.gateUnlocked = true
        }
        if (!wasUnlocked && world.gateUnlocked) {
            events.add(SimEvent("gate", world.def.gate.x - world.cameraX))
        }

        if (world.gateUnlocked && rectsOverlap(p.x, p.y, p.w, p.h, world.def.gate.x, world.def.gate.y, world.def.gate.w, world.def.gate.h)) {
            if (world.level >= 3) {
                world.status = "victory"
                world.score += 500
                events.add(SimEvent("victory", 0f))
            } else {
                world.status = "level_clear"
                world.score += 300
                events.add(SimEvent("level_clear", 0f))
            }
        }

        // Animation FSM + FD Lite v2 Pose + MotionMatch120 + Cloak Spring
        p.animState = when {
            p.hp <= 0 -> CharacterAnimState.KO
            p.hurtFlash > 0f -> CharacterAnimState.HURT
            p.dashTimer > 0f -> CharacterAnimState.DASH
            p.attackTimer > 0f -> CharacterAnimState.ATTACK
            !p.grounded && p.vy < -20f -> CharacterAnimState.JUMP
            !p.grounded && p.vy > 20f -> CharacterAnimState.FALL
            abs(p.vx) > 22f || abs(p.vy) > 22f -> CharacterAnimState.WALK
            else -> CharacterAnimState.IDLE
        }
        p.fdPose = when {
            world.lastPickupFlash > 0f -> FdLitePoseId.PICKUP
            p.animState == CharacterAnimState.ATTACK && world.genreId == "fighting" -> FdLitePoseId.TAEKWONDO
            else -> FdLitePipeline.fromCharacterAnimState(p.animState)
        }
        world.motionMatcher.blendToSpeedPose(hypot(p.vx, p.vy), dt * 12f)
        val fsmTarget = QolbuCore.CHARACTER_FSM_TABLE.find { it.state == p.animState }?.cloakTargetAngle ?: -0.1f
        QolbuCore.stepCloakSpring(p.cloakSpring, fsmTarget, p.vx, dt)
        world.particles.step(dt)
        world.cameraX = (p.x - 220f).coerceIn(0f, max(0f, world.def.worldWidth - 520f))

        // Viewport frustum culling count using Culling.isRectInViewport
        val vp = ViewportBounds(world.cameraX, world.cameraX + 540f, 0f, world.def.worldHeight)
        var culled = 0
        for (e in world.enemies) {
            if (!e.dead && !Culling.isRectInViewport(e.x - e.w * 0.5f, e.y - e.h * 0.5f, e.w, e.h, vp)) {
                culled++
            }
        }
        for (plat in world.def.platforms) {
            if (!Culling.isRectInViewport(plat.x, plat.y, plat.w, plat.h, vp)) culled++
        }
        world.lastCulledCount = culled
        return
    }

    /** Runs bounded decisions, validates intents through the world bridge, and applies commands as intent only. */
    private fun updateEnemyAi(world: GameWorld) {
        if (world.simulationTick < Long.MAX_VALUE) world.simulationTick++
        val player = world.player
        world.enemyAiScheduler.update(world.simulationTick, { agent ->
            val enemy = world.enemies.getOrNull(agent.profile.homeAnchor)
            if (enemy == null || enemy.dead) null else {
                val distance = hypot(player.x + player.w * 0.5f - enemy.x, player.y + player.h * 0.5f - enemy.y)
                val scaledDistance = distance / 16f
                NpcPerception3D(
                    selfEntity = enemy.id + 1, playerEntity = 0,
                    playerDistance = scaledDistance, enemyEntity = 0, enemyDistance = scaledDistance,
                    enemyThreat = if (player.attackTimer > 0f || player.dashTimer > 0f) 90 else 35,
                    healthPercent = ((enemy.hp.toFloat() / enemy.maxHp.coerceAtLeast(1)) * 100f).toInt().coerceIn(0, 100),
                    staminaPercent = 100, homeVisible = true, isInCombat = distance <= 192f
                )
            }
        })
        for (agent in world.enemyAiAgents) {
            val intent = agent.currentIntent() ?: continue
            if (intent.decisionTick == world.simulationTick) world.enemyCommandDispatcher.enqueue(intent)
        }
        world.enemyCommandDispatcher.dispatch(NpcWorldCommandConsumer3D { command ->
            val agent = world.enemyAiAgents.firstOrNull { it.profile.id == command.npcId }
            val enemy = agent?.let { world.enemies.getOrNull(it.profile.homeAnchor) }
            if (enemy == null || enemy.dead) false else {
                if (command.kind == NpcWorldCommandKind3D.ATTACK &&
                    enemy.aiCommand != NpcWorldCommandKind3D.ATTACK) {
                    enemy.attackTimer = if (enemy.archetype == "boss_kala") 0.85f else 0.55f
                }
                enemy.aiCommand = command.kind
                enemy.aiMood = command.mood
                true
            }
        })
    }

    private fun updateEnemyAiMovement(world: GameWorld, enemy: SimEnemy, speed: Float, dt: Float) {
        val playerX = world.player.x + world.player.w * 0.5f
        when (enemy.aiCommand) {
            NpcWorldCommandKind3D.ATTACK, NpcWorldCommandKind3D.MOVE_TO,
            NpcWorldCommandKind3D.INVESTIGATE, NpcWorldCommandKind3D.TRACK,
            NpcWorldCommandKind3D.STEALTH_APPROACH -> {
                val dx = playerX - enemy.x
                val direction = if (abs(dx) <= 6f) 0f else if (dx > 0f) 1f else -1f
                val multiplier = if (enemy.aiCommand == NpcWorldCommandKind3D.STEALTH_APPROACH) 0.65f else 1f
                enemy.vx = direction * speed * multiplier
                enemy.x = (enemy.x + enemy.vx * dt).coerceIn(enemy.patrolMinX, enemy.patrolMaxX)
            }
            NpcWorldCommandKind3D.FLEE -> {
                val dx = enemy.x - playerX
                val direction = if (abs(dx) <= 1f) {
                    if (enemy.x < world.def.worldWidth * 0.5f) -1f else 1f
                } else if (dx > 0f) 1f else -1f
                enemy.vx = direction * speed
                enemy.x = (enemy.x + enemy.vx * dt).coerceIn(enemy.patrolMinX, enemy.patrolMaxX)
            }
            NpcWorldCommandKind3D.DEFEND, NpcWorldCommandKind3D.STOP_MOVEMENT,
            NpcWorldCommandKind3D.REST, NpcWorldCommandKind3D.TALK,
            NpcWorldCommandKind3D.TRADE, NpcWorldCommandKind3D.HELP,
            NpcWorldCommandKind3D.INTERACT, NpcWorldCommandKind3D.SEEK_SHADE -> enemy.vx = 0f
            else -> {
                if (enemy.vx == 0f) enemy.vx = speed
                enemy.x += enemy.vx * dt
                if (enemy.x < enemy.patrolMinX) { enemy.x = enemy.patrolMinX; enemy.vx = speed }
                if (enemy.x > enemy.patrolMaxX) { enemy.x = enemy.patrolMaxX; enemy.vx = -speed }
            }
        }
    }

    private fun damageEnemy(
        world: GameWorld,
        e: SimEnemy,
        dmg: Int,
        events: MutableList<SimEvent>,
        cfg: SimConfig
    ) {
        e.hp = max(0, e.hp - dmg)
        world.enemyAiAgents.getOrNull(e.id)?.let { agent ->
            NpcWorldMemoryBridge3D.record(agent, "took-damage", 0, dmg.coerceIn(0, 100), world.simulationTick)
        }
        e.hurtFlash = 0.16f
        world.hitstopTimer = 0.035f
        world.shakeTimer = max(world.shakeTimer, 0.12f)
        events.add(SimEvent("hit", e.x - world.cameraX))
        if (e.hp <= 0 && !e.dead) {
            e.dead = true
            world.enemyAiAgents.getOrNull(e.id)?.let { agent ->
                NpcWorldMemoryBridge3D.record(agent, "defeated", 0, 100, world.simulationTick)
            }
            world.kills++
            world.score += if (e.archetype == "boss_kala") 400 else 100
            applyEventRule(world, "enemy_defeated", cfg)
        }
    }

    private fun damagePlayer(world: GameWorld, dmg: Int, events: MutableList<SimEvent>) {
        world.player.hp = max(0, world.player.hp - dmg)
        world.player.invulnTimer = 0.65f
        world.player.hurtFlash = 0.2f
        world.shakeTimer = 0.2f
        events.add(SimEvent("hurt", 0f))
        if (world.player.hp <= 0) {
            world.status = "gameover"
            events.add(SimEvent("gameover", 0f))
        }
    }

    private fun applyEventRule(world: GameWorld, condition: String, cfg: SimConfig) {
        for (rule in cfg.eventRules) {
            if (!rule.enabled || rule.condition != condition) continue
            when (rule.action) {
                "score_100" -> world.score += 100
                "heal_10" -> world.player.hp = min(world.player.maxHp, world.player.hp + 10)
                "bonus_coin" -> world.coinsTotal += 5
            }
        }
    }

    private fun rectsOverlap(ax: Float, ay: Float, aw: Float, ah: Float, bx: Float, by: Float, bw: Float, bh: Float): Boolean {
        return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by
    }

    fun extractWorldSaveProgress(world: GameWorld): WorldSaveProgress {
        return WorldSaveProgress(
            genreId = world.genreId,
            playerX = world.player.x,
            playerY = world.player.y,
            facing = world.player.facing,
            time = world.time,
            collectedShards = world.shards.filter { it.collected }.map { it.id },
            collectedCoins = world.coins.filter { it.collected }.map { it.id },
            activeSwitches = world.switches.filter { it.active }.map { it.id },
            defeatedEnemies = world.enemies.filter { it.dead }.map { it.id },
            vnStep = world.vnStep
        )
    }

    fun restoreWorldFromSave(save: SaveSlotData, customChar: GeneratedCharacterSpec? = null): GameWorld {
        val genreId = save.worldState?.genreId ?: "platformer"
        val world = createLevelWorld(save.level, customChar, genreId)
        world.player.hp = save.hp.coerceIn(1, world.player.maxHp)
        world.player.energy = save.energy.toFloat().coerceIn(0f, world.player.maxEnergy)
        world.coinsTotal = save.coins
        world.score = save.score
        world.kills = save.kills
        world.potions = save.potions
        val ws = save.worldState ?: return world
        world.player.x = ws.playerX
        world.player.y = ws.playerY
        world.player.facing = ws.facing
        world.time = ws.time
        world.vnStep = ws.vnStep
        ws.collectedShards.forEach { id -> world.shards.find { it.id == id }?.collected = true }
        ws.collectedCoins.forEach { id -> world.coins.find { it.id == id }?.collected = true }
        ws.activeSwitches.forEach { id -> world.switches.find { it.id == id }?.active = true }
        ws.defeatedEnemies.forEach { id ->
            world.enemies.find { it.id == id }?.let { it.dead = true; it.hp = 0 }
        }
        world.shardsTotal = world.shards.count { it.collected }
        val bossAlive = world.def.hasBoss && world.enemies.any { it.archetype == "boss_kala" && !it.dead }
        if (world.shardsTotal >= world.def.requiredShards && world.switches.count { it.active } >= world.def.requiredSwitches && !bossAlive) {
            world.gateUnlocked = true
        }
        return world
    }

    fun toHudSnapshot(world: GameWorld, fps: Int, dynamicScale: Float, aiMode: AiPlayMode): HudSnapshot {
        val boss = world.enemies.firstOrNull { it.archetype == "boss_kala" && !it.dead }
        val vnNode = if (world.simKind == GenreSimulationKind.VISUAL_NOVEL) {
            GameSimulationData.VN_STORY_NODES.getOrNull(world.vnStep)
        } else null
        val obj = when {
            world.gateUnlocked -> "Masuk ke Gerbang Cahaya Timur!"
            world.def.hasBoss && boss != null -> "Kalahkan Boss Kala & kumpulkan Light Shard (${world.shardsTotal}/${world.def.requiredShards})"
            world.def.requiredSwitches > 0 -> "Aktifkan ${world.def.requiredSwitches} saklar & ambil ${world.def.requiredShards} Shard"
            else -> "Kumpulkan ${world.def.requiredShards} Light Shard untuk buka Gerbang"
        }
        val dayPhase = when (((world.time % 80f) / 20f).toInt()) {
            0 -> "Pagi"
            1 -> "Siang"
            2 -> "Senja"
            else -> "Malam"
        }
        world.fastFmt.formatHudChars(world.player.hp, fps, world.score)
        return HudSnapshot(
            level = world.level,
            levelName = world.def.name,
            hp = world.player.hp,
            maxHp = world.player.maxHp,
            energy = world.player.energy.toInt(),
            maxEnergy = world.player.maxEnergy.toInt(),
            coins = world.coinsTotal,
            shards = world.shardsTotal,
            requiredShards = world.def.requiredShards,
            switchesActive = world.switches.count { it.active },
            requiredSwitches = world.def.requiredSwitches,
            potions = world.potions,
            score = world.score,
            kills = world.kills,
            gateUnlocked = world.gateUnlocked,
            fps = fps,
            dynamicScale = dynamicScale,
            drawCalls = 11 + world.enemies.count { !it.dead } + world.projectiles.size - world.lastCulledCount.coerceAtMost(4),
            culledCount = world.lastCulledCount,
            activeEntities = 4 + world.enemies.size + world.projectiles.size,
            heapMb = 16.4f + world.projectiles.size * 0.08f,
            bossHp = boss?.hp ?: 0,
            bossMaxHp = boss?.maxHp ?: 0,
            bossPhase = boss?.bossPhase ?: 1,
            objective = obj,
            parryFlash = world.player.parryTimer > 0f,
            genreId = world.genreId,
            simKind = world.simKind,
            aiMode = aiMode,
            aiCompanionActive = world.companion.active,
            aiStatusText = world.companion.lastActionText,
            comboCount = world.comboCount,
            waveNumber = world.waveNumber,
            trackDist = world.trackDist.toInt(),
            speedKmh = world.speedKmh.toInt(),
            dayPhase = dayPhase,
            stamina = world.player.stamina.toInt(),
            vnDialog = vnNode?.let {
                VnDialogView(
                    speaker = it.speaker,
                    text = it.text,
                    step = world.vnStep + 1,
                    totalSteps = GameSimulationData.VN_STORY_NODES.size,
                    choices = it.choices.map { c -> c.first }
                )
            }
        )
    }
}
