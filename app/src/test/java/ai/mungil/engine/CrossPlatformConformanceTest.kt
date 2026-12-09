package ai.mungil.engine

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Test

/**
 * Cross-platform conformance mirror matching `portable-core/tests/conformance_v1.json`
 * and TypeScript `src/engine/canonicalContracts.ts` invariants.
 */
class CrossPlatformConformanceTest {
    @Test
    fun fixedStepLoopAndHardwareBudgetsMatchCanonicalContract() {
        // 30 Hz step nanos match C99 `mungil_fixed_loop_init(&loop, 30u, 3u)`
        val clock = FixedStepClock(stepNanos = 1_000_000_000L / 30L, maxSteps = 3)
        assertEquals(33_333_333L, clock.stepNanos)
        assertEquals(0, clock.advance(1_000_000_000L))
        assertEquals(3, clock.advance(1_200_000_000L))

        val eco = PortableRuntimePolicy.negotiate(
            PortableDeviceFacts(3072, 256, 4, true, true, false, false)
        )
        assertEquals(DeviceTierId.ECO, eco.tier)
        assertTrue(eco.maxEntities <= 256)
    }

    @Test
    fun math3dVectorsAndQuatMultiplyMatchC99AndTsConformance() {
        val v = Vec3f(3.0f, 4.0f, 0.0f).normalize()
        assertEquals(0.6f, v.x, 1e-6f)
        assertEquals(0.8f, v.y, 1e-6f)
        assertEquals(0.0f, v.z, 1e-6f)

        val qa = Quaternionf(0.0f, 0.70710677f, 0.0f, 0.70710677f)
        val qb = Quaternionf(0.0f, 0.70710677f, 0.0f, 0.70710677f)
        val qout = Quaternionf()
        Quaternionf.multiply(qa, qb, qout)
        assertEquals(1.0f, qout.y, 1e-5f)
        assertEquals(0.0f, qout.w, 1e-5f)
    }

    @Test
    fun sharedJsonFixtureMatchesAndroidCanonicalRuntimeValues() {
        val fixtureText = javaClass.getResourceAsStream("/conformance_v1.json")!!
            .bufferedReader().use { it.readText() }
        val fixture = Json.parseToJsonElement(fixtureText).jsonObject
        val budget = fixture.getValue("mobileBudget").jsonObject
        val save = fixture.getValue("portableSaveMng1V2").jsonObject
        val math = fixture.getValue("math3dVectors").jsonObject

        assertEquals("7.1.0", fixture.getValue("engineContractVersion").jsonPrimitive.content)
        assertEquals(30, budget.getValue("fixedStepHz").jsonPrimitive.content.toInt())
        assertEquals(3, budget.getValue("maxSubsteps").jsonPrimitive.content.toInt())
        assertEquals(35, budget.getValue("maxDrawCalls").jsonPrimitive.content.toInt())
        assertEquals(44000, budget.getValue("maxTrianglesPerFrame").jsonPrimitive.content.toInt())
        assertEquals(300, budget.getValue("maxManagedHeapMb").jsonPrimitive.content.toInt())
        assertEquals(256, budget.getValue("maxPortableEntities").jsonPrimitive.content.toInt())

        val vector = math.getValue("vec3NormalizeInput").jsonObject
        val normalized = Vec3f(
            vector.getValue("x").jsonPrimitive.content.toFloat(),
            vector.getValue("y").jsonPrimitive.content.toFloat(),
            vector.getValue("z").jsonPrimitive.content.toFloat(),
        ).normalize()
        val expected = math.getValue("vec3NormalizeExpected").jsonObject
        assertEquals(expected.getValue("x").jsonPrimitive.content.toFloat(), normalized.x, 1e-6f)
        assertEquals(expected.getValue("y").jsonPrimitive.content.toFloat(), normalized.y, 1e-6f)
        assertEquals(expected.getValue("z").jsonPrimitive.content.toFloat(), normalized.z, 1e-6f)

        assertEquals(2, save.getValue("version").jsonPrimitive.content.toInt())
        assertEquals(20, save.getValue("headerBytes").jsonPrimitive.content.toInt())
        assertEquals(24, save.getValue("recordBytes").jsonPrimitive.content.toInt())
        assertEquals(6164, save.getValue("totalBytes").jsonPrimitive.content.toInt())
        assertEquals("d69fbb2e", save.getValue("expectedPayloadCrc32Hex").jsonPrimitive.content)
    }

    @Test
    fun canonicalV1GoldenFixtureMatchesAndroidAdapterBoundary() {
        val fixtureText = javaClass.getResourceAsStream("/valid-v1.json")!!
            .bufferedReader().use { it.readText() }
        val root = Json.parseToJsonElement(fixtureText).jsonObject
        assertEquals("1.0.0", root.getValue("schemaVersion").jsonPrimitive.content)
        assertEquals("7.1.0", root.getValue("engineContractVersion").jsonPrimitive.content)
        val project = root.getValue("project").jsonObject
        val spec = root.getValue("gameSpec").jsonObject
        val genre = spec.getValue("genre").jsonObject
        val camera = spec.getValue("camera").jsonObject
        val scene = root.getValue("scene").jsonObject
        val entity = scene.getValue("entities").jsonArray.first().jsonObject
        val transform = entity.getValue("transform").jsonObject
        val position = transform.getValue("position").jsonObject
        val simulation = root.getValue("simulation").jsonObject
        assertEquals(project.getValue("projectId").jsonPrimitive.content, spec.getValue("projectId").jsonPrimitive.content)
        assertEquals("adventure", genre.getValue("primary").jsonPrimitive.content)
        assertEquals("third_person", camera.getValue("perspective").jsonPrimitive.content)
        assertEquals("entity_player", entity.getValue("entityId").jsonPrimitive.content)
        assertEquals(0.0f, position.getValue("x").jsonPrimitive.content.toFloat(), 0.0f)
        assertEquals(30, simulation.getValue("fixedStepHz").jsonPrimitive.content.toInt())
        assertEquals(3, simulation.getValue("maxSubsteps").jsonPrimitive.content.toInt())
        assertEquals("MNG1-v2", root.getValue("saveGame").jsonObject.getValue("format").jsonPrimitive.content)
    }

}