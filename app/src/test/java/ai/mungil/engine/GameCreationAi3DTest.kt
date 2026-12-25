package ai.mungil.engine

import org.junit.Assert.*
import org.junit.Test

class GameCreationAi3DTest {
    @Test fun createsEngineAware3dTaskGraph() {
        val plan = GameCreationAi3D().plan(
            GameCreationRequest3D(
                prompt = "Create a 3D RPG for Android with NPC enemies, dialogue and exploration",
                targetProfile = "eco",
                targetPlatforms = setOf("android", "web")
            )
        )
        assertEquals("3d", plan.spec.perspective)
        assertEquals("eco", plan.spec.performanceTier)
        assertTrue(plan.tasks.any { it.id == "npc" && it.kind == "design-npc-profiles-and-behaviors" })
        assertEquals(listOf("qa"), plan.tasks.last().dependencies)
        assertTrue(plan.features.any { it.id == "android-gles3-backend" && it.state == EngineFeatureState3D.NOT_IMPLEMENTED })
        assertTrue(plan.features.any { it.id == "renderer-command-queue" && it.state == EngineFeatureState3D.FOUNDATION_ONLY })
        assertTrue(plan.knowledgeContext.contains("MUNGIL LOCAL KNOWLEDGE"))
        assertTrue(plan.limitations.any { it.startsWith("physics-solver-3d") })
    }

    @Test fun canDisableNpcDesignAndRejectInvalidTargets() {
        val plan = GameCreationAi3D().plan(
            GameCreationRequest3D(
                prompt = "2D puzzle browser game",
                targetPlatforms = setOf("web"),
                includeNpcDesign = false
            )
        )
        assertFalse(plan.tasks.any { it.id == "npc" })
        assertEquals("2d", plan.spec.perspective)
        assertTrue(plan.features.none { it.id == "android-gles3-backend" })
        assertThrows(IllegalArgumentException::class.java) {
            GameCreationRequest3D("test", targetPlatforms = setOf("console"))
        }
    }

    @Test fun reportsLocalGgufRuntimeFoundationAndOutstandingModelAcceptance() {
        val plan = GameCreationAi3D().plan(
            GameCreationRequest3D(
                prompt = "3D adventure game with NPC dialogue",
                allowOptionalLocalModel = true
            )
        )
        assertTrue(plan.limitations.any { it.contains("no model weights are bundled") && it.contains("device-memory acceptance") })
        assertTrue(plan.features.any {
            it.id == "local-llm-inference" && it.state == EngineFeatureState3D.FOUNDATION_ONLY
        })
    }

    @Test fun rejectsEmptyOrOversizedPrompt() {
        assertThrows(IllegalArgumentException::class.java) {
            GameCreationRequest3D(" ")
        }
        assertThrows(IllegalArgumentException::class.java) {
            GameCreationRequest3D("x".repeat(LocalAiCore.MAX_PROMPT_CHARS + 1))
        }
    }
}
