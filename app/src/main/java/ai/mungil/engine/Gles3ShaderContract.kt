package ai.mungil.engine

import kotlin.math.sqrt

/**
 * Pure JVM-testable GLES 3.0 lit PBR and atmospheric nature shader contract.
 *
 * Mirrors the WebGL2 PBR / nature tone-mapping pipeline without requiring an
 * active Android EGL context so unit tests can validate shader sources, buffer
 * strides, PBR parameter sanitization, and environment light normalization.
 */
data class Gles3PbrMaterialParams(
    val r: Float,
    val g: Float,
    val b: Float,
    val a: Float,
    val metallic: Float,
    val roughness: Float,
    val emissive: Float,
    val ambientOcclusion: Float
)

data class Gles3EnvironmentLighting(
    val sunDirX: Float,
    val sunDirY: Float,
    val sunDirZ: Float,
    val skyHorizonR: Float,
    val skyHorizonG: Float,
    val skyHorizonB: Float,
    val skyZenithR: Float,
    val skyZenithG: Float,
    val skyZenithB: Float,
    val fogDensity: Float
)

object Gles3ShaderContract {
    const val FLAT_VERTEX_FLOATS = 3
    const val LIT_VERTEX_FLOATS = 6
    const val FLAT_STRIDE_BYTES = FLAT_VERTEX_FLOATS * 4
    const val LIT_STRIDE_BYTES = LIT_VERTEX_FLOATS * 4
    const val MAX_VERTICES = 65_535
    const val MAX_FLAT_VERTEX_FLOATS = FLAT_VERTEX_FLOATS * MAX_VERTICES
    const val MAX_LIT_VERTEX_FLOATS = LIT_VERTEX_FLOATS * MAX_VERTICES
    const val MAX_INDICES = 196_605
    const val MAX_EMISSIVE_INTENSITY = 8f
    const val MAX_FOG_DENSITY = 0.25f

    val DEFAULT_ENVIRONMENT = Gles3EnvironmentLighting(
        sunDirX = 0.50f,
        sunDirY = 0.72f,
        sunDirZ = 0.48f,
        skyHorizonR = 0.76f,
        skyHorizonG = 0.88f,
        skyHorizonB = 0.98f,
        skyZenithR = 0.17f,
        skyZenithG = 0.44f,
        skyZenithB = 0.76f,
        fogDensity = 0.0085f
    )

    fun validateFlatMesh(vertices: FloatArray, indices: ShortArray): Boolean {
        if (vertices.isEmpty() || vertices.size % FLAT_VERTEX_FLOATS != 0 ||
            indices.isEmpty() || indices.size % 3 != 0 ||
            vertices.size > MAX_FLAT_VERTEX_FLOATS || indices.size > MAX_INDICES) return false
        val vertexCount = vertices.size / FLAT_VERTEX_FLOATS
        for (value in vertices) if (!value.isFinite()) return false
        for (index in indices) if ((index.toInt() and 0xffff) >= vertexCount) return false
        return true
    }

    fun validateLitMesh(positionsAndNormals: FloatArray, indices: ShortArray): Boolean {
        if (positionsAndNormals.isEmpty() || positionsAndNormals.size % LIT_VERTEX_FLOATS != 0 ||
            indices.isEmpty() || indices.size % 3 != 0 ||
            positionsAndNormals.size > MAX_LIT_VERTEX_FLOATS || indices.size > MAX_INDICES) return false
        val vertexCount = positionsAndNormals.size / LIT_VERTEX_FLOATS
        for (vertex in 0 until vertexCount) {
            val base = vertex * LIT_VERTEX_FLOATS
            for (i in 0 until LIT_VERTEX_FLOATS) {
                if (!positionsAndNormals[base + i].isFinite()) return false
            }
            val nx = positionsAndNormals[base + 3]
            val ny = positionsAndNormals[base + 4]
            val nz = positionsAndNormals[base + 5]
            if (nx * nx + ny * ny + nz * nz <= 1e-10f) return false
        }
        for (index in indices) if ((index.toInt() and 0xffff) >= vertexCount) return false
        return true
    }

    fun sanitizePbrMaterial(
        r: Float,
        g: Float,
        b: Float,
        a: Float = 1f,
        metallic: Float = 0.05f,
        roughness: Float = 0.72f,
        emissive: Float = 0f,
        ambientOcclusion: Float = 1f
    ): Gles3PbrMaterialParams? {
        if (!r.isFinite() || !g.isFinite() || !b.isFinite() || !a.isFinite() ||
            !metallic.isFinite() || !roughness.isFinite() ||
            !emissive.isFinite() || !ambientOcclusion.isFinite()) return null
        return Gles3PbrMaterialParams(
            r = r.coerceIn(0f, 1f),
            g = g.coerceIn(0f, 1f),
            b = b.coerceIn(0f, 1f),
            a = a.coerceIn(0f, 1f),
            metallic = metallic.coerceIn(0f, 1f),
            roughness = roughness.coerceIn(PbrMaterial.MIN_ROUGHNESS, 1f),
            emissive = emissive.coerceIn(0f, MAX_EMISSIVE_INTENSITY),
            ambientOcclusion = ambientOcclusion.coerceIn(0f, 1f)
        )
    }

