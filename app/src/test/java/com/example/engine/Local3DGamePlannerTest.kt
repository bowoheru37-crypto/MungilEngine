package com.example.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class Local3DGamePlannerTest {
    private fun validSpec() = GameSpec3D(
        projectId = "test-game",
        title = "Low Poly Adventure",
        genre = "adventure",
        targetPlatforms = setOf("android", "web")
    )

    @Test
    fun createsValidated3dWorkflowUsingExistingLocalAiCore() {
        val result = LocalAiCore().plan3D(validSpec())
        assertTrue(result.validation.errors.toString(), result.validation.valid)
        assertEquals(13, result.tasks.size)
        assertTrue(Local3DGamePlanner.validateTaskGraph(result.tasks).isEmpty())
        assertEquals("3d_requirements", result.tasks.first().id)
        assertEquals("3d_package", result.tasks.last().id)
    }


    @Test
    fun supportsSeparateProfilesForEachTargetPlatform() {
        val result = Local3DGamePlanner.validate(
            validSpec().copy(
                platformProfiles = mapOf(
                    "android" to "android_low",
                    "web" to "web_low"
                )
            )
        )
        assertTrue(result.errors.toString(), result.valid)
        assertTrue(result.warnings.none { it.contains("separate capability profile") })
    }

    @Test
    fun rejectsInvalidPlatformAndUnboundedBudget() {
        val spec = validSpec().copy(
            targetPlatforms = setOf("android", "unknown-platform"),
            maxEntities = Int.MAX_VALUE,
            maxTextureDimension = 3000
        )
        val result = Local3DGamePlanner.plan(spec)
        assertFalse(result.validation.valid)
        assertTrue(result.tasks.isEmpty())
        assertTrue(result.validation.errors.any { it.contains("targetPlatforms") })
        assertTrue(result.validation.errors.any { it.contains("maxEntities") })
        assertTrue(result.validation.errors.any { it.contains("maxTextureDimension") })
    }

    @Test
    fun rejectsNonFiniteWorldScaleAndNon3dPerspective() {
        val spec = validSpec().copy(worldScale = Float.NaN, perspective = "2.5d")
        val result = Local3DGamePlanner.validate(spec)
        assertFalse(result.valid)
        assertTrue(result.errors.any { it.contains("worldScale") })
        assertTrue(result.errors.any { it.contains("3D projects only") })
    }

    @Test
    fun taskGraphValidatorRejectsMissingDependenciesAndCycles() {
        val missing = listOf(TaskNode("a", "first", 1, listOf("missing")))
        assertTrue(Local3DGamePlanner.validateTaskGraph(missing).isNotEmpty())

        val cyclic = listOf(
            TaskNode("a", "first", 1, listOf("b")),
            TaskNode("b", "second", 1, listOf("a"))
        )
        assertTrue(Local3DGamePlanner.validateTaskGraph(cyclic).any { it.contains("cycle") })
    }

    @Test
    fun warnsWhenLowEndProfileRequestsExpensiveBudgets() {
        val result = Local3DGamePlanner.validate(
            validSpec().copy(
                targetProfile = "android_ultra_low",
                maxEntities = 1024,
                maxDrawCalls = 150,
                maxTextureDimension = 4096
            )
        )
        assertTrue(result.valid)
        assertTrue(result.warnings.size >= 3)
    }

    @Test
    fun rejectsPlatformProfileFromWrongPlatformFamily() {
        val result = Local3DGamePlanner.validate(
            validSpec().copy(
                platformProfiles = mapOf(
                    "android" to "desktop_high",
                    "web" to "web_low"
                )
            )
        )
        assertFalse(result.valid)
        assertTrue(result.errors.any { it.contains("compatible supported profile") })
    }
}
