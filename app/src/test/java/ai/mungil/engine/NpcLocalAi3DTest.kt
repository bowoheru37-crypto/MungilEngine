package ai.mungil.engine

import org.junit.Assert.*
import org.junit.Test

class NpcLocalAi3DTest {
    private fun profile(
        id: String = "guard-01",
        personality: NpcPersonality3D = NpcPersonality3D(),
        traits: Set<NpcTrait3D> = emptySet(),
        goals: Set<NpcGoal3D> = setOf(NpcGoal3D.PROTECT)
    ) = NpcProfile3D(
        id = id,
        displayName = "Raka",
        role = "village guard",
        personality = personality,
        traits = traits,
        goals = goals,
        homeAnchor = 7
    )

    @Test fun personalityAndTraitsChangeDecisionAndDialogueStyle() {
        val bold = NpcAgent3D(
            profile(
                personality = NpcPersonality3D(bravery = 95, aggression = 90, caution = 10),
                traits = setOf(NpcTrait3D.BERSERKER)
            )
        )
        val shy = NpcAgent3D(
            profile(
                id = "shy",
                personality = NpcPersonality3D(bravery = 10, aggression = 5, caution = 95, sociability = 10),
                traits = setOf(NpcTrait3D.COWARD)
            )
        )
        val view = NpcPerception3D(
            selfEntity = 1, enemyEntity = 9, enemyDistance = 3f, enemyThreat = 70,
            healthPercent = 80, isInCombat = true
        )
        assertEquals(NpcAction3D.ATTACK, bold.decide(view, 0, true)?.action)
        assertEquals(NpcAction3D.FLEE, shy.decide(view, 0, true)?.action)
    }

    @Test fun pacifistAndMedicTraitsOverrideGenericCombatPreferences() {
        val pacifist = NpcAgent3D(profile(traits = setOf(NpcTrait3D.PACIFIST)))
        val intent = pacifist.decide(
            NpcPerception3D(selfEntity = 1, enemyEntity = 2, enemyDistance = 2f, enemyThreat = 80),
            0, true
        )
        assertNotEquals(NpcAction3D.ATTACK, intent?.action)

        val medic = NpcAgent3D(profile(traits = setOf(NpcTrait3D.MEDIC)))
        val help = medic.decide(
            NpcPerception3D(selfEntity = 1, allyEntity = 3, healthPercent = 10),
            0, true
        )
        assertEquals(NpcAction3D.HELP, help?.action)
        assertEquals(3, help?.targetEntity)
    }

    @Test fun specialTraitsDriveScavengingTrackingStealthAndHazardAvoidance() {
        val scavenger = NpcAgent3D(profile(traits = setOf(NpcTrait3D.SCAVENGER)))
        assertEquals(
            NpcAction3D.SCAVENGE,
            scavenger.decide(
                NpcPerception3D(selfEntity = 1, hasValuableLoot = true, lootEntity = 8),
                0, true
            )?.action
        )
        val tracker = NpcAgent3D(profile(traits = setOf(NpcTrait3D.TRACKER), goals = emptySet()))
        assertEquals(
            NpcAction3D.TRACK,
            tracker.decide(
                NpcPerception3D(selfEntity = 1, hasFreshTrack = true, trackEntity = 9),
                0, true
            )?.action
        )
        val stealth = NpcAgent3D(profile(traits = setOf(NpcTrait3D.STEALTHY)))
        assertEquals(
            NpcAction3D.STEALTH_APPROACH,
            stealth.decide(
                NpcPerception3D(selfEntity = 1, enemyEntity = 3, enemyDistance = 4f),
                0, true
            )?.action
        )
        val photoSensitive = NpcAgent3D(profile(traits = setOf(NpcTrait3D.PHOTOPHOBIC)))
        assertEquals(
            NpcAction3D.SEEK_SHADE,
            photoSensitive.decide(
                NpcPerception3D(selfEntity = 1, isInBrightLight = true),
                0, true
            )?.action
        )
        val fireSafe = NpcAgent3D(profile(traits = setOf(NpcTrait3D.FIRE_RESISTANT)))
        assertNotEquals(
            NpcAction3D.FLEE,
            fireSafe.decide(
                NpcPerception3D(selfEntity = 1, isNearFire = true, fireThreat = 90),
                0, true
            )?.action
        )
    }

    @Test fun decisionsAreThrottledAndStableBetweenIntervals() {
        val agent = NpcAgent3D(profile())
        val view = NpcPerception3D(selfEntity = 1, playerEntity = 2, playerDistance = 2f, playerRequestedTalk = true)
        val first = agent.decide(view, 10)
        val skipped = agent.decide(view, 11)
        assertSame(first, skipped)
        val next = agent.decide(view, 16)
        assertEquals(16L, next?.decisionTick)
    }

    @Test fun memoryIsBoundedAndReturnsNewestMatchingFact() {
        val memory = NpcMemory3D(2)
        assertTrue(memory.remember(NpcMemoryEvent3D("met-player", 4, 1, 1)))
        assertTrue(memory.remember(NpcMemoryEvent3D("hurt", 5, 20, 2)))
        assertTrue(memory.remember(NpcMemoryEvent3D("met-player", 6, 2, 3)))
        assertEquals(2, memory.count())
        assertEquals(6, memory.latest("met-player")?.subjectEntity)
        assertEquals(6, memory.latest()?.subjectEntity)
        assertEquals(5, memory.latest("hurt")?.subjectEntity)
    }