    fun sanitizeEnvironmentLighting(
        sunX: Float,
        sunY: Float,
        sunZ: Float,
        horizonR: Float,
        horizonG: Float,
        horizonB: Float,
        zenithR: Float,
        zenithG: Float,
        zenithB: Float,
        fogDensity: Float
    ): Gles3EnvironmentLighting? {
        if (!sunX.isFinite() || !sunY.isFinite() || !sunZ.isFinite() ||
            !horizonR.isFinite() || !horizonG.isFinite() || !horizonB.isFinite() ||
            !zenithR.isFinite() || !zenithG.isFinite() || !zenithB.isFinite() ||
            !fogDensity.isFinite()) return null
        val lenSq = sunX * sunX + sunY * sunY + sunZ * sunZ
        if (!lenSq.isFinite() || lenSq <= 1e-12f) return null
        val invLen = 1f / sqrt(lenSq)
        return Gles3EnvironmentLighting(
            sunDirX = sunX * invLen,
            sunDirY = sunY * invLen,
            sunDirZ = sunZ * invLen,
            skyHorizonR = horizonR.coerceIn(0f, 2f),
            skyHorizonG = horizonG.coerceIn(0f, 2f),
            skyHorizonB = horizonB.coerceIn(0f, 2f),
            skyZenithR = zenithR.coerceIn(0f, 2f),
            skyZenithG = zenithG.coerceIn(0f, 2f),
            skyZenithB = zenithB.coerceIn(0f, 2f),
            fogDensity = fogDensity.coerceIn(0f, MAX_FOG_DENSITY)
        )
    }

    /** Fail-closed shader routing: lit PBR shader runs only when both mesh normals and PBR material exist. */
    fun shouldUseLitProgram(meshHasNormals: Boolean, materialIsLit: Boolean): Boolean =
        meshHasNormals && materialIsLit

    val LIT_VERTEX_SHADER: String = """
        #version 300 es
        precision highp float;
        layout(location = 0) in vec3 aPosition;
        layout(location = 1) in vec3 aNormal;
        uniform mat4 uMvp;
        uniform mat4 uModel;
        out vec3 vWorldPos;
        out vec3 vWorldNormal;
        void main() {
            vec4 worldPos = uModel * vec4(aPosition, 1.0);
            vWorldPos = worldPos.xyz;
            vWorldNormal = mat3(uModel) * aNormal;
            gl_Position = uMvp * vec4(aPosition, 1.0);
        }
    """.trimIndent()

    val LIT_FRAGMENT_SHADER: String = """
        #version 300 es
        precision mediump float;
        in vec3 vWorldPos;
        in vec3 vWorldNormal;
        uniform vec4 uColor;
        uniform vec4 uPbrParams;
        uniform vec3 uSunDir;
        uniform vec3 uCameraPos;
        uniform vec3 uSkyHorizon;
        uniform vec3 uSkyZenith;
        uniform float uFogDensity;
        out vec4 fragColor;

        vec3 ACESFilm(vec3 x) {
            return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
        }

        void main() {
            vec3 N = normalize(vWorldNormal);
            vec3 L = normalize(uSunDir);
            vec3 V = normalize(uCameraPos - vWorldPos);
            vec3 H = normalize(L + V);

            vec3 albedo = uColor.rgb;
            float metallic = clamp(uPbrParams.x, 0.0, 1.0);
            float roughness = clamp(uPbrParams.y, 0.04, 1.0);
            float emissive = max(uPbrParams.z, 0.0);
            float ao = clamp(uPbrParams.w, 0.0, 1.0);

            float nDotL = max(dot(N, L), 0.0);
            float nDotV = max(dot(N, V), 0.001);
            float nDotH = max(dot(N, H), 0.0);
            float vDotH = max(dot(V, H), 0.0);

            float alpha = roughness * roughness;
            float alpha2 = alpha * alpha;
            float denom = nDotH * nDotH * (alpha2 - 1.0) + 1.0;
            float D = alpha2 / max(3.1415926 * denom * denom, 1e-4);

            vec3 F0 = mix(vec3(0.04), albedo, metallic);
            vec3 F = F0 + (1.0 - F0) * pow(clamp(1.0 - vDotH, 0.0, 1.0), 5.0);
            float k = (roughness + 1.0) * (roughness + 1.0) * 0.125;
            float G = (nDotV / (nDotV * (1.0 - k) + k)) * (nDotL / (nDotL * (1.0 - k) + k));

            vec3 spec = (D * F * G) / max(4.0 * nDotV * nDotL + 0.001, 0.05);
            vec3 kD = (vec3(1.0) - F) * (1.0 - metallic);

            float hemi = N.y * 0.5 + 0.5;
            vec3 groundBounce = vec3(0.10, 0.13, 0.11);
            vec3 hemiIrradiance = mix(groundBounce, mix(uSkyHorizon, uSkyZenith, 0.45), hemi);
            vec3 ambient = hemiIrradiance * albedo * ao * 0.55;
            vec3 direct = (kD * albedo / 3.1415926 + spec) * vec3(1.0, 0.96, 0.88) * (nDotL * 2.1);

            vec3 lit = ambient + direct + albedo * emissive;
            float dist = length(uCameraPos - vWorldPos);
            float fogFactor = clamp(1.0 - exp(-pow(dist * max(uFogDensity, 0.0), 2.0)), 0.0, 0.92);
            vec3 skyMix = mix(uSkyHorizon, uSkyZenith, clamp(N.y * 0.35 + 0.25, 0.0, 1.0));
            vec3 fogged = mix(lit, skyMix, fogFactor);
            vec3 toned = pow(ACESFilm(fogged * 1.05), vec3(1.0 / 2.2));
            fragColor = vec4(toned, uColor.a);
        }
    """.trimIndent()
}
