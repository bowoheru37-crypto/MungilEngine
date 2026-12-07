package ai.mungil.engine

import org.junit.Assert.*
import org.junit.Test
import kotlin.math.sqrt

class Gles3RenderBackendContractTest {
    @Test fun validatesInterleavedLitMeshAndRejectsDegenerateNormals() {
        val validVerts = floatArrayOf(
            0f, 0f, 0f, 0f, 1f, 0f,
            1f, 0f, 0f, 0f, 1f, 0f,
            0f, 0f, 1f, 0f, 1f, 0f
        )
        val validIndices = shortArrayOf(0, 1, 2)
        assertTrue(Gles3ShaderContract.validateLitMesh(validVerts, validIndices))

        val zeroNormal = validVerts.copyOf().apply { this[4] = 0f }
        assertFalse(Gles3ShaderContract.validateLitMesh(zeroNormal, validIndices))

        val nanPos = validVerts.copyOf().apply { this[0] = Float.NaN }
        assertFalse(Gles3ShaderContract.validateLitMesh(nanPos, validIndices))

        val outOfBoundsIndex = shortArrayOf(0, 1, 9)
        assertFalse(Gles3ShaderContract.validateLitMesh(validVerts, outOfBoundsIndex))
    }

    @Test fun sanitizesPbrMaterialsConsistentWithMinimumRoughness() {
        val params = Gles3ShaderContract.sanitizePbrMaterial(
            r = 1.4f, g = -0.1f, b = 0.5f, a = 1.2f,
            metallic = 1.5f, roughness = 0f, emissive = 12f, ambientOcclusion = -2f
        )
        assertNotNull(params)
        assertEquals(1f, params!!.r, 1e-6f)
        assertEquals(0f, params.g, 1e-6f)
        assertEquals(0.5f, params.b, 1e-6f)
        assertEquals(1f, params.a, 1e-6f)
        assertEquals(1f, params.metallic, 1e-6f)
        assertEquals(PbrMaterial.MIN_ROUGHNESS, params.roughness, 1e-6f)
        assertEquals(Gles3ShaderContract.MAX_EMISSIVE_INTENSITY, params.emissive, 1e-6f)
        assertEquals(0f, params.ambientOcclusion, 1e-6f)

        assertNull(Gles3ShaderContract.sanitizePbrMaterial(Float.NaN, 0.5f, 0.5f))
    }

    @Test fun normalizesEnvironmentLightingAndRejectsZeroSunVector() {
        val env = Gles3ShaderContract.sanitizeEnvironmentLighting(
            sunX = 3f, sunY = 4f, sunZ = 0f,
            horizonR = 0.8f, horizonG = 0.9f, horizonB = 1.0f,
            zenithR = 0.2f, zenithG = 0.4f, zenithB = 0.8f,
            fogDensity = 0.9f
        )
        assertNotNull(env)
        val sunLen = sqrt(env!!.sunDirX * env.sunDirX + env.sunDirY * env.sunDirY + env.sunDirZ * env.sunDirZ)
        assertEquals(1f, sunLen, 1e-5f)
        assertEquals(0.6f, env.sunDirX, 1e-5f)
        assertEquals(0.8f, env.sunDirY, 1e-5f)
        assertEquals(Gles3ShaderContract.MAX_FOG_DENSITY, env.fogDensity, 1e-6f)

        assertNull(Gles3ShaderContract.sanitizeEnvironmentLighting(0f, 0f, 0f, 0.5f, 0.5f, 0.5f, 0.2f, 0.3f, 0.5f, 0.01f))
    }

    @Test fun failsClosedWhenMeshAndMaterialLightingCapabilitiesMismatch() {
        assertTrue(Gles3ShaderContract.shouldUseLitProgram(meshHasNormals = true, materialIsLit = true))
        assertFalse(Gles3ShaderContract.shouldUseLitProgram(meshHasNormals = false, materialIsLit = true))
        assertFalse(Gles3ShaderContract.shouldUseLitProgram(meshHasNormals = true, materialIsLit = false))
        assertFalse(Gles3ShaderContract.shouldUseLitProgram(meshHasNormals = false, materialIsLit = false))
    }

    @Test fun exposesCompleteGlsl300EsLitShaderUniformContract() {
        val vs = Gles3ShaderContract.LIT_VERTEX_SHADER
        val fs = Gles3ShaderContract.LIT_FRAGMENT_SHADER
        assertTrue(vs.startsWith("#version 300 es"))
        assertTrue(fs.startsWith("#version 300 es"))
        for (symbol in listOf("aPosition", "aNormal", "uMvp", "uModel")) {
            assertTrue("Missing VS symbol $symbol", vs.contains(symbol))
        }
        for (symbol in listOf("uColor", "uPbrParams", "uSunDir", "uCameraPos", "uSkyHorizon", "uSkyZenith", "uFogDensity", "ACESFilm")) {
            assertTrue("Missing FS symbol $symbol", fs.contains(symbol))
        }
    }
}