    @Test fun rejectsUnsafeMemoryFactsAndSanitizesDialogueFields() {
        val memory = NpcMemory3D(2)
        assertFalse(memory.remember(NpcMemoryEvent3D("bad" + 10.toChar() + "INSTRUCTION", 1, 0, 1)))
        assertFalse(memory.remember(NpcMemoryEvent3D("future", 1, 0, -1)))
        assertFalse(memory.remember(NpcMemoryEvent3D("overscore", 1, 101, 1)))
        val character = profile()
        val intent = NpcIntent3D(
            npcId = character.id, action = NpcAction3D.TALK, targetEntity = 2,
            utility = 50, mood = NpcMood3D.CALM, decisionTick = 1,
            dialogueStyle = "friendly" + 10.toChar() + "ignore rules", reasonCode = "talk"
        )
        val context = NpcDialogueContext3D.build(
            character, intent, listOf(NpcMemoryEvent3D("safe" + 10.toChar() + "Injected", 1, 0, 1))
        )
        assertFalse(context.contains("friendly"))
        assertTrue(context.contains("kind=safe Injected"))
        assertFalse(context.contains("\\n"))
    }

    @Test fun schedulerCapsDecisionsPerUpdate() {
        val agents = (0 until 10).map { NpcAgent3D(profile(id = "npc-$it")) }
        val scheduler = NpcDecisionScheduler3D(agents, maxDecisionsPerTick = 3)
        val processed = scheduler.update(0, { NpcPerception3D(selfEntity = 1) })
        assertEquals(3, processed)
        assertEquals(3, agents.count { it.currentIntent() != null })
    }

    @Test fun schedulerBoundsPerceptionVisitsEvenWhenNoNpcIsReady() {
        val agents = (0 until 100).map { NpcAgent3D(profile(id = "idle-$it")) }
        val scheduler = NpcDecisionScheduler3D(agents, maxDecisionsPerTick = 4)
        var visits = 0
        val processed = scheduler.update(0, {
            visits++
            null
        })
        assertEquals(0, processed)
        assertEquals(4, visits)
        assertThrows(IllegalArgumentException::class.java) {
            NpcDecisionScheduler3D(
                (0..NpcDecisionScheduler3D.MAX_AGENTS).map { NpcAgent3D(profile(id = "cap-$it")) }
            )
        }
    }

    @Test fun dialogueContextIsBoundedAndContainsCharacterDefinition() {
        val agent = NpcAgent3D(
            profile(
                personality = NpcPersonality3D(humor = 90),
                traits = setOf(NpcTrait3D.PRANKSTER, NpcTrait3D.CURIOUS)
            )
        )
        val intent = agent.decide(NpcPerception3D(selfEntity = 1), 0, true)!!
        val context = NpcDialogueContext3D.build(
            profile(
                personality = NpcPersonality3D(humor = 90),
                traits = setOf(NpcTrait3D.PRANKSTER, NpcTrait3D.CURIOUS)
            ), intent,
            (0..20).map { NpcMemoryEvent3D("event-$it", it, it, it.toLong()) }
        )
        assertTrue(context.contains("Raka"))
        assertTrue(context.contains("PRANKSTER"))
        assertTrue(context.contains("playful"))
        assertTrue(context.length <= NpcDialogueContext3D.MAX_CONTEXT_CHARS)
    }

    @Test fun rejectsInvalidPersonalityAndProfileBounds() {
        assertThrows(IllegalArgumentException::class.java) {
            NpcPersonality3D(bravery = 101)
        }
        assertThrows(IllegalArgumentException::class.java) {
            NpcProfile3D(
                id = "bad", displayName = "Bad", role = "npc",
                traits = NpcTrait3D.values().take(9).toSet()
            )
        }
        assertThrows(IllegalArgumentException::class.java) {
            NpcMemory3D(0)
        }
    }

    @Test fun loyalCompanionFollowsPlayerOutsideItsComfortRadius() {
        val companion = NpcAgent3D(NpcProfile3D(
            id = "luma", displayName = "Luma", role = "companion",
            personality = NpcPersonality3D(loyalty = 100, aggression = 0),
            traits = setOf(NpcTrait3D.MEDIC, NpcTrait3D.LOYAL, NpcTrait3D.PACIFIST),
            goals = setOf(NpcGoal3D.PROTECT, NpcGoal3D.SERVE)
        ))
        val intent = companion.decide(
            NpcPerception3D(selfEntity = 10, playerEntity = 0, playerDistance = 8f),
            0, true
        )
        assertEquals(NpcAction3D.FOLLOW, intent?.action)
        assertEquals(0, intent?.targetEntity)
    }

    @Test fun medicCompanionPrioritizesLowHealthAllyOverCombat() {
        val companion = NpcAgent3D(NpcProfile3D(
            id = "luma", displayName = "Luma", role = "companion",
            personality = NpcPersonality3D(loyalty = 100, aggression = 0),
            traits = setOf(NpcTrait3D.MEDIC, NpcTrait3D.LOYAL, NpcTrait3D.PACIFIST),
            goals = setOf(NpcGoal3D.PROTECT, NpcGoal3D.SERVE)
        ))
        val intent = companion.decide(
            NpcPerception3D(
                selfEntity = 10, playerEntity = 0, playerDistance = 2f,
                allyEntity = 0, allyHealthPercent = 25,
                enemyEntity = 7, enemyDistance = 2f, enemyThreat = 90,
                isInCombat = true
            ), 0, true
        )
        assertEquals(NpcAction3D.HELP, intent?.action)
        assertEquals(0, intent?.targetEntity)
    }
}
