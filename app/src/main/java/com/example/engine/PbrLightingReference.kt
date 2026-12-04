package com.example.engine

import kotlin.math.PI
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.sqrt

/** Linear-light RGB. Values are intentionally not gamma encoded. */
data class LinearRgb(val r: Float, val g: Float, val b: Float) {
    fun isFinite() = r.isFinite() && g.isFinite() && b.isFinite()
    internal fun lengthSquared() = r * r + g * g + b * b
}

data class PbrMaterial(
    val baseColor: LinearRgb,
    val metallic: Float = 0f,
    val roughness: Float = 0.5f,
    val ambientOcclusion: Float = 1f,
    val emissive: LinearRgb = LinearRgb(0f, 0f, 0f)
) {
    fun isValid(): Boolean = baseColor.isFinite() && emissive.isFinite() &&
        baseColor.r in 0f..1f && baseColor.g in 0f..1f && baseColor.b in 0f..1f &&
        emissive.r >= 0f && emissive.g >= 0f && emissive.b >= 0f &&
        metallic.isFinite() && metallic in 0f..1f &&
        roughness.isFinite() && roughness in MIN_ROUGHNESS..1f &&
        ambientOcclusion.isFinite() && ambientOcclusion in 0f..1f

    companion object { const val MIN_ROUGHNESS = 0.04f }
}

data class PbrDirectionalLight(
    /** Direction from the shaded point toward the light source. */
    val directionToLight: LinearRgb,
    val radiance: LinearRgb
) {
    fun isValid(): Boolean = directionToLight.isFinite() && radiance.isFinite() &&
        directionToLight.lengthSquared() > 1e-12f &&
        radiance.r >= 0f && radiance.g >= 0f && radiance.b >= 0f
}

/**
 * CPU reference for the metallic/roughness Cook-Torrance BRDF.
 * It is an authoring/validation oracle, not the real-time GPU renderer.
 * Ambient occlusion is deliberately not applied to direct illumination.
 */
object PbrLightingReference {
    private const val PI_F = PI.toFloat()
    private const val DIELECTRIC_F0 = 0.04f

    fun evaluateDirect(
        material: PbrMaterial,
        normal: LinearRgb,
        viewDirection: LinearRgb,
        light: PbrDirectionalLight
    ): LinearRgb? {
        if (!material.isValid() || !light.isValid() ||
            !normal.isFinite() || !viewDirection.isFinite()) return null
        val n = normalize(normal) ?: return null
        val v = normalize(viewDirection) ?: return null
        val l = normalize(light.directionToLight) ?: return null
        val nDotL = max(0f, dot(n, l))
        val nDotV = max(0f, dot(n, v))
        if (nDotL <= 0f || nDotV <= 0f) return material.emissive
        val h = normalize(add(v, l)) ?: return material.emissive
        val nDotH = max(0f, dot(n, h))
        val vDotH = max(0f, dot(v, h))

        val rough = material.roughness.coerceIn(PbrMaterial.MIN_ROUGHNESS, 1f)
        val alphaSquared = rough * rough * rough * rough
        val denom = nDotH * nDotH * (alphaSquared - 1f) + 1f
        val distribution = alphaSquared / max(PI_F * denom * denom, 1e-7f)

        val k = (rough + 1f) * (rough + 1f) / 8f
        val geometryV = nDotV / (nDotV * (1f - k) + k)
        val geometryL = nDotL / (nDotL * (1f - k) + k)
        val geometry = geometryV * geometryL
        val metallic = material.metallic
        val f0 = LinearRgb(
            DIELECTRIC_F0 * (1f - metallic) + material.baseColor.r * metallic,
            DIELECTRIC_F0 * (1f - metallic) + material.baseColor.g * metallic,
            DIELECTRIC_F0 * (1f - metallic) + material.baseColor.b * metallic
        )
        val fresnelFactor = (1f - vDotH).coerceIn(0f, 1f).pow(5)
        val fresnel = LinearRgb(
            f0.r + (1f - f0.r) * fresnelFactor,
            f0.g + (1f - f0.g) * fresnelFactor,
            f0.b + (1f - f0.b) * fresnelFactor
        )
        val specularScale = distribution * geometry / max(4f * nDotV * nDotL, 1e-6f)
        val diffuseScale = (1f - metallic) / PI_F
        val result = LinearRgb(
            ((1f - fresnel.r) * diffuseScale * material.baseColor.r + fresnel.r * specularScale) *
                light.radiance.r * nDotL + material.emissive.r,
            ((1f - fresnel.g) * diffuseScale * material.baseColor.g + fresnel.g * specularScale) *
                light.radiance.g * nDotL + material.emissive.g,
            ((1f - fresnel.b) * diffuseScale * material.baseColor.b + fresnel.b * specularScale) *
                light.radiance.b * nDotL + material.emissive.b
        )
        return result.takeIf { it.isFinite() }
    }

    private fun normalize(value: LinearRgb): LinearRgb? {
        val lengthSquared = value.lengthSquared()
        if (!lengthSquared.isFinite() || lengthSquared <= 1e-12f) return null
        val inverse = 1f / sqrt(lengthSquared)
        return LinearRgb(value.r * inverse, value.g * inverse, value.b * inverse)
    }
    private fun dot(a: LinearRgb, b: LinearRgb) = a.r * b.r + a.g * b.g + a.b * b.b
    private fun add(a: LinearRgb, b: LinearRgb) = LinearRgb(a.r + b.r, a.g + b.g, a.b + b.b)
}
