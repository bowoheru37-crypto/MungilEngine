package com.example.engine

import org.junit.Assert.*
import org.junit.Test

class PbrLightingReferenceTest {
    private val normal = LinearRgb(0f, 0f, 1f)
    private val light = PbrDirectionalLight(LinearRgb(0f, 0f, 1f), LinearRgb(1f, 1f, 1f))

    @Test fun rejectsInvalidMaterialAndDegenerateVectors() {
        assertFalse(PbrMaterial(LinearRgb(1f, 1f, 1f), roughness = 0f).isValid())
        assertFalse(PbrMaterial(LinearRgb(Float.NaN, 1f, 1f)).isValid())
        assertNull(PbrLightingReference.evaluateDirect(
            PbrMaterial(LinearRgb(1f, 1f, 1f)), LinearRgb(0f, 0f, 0f), normal, light
        ))
    }

    @Test fun producesFiniteNonNegativeDiffuseResponse() {
        val result = PbrLightingReference.evaluateDirect(
            PbrMaterial(LinearRgb(0.8f, 0.4f, 0.2f), metallic = 0f, roughness = 0.7f),
            normal, normal, light
        )
        assertNotNull(result)
        assertTrue(result!!.isFinite())
        assertTrue(result.r > result.g && result.g > result.b && result.b >= 0f)
    }

    @Test fun metallicBackFaceReceivesNoDirectLight() {
        val result = PbrLightingReference.evaluateDirect(
            PbrMaterial(LinearRgb(0.9f, 0.7f, 0.2f), metallic = 1f),
            normal, normal, PbrDirectionalLight(LinearRgb(0f, 0f, -1f), LinearRgb(2f, 2f, 2f))
        )
        assertEquals(0f, result!!.r, 0f)
        assertEquals(0f, result.g, 0f)
        assertEquals(0f, result.b, 0f)
    }

    @Test fun emissiveContributionRemainsWhenDirectLightIsBehindSurface() {
        val result = PbrLightingReference.evaluateDirect(
            PbrMaterial(LinearRgb(0f, 0f, 0f), emissive = LinearRgb(0.2f, 0.1f, 0.05f)),
            normal, normal, PbrDirectionalLight(LinearRgb(0f, 0f, -1f), LinearRgb(1f, 1f, 1f))
        )
        assertEquals(0.2f, result!!.r, 0f)
        assertEquals(0.1f, result.g, 0f)
        assertEquals(0.05f, result.b, 0f)
    }

    @Test fun ambientOcclusionDoesNotIncorrectlyDarkenDirectLight() {
        val open = PbrMaterial(LinearRgb(0.7f, 0.5f, 0.3f), ambientOcclusion = 1f)
        val occluded = open.copy(ambientOcclusion = 0f)
        assertEquals(
            PbrLightingReference.evaluateDirect(open, normal, normal, light),
            PbrLightingReference.evaluateDirect(occluded, normal, normal, light)
        )
    }
}
